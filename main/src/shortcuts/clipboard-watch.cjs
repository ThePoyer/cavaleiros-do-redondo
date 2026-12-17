'use strict';
// The clipboard is read only while a price check waits for the copy it asked for (GGG rule: one read per key press).
const { clipboard } = require('electron');
const { clipboardSequence, foregroundInfo, COPY_WAIT_MS } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { looksLikeItem } = require('../app/item-text.cjs');
const overlays = require('../windowing/overlays.cjs');
const priceWindow = require('../windowing/price-window.cjs');
const clipRestore = require('./clip-restore.cjs');

let lastClip = '';
let lastSeq = null;

// Only switches to Portuguese, and only if the player never picked the game language by hand.
function detectGameLanguage(text) {
  if (!/^Classe do Item: /m.test(text)) return;
  const ui = shared.config?.ui || {};
  if (ui.gameNamesManual || ui.gameNames === 'pt') return;
  shared.config.ui = { ...ui, gameNames: 'pt' };
  shared.configStore.write(shared.config);
  overlays.broadcastConfig();
  dlog('idioma do jogo detectado', { gameNames: 'pt' });
}

// Past the normal wait (hotkey still held) the copy only counts with the game in front.
function copyRequested() {
  const age = priceWindow.priceRequestAge();
  return age >= 0 && (age <= COPY_WAIT_MS || foregroundInfo().poeFocused);
}

// Right before the copy is asked for: whatever is there already is not the new copy.
function armCopyWait() {
  lastSeq = clipboardSequence();
  lastClip = '';
}

let busy = false;

async function clipboardTick() {
  if (busy) return;
  busy = true;
  try {
    await readCopy();
  } catch (err) {
    dlog('erro ao ler a cópia', String(err && err.stack ? err.stack : err));
  } finally {
    busy = false;
  }
}

async function readCopy() {
  if (Date.now() < shared.suppressClipUntil || (!copyRequested() && !clipRestore.lateCopyExpected())) return;
  const seq = clipboardSequence();
  if (seq !== null && seq === lastSeq) return;
  const raw = await clipboard.readText();
  const text = typeof raw === 'string' ? raw : '';
  if (seq === null && text === lastClip) return;
  lastSeq = seq;
  lastClip = text;
  if (!looksLikeItem(text)) {
    // No item copied: the pending check must not pick up some later copy. Only the fact is logged, never the text.
    if (priceWindow.takePendingPrice()) {
      dlog('cópia sem item (cursor fora do item?)');
      noteOwnWrite(clipRestore.afterNoItem());
      priceWindow.showNoItem();
    }
    return;
  }
  if (!priceWindow.hasPendingPrice() && noteOwnWrite(clipRestore.takeLateCopy(text))) return;
  const fg = foregroundInfo();
  shared.lastFg = fg;
  dlog('item copiado', { poeFocused: fg.poeFocused, firstLine: text.split(/\r?\n/)[0] });
  if (fg.poeFocused) detectGameLanguage(text);
  const pend = priceWindow.takePendingPrice();
  if (!pend || Date.now() >= pend.until) return;
  priceWindow.showPrice(text);
  noteOwnWrite(clipRestore.afterItem(seq, text));
}

// What we wrote back is never read again as a new copy.
function noteOwnWrite(written) {
  if (!written) return false;
  lastSeq = written.seq;
  lastClip = written.text;
  return true;
}

// Called when a price wait gives up.
function copyWaitEnded() {
  if (!priceWindow.hasPendingPrice()) noteOwnWrite(clipRestore.afterNoItem());
}

Object.assign(exports, { armCopyWait, clipboardTick, copyWaitEnded });
