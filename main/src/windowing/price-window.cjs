'use strict';
const { BrowserWindow, globalShortcut, screen, ipcMain } = require('electron');
const { modifiersOf, foregroundInfo, foregroundHandle, copyItemForPrice, copyItemAfterRelease, cancelCopyAfterRelease, copyDeadline, COPY_WAIT_MS, restoreForeground, isKeyDown } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { DRAG_MS } = require('../app/constants.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { priceWidth, applyZoom, overlayZoom } = require('./zoom.cjs');
const clipboardWatch = require('../shortcuts/clipboard-watch.cjs');
const clipRestore = require('../shortcuts/clip-restore.cjs');
const overlays = require('./overlays.cjs');
const priceTipWindow = require('./price-tip.cjs');
const { dropFocusable, showOverlay } = require('./overlay-show.cjs');
const { prepareBackdrop, showBackdrop, hideBackdrop, backdropCatchesClicks } = require('./price-backdrop.cjs');

// The window shows once the item is read (offers still loading); if that is slow (first download of the site data) it
// shows anyway after this wait, with its loading message.
const REVEAL_MAX_MS = 300;
// "No item under the mouse": a short notice that leaves by itself and never catches the mouse.
const NOTICE_MS = 2600;
let revealTimer = null;
let noticeTimer = null;
let showToken = 0;
let revealedToken = 0;
let backdropAway = false;

// The window stays until Esc, the close button, the hotkey again or a click outside.
const priceState = { visible: false, notice: false, anchor: { x: 0, y: 0 }, shownAt: 0, height: 400, pending: null, lastKey: 0, prevFg: null, gameHwnd: null, guardUntil: 0, pinned: false, moved: null };
let priceWatch = null;
let pricePoll = null;

const priceKey = () => shared.config?.hotkeys?.priceCheck ?? 'F2';

function createPriceWindow() {
  shared.priceWin = new BrowserWindow(overlays.overlayOptions({ width: priceWidth(), height: priceState.height }));
  shared.priceWin.setAlwaysOnTop(true, 'screen-saver');
  shared.priceWin.on('blur', () => {
    dropFocusable(shared.priceWin);
  });
  shared.priceWin.loadURL(overlays.overlayUrl('price', 'price'));
  // Loaded ahead, so the first check already finds it painted.
  prepareBackdrop();
  shared.priceWin.webContents.on('did-finish-load', () => applyZoom(shared.priceWin));
  shared.priceWin.on('closed', () => (shared.priceWin = null));
  // A crashed page leaves an invisible window that never shows a price: drop it so the next check builds a new one.
  shared.priceWin.webContents.on('render-process-gone', (_e, details) => {
    dlog('preço: janela travou, será recriada', { motivo: String(details?.reason || '') });
    priceState.visible = false;
    clearReveal();
    hideBackdrop();
    stopPriceWatch();
    releaseEscape();
    if (shared.priceWin && !shared.priceWin.isDestroyed()) shared.priceWin.destroy();
  });
}

// Next to the game's side panel, opposite the cursor; the game panel is 986/1600 of the screen height.
function placePriceWindow() {
  if (!shared.priceWin) return;
  const c = priceState.anchor;
  const { bounds } = screen.getDisplayNearestPoint(c);
  const w = priceWidth();
  const h = Math.min(priceState.height, bounds.height - 12);
  if (priceState.notice) {
    const x = Math.min(Math.max(bounds.x + 8, c.x + 18), bounds.x + bounds.width - w - 8);
    const y = Math.min(Math.max(bounds.y + 8, c.y + 18), bounds.y + bounds.height - h - 8);
    return shared.priceWin.setBounds({ x: Math.round(x), y: Math.round(y), width: w, height: h });
  }
  const panel = Math.round(bounds.height * (986 / 1600));
  const x = c.x - bounds.x > bounds.width / 2 ? bounds.x + bounds.width - panel - w : bounds.x + panel;
  const y = bounds.y + 6;
  if (priceState.moved) {
    const m = priceState.moved;
    const d = screen.getDisplayNearestPoint({ x: m.x, y: m.y }).bounds;
    const mh = Math.min(priceState.height, d.height - 12);
    return shared.priceWin.setBounds({ x: Math.round(Math.min(Math.max(d.x, m.x), d.x + d.width - w)), y: Math.round(Math.min(Math.max(d.y, m.y), d.y + d.height - mh)), width: w, height: mh });
  }
  shared.priceWin.setBounds({ x: Math.round(Math.max(bounds.x, x)), y, width: w, height: h });
}

let priceDragTimer = null;

function endPriceDrag() {
  if (!priceDragTimer) return;
  clearInterval(priceDragTimer);
  priceDragTimer = null;
}

let priceBooting = false;
let pendingShow = null;

function showPrice(text) {
  showPayload({ text });
}

// The key arrived but the game copied nothing: a short notice at the mouse, instead of silence.
function showNoItem() {
  if (!foregroundInfo().poeFocused) return;
  showPayload({ text: '', notice: true });
}

function showPayload(payload) {
  if (shared.priceWin && shared.priceWin.__ready) return doShowPrice(payload);
  pendingShow = payload;
  if (priceBooting) return;
  priceBooting = true;
  void (async () => {
    try {
      if (!shared.priceWin) createPriceWindow();
      const ready = await overlays.whenOverlayReady(shared.priceWin, 'app-price-check');
      if (!ready) dlog('preço: janela não ficou pronta a tempo');
      else if (pendingShow) doShowPrice(pendingShow);
    } catch (err) {
      dlog('erro ao abrir a checagem de preço', String(err?.message || err));
    } finally {
      priceBooting = false;
      pendingShow = null;
    }
  })();
}

function doShowPrice({ text, notice = false }) {
  if (!shared.priceWin) return;
  if (!shared.priceTipWin) priceTipWindow.createPriceTipWindow();
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = null;
  // A new check while one is on screen: the old one leaves and the new one comes back complete.
  if (shared.priceWin.isVisible() && !shared.priceWin.isFocused()) {
    priceTipWindow.hidePriceTip();
    hideBackdrop();
    shared.priceWin.hide();
  }
  priceState.anchor = screen.getCursorScreenPoint();
  priceState.shownAt = Date.now();
  priceState.visible = true;
  priceState.notice = notice;
  priceState.guardUntil = Date.now() + 1500;
  priceState.pinned = false;
  priceState.moved = null;
  endPriceDrag();
  startPriceWatch();
  const token = ++showToken;
  // Hidden pages are throttled and skip rendering: off until shown, so the results lay out before the window appears.
  shared.priceWin.webContents.setBackgroundThrottling(false);
  // Tallest the card may be on this screen; past it the listings scroll inside the window.
  const maxHeight = Math.floor((screen.getDisplayNearestPoint(priceState.anchor).bounds.height - 12) / overlayZoom()) - 8;
  overlays.send(shared.priceWin, 'price:show', { text, notice, token, maxHeight });
  clearReveal();
  revealTimer = setTimeout(() => revealPrice(token), REVEAL_MAX_MS);
  if (notice) noticeTimer = setTimeout(() => priceState.notice && hidePrice(), NOTICE_MS);
}

function clearReveal() {
  if (revealTimer) clearTimeout(revealTimer);
  revealTimer = null;
}

// Backdrop first, then the window above it, both at once.
function revealPrice(token) {
  if (token !== showToken || token === revealedToken || !priceState.visible || !shared.priceWin || shared.priceWin.isDestroyed()) return;
  revealedToken = token;
  clearReveal();
  priceState.shownAt = Date.now();
  priceState.guardUntil = Date.now() + 1500;
  placePriceWindow();
  backdropAway = false;
  shared.priceWin.setIgnoreMouseEvents(priceState.notice);
  if (!priceState.notice) {
    if (!priceState.pinned) showBackdrop(priceState.anchor, true);
    holdEscape();
  }
  showOverlay(shared.priceWin);
  shared.priceWin.moveTop();
}

// Esc belongs to the game, so it is taken only while this window is open, and given back when it closes.
let escapeHeld = false;

function holdEscape() {
  if (!priceState.visible || priceState.notice) return;
  try {
    escapeHeld = globalShortcut.register('Escape', hidePrice) || globalShortcut.isRegistered('Escape');
  } catch {
    escapeHeld = false;
  }
}

function releaseEscape() {
  if (!escapeHeld) return;
  escapeHeld = false;
  try {
    globalShortcut.unregister('Escape');
  } catch {
    /* ignore */
  }
}

function hidePrice() {
  endPriceDrag();
  releaseEscape();
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = null;
  if (!shared.priceWin || !priceState.visible) return;
  priceState.visible = false;
  priceState.notice = false;
  clearReveal();
  hideBackdrop();
  // Back to normal once hidden: full speed is only needed while a check lays out before showing.
  shared.priceWin.webContents.setBackgroundThrottling(true);
  stopPriceWatch();
  priceTipWindow.hidePriceTip();
  // Hiding a focused window does not hand focus back to the game, and hotkeys only work with the game in front.
  const hadFocus = shared.priceWin.isFocused();
  const back = priceState.prevFg || priceState.gameHwnd;
  priceState.prevFg = null;
  if (hadFocus && back) restoreForeground(back);
  // Hidden first: made unfocusable while visible, the window would hand the foreground to the taskbar.
  shared.priceWin.hide();
  dropFocusable(shared.priceWin);
}

// One key press = one Ctrl+C in the game = one search on the site.
function startPriceCheck() {
  const now = Date.now();
  // Auto-repeat and a press right after opening are ignored; a new press while waiting copies again and restarts the wait.
  const busy = now - priceState.lastKey < 350 ? 'repetida' : !priceState.pending && priceState.visible && !priceState.notice && now - priceState.shownAt < 900 ? 'recém-aberta' : '';
  if (busy) {
    dlog('preço: tecla ignorada', { motivo: busy });
    return;
  }
  // A tecla é dele: a pausa que o regex pôs na área de transferência (2 s) não pode engolir esta cópia.
  shared.suppressClipUntil = 0;
  dlog('preço: tecla', { deNovo: !!priceState.pending });
  priceState.lastKey = now;
  const fg = foregroundInfo();
  const ours = !!shared.priceWin && !shared.priceWin.isDestroyed() && shared.priceWin.isFocused();
  if (!fg.poeFocused && !ours) {
    dlog('preço: atalho ignorado (jogo sem foco)', { cls: fg.className || '' });
    return;
  }
  // From our own window the key only closes it: the copy keys would go to us, not the game.
  if (priceState.visible && !priceState.notice) {
    hidePrice();
    return;
  }
  if (!fg.poeFocused) return;
  shared.lastPriceAt = now;
  // If something steals the game's focus right after the window opens, focus goes back.
  priceState.gameHwnd = foregroundHandle();
  const accel = priceKey();
  priceState.pending = { since: now, until: now + COPY_WAIT_MS };
  clipRestore.beforeCopy();
  clipboardWatch.armCopyWait();
  // With Shift in the hotkey the game only copies once the chord is let go.
  if (modifiersOf(accel).includes('shift')) {
    priceState.copyId = copyItemAfterRelease(
      accel,
      () => {
        if (priceState.pending) priceState.pending = { ...priceState.pending, until: Date.now() + COPY_WAIT_MS };
      },
      () => foregroundInfo().poeFocused,
    );
  } else {
    priceState.copyId = -1;
    copyItemForPrice(accel, false, (r) => dlog('preço: cópia pedida', { segurando: r.held, apertouCtrl: r.pressedCtrl }));
  }
  if (pricePoll) clearInterval(pricePoll);
  pricePoll = setInterval(() => {
    // Keys still held: the game may only copy when they are let go, so the wait goes on.
    if (priceState.pending) priceState.pending = { ...priceState.pending, until: copyDeadline(priceState.pending, accel) };
    if (!priceState.pending || Date.now() > priceState.pending.until) {
      const gaveUp = !!priceState.pending;
      if (gaveUp) dlog('preço: o jogo não copiou o item a tempo');
      cancelCopyAfterRelease(priceState.copyId ?? -1);
      clearInterval(pricePoll);
      pricePoll = null;
      priceState.pending = null;
      clipboardWatch.copyWaitEnded();
      if (gaveUp) showNoItem();
      return;
    }
    void clipboardWatch.clipboardTick();
  }, 40);
}

function startPriceWatch() {
  if (priceWatch) return;
  priceWatch = setInterval(priceTick, 60);
}

function stopPriceWatch() {
  if (priceWatch) clearInterval(priceWatch);
  priceWatch = null;
}

let mouseWasDown = false;

function priceTick() {
  if (!priceState.visible || !shared.priceWin || shared.priceWin.isDestroyed()) return stopPriceWatch();
  if (priceState.notice) return;
  const p = screen.getCursorScreenPoint();
  const b = shared.priceWin.getBounds();
  const inside = p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
  const age = Date.now() - priceState.shownAt;
  // Safety net: the price window must never take the game's focus.
  if (Date.now() < priceState.guardUntil && priceState.gameHwnd && !shared.priceWin.isFocused() && !foregroundInfo().poeFocused) restoreForeground(priceState.gameHwnd);
  const click = isKeyDown(0x01);
  // Pinned: only the close button, Esc or unpinning close it.
  if (priceState.pinned) {
    mouseWasDown = click;
    return;
  }
  // Another program in front: the dim, and its click catching, step aside until the game is back.
  const away = !shared.priceWin.isFocused() && !foregroundInfo().poeFocused;
  if (away !== backdropAway && shared.priceWin.isVisible()) {
    backdropAway = away;
    if (away) hideBackdrop();
    else {
      showBackdrop(priceState.anchor, true);
      shared.priceWin.moveTop();
    }
  }
  // A click on the backdrop closes even while a number field has the keyboard (the backdrop never takes focus).
  if (click && !mouseWasDown && !inside && age > 500 && (!shared.priceWin.isFocused() || backdropCatchesClicks())) {
    mouseWasDown = true;
    return hidePrice();
  }
  mouseWasDown = click;
}

function registerPriceIpc() {
  ipcMain.on('price:size', (_e, height) => {
    priceState.height = Math.max(48, Math.min(2400, Math.round((Number(height) || 400) * overlayZoom())));
    if (priceState.visible) placePriceWindow();
  });
  ipcMain.on('price:close', () => hidePrice());
  ipcMain.on('price:drag-start', () => {
    if (!shared.priceWin || shared.priceWin.isDestroyed() || !priceState.visible) return;
    endPriceDrag();
    priceTipWindow.hidePriceTip();
    const cur = screen.getCursorScreenPoint();
    const b0 = shared.priceWin.getBounds();
    const off = { x: cur.x - b0.x, y: cur.y - b0.y };
    let last = null;
    const t0 = Date.now();
    priceDragTimer = setInterval(() => {
      if (!shared.priceWin || shared.priceWin.isDestroyed() || !priceState.visible) return endPriceDrag();
      if (Date.now() - t0 > 250 && !isKeyDown(0x01)) return endPriceDrag();
      const p = screen.getCursorScreenPoint();
      const x = p.x - off.x;
      const y = p.y - off.y;
      if (last && x === last.x && y === last.y) return;
      last = { x, y };
      if (!priceState.moved && Math.hypot(p.x - cur.x, p.y - cur.y) < 4) return;
      priceState.moved = { x, y };
      const w = shared.priceWin.getBounds();
      shared.priceWin.setBounds({ x: Math.round(x), y: Math.round(y), width: w.width, height: w.height });
    }, DRAG_MS);
  });
  ipcMain.on('price:drag-end', () => endPriceDrag());
  ipcMain.on('price:pin', (_e, on) => {
    priceState.pinned = !!on;
    // Pinned stays on screen while the player keeps playing: no backdrop in the way, and Esc goes back to the game.
    if (priceState.pinned) {
      hideBackdrop();
      releaseEscape();
    } else if (priceState.visible && shared.priceWin?.isVisible()) {
      showBackdrop(priceState.anchor, true);
      holdEscape();
      shared.priceWin.moveTop();
      if (shared.priceTipWin?.isVisible()) shared.priceTipWin.moveTop();
    }
  });
  ipcMain.on('price:ready', (_e, token) => revealPrice(Number(token)));
  ipcMain.on('price:focus', () => {
    // Only when the player clicks a number field: the window becomes focusable to receive the keyboard.
    if (!shared.priceWin || shared.priceWin.isDestroyed() || !priceState.visible) return;
    if (!shared.priceWin.isFocused()) priceState.prevFg = foregroundHandle();
    shared.priceWin.setFocusable(true);
    shared.priceWin.focus();
  });
  ipcMain.on('price:blur', () => {
    if (!shared.priceWin || shared.priceWin.isDestroyed()) return;
    const had = shared.priceWin.isFocused();
    const back = priceState.prevFg || (had ? priceState.gameHwnd : null);
    priceState.prevFg = null;
    // Otherwise hotkeys only return after a click on the game; blur() would hand focus to whatever window is next.
    const ok = !!back && restoreForeground(back);
    if (had && !ok) shared.priceWin.blur();
    dropFocusable(shared.priceWin);
    priceState.guardUntil = Date.now() + 1500;
  });
}

function isPriceVisible() {
  return priceState.visible;
}

function hasPendingPrice() {
  return !!priceState.pending;
}

function priceRequestAge() {
  return priceState.pending && Date.now() < priceState.pending.until ? Date.now() - priceState.pending.since : -1;
}

function takePendingPrice() {
  const pend = priceState.pending;
  priceState.pending = null;
  return pend;
}

Object.assign(exports, { createPriceWindow, isPriceVisible, hasPendingPrice, priceRequestAge, takePendingPrice, hidePrice, holdEscape, showPrice, showNoItem, startPriceCheck, registerPriceIpc });
