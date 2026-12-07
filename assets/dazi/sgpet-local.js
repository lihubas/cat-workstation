/* ============================================================================
 * sgpet-local.js —— 搜狗桌宠 SDK（sgpet 1.4.7）的本地等价实现
 *
 * 用途
 *   原版 index.html 依赖 https://ife.gtimg.com/public/sgpet/sgpet-1.4.7.js，
 *   该文件会连接 h5api.sginput.qq.com / account.sogou.com 做账号校验与数据上报。
 *   本文件用纯本地逻辑实现原版页面实际使用到的全部接口，页面代码一行不改
 *   （除 index.html 里的 script 引用），即可在 Electron 里离线运行。
 *
 * 接口覆盖（对照原版所有调用点，逐一实测过）
 *   sgpet.createApp({ attach, zIndex })      ← index.html:55
 *   sgpet.actions.{CHAT, PET_INFO, RIGHT_PANEL}  ← events.js:274 / ui.js:391,482,704,741,813
 *   sgpet.storage.get(key) / set(key, val)   ← ui.js:37,75,140,599,603,623,650,657
 *
 *   app.event.on(name, cb)                   ← events.js:16~159（11 类事件）
 *   app.trigger({ action, event })           ← events.js:273 / ui.js:6 处
 *   app.close()                              ← events.js:288,530
 *   app.addIntimateVal({ action_id })        ← ui.js:718,755,842,888
 *   app.openPetMall()                        ← ui.js:734
 *   app.hidePetMessage()                     ← chase.js:22（原版已注释，保留空实现）
 *
 * 宿主桥（Electron 由 preload 注入 window.daziHost；浏览器里自动降级）
 *   setClickable(bool)  鼠标是否可点击当前窗口（控制 setIgnoreMouseEvents）
 *   hide() / quit()     藏起 / 退出桌宠
 *   getCursor()         ← 原版由输入法宿主提供全局鼠标，这里用主进程轮询
 *
 * 与原版的差异（无法等价的部分，如实标注）
 *   1. 全局键盘：搜狗靠输入法驱动拿到系统级按键；Electron 无此权限。
 *      这里退化为「窗口获得焦点时」的 keydown。全屏穿透窗通常不聚焦，
 *      因此空格/回车彩蛋实际很少触发——功能保留，可用性受限。
 *   2. 聊天 / 宠物档案 / 宠物商城：原版由搜狗宿主渲染真实业务页，
 *      这里给出本地精简版（本地规则回复 + 状态展示），不具备联网 AI 能力。
 * ========================================================================= */
