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

// This isolated preload owns the button. Page scripts never supply a download URL.
window.addEventListener('DOMContentLoaded', () => {
  const footer = document.querySelector('footer.tnet,footer')
  if (!footer || footer.querySelector('#tnet-update')) return
  const button = document.createElement('button')
  button.id = 'tnet-update'
  button.type = 'button'
  button.textContent = 'UPDATE'
  button.title = 'Check GitHub for a newer version'
  button.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;flex:none;white-space:nowrap;cursor:pointer;app-region:no-drag;-webkit-app-region:no-drag;background:#8fe3f2;color:#1e1b3a;border:1px solid #1e1b3a;border-radius:7px;font:700 10px/1.2 system-ui;letter-spacing:.04em;padding:3px 7px;min-height:20px;width:auto;height:auto'
  footer.insertBefore(button,footer.lastElementChild)
  let checking = false
  async function check(manual) {
    if (checking) return
    checking = true
    const previous = button.textContent
    if (manual) {
      button.disabled = true
      button.textContent = 'Checking…'
    }
    try {
      const version = await ipcRenderer.invoke('tnet:update', manual)
      button.textContent = version ? '↑ UPDATE' : 'UPDATE'
      button.title = version ? 'Install version ' + version : 'Check GitHub for a newer version'
      button.style.background = version ? '#ffd23f' : '#8fe3f2'
    } catch {
      button.textContent = previous
    } finally {
      button.disabled = false
      checking = false
    }
  }
  button.addEventListener('click', () => check(true))
  setTimeout(() => check(false), 12000)
  setInterval(() => check(false), 86400000)
})
