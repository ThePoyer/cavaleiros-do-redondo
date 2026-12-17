'use strict';
const { screen } = require('electron');
const shared = require('../app/shared.cjs');

// Overlays are drawn in real pixels of a 1080p screen and scale with the screen height.
const PRICE_WIDTH = 408;
const PRICE_TIP_WIDTH = 340;
const REGEX_WIDTH = 304;
const SCALE_MIN = 0.7;
const SCALE_MAX = 1.6;

function userScale() {
  const v = Number(shared.config?.overlay?.scale);
  return Number.isFinite(v) && v > 0 ? Math.max(SCALE_MIN, Math.min(SCALE_MAX, v)) : 1;
}

function overlayZoom() {
  const { bounds } = screen.getPrimaryDisplay();
  return Math.max(0.5, Math.min(3, (bounds.height / 1080) * userScale()));
}

const scaled = (px) => Math.round(px * overlayZoom());
const priceWidth = () => scaled(PRICE_WIDTH);
const priceTipWidth = () => scaled(PRICE_TIP_WIDTH);
const regexWidth = () => scaled(REGEX_WIDTH);

function appZoom() {
  return Math.max(0.8, Math.min(1.6, Number(shared.config?.ui?.appScale) || 1));
}

function applyZoom(win) {
  if (win && !win.isDestroyed()) win.webContents.setZoomFactor(win === shared.mainWin ? appZoom() : overlayZoom());
}

Object.assign(exports, { appZoom, applyZoom, overlayZoom, priceWidth, priceTipWidth, regexWidth });