(function () {
  'use strict';

  /* ══════════════ 1. 事件总线 ══════════════ */
  var _bus = Object.create(null);

  function on(name, cb) {
    if (typeof cb !== 'function') return;
    (_bus[name] || (_bus[name] = [])).push(cb);
  }

  function emit(name, payload) {
    var list = _bus[name];
    if (!list || !list.length) return;
    // 复制一份再遍历：回调里可能改动监听表
    list.slice().forEach(function (cb) {
      try { cb(payload); } catch (e) {
        console.error('[sgpet-local] 事件回调异常 <' + name + '>', e);
      }
    });
  }

  /* ══════════════ 2. 存储（原版走宿主 KV，这里用 localStorage） ══════════════ */
  var storage = {
    get: function (key) {
      try { return Promise.resolve(window.localStorage.getItem(key)); }
      catch (e) { return Promise.resolve(null); }
    },
    set: function (key, val) {
      try { window.localStorage.setItem(key, val); }
      catch (e) { /* 配额或隐私模式，静默 */ }
      return Promise.resolve(true);
    },
    remove: function (key) {
      try { window.localStorage.removeItem(key); } catch (e) {}
      return Promise.resolve(true);
    }
  };

  /* ══════════════ 3. actions 常量（值是原版字符串语义，页面只做相等比较） ══════════════ */
  var actions = {
    CHAT: 'chat',
    PET_INFO: 'pet_info',
    RIGHT_PANEL: 'right_panel',
    PET_MALL: 'pet_mall',
    SETTING: 'setting'
  };

  /* ══════════════ 4. 宿主桥 ══════════════ */
  var host = window.daziHost || null;
  var isElectron = !!(host && host.platform === 'electron');

  /* 通知宿主：当前鼠标是否需要挡住点击
     Electron 里等价于 setIgnoreMouseEvents(!clickable, { forward: true }) */
  var _clickable = null;
  function setClickable(next) {
    if (_clickable === next) return;
    _clickable = next;
    if (host && host.setClickable) {
      try { host.setClickable(next); } catch (e) {}
    }
    // 浏览器降级：切换 body 的 pointer-events，避免误挡下层
    if (!isElectron) document.documentElement.style.pointerEvents = next ? 'auto' : 'none';
  }

  /* ══════════════ 5. 命中检测 ══════════════
     原版靠 CEF 宿主的鼠标进入/离开事件；穿透窗收不到 mouseenter，
     所以这里按元素矩形自行判定，驱动原版的 enterApp / leaveApp。

     ⚠ 这里是最容易出错的地方，三个必须覆盖的场景：
       1) 拖拽中（petState 2/3）—— 窗口一旦中途穿透，mousemove/mouseup 全丢，
          表现就是"拖不动 / 松手不落地"。所以拖拽期间无条件保持可点击。
       2) 交互图标环绕在宠物四周（eat/drink/play/todo/learn/chat/info），
          它们和宠物之间有间隙；只判宠物矩形的话，鼠标一移到图标上就被判离开，
          leaveApp → hideIcon 立刻把图标收走，结果"图标闪一下就没了，点不到"。
          因此图标显示期间用它们的整体包围盒作为命中区。
       3) 气泡、待办面板、番茄钟、宿主菜单/面板也需要可点击。 */
  var _hostEls = [];   // 由 app 注册需要"可点击"的元素

  function registerHostEl(el) { if (el && _hostEls.indexOf(el) < 0) _hostEls.push(el); }
  function unregisterHostEl(el) {
    var i = _hostEls.indexOf(el);
    if (i >= 0) _hostEls.splice(i, 1);
  }

  function petRect() {
    var m = document.getElementById('main_div');
    if (!m) return null;
    var r = m.getBoundingClientRect();
    // main_div 是 200×164 的留白盒，实体只有 120×120（margin 40/44）
    // 缩到实体范围，避免鼠标离形象还很远就挡住点击
    return { left: r.left + 34, top: r.top + 38, right: r.right - 34, bottom: r.bottom - 6 };
  }

  function pointIn(r, x, y) {
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function inflate(r, d) {
    return r ? { left: r.left - d, top: r.top - d, right: r.right + d, bottom: r.bottom + d } : null;
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    var cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  }

  /* 原版页面自己创建的元素：图标、图标提示、气泡、待办面板 */
  var PET_UI_SEL = '.icon, .iconMsg, .popText, .popBg, .todo_modal, .persona_pop';

  function isOverInteractive(x, y) {
    /* ① 拖拽 / 被按住：无条件可点击。
          这一条最要紧——窗口一旦在拖拽中途穿透，后续 mousemove/mouseup 全部收不到，
          原版的 document.onmousemove/onmouseup 就断了，表现为"拖不动、松手不掉"。 */
    try {
      var st = (typeof window.handleInfo !== 'undefined' && window.handleInfo)
        ? window.handleInfo.petState : -1;
      /* 1 = 正在做动作（吃/喝/玩/学习/聊天…）。
         原版在这些动作里会先 hideIcon() 收走图标，鼠标当场就"悬空"了；
         如果这时还按矩形判定离开，leaveApp 会立刻把动作 image 复位成行走图，
         表现就是"点了图标只闪一下"。动作期间交给原版的 actionTimeout 收尾。 */
      if (st === 1 || st === 2 || st === 3) return true;
    } catch (e) {}

    /* ② 宠物本体（外扩 8px 容错，轮询有 120ms 延迟，边缘容易判脱） */
    if (pointIn(inflate(petRect(), 8), x, y)) return true;

    /* ③ 原版动态 UI：逐个判矩形；图标显示期间额外用整体包围盒兜住间隙 */
    var els = document.querySelectorAll(PET_UI_SEL);
    var box = null;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!visible(el)) continue;
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (pointIn(r, x, y)) return true;
      // 图标之间的空隙也算互动区，否则鼠标从宠物滑到图标上的过程会触发 leaveApp
      if (el.classList.contains('icon') || el.classList.contains('iconMsg')) {
        box = box
          ? { left: Math.min(box.left, r.left), top: Math.min(box.top, r.top),
              right: Math.max(box.right, r.right), bottom: Math.max(box.bottom, r.bottom) }
          : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }
    }
    if (box && pointIn(box, x, y)) return true;

    /* ④ 原版面板：待办 / 番茄钟（打开时整块区域都要可点，含遮罩）
       注意：原版 hideTodoList() 只移除 .active 类、不删节点，
       所以必须按 active/可见性判断。按"元素存在"判断会导致打开过一次之后
       整屏永久可点击——桌面就点不动了。 */
    var todo = document.getElementById('todoModal');
    if (todo && todo.classList.contains('active')) return true;   // 遮罩全屏，打开期间整屏可点
    var pomo = document.getElementById('pomodoro-container');
    if (pomo && visible(pomo) && pointIn(pomo.getBoundingClientRect(), x, y)) return true;

    /* ⑤ 宿主侧菜单 / 面板（右键菜单、聊天、档案） */
    for (var j = 0; j < _hostEls.length; j++) {
      var h = _hostEls[j];
      if (!visible(h)) continue;
      if (pointIn(h.getBoundingClientRect(), x, y)) return true;
    }
    return false;
  }

  /* 鼠标位置跟踪：优先用页面 mousemove（穿透模式下 forward 会把移动事件送进来），
     拿不到时退回宿主轮询。
     ⚠ 两个源必须互斥：一旦同时生效，页面报的是真实鼠标、轮询报的是读取值，
       两边不一致就会让命中判定来回翻转，表现为宠物在"走/停"之间高频抖动。 */
  var _lastX = -1, _lastY = -1;
  var _over = false;
  var _lastMoveAt = 0;      // 最近一次收到页面 mousemove 的时间
  var _POLL_QUIET = 400;    // mousemove 停报多久后才允许轮询接管
  var _pendingHit = null;   // 去抖：待生效的判定
  var _pendingCount = 0;
  var _lastReopen = 0;      // 图标自动重摊的节流

  /* 当前是否有原版面板挡着（有面板时不要重摊图标） */
  function anyPanelOpen() {
    var todoEl = document.getElementById('todoModal');
    if (todoEl && todoEl.classList.contains('active')) return true;
    var pomo = document.getElementById('pomodoro-container');
    if (pomo && pomo.isConnected) {
      var cs = getComputedStyle(pomo);
      if (cs.display !== 'none' && cs.visibility !== 'hidden') return true;
    }
    if (document.getElementById('sgpPanel') || document.getElementById('sgpMenu')) return true;
    return false;
  }

  /* 图标看门狗：
     原版每执行一次动作都会 hideIcon() 把图标收走（eat/drink/play/learn 分支都这样）。
     而"鼠标还在宠物上"这个状态下 _over 不会发生变化，enterApp 也就不会重跑，
     结果就是"点一次动作后图标再也不出现，必须把鼠标移开再移回来"。
     这里独立于命中状态，每 300ms 检查一次：只要鼠标还压在宠物上、
     没有面板挡着、当前是待机/静止态，就把图标重新摊开。 */
  var _wg = { runs: 0, tries: 0, ok: 0, err: null };
  setInterval(function () {
    _wg.runs++;
    try {
      // 配置可能晚于首次 showIcon 到达，这里补装（已装则直接返回）
      if (typeof window.__daziInstallWs === 'function') window.__daziInstallWs();
      // 待办面板的定位钩子同理：ui.js 晚于本文件加载，没装上就再试
      if (!window.__todoAnchored && typeof window.__daziInstallTodoAnchor === 'function') {
        window.__daziInstallTodoAnchor();
      }
      // 落地修复同理（依赖 animation.js 里的 back2Down/back2Move/playMove）
      if (!window.__dropFixed && typeof window.__daziInstallDropFix === 'function') {
        window.__daziInstallDropFix();
      }
      if (window.iconShow) return;
      if (anyPanelOpen()) return;
      var st = (window.handleInfo && window.handleInfo.petState);
      if (st !== 0 && st !== 5) return;
      if (!pointIn(inflate(petRect(), 8), _lastX, _lastY)) return;
      if (typeof window.showIcon !== 'function') return;
      _wg.tries++;
      window.showIcon();
      _wg.ok = document.getElementsByClassName('icon').length;
    } catch (e) { _wg.err = String(e && e.message); }
  }, 300);

  /* 待办清单是否打开（它是唯一带全屏遮罩的面板） */
  function todoPanelOpen() {
    var el = document.getElementById('todoModal');
    return !!(el && el.classList.contains('active'));
  }

  window.__daziResetOver = function () { _over = false; _pendingHit = null; _pendingCount = 0; };

  function syncHit(x, y, fromPoll) {
    if (fromPoll && Date.now() - _lastMoveAt < _POLL_QUIET) return;  // 页面事件健在，轮询不插手
    _lastX = x; _lastY = y;

    /* 待办清单打开期间：整屏都算可点（"点空白处关闭"依赖这一点），
       但不能驱动悬停状态机——否则任意一次轮询都会 hit=true → enterApp()
       → showIcon()，把 8 个图标重新摊在面板上（实测 1.2s 后必然复现）。
       这里只维持可点击，并把命中状态复位，这样面板一关、
       鼠标仍停在宠物上时能立刻重新进入悬停态。 */
    if (todoPanelOpen()) {
      if (!_clickable) setClickable(true);
      _over = false;
      _pendingHit = null;
      _pendingCount = 0;
      return;
    }

    /* 按下(2) / 拖拽(3) / 落地(4) 期间：只维持可点击，绝不驱动状态机。
       否则拖拽的第一次 mousemove 只要命中状态还没同步，就会走
       hit=true → enterApp() → petState=5，把原版
       `document.onmousemove` 里 `petState==2 → 3` 的分支彻底挡住，
       表现就是"拖不动"，以及松手时拿陈旧的 transx/transy 播下落动画。 */
    var ps0 = (window.handleInfo && window.handleInfo.petState);
    if (ps0 === 2 || ps0 === 3 || ps0 === 4) {
      if (!_clickable) setClickable(true);
      _over = true;                 // 拖拽结束时鼠标本来就在宠物身上
      _pendingHit = null;
      _pendingCount = 0;
      return;
    }

    var hit = isOverInteractive(x, y);

    if (hit === _over) {
      /* 命中状态没变，但图标可能已经被原版收走了：
         点任何动作图标后原版都会 hideIcon()（如 eat/drink/play 分支），
         此时鼠标还停在宠物上、_over 仍是 true，enterApp 不会重跑，
         结果就是"点一次动作，图标再也不出现，必须把鼠标移开再移回"。
         这里补一个自动重摊，0.8s 节流，且面板打开期间不做。 */
      if (hit && !window.iconShow && !anyPanelOpen() && Date.now() - _lastReopen > 800) {
        _lastReopen = Date.now();
        var st0 = (window.handleInfo && window.handleInfo.petState);
        if ((st0 === 5 || st0 === 0) && typeof window.showIcon === 'function') {
          try { window.showIcon(); } catch (e) {}
        }
      }
      _pendingHit = null; _pendingCount = 0;
      return;
    }

    /* 去抖：命中/离开都要求连续两次一致才真正切换。
       目的是滤掉「宠物正在走动时矩形扫过鼠标」这类单帧误判——
       否则会出现 走→停→走 的高频抖动，视觉上像抽搐。 */
    if (_pendingHit === hit) _pendingCount++; else { _pendingHit = hit; _pendingCount = 1; }
    if (_pendingCount < 2) return;
    _pendingHit = null; _pendingCount = 0;
    _over = hit;

    setClickable(hit);

    // 复用原版的状态机入口，保证行为与原版一致
    if (hit) {
      // 必须先装配置再 enterApp —— enterApp 内部就会调 showIcon() 读这个数组
      if (typeof window.__daziInstallWs === 'function') { try { window.__daziInstallWs(); } catch (e) {} }
      if (typeof window.enterApp === 'function') { try { window.enterApp(); } catch (e) {} }
      // 首次悬停补一句 petHoverPop（原版配了文案但没接）
      if (typeof window.__daziHoverChat === 'function') { try { window.__daziHoverChat(); } catch (e) {} }
    } else {
      if (typeof window.leaveApp === 'function') { try { window.leaveApp(); } catch (e) {} }
    }
  }

  document.addEventListener('mousemove', function (e) {
    _lastMoveAt = Date.now();
    syncHit(e.clientX, e.clientY, false);
  }, true);

  /* 宿主轮询兜底：只在页面收不到 mousemove 时启用（见上面的互斥说明） */
  if (isElectron && host.getCursor) {
    setInterval(function () {
      try {
        Promise.resolve(host.getCursor()).then(function (c) {
          if (!c || typeof c.x !== 'number') return;
          syncHit(c.x, c.y, true);
        }).catch(function () {});
      } catch (e) {}
    }, 120);
  }

  /* ══════════════ 6. 注入样式（右键菜单 / 面板） ══════════════ */
  var CSS = [
    '#sgpMenu,#sgpPanel{position:fixed;z-index:9999;font-family:"Microsoft YaHei",-apple-system,sans-serif;',
    'color:#17181a;font-size:13px;box-sizing:border-box;-webkit-user-select:none;user-select:none}',
    '#sgpMenu{background:#fff;border-radius:12px;box-shadow:0 10px 32px rgba(20,16,12,.22),0 2px 6px rgba(20,16,12,.12);',
    'padding:6px;min-width:158px;border:1px solid rgba(20,16,12,.07);transform-origin:top left;',
    'animation:sgpIn .14s cubic-bezier(.32,.72,0,1)}',
    '@keyframes sgpIn{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1)}}',
    '.sgp-item{display:flex;align-items:center;gap:9px;padding:7px 10px;border-radius:8px;cursor:pointer;',
    'white-space:nowrap;line-height:1.4;transition:background .12s}',
    '.sgp-item:hover{background:#fff3ea}',
    '.sgp-item .sgp-ic{width:15px;text-align:center;font-size:13px;color:#8a7f76;flex:0 0 auto}',
    '.sgp-sep{height:1px;background:rgba(20,16,12,.08);margin:5px 4px}',
    '.sgp-item.sgp-danger{color:#c0392b}',
    '.sgp-item.sgp-danger .sgp-ic{color:#c0392b}',
    '.sgp-item.sgp-on{background:#fff3ea;font-weight:600}',
    '#sgpPanel{background:#fff;border-radius:14px;box-shadow:0 14px 40px rgba(20,16,12,.24);',
    'border:1px solid rgba(20,16,12,.07);width:268px;overflow:hidden;animation:sgpIn .16s cubic-bezier(.32,.72,0,1)}',
    '.sgp-hd{display:flex;align-items:center;justify-content:space-between;padding:11px 13px;',
    'border-bottom:1px solid rgba(20,16,12,.07);font-weight:600;font-size:13px}',
    '.sgp-x{cursor:pointer;color:#9a9089;font-size:16px;line-height:1;padding:2px 5px;border-radius:6px}',
    '.sgp-x:hover{background:#f4f1ee;color:#4a423c}',
    '.sgp-bd{padding:11px 13px;max-height:268px;overflow:auto;line-height:1.65;font-size:12.5px}',
    '.sgp-row{display:flex;justify-content:space-between;padding:3px 0;color:#5c554f}',
    '.sgp-row b{color:#17181a;font-weight:600}',
    '.sgp-chat{display:flex;gap:6px;padding:9px 13px;border-top:1px solid rgba(20,16,12,.07)}',
    '.sgp-chat input{flex:1;min-width:0;border:1px solid #e6e0da;border-radius:9px;padding:6px 9px;',
    'font-size:12.5px;outline:none;font-family:inherit}',
    '.sgp-chat input:focus{border-color:#ff9a5c}',
    '.sgp-chat button{border:0;background:#ff9a5c;color:#fff;border-radius:9px;padding:6px 12px;',
    'font-size:12.5px;cursor:pointer;font-family:inherit}',
    '.sgp-chat button:active{transform:scale(.96)}',
    '.sgp-msg{margin:5px 0;padding:6px 9px;border-radius:9px;max-width:88%;word-break:break-word}',
    '.sgp-me{background:#fff3ea;margin-left:auto}',
    '.sgp-you{background:#f4f1ee}',
    /* ---- 待办清单面板：改为跟随宠物（原版是 fixed 居中） ---- */
    'div.todo_modal{transition:left .3s cubic-bezier(.32,.72,0,1),top .3s cubic-bezier(.32,.72,0,1),',
    'opacity .16s ease,transform .22s cubic-bezier(.32,.72,0,1);',
    'transform:translate(-50%,-50%) scale(.96);transform-origin:center bottom;opacity:0}',
    'div.todo_modal.todo-anchored{opacity:1;transform:translate(-50%,-50%) scale(1)}',
    /* 遮罩全屏变暗会把宠物一起压暗，改为完全透明：仍保留"点空白处关闭" */
    'div.todo_mask{background:transparent}'
  ].join('');

  function injectStyle() {
    if (document.getElementById('sgpStyle')) return;
    var s = document.createElement('style');
    s.id = 'sgpStyle';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  /* ══════════════ 7. 应用实例 ══════════════ */
  function createApp(opts) {
    opts = opts || {};
    injectStyle();

    var root = document.getElementById('root') || document.body;

    /* 兼容补丁：原版每个图标的 onclick 第一行都是
         rootDiv.removeChild(document.getElementById('iconmsg' + action));
       而 iconmsg 只在 mouseenter 时才创建 —— 没有鼠标进入就点击（触摸、键盘、
       脚本触发、快速点击）时会传 null 给 removeChild，抛 TypeError 把整个
       onclick 打断，表现为"图标点了没反应"。这里给 removeChild 兜一层，
       不改原版任何文件。 */
    (function patchRemoveChild() {
      if (root.__rcPatched) return;
      root.__rcPatched = true;
      var orig = root.removeChild.bind(root);
      root.removeChild = function (child) {
        if (!child) return null;
        try { return orig(child); } catch (e) { return null; }
      };
    })();

    var menuEl = null;
    var panelEl = null;
    var openPanelId = null;
    var intimate = 0;

    /* ---- 7.1 关闭所有宿主面板 ---- */
    function closeAll(silent) {
      if (menuEl) { unregisterHostEl(menuEl); menuEl.remove(); menuEl = null; }
      if (panelEl) { unregisterHostEl(panelEl); panelEl.remove(); panelEl = null; }
      if (openPanelId !== null) {
        openPanelId = null;
        if (!silent) emit('panelClose');
      }
    }

    /* ---- 7.2 右键菜单（等价原版 RIGHT_PANEL） ---- */
    function showMenu(x, y) {
      closeAll();
      injectStyle();

      var running = (typeof window.settingState !== 'undefined') ? window.settingState === 1 : true;
      var menu = document.createElement('div');
      menu.id = 'sgpMenu';
      menu.innerHTML = [
        '<div class="sgp-item" data-act="workspace"><span class="sgp-ic">▦</span>打开工作台</div>',
        '<div class="sgp-sep"></div>',
        '<div class="sgp-item" data-act="walk"' + (running ? ' class="sgp-item sgp-on"' : '') + '>',
        '<span class="sgp-ic">' + (running ? '●' : '○') + '</span>让它四处走走</div>',
        '<div class="sgp-item" data-act="stay"' + (!running ? ' class="sgp-item sgp-on"' : '') + '>',
        '<span class="sgp-ic">' + (!running ? '●' : '○') + '</span>原地待着</div>',
        '<div class="sgp-sep"></div>',
        '<div class="sgp-item" data-act="chase"><span class="sgp-ic">➤</span>追着鼠标玩</div>',
        '<div class="sgp-item" data-act="pomodoro"><span class="sgp-ic">◷</span>番茄钟</div>',
        '<div class="sgp-item" data-act="chat"><span class="sgp-ic">✎</span>和我聊聊</div>',
        '<div class="sgp-item" data-act="info"><span class="sgp-ic">ⓘ</span>宠物档案</div>',
        '<div class="sgp-sep"></div>',
        '<div class="sgp-item sgp-danger" data-act="hide"><span class="sgp-ic">◐</span>先藏起来</div>',
        '<div class="sgp-item sgp-danger" data-act="quit"><span class="sgp-ic">✕</span>退出桌宠</div>'
      ].join('');
      root.appendChild(menu);
      menuEl = menu;
      registerHostEl(menu);

      // 贴着鼠标弹出，越界时向内收
      var r = menu.getBoundingClientRect();
      var left = Math.min(x, window.innerWidth - r.width - 6);
      var top = Math.min(y, window.innerHeight - r.height - 6);
      menu.style.left = Math.max(6, left) + 'px';
      menu.style.top = Math.max(6, top) + 'px';

      openPanelId = actions.RIGHT_PANEL;
      emit('panelOpen', actions.RIGHT_PANEL);
      setClickable(true);

      menu.addEventListener('mousedown', function (e) { e.stopPropagation(); });
      menu.addEventListener('mouseup', function (e) { e.stopPropagation(); });
      menu.addEventListener('click', function (e) {
        var item = e.target.closest('.sgp-item');
        if (!item) return;
        e.stopPropagation();
        handleMenuAction(item.dataset.act);
      });
    }

    function handleMenuAction(act) {
      closeAll();
      switch (act) {
        case 'workspace':
          openWorkspaceFromIcon();
          break;
        case 'walk':
          saveRunRange(1);
          emit('settingChange', { runRange: 1 });
          break;
        case 'stay':
          saveRunRange(2);
          emit('settingChange', { runRange: 2 });
          // 已经处于静止时 events.js 的分支不会重跑，这里补一次收尾
          parkHere();
          break;
        case 'chase':
          if (typeof window.readyChase === 'function') window.readyChase();
          break;
        case 'pomodoro':
          if (typeof window.showPomodoro === 'function') window.showPomodoro();
          break;
        case 'chat':
          openChat();
          break;
        case 'info':
          openInfo();
          break;
        case 'hide':
          if (host && host.hide) { try { host.hide(); } catch (e) {} }
          else { root.style.display = 'none'; }
          break;
        case 'quit':
          if (host && host.quit) { try { host.quit(); } catch (e) {} }
          break;
      }
    }

    /* ---- 7.3 通用面板 ---- */
    function openPanel(id, title, bodyHtml, footerHtml) {
      closeAll(true);
      injectStyle();

      var p = document.createElement('div');
      p.id = 'sgpPanel';
      p.innerHTML = '<div class="sgp-hd"><span>' + title + '</span>' +
        '<span class="sgp-x">✕</span></div>' +
        '<div class="sgp-bd">' + bodyHtml + '</div>' +
        (footerHtml || '');
      root.appendChild(p);
      panelEl = p;
      registerHostEl(p);

      var r = p.getBoundingClientRect();
      var pr = petRect() || { left: 40, top: window.innerHeight - 200 };
      var left = Math.min(pr.left - r.width / 2 + 60, window.innerWidth - r.width - 8);
      var top = Math.min(pr.top - r.height - 8, window.innerHeight - r.height - 8);
      p.style.left = Math.max(6, left) + 'px';
      p.style.top = Math.max(6, top) + 'px';

      p.addEventListener('mousedown', function (e) { e.stopPropagation(); });
      p.addEventListener('mouseup', function (e) { e.stopPropagation(); });
      p.querySelector('.sgp-x').addEventListener('click', function (e) {
        e.stopPropagation(); closeAll();
      });

      openPanelId = id;
      emit('panelOpen', id);
      setClickable(true);
      return p;
    }

    /* ---- 7.4 聊天（原版 CHAT 由搜狗宿主提供，这里本地规则回复） ---- */
    var CHAT_RULES = [
      { k: /累|困|疲惫|好累/, a: ['那先歇五分钟吧', '别硬撑，我陪着', '起来走两步再回来'] },
      { k: /吃|饿|零食|喝/, a: ['我也想吃…不过我不吃东西', '你饿了就去吃，别扛着', '记得喝水'] },
      { k: /任务|工作|活|todo/i, a: ['一件一件来，不着急', '先挑最急的做', '做完记得提交'] },
      { k: /你叫|名字|你是谁/, a: ['我是你的桌面搭子', '叫我什么都行'] },
      { k: /晚安|睡觉|困了/, a: ['晚安，明天见', '早点睡，别熬'] },
      { k: /你好|hi|hello/i, a: ['在的', '嗯？需要我做什么'] },
      { k: /谢谢|感谢/, a: ['不客气', '小事'] }
    ];

    function reply(text) {
      for (var i = 0; i < CHAT_RULES.length; i++) {
        if (CHAT_RULES[i].k.test(text)) {
          var pool = CHAT_RULES[i].a;
          return pool[Math.floor(Math.random() * pool.length)];
        }
      }
      var generic = ['嗯嗯', '我听着呢', '这个我记下了', '然后呢', '慢慢说'];
      return generic[Math.floor(Math.random() * generic.length)];
    }

    function openChat() {
      var p = openPanel(actions.CHAT, '聊两句', '<div id="sgpLog"></div>',
        '<div class="sgp-chat"><input id="sgpIn" type="text" placeholder="说点什么…" maxlength="120">' +
        '<button id="sgpSend">发送</button></div>');

      var log = p.querySelector('#sgpLog');
      var input = p.querySelector('#sgpIn');
      var send = p.querySelector('#sgpSend');

      function push(text, mine) {
        var d = document.createElement('div');
        d.className = 'sgp-msg ' + (mine ? 'sgp-me' : 'sgp-you');
        d.textContent = text;
        log.appendChild(d);
        log.scrollTop = log.scrollHeight;
      }
      push('我在。', false);

      function submit() {
        var v = (input.value || '').trim();
        if (!v) return;
        push(v, true);
        input.value = '';
        setTimeout(function () {
          push(reply(v), false);
          intimate += 1;
          emit('addIntimateVal', { actionId: 7, actionValue: 1, value: intimate });
        }, 320);
      }
      send.addEventListener('click', function (e) { e.stopPropagation(); submit(); });
      input.addEventListener('keydown', function (e) {
        e.stopPropagation();
        if (e.key === 'Enter') submit();
      });
      setTimeout(function () { try { input.focus(); } catch (e) {} }, 40);
    }

    /* ---- 7.5 宠物档案 ---- */
    function openInfo() {
      var st = (typeof window.handleInfo !== 'undefined' && window.handleInfo) ? window.handleInfo.petState : 0;
      var NAMES = ['正在走动', '互动中', '被按住', '被拖动', '下落中', '静止', '气泡显示',
        '追逐鼠标', '摔疼了', '加速中', '睡觉', '展示成就'];
      var rows = [
        ['状态', NAMES[st] || ('#' + st)],
        ['爱心值', String(intimate)],
        ['行走模式', (typeof window.settingState !== 'undefined' && window.settingState === 1) ? '自动走动' : '原地待着'],
        ['图鉴数量', '1'],
        ['来源', '搜狗桌面搭子（本地版）']
      ];
      openPanel(actions.PET_INFO, '宠物档案',
        rows.map(function (r) {
          return '<div class="sgp-row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
        }).join(''));
    }

    /* ---- 7.6 原版「配好了文案但没接代码」的三类交互 ----
     *
     * init_config.json 里 petHoverPop / petClickPop / petCallActivePop 三组气泡文案、
     * 以及 otherInfo.morning 早间问候，在原始代码里 **零调用**（grep 确认过）。
     * 也就是说搜狗把内容写好了，但客户端没接上——这里按它的设计意图补齐：
     *   · 点击宠物本体 → 摸头姿态（pet_pet_dog.png）+ 随机一句点击/撒娇文案
     *   · 首次悬停     → petHoverPop 那一句（每个会话只弹一次，避免反复打扰）
     *   · 上午启动     → otherInfo.morning 早间问候
     */
    function cfg() { return (typeof window.config_data === 'object' && window.config_data) || {}; }

    function pickPopText(pool) {
      if (!pool || !pool.length) return '';
      var item = pool[Math.floor(Math.random() * pool.length)];
      return typeof item === 'string' ? item : (item && item.text) || '';
    }

    /* 点击/撒娇文案池：petClickPop + petCallActivePop.list */
    function chatPool() {
      var c = cfg(), out = [];
      if (Array.isArray(c.petClickPop)) out = out.concat(c.petClickPop);
      if (c.petCallActivePop && Array.isArray(c.petCallActivePop.list)) {
        out = out.concat(c.petCallActivePop.list);
      }
      return out.filter(function (x) { return x && x.text; });
    }

    var _poked = false;
    function pokePet() {
      var pool = chatPool();
      var text = pickPopText(pool);

      if (text && typeof window.showPop === 'function') {
        try { window.showPop(text, 4200, -118); } catch (e) {}   // 抬高避开图标环
      }

      /* 这里原本会切到 pet_pet_dog.png 做"摸头姿态"。
         实测这条路是「松手冒出一张破图」的唯一来源：
         pet_pet_dog.png 是 1.9MB 的 APNG，冷切图那一下解码失败时
         浏览器会把 img 画成"破图图标 + 文件名 pet_pet_dog.png"，
         而且 pokePet 恰好挂在 mouseup 上，和用户看到的时机完全吻合。
         点击反馈保留（气泡 + 好感度），不再切这张图。 */

      // 原版 addIntimateVal 的等价计数
      intimate += 1;
      emit('addIntimateVal', { actionId: 1, actionValue: 1, value: intimate });

      _poked = true;
      setTimeout(function () {
        _poked = false;
        var st = (window.handleInfo && window.handleInfo.petState);
        // 仍停在宠物身上 → 回到静止图；否则回到正常行走
        if (st === 5 || st === 1) {
          if (typeof window.stopMove === 'function') { try { window.stopMove(); } catch (e) {} }
        } else if (typeof window.back2Normal === 'function') {
          try { window.back2Normal(); } catch (e) {}
        }
      }, 2000);
    }

    /* 捕获阶段先于原版 document.onmouseup：
       petState === 2 表示"按下但没拖动"，才是真正的点击；拖拽结束时是 4，要放过。 */
    document.addEventListener('mouseup', function (e) {
      if (e.button !== 0) return;
      var t = e.target;
      if (!t || !t.closest) return;
      if (!t.closest('#pet_img')) return;            // 只认宠物本体，图标/面板各自有处理
      var st = (window.handleInfo && window.handleInfo.petState);
      if (st !== 2) return;                          // 拖拽(3/4)或其它状态不算点击
      pokePet();
    }, true);

    var _hoverPopped = false;
    function hoverChat() {
      if (_hoverPopped) return;
      var c = cfg();
      var text = pickPopText(c.petHoverPop);
      if (!text || typeof window.showPop !== 'function') return;
      _hoverPopped = true;
      try { window.showPop(text, 4000, -118); } catch (e) {}   // 抬高避开图标环
    }

    function morningGreet() {
      var h = new Date().getHours();
      if (h < 5 || h >= 11) return;                  // 只在上午问候
      var c = cfg();
      if (!c.otherInfo || !c.otherInfo.morning) return;
      var m = c.otherInfo.morning;
      if (typeof window.showPop === 'function') {
        try { window.showPop(m.text, m.during || 3000, -78); } catch (e) {}
      }
    }

    // 供外层 syncHit 调用（它在本闭包之外）
    window.__daziHoverChat = hoverChat;

    /* ---- 7.6b 工作台入口：作为图标环的第 8 个成员 ----
     *
     * 原版 7 个图标围绕宠物呈上半椭圆（中心约 (78,80)，rx≈76 / ry≈79），
     * 相邻间隔 30°，40px 图标刚好不重叠。直接往里塞第 8 个会挤成 26°，
     * 所以把椭圆放大到 rx=95 / ry=85 后 8 点均分（相邻 ≈39px），
     * 工作台落在最左端——也就是用户箭头所指的位置。
     *
     * 为什么覆盖 config_data.petMaterials 而不是手动 append：
     *   showIcon() 是按这个数组一次性铺图标 + 绑事件的，走原版通道才能和
     *   其它 7 个享受同样的 hover 缩放、hideIcon 清理、位置基准。
     *   mouseenter 会去加载 pet_btn_workspace_msg.png，所以补了一张 1×1 透明占位图。
     */
    var RING8 = [
      { action: 'workspace', left: -17, top: 80 },
      { action: 'eat',       left:  -8, top: 43 },
      { action: 'drink',     left:  19, top: 14 },
      { action: 'play',      left:  57, top: -3 },
      { action: 'todo',      left:  99, top: -3 },
      { action: 'learn',     left: 137, top: 14 },
      { action: 'chat',      left: 164, top: 43 },
      { action: 'info',      left: 173, top: 80 }
    ];

    function installWorkspaceIcon() {
      var c = cfg();
      if (!c || !Array.isArray(c.petMaterials)) return false;
      if (c.__ws8) return true;
      c.__ws8 = true;
      c.petMaterials = RING8;
      return true;
    }
    window.__daziInstallWs = installWorkspaceIcon;

    function openWorkspaceFromIcon() {
      try { if (typeof window.hideIcon === 'function') window.hideIcon(); } catch (e) {}
      try { if (window.handleInfo) window.handleInfo.petState = 5; } catch (e) {}
      if (host && typeof host.openWorkspace === 'function') {
        try { host.openWorkspace(); return; } catch (e) {}
      }
      // 浏览器预览（无 Electron 宿主）时的兜底
      try { window.open('index.html', '_blank'); } catch (e) {}
    }

    /* 点击接管：workspace 不属于原版任何分支，走 else 里的 petActionsListOperate
       匹配不到，等于没反应。这里用 document 捕获阶段单独处理它。 */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t) return;
      var el = (t.id === 'iconworkspace') ? t
             : (t.closest && t.closest('#iconworkspace'));
      if (!el) return;
      e.stopPropagation();
      e.preventDefault();
      openWorkspaceFromIcon();
    }, true);

    /* ---- 7.6c 待办清单面板：跟随宠物定位 ----
     *
     * 原版 .todo_modal 是 `position: fixed; top:50%; left:50%`，永远钉在屏幕正中，
     * 和宠物完全脱节——宠物在右边走动，清单却飘在屏幕中央（用户反馈"固定显示在屏幕正中间"）。
     *
     * 改为：面板锚定在宠物正上方，并随宠物移动。
     *   · 水平：与宠物本体中心对齐，靠近屏幕边缘时自动夹住不越界
     *   · 垂直：优先放在宠物上方（留 10px 间隙，不压住本体）；上方放不下才翻到下方
     *   · 仍沿用 CSS 的 translate(-50%,-50%)，所以 left/top 写的是"面板中心点"。
     *     这一点必须保持——.todo_close_btn 是 position:fixed，
     *     它正是靠祖先 transform 才能锚在面板右上角，而不是飞到屏幕角落。
     */
    var TODO_GAP = 10;       // 面板与宠物本体的间隙
    var TODO_MARGIN = 8;     // 面板距屏幕边缘的最小距离
    var _todoTimer = 0;
    var _todoLast = null;

    /* 宠物"本体"矩形：优先用 pet_img（120×120 的可见形象）。
       main_div 是 200×164 的留白盒，用它会让面板离宠物很远。 */
    function petBodyRect() {
      var img = document.getElementById('pet_img');
      if (img) {
        var r = img.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return r;
      }
      var md = document.getElementById('main_div');
      return md ? md.getBoundingClientRect() : null;
    }

    function placeTodo(instant) {
      var modal = document.getElementById('todoModal');
      if (!modal || !modal.classList.contains('active')) return;
      var p = petBodyRect();
      if (!p) return;

      var W = modal.offsetWidth || 300;
      var H = modal.offsetHeight || 300;
      var vw = window.innerWidth || document.documentElement.clientWidth;
      var vh = window.innerHeight || document.documentElement.clientHeight;

      // 水平：以宠物本体中心为准，再夹进视口
      var left = (p.left + p.width / 2) - W / 2;
      var maxLeft = Math.max(TODO_MARGIN, vw - W - TODO_MARGIN);
      left = Math.min(Math.max(left, TODO_MARGIN), maxLeft);

      // 垂直：优先宠物上方；上方空间不够就翻到下方，最后兜底夹进视口
      var top = p.top - TODO_GAP - H;
      if (top < TODO_MARGIN) {
        top = p.bottom + TODO_GAP;
        if (top + H > vh - TODO_MARGIN) {
          top = Math.max(TODO_MARGIN, vh - H - TODO_MARGIN);
        }
      }

      // CSS 用 translate(-50%,-50%) 定位，这里换算成中心点
      var cx = Math.round(left + W / 2);
      var cy = Math.round(top + H / 2);

      if (!instant && _todoLast && _todoLast[0] === cx && _todoLast[1] === cy) return;
      _todoLast = [cx, cy];

      if (instant) {
        // 首次落位不要动画：否则会从屏幕正中滑过去，很怪
        modal.style.transition = 'none';
        modal.style.left = cx + 'px';
        modal.style.top = cy + 'px';
        void modal.offsetWidth;          // 强制回流，让新位置立即生效
        modal.style.transition = '';     // 交还给样式表里的过渡
      } else {
        modal.style.left = cx + 'px';
        modal.style.top = cy + 'px';
      }
    }

    function followTodo() {
      if (_todoTimer) return;
      _todoTimer = setInterval(function () { placeTodo(false); }, 80);
    }
    function unfollowTodo() {
      if (_todoTimer) { clearInterval(_todoTimer); _todoTimer = 0; }
      _todoLast = null;
      var m = document.getElementById('todoModal');
      if (m) m.classList.remove('todo-anchored');
    }

    /* 包一层 showTodoList / hideTodoList，不改原版文件：
       全局函数声明就是 window 上的属性，重新赋值后
       原版里的 `showTodoList()` 与内联 onclick="hideTodoList()" 都会走到这里。 */
    function installTodoAnchor() {
      if (window.__todoAnchored) return true;
      if (typeof window.showTodoList !== 'function' ||
          typeof window.hideTodoList !== 'function') return false;
      window.__todoAnchored = true;

      var origShow = window.showTodoList;
      var origHide = window.hideTodoList;

      window.showTodoList = function () {
        var ret = origShow.apply(this, arguments);
        /* 立即收起图标环：原版 todo 分支只调 interactiveTimeout()（延时收），
           期间 8 个图标会散在面板下沿，和面板叠在一起很难看。 */
        try { if (typeof window.hideIcon === 'function') window.hideIcon(); } catch (e) {}
        placeTodo(true);            // 先落到宠物上方（此时面板已 active）
        followTodo();               // 之后每 80ms 跟随一次
        var m = document.getElementById('todoModal');
        if (m) m.classList.add('todo-anchored');   // 定位完成才显形，避免闪在屏幕中央
        return ret;
      };
      window.hideTodoList = function () {
        unfollowTodo();
        var ret = origHide.apply(this, arguments);
        /* 遮罩期间命中状态被强制复位过；关掉后把 _over 也置 false，
           鼠标若仍停在宠物上，下一次 syncHit 会重新走 enterApp → 摊开图标。 */
        try {
          if (window.__daziResetOver) window.__daziResetOver();
        } catch (e) {}
        return ret;
      };

      window.addEventListener('resize', function () { placeTodo(true); });
      return true;
    }
    window.__daziInstallTodoAnchor = installTodoAnchor;
    /* 调试口：控制台里 __daziTodoDebug() 可看待办面板的定位状态 */
    window.__daziTodoDebug = function () {
      var m = document.getElementById('todoModal');
      return {
        followTimer: _todoTimer,
        lastPos: _todoLast,
        active: !!(m && m.classList.contains('active')),
        anchored: !!(m && m.classList.contains('todo-anchored')),
        inlineLeft: m ? m.style.left : null,
        inlineTop: m ? m.style.top : null
      };
    };

    /* ---- 7.6d 拖拽落地：停在落点直接走，不再播"下落 / 受伤"图 ----
     *
     * 原版 back2Down 做三件事：换成 pet_down.png → 播 pet-move-down 从天而降 →
     * 落完若落差 >100px 再播 pet_hurt。三个问题，也是用户反馈的两个 bug 的根因：
     *
     *   ① 松手瞬间图片突然变成"躺倒"，看起来就是"又冒出来一张图"；
     *   ② pet-move-down 是 iteration-count:1 + fill-mode:forwards 的一次性动画。
     *      只要中途被 leaveApp → back2Normal → playMove() 打断
     *      （playMove 只改图片和 animation-play-state，**不碰 animationName**），
     *      animationName 就永远停在下落关键帧上 → 宠物定在落点、显示走路图、却再也不动；
     *   ③ 它总是把宠物拉回底部基线，从别处拖过去也会被拽回任务栏。
     *
     * 现在改为：把"新基线"设在落点（改 bottom），清掉一次性动画，直接恢复行走。
     */

    /* 把"应该在走却没在走"的宠物拉回行走。
       只在 petState === 0（行走态）时动手，静止/睡觉/动作/面板期间一概不碰。 */
    function resumeWalk() {
      var md = document.getElementById('main_div');
      if (!md) return;
      var st = (window.handleInfo && window.handleInfo.petState);
      if (st !== 0) return;
      if (window.panelOpen || window.rightPanel) return;

      var n = md.style.animationName;
      if (n === 'none' || (n && n !== 'pet-move')) {
        // 残留的一次性动画（pet-move-down 等）：清空内联值，
        // 交还给 class .main_div_animation 里定义的 pet-move
        md.style.animationName = '';
        md.style.animationDuration = '';
        md.style.animationDelay = '';
        md.style.animationFillMode = '';
        md.style.animationIterationCount = '';
        md.style.animationTimingFunction = '';
      }
      if (md.style.animationPlayState !== 'running') {
        md.style.animationPlayState = 'running';
      }
    }
    window.__daziResumeWalk = resumeWalk;

    /* ---- 7.6e 破图守卫：任何图片加载失败都不许画出"破图 + 文件名" ----
     *
     * 原版把 400×400 的 APNG 直接塞进 120×120 的 img，切图那一瞬要 fetch + 解码
     * 1~2MB。某些机器/显卡上解码会失败，于是浏览器渲染成
     * 「破图图标 + 文件名（pet_pet_dog.png 之类）」——就是用户看到的"冒出一张图"。
     *
     * 这里做两件事，与失败原因无关，永远兜得住：
     *   ① 捕获阶段监听 error：失败的 img 立刻 visibility:hidden，绝不参与绘制；
     *   ② 如果失败的是主图，自动回退到 pet_still.png（只回退一次，避免死循环）。
     */
    function installBrokenImgGuard() {
      if (window.__imgGuard) return;
      window.__imgGuard = true;

      document.addEventListener('error', function (e) {
        var el = e.target;
        if (!el || el.tagName !== 'IMG') return;

        // 主图失败 → 换成静止图（静止图同样失败就算了，隐藏并由下一帧恢复）
        if (el.id === 'pet_img') {
          if (!el.__fellBack) {
            el.__fellBack = true;
            var prefix = (typeof window.img_prefix_src === 'string')
              ? window.img_prefix_src : './build/client/pc-pet/assets/';
            try { el.src = prefix + 'pet_still.png'; return; } catch (e2) {}
          }
        }
        // 其它图（图标 / 提示图 / 姿态图）失败：直接隐藏，不留破图框
        try { el.style.visibility = 'hidden'; } catch (e3) {}
      }, true);
    }

    /* 让主进程对整窗做一次重绘。
       透明无边框窗在 Windows 上移动内容后，旧位置偶尔会留下"残影"
       （看起来像多出一只宠物）。重绘一次即可抹掉。 */
    function repaintBurst() {
      if (!host || typeof host.repaint !== 'function') return;
      [0, 150, 420].forEach(function (d) {
        setTimeout(function () {
          try { host.repaint(); } catch (e) {}
        }, d);
      });
    }

    /* ---- 7.6d 启动姿态：原地待着 / 四处走走 ----
       runRange 是原版自带的设置项（events.js 的 settingChange 分支）：
         1 = 行走（petState 0 + playMove）
         2 = 静止（petState 5 + stopMove）
       默认给 2，让桌宠启动后原地待着，不再一开机就左右溜达。 */
    /* 偏好存在主进程（tasks.json 的 settings.dazi）：
       file:// 页面的 localStorage 跨进程重启会丢，写它等于没记。
       默认值是「原地待着」，只有用户主动切过「四处走走」才改。 */
    var pref = { runRange: 2, stayX: null };
    function readRunRange() { return pref.runRange === 1 ? 1 : 2; }
    function saveRunRange(v) {
      pref.runRange = v === 1 ? 1 : 2;
      if (host && host.setPref) { try { host.setPref({ runRange: pref.runRange }); } catch (e) {} }
    }
    function readStayX() { return pref.stayX; }
    function saveStayX(x) {
      if (!isFinite(x)) return;
      var nx = Math.round(x);
      if (nx === pref.stayX) return;   // 没挪动就不落盘
      pref.stayX = nx;
      if (host && host.setPref) { try { host.setPref({ stayX: pref.stayX }); } catch (e) {} }
    }
    /* 记下当前位置：x 不是数字时按元素实际位置补，避免把 NaN 存进去 */
    function rememberPos(x) {
      var md = document.getElementById('main_div');
      if (!isFinite(x) && md) x = md.getBoundingClientRect().left;
      saveStayX(x);
    }

    /* 启动前把偏好拉下来；IPC 卡住也要在 400ms 内放行，不能让桌宠出不来 */
    function loadPref(done) {
      var fin = (function () {
        var called = false;
        return function () { if (!called) { called = true; (done || function () {})(); } };
      })();
      if (!host || typeof host.getPref !== 'function') { fin(); return; }
      var guard = setTimeout(fin, 400);
      try {
        Promise.resolve(host.getPref()).then(function (p) {
          if (p) {
            pref.runRange = p.runRange === 1 ? 1 : 2;
            if (typeof p.stayX === 'number' && isFinite(p.stayX)) pref.stayX = p.stayX;
          }
        }).catch(function () {}).then(function () {
          clearTimeout(guard);
          fin();
        });
      } catch (e) { clearTimeout(guard); fin(); }
    }
    function isStayMode() { return window.settingState === 2; }
    /* 停在当前位置：切静止图 + 暂停动画，不动 transform。
       位置记录放这里 —— 拖拽结束实际走的是原版 back2Normal，不一定经过
       back2Down / back2Move，只有把"记位置"挂在统一收口处才不漏。 */
    function parkHere() {
      try { rememberPos(); } catch (e) {}
      try { if (window.handleInfo) window.handleInfo.petState = 5; } catch (e) {}
      try { if (typeof window.stopMove === 'function') window.stopMove(); } catch (e) {}
    }
    /* 从右侧留出图标环的宽度。
       原版 move_right_X = innerWidth - 174，宠物容器右边缘正好压在屏幕边上，
       悬停弹出的图标环（半径约 95）最右那几颗会被窗口裁掉。留到 230 就不会了。 */
    function fixRightBound() {
      try {
        if (typeof window.move_right_X !== 'number') return;
        if (window.innerWidth < 520) return;         // 窗口太窄时不折腾
        window.move_right_X = window.innerWidth - 230;
      } catch (e) {}
    }
    /* 启动定位：回上次拖到的位置，没有就贴右（此时已留出图标环空间） */
    function applyStayHome() {
      var md = document.getElementById('main_div');
      if (!md) return;
      var lo = (typeof window.move_left_X === 'number') ? window.move_left_X : -54;
      var hi = (typeof window.move_right_X === 'number') ? window.move_right_X : (window.innerWidth - 230);
      var x = readStayX();
      if (x == null) x = hi;
      x = Math.min(Math.max(x, lo), hi);
      // 清掉 pet-move 的一次性帧，让 inline transform 成为唯一位置来源
      md.style.animationName = 'none';
      md.style.animationDuration = '0s';
      md.style.animationDelay = '0s';
      md.style.animationFillMode = '';
      md.style.animationIterationCount = '';
      md.style.transform = 'translateX(' + Math.round(x) + 'px)';
      parkHere();
    }

    function installDropFix() {
      if (window.__dropFixed) return true;
      if (typeof window.back2Down !== 'function') return false;
      window.__dropFixed = true;

      var origBack2Down = window.back2Down;
      var origBack2Move = typeof window.back2Move === 'function' ? window.back2Move : null;
      var origPlayMove = typeof window.playMove === 'function' ? window.playMove : null;

      window.back2Down = function (startX, startY) {
        var md = document.getElementById('main_div');
        if (!md) return origBack2Down.apply(this, arguments);

        /* 坐标兜底：transx/transy 只在 `petState==3` 的 mousemove 里写过，
           拖拽没真正进入 state 3 时它们是 0 或上一次的陈旧值，
           直接用就会让宠物瞬移到奇怪的位置（用户看到的"多出一张图"）。 */
        if (!isFinite(startX)) {
          startX = md.getBoundingClientRect().left;
        }
        if (!isFinite(startY)) {
          var tm = /translate\(\s*([-0-9.]+)px\s*,\s*([-0-9.]+)px\s*\)/.exec(md.style.transform || '');
          startY = tm ? parseFloat(tm[2]) : 0;
        }
        var lo = (typeof window.move_left_X === 'number') ? window.move_left_X : -54;
        var hi = (typeof window.move_right_X === 'number') ? window.move_right_X : (window.innerWidth - 174);
        startX = Math.min(Math.max(startX, lo), hi);

        // 落点相对底部基线的高度（向上为负 → 抬升量）
        var lift = Math.max(0, -startY);

        // 清掉挣扎 / 下落残留的一次性动画
        md.style.animationName = 'none';
        md.style.animationDuration = '0s';
        md.style.animationDelay = '0s';
        md.style.animationFillMode = '';
        md.style.animationIterationCount = '';
        md.style.animationPlayState = 'paused';

        // 新基线设在落点：行走关键帧只动 translateX，bottom 会一直保留
        md.style.bottom = lift + 'px';
        md.style.transform = 'translate(' + startX + 'px, 0px)';
        void md.offsetHeight;          // 强制回流，让新基线立即生效

        // 原地待着模式：拖完就停在落点，不再自动走起来
        if (isStayMode()) {
          rememberPos(startX);   // 记住你把它放哪了，下次启动还回这个位置
          parkHere();
          repaintBurst();
          return;
        }

        // 立即回到行走，不播下落、不播受伤
        if (window.handleInfo) window.handleInfo.petState = 0;
        if (window.back2Move) {
          // back2Move 会按当前 X 算好负延时，接着当前位置继续走，不会跳
          window.back2Move(startX, '50.5265s', null, 'pet-move');
        }
        resumeWalk();
        // 落点整体换过基线，透明窗旧位置可能留残影 → 连续重绘几次抹掉
        repaintBurst();
      };

      // back2Move 自己从不设置 animation-play-state，补一步，避免"关键帧对了但暂停着"
      if (origBack2Move) {
        window.back2Move = function () {
          // 原地待着时任何"走起来"的调用都要拦住，否则拖一下又自己溜达了
          if (isStayMode()) { rememberPos(arguments[0]); parkHere(); return; }
          var ret = origBack2Move.apply(this, arguments);
          resumeWalk();
          return ret;
        };
      }

      /* 关键：抬升是用 inline bottom 表示的，而原版拖拽算的是
         `transy = rect.top - move_init_Y + disy`（rect.top 里已经含了 bottom 的抬升）。
         如果不管，第二次拖拽就会把抬升算两遍 → 一起手宠物向上跳一截。
         做法：拖拽真正启动（state 2→3，readyStruggle 那一刻）先把 bottom 归零，
         抬升完全交给紧接着要写入的 transform，公式就自洽了。 */
      var origStruggle = typeof window.readyStruggle === 'function' ? window.readyStruggle : null;
      if (origStruggle) {
        window.readyStruggle = function () {
          var md = document.getElementById('main_div');
          if (md) md.style.bottom = '0px';
          return origStruggle.apply(this, arguments);
        };
      }

      // playMove 只换图 + play-state，不动 animationName；挂上修复再兜一次
      if (origPlayMove) {
        window.playMove = function () {
          // 静止模式下不换"走路图"、不放开动画，只把姿态收回 still
          if (isStayMode()) { parkHere(); return; }
          var ret = origPlayMove.apply(this, arguments);
          resumeWalk();
          return ret;
        };
      }

      /* 拖拽落点兜底：原版 mouseup 可能直接走 back2Normal → stopMove，
         不经过 back2Down / back2Move，位置就记不下来。松手后统一补一次。 */
      document.addEventListener('mouseup', function (e) {
        if (!isStayMode()) return;
        if (e.button !== 0) return;
        setTimeout(function () { try { rememberPos(); } catch (err) {} }, 90);
      }, true);

      /* 看门狗：万一还有别的路径把一次性动画留了下来（比如受伤、玩耍结束的定时器），
         每 600ms 检查一次，状态该走却没动就修回来。 */
      setInterval(function () {
        try { resumeWalk(); } catch (e) {}
      }, 600);

      return true;
    }
    window.__daziInstallDropFix = installDropFix;
    window.__daziImgGuard = installBrokenImgGuard;

    /* ---- 7.7 对外实例 ---- */
    var app = {
      event: { on: on },
      zIndex: opts.zIndex || 1,
      attach: opts.attach || null,

      trigger: function (payload) {
        payload = payload || {};
        if (payload.action === actions.RIGHT_PANEL) {
          var ev = payload.event || {};
          showMenu(ev.clientX || _lastX || 200, ev.clientY || _lastY || 200);
        } else if (payload.action === actions.CHAT) {
          openChat();
        } else if (payload.action === actions.PET_INFO) {
          openInfo();
        } else if (payload.action === actions.PET_MALL) {
          app.openPetMall();
        }
      },

      close: function () { closeAll(); },

      addIntimateVal: function (o) {
        intimate += 1;
        emit('addIntimateVal', {
          actionId: (o && o.action_id) || 0,
          actionValue: 1,
          value: intimate
        });
      },

      openPetMall: function () {
        openPanel(actions.PET_MALL, '装扮商城',
          '<div class="sgp-row"><span>当前装扮</span><b>默认形象</b></div>' +
          '<div style="color:#8a8078;margin-top:6px;line-height:1.6">' +
          '原版的商城需要连接搜狗账号；本地版本不联网，因此只展示当前装扮。</div>');
      },

      hidePetMessage: function () { /* 原版即空实现（chase.js:22 被注释） */ }
    };

    /* ---- 7.8 启动时序 ----
       index.html 里 createApp 早于所有 pages/*.js 执行，
       而 initEventListeners() 在 main.js 顶层调用。必须等脚本全部就绪
       再派发 inited，否则监听器还没挂上，hasSet 永远停在 -1，
       原版所有交互都会被 `if (hasSet === 0) return;` 挡住。 */
    function ensureWorkspaceInstalled() {
      if (typeof window.__daziInstallWs === 'function') window.__daziInstallWs();
    }

    function boot() {
      /* 先把所有姿态图打进缓存再放开交互。
         原版切图是直接改 img.src，而 pet_still.png 有 1.3MB，
         冷读那一瞬间浏览器会显示 alt 文本（截图里那个破图 + "pet_still.png" 就是这个）。
         预加载后切图命中内存缓存，不会再露出 alt。 */
      preloadPetImages();

      var petInfo = { has_set: 1, curr_use_commodity_id: '' };
      var userInfo = { userId: 'local', nickname: '本机用户' };
      emit('inited', { userInfo: userInfo, petInfo: petInfo });
      emit('hasSetReady', { has_set: 1 });
      /* 启动姿态：默认「原地待着」(runRange = 2)，右键菜单改过就按上次的选择。
         原版 common.js 里 settingState 默认是 1（行走），启动时若 emit 1 就会立刻到处走，
         这里改成读偏好，默认给 2。 */
      fixRightBound();
      var startRange = readRunRange();
      emit('settingChange', { runRange: startRange });
      if (startRange === 2) setTimeout(applyStayHome, 80);

      // 等 init_config.json 加载完再读文案（main.js 里是异步 fetch）
      setTimeout(function () {
        try { morningGreet(); } catch (e) {}
        try { ensureWorkspaceInstalled(); } catch (e) {}
        try { installTodoAnchor(); } catch (e) {}
        try { installDropFix(); } catch (e) {}
        try { installBrokenImgGuard(); } catch (e) {}
      }, 900);
    }

    /* 预加载原版用到的全部姿态图（顺序与 changeMainImg 的取值一致） */
    function preloadPetImages() {
      var prefix = (typeof window.img_prefix_src === 'string')
        ? window.img_prefix_src : './build/client/pc-pet/assets/';
      ['still', 'animation', 'down', 'hurt', 'eat', 'drink', 'play',
       'struggle', 'chase', 'idle', 'pet_dog', 'unactive_30min',
       'unactive_1h', 'unactive_3h'].forEach(function (n) {
        try { var im = new Image(); im.src = prefix + 'pet_' + n + '.png'; } catch (e) {}
      });
      // 交互图标也一并预热，避免悬停时图标一个个空着加载
      ['eat', 'drink', 'play', 'todo', 'learn', 'chat', 'info'].forEach(function (n) {
        try { var im2 = new Image(); im2.src = prefix + 'pet_btn_' + n + '.png'; } catch (e) {}
      });
    }

    if (document.readyState === 'complete') {
      setTimeout(function () { loadPref(boot); }, 60);
    } else {
      window.addEventListener('load', function () { setTimeout(function () { loadPref(boot); }, 60); });
    }

    /* ---- 7.9 全局键盘（降级实现，见文件头说明） ---- */
    document.addEventListener('keydown', function (e) {
      if (e.keyCode === 32 || e.keyCode === 13) {
        emit('keyboard', { key: e.keyCode });
      }
    });

    /* ---- 7.10 点击事件转发（原版 console.log 用） ---- */
    document.addEventListener('mousedown', function (e) {
      emit('globalMouseDown', { x: e.clientX, y: e.clientY, button: e.button });
    }, true);

    return app;
  }

  /* ══════════════ 8. 导出 ══════════════ */
  /* 调试口：控制台里 __daziDebug() 可看到命中判定的实时依据 */
  window.__daziDebug = function () {
    var r = petRect();
    return {
      lastX: _lastX, lastY: _lastY, over: _over,
      petRect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] : null,
      inPet: pointIn(r, _lastX, _lastY),
      iconShow: !!window.iconShow,
      petState: (window.handleInfo && window.handleInfo.petState),
      clickable: _clickable,
      watchdog: _wg
    };
  };

  window.sgpet = {
    version: '1.4.7-local',
    createApp: createApp,
    actions: actions,
    storage: storage
  };

  console.log('[sgpet-local] 本地 SDK 已就绪（离线实现，不联网、不校验账号）');
})();
