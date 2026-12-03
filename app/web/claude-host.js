/* When ALO runs as a Claude artifact:
   - saves your tasks to your own private space (db), so they follow you
   - offers "Install app" inside Claude
   - in the installed app: frameless window that floats on top, tray icon,
     time's-up notifications, one-click mini size.
   In the Electron build window.claude doesn't exist and this file does nothing. */
(() => {
  'use strict';
  const app = window.aloApp;
  if (!app) return;

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };

  function whenClaude() {
    return new Promise((resolve) => {
      if (window.claude && typeof window.claude.use === 'function') return resolve(window.claude);
      let n = 0;
      const t = setInterval(() => {
        if (window.claude && typeof window.claude.use === 'function') { clearInterval(t); resolve(window.claude); }
        else if (++n > 30) { clearInterval(t); resolve(null); }
      }, 100);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }
  async function iconDataUrl(size) {
    const img = await loadImage('assets/icon-256.png');
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.getContext('2d').drawImage(img, 0, 0, size, size);
    return c.toDataURL('image/png');
  }

  /* ---------------- cloud saving ---------------- */
  let flush = async () => {};
  // resolves once saved tasks have arrived (or after 4 s), so nothing local
  // is written over them before they load
  let markReady;
  const ready = new Promise((r) => { markReady = r; });
  setTimeout(() => markReady(), 4000);

  async function startSaving(claude) {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) return markReady();
    const id = await user.id();
    if (!id) return markReady();
    const ref = db.collection('data/users/' + id).doc('alo');
    const me = Math.random().toString(36).slice(2, 10);
    let chain = Promise.resolve(), timer = 0, lastJson = '', clockMoved = false, canWrite = true;

    const write = () => {
      clearTimeout(timer); timer = 0;
      if (!canWrite) return chain;
      const json = app.exportState();
      if (json === lastJson) return chain;
      lastJson = json;
      chain = chain
        .then(() => ref.set({ state: json, savedAt: app.savedAt() || Date.now(), by: me }))
        .catch((e) => { if (e && (e.code === 'invalid_argument' || e.code === 'revoked')) canWrite = false; });
      return chain;
    };
    flush = () => write();

    app.onPersist = (kind) => {
      if (kind === 'tick') { clockMoved = true; return; } // only time spent changed
      clockMoved = false;
      clearTimeout(timer);
      timer = setTimeout(write, 600);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && clockMoved) { clockMoved = false; write(); }
    });

    let first = true;
    ref.onSnapshot((snap) => {
      if (snap.metadata && snap.metadata.hasPendingWrites) return;
      const d = snap.exists ? snap.data() : null;
      const wasFirst = first;
      first = false;
      if (!d || typeof d.state !== 'string') {
        if (wasFirst && app.hasData()) write(); // first visit: keep what's on this device
        markReady();
        return;
      }
      if (d.by !== me) {
        const theirs = +d.savedAt || 0, mine = app.savedAt();
        // a device with no tasks yet always takes the saved ones
        if (theirs > mine || (wasFirst && !app.hasData())) { lastJson = d.state; app.importState(d.state); }
        else if (wasFirst && mine > theirs) write();
      }
      markReady();
    }, () => markReady());
  }

  /* ---------------- install button (inside Claude) ---------------- */
  async function offerInstall(desktop) {
    let state;
    try { state = await desktop.install.state(); } catch (e) { return; }
    if (state === 'available') {
      app.banner({
        text: 'Install ALO as a desktop app — he floats on top of your windows.',
        button: 'Install app',
        onClick: async () => {
          let r;
          try { r = await desktop.install.request(); } catch (e) { r = 'failed'; }
          if (r === 'installed') offerInstall(desktop);
          else if (r === 'failed') app.banner({ text: "Couldn't install right now. Try “Install as app” in the artifact's menu." });
        },
      });
    } else if (state === 'installed' && desktop.install.open) {
      app.banner({
        text: 'ALO is installed on this computer.',
        button: 'Open app',
        onClick: () => desktop.install.open().catch(() => {}),
      });
    }
  }

  /* ---------------- inside the installed app ---------------- */
  async function runAsApp(desktop) {
    const W = desktop.window;
    iconDataUrl(256).then((u) => desktop.app.dock.setIcon(u)).catch(() => {});
    await ready;

    let perms = {};
    try { perms = await desktop.permissions.state(); } catch (e) {}

    let pinned = app.getPref('pinned', true);
    let frameless = false;
    try { const o = await W.getOptions(); frameless = !!(o.applied && o.applied.frame === false); } catch (e) {}

    const wanted = (onTop) => ({
      frame: false, alwaysOnTop: !!onTop, resizable: true, maximizable: false, fullscreenable: false,
      backgroundColor: '#070c17', minWidth: 240, minHeight: 92,
    });

    // Changing window options rebuilds the window and reloads the page, so only
    // ever ask when they really differ, and never twice in a few seconds.
    async function applyOptions(onTop) {
      try {
        const cur = await W.getOptions();
        const a = cur.applied || {}, saved = cur.options || {};
        if (a.frame === false && !!a.alwaysOnTop === !!onTop) return true;
        if (saved.frame === false && !!saved.alwaysOnTop === !!onTop) return false; // waiting for next open
        if (Date.now() - (+ls.get('alo.optsAt') || 0) < 8000) return false;
        ls.set('alo.optsAt', String(Date.now()));
        await flush();
        const r = await W.setOptions(wanted(onTop));
        if (r && r.applied === 'next_open') app.banner({ text: 'Close ALO and open it again to make him float on top.' });
        return true;
      } catch (e) {
        return false;
      }
    }

    async function sizeFor(mini) {
      try {
        if (mini) {
          await W.place({ pin: 'top_right', width: 300, height: frameless ? 112 : 150 });
        } else {
          const s = app.getPref('fullSize', null) || { w: 380, h: 690 };
          await W.place({ pin: 'top_right', width: Math.max(330, s.w), height: Math.max(540, s.h) });
        }
      } catch (e) {}
    }

    async function setupTray() {
      if (perms['menu-bar'] !== 'granted') return;
      try {
        const icon = await iconDataUrl(32);
        let last = '';
        const update = () => {
          const tip = app.statusLine().slice(0, 100);
          if (tip === last) return;
          last = tip;
          desktop.tray.set({ icon, iconIsTemplate: false, title: 'ALO', toolTip: tip, click: () => W.show().catch(() => {}) }).catch(() => {});
        };
        update();
        setInterval(update, 5000);
      } catch (e) {}
    }

    function permissionBanner() {
      const o = perms.overlay;
      if (o === 'prompt') {
        app.banner({
          text: 'Let ALO stay on top of your other windows?',
          button: 'Allow',
          onClick: async () => {
            try { perms = await desktop.permissions.request(['overlay', 'notifications', 'menu-bar']); } catch (e) {}
            app.banner(null);
            setupTray();
            if (perms.overlay === 'granted') { app.setPref('pinned', true); await applyOptions(true); }
            else permissionBanner();
          },
        });
      } else if (o === 'denied') {
        app.banner({
          text: "ALO can't float on top — floating windows are turned off for this app.",
          button: 'Permissions',
          onClick: () => desktop.permissions.manage().then(async () => {
            try { perms = await desktop.permissions.state(); } catch (e) {}
            if (perms.overlay === 'granted') applyOptions(pinned); else permissionBanner();
          }).catch(() => {}),
        });
      }
    }

    app.setHost({
      canPin: perms.overlay === 'granted',
      canMinimize: frameless,
      canClose: false,
      canResize: true,
      getState: () => ({ mode: app.getPref('mini', false) ? 'mini' : 'full', onTop: pinned }),
      setMini: async (on) => {
        if (on) {
          try { const b = await W.getBounds(); app.setPref('fullSize', { w: b.width, h: b.height }); } catch (e) {}
        }
        app.setPref('mini', on);
        await sizeFor(on);
      },
      setPinned: async (on) => {
        pinned = on;
        app.setPref('pinned', on);
        await applyOptions(on);
        return on;
      },
      minimize: () => W.hide().catch(() => {}),
      attention: () => W.show().catch(() => {}),
      notify: (title, body) => {
        if (perms.notifications === 'granted') desktop.notification.show({ body: `${title} ${body}`.slice(0, 300) }).catch(() => {});
      },
    });

    if (perms.overlay === 'granted') await applyOptions(pinned);
    else permissionBanner();

    // first open (or after the window was rebuilt): put ALO in the top-right corner
    const mini = app.getPref('mini', false);
    try {
      const b = await W.getBounds();
      const odd = mini ? (b.height > 220 || b.width > 520) : (b.width < 330 || b.height < 540 || b.width > 700);
      if (odd || !app.getPref('placed', false)) {
        if (!app.getPref('placed', false) && !mini) await W.place({ anchor: 'top_right', margin: 24, width: 380, height: 690 });
        else await sizeFor(mini);
        app.setPref('placed', true);
      }
    } catch (e) {}

    setupTray();
  }

  /* ---------------- boot ---------------- */
  whenClaude().then(async (claude) => {
    if (!claude) return markReady();
    startSaving(claude).catch(() => markReady());
    let desktop = null;
    try { desktop = await claude.use('desktop'); } catch (e) {}
    if (desktop && desktop.window) runAsApp(desktop).catch(() => {});
    else if (desktop && desktop.install) offerInstall(desktop);
  });
})();
