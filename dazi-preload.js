/* 桌面搭子窗口的 preload：把主进程能力以最小面暴露给原版页面。
   只提供 sgpet-local.js 需要的那几个方法，不放任何 Node 能力。 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('daziHost', {
  platform: 'electron',
  // 鼠标是否压在宠物上：true = 挡住点击，false = 穿透到下层应用
  setClickable: (on) => ipcRenderer.send('dazi:clickable', !!on),
  // 全局鼠标位置（相对本窗口）
  getCursor: () => ipcRenderer.invoke('dazi:cursor'),
  // 屏幕工作区
  getScreen: () => ipcRenderer.invoke('dazi:screen'),
  // 藏起来 / 退出这只搭子
  hide: () => ipcRenderer.send('dazi:hide'),
  quit: () => ipcRenderer.send('dazi:quit'),
  // 图标环里的「工作台」入口：唤起主窗口并展开面板
  openWorkspace: () => ipcRenderer.send('dazi:openWorkspace'),
  // 让主进程对整窗做一次重绘：透明窗移动内容后旧位置可能留残影
  repaint: () => ipcRenderer.send('dazi:repaint'),
  /* 桌宠自己的偏好（行走/原地待着、停放位置）。
     存主进程而不是 localStorage —— file:// 页面的 localStorage 跨进程不可靠，
     重启后会丢，选择就记不住。 */
  getPref: () => ipcRenderer.invoke('dazi:pref'),
  setPref: (patch) => ipcRenderer.send('dazi:pref-set', patch || {})
});
