/* =========================================================================
 * 桌面搭子（Dazi Pet）——行为引擎
 *
 * 参考对象：搜狗输入法「桌面搭子」（isgpet 模块）的公开行为与资源结构
 *   - 状态机：NORMAL(0) / IDLE(1) / STRUGGLE(4) / SLEEP(5) / PLAYING(7)
 *             / HURT(8) / SPECIAL(9) / IDLE_STILL(10) / ACHIEVE(11)
 *   - 渲染方式：单帧 PNG（400×400 原图，显示 120×120）+ CSS transform
 *             （位移、scaleX 翻转、rotate 倾斜），无逐帧序列图
 *   - 追逐算法：按主轴距离分配步长，接近后进入"捕获"，鼠标再次移动超过阈值则重新追逐
 *   - 坠落：duration = 3 * |Δy| / viewportHeight，ease-in；高度 > 100 判定受伤
 *   - 无互动：30 分钟 / 1 小时 / 3 小时三阶段降级
 *   - 键盘：空格 → idle 姿态 2 秒；回车 → 摸头姿态 2 秒
 *
 * 本实现与原版的差异（受限于运行环境，见 README 的映射表）
 *   - 原版靠输入法宿主拿到「全局键盘 / 全局鼠标 / 窗口拖拽」，Electron 无输入法权限：
 *     全局鼠标用 screen.getCursorScreenPoint 轮询替代；全局键盘无法获取（仅窗口聚焦时生效）。
 *   - 原版有多套姿态图，这里只有一张立绘，姿态差异用 CSS 变换（倾斜/缩放/旋转/滤镜）表达。
 * ========================================================================= */
