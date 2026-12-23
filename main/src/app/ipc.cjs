'use strict';
const { app, ipcMain, clipboard, shell } = require('electron');
const shared = require('./shared.cjs');
const { sanitizeConfig, isOpenableUrl } = require('./security.cjs');
const { applyZoom, appZoom } = require('../windowing/zoom.cjs');
const gameFocus = require('../shortcuts/game-focus.cjs');
const hotkeys = require('../shortcuts/hotkeys.cjs');
const mainWindow = require('../windowing/main-window.cjs');
const monitorWindow = require('../windowing/monitor-window.cjs');
const overlays = require('../windowing/overlays.cjs');

function registerAppIpc() {
  ipcMain.handle('config:get', () => shared.config);
  ipcMain.handle('config:set', (e, raw) => {
    const prev = shared.config;
    const next = sanitizeConfig(raw);
    if (!next) return false;
    // The overlay position is saved by the main process on drag end; the page's copy must not restore the old one.
    if (next.monitor && typeof next.monitor === 'object') next.monitor = { ...next.monitor, pos: prev?.monitor?.pos ?? null };
    shared.config = next;
    shared.configStore.write(shared.config);
    if (JSON.stringify(prev?.hotkeys) !== JSON.stringify(next.hotkeys)) hotkeys.registerHotkeys();
    if (prev?.overlay?.scale !== next.overlay?.scale) {
      for (const w of overlays.overlayWindows()) applyZoom(w);
      monitorWindow.resizeMonitorWindow();
    }
    if (prev?.ui?.appScale !== next.ui?.appScale && shared.mainWin && !shared.mainWin.isDestroyed()) shared.mainWin.webContents.setZoomFactor(appZoom());
    if (prev?.window?.openWithWindows !== next.window?.openWithWindows) applyOpenWithWindows();
    gameFocus.pollEnv();
    overlays.broadcastConfig(e.sender);
    return true;
  });
  ipcMain.on('env:key-capture', (e, on) => {
    if (e.sender === shared.mainWin?.webContents) shared.keyCapture = on === true;
  });
  ipcMain.handle('clipboard:write', async (_e, text) => {
    await clipboard.writeText(String(text ?? ''));
    return true;
  });
  // Only when the player clicks "paste" in the app's own window.
  ipcMain.handle('clipboard:read', async (e) => (e.sender === shared.mainWin?.webContents ? String((await clipboard.readText()) || '') : ''));
  ipcMain.handle('shell:openExternal', (_e, url) => {
    if (!isOpenableUrl(url)) return false;
    void shell.openExternal(url);
    return true;
  });
  ipcMain.handle('shell:openData', () => shell.openPath(app.getPath('userData')));
  ipcMain.handle('app:versao', () => app.getVersion());
  ipcMain.on('app:fechar', () => mainWindow.hideMain());
}

// Starts hidden by the clock, so the monitor is ready when the game opens.
function applyOpenWithWindows() {
  if (!app.isPackaged) return;
  // O registro com o nome antigo abriria um programa que não existe mais.
  app.setLoginItemSettings({ name: 'br.cavaleirosdoredondo.app', openAtLogin: false });
  app.setLoginItemSettings({ openAtLogin: shared.config?.window?.openWithWindows === true, args: ['--na-bandeja'] });
}

Object.assign(exports, { registerAppIpc, applyOpenWithWindows });
