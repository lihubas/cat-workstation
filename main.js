const { app, BrowserWindow, ipcMain, Notification, shell, screen, dialog, Tray, Menu, session, net, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile, execFileSync } = require('child_process');

/* ==========================================================
   数据目录统一（关键！）
   ----------------------------------------------------------
   源码模式跑时 app.name = package.json 的 name → %APPDATA%\cat-workstation；
   打包版（特别是便携版）跑时 app.name 会变成 "Electron" → %APPDATA%\Electron，
   于同一台机器上出现两个数据目录：任务数、布局、设置全都不一样，
   表现就是「每天启动看到的版本不一样」。

   这里显式把 userData 钉死在一个路径，任何模式、任何版本都读同一份数据。
   必须放在所有 app.getPath('userData') 调用之前（本文件最顶部）。
   ========================================================== */
const DATA_DIR_NAME = 'cat-workstation';
try {
  app.setPath('userData', path.join(app.getPath('appData'), DATA_DIR_NAME));
} catch (e) {
  console.error('setPath(userData) failed', e);
}

let win = null;
let posTimer = null;
let lastNotifyDate = '';

app.disableHardwareAcceleration(); // 避免 GPU 环境异常导致崩溃
app.commandLine.appendSwitch('no-sandbox'); // 部分受限环境下渲染进程会被杀掉
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // 允许喵喵叫自动播放

// AI 内嵌 webview：新窗口/弹窗（登录跳转、target=_blank）统一放回当前 webview 打开，不外跳
app.on('web-contents-created', (e, wc) => {
  if (wc.getType() === 'webview') {
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) wc.loadURL(url).catch(() => {});
      return { action: 'deny' };
    });
    wc.on('render-process-gone', (e2, d) => log('webview gone: ' + JSON.stringify(d)));
  }
});

/* 类型分值：以 settings.cats 为准（渲染层可改），这里只做兜底默认。
   缓存按 cats 的 JSON 串失效，避免每次都重算。 */
const CAT_DEFAULT = [
  { id: 'main', label: '主图', pts: 80 },
  { id: 'video', label: '视频', pts: 50 },
  { id: 'sku', label: 'sku', pts: 5 }
];
const CAT_LEGACY = { '主图': 'main', '视频': 'video', 'sku': 'sku' };
let _catsKey = '', _catsMap = null;

function catsMapOf(st) {
  const raw = (st && st.settings && Array.isArray(st.settings.cats)) ? st.settings.cats : null;
  const key = JSON.stringify(raw || '');
  if (key === _catsKey && _catsMap) return _catsMap;
  const map = {};
  CAT_DEFAULT.forEach(c => { map[c.id] = { id: c.id, label: c.label, pts: c.pts }; });
  /* 用户新增的类型也要进表：不能再用「只认默认 id」的过滤，
     否则 Excel 导出和月底提醒会把新类型的积分算成 0 */
  (raw || []).forEach(c => {
    if (!c || !c.id) return;
    const id = String(c.id);
    const lb = String(c.label || '').trim();
    const pv = Number(c.pts);
    map[id] = {
      id: id,
      label: lb ? lb.slice(0, 8) : (map[id] ? map[id].label : '未命名'),
      pts: isFinite(pv) ? Math.max(0, Math.round(pv)) : 0
    };
  });
  _catsKey = key;
  _catsMap = map;
  return map;
}
function rateOf(st, key) {
  const m = catsMapOf(st);
  const id = CAT_LEGACY[key] || key;
  return m[id] ? m[id].pts : 0;
}
function labelOf(st, key) {
  const m = catsMapOf(st);
  const id = CAT_LEGACY[key] || key;
  return m[id] ? m[id].label : String(key);
}

// ---------- 简易日志 ----------
function log(msg) {
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.appendFileSync(
      path.join(app.getPath('userData'), 'app.log'),
      new Date().toISOString() + ' ' + msg + '\n'
    );
  } catch {}
}
process.on('uncaughtException', (err) => {
  log('UNCAUGHT: ' + (err && err.stack ? err.stack : String(err)));
});
app.on('render-process-gone', (e, d) => log('app-level renderer gone: ' + JSON.stringify(d)));
app.on('child-process-gone', (e, d) => log('child gone: ' + JSON.stringify(d)));

