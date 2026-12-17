'use strict';
const { BrowserWindow, Notification, app } = require('electron');
const { foregroundInfo } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { APP_NAME, PRELOAD } = require('../app/constants.cjs');
const { appZoom } = require('./zoom.cjs');
const gameFocus = require('../shortcuts/game-focus.cjs');
const overlays = require('./overlays.cjs');

// Kept in step with --elmo in renderer/src/assets/styles.scss.
const BACKGROUND = '#15181c';
const SYMBOLS = '#a7abb0';

function showMainOverGame() {
  if (!shared.mainWin) return;
  gameFocus.rememberGame();
  shared.overGame = true;
  overGameAt = Date.now();
  shared.mainWin.setAlwaysOnTop(true, 'screen-saver');
  if (shared.mainWin.isMinimized()) shared.mainWin.restore();
  shared.mainWin.show();
  shared.mainWin.focus();
  shared.mainWin.moveTop();
}

// The app's own key: opens over the game, and closes when already there.
function toggleOverGame() {
  if (shared.mainWin?.isVisible() && shared.overGame) return hideMain();
  if (foregroundInfo().poeFocused) showMainOverGame();
}

function showMain(route) {
  if (!shared.mainWin) return;
  gameFocus.rememberGame();
  if (shared.mainWin.isMinimized()) shared.mainWin.restore();
  shared.mainWin.show();
  shared.mainWin.focus();
  if (route) overlays.send(shared.mainWin, 'app:ir', route);
}

function hideMain() {
  if (!shared.mainWin || shared.mainWin.isDestroyed()) return;
  shared.overGame = false;
  shared.keyCapture = false;
  // Focus goes back first, while the app is still in front (Windows refuses it more often once hidden).
  gameFocus.giveBackToGame();
  shared.mainWin.setAlwaysOnTop(false);
  shared.mainWin.hide();
}

// Closing the window keeps the app working by the clock: said once, or it looks like it quit.
function warnTrayOnce() {
  if (shared.config?.ui?.avisouBandeja || !Notification.isSupported()) return;
  shared.config.ui = { ...(shared.config.ui || {}), avisouBandeja: true };
  shared.configStore.write(shared.config);
  overlays.broadcastConfig();
  new Notification({ title: APP_NAME, body: 'Continuo aberto aqui perto do relógio. Para fechar de vez, clique com o botão direito no ícone e escolha Sair.', silent: true }).show();
}

let overGameAt = 0;

function createMainWindow() {
  shared.mainWin = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: BACKGROUND,
    title: APP_NAME,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: SYMBOLS, height: 44 },
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  shared.mainWin.loadURL(overlays.rendererUrl('monitor'));
  // Old zoom stored in the profile never applies.
  shared.mainWin.webContents.on('did-finish-load', () => shared.mainWin?.webContents.setZoomFactor(appZoom()));
  shared.mainWin.once('ready-to-show', () => {
    if (process.env.CDR_RETRATO_DIR) return;
    if (process.argv.includes('--na-bandeja') || shared.config?.window?.startMinimized === true) return;
    if (foregroundInfo().poeFocused) shared.mainWin.showInactive();
    else shared.mainWin.show();
  });
  // A reload or a crashed page never sends the field's blur.
  const dropKeyCapture = () => (shared.keyCapture = false);
  shared.mainWin.webContents.on('did-start-navigation', (e) => {
    if (e.isMainFrame && !e.isSameDocument) dropKeyCapture();
  });
  shared.mainWin.webContents.on('render-process-gone', dropKeyCapture);
  shared.mainWin.webContents.on('before-input-event', (ev, input) => {
    // The hotkey only exists with the game in front: from here, the same key (or Esc) goes back to it.
    const own = String(shared.config?.hotkeys?.openApp ?? 'F9').toLowerCase();
    if ((input.key !== 'Escape' && input.key.toLowerCase() !== own) || input.type !== 'keyDown' || !shared.overGame) return;
    if (shared.keyCapture || input.isAutoRepeat || Date.now() - overGameAt < 250) return;
    ev.preventDefault();
    hideMain();
  });
  shared.mainWin.on('close', (ev) => {
    if (shared.quitting) return;
    ev.preventDefault();
    hideMain();
    warnTrayOnce();
  });
  shared.mainWin.on('minimize', () => gameFocus.giveBackToGame());
  shared.mainWin.on('focus', () => gameFocus.noteMainFocused());
  shared.mainWin.on('blur', () => {
    if (!shared.overGame) return;
    // Right after opening the game may pull focus back: take it again.
    if (Date.now() - overGameAt < 800) {
      setTimeout(() => {
        if (shared.overGame && shared.mainWin && !shared.mainWin.isFocused()) shared.mainWin.focus();
      }, 30);
      return;
    }
    shared.overGame = false;
    shared.mainWin.setAlwaysOnTop(false);
    gameFocus.forgetGame();
    setTimeout(() => {
      if (!shared.overGame && foregroundInfo().poeFocused) shared.mainWin?.hide();
    }, 50);
  });
  shared.mainWin.on('closed', () => {
    shared.mainWin = null;
    app.quit();
  });
}

Object.assign(exports, { showMainOverGame, toggleOverGame, showMain, hideMain, createMainWindow });
