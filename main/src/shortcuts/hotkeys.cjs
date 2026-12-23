'use strict';
const { globalShortcut } = require('electron');
const { isKeyDown, keyRepeatDelayMs, vkOf } = require('../app/win32.cjs');
const { createPressGuard } = require('./one-press.cjs');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const mainWindow = require('../windowing/main-window.cjs');
const priceWindow = require('../windowing/price-window.cjs');
const regexMenu = require('../windowing/regex-menu.cjs');
const templo = require('../templo/templo-janela.cjs');
const precos = require('../precos/precos-janela.cjs');

// Windows repeats a held hotkey: each one runs once per press.
const pressGuard = createPressGuard({ isKeyDown, vkOf, repeatDelayMs: keyRepeatDelayMs });

// Keys the app sends to the game, and the game's own copy keys: as a hotkey they would trigger on every copy or paste.
const SENT_KEYS = new Set(['ctrl+alt+c', 'ctrl+c', 'ctrl+v', 'ctrl+f', 'ctrl+a']);

// Windows registers a symbol key by its place on a US keyboard: on other layouts (ABNT2: ') the hotkey never fires.
// Only = and - sit in the same place. Kept in step with isLayoutKey (renderer ui/key-label.ts).
function isLayoutKey(accel) {
  const s = String(accel || '');
  const key = s === '+' || s.endsWith('++') ? '+' : s.split('+').pop() || '';
  return key.length === 1 && !/^[A-Za-z0-9=-]$/.test(key);
}

function tryRegister(accel, fn) {
  if (SENT_KEYS.has(String(accel).toLowerCase().replace(/\s+/g, ''))) {
    dlog('atalho ignorado (tecla que o app manda ao jogo)', { key: accel });
    return false;
  }
  if (isLayoutKey(accel)) {
    dlog('atalho NÃO registrado (símbolo muda de lugar em cada teclado)', { key: accel });
    shared.hotkeyConflicts.add(accel);
    return false;
  }
  try {
    // register() returns false (no error) when another program already uses the combination.
    const onKey = () => {
      shared.lastHotkeyAt = Date.now();
      fn();
    };
    if (globalShortcut.register(accel, onKey)) return true;
    dlog('atalho NÃO registrado (outro programa usa a tecla?)', { key: accel });
  } catch (err) {
    dlog('atalho falhou', { key: accel, err: err.message });
  }
  shared.hotkeyConflicts.add(accel);
  return false;
}

function registerHotkeys() {
  regexMenu.closeRegexMenu();
  globalShortcut.unregisterAll();
  pressGuard.reset();
  if (!shared.hotkeysActive) return;
  shared.hotkeyConflicts = new Set(); // only rebuilt on a real registration: the warning stays visible outside the game
  const hk = shared.config?.hotkeys || {};
  const bind = (accel, fn, opts) => (accel ? tryRegister(accel, pressGuard.oncePerPress(accel, fn, opts)) : false);
  bind(hk.regexMenu ?? 'F6', () => {
    if (!regexMenu.isRegexOpen()) return void regexMenu.openRegexMenu();
    regexMenu.closeRegexMenu();
  });
  // The item copy fakes a key-up of the hotkey, so the guard waits for the repeats to stop.
  bind(hk.priceCheck ?? 'F2', () => priceWindow.startPriceCheck(), { fakesRelease: true });
  bind(hk.templo ?? 'F4', () => templo.tecla());
  bind(hk.ritual ?? 'F3', () => precos.tecla('ritual'));
  bind(hk.moedas ?? 'F5', () => precos.tecla('moedas'));
  bind(hk.openApp ?? 'F9', () => mainWindow.toggleOverGame());
  // The keys were all released above: the open price window needs its Esc back.
  priceWindow.holdEscape();
}

Object.assign(exports, { registerHotkeys });
