'use strict';
// Só no desenvolvimento: abre as janelas de verdade, sem o jogo, tira um PNG de cada uma e fecha.
//   CDR_RETRATO_DIR=pasta  CDR_RETRATO_ITEM=item.txt  CDR_RETRATO_ROTAS=monitor,regex,ajustes
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const shared = require('./shared.cjs');
const overlays = require('../windowing/overlays.cjs');
const priceWindow = require('../windowing/price-window.cjs');
const regexMenu = require('../windowing/regex-menu.cjs');
const { regexWidth, applyZoom } = require('../windowing/zoom.cjs');

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function foto(win, nome) {
  const dir = process.env.CDR_RETRATO_DIR;
  try {
    fs.writeFileSync(path.join(dir, nome + '.png'), (await win.webContents.capturePage()).toPNG());
  } catch (err) {
    fs.writeFileSync(path.join(dir, nome + '.erro.txt'), String(err));
  }
}

function tirarRetrato() {
  setTimeout(async () => {
    fs.mkdirSync(process.env.CDR_RETRATO_DIR, { recursive: true });
    if (process.env.CDR_RETRATO_ITEM) {
      priceWindow.showPrice(fs.readFileSync(process.env.CDR_RETRATO_ITEM, 'utf8'));
      await dormir(Number(process.env.CDR_RETRATO_ESPERA || 8000));
      if (shared.priceWin) await foto(shared.priceWin, 'preco');
      priceWindow.hidePrice();
    }
    if (process.env.CDR_RETRATO_REGEX) {
      if (!shared.regexWin) regexMenu.createRegexWindow();
      await overlays.whenOverlayReady(shared.regexWin, '.menu');
      regexMenu.markRegexShown();
      shared.regexWin.setSize(regexWidth(), 420);
      applyZoom(shared.regexWin);
      overlays.send(shared.regexWin, 'regex:show', { items: regexMenu.regexItems(), last: null });
      shared.regexWin.setPosition(200, 200);
      shared.regexWin.showInactive();
      await dormir(900);
      await foto(shared.regexWin, 'regex-menu');
      regexMenu.closeRegexMenu();
    }
    const rotas = (process.env.CDR_RETRATO_ROTAS || '').split(',').filter(Boolean);
    if (rotas.length) shared.mainWin.showInactive();
    for (const rota of rotas) {
      await shared.mainWin.webContents.executeJavaScript(`location.hash = '#/${rota.replace(/[^\w?=&/-]/g, '')}'`);
      await dormir(1200);
      await foto(shared.mainWin, 'app-' + rota.replace(/[^a-z0-9]+/gi, '-'));
    }
    shared.quitting = true;
    app.quit();
  }, Number(process.env.CDR_RETRATO_ATRASO || 4000));
}

Object.assign(exports, { tirarRetrato });