// ---------- 数据存取 ----------
function dataFile() {
  return path.join(app.getPath('userData'), 'tasks.json');
}
function defaultState() {
  return { settings: { owner: '我', pos: null }, tasks: [] };
}
function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(dataFile(), 'utf8'));
    if (!s.settings) s.settings = defaultState().settings;
    if (!Array.isArray(s.tasks)) s.tasks = [];
    return s;
  } catch {
    return defaultState();
  }
}
function saveState(st) {
  try {
    fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
    fs.writeFileSync(dataFile(), JSON.stringify(st, null, 2), 'utf8');
    return true;
  } catch (e) {
    // 返回 false 让渲染进程能提示用户；以前只打日志，界面毫无反应
    console.error('saveState failed:', e);
    return false;
  }
}
function localMonth(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
/* 和渲染层同一个口径：已提交按完成月算，未提交按记录月算。
   跨月补交的任务记到完成那个月，导出的月报才和面板对得上。 */
function taskMonth(t) {
  if (t && t.submitted) {
    const s2 = String(t.submittedAt || '');
    if (s2.length >= 7) return s2.slice(0, 7);
  }
  return String((t && t.createdAt) || '').slice(0, 7);
}

// ---------- 窗口 ----------
function createWindow() {
  const st = loadState();
  const wa = screen.getPrimaryDisplay().workArea;
  const pos = st.settings && st.settings.pos;
  const x = pos ? Math.min(Math.max(pos.x, wa.x), wa.x + wa.width - 120) : wa.x + wa.width - 160;
  const y = pos ? Math.min(Math.max(pos.y, wa.y), wa.y + wa.height - 134) : wa.y + wa.height - 206;

  win = new BrowserWindow({
    width: 120,
    height: 134,
    x,
    y,
    frame: false,
    transparent: true,
    // 必须显式给全透明背景色：transparent:true 单独使用时，窗口在 setBounds（换桌宠尺寸）
    // 后新扩展出来的区域会回退成默认底色，视觉上就是一个浅色矩形把宠物"框住"。
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    // 折叠态不再常驻桌面：桌面只留桌面搭子，工作台按需唤起（托盘 / 搭子图标环 / 提示气泡）
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true, // AI 工具箱内嵌 <webview>
      // 窗口隐藏时仍要跑定时器：下班提醒 / 就寝判断 / 待办轮询都靠它
      backgroundThrottling: false
    }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.on('did-start-loading', () => log('did-start-loading'));
  win.webContents.on('dom-ready', () => log('dom-ready'));
  win.loadFile('index.html').catch(err => log('loadFile failed: ' + (err && err.stack ? err.stack : err)));
  win.webContents.on('did-finish-load', () => log('window loaded ok'));
  win.webContents.on('did-fail-load', (e, code, desc, url) => log('did-fail-load: ' + code + ' ' + desc + ' ' + url));
  win.webContents.on('unresponsive', () => log('renderer UNRESPONSIVE'));
  win.webContents.on('render-process-gone', (e, d) => log('renderer gone: ' + JSON.stringify(d)));
  win.webContents.on('console-message', (e, level, message) => log('renderer console: ' + message));
  win.on('moved', () => {
    clearTimeout(posTimer);
    posTimer = setTimeout(persistPos, 600);
  });
  win.on('closed', () => { win = null; destroyDaziWindow(); });
}

/* ---------- 桌面搭子（照搬搜狗桌宠，独立全屏透明穿透窗） ----------
 *
 * 为什么必须单独开一个「全屏窗口」：
 *   原版是 CEF 里跑的一个整屏页面，宠物靠 `mainDiv.style.transform` 在窗口内
 *   用 CSS 位移来回走（move_left_X = -54 / move_right_X = innerWidth - 174）。
 *   如果把页面塞进一个 120×134 的小窗，位移逻辑全部失效。
 *   所以这里给一个和屏幕工作区等大的透明窗，内部行为与原版一一对应。
 *
 * 为什么需要穿透：
 *   全屏窗会挡住整个桌面。默认 setIgnoreMouseEvents(true, { forward: true })
 *   让点击落到底层应用，同时把 mousemove 转发给页面；页面检测到鼠标压在宠物上
 *   时通过 IPC 申请关闭穿透（dazi:clickable），离开后再恢复。
 *   这套开关和原版「鼠标进出宠物区域」的语义完全一致。
 */
let daziWin = null;

function createDaziWindow() {
  if (daziWin) return daziWin;
  const wa = screen.getPrimaryDisplay().workArea;
  daziWin = new BrowserWindow({
    x: wa.x, y: wa.y, width: wa.width, height: wa.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',   // 全屏透明窗必须显式给，否则扩展区域会回退成底色
    hasShadow: false,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'dazi-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false   // 窗口不聚焦时也要继续走动
    }
  });
  // 层级低于工作台窗口（screen-saver），保证面板永远压在搭子上面
  daziWin.setAlwaysOnTop(true, 'floating');
  daziWin.setIgnoreMouseEvents(true, { forward: true });

  daziWin.loadFile(path.join(__dirname, 'assets', 'dazi', 'index.html'))
    .catch(err => log('dazi loadFile failed: ' + (err && err.stack ? err.stack : err)));

  // showInactive：显示但不抢焦点，用户正在打字的窗口不会被打断
  daziWin.once('ready-to-show', () => { try { daziWin.showInactive(); } catch {} });
  daziWin.webContents.on('console-message', (e, level, message) => {
    if (level >= 2) log('dazi console: ' + String(message).slice(0, 200));
  });
  daziWin.webContents.on('render-process-gone', (e, d) => log('dazi renderer gone: ' + JSON.stringify(d)));
  daziWin.on('closed', () => { daziWin = null; });
  log('dazi window created ' + wa.width + 'x' + wa.height);
  return daziWin;
}

function destroyDaziWindow() {
  if (!daziWin) return;
  try { daziWin.destroy(); } catch {}
  daziWin = null;
}

function persistPos() {
  if (!win) return;
  const b = win.getBounds();
  const st = loadState();
  st.settings = st.settings || {};
  // 记录"收起态等效位置"：宠物始终在窗口底边中点，
  // 面板展开（窗口变大）时也换算回 120×134 的坐标，重启后宠物不漂移
  st.settings.pos = {
    x: Math.round(b.x + (b.width - 120) / 2),
    y: Math.round(b.y + b.height - 134)
  };
  saveState(st);
}

// ---------- 托盘（隐藏宠物后从这里找回 / 退出） ----------
let tray = null;
function createTray() {
  try {
    tray = new Tray(path.join(__dirname, 'assets', 'pet', 'tray.png'));
    tray.setToolTip('猫猫工作站');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开工作台', click: () => {
          if (!win) return;
          win.show(); win.focus();
          try { win.webContents.send('ws:expand'); } catch {}
        } },
      { label: '退出', click: () => app.quit() }
    ]));
    tray.on('click', () => {
      if (!win) return;
      win.show(); win.focus();
      try { win.webContents.send('ws:expand'); } catch {}
    });
  } catch (err) {
    log('tray failed: ' + (err && err.message ? err.message : err));
  }
}

