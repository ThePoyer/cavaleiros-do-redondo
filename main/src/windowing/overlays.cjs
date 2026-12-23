'use strict';
// Each overlay has its own origin: Chromium zoom is per origin, and overlays sharing one changed each other's zoom.
const { protocol, net } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('url');
const shared = require('../app/shared.cjs');
const { RENDERER_DIR, DEV_URL } = require('../app/constants.cjs');

function registerOverlayProtocol() {
  protocol.handle('cdr', (req) => {
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    } catch {
      return new Response('', { status: 400 });
    }
    const file = path.normalize(path.join(RENDERER_DIR, rel));
    // With the trailing separator: a sibling folder with a similar name does not pass.
    if (file !== RENDERER_DIR && !file.startsWith(RENDERER_DIR + path.sep)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function overlayUrl(hash, host = 'overlay') {
  if (DEV_URL) return `${DEV_URL.replace('localhost', '127.0.0.1')}/#/${hash}`;
  return `cdr://${host}/index.html#/${hash}`;
}

function rendererUrl(hash) {
  if (DEV_URL) return `${DEV_URL}/#/${hash}`;
  const file = path.join(RENDERER_DIR, 'index.html');
  // Encoded: a folder named with # or % (e.g. "C#") would otherwise cut the path.
  return `${pathToFileURL(file).href}#/${hash}`;
}

function send(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// Every window must hear it: the ones that save a setting write the whole config back (an old copy would undo it).
function broadcastConfig(except) {
  for (const [, w] of namedWindows()) if (w.webContents !== except) send(w, 'config:changed', shared.config);
}

// Add a new window here.
function namedWindows() {
  const all = [['main', shared.mainWin], ['regex', shared.regexWin], ['price', shared.priceWin], ['price-tip', shared.priceTipWin], ['monitor', shared.monitorWin], ['templo', shared.temploWin], ['templo-casas', shared.temploCasasWin], ['precos', shared.precosWin]];
  return all.filter(([, w]) => w && !w.isDestroyed());
}

function overlayWindows() {
  return namedWindows().map(([, w]) => w).filter((w) => w !== shared.mainWin);
}

// Overlays are created on demand (each window is a ~80 MB Chromium process); waits up to 6 s for the page to mount.
function whenOverlayReady(win, selector) {
  return new Promise((resolve) => {
    if (win && win.__ready) return resolve(true);
    const t0 = Date.now();
    const check = () => {
      if (!win || win.isDestroyed() || Date.now() - t0 > 6000) return resolve(false);
      if (win.webContents.isLoading()) return void setTimeout(check, 40);
      win.webContents
        .executeJavaScript(`!!document.querySelector(${JSON.stringify(selector)})`)
        .then((ok) => (ok ? ((win.__ready = true), resolve(true)) : void setTimeout(check, 40)), () => setTimeout(check, 60));
    };
    check();
  });
}

// The common shape of every window drawn over the game: never takes focus, never shows in the taskbar.
function overlayOptions(extra = {}) {
  const { PRELOAD } = require('../app/constants.cjs');
  const { webPreferences, ...rest } = extra;
  return {
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    fullscreenable: false,
    backgroundColor: '#00000000',
    ...rest,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true, ...webPreferences },
  };
}

Object.assign(exports, { namedWindows, overlayWindows, overlayOptions, send, rendererUrl, overlayUrl, broadcastConfig, whenOverlayReady, registerOverlayProtocol });
