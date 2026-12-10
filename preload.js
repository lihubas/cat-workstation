const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  isDesktop: true,
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (s) => ipcRenderer.invoke('state:save', s),
  getWinPos: () => ipcRenderer.invoke('win:getPos'),
  getTravel: () => ipcRenderer.invoke('win:getTravel'),
  moveBy: (dx, dy) => ipcRenderer.send('win:moveBy', dx, dy),
  setSize: (w, h, anchor) => ipcRenderer.send('win:setSize', { w, h, anchor }),
  setIgnore: (ig) => ipcRenderer.send('win:setIgnore', ig),
  hideWin: () => ipcRenderer.send('win:hide'),
  // 折叠窗按需显隐：提示气泡要显示时亮出来，气泡结束后收回
  showWinInactive: () => ipcRenderer.send('win:showInactive'),
  hideCollapsed: () => ipcRenderer.send('win:hideCollapsed'),
  fallToGround: () => ipcRenderer.send('win:fallToGround'),
  stopFall: () => ipcRenderer.send('win:stopFall'),
  onLanded: (cb) => ipcRenderer.on('pet:landed', () => cb()),
  onOffWork: (cb) => ipcRenderer.on('offwork', (e, d) => cb(d)),
  quit: () => ipcRenderer.send('app:quit'),
  alive: () => ipcRenderer.send('app:alive'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('app:setAutoLaunch', enabled),
  autoLaunchState: () => ipcRenderer.invoke('app:autoLaunchState'),
  generateReport: (month, html) => ipcRenderer.invoke('report:generate', { month, html }),
  exportExcel: (month) => ipcRenderer.invoke('report:exportExcel', { month }),
  pickFolder: () => ipcRenderer.invoke('file:pick'),
  openPath: (p) => ipcRenderer.invoke('file:open', p),
  openExternal: (u) => ipcRenderer.invoke('shell:openExternal', u),
  getWeather: (city) => ipcRenderer.invoke('pet:weather', city),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  runtime: () => ipcRenderer.invoke('app:runtime'),
  appVersion: () => ipcRenderer.invoke('app:version'),
  screenshot: () => ipcRenderer.invoke('pet:screenshot'),
  listL2dModels: () => ipcRenderer.invoke('l2d:listModels'),
  backupData: () => ipcRenderer.invoke('data:backup'),
  autoBackup: () => ipcRenderer.invoke('state:autoBackup'),
  restoreData: () => ipcRenderer.invoke('data:restore'),
  // 桌面搭子（独立全屏窗）的开关与状态
  daziToggle: (on) => ipcRenderer.invoke('dazi:toggle', !!on),
  daziIsOn: () => ipcRenderer.invoke('dazi:isOn'),
  // 搭子图标环点「工作台」→ 主进程转发的展开指令
  onExpand: (cb) => ipcRenderer.on('ws:expand', () => cb())
});