// ---------- 月底提醒 ----------
function checkReminder() {
  if (!Notification.isSupported()) return;
  const now = new Date();
  const month = localMonth(now);
  const st = loadState();
  /* 催提交不分月份：上月遗留也是没交的活，一起提醒 */
  const pending = st.tasks.filter(t => !t.submitted);
  if (!pending.length) return;
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  if (daysLeft > 3) return;
  const today = now.toDateString();
  if (lastNotifyDate === today) return;
  lastNotifyDate = today;
  const pts = pending.reduce((a, t) => a + rateOf(st, t.type) * (t.qty || 1), 0);
  const n = new Notification({
    title: '任务提交提醒',
    body: '距月底仅剩 ' + daysLeft + ' 天，本月还有 ' + pending.length +
      ' 个任务未提交（共 ' + pts + ' 积分），记得提交哦！'
  });
  n.on('click', () => {
    if (win) { win.show(); win.focus(); }
  });
  n.show();
}

// ---------- 下班提醒 ----------
let lastOffWorkDate = '';
function checkOffWork() {
  const st = loadState();
  const off = st.settings && st.settings.offWork;
  if (!/^\d{1,2}:\d{2}$/.test(off || '')) return;
  const now = new Date();
  const [h, m] = off.split(':').map(Number);
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0);
  if (now < target) return; // 还没到点
  const today = now.toDateString();
  if (lastOffWorkDate === today) return; // 每天只提醒一次
  lastOffWorkDate = today;
  // 统计当天未提交的任务（下班提醒按当天算更准确）
  const todayISO = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const pending = st.tasks.filter(t => !t.submitted && String(t.createdAt || '').slice(0, 10) === todayISO);
  const pts = pending.reduce((a, t) => a + rateOf(st, t.type) * (t.qty || 1), 0);
  const owner = (st.settings && st.settings.myName) || '你';
  if (Notification.isSupported()) {
    const n = new Notification({
      title: '该下班啦！',
      body: pending.length
        ? `${owner}，今天还有 ${pending.length} 个任务未提交（${pts} 积分），收工吧～`
        : `${owner}，今天的活都收工了，辛苦啦！早点休息～`
    });
    n.on('click', () => { if (win) { win.show(); win.focus(); } });
    n.show();
  }
  if (win && !win.webContents.isDestroyed()) {
    win.webContents.send('offwork', { pending: pending.length, pts });
  }
}

// ---------- 开机自动启动 ----------
/* 自启到底该指向谁，三种运行方式完全不同：
   · 便携版：exe 每次解压到随机 Temp 目录，必须写 PORTABLE_EXECUTABLE_FILE（原始 exe），
     否则注册表里留下一条指向临时目录的死链接 —— 这就是"每天启动的版本不一样"的根因；
   · 安装版：直接指向安装目录的 exe，不要再带 app 路径参数（那会被当成"要打开的文件"）；
   · 源码模式：electron.exe + 项目目录。 */
function loginTarget() {
  const portable = process.env.PORTABLE_EXECUTABLE_FILE;
  if (portable) return { path: portable, args: [] };
  if (app.isPackaged) return { path: process.execPath, args: [] };
  return { path: process.execPath, args: [app.getAppPath()] };
}
/* 历史遗留的自启项：换过名字/换过运行方式后会各留一条，多入口就是多版本。
   写新之前先把「不是当前这条」的都删掉，保证系统里只有唯一入口。 */
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const LOGIN_NAMES = ['electron.app.小鸭任务工作站', 'electron.app.Electron', '小鸭任务工作站', 'cat-workstation'];
function clearStaleLoginItems() {
  /* 必须同步、且必须在写入之前调用。
     之前是「先写、再按 app.name 算出 keep 去删别的」——一旦 app.name 与
     Electron 实际写入的键名不一致（打包版常见），就会把刚写的那条删掉，
     于是 UI 显示已开启、注册表却是空的。 */
  LOGIN_NAMES.forEach(n => {
    try { execFileSync('reg', ['delete', RUN_KEY, '/v', n, '/f'], { stdio: 'ignore' }); } catch {}
  });
}
/* 启动文件夹兜底：有些安全软件（360 等）会把写注册表 Run 静默拦掉，
   留一条启动文件夹快捷方式，两条通道任意一条活下来就能开机启动。
   shell.writeShortcutLink 是 Electron 原生能力，不需要 COM。 */
