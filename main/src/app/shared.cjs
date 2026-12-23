'use strict';
module.exports = {
  mainWin: null,
  regexWin: null,
  priceWin: null,
  priceTipWin: null,
  monitorWin: null,
  temploWin: null,
  temploCasasWin: null,
  precosWin: null,

  trade: null,
  // Main window over the game (opened by its key); minimizes again on a click in the game.
  overGame: false,
  // While the regex menu is using the clipboard, the price check ignores changes.
  suppressClipUntil: 0,
  configStore: undefined,
  monitorStore: undefined,
  config: {},
  lastHotkeyAt: 0,
  // When the player last pressed the price key: the monitor gives way to it.
  lastPriceAt: 0,
  // Hotkeys are only registered while PoE2 is in the foreground.
  hotkeysActive: false,
  hotkeyConflicts: new Set(),
  lastFg: { available: false, poeFocused: false },
  // True until the game window is seen (kept by game-focus.cjs).
  gameMissing: true,
  // A hotkey field of the main window waits for a key: ESC clears it instead of hiding the window.
  keyCapture: false,
  quitting: false,
};