(function () {
  'use strict';

  /* ---------------- 可调参数 ---------------- */
  var DAZI_W = 104, DAZI_H = 136;   // 折叠态窗口尺寸（含 4px 余量）
  var WALK_SPEED = 42;              // 游走速度 px/s
  var CHASE_SPEED = 260;            // 追逐速度 px/s
  var CATCH_DIST = 30;              // 判定"抓到鼠标"的距离
  var RELEASE_DIST = 70;            // 鼠标移开多远后重新追
  var MOUSE_STILL_MS = 2400;        // 鼠标静止多久后放弃追逐
  var GRAVITY = 2600;               // 坠落加速度 px/s²
  var HURT_HEIGHT = 90;             // 落差超过该值判为摔伤
  var CURSOR_POLL_MS = 90;          // 全局鼠标采样间隔
  var UNACTIVE = [30 * 60e3, 60 * 60e3, 180 * 60e3]; // 30min / 1h / 3h

  /* ---------------- 运行时状态 ---------------- */
  var S = {
    active: false,
    state: 'walk',          // walk | idle | chase | caught | drag | fall | hurt | sleep
    dir: 1,                 // 1 右 / -1 左
    x: 0, y: 0,             // 窗口左上角（屏幕坐标估算值）
    vy: 0,
    raf: 0,
    lastT: 0,
    dragging: false,
    dragStartY: 0,
    caught: false,
    cursor: { x: -1, y: -1 },
    cursorMovedAt: 0,
    pollTimer: 0,
    idleTimer: 0,
    unactiveTimer: 0,
    unactiveLevel: 0,
    screen: null,           // { x, y, width, height }
    winW: DAZI_W, winH: DAZI_H,
    calibrateAt: 0
  };

  function $id(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function now() { return Date.now(); }

  /* ---------------- DOM ---------------- */
  function root() { return $id('daziWrap'); }
  function img() { return $id('daziPet'); }

  /* 朝向：整体水平镜像（原版用 scaleX 实现，见 chase.js 第 317 行注释） */
  function setFacing(dir) {
    if (S.dir === dir) return;
    S.dir = dir;
    var r = root();
    if (r) r.style.setProperty('--face', String(dir));
  }

  /* 姿态：用 CSS class 表达，具体动效在 style.css 的 #daziPet[data-pose] 规则里 */
  function setPose(pose) {
    var i = img();
    if (!i) return;
    i.dataset.pose = pose || '';
  }

  function setState(next, opts) {
    if (S.state === next) return;
    var prev = S.state;
    S.state = next;
    if (next === 'walk') {
      setPose('walk');
    } else if (next === 'chase') {
      setPose('chase');
    } else if (next === 'caught') {
      setPose('caught');
    } else if (next === 'drag') {
      setPose('drag');
    } else if (next === 'fall') {
      setPose('fall');
    } else if (next === 'hurt') {
      setPose('hurt');
      bubble('哎呀，有点痛');
      setTimeout(function () {
        if (S.state === 'hurt') setState('walk');
      }, 1600);
    } else if (next === 'sleep') {
      setPose('sleep');
    } else if (next === 'idle') {
      setPose('idle');
      var hold = (opts && opts.hold) || 2000;
      clearTimeout(S.idleTimer);
      S.idleTimer = setTimeout(function () {
        if (S.state === 'idle') setState('walk');
      }, hold);
    }
  }

  /* 气泡：复用工作台已有的 #meowBubble，避免再起一套 UI */
  function bubble(text, ms) {
    if (typeof window.showDaziBubble === 'function') {
      window.showDaziBubble(text, ms);
    }
  }

  /* ---------------- 窗口位移 ---------------- */
  function applyMove(dx, dy) {
    var ix = Math.round(dx), iy = Math.round(dy);
    if (!ix && !iy) return;
    S.x += ix; S.y += iy;
    try { window.api.moveBy(ix, iy); } catch (e) {}
  }

  /* 每 2 秒用真实窗口位置校准一次，避免浮点累积漂移 */
  function calibrate() {
    if (!window.api || !window.api.getWinPos) return;
    Promise.resolve(window.api.getWinPos()).then(function (p) {
      if (p && typeof p.x === 'number') { S.x = p.x; S.y = p.y; }
    }).catch(function () {});
  }

  function bounds() {
    var sc = S.screen || { x: 0, y: 0, width: 1920, height: 1040 };
    return {
      minX: sc.x,
      maxX: Math.max(sc.x, sc.x + sc.width - S.winW),
      groundY: Math.max(sc.y, sc.y + sc.height - S.winH)
    };
  }

  /* ---------------- 全局鼠标采样 ----------------
     原版由输入法宿主直接提供全局鼠标坐标；Electron 没有该能力，
     这里用主进程的 screen.getCursorScreenPoint() 轮询替代。 */
  function pollCursor() {
    if (!S.active) return;
    if (!window.api || !window.api.getCursor) return;
    Promise.resolve(window.api.getCursor()).then(function (c) {
      if (!c) return;
      if (c.x !== S.cursor.x || c.y !== S.cursor.y) {
        S.cursorMovedAt = now();
        if (S.state === 'caught') setState('chase');   // 鼠标又动了 → 重新追
      }
      S.cursor.x = c.x; S.cursor.y = c.y;
    }).catch(function () {});
  }

  function cursorStillMs() { return now() - S.cursorMovedAt; }

  /* ---------------- 主循环 ---------------- */
  function update(dt) {
    var b = bounds();
    var cx = S.x + S.winW / 2;
    var cy = S.y + S.winH / 2;
    var hasCursor = S.cursor.x >= 0 && S.cursor.y >= 0;

    /* 拖拽中：完全交给 app.js 的拖拽逻辑，不自动移动 */
    if (S.dragging) {
      if (S.state !== 'drag') setState('drag');
      return;
    }

    /* 坠落 */
    if (S.state === 'fall') {
      S.vy += GRAVITY * dt;
      var ny = S.y + S.vy * dt;
      if (ny >= b.groundY) {
        var hitSpeed = S.vy;
        applyMove(0, b.groundY - S.y);
        S.vy = 0;
        // 原版判定：落差超过阈值 → 受伤（HURT_HEIGHT 对应其 100px 阈值）
        if (hitSpeed > Math.sqrt(2 * GRAVITY * HURT_HEIGHT)) {
          setState('hurt');
        } else {
          setState('walk');
        }
      } else {
        applyMove(0, ny - S.y);
      }
      return;
    }

    /* 被拖拽后刚松手：从当前位置自由落体 */
    if (S.state === 'drag') { setState('fall'); S.vy = 0; return; }

    /* 追逐鼠标：距离小于 CATCH_DIST 视为抓到 */
    if (hasCursor && (S.state === 'chase' || S.state === 'caught')) {
      var tx = S.cursor.x, ty = S.cursor.y;
      var dx = tx - cx, dy = ty - cy;
      var dist = Math.sqrt(dx * dx + dy * dy);

      if (S.state === 'caught') {
        if (dist > RELEASE_DIST) { setState('chase'); }
        else if (cursorStillMs() > MOUSE_STILL_MS) { setState('sleep'); }
        return;
      }

      if (dist <= CATCH_DIST) {
        S.caught = true;
        setState('caught');
        return;
      }

      // 原版：按主轴分配步长，保证斜向速度一致（chase.js back2Chase）
      var step = CHASE_SPEED * dt;
      var sx = 0, sy = 0;
      if (dist > 0) { sx = dx / dist * step; sy = dy / dist * step; }
      var nx = clamp(S.x + sx, b.minX, b.maxX);
      var ngy = clamp(S.y + sy, b.groundY - 160, b.groundY);
      applyMove(nx - S.x, ngy - S.y);
      if (Math.abs(dx) > 4) setFacing(dx > 0 ? 1 : -1);
      if (cursorStillMs() > MOUSE_STILL_MS) setState('sleep');
      return;
    }

    /* sleep / idle / hurt：原地不动 */
    if (S.state === 'sleep' || S.state === 'idle' || S.state === 'hurt') {
      return;
    }

    /* 默认：左右游走（原版 NORMAL 状态沿 X 轴往返） */
    if (S.state !== 'walk') setState('walk');
    var vx = WALK_SPEED * S.dir * dt;
    var px = S.x + vx;
    if (px <= b.minX) { px = b.minX; setFacing(1); S.dir = 1; }
    else if (px >= b.maxX) { px = b.maxX; setFacing(-1); S.dir = -1; }
    applyMove(px - S.x, 0);

    /* 贴地修正：游走始终在地面 */
    if (Math.abs(S.y - b.groundY) > 1) applyMove(0, b.groundY - S.y);
  }

  function tick(t) {
    if (!S.active) return;
    var dt = S.lastT ? Math.min(0.06, (t - S.lastT) / 1000) : 0.016;
    S.lastT = t;
    try { update(dt); } catch (e) { /* 单帧异常不打断循环 */ }
    if (now() - S.calibrateAt > 2000) { S.calibrateAt = now(); calibrate(); }
    S.raf = requestAnimationFrame(tick);
  }

  /* ---------------- 外部接口（app.js 调用） ---------------- */
  var API = {
    WIDTH: DAZI_W,
    HEIGHT: DAZI_H,

    /* 启动：读取屏幕工作区 → 落到地面 → 开始游走 */
    start: function () {
      if (S.active) return true;
      var i = img();
      if (!i) return false;
      S.active = true;
      S.state = 'walk';
      S.dragging = false;
      S.caught = false;
      S.vy = 0;
      S.lastT = 0;
      S.unactiveLevel = 0;
      S.cursorMovedAt = now();

      var r = root();
      if (r) { r.style.display = 'block'; r.style.setProperty('--face', '1'); }
      setPose('walk');

      return Promise.all([
        Promise.resolve(window.api.getWinPos ? window.api.getWinPos() : { x: 0, y: 0 }).catch(function () { return { x: 0, y: 0 }; }),
        Promise.resolve(window.api.getScreen ? window.api.getScreen() : null).catch(function () { return null; })
      ]).then(function (res) {
        var p = res[0] || { x: 0, y: 0 };
        S.screen = res[1] || S.screen;
        S.x = p.x; S.y = p.y;
        if (!S.screen) {
          // 拿不到工作区时用窗口宽高 + 常见分辨率兜底，至少能走
          S.screen = { x: 0, y: 0, width: (window.screen.availWidth || 1920), height: (window.screen.availHeight || 1040) };
        }
        var b = bounds();
        S.winW = root() ? (root().offsetWidth || DAZI_W) : DAZI_W;
        S.winH = root() ? (root().offsetHeight || DAZI_H) : DAZI_H;
        b = bounds();
        if (Math.abs(S.y - b.groundY) > 1) applyMove(0, b.groundY - S.y);
        S.raf = requestAnimationFrame(tick);
        S.pollTimer = setInterval(pollCursor, CURSOR_POLL_MS);
        scheduleUnactive();
        return true;
      });
    },

    stop: function () {
      S.active = false;
      clearTimeout(S.idleTimer);
      clearInterval(S.pollTimer);
      clearTimeout(S.unactiveTimer);
      if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
      var r = root();
      if (r) r.style.display = 'none';
      setPose('');
    },

    isActive: function () { return S.active; },
    state: function () { return S.state; },

    /* 拖拽开始/结束：由 app.js 在原有拖拽逻辑里调用 */
    dragStart: function () {
      S.dragging = true;
      S.dragStartY = S.y;
      setState('drag');
    },
    dragEnd: function () {
      if (!S.dragging) return;
      S.dragging = false;
      S.vy = 0;
      setState('fall');
    },

    /* 单机：蹦一下 + 说话（等价原版的点击反馈） */
    tap: function () {
      if (!S.active) return;
      setState('idle', { hold: 900 });
      var r = root();
      if (r) {
        r.classList.remove('dazi-hop');
        void r.offsetWidth;
        r.classList.add('dazi-hop');
        setTimeout(function () { r.classList.remove('dazi-hop'); }, 520);
      }
    },

    /* 键盘彩蛋（原版：空格 idle / 回车 摸头） */
    keyPoke: function (which) {
      if (!S.active) return;
      setState('idle', { hold: 2000 });
      bubble(which === 'enter' ? '嘿嘿，摸头' : '在呢', 1600);
    },

    /* 主动进入追逐（右键菜单「追鼠标」） */
    startChase: function () {
      if (!S.active) return;
      S.caught = false;
      S.cursorMovedAt = now();
      setState('chase');
      bubble('我来啦', 1200);
    },

    /* 让宠物回到屏幕底部中间 */
    recenter: function () {
      if (!S.active) return;
      var sc = S.screen || { x: 0, y: 0, width: 1920, height: 1040 };
      var b = bounds();
      var tx = Math.round(sc.x + (sc.width - S.winW) / 2);
      applyMove(tx - S.x, b.groundY - S.y);
    }
  };

  /* ---------------- 无互动降级（30min / 1h / 3h，对齐 interactive.js） ---------------- */
  function scheduleUnactive() {
    clearTimeout(S.unactiveTimer);
    S.unactiveTimer = setTimeout(function () {
      if (!S.active) return;
      S.unactiveLevel++;
      if (S.unactiveLevel === 1) { setState('sleep'); bubble('有点无聊…', 3000); }
      else if (S.unactiveLevel === 2) { setState('sleep'); bubble('你还在吗', 3000); }
      else if (S.unactiveLevel === 3) { setState('sleep'); bubble('先睡一会儿', 3000); }
      scheduleUnactive();
    }, UNACTIVE[Math.min(S.unactiveLevel, UNACTIVE.length - 1)]);
  }

  /* 任何交互都重置无互动计时（原版 clearHasActionTimeout 的等价物） */
  function resetUnactive() {
    if (!S.active) return;
    S.unactiveLevel = 0;
    scheduleUnactive();
  }

  API.resetUnactive = resetUnactive;
  window.DaziPet = API;
})();