function startupLnkPath() {
  return path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', '小鸭任务工作站.lnk');
}
function writeStartupLnk(on) {
  const p = startupLnkPath();
  try {
    if (on) {
      const t = loginTarget();
      const ok = shell.writeShortcutLink(p, 'create', {
        target: t.path,
        args: (t.args || []).join(' '),
        cwd: path.dirname(t.path),
        description: '小鸭任务工作站',
        icon: t.path,
        iconIndex: 0
      });
      if (!ok) log('startup lnk write returned false');
      return !!ok;
    }
    if (fs.existsSync(p)) fs.unlinkSync(p);
    return true;
  } catch (e) {
    log('startup lnk failed: ' + (e && e.message));
    return false;
  }
}

/* 真实状态：注册表 + 启动文件夹都要查。
   注意读注册表时必须带上写入时的 path/args —— 不带参数读会永远得到 false，
   之前就是这里误判「已开启」，UI 显示开着、开机却没启动。 */
function autoLaunchState() {
  const t = loginTarget();
  let reg = false;
  try { reg = !!app.getLoginItemSettings({ path: t.path, args: t.args }).openAtLogin; } catch {}
  let lnk = false;
  try { lnk = fs.existsSync(startupLnkPath()); } catch {}
  return { reg, lnk, ok: reg || lnk, target: t.path, args: t.args };
}

function writeAutoLaunch(on) {
  const t = loginTarget();
  if (on) clearStaleLoginItems();          // 先清旧入口，再写当前这一条
  try {
    app.setLoginItemSettings({ openAtLogin: !!on, path: t.path, args: t.args });
  } catch (e) {
    log('login item write failed: ' + (e && e.message));
  }
  const lnkOk = writeStartupLnk(!!on);
  const st = autoLaunchState();
  log('autoLaunch ' + (on ? 'ON' : 'OFF') + ' { reg=' + st.reg + ' lnk=' + lnkOk + ' target=' + t.path + ' }');
  return st;
}
function applyAutoLaunch() {
  try {
    const st = loadState();
    writeAutoLaunch(!!(st.settings && st.settings.autoStart));
  } catch (err) {
    log('applyAutoLaunch failed: ' + (err && err.stack ? err.stack : err));
  }
}

// ---------- 生命周期 ----------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { win.show(); win.focus(); }
  });
  app.whenReady().then(() => {
    applyAutoLaunch(); // 按已存偏好写入开机启动项（以应用设置为准）
    createWindow();
    createTray();
    // 桌面搭子：默认开启（用户在设置里关掉后不再自启）
    try {
      const st0 = loadState();
      if (!st0 || !st0.settings || st0.settings.daziOn !== false) {
        setTimeout(createDaziWindow, 600); // 等工作台先画出来，避免抢首帧
      }
    } catch (e) { log('dazi autostart skipped: ' + e); }
    // 分辨率 / 任务栏位置变化时，让搭子的全屏窗跟随新的工作区
    // （必须放在 ready 之后：screen 模块在 ready 前不可访问）
    screen.on('display-metrics-changed', () => {
      if (!daziWin || daziWin.isDestroyed()) return;
      const wa2 = screen.getPrimaryDisplay().workArea;
      try { daziWin.setBounds({ x: wa2.x, y: wa2.y, width: wa2.width, height: wa2.height }); } catch {}
    });
    log('app ready, window created');
    setInterval(checkReminder, 30 * 60 * 1000); // 每 30 分钟检查一次
    setTimeout(checkReminder, 8000);            // 启动后稍作延迟先查一次
    setInterval(checkOffWork, 60 * 1000);       // 下班提醒每分钟检查
    setTimeout(checkOffWork, 5000);             // 启动后先查一次（补发当天已过点的提醒）
      // AI 内嵌页伪装成普通 Chrome：很多站点会拒绝 Electron 默认 UA
    session.fromPartition('persist:ai-tools').setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    );
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}
app.on('window-all-closed', () => app.quit());

// ---------- IPC ----------
ipcMain.handle('state:load', () => loadState());
ipcMain.handle('state:save', (e, st) => saveState(st));

ipcMain.handle('win:getPos', () => {
  const b = win.getBounds();
  return { x: b.x, y: b.y };
});
ipcMain.on('win:moveBy', (e, dx, dy) => {
  if (!win) return;
  const b = win.getBounds();
  const wa = screen.getPrimaryDisplay().workArea;
  const x = Math.min(Math.max(b.x + dx, wa.x), wa.x + wa.width - b.width);
  const y = Math.min(Math.max(b.y + dy, wa.y), wa.y + wa.height - b.height);
  win.setPosition(x, y);
});
ipcMain.handle('win:getTravel', () => {
  if (!win) return null;
  const b = win.getBounds();
  const wa = screen.getPrimaryDisplay().workArea;
  return {
    x: b.x, y: b.y, w: b.width, h: b.height,
    freeLeft: b.x - wa.x,
    freeRight: wa.x + wa.width - b.x - b.width,
    freeBottom: wa.y + wa.height - b.y - b.height // 距地面（任务栏顶边）的悬空高度
  };
});

