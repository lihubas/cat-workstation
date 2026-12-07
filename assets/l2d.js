/* =========================================================================
 * Live2D 渲染引擎（PIXI v8 + pixi-live2d-display v1.4 / Cubism 4）
 *
 * 设计目标
 * - 用业界标准库替代早期手写的 Cubism Web SDK 直调：模型加载、动作混合、
 *   命中检测、眨眼呼吸物理、口型同步全部交给库，稳定性与可维护性更好。
 * - 对上层暴露与旧引擎完全一致的接口（tick / draw / setSleep /
 *   startMotion / startRandomMotion / hit），因此 app.js 的交互逻辑零改动。
 * - 任何异常都向上抛出，由 app.js 捕获后回退到精灵图桌宠，保证工作台不崩。
 *
 * 依赖（全部本地 assets/lib/，零 CDN）
 *   pixi.min.js               PIXI 8（WebGL 渲染器）
 *   live2dcubismcore.min.js   Cubism Core（解析 .moc3）
 *   pixi-live2d.min.js        pixi-live2d-display / cubism4 构建
 *
 * 已知坑（已处理，改动前请先读）
 * 1. pixi-live2d-display 的 UMD 构建残留 process.env.NODE_ENV，Electron 渲染进程
 *    无 Node 集成会抛 "process is not defined" → index.html 里已加最小垫片。
 * 2. 只含 Cubism 3/4 的构建必须在加载模型前显式调用 startUpCubism4()，
 *    否则首次加载报 "Failed to start up Cubism 4 framework"。
 * 3. Cubism 5 Core 上 startUpCubism4() 会抛 initializeAmountOfMemory，
 *    但 framework 实际已完成启动 —— 因此忽略异常，改用 isStarted() 判定。
 * ========================================================================= */
