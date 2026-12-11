'use strict';
// Runs in an isolated world: watches the gamepad for the quit combo and
// exposes a tiny API to the offline page. The game itself sees nothing new.
const { ipcRenderer, contextBridge } = require('electron');

contextBridge.exposeInMainWorld('nfsu2deck', {
  retry: () => ipcRenderer.send('nfsu2:retry'),
  quit: () => ipcRenderer.send('nfsu2:quit')
});

(async () => {
  let combo = [8, 9], holdMs = 1500;
  try { const c = await ipcRenderer.invoke('nfsu2:config'); combo = c.quitCombo || combo; holdMs = c.quitHoldMs || holdMs; } catch (_) {}
  let since = 0, toast = null;

  const showToast = (on) => {
    if (on && !toast && document.body) {
      toast = document.createElement('div');
      toast.textContent = 'Keep holding to quit…';
      toast.style.cssText = 'position:fixed;left:50%;top:24px;transform:translateX(-50%);z-index:2147483647;' +
        'background:rgba(0,0,0,.8);color:#fff;font:600 18px system-ui,sans-serif;padding:10px 18px;border-radius:10px;pointer-events:none';
      document.body.appendChild(toast);
    } else if (!on && toast) { toast.remove(); toast = null; }
  };

  setInterval(() => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let held = false;
    for (const p of pads) {
      if (p && combo.every((i) => p.buttons[i] && p.buttons[i].pressed)) { held = true; break; }
    }
    const now = performance.now();
    if (held) {
      if (!since) since = now;
      if (now - since > 400) showToast(true);
      if (now - since >= holdMs) ipcRenderer.send('nfsu2:quit');
    } else { since = 0; showToast(false); }
  }, 50);
})();
