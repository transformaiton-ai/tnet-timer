/* TNet Timer desktop extras: the "Open when I sign in" switch in Settings.
   Only in the installed desktop app; as a Claude artifact this does nothing. */
(() => {
  'use strict';
  const w = window.aloWin;
  const row = document.getElementById('rowAutostart');
  const box = document.getElementById('setAutostart');
  if (!w || !w.setAutostart || !row || !box) return;
  row.hidden = false;
  w.getState().then((s) => { box.checked = !!(s && s.autostart); }).catch(() => {});
  box.addEventListener('change', () => {
    w.setAutostart(box.checked).then((on) => { box.checked = !!on; }).catch(() => {});
  });
})();