(function () {
  'use strict';

  /* ---------------- 运行时状态（单实例） ---------------- */
  var S = {
    app: null,
    model: null,
    canvas: null,
    modelDir: '',
    sleepExpr: null,     // 自动探测到的「闭眼」表情名（用于睡眠态）
    sleeping: false,
    frameworkReady: false,
    focusBound: false
  };

  var PRIORITY = { none: 0, idle: 1, normal: 2, force: 3 };

  function fail(msg) { throw new Error('[L2D] ' + msg); }

  /* ---------------- Cubism Framework 启动 ---------------- */
  function ensureFramework() {
    if (S.frameworkReady) return;
    var L = window.PIXI && window.PIXI.live2d;
    if (!L) fail('pixi-live2d-display 未加载');

    if (typeof L.startUpCubism4 === 'function') {
      try { L.startUpCubism4(); } catch (e) { /* 坑 3：Cubism 5 Core 会抛，实际已启动 */ }
    }

    var F = L.CubismFramework;
    if (!F) fail('CubismFramework 不可用');
    if (typeof F.isStarted === 'function' && !F.isStarted()) {
      fail('Cubism 4 framework 启动失败');
    }
    S.frameworkReady = true;
  }

  /* ---------------- 尺寸适配 ---------------- */
  function fitModel(model, canvas) {
    try {
      model.scale.set(1);                       // 先复位，取原始尺寸
      var mw = model.width || 1;
      var mh = model.height || 1;
      var s = Math.min(canvas.width / mw, canvas.height / mh);
      if (!isFinite(s) || s <= 0) s = 1;
      model.scale.set(s);
      model.anchor.set(0.5, 1);                 // 底部居中，与精灵图站位一致
      model.x = canvas.width / 2;
      model.y = canvas.height;
      model._fitScale = s;
    } catch (e) { /* 尺寸异常不影响渲染，忽略 */ }
  }

  function refit(canvas) {
    if (!S.model || !S.app) return;
    S.canvas = canvas || S.canvas;
    try { S.app.renderer.resize(S.canvas.width, S.canvas.height); } catch (e) {}
    fitModel(S.model, S.canvas);
  }

  /* ---------------- 动作组解析 ----------------
     上层沿用为纳西妲写的语义名（'Tap头' / 'Tap花'），这里做通用映射：
     1) 精确同名   2) 关键词（头/head、身/body/花）   3) 非 Idle 的任意组 */
  function motionDefinitions() {
    var m = S.model;
    var mm = m && m.internalModel && m.internalModel.motionManager;
    return (mm && mm.definitions) || {};
  }

  function resolveGroup(want) {
    var groups = Object.keys(motionDefinitions());
    if (!groups.length) return null;
    if (groups.indexOf(want) >= 0) return want;

    var w = String(want || '').toLowerCase();
    var kws;
    if (w.indexOf('头') >= 0 || w.indexOf('head') >= 0) {
      kws = ['head', '头'];
    } else if (w.indexOf('花') >= 0 || w.indexOf('身') >= 0 || w.indexOf('body') >= 0) {
      kws = ['body', '身', '花'];
    } else {
      kws = [w];
    }
    for (var k = 0; k < kws.length; k++) {
      for (var i = 0; i < groups.length; i++) {
        if (groups[i].toLowerCase().indexOf(kws[k]) >= 0) return groups[i];
      }
    }
    return null;   // 没有语义匹配，交给调用方从全量动作池里挑
  }

  function motionCount(group) {
    var defs = motionDefinitions();
    return (defs[group] && defs[group].length) || 0;
  }

  /* 所有可用动作的扁平列表 [组名, 序号]。
     排除 Idle 组，否则"随机动作"只会播待机、看不出变化；
     若模型只有一个 Idle 组，则退回全部动作，至少有动作可播。 */
  function actionPool() {
    var defs = motionDefinitions();
    var names = Object.keys(defs);
    var pool = [];
    names.forEach(function (g) {
      if (String(g).toLowerCase() === 'idle') return;
      var n = (defs[g] && defs[g].length) || 0;
      for (var i = 0; i < n; i++) pool.push([g, i]);
    });
    if (!pool.length) {
      names.forEach(function (g) {
        var n = (defs[g] && defs[g].length) || 0;
        for (var i = 0; i < n; i++) pool.push([g, i]);
      });
    }
    return pool;
  }

  /* ---------------- 对外接口（挂到 model 上，兼容 app.js） ---------------- */
  function startMotion(group, index, priority) {
    var m = S.model;
    if (!m || S.sleeping) return;
    var g = resolveGroup(group);
    if (!g) { startRandomMotion(group, priority); return; }   // 语义组不存在 → 退化为随机动作
    var n = motionCount(g);
    if (!n) { startRandomMotion(group, priority); return; }
    var idx = (typeof index === 'number' && index >= 0 && index < n) ? index : 0;
    try { m.motion(g, idx, typeof priority === 'number' ? priority : PRIORITY.normal); } catch (e) {}
  }

  function startRandomMotion(group, priority) {
    var m = S.model;
    if (!m || S.sleeping) return;
    var g = resolveGroup(group);
    var pool;
    if (g) {
      pool = [];
      var n = motionCount(g);
      for (var i = 0; i < n; i++) pool.push([g, i]);
    } else {
      pool = actionPool();
    }
    if (!pool.length) return;
    var p = pool[Math.floor(Math.random() * pool.length)];
    try {
      m.motion(p[0], p[1], typeof priority === 'number' ? priority : PRIORITY.normal);
    } catch (e) {}
  }

  /* 命中检测：x/y 为 canvas 像素坐标（app.js 已按 CSS 尺寸换算过） */
  function hit(areaName, x, y) {
    var m = S.model;
    if (!m) return false;
    var ids;
    try { ids = m.hitTest(x, y) || []; } catch (e) { return false; }
    if (!ids.length) return false;

    var areas = (m.internalModel && m.internalModel.settings && m.internalModel.settings.hitAreas) || [];
    var w = String(areaName || '').toLowerCase();
    var kws;
    if (w.indexOf('头') >= 0 || w.indexOf('head') >= 0) kws = ['head', '头'];
    else if (w.indexOf('花') >= 0 || w.indexOf('身') >= 0 || w.indexOf('body') >= 0) kws = ['body', '身', '花'];
    else kws = [w];

    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i]).toLowerCase();
      var nm = id;
      for (var j = 0; j < areas.length; j++) {
        if (String(areas[j].Id).toLowerCase() === id) { nm = String(areas[j].Name).toLowerCase(); break; }
      }
      for (var k = 0; k < kws.length; k++) {
        if (nm.indexOf(kws[k]) >= 0 || id.indexOf(kws[k]) >= 0) return true;
      }
    }
    return false;
  }

  /* 睡眠态：停掉动作 + 套用「闭眼」表情；醒来则清表情并恢复待机 */
  function setSleep(v) {
    var m = S.model;
    if (!m) return;
    S.sleeping = !!v;
    try {
      if (S.sleeping) {
        var mm = m.internalModel && m.internalModel.motionManager;
        if (mm && typeof mm.stopAllMotions === 'function') mm.stopAllMotions();
        if (S.sleepExpr) { try { m.expression(S.sleepExpr); } catch (e) {} }
      } else {
        try { m.expression(); } catch (e) {}   // 无参 = 清除所有表情
        startRandomMotion('Idle', PRIORITY.idle);
      }
    } catch (e) {}
  }

  /* 只销毁模型、保留渲染器与 canvas。
     不能销毁整个 Application 再在同一 canvas 上重建 —— WebGL context 已失效，
     新建时会报 checkMaxIfStatementsInShader 传 0 的错误。 */
  function disposeModel() {
    var m = S.model;
    if (S.app && S.app.stage) {
      try { S.app.stage.removeChildren(); } catch (e) {}
    }
    try { if (m && m.destroy) m.destroy({ children: true, texture: false, baseTexture: false }); } catch (e) {}
    S.model = null; S.sleepExpr = null; S.sleeping = false;
  }

  /* ---------------- 睡眠表情探测 ----------------
     逐条读取 exp3.json，找「把 ParamEyeLOpen 设为 0」的表情（通用做法，
     不依赖模型命名；Haru 的 F05 即闭眼微笑）。 */
  function scanSleepExpression(model, dir) {
    var settings = (model.internalModel && model.internalModel.settings) || {};
    var exps = settings.expressions || [];
    if (!exps.length) return Promise.resolve(null);

    var tasks = exps.map(function (e) {
      var file = e.File || e.file;
      var name = e.Name || e.name;
      if (!file) return Promise.resolve(null);
      return fetch(dir + file)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (!j || !j.Parameters) return null;
          var closed = j.Parameters.some(function (p) {
            return /ParamEye[LR]Open$/i.test(p.Id) && Number(p.Value) === 0;
          });
          return closed ? name : null;
        })
        .catch(function () { return null; });
    });

    return Promise.all(tasks).then(function (arr) {
      for (var i = 0; i < arr.length; i++) if (arr[i]) return arr[i];
      return null;
    });
  }

  /* ---------------- 视线跟随鼠标 ----------------
     canvas 设了 pointer-events:none，收不到事件，所以监听 window 并换算坐标。 */
  function bindFocus() {
    if (S.focusBound) return;
    S.focusBound = true;
    window.addEventListener('mousemove', function (e) {
      var m = S.model, cv = S.canvas;
      if (!m || !cv) return;
      var r = cv.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var x = (e.clientX - r.left) / r.width * cv.width;
      var y = (e.clientY - r.top) / r.height * cv.height;
      try { m.focus(x, y); } catch (err) {}
    }, { passive: true });
  }

  /* ---------------- 入口 ---------------- */
  window.initLive2D = function (canvas, modelDir, model3Name) {
    return new Promise(function (resolve, reject) {
      if (!window.PIXI || !window.PIXI.Application) return reject(new Error('[L2D] PIXI 未加载'));
      if (!window.Live2DCubismCore) return reject(new Error('[L2D] Cubism Core 未加载'));
      if (!window.PIXI.live2d || !window.PIXI.live2d.Live2DModel) {
        return reject(new Error('[L2D] pixi-live2d-display 未加载'));
      }

      try { ensureFramework(); } catch (e) { return reject(e); }

      S.canvas = canvas;
      S.modelDir = modelDir;

      // 复用已有渲染器：WebGL context 一旦在某个 canvas 上建立，销毁后不能在
      // 同一 canvas 上重建（会报 checkMaxIfStatementsInShader）。切换模型只需换舞台内容。
      var app = S.app;
      if (app && app.renderer) {
        try { app.stage.removeChildren(); } catch (e) {}
        try { app.renderer.resize(canvas.width, canvas.height); } catch (e) {}
      } else {
        // PIXI 7 的 Application 是同步构造（v8 才需要 await app.init）
        try {
          app = new PIXI.Application({
            view: canvas,
            width: canvas.width,
            height: canvas.height,
            backgroundAlpha: 0,           // 透明窗口，背景不能有底色
            antialias: true,
            resolution: 1,                // 与 app.js 传入的 canvas 像素坐标 1:1，避免命中偏移
            autoDensity: false,           // 显示尺寸交给 CSS，不让 PIXI 改写 style
            powerPreference: 'high-performance'
          });
        } catch (e) {
          return reject(e);
        }
        S.app = app;
        // 桌面宠物常驻，30fps 足够流畅且显著降低 GPU/功耗；默认 60fps 对静态形象是浪费
        try { app.ticker.maxFPS = 30; } catch (e) {}
      }

      PIXI.live2d.Live2DModel.from(modelDir + model3Name, {
        ticker: app.ticker,             // 库自驱更新，无需外部 tick
        autoInteract: false             // 命中检测由我们按需调用
      })
        .then(function (model) {
          S.model = model;
          S.sleeping = false;

          app.stage.addChild(model);

          // 记录原始宽高比，供 app.js 据此调整画布与折叠窗口比例
          var ow = model.internalModel.originalWidth || model.width || 1;
          var oh = model.internalModel.originalHeight || model.height || 1;
          model._aspect = ow / oh;

          fitModel(model, canvas);

          // 补齐旧引擎的接口面，上层无需感知实现变化
          model.selfDriven = true;      // PIXI 自带 ticker，app.js 不必再跑 RAF
          model._gl = null;
          model._app = app;             // 暴露 PIXI Application，便于调试与扩展
          model.tick = function () {};
          model.draw = function () {};
          model.setSleep = setSleep;
          model.startMotion = startMotion;
          model.startRandomMotion = startRandomMotion;
          model.hit = hit;
          model.refit = refit;
          model.dispose = disposeModel;

          return scanSleepExpression(model, modelDir).then(function (name) {
            S.sleepExpr = name;
            bindFocus();
            console.log('[L2D] 已就绪：动作组 ' + Object.keys(motionDefinitions()).join('/') +
              '，睡眠表情 ' + (name || '无'));
            resolve(model);
          });
        })
        .catch(function (e) {
          // 保留 app 以便下次重试；只清空舞台
          try { if (S.app && S.app.stage) S.app.stage.removeChildren(); } catch (err) {}
          S.model = null;
          reject(e);
        });
    });
  };
})();