// 重力坠落：从当前高度加速下落到工作区底部（以任务栏为地面）
let fallTimer = null;
function stopFallTimer() {
  if (fallTimer) { clearInterval(fallTimer); fallTimer = null; }
}
ipcMain.on('win:stopFall', stopFallTimer);
ipcMain.on('win:fallToGround', () => {
  if (!win) return;
  stopFallTimer();
  const wa = screen.getPrimaryDisplay().workArea;
  let vy = 0;
  fallTimer = setInterval(() => {
    if (!win || win.isDestroyed()) { stopFallTimer(); return; }
    const b = win.getBounds();
    const floor = wa.y + wa.height - b.height;
    if (b.y >= floor) {
      stopFallTimer();
      win.setPosition(b.x, floor);
      if (!win.webContents.isDestroyed()) win.webContents.send('pet:landed');
      return;
    }
    vy = Math.min(vy + 2.2, 34); // 16ms/帧的重力加速，封顶防穿屏
    win.setPosition(b.x, Math.round(Math.min(b.y + vy, floor)));
  }, 16);
});
ipcMain.on('win:setSize', (e, { w, h, anchor }) => {
  if (!win) return;
  const wa = screen.getPrimaryDisplay().workArea;
  const b = win.getBounds();
  let x = b.x, y = b.y;
  if (anchor === 'bottom') y += b.height - h;           // 底边固定，向上扩展
  else if (anchor === 'bottom-center') {                // 底边中点固定（宠物不动）
    x += (b.width - w) / 2;
    y += b.height - h;
  }
  x = Math.min(Math.max(x, wa.x), wa.x + wa.width - w);
  y = Math.min(Math.max(y, wa.y), wa.y + wa.height - h);
  win.setBounds({ x, y, width: w, height: h });
  // 透明窗 resize 后强制重申一次透明背景并重绘，避免新区域被默认底色填充
  try { win.setBackgroundColor('#00000000'); } catch {}
  try { win.webContents.invalidate(); } catch {}
  clearTimeout(posTimer);
  posTimer = setTimeout(persistPos, 600);
});
ipcMain.on('win:hide', () => { if (win) win.hide(); });
// 提示气泡要显示时临时把折叠窗亮出来（不抢焦点，不打断用户当前操作）
ipcMain.on('win:showInactive', () => {
  if (!win || win.isDestroyed()) return;
  try { if (!win.isVisible()) win.showInactive(); } catch {}
});
// 气泡消失后再把折叠窗收回
ipcMain.on('win:hideCollapsed', () => {
  if (!win || win.isDestroyed()) return;
  try { if (win.isVisible()) win.hide(); } catch {}
});
ipcMain.on('win:show', () => { if (win) { win.show(); win.focus(); } });
ipcMain.on('win:setIgnore', (e, ignore) => {
  if (win) win.setIgnoreMouseEvents(!!ignore, { forward: true });
});
ipcMain.on('app:quit', () => app.quit());
ipcMain.on('app:alive', () => log('RENDERER UI ALIVE'));

// 开机启动开关：enabled=true 写入注册表 Run 项，false 移除；返回当前系统状态
ipcMain.handle('app:autoLaunchState', () => autoLaunchState());
ipcMain.handle('app:setAutoLaunch', (e, enabled) => {
  try {
    const st = writeAutoLaunch(!!enabled);
    log('autoLaunch set: ' + enabled + ' -> ' + JSON.stringify(st));
    return st;
  } catch (err) {
    log('setAutoLaunch failed: ' + (err && err.stack ? err.stack : err));
    return false;
  }
});

ipcMain.handle('report:generate', async (e, { month, html }) => {
  const dir = path.join(app.getPath('userData'), 'reports');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, '月度报告-' + month + '.html');
  fs.writeFileSync(file, html, 'utf8');
  await shell.openPath(file);
  return file;
});

