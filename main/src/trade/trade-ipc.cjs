'use strict';
const { ipcMain } = require('electron');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const checkWindow = require('./trade-check-window.cjs');

// Opens the site so the player passes its check by hand; nothing is typed or clicked for them.
async function openCheck() {
  const passed = await checkWindow.openCheck();
  if (passed) shared.trade.forgetFailures();
  return passed;
}

function registerTradeIpc({ onCheckPassed = () => {} } = {}) {
  const priceCall = (fn) => async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      dlog('preço: erro', { msg: err.message, status: err.status, network: err.network, detail: err.detail });
      return { ok: false, error: String(err.message || err), retry: err.retry || 0, status: err.status || 0, ...(typeof err.code === 'string' ? { code: err.code } : {}) };
    }
  };
  ipcMain.on('price:open-check', () => {
    void openCheck()
      .then((passed) => passed && onCheckPassed())
      .catch((err) => dlog('trade: verificação não abriu', { msg: err.message }));
  });
  ipcMain.on('price:log-unmatched', (_e, list) => {
    if (!Array.isArray(list) || !list.length) return;
    const mods = list.slice(0, 60).map((m) => `${String(m?.id ?? '').slice(0, 24)}: ${String(m?.text ?? '').slice(0, 120)}`);
    dlog('trade: linhas sem id no site', { total: list.length, mods });
  });
  ipcMain.handle('price:leagues', priceCall((force) => shared.trade.leagues(force === true)));
  ipcMain.handle('price:data', priceCall(() => shared.trade.data()));
  ipcMain.handle('price:stats-pt', priceCall(() => shared.trade.statsPt()));
  ipcMain.handle('price:search', priceCall((league, query) => shared.trade.search(String(league), query)));
  ipcMain.handle('price:fetch', priceCall((ids, queryId) => shared.trade.fetchListings(ids, String(queryId))));
  ipcMain.handle('price:exchange', priceCall((league, query) => shared.trade.exchange(String(league), query)));
  ipcMain.handle('price:ninja', priceCall((league, type, force) => shared.trade.ninja(String(league), String(type), force === true)));
}

Object.assign(exports, { registerTradeIpc });
