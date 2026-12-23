'use strict';
const { app, dialog } = require('electron');
const path = require('node:path');
const { dlog } = require('../app/debug-log.cjs');

let isReady = false;
const waiting = [];
/** One warning per file and kind every 10 minutes: a full disk would otherwise warn every 5 s. */
const lastShown = new Map();

function message(p) {
  const name = path.basename(p.file);
  if (p.kind === 'corrupt') {
    return p.restored
      ? `The file ${name} was damaged. The app went back to the last good copy; the damaged file was kept in the same folder.`
      : `The file ${name} was damaged and there was no copy to recover. The app started with the defaults; the damaged file was kept in the same folder.`;
  }
  return `Could not save ${name} (disk full, file locked or no permission). What you changed may be lost when the app closes.`;
}

function show(p) {
  const key = p.kind + '|' + p.file;
  if (Date.now() - (lastShown.get(key) || 0) < 10 * 60_000) return;
  lastShown.set(key, Date.now());
  void dialog.showMessageBox({ type: 'warning', title: app.getName(), message: message(p), buttons: ['OK'] }).catch(() => undefined);
}

function report(p) {
  dlog('arquivo de dados', p);
  if (isReady) show(p);
  else waiting.push(p);
}

function ready() {
  isReady = true;
  for (const p of waiting.splice(0)) show(p);
}

Object.assign(exports, { report, ready });
