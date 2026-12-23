'use strict';
const shared = require('../app/shared.cjs');
const priceWindow = require('./price-window.cjs');
const regexMenu = require('./regex-menu.cjs');
const monitorWindow = require('./monitor-window.cjs');
const templo = require('../templo/templo-janela.cjs');
const precos = require('../precos/precos-janela.cjs');

// Overlays are made when the game comes to the front and closed after 3 min without it (frees memory for people not playing).
const COOL_MS = 3 * 60 * 1000;
let coolTimer = null;
let warm = false;

function trackGameForOverlays(inGame) {
  if (inGame) {
    if (coolTimer) clearTimeout(coolTimer);
    coolTimer = null;
    if (warm) return;
    warm = true;
    if (!shared.regexWin) regexMenu.createRegexWindow();
    if (!shared.priceWin) priceWindow.createPriceWindow();
  } else if (warm && !coolTimer) {
    coolTimer = setTimeout(() => {
      coolTimer = null;
      warm = false;
      if (shared.regexWin && !regexMenu.isRegexOpen()) shared.regexWin.destroy();
      if (shared.priceWin && !priceWindow.isPriceVisible() && !priceWindow.hasPendingPrice()) {
        shared.priceWin.destroy();
        if (shared.priceTipWin) shared.priceTipWin.destroy();
      }
      templo.destroyTemploWindow();
      precos.destruir();
      // The monitor keeps working while the game is open in the background; its window goes only when the game is closed.
      if (shared.gameMissing) monitorWindow.destroyMonitorWindow();
    }, COOL_MS);
  }
}

Object.assign(exports, { trackGameForOverlays });
