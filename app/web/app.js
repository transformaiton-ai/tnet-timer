/* TNet Timer (with ALO) – pick a task, focus for 30 minutes, extend or finish, repeat. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const MIN = 60000;
  const KEY = 'alo.timer.v1';
  const DEFAULTS = { minutes: 30, sound: true, voice: true, volume: 0.8 };

  /* The "host" is whatever owns the window: the Electron shell (window.aloWin)
     or Claude's installed-artifact app (set later by claude-host.js).
     Without one, ALO runs as a plain page. */
  function electronHost(w) {
    return {
      canPin: true, canMinimize: true, canClose: true, canResize: true,
      setMini: (on) => w.setMini(on),
      setPinned: (on) => w.setPinned(on),
      getState: () => w.getState(),
      minimize: () => w.minimize(),
      close: () => w.close(),
      attention: () => w.attention(),
      notify: (title, body) => {
        if (document.hasFocus()) return;
        try { new Notification(title, { body, silent: true, icon: 'assets/icon.png' }); } catch (e) {}
      },
    };
  }
  let host = window.aloWin ? electronHost(window.aloWin) : null;

  const ENCOURAGE = [
    'Still focused? Love it.',
    'One step at a time. You got this.',
    'Deep breath. Keep going.',
    "I'm watching the clock — you do the work!",
    'Nice rhythm. Stay with it.',
  ];

  /* ---------------- state ---------------- */
  let S = load();
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && Array.isArray(s.tasks)) {
        s.settings = { ...DEFAULTS, ...(s.settings || {}) };
        return s;
      }
    } catch (e) {}
    return { tasks: [], active: null, settings: { ...DEFAULTS } };
  }
  let onPersist = null; // claude-host.js hooks in here to save to the cloud
  /* kind 'tick' = only the clock moved (spent time); anything else is a real change */
  function persist(kind) {
    if (kind !== 'tick') S.savedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
    if (onPersist) { try { onPersist(kind || 'change'); } catch (e) {} }
  }

  const now = () => Date.now();
  const blockMs = () => S.settings.minutes * MIN;
  const uid = () => Math.random().toString(36).slice(2, 9) + now().toString(36).slice(-4);
  const byId = (id) => S.tasks.find((t) => t.id === id);
  const todos = () => S.tasks.filter((t) => t.status === 'todo');
  const dones = () => S.tasks.filter((t) => t.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const activeTask = () => (S.active ? byId(S.active.id) : null);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  function remaining() {
    const a = S.active;
    if (!a) return null;
    return a.status === 'paused' ? a.left : a.endAt - now();
  }

  /* ---------------- formatting ---------------- */
  const pad = (n) => String(n).padStart(2, '0');
  function hms(totalSec) {
    const h = Math.floor(totalSec / 3600), m = Math.floor((totalSec % 3600) / 60), s = totalSec % 60;
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }
  const clock = (ms) => hms(Math.max(0, Math.ceil(ms / 1000)));
  const overClock = (ms) => hms(Math.max(0, Math.floor(ms / 1000)));
  function human(ms) {
    const m = Math.round(ms / MIN);
    if (m < 1) return ms > 0 ? '<1m' : '0m';
    const h = Math.floor(m / 60);
    return h ? `${h}h ${pad(m % 60)}m` : `${m}m`;
  }
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- elements ---------------- */
  const aloEl = $('aloTpl').content.firstElementChild.cloneNode(true);
  const slotStage = $('slotStage'), slotMini = $('slotMini');
  const clockText = $('clockText'), miniClock = $('miniClock');
  const ringProg = $('ringProg');
  const RING_C = 2 * Math.PI * 104;
  ringProg.style.strokeDasharray = String(RING_C);

  // stopwatch tick marks
  (() => {
    const g = $('ticks');
    let html = '';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2, major = i % 5 === 0;
      const r1 = major ? 111 : 113, r2 = 118;
      html += `<line class="${major ? 'major' : ''}" x1="${120 + r1 * Math.sin(a)}" y1="${120 - r1 * Math.cos(a)}" x2="${120 + r2 * Math.sin(a)}" y2="${120 - r2 * Math.cos(a)}"/>`;
    }
    g.innerHTML = html;
  })();

  const ICON = {
    play: '<svg class="ico" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
    pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.3" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.3" fill="currentColor"/>',
    resume: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
    plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
    check: '<svg class="ico" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x: '<svg class="ico" viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    now: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 9.5V13l2.5 1.8M10 3h4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  };

  /* ---------------- mini / full ---------------- */
  let mini = new URLSearchParams(location.search).get('mode') === 'mini';
  let returnToMini = false;

  function applyMiniClass() {
    document.body.classList.toggle('mode-mini', mini);
    document.body.classList.toggle('mode-full', !mini);
    (mini ? slotMini : slotStage).appendChild(aloEl);
  }

  let miniTouched = false; // the person switched size themselves: don't let a late host report undo it
  function setMini(on) {
    if (on === mini) return;
    miniTouched = true;
    mini = on;
    if (on) { closeSheet(true); $('settings').hidden = true; closeAdd(); }
    applyMiniClass();
    if (host && host.setMini) Promise.resolve(host.setMini(on)).catch(() => {});
    render();
  }

  /* ---------------- coach bubble ---------------- */
  let bubbleTimer = 0, miniMsg = null;
  function coach(text, ms = 5000) {
    const b = $('bubble');
    b.textContent = text;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => b.classList.remove('show'), ms);
    miniMsg = { text, until: now() + Math.min(ms, 4500) };
  }

  /* ---------------- toast (undo delete) ---------------- */
  let toastTimer = 0, undo = null;
  function toast(text, undoFn) {
    $('toastText').textContent = text;
    undo = undoFn;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; undo = null; }, 5000);
  }

  function restart(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  /* ---------------- time accounting ---------------- */
  function accrue() {
    const a = S.active;
    if (!a) return;
    const t = activeTask(), n = now();
    if (a.status !== 'paused' && t) t.spentMs = (t.spentMs || 0) + Math.max(0, Math.min(n - (a.lastTick || n), 5000));
    a.lastTick = n;
  }

  function resetFlags(a) {
    const r = remaining();
    a.flags = { half: r <= a.total / 2, five: r <= 5 * MIN, one: r <= MIN };
  }

  /* ---------------- actions ---------------- */
  function addTask(title) {
    title = (title || '').trim().replace(/\s+/g, ' ');
    if (!title) return null;
    const t = { id: uid(), title, status: 'todo', extensions: 0, timeouts: 0, spentMs: 0, savedMs: null, createdAt: now() };
    S.tasks.push(t);
    persist();
    Sound.pop();
    if (!S.active && todos().length === 1) coach('Nice! Hit Start and I\'ll run the clock.');
    renderLists();
    render();
    return t;
  }

  function stash() {
    const a = S.active;
    if (!a) return;
    accrue();
    const t = activeTask();
    if (t) {
      if (a.status === 'timeup') { t.savedMs = null; t.savedTotal = null; }
      else { t.savedMs = remaining(); t.savedTotal = a.total; }
    }
    S.active = null;
    lastCount = null;
  }

  function startTask(id) {
    const t = byId(id);
    if (!t || t.status !== 'todo') return;
    if (S.active && S.active.id === id) { closeSheet(); return; }
    if (S.active) stash();
    Sound.stopAll();
    const resume = t.savedMs > 1000;
    const ms = resume ? t.savedMs : blockMs();
    S.active = { id, status: 'running', endAt: now() + ms, total: resume ? Math.max(t.savedTotal || ms, ms) : ms, lastTick: now() };
    t.savedMs = null; t.savedTotal = null;
    resetFlags(S.active);
    lastCount = null; lastEncourage = now();
    persist();
    Sound.start();
    Alo.flash('wink', 1400);
    Alo.hop();
    coach(resume
      ? `Welcome back! ${clock(ms)} left on this one.`
      : pick([`Let's go! ${S.settings.minutes} minutes — I'll keep the time.`, 'Focus mode ON. You got this!', "Clock's running. One thing at a time!"]));
    closeSheet(true);
    if (returnToMini) { returnToMini = false; setMini(true); }
    renderLists();
    render();
  }

  function togglePause() {
    const a = S.active;
    if (!a || a.status === 'timeup') return;
    accrue();
    if (a.status === 'running') {
      a.left = a.endAt - now();
      a.status = 'paused';
      Sound.click();
      coach("Paused. I'll wait right here.");
    } else {
      a.endAt = now() + a.left;
      a.status = 'running';
      a.lastTick = now();
      Sound.start();
      Alo.hop();
      coach('Back at it!');
    }
    persist();
    render();
  }

  function extend() {
    const a = S.active, t = activeTask();
    if (!a || !t) return;
    accrue();
    const add = blockMs();
    if (a.status === 'running') { a.endAt += add; a.total = a.endAt - now(); }
    else if (a.status === 'paused') { a.left += add; a.total = a.left; }
    else { a.status = 'running'; a.endAt = now() + add; a.total = add; a.lastTick = now(); }
    t.extensions = (t.extensions || 0) + 1;
    resetFlags(a);
    lastCount = null;
    Sound.stopAll();
    Sound.extend();
    Alo.hop();
    Alo.flash('wink', 1200);
    const m = S.settings.minutes;
    coach(t.extensions === 1
      ? `+${m} min! Extended once — you've got this.`
      : `+${m} min. That's ${t.extensions} extensions… let's land it!`);
    persist();
    render();
    renderLists();
    const chip = document.querySelector('#chips .ext');
    if (chip) restart(chip, 'bump');
  }

  function complete() {
    const a = S.active, t = activeTask();
    if (!a || !t) return;
    accrue();
    t.status = 'done';
    t.doneAt = now();
    t.savedMs = null;
    S.active = null;
    lastCount = null;
    persist();
    Sound.stopAll();
    Sound.fanfare();
    if (mini) { returnToMini = true; setMini(false); }
    setTimeout(() => Fireworks.show(), host && returnToMini ? 350 : 30);
    Alo.cheer();
    Alo.flash('joy', 4200);
    coach(pick(['WOOHOO! Task crushed! 🎉', 'Boom! Done and dusted! 🎆', "YES! That's how it's done! 🙌"]), 4500);
    openSheet('done', t);
    renderLists();
    render();
  }

  function timeUp(silent) {
    const a = S.active, t = activeTask();
    if (!a) return;
    a.status = 'timeup';
    a.nudges = 0;
    lastCount = null;
    if (t) t.timeouts = (t.timeouts || 0) + 1;
    persist();
    if (!silent) {
      Sound.failSequence();
      Alo.shake();
      coach("BOOO… time's up! Extend, or call it done?", 8000);
      if (host && host.attention) host.attention();
      notify("Time's up! ⏰", `${t ? t.title : 'Your task'} — extend or finish?`);
    }
    render();
    renderLists();
  }

  function deleteTask(id) {
    const i = S.tasks.findIndex((t) => t.id === id);
    if (i < 0) return;
    const t = S.tasks[i];
    const wasActive = S.active && S.active.id === id ? S.active : null;
    if (wasActive) { accrue(); S.active = null; Sound.stopAll(); }
    S.tasks.splice(i, 1);
    persist();
    renderLists(); render();
    toast(`Deleted “${t.title}”`, () => {
      S.tasks.splice(Math.min(i, S.tasks.length), 0, t);
      if (wasActive && !S.active) {
        S.active = wasActive;
        S.active.lastTick = now();
        if (S.active.status === 'running' && remaining() <= 0) timeUp(true);
      }
      persist(); renderLists(); render();
    });
  }

  function renameTask(id, title) {
    const t = byId(id);
    title = (title || '').trim().replace(/\s+/g, ' ');
    if (t && title) { t.title = title; persist(); }
    renderLists(); render();
  }

  function notify(title, body) {
    if (host && host.notify) { try { host.notify(title, body); } catch (e) {} }
  }

  /* ---------------- the clock ---------------- */
  let lastCount = null, lastSave = 0, lastEncourage = now();

  function countBeat(n) {
    Sound.tick(n);
    Sound.say(String(n));
    Alo.hop();
    restart($('ghost'), 'pop');
    if (n === 10) coach('10 seconds! Last push!', 3000);
  }

  function milestones(a, r) {
    const f = a.flags || (a.flags = {});
    if (!f.half && a.total >= 6 * MIN && r <= a.total / 2) { f.half = true; coach('Halfway there — keep that momentum!'); Sound.chime(1); }
    if (!f.five && a.total > 7 * MIN && r <= 5 * MIN) { f.five = true; coach('5 minutes left. Finish strong! 💪'); Sound.chime(2); }
    if (!f.one && a.total > 2 * MIN && r <= MIN) { f.one = true; coach('One minute! Wrap it up!'); Sound.chime(3); }
    if (now() - lastEncourage > 9 * MIN && r > 2 * MIN) { lastEncourage = now(); coach(pick(ENCOURAGE)); }
  }

  function tick() {
    const a = S.active;
    if (a) {
      accrue();
      const r = remaining();
      if (a.status === 'running') {
        if (r <= 0) timeUp(false);
        else {
          if (r <= 10000) {
            const n = Math.ceil(r / 1000);
            if (n !== lastCount) { lastCount = n; countBeat(n); }
          } else lastCount = null;
          milestones(a, r);
        }
      } else if (a.status === 'timeup') {
        const over = now() - a.endAt;
        const k = Math.floor(over / (5 * MIN));
        if (k > (a.nudges || 0)) {
          a.nudges = k;
          Sound.nudge();
          coach(`Still going? ${human(over)} over — extend or finish!`, 6000);
          if (host && host.attention) host.attention();
        }
      }
      if (now() - lastSave > 5000) { lastSave = now(); persist('tick'); }
    }
    render();
  }

  /* ---------------- rendering ---------------- */
  function phase() {
    const a = S.active;
    if (!a) return 'idle';
    if (a.status === 'paused') return 'paused';
    if (a.status === 'timeup') return 'timeup';
    const r = remaining();
    if (r <= 10000) return 'final';
    if (r <= 5 * MIN && a.total > 6 * MIN) return 'hurry';
    if (r <= MIN) return 'hurry';
    return 'running';
  }

  function faceFor(ph, r) {
    switch (ph) {
      case 'idle': return 'happy';
      case 'paused': return 'sleep';
      case 'timeup': return 'sad';
      case 'final': return 'shock';
      case 'hurry': return r <= MIN ? 'worried' : 'calm';
      default: return Math.floor(r / 90000) % 3 === 0 ? 'happy' : 'calm';
    }
  }

  const setText = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  let chipsKey = '';

  function render() {
    const a = S.active, t = activeTask(), ph = phase(), r = remaining();
    if (document.body.dataset.state !== ph) document.body.dataset.state = ph;
    document.body.classList.toggle('alarm', ph === 'timeup');

    Alo.setMode(ph);
    Alo.setFace(faceFor(ph, r));

    // clock
    let text;
    if (!a) text = clock(blockMs());
    else if (ph === 'timeup') text = '00:00';
    else if (ph === 'final') text = String(Math.ceil(r / 1000));
    else text = clock(r);
    if (clockText.textContent !== text) {
      clockText.textContent = text;
      if (ph === 'final') restart(clockText, 'pop');
    }
    if (miniClock.textContent !== text) {
      miniClock.textContent = text;
      if (ph === 'final') restart(miniClock, 'pop');
    }

    // ring + bar
    const frac = !a ? 1 : ph === 'timeup' ? 0 : Math.max(0, Math.min(1, r / a.total));
    ringProg.style.strokeDashoffset = String(RING_C * (1 - frac));
    $('miniBar').style.transform = `scaleX(${frac})`;

    // labels
    const td = todos();
    let label;
    if (!a) label = td.length ? 'Ready when you are' : 'Your list is empty';
    else if (ph === 'paused') label = 'Paused';
    else if (ph === 'timeup') label = `Time's up · ${overClock(now() - a.endAt)} over`;
    else label = 'Focusing on';
    setText($('nowLabel'), label);
    setText($('nowTitle'), t ? t.title : td.length ? 'Pick a task to start' : 'Tap + to add your first task');

    // chips for the active task
    let chips = '';
    if (t) {
      if (t.extensions) chips += `<span class="chip ext">⟳ Extended ${t.extensions}×</span>`;
      if (t.timeouts) chips += `<span class="chip fail">⏰ ${t.timeouts} time-out${t.timeouts > 1 ? 's' : ''}</span>`;
      chips += `<span class="chip">⌛ ${human(t.spentMs || 0)} spent</span>`;
    }
    if (chips !== chipsKey) { chipsKey = chips; $('chips').innerHTML = chips; }

    // controls
    $('ctlRun').hidden = !a;
    $('ctlIdle').hidden = !!a;
    if (a) {
      const paused = a.status === 'paused';
      const pi = $('pauseIco');
      const want = paused ? 'resume' : 'pause';
      if (pi.dataset.k !== want) { pi.dataset.k = want; pi.innerHTML = ICON[want]; }
      setText($('pauseLbl'), paused ? 'Resume' : 'Pause');
    } else {
      setText($('startNextLbl'), td.length ? `Start: ${td[0].title}` : 'Add your first task');
      const si = $('startNextIco'), wantIco = td.length ? 'resume' : 'plus';
      if (si.dataset.k !== wantIco) { si.dataset.k = wantIco; si.innerHTML = ICON[wantIco]; }
      $('btnChoose').hidden = td.length < 2;
      $('ctlIdle').style.gridTemplateColumns = td.length < 2 ? '1fr' : '';
    }
    setText($('extendBig'), `+${S.settings.minutes}`);
    setText($('mExtend'), `+${S.settings.minutes}`);

    // mini
    $('mExtend').hidden = !a;
    $('mDone').hidden = !a;
    $('mStart').hidden = !!a || !td.length;
    const mt = $('miniTask');
    const showCoach = miniMsg && now() < miniMsg.until;
    const miniLine = showCoach ? miniMsg.text
      : t ? (ph === 'timeup' ? `Time's up! +${overClock(now() - a.endAt)}` : t.title)
      : td.length ? `Next: ${td[0].title}` : 'Add a task to begin';
    setText(mt, miniLine);
    mt.classList.toggle('coach', !!showCoach || ph === 'timeup');

    document.title = a ? `${text} · ${t ? t.title : ''} — ALO` : 'TNet Timer';
  }

  function taskRow(t, opts = {}) {
    const li = document.createElement('li');
    li.className = 'task';
    li.dataset.id = t.id;
    const isActive = !!(S.active && S.active.id === t.id);
    if (isActive) li.classList.add('is-active');
    const meta = [];
    if (t.status === 'done') {
      meta.push(`<span>${human(t.spentMs || 0)}</span>`);
      if (t.extensions) meta.push(`<span class="ext">⟳ ${t.extensions}× extended</span>`);
    } else {
      if (isActive) meta.push('<span class="nowtag">NOW</span>');
      else if (t.savedMs) meta.push(`<span class="left">${clock(t.savedMs)} left</span>`);
      if (t.extensions) meta.push(`<span class="ext">⟳ ${t.extensions}×</span>`);
      if ((t.spentMs || 0) >= MIN) meta.push(`<span>${human(t.spentMs)}</span>`);
    }
    const lead = t.status === 'done' ? ICON.check : isActive ? ICON.now : ICON.play;
    li.innerHTML =
      `<button class="t-play" tabindex="-1" aria-label="${t.status === 'done' ? 'Done' : 'Start'}">${lead}</button>` +
      `<div class="t-main"><div class="t-title" title="${esc(t.title)}">${esc(t.title)}</div><div class="t-meta">${meta.join('')}</div></div>` +
      (opts.noDelete ? '<span></span>' : `<button class="t-del" title="Delete" aria-label="Delete">${ICON.x}</button>`);
    return li;
  }

  function renderLists() {
    const td = todos(), dn = dones();
    $('todoCount').textContent = td.length;
    const list = $('todoList');
    list.innerHTML = '';
    if (!td.length) {
      list.innerHTML = '<li class="empty">Nothing here yet.<br>Tap <b>+</b> to add a task, then pick it to start the clock.</li>';
    } else {
      for (const t of td) list.appendChild(taskRow(t));
    }
    $('doneWrap').hidden = !dn.length;
    $('doneCount').textContent = dn.length;
    const dl = $('doneList');
    dl.innerHTML = '';
    for (const t of dn) dl.appendChild(taskRow(t));

    // today's stats
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const today = dn.filter((t) => t.doneAt >= start.getTime());
    const focused = today.reduce((s, t) => s + (t.spentMs || 0), 0);
    $('stats').textContent = today.length ? `Today: ${today.length} done · ${human(focused)} focused` : '';

    if (!$('sheet').hidden) renderPick();
  }

  /* ---------------- picker sheet ---------------- */
  let sheetKind = null;
  function openSheet(kind, t) {
    sheetKind = kind;
    const title = $('sheetTitle'), sub = $('sheetSub');
    if (kind === 'done') {
      title.textContent = '🎉 Done! What\'s next?';
      sub.innerHTML = `<b>${esc(t.title)}</b> — finished in ${human(t.spentMs || 0)}` +
        (t.extensions ? ` · extended ${t.extensions}×` : ' · no extensions!');
    } else if (kind === 'switch') {
      title.textContent = 'Switch to…';
      const a = activeTask();
      sub.innerHTML = a ? `<b>${esc(a.title)}</b> will be saved with its time left. Pick another task:` : 'Pick a task:';
    } else {
      title.textContent = 'Pick a task';
      sub.textContent = 'It starts a fresh ' + S.settings.minutes + '-minute countdown.';
    }
    renderPick();
    $('sheet').hidden = false;
    $('pickAddInput').value = '';
    if (!todos().length) setTimeout(() => $('pickAddInput').focus(), 60);
  }

  function renderPick() {
    const list = $('pickList');
    list.innerHTML = '';
    const td = todos().filter((t) => !(sheetKind === 'switch' && S.active && S.active.id === t.id));
    if (!td.length) {
      list.innerHTML = '<li class="empty">All clear! ✨<br>Type a new task below and hit <b>Start</b>.</li>';
      return;
    }
    for (const t of td) list.appendChild(taskRow(t, { noDelete: true }));
  }

  function closeSheet(silent) {
    if ($('sheet').hidden) return;
    $('sheet').hidden = true;
    sheetKind = null;
    if (!silent && returnToMini) { returnToMini = false; setMini(true); }
  }

  /* ---------------- add-task form ---------------- */
  function openAdd() {
    if (mini) setMini(false);
    $('addForm').hidden = false;
    $('btnAdd').classList.add('open');
    $('addInput').focus();
  }
  function closeAdd() {
    $('addForm').hidden = true;
    $('btnAdd').classList.remove('open');
    $('addInput').value = '';
  }

  /* ---------------- inline rename ---------------- */
  function beginRename(li) {
    const id = li.dataset.id, t = byId(id);
    if (!t) return;
    const box = li.querySelector('.t-title');
    const input = document.createElement('input');
    input.value = t.title;
    input.maxLength = 140;
    box.textContent = '';
    box.appendChild(input);
    input.focus(); input.select();
    let done = false;
    const finish = (save) => { if (done) return; done = true; save ? renameTask(id, input.value) : renderLists(); };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      e.stopPropagation();
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation());
  }

  /* ---------------- settings ---------------- */
  function syncSettingsUI() {
    $('setMinutes').value = String(S.settings.minutes);
    $('setSound').checked = S.settings.sound;
    $('setVoice').checked = S.settings.voice;
    $('setVolume').value = String(S.settings.volume);
  }
  function saveSettings() {
    S.settings.minutes = +$('setMinutes').value || 30;
    S.settings.sound = $('setSound').checked;
    S.settings.voice = $('setVoice').checked;
    S.settings.volume = +$('setVolume').value;
    Sound.configure(S.settings);
    persist();
    render();
  }

  /* ---------------- wiring ---------------- */
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);

  on('btnPause', 'click', togglePause);
  on('btnExtend', 'click', extend);
  on('btnDone', 'click', complete);
  on('btnSwitch', 'click', () => openSheet('switch'));
  on('btnStartNext', 'click', () => { const td = todos(); td.length ? startTask(td[0].id) : openAdd(); });
  on('btnChoose', 'click', () => openSheet('pick'));
  on('btnAdd', 'click', () => ($('addForm').hidden ? openAdd() : closeAdd()));
  on('addForm', 'submit', (e) => { e.preventDefault(); if (addTask($('addInput').value)) $('addInput').value = ''; $('addInput').focus(); });
  on('addInput', 'keydown', (e) => { if (e.key === 'Escape') closeAdd(); });
  on('addInput', 'blur', () => setTimeout(() => { if (!$('addInput').value.trim() && document.activeElement !== $('addInput')) closeAdd(); }, 150));

  on('pickAddForm', 'submit', (e) => {
    e.preventDefault();
    const t = addTask($('pickAddInput').value);
    if (t) startTask(t.id);
  });
  on('sheetClose', 'click', () => closeSheet());
  on('sheet', 'click', (e) => { if (e.target === $('sheet')) closeSheet(); });
  on('pickList', 'click', (e) => { const li = e.target.closest('.task'); if (li) startTask(li.dataset.id); });

  on('todoList', 'click', (e) => {
    const li = e.target.closest('.task');
    if (!li || li.querySelector('input')) return;
    if (e.target.closest('.t-del')) { deleteTask(li.dataset.id); return; }
    if (S.active && S.active.id === li.dataset.id) return;
    startTask(li.dataset.id);
  });
  on('todoList', 'dblclick', (e) => { const li = e.target.closest('.task'); if (li && e.target.closest('.t-title')) beginRename(li); });
  on('doneList', 'click', (e) => {
    const li = e.target.closest('.task');
    if (li && e.target.closest('.t-del')) deleteTask(li.dataset.id);
  });
  on('btnClearDone', 'click', () => {
    const removed = dones();
    if (!removed.length) return;
    S.tasks = S.tasks.filter((t) => t.status !== 'done');
    persist(); renderLists();
    toast(`Cleared ${removed.length} done task${removed.length > 1 ? 's' : ''}`, () => { S.tasks.push(...removed); persist(); renderLists(); });
  });
  on('toastUndo', 'click', () => { if (undo) undo(); undo = null; $('toast').hidden = true; });

  on('btnMini', 'click', () => setMini(true));
  on('mExpand', 'click', () => setMini(false));
  on('mExtend', 'click', extend);
  on('mDone', 'click', complete);
  on('mStart', 'click', () => { const td = todos(); if (td.length) startTask(td[0].id); });

  on('btnSettings', 'click', () => { syncSettingsUI(); $('settings').hidden = false; });
  on('settingsClose', 'click', () => ($('settings').hidden = true));
  on('settings', 'click', (e) => { if (e.target === $('settings')) $('settings').hidden = true; });
  ['setMinutes', 'setSound', 'setVoice', 'setVolume'].forEach((id) => on(id, id === 'setVolume' ? 'input' : 'change', saveSettings));
  document.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.test;
    Sound.stopAll();
    if (k === 'alarm') { Sound.failSequence(); Alo.shake(); Alo.flash('sad', 5500); }
    if (k === 'win') { Sound.fanfare(); Fireworks.show(); Alo.cheer(); Alo.flash('joy', 3500); }
    if (k === 'count') {
      let n = 5;
      const step = () => { Sound.tick(n); Sound.say(String(n)); Alo.hop(); if (--n > 0) setTimeout(step, 1000); };
      step();
    }
  }));

  // window buttons: only the ones the current host supports are shown
  let pinned = true;
  function paintPin() { $('btnPin').classList.toggle('on', pinned); $('btnPin').title = pinned ? 'Always on top: ON' : 'Always on top: OFF'; }
  function applyHost() {
    const h = host || {};
    $('btnPin').hidden = !h.canPin;
    $('btnMinimize').hidden = !h.canMinimize;
    $('btnClose').hidden = !h.canClose;
    $('btnMini').hidden = !h.canResize;
    document.body.classList.toggle('has-host', !!host);
    paintPin();
    if (h.getState) {
      Promise.resolve(h.getState()).then((st) => {
        if (!st) return;
        pinned = !!st.onTop; paintPin();
        if (!miniTouched && (st.mode === 'mini') !== mini) { mini = st.mode === 'mini'; applyMiniClass(); render(); }
      }).catch(() => {});
    }
  }
  on('btnMinimize', 'click', () => host && host.minimize && host.minimize());
  on('btnClose', 'click', () => { accrue(); persist(); if (host && host.close) host.close(); });
  on('btnPin', 'click', async () => {
    if (!host || !host.setPinned) return;
    try { pinned = !!(await host.setPinned(!pinned)); } catch (e) {}
    paintPin();
  });

  /* a slim banner under the title bar (install the app, allow floating on top…) */
  function banner(opts) {
    const b = $('banner');
    if (!opts) { b.hidden = true; return; }
    $('bannerText').textContent = opts.text;
    const btn = $('bannerBtn');
    btn.hidden = !opts.button;
    btn.textContent = opts.button || '';
    btn.onclick = opts.onClick || null;
    b.hidden = false;
  }
  on('bannerX', 'click', () => banner(null));

  /* bridge for claude-host.js (installed artifact app + cloud saving) */
  window.aloApp = {
    setHost(h) { host = h; applyHost(); },
    banner,
    isMini: () => mini,
    getPref: (k, d) => (S.prefs && k in S.prefs ? S.prefs[k] : d),
    setPref(k, v) { S.prefs = { ...(S.prefs || {}), [k]: v }; persist(); },
    exportState: () => { accrue(); return JSON.stringify(S); },
    savedAt: () => S.savedAt || 0,
    hasData: () => S.tasks.length > 0,
    set onPersist(fn) { onPersist = fn; },
    importState(json) {
      let s;
      try { s = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { return false; }
      if (!s || !Array.isArray(s.tasks)) return false;
      s.settings = { ...DEFAULTS, ...(s.settings || {}) };
      const hadActive = S.active && S.active.id;
      S = s;
      if (S.active) {
        const t = activeTask();
        if (!t || t.status !== 'todo') S.active = null;
        else {
          S.active.lastTick = now();
          if (S.active.status === 'running' && remaining() <= 0) timeUp(true);
        }
      }
      if (!S.active || S.active.id !== hadActive) lastCount = null;
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
      Sound.configure(S.settings);
      renderLists();
      render();
      return true;
    },
    statusLine() {
      const a = S.active, t = activeTask();
      if (!a || !t) return todos().length ? `Next: ${todos()[0].title}` : 'No task running';
      if (a.status === 'timeup') return `Time's up · ${t.title}`;
      return `${clock(remaining())} left${a.status === 'paused' ? ' (paused)' : ''} · ${t.title}`;
    },
  };
  applyHost();

  // keyboard
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (!$('settings').hidden) $('settings').hidden = true;
      else if (!$('sheet').hidden) closeSheet();
      else closeAdd();
      return;
    }
    if (!$('sheet').hidden || !$('settings').hidden) return;
    if (k === ' ') { e.preventDefault(); togglePause(); }
    else if (k === 'e') extend();
    else if (k === 'd') complete();
    else if (k === 's' && S.active) openSheet('switch');
    else if (k === 'n') { e.preventDefault(); openAdd(); }
    else if (k === 'm') setMini(!mini);
  });

  // keep keyboard focus off buttons so Space never double-fires
  document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) b.blur(); });
  document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });
  addEventListener('beforeunload', () => { accrue(); persist('tick'); });

  /* ---------------- boot ---------------- */
  Sound.configure(S.settings);
  Fireworks.init($('fx'), { onLaunch: () => Sound.whoosh(), onBurst: () => Sound.boom() });
  applyMiniClass();
  Alo.mount(aloEl);

  if (S.active) {
    const t = activeTask();
    if (!t || t.status !== 'todo') S.active = null;
    else {
      S.active.lastTick = now();
      if (S.active.status === 'running' && remaining() <= 0) timeUp(true);
    }
  }
  renderLists();
  render();
  setInterval(tick, 250);
  setTimeout(() => {
    if (S.active) return;
    coach(todos().length ? 'Hi, I\'m ALO! Pick a task and I\'ll start the clock.' : 'Hi, I\'m ALO! Tap + to add your first task.', 6000);
  }, 700);
})();