// ---------- 导出本月任务资料（Excel / .xlsx，零依赖生成） ----------
const { buildXlsx } = require('./xlsx_export');
function taskPts(t, st) {
  const s = st || loadState();
  if (t.types) return Object.keys(t.types).reduce((a, k) => a + rateOf(s, k) * (t.types[k] || 0), 0);
  return rateOf(s, t.type) * (t.qty || 1);
}
function taskTypeText(t, st) {
  const s = st || loadState();
  if (t.types) return Object.keys(t.types).map(k => labelOf(s, k) + '×' + t.types[k]).join(' + ');
  return labelOf(s, t.type) + ' × ' + t.qty;
}
function parseDtMain(s) {
  if (!s) return null;
  const d = new Date(String(s).replace(' ', 'T'));
  return isNaN(d) ? null : d;
}
function durationMain(a, b) { // 开始→结束耗时
  const d1 = parseDtMain(a), d2 = parseDtMain(b);
  if (!d1 || !d2) return '';
  const m = Math.max(0, Math.round((d2 - d1) / 60000));
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(m / 60), mm = m % 60;
  if (h < 24) return h + ' 小时' + (mm ? ' ' + mm + ' 分' : '');
  const d = Math.floor(h / 24), hh = h % 24;
  return d + ' 天' + (hh ? ' ' + hh + ' 小时' : '');
}
function buildMonthWorkbook(month) { // 组装整月任务资料工作簿（任务明细 + 按负责人统计）
  const st = loadState();
  const m = month || localMonth();
  const ts = (st.tasks || []).filter(t => taskMonth(t) === m);
  const n = new Date();
  const todayISO = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') +
    '-' + String(n.getDate()).padStart(2, '0');

  const rows = [['任务（含类型）', '积分', '负责人', '开始时间', '要求完成', '结束时间', '耗时', '状态']];
  ts.forEach(t => {
    const late = t.submitted && t.due && t.submittedAt && String(t.submittedAt).slice(0, 10) > t.due;
    const status = t.submitted ? (late ? '逾期提交' : '按时完成')
      : (t.due && t.due < todayISO ? '已逾期' : '待提交');
    rows.push([
      (t.name || '') + ' ' + taskTypeText(t, st), taskPts(t, st), t.owner || '我',
      String(t.createdAt || '').slice(0, 16), t.due || '',
      t.submittedAt ? String(t.submittedAt).slice(0, 16) : '',
      t.submittedAt ? durationMain(t.createdAt, t.submittedAt) : '',
      status
    ]);
  });

  const byOwner = {};
  ts.forEach(t => {
    const o = t.owner || '我';
    byOwner[o] = byOwner[o] || { n: 0, p: 0 };
    byOwner[o].n++;
    byOwner[o].p += taskPts(t, st);
  });
  const rows2 = [['负责人', '任务数', '积分']];
  Object.keys(byOwner).forEach(o => rows2.push([o, byOwner[o].n, byOwner[o].p]));

  return buildXlsx([
    { name: '任务明细', cols: [40, 8, 12, 18, 12, 18, 14, 12], rows },
    { name: '按负责人统计', cols: [16, 10, 10], rows: rows2 }
  ]);
}

ipcMain.handle('report:exportExcel', async (e, { month } = {}) => {
  try {
    const m = month || localMonth();
    const buf = buildMonthWorkbook(m);
    const r = await dialog.showSaveDialog(win, {
      title: '导出 ' + m + ' 任务资料（Excel）',
      defaultPath: path.join(app.getPath('documents') || app.getPath('userData'), '任务资料-' + m + '.xlsx'),
      filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }]
    });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, buf);
    shell.showItemInFolder(r.filePath); // 导出后在文件夹里高亮
    return r.filePath;
  } catch (err) {
    log('exportExcel failed: ' + (err && err.stack || err));
    return null;
  }
});

// 选择任务文件所在文件夹
ipcMain.handle('file:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择任务文件所在位置',
    properties: ['openDirectory']
  });
  return r.canceled ? null : r.filePaths[0];
});

// 打开任务文件所在位置（在资源管理器中定位；路径不存在则尝试打开其上级目录）
ipcMain.handle('file:open', (e, p) => {
  if (!p || typeof p !== 'string') return false;
  try {
    if (fs.existsSync(p)) { shell.showItemInFolder(p); return true; }
    const parent = path.dirname(p);
    if (fs.existsSync(parent)) { shell.openPath(parent); return true; }
  } catch {}
  return false;
});

// 迁移前静默备份（不弹窗）：改用户数据前留一份，出问题可直接回退
ipcMain.handle('state:autoBackup', () => {
  try {
    const src = dataFile();
    if (!fs.existsSync(src)) return null;
    const d = new Date();
    const tag = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') +
      '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + String(d.getSeconds()).padStart(2, '0');
    const dst = path.join(path.dirname(src), 'tasks.autobak-' + tag + '.json');
    fs.copyFileSync(src, dst);
    log('auto backup -> ' + dst);
    return dst;
  } catch (err) {
    log('autoBackup failed: ' + (err && err.stack || err));
    return null;
  }
});

