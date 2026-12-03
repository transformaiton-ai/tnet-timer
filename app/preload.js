// Gives the page a tiny, safe API to control its own window.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aloWin', {
  setMini: (on) => ipcRenderer.invoke('win:mini', !!on),
  setPinned: (on) => ipcRenderer.invoke('win:pin', !!on),
  getState: () => ipcRenderer.invoke('win:state'),
  setAutostart: (on) => ipcRenderer.invoke('win:autostart', !!on),
  minimize: () => ipcRenderer.send('win:minimize'),
  close: () => ipcRenderer.send('win:close'),
  attention: () => ipcRenderer.send('win:attention'),
});
