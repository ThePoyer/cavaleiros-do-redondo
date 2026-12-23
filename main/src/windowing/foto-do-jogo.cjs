'use strict';
// O único lugar que lê a tela: uma foto por tecla apertada (templo e preço na tela). Ela fica só na memória: não é salva nem enviada.
const { desktopCapturer, screen } = require('electron');
const { gameBounds } = require('./game-place.cjs');
const overlays = require('./overlays.cjs');

/** O retrato da tela do jogo, recortado na janela dele. Os nossos quadros saem da foto por um instante. */
async function fotoDoJogo() {
  const jogo = gameBounds();
  if (!jogo) return null;
  const tela = screen.getDisplayMatching(jogo);
  const f = tela.scaleFactor;
  const nossas = overlays.overlayWindows();
  for (const w of nossas) w.setContentProtection(true);
  try {
    const fontes = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(tela.bounds.width * f), height: Math.round(tela.bounds.height * f) } });
    const fonte = fontes.find((s) => s.display_id === String(tela.id)) ?? (fontes.length === 1 ? fontes[0] : null);
    if (!fonte || fonte.thumbnail.isEmpty()) return null;
    const rect = { x: Math.round((jogo.x - tela.bounds.x) * f), y: Math.round((jogo.y - tela.bounds.y) * f), width: Math.round(jogo.width * f), height: Math.round(jogo.height * f) };
    const img = fonte.thumbnail.crop(rect);
    const { width, height } = img.getSize();
    const data = img.toBitmap();
    // Tela cheia exclusiva sai toda preta: é falta de foto, não falta de templo.
    let claro = 0;
    for (let i = 0; i < data.length; i += 4 * 997) claro = Math.max(claro, data[i], data[i + 1], data[i + 2]);
    return claro > 12 ? { width, height, data, bgra: true } : null;
  } finally {
    for (const w of nossas) if (!w.isDestroyed()) w.setContentProtection(false);
  }
}

module.exports = { fotoDoJogo };
