'use strict';
// NFSU2 Deck: standalone full-screen launcher for https://nfsu2.xyz
// Built for Steam Deck (Desktop and Game Mode), works on any x86_64 Linux.
const { app, BrowserWindow, ipcMain, session, powerSaveBlocker } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const userDataDir = app.getPath('userData');            // ~/.config/NFSU2 Deck
try { fs.mkdirSync(userDataDir, { recursive: true }); } catch (_) {}

// ---------- logging: ~/.config/NFSU2 Deck/nfsu2-deck.log ----------
const logPath = path.join(userDataDir, 'nfsu2-deck.log');
try { if (fs.existsSync(logPath)) fs.renameSync(logPath, logPath + '.previous'); } catch (_) {}
function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`;
  try { fs.appendFileSync(logPath, line); } catch (_) {}
  process.stdout.write(line);
}
process.on('uncaughtException', (e) => log('uncaughtException', e.stack || String(e)));

// ---------- config (only your overrides live in config.json) ----------
const CONFIG_VERSION = 2;
const DEFAULTS = {
  url: 'https://nfsu2.xyz/',
  fullscreen: true,
  quitCombo: [8, 9],      // standard mapping: 8 = View, 9 = Menu
  quitHoldMs: 1500,
  downloadDir: path.join(os.homedir(), 'Downloads', 'NFSU2'),
  zoomFactor: 1.0,
  extraSwitches: {},      // e.g. { "ozone-platform": "x11" }
  graphicsMode: 'auto'    // auto | standard | vulkan
};
const configPath = path.join(userDataDir, 'config.json');
function loadConfig() {
  let user = {};
  try {
    user = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (user._configVersion !== CONFIG_VERSION) {
      // v1.0.0 wrote all defaults (including the flags that broke start-up). Move it aside.
      fs.renameSync(configPath, configPath + '.v1-backup');
      log('old config moved to config.json.v1-backup');
      user = {};
    }
  } catch (e) {
    if (e.code !== 'ENOENT') log('config.json unreadable, using defaults:', e.message);
    user = {};
  }
  if (!fs.existsSync(configPath)) {
    try { fs.writeFileSync(configPath, JSON.stringify({ _configVersion: CONFIG_VERSION, graphicsMode: 'auto' }, null, 2)); } catch (_) {}
  }
  try { fs.writeFileSync(path.join(userDataDir, 'config.defaults.json'), JSON.stringify(DEFAULTS, null, 2)); } catch (_) {}
  return { ...DEFAULTS, ...user };
}
const cfg = loadConfig();

// ---------- graphics mode state (auto fallback between launches) ----------
const statePath = path.join(userDataDir, 'gpu-state.json');
let state = { mode: 'standard', vulkanBad: false, webgpuOkIn: null };
const args = process.argv.slice(1);
if (args.includes('--reset')) { try { fs.unlinkSync(statePath); } catch (_) {} }
try { state = { ...state, ...JSON.parse(fs.readFileSync(statePath, 'utf8')) }; } catch (_) {}
const saveState = () => { try { fs.writeFileSync(statePath, JSON.stringify(state, null, 2)); } catch (_) {} };

let mode = cfg.graphicsMode === 'auto' ? state.mode : cfg.graphicsMode;
if (args.includes('--safe-mode')) mode = 'safe';
const diagnostics = args.includes('--diagnostics');
const windowed = args.includes('--windowed');

// ---------- Chromium switches (before 'ready') ----------
const sw = (k, v) => (v === undefined ? app.commandLine.appendSwitch(k) : app.commandLine.appendSwitch(k, String(v)));
sw('autoplay-policy', 'no-user-gesture-required');
sw('disable-renderer-backgrounding');
sw('disable-background-timer-throttling');
sw('disable-features', 'HardwareMediaKeyHandling');
if (mode !== 'safe') {
  sw('enable-unsafe-webgpu');
  sw('ignore-gpu-blocklist');
}
// What the game itself asks for on Linux: chrome://flags/#enable-vulkan + #default-angle-vulkan
if (mode === 'vulkan') { sw('enable-features', 'Vulkan,DefaultANGLEVulkan,VulkanFromANGLE'); sw('use-angle', 'vulkan'); }
for (const [k, v] of Object.entries(cfg.extraSwitches || {})) {
  if (v === false || v === null) continue;
  v === true ? sw(k) : sw(k, v);
}
log(`start v${app.getVersion()} electron ${process.versions.electron} chrome ${process.versions.chrome}`,
  `mode=${mode}`, `args=${args.join(' ')}`,
  `XDG_SESSION_TYPE=${process.env.XDG_SESSION_TYPE} WAYLAND_DISPLAY=${process.env.WAYLAND_DISPLAY || ''} DISPLAY=${process.env.DISPLAY || ''} SteamGameId=${process.env.SteamGameId || ''}`);

function relaunchIn(newMode, why) {
  log(`relaunching in ${newMode} mode: ${why}`);
  state.mode = newMode; saveState();
  app.relaunch({ args: args.filter((a) => !['--safe-mode', '--reset'].includes(a)) });
  app.exit(0);
}

if (!app.requestSingleInstanceLock()) { log('already running, exiting'); app.quit(); }

const allowedHost = new URL(cfg.url).hostname;
const isGameUrl = (u) => {
  try { const h = new URL(u).hostname; return h === allowedHost || h.endsWith('.' + allowedHost); }
  catch { return false; }
};

let win = null;
let blockerId = null;
let painted = false;
let gpuCrashes = 0;

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800,
    fullscreen: cfg.fullscreen && !windowed,
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    title: 'NFSU2 Deck',
    show: true, // show at once; never wait on the first paint
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
      partition: 'persist:nfsu2',
      zoomFactor: cfg.zoomFactor
    }
  });
  win.setMenu(null);
  win.once('ready-to-show', () => { painted = true; log('first paint'); win.focus(); });
  win.on('unresponsive', () => log('window unresponsive'));

  // If nothing paints in 20 s in Vulkan mode, that mode is broken here: go back.
  setTimeout(() => {
    if (!painted) {
      log('no first paint after 20s');
      if (mode === 'vulkan') { state.vulkanBad = true; relaunchIn('standard', 'vulkan mode did not paint'); }
    }
  }, 20000);

  const wc = win.webContents;
  wc.setUserAgent(wc.getUserAgent().replace(/\s?(Electron|nfsu2-deck|NFSU2 Deck)\/\S+/g, ''));

  wc.setWindowOpenHandler(({ url }) => {
    if (isGameUrl(url)) wc.loadURL(url); else log('blocked external link:', url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!isGameUrl(url) && !url.startsWith('file:') && !url.startsWith('chrome:')) { e.preventDefault(); log('blocked navigation:', url); }
  });

  let loadFailed = false;
  wc.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument && isGameUrl(d.url)) loadFailed = false; });
  wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return;
    loadFailed = true;
    log('load failed', code, desc, url);
    win.loadFile(path.join(__dirname, 'offline.html'), { query: { reason: `${desc} (${code})` } });
  });

  wc.on('did-finish-load', async () => {
    const url = wc.getURL();
    log('loaded', url);
    if (!isGameUrl(url) || loadFailed) return;
    try {
      const info = await wc.executeJavaScript(`(async () => {
        if (location.protocol !== 'https:' || !document.querySelector('script[src*="main.js"]')) return null;
        const r = { hasGpu: !!navigator.gpu, adapter: false, coi: self.crossOriginIsolated };
        try { const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
              if (a) { r.adapter = true; r.info = a.info ? { vendor: a.info.vendor, arch: a.info.architecture, desc: a.info.description, fallback: !!a.info.isFallbackAdapter } : null;
                     r.software = !!(a.info && (a.info.isFallbackAdapter || /swiftshader|llvmpipe|lavapipe|softpipe/i.test([a.info.vendor, a.info.architecture, a.info.description].join(' ')))); } }
        catch (e) { r.err = String(e); }
        return r; })()`, true);
      if (!info) return; // not the real game page
      log('webgpu check', info);
      if (cfg.graphicsMode === 'auto') {
        const good = info.adapter && !info.software;
        if (good) { if (state.webgpuOkIn !== mode) { state.webgpuOkIn = mode; saveState(); } }
        else if (mode === 'standard' && !state.vulkanBad) relaunchIn('vulkan', info.adapter ? 'WebGPU is on software graphics (SwiftShader) in standard mode' : 'no WebGPU adapter in standard mode');
        else if (mode === 'vulkan') { state.vulkanBad = true; relaunchIn('standard', 'vulkan mode did not give hardware WebGPU either'); }
      }
    } catch (e) { log('webgpu check failed', String(e)); }
  });

  wc.on('console-message', (e) => {
    if (e.level === 'error') log('page error:', String(e.message).slice(0, 300));
  });

  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.control && input.key.toLowerCase() === 'q') app.quit();
    if (input.key === 'F5') { wc.reload(); e.preventDefault(); }
    if (input.key === 'F12') { wc.toggleDevTools(); e.preventDefault(); }
  });

  wc.on('render-process-gone', (_e, d) => {
    log('renderer gone', d);
    if (d.reason !== 'clean-exit') setTimeout(() => wc.loadURL(cfg.url), 1000);
  });

  wc.loadURL(diagnostics ? 'chrome://gpu' : cfg.url);
}

app.on('child-process-gone', (_e, d) => {
  log('child process gone', d);
  if (d.type === 'GPU' && d.reason !== 'clean-exit') {
    gpuCrashes++;
    if (mode === 'vulkan' && gpuCrashes >= 2) { state.vulkanBad = true; relaunchIn('standard', 'GPU process crashed in vulkan mode'); }
  }
});

function setupSession() {
  const ses = session.fromPartition('persist:nfsu2');
  const allowed = new Set(['fullscreen', 'pointerLock', 'persistent-storage', 'clipboard-sanitized-write', 'fileSystem', 'storage-access', 'window-management']);
  ses.setPermissionRequestHandler((wc, perm, cb, details) => cb(allowed.has(perm) && isGameUrl(details.requestingUrl || wc.getURL())));
  ses.setPermissionCheckHandler((_wc, perm, origin) => allowed.has(perm) && isGameUrl(origin));
  ses.on('will-download', (_e, item) => {
    try { fs.mkdirSync(cfg.downloadDir, { recursive: true }); } catch (_) {}
    item.setSavePath(path.join(cfg.downloadDir, item.getFilename()));
    item.once('done', (_e2, s) => log('download', s, item.getSavePath()));
  });
}

ipcMain.on('nfsu2:quit', () => { log('quit requested'); app.quit(); });
ipcMain.on('nfsu2:retry', () => win && win.webContents.loadURL(cfg.url));
ipcMain.handle('nfsu2:config', () => ({ quitCombo: cfg.quitCombo, quitHoldMs: cfg.quitHoldMs }));

app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });

app.whenReady().then(() => {
  log('gpu feature status', app.getGPUFeatureStatus());
  app.getGPUInfo('basic').then((i) => log('gpu', (i.gpuDevice || []).map((g) => ({ vendor: g.vendorId, device: g.deviceId, active: g.active })))).catch(() => {});
  setupSession();
  blockerId = powerSaveBlocker.start('prevent-display-sleep');
  createWindow();
});

app.on('will-quit', () => {
  if (blockerId !== null && powerSaveBlocker.isStarted(blockerId)) powerSaveBlocker.stop(blockerId);
  log('exit');
});
app.on('window-all-closed', () => app.quit());
