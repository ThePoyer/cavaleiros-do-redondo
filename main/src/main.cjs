'use strict';
// What this app may do to the game: send ONE Ctrl+C (price key) or ONE Ctrl+F and Ctrl+V (regex picked), always from one
// player key with PoE2 in front. No memory read, no injection, no login, nothing bought or clicked.
// The temple and screen price keys read the screen ONCE per press (windowing/foto-do-jogo.cjs), and the picture never leaves the memory.
const { app, protocol, globalShortcut } = require('electron');
// First: every IPC channel registered after this only answers the app's own pages.
require('./app/ipc-guard.cjs').install();
const { JsonStore } = require('./host-files/store.cjs');
const storeProblem = require('./host-files/store-problem.cjs');
const { foregroundInfo, watchForeground } = require('./app/win32.cjs');
const { TradeClient } = require('./trade/trade.cjs');
const shared = require('./app/shared.cjs');
const { dlog } = require('./app/debug-log.cjs');
const security = require('./app/security.cjs');
const tradeCheck = require('./trade/trade-check-window.cjs');
const { RENDERER_DIR } = require('./app/constants.cjs');
const appIpc = require('./app/ipc.cjs');
const { lerDoGuia } = require('./app/herdar.cjs');
const { trazerDados } = require('./app/mudanca.cjs');
const gameFocus = require('./shortcuts/game-focus.cjs');
const hotkeys = require('./shortcuts/hotkeys.cjs');
const tradeIpc = require('./trade/trade-ipc.cjs');
const mainWindow = require('./windowing/main-window.cjs');
const overlays = require('./windowing/overlays.cjs');
const priceTipWindow = require('./windowing/price-tip.cjs');
const priceWindow = require('./windowing/price-window.cjs');
const regexMenu = require('./windowing/regex-menu.cjs');
const trayMenu = require('./windowing/tray.cjs');
const monitorIpc = require('./monitor/monitor-ipc.cjs');
const templo = require('./templo/templo-janela.cjs');

// Test-only switches never apply to a release build.
if (app.isPackaged) security.stripTestEnv(process.env);

// Development/tests: separate data folder (does not touch the real settings).
if (process.env.CDR_DADOS) app.setPath('userData', process.env.CDR_DADOS);

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let envTimer = null;
let focusTimer = null;

// One process fewer (~55 MB).
app.commandLine.appendSwitch('enable-features', 'NetworkServiceInProcess2');
app.setAppUserModelId('io.github.thepoyer.poe2roundradar');

protocol.registerSchemesAsPrivileged([{ scheme: 'cdr', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

function registerIpc() {
  appIpc.registerAppIpc();
  priceWindow.registerPriceIpc();
  priceTipWindow.registerPriceTipIpc();
  tradeIpc.registerTradeIpc({ onCheckPassed: () => monitorIpc.verificado() });
  regexMenu.registerRegexIpc();
  monitorIpc.registerMonitorIpc();
  templo.registerTemploIpc();
}

app.on('second-instance', () => mainWindow.showMain());

// No app window may leave the app's pages or open windows; the trade check window has its own rules.
const navRules = { packaged: app.isPackaged, rendererDir: RENDERER_DIR };
app.on('web-contents-created', (_e, wc) => {
  const guard = (ev, url) => {
    if (tradeCheck.isCheckContents(wc) || security.isAllowedNavigation(url, navRules)) return;
    ev.preventDefault();
    dlog('navegação bloqueada', { url: String(url).slice(0, 80) });
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
});

app.on('before-quit', () => {
  shared.quitting = true;
});

const loggedTickErrors = new Set();
/** Messages that change on every tick (with a number in them) stop being logged after this many. */
const MAX_TICK_ERRORS = 50;
function safeTick(name, fn) {
  return () => {
    try {
      fn();
    } catch (err) {
      const msg = String(err?.message || err);
      if (loggedTickErrors.has(name + msg) || loggedTickErrors.size >= MAX_TICK_ERRORS) return;
      loggedTickErrors.add(name + msg);
      dlog('erro no timer', { timer: name, msg, at: String(err?.stack || '').split(/\r?\n/)[1]?.trim() || '' });
    }
  };
}

// Last net for errors outside any try: logged (Electron would otherwise show an error dialog over the game).
process.on('uncaughtException', (err) => dlog('erro não tratado', { msg: String(err?.message || err), at: String(err?.stack || '').split(/\r?\n/)[1]?.trim() || '' }));
process.on('unhandledRejection', (err) => dlog('promessa rejeitada sem tratamento', { msg: String(err?.message || err) }));

app.whenReady().then(() => {
  const dataDir = app.getPath('userData');
  // Em teste (CDR_DADOS) a pasta é outra de propósito: nada vem da de verdade.
  const trazidos = process.env.CDR_DADOS ? 0 : trazerDados(app.getPath('appData'), dataDir);
  shared.configStore = new JsonStore(dataDir, 'config', storeProblem.report);
  shared.monitorStore = new JsonStore(dataDir, 'monitor', storeProblem.report);
  shared.config = shared.configStore.read();
  if (!shared.config) {
    const doGuia = lerDoGuia(app.getPath('appData'));
    shared.config = doGuia || {};
    if (doGuia) {
      shared.configStore.write(shared.config);
      dlog('primeira abertura: regex trazidos do Guia', { quantos: doGuia.regex.saved.length });
    }
  }
  storeProblem.ready();
  if (trazidos) {
    dlog('nome novo: dados trazidos da pasta antiga', { arquivos: trazidos });
    if (shared.config.window?.openWithWindows) appIpc.applyOpenWithWindows();
  }
  dlog('inicio', { version: app.getVersion(), focus: foregroundInfo().available });

  registerIpc();
  overlays.registerOverlayProtocol();
  mainWindow.createMainWindow();
  trayMenu.createTray({ onToggleMonitor: () => monitorIpc.alternar() });
  shared.trade = new TradeClient(dlog);
  setTimeout(() => shared.trade.warmUp(shared.config?.price?.league || '', shared.config?.ui?.gameNames === 'pt').catch((err) => dlog('preço: aquecimento falhou', { msg: err.message })), 1500);
  hotkeys.registerHotkeys();
  monitorIpc.iniciar();

  envTimer = setInterval(safeTick('pollEnv', () => gameFocus.pollEnv()), 1000);
  focusTimer = setInterval(safeTick('syncHotkeys', () => gameFocus.syncHotkeys()), 250);
  // Instant foreground-change notice; the two timers above stay as a fallback.
  dlog('aviso de troca de janela', { ativo: watchForeground(safeTick('foreground', () => gameFocus.syncHotkeys())) });

  if (process.env.CDR_RETRATO_DIR) require('./app/retrato.cjs').tirarRetrato();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (envTimer) clearInterval(envTimer);
  if (focusTimer) clearInterval(focusTimer);
  monitorIpc.parar();
});

app.on('window-all-closed', () => app.quit());
