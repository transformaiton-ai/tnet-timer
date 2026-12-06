// TNet Timer (with ALO) – desktop shell: a small frameless window that stays on top.
const { app, BrowserWindow, ipcMain, screen, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// TNet Timer: a free tool from Transformaiton.net (see tnet.js)
const tnet = require('./tnet').init({
  id: 'tnet-timer',
  name: 'TNet Timer',
  description: 'Focus timer with ALO, your always-on-top coach',
  icon: { ico: path.join(__dirname, 'build', 'icon.ico'), png: path.join(__dirname, 'build', 'icon.png') },
});

// Let the alarm play even if you haven't clicked anything yet.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!tnet.uninstalling && !app.requestSingleInstanceLock()) {
  app.quit();
}

const SIZES = {
  full: { width: 380, height: 690, minWidth: 330, minHeight: 540 },
  mini: { width: 300, height: 112, minWidth: 240, minHeight: 92 },
};

let win = null;
let state = { mode: 'full', onTop: true, autostart: false, bounds: {} };
const statePath = () => path.join(app.getPath('userData'), 'window-state.json');

function loadState() {
  try {
    const raw = fs.readFileSync(statePath(), 'utf8').replace(/^\uFEFF/, '');
    state = { ...state, ...JSON.parse(raw) };
  } catch (e) { /* first run */ }
  if (!state.bounds) state.bounds = {};
}

// On Windows a frameless window can report a few pixels more than it was given
// (DPI rounding). Measure that once and take it off before saving, so the
// window doesn't creep bigger every launch.
let drift = { w: 0, h: 0 };
function measureDrift(req) {
  const got = win.getBounds();
  const d = { w: got.width - req.width, h: got.height - req.height };
  if (Math.abs(d.w) <= 16 && Math.abs(d.h) <= 16) drift = d;
}
function currentBounds() {
  const b = win.getBounds();
  return { x: b.x, y: b.y, width: b.width - drift.w, height: b.height - drift.h };
}

function saveState() {
  try {
    if (win && !win.isDestroyed() && !win.isMinimized()) state.bounds[state.mode] = currentBounds();
    fs.writeFileSync(statePath(), JSON.stringify(state));
  } catch (e) { /* ignore */ }
}

function onScreen(b) {
  if (!b) return false;
  return screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width - 40 && b.x + b.width > a.x + 40 &&
    b.y >= a.y - 10 && b.y < a.y + a.height - 40);
}

function boundsFor(mode, from) {
  const saved = state.bounds[mode];
  if (onScreen(saved)) return saved;
  const s = SIZES[mode];
  if (from && onScreen(from)) {
    // keep the new size anchored to the old window's top-right corner
    const wa = screen.getDisplayMatching(from).workArea;
    const x = Math.max(wa.x, Math.min(from.x + from.width - s.width, wa.x + wa.width - s.width));
    const y = Math.max(wa.y, Math.min(from.y, wa.y + wa.height - s.height));
    return { x, y, width: s.width, height: s.height };
  }
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - s.width - 24, y: wa.y + 24, width: s.width, height: s.height };
}

function applyMode(mode) {
  if (!win || mode === state.mode) return state.mode;
  if (win.isMinimized()) win.restore();
  const from = currentBounds();
  state.bounds[state.mode] = from;
  state.mode = mode;
  const s = SIZES[mode];
  const b = boundsFor(mode, from);
  win.setMinimumSize(100, 60);
  win.setBounds(b);
  measureDrift(b);
  win.setMinimumSize(s.minWidth, s.minHeight);
  saveState();
  return state.mode;
}

function createWindow() {
  loadState();
  const mode = state.mode === 'mini' ? 'mini' : 'full';
  state.mode = mode;
  const s = SIZES[mode];
  const b = boundsFor(mode);

  win = new BrowserWindow({
    ...b,
    minWidth: s.minWidth,
    minHeight: s.minHeight,
    frame: false,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: state.onTop,
    backgroundColor: '#070c17',
    show: false,
    title: tnet.name,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  if (state.onTop) win.setAlwaysOnTop(true, 'floating');

  win.loadFile(path.join(__dirname, 'web', 'index.html'), { query: { mode } });
  measureDrift(b);
  win.once('ready-to-show', () => { win.show(); measureDrift(b); });
  tnet.guardWindow(win); // Help and "by Transformaiton" open in the browser; nothing else can navigate

  let t = null;
  const later = () => { clearTimeout(t); t = setTimeout(saveState, 400); };
  win.on('move', later);
  win.on('resize', later);
  win.on('close', saveState);
  win.on('closed', () => { win = null; });
}

ipcMain.handle('win:mini', (_e, on) => applyMode(on ? 'mini' : 'full'));
ipcMain.handle('win:pin', (_e, on) => {
  state.onTop = !!on;
  if (win) win.setAlwaysOnTop(state.onTop, 'floating');
  saveState();
  return state.onTop;
});
ipcMain.handle('win:state', () => ({ mode: state.mode, onTop: state.onTop, autostart: !!state.autostart }));
ipcMain.handle('win:autostart', (_e, on) => {
  state.autostart = !!on;
  tnet.setAutostart(state.autostart);
  saveState();
  return state.autostart;
});
ipcMain.on('win:minimize', () => win && win.minimize());
ipcMain.on('win:close', () => win && win.close());
ipcMain.on('win:attention', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.showInactive();
  win.moveTop();
  win.flashFrame(true);
  setTimeout(() => { if (win && !win.isDestroyed()) win.flashFrame(false); }, 8000);
});

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});

if (!tnet.uninstalling) {
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    tnet.ensureShortcut();
    createWindow();
    if (state.autostart) tnet.setAutostart(true); // keeps the login entry pointing at this copy
  });
}

app.on('window-all-closed', () => app.quit());

require('./updater.cjs').install(() => win, () => false)