// 导出数据备份（完整 JSON）
ipcMain.handle('data:backup', async () => {
  try {
    const st = loadState();
    const r = await dialog.showSaveDialog(win, {
      title: '备份任务数据',
      defaultPath: path.join(app.getPath('documents') || app.getPath('userData'), '猫猫工作站备份-' + localMonth() + '.json'),
      filters: [{ name: 'JSON 数据', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, JSON.stringify(st, null, 2), 'utf8');
    return r.filePath;
  } catch (err) {
    log('backup failed: ' + (err && err.stack || err));
    return null;
  }
});

// 从备份文件恢复数据（覆盖当前，做合法性校验）
ipcMain.handle('data:restore', async () => {
  try {
    const r = await dialog.showOpenDialog(win, {
      title: '恢复任务数据',
      properties: ['openFile'],
      filters: [{ name: 'JSON 数据', extensions: ['json'] }]
    });
    if (r.canceled || !r.filePaths[0]) return false;
    const raw = fs.readFileSync(r.filePaths[0], 'utf8');
    const st = JSON.parse(raw);
    if (!st || typeof st !== 'object' || !Array.isArray(st.tasks)) return false; // 非法备份
    if (!st.settings) st.settings = defaultState().settings;
    saveState(st);
    return true;
  } catch (err) {
    log('restore failed: ' + (err && err.stack || err));
    return false;
  }
});

// 用系统默认浏览器打开网页（一键作图）
ipcMain.handle('shell:openExternal', (e, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    shell.openExternal(url);
    return true;
  }
  return false;
});

/* ---------- 检查更新（读 GitHub Releases，不自动下载，只提示 + 给下载页） ---------- */
const UPDATE_REPO = 'lihubas/cat-workstation';
/* app.getVersion() 在开发/便携启动时可能返回 Electron 的版本，优先用 package.json */
function appVersion() {
  try {
    const v = require('./package.json').version;
    if (v) return v;
  } catch {}
  return app.getVersion();
}
function cmpVer(a, b) {
  const pa = String(a).split(/[.\-+]/).map(n => parseInt(n, 10) || 0);
  const pb = String(b).split(/[.\-+]/).map(n => parseInt(n, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}
async function checkUpdate() {
  const cur = appVersion();
  try {
    /* 不碰 api.github.com（匿名只有 60 次/小时，很容易 403）。
       直接开 releases/latest 页面，从 <title> 里读版本号：
       "Release v1.0.0 · 初代版本 · lihubas/cat-workstation · GitHub" */
    const r = await net.fetch('https://github.com/' + UPDATE_REPO + '/releases/latest', {
      redirect: 'follow',
      headers: { 'User-Agent': 'cat-workstation/' + cur, 'Cache-Control': 'no-cache' }
    });
    if (!r.ok) return { ok: false, current: cur, error: 'HTTP ' + r.status };
    const html = await r.text();
    const title = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '';
    const m = title.match(/Release\s+v?(\d[\d.]*)/i);
    if (!m) return { ok: false, current: cur, error: '仓库里还没有发布版本' };
    const tag = m[1];
    return {
      ok: true,
      current: cur,
      latest: tag,
      newer: cmpVer(tag, cur) > 0,
      url: 'https://github.com/' + UPDATE_REPO + '/releases/tag/v' + tag
    };
  } catch (e) {
    return { ok: false, current: cur, error: (e && e.message) || '网络不可用' };
  }
}
ipcMain.handle('app:checkUpdate', () => checkUpdate());
ipcMain.handle('app:version', () => appVersion());
ipcMain.handle('app:runtime', () => {
  const portable = process.env.PORTABLE_EXECUTABLE_FILE || '';
  return {
    version: appVersion(),
    packaged: app.isPackaged,
    portable: !!portable,
    exe: portable || process.execPath,
    appPath: app.getAppPath(),
    autoLaunch: (() => { try { return app.getLoginItemSettings().openAtLogin; } catch { return false; } })()
  };
});

/* ---------- 天气感知（参考仓库「时间与天气」：免 key 的 Open-Meteo） ---------- */
async function netGetJson(url) {
  const r = await net.fetch(url, { headers: { 'Accept': 'application/json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
ipcMain.handle('pet:weather', async (e, city) => {
  const c = (city || '杭州').trim();
  if (!c) return null;
  try {
    const geo = await netGetJson('https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(c) + '&count=1&language=zh&format=json');
    if (!geo || !geo.results || !geo.results.length) return { ok: false, reason: 'city' };
    const g = geo.results[0];
    const w = await netGetJson('https://api.open-meteo.com/v1/forecast?latitude=' + g.latitude +
      '&longitude=' + g.longitude + '&current=temperature_2m,weather_code');
    if (!w || !w.current) return { ok: false, reason: 'net' };
    return {
      ok: true,
      city: (g.name || c) + (g.admin1 ? '·' + g.admin1 : (g.country ? '·' + g.country : '')),
      temp: Math.round(w.current.temperature_2m),
      code: w.current.weather_code,
      fetchedAt: Date.now()
    };
  } catch (err) {
    log('weather failed (' + c + '): ' + (err && err.message ? err.message : err));
    return { ok: false, reason: 'err' };
  }
});

/* ---------- 截图猫猫（参考仓库「截图」：截取透明猫猫 -> PNG + 剪贴板） ---------- */
ipcMain.handle('pet:screenshot', async () => {
  if (!win) return { ok: false };
  try {
    const rect = await win.webContents.executeJavaScript(
      '(function(){var e=document.getElementById("catStack");if(!e)return null;' +
      'var r=e.getBoundingClientRect();' +
      'return {x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)};})()'
    );
    const img = rect ? await win.webContents.capturePage(rect) : await win.webContents.capturePage();
    if (!img || img.isEmpty()) return { ok: false };
    const dir = path.join(app.getPath('pictures') || app.getPath('userData'), '猫猫工作站截图');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'cat-' + Date.now() + '.png');
    fs.writeFileSync(file, img.toPNG());
    clipboard.writeImage(img); // 顺手复制到剪贴板，方便直接粘贴到微信/文档
    return { ok: true, file };
  } catch (err) {
    log('screenshot failed: ' + (err && err.message ? err.message : err));
    return { ok: false };
  }
});

// 列出 assets/l2d 下含 *.model3.json 的模型目录（供渲染器自动选择）
ipcMain.handle('l2d:listModels', () => {
  try {
    const root = path.join(app.getAppPath(), 'assets', 'l2d');
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name)
      .map(name => {
        const dir = path.join(root, name);
        try {
          const f = fs.readdirSync(dir).find(x => x.toLowerCase().endsWith('.model3.json'));
          return f ? { name, model3: f } : null;
        } catch (e) { return null; }
      })
      .filter(Boolean);
  } catch (e) { return []; }
});


/* ---------- 桌面搭子 IPC ---------- */

// 全局鼠标位置（转成相对窗口坐标，页面用的是 clientX/clientY 口径）
ipcMain.handle('dazi:cursor', () => {
  // 页面里的轮询不会因为窗口销毁自动停，这里必须挡一下，
  // 否则关闭搭子后每次轮询都会抛 "Object has been destroyed"
  if (!daziWin || daziWin.isDestroyed()) return { x: -1, y: -1 };
  const p = screen.getCursorScreenPoint();
  const b = daziWin.getBounds();
  return { x: p.x - b.x, y: p.y - b.y };
});

ipcMain.handle('dazi:screen', () => {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x, y: wa.y, width: wa.width, height: wa.height };
});

/* 桌宠偏好：runRange 1=四处走走 2=原地待着；stayX=上次停放位置。
   单独一个文件，不塞进 tasks.json —— 工作台窗口内存里有一份 settings 副本，
   它每次保存任务都会整体写回，会把这里刚写的值冲掉（跨窗口竞态）。
   放独立文件后两边互不影响。 */
function daziPrefFile() {
  return path.join(app.getPath('userData'), 'dazi-pref.json');
}
function loadDaziPref() {
  try {
    const p = JSON.parse(fs.readFileSync(daziPrefFile(), 'utf8'));
    return {
      runRange: p.runRange === 1 ? 1 : 2,
      stayX: (typeof p.stayX === 'number' && isFinite(p.stayX)) ? p.stayX : null
    };
  } catch {
    return { runRange: 2, stayX: null };   // 没存过 = 默认原地待着
  }
}
function saveDaziPref(patch) {
  const cur = loadDaziPref();
  if (patch && patch.runRange != null) cur.runRange = patch.runRange === 1 ? 1 : 2;
  if (patch && typeof patch.stayX === 'number' && isFinite(patch.stayX)) cur.stayX = Math.round(patch.stayX);
  try {
    fs.mkdirSync(path.dirname(daziPrefFile()), { recursive: true });
    fs.writeFileSync(daziPrefFile(), JSON.stringify(cur), 'utf8');
  } catch (e) {
    log('saveDaziPref failed: ' + e);
  }
}
ipcMain.handle('dazi:pref', () => loadDaziPref());
ipcMain.on('dazi:pref-set', (e, patch) => saveDaziPref(patch));

// 页面请求「鼠标此刻是否压在宠物上」
ipcMain.on('dazi:clickable', (e, on) => {
  if (!daziWin) return;
  try { daziWin.setIgnoreMouseEvents(!on, { forward: !on }); } catch {}
});

// 页面请求整窗重绘：透明无边框窗在 Windows 上移动内容后，
// 旧位置可能残留像素（看起来像多出一只宠物）。invalidate 会重排整页。
ipcMain.on('dazi:repaint', () => {
  if (!daziWin || daziWin.isDestroyed()) return;
  try {
    daziWin.webContents.invalidate();
    daziWin.setBackgroundColor('#00000000');
  } catch {}
});

ipcMain.on('dazi:hide', () => {
  if (!daziWin) return;
  try {
    daziWin.setIgnoreMouseEvents(true, { forward: true });
    daziWin.hide();
  } catch {}
  try { win && win.webContents.send('dazi:state', false); } catch {}
});

ipcMain.on('dazi:quit', () => {
  destroyDaziWindow();
  try { win && win.webContents.send('dazi:state', false); } catch {}
});

// 工作台侧开关：切换桌宠形象的启用状态
ipcMain.handle('dazi:toggle', (e, on) => {
  if (on) {
    createDaziWindow();
    if (daziWin) { try { daziWin.showInactive(); } catch {} }
  } else {
    destroyDaziWindow();
  }
  return !!daziWin;
});

ipcMain.handle('dazi:isOn', () => !!daziWin);

/* 搭子图标环里的「工作台」被点击：把工作台窗口调出来并展开面板。
   顺序很重要：先 show 再 focus，最后才发 ws:expand——
   窗口未显示时渲染器算出的面板尺寸会是错的。 */
ipcMain.on('dazi:openWorkspace', () => {
  if (daziWin && !daziWin.isDestroyed()) {
    // 面板打开后让搭子恢复穿透，避免它的全屏窗盖住工作台
    try { daziWin.setIgnoreMouseEvents(true, { forward: true }); } catch {}
  }
  if (!win) return;
  try {
    if (!win.isVisible()) win.show();
    win.setAlwaysOnTop(true, 'screen-saver');
    win.focus();
  } catch (e) { log('openWorkspace focus failed: ' + e); }
  try { win.webContents.send('ws:expand'); } catch (e) { log('ws:expand failed: ' + e); }
});

