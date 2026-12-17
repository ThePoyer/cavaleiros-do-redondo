// O fade do quadro do monitor: a janela de verdade (monitor-window.cjs) com Electron, cursor e relógio de mentira.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';

const require = createRequire(import.meta.url);
const m = { t: 1_000_000, cursor: { x: 2000, y: 1000 }, jogo: true, enviados: [], timers: new Set() };

Date.now = () => m.t;
globalThis.setInterval = (fn, ms) => {
  const t = { fn, ms, proximo: m.t + ms };
  m.timers.add(t);
  return t;
};
globalThis.clearInterval = (t) => m.timers.delete(t);
function passar(ms) {
  for (const fim = m.t + ms; m.t < fim; ) {
    m.t += 10;
    for (const t of [...m.timers]) if (m.timers.has(t) && m.t >= t.proximo) (t.proximo += t.ms), t.fn();
  }
}

class Janela {
  constructor() {
    this.b = { x: 0, y: 0, width: 240, height: 80 };
    this.ouvintes = {};
    this.webContents = { on: () => {}, setZoomFactor: () => {}, isLoading: () => false, executeJavaScript: async () => true, send: (canal, v) => m.enviados.push([canal, v]) };
  }
  on(ev, fn) { this.ouvintes[ev] = fn; }
  isDestroyed() { return false; }
  isFocused() { return false; }
  getBounds() { return this.b; }
  setBounds(b) { this.b = b; }
  setAlwaysOnTop() {}
  setIgnoreMouseEvents() {}
  loadURL() {}
  showInactive() {}
  moveTop() {}
  hide() {}
}
const tela = { bounds: { x: 0, y: 0, width: 2560, height: 1080 }, workArea: { x: 0, y: 0, width: 2560, height: 1080 } };
const electron = {
  BrowserWindow: Janela,
  ipcMain: { on: () => {}, handle: () => {} },
  screen: { getCursorScreenPoint: () => m.cursor, getPrimaryDisplay: () => tela, getDisplayNearestPoint: () => tela, getDisplayMatching: () => tela },
  app: { getPath: () => '.', getAppPath: () => '.', isPackaged: false, getVersion: () => '0' },
  protocol: {}, net: {},
};
const falso = (rel, exports) => {
  const p = require.resolve(rel);
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
falso('../main/src/app/win32.cjs', { foregroundInfo: () => ({ poeFocused: m.jogo }), isKeyDown: () => false });
falso('../main/src/app/debug-log.cjs', { dlog: () => {} });
falso('../main/src/windowing/game-place.cjs', { gameBounds: () => tela.bounds });
const carregar = Module._load;
Module._load = (nome, ...resto) => (nome === 'electron' ? electron : carregar(nome, ...resto));
const monitor = require('../main/src/windowing/monitor-window.cjs');
const { MARGEM, VOLTA_MS } = require('../main/src/windowing/mouse-perto.cjs');
const shared = require('../main/src/app/shared.cjs');

const perto = () => m.enviados.filter(([c]) => c === 'monitor:perto').map(([, v]) => v);
const longe = { x: 2000, y: 1000 };
async function abrir() {
  m.cursor = longe;
  monitor.atualizar({ estado: 'procurando', buscas: [], achados: [] });
  monitor.seguirJogo(true);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  m.enviados.length = 0;
}
const fechar = () => monitor.seguirJogo(false);

let feitos = 0;
async function teste(nome, fn) {
  await abrir();
  await fn(shared.monitorWin.getBounds());
  fechar();
  feitos++;
  console.log('ok -', nome);
}

await teste('mouse longe: nada é avisado', () => {
  passar(1000);
  assert.deepEqual(perto(), []);
});

await teste('mouse em cima: avisa uma vez só', (b) => {
  m.cursor = { x: b.x + 20, y: b.y + 20 };
  passar(1000);
  assert.deepEqual(perto(), [true]);
});

await teste('mouse ao lado, dentro da margem: avisa; logo depois da margem: não', (b) => {
  m.cursor = { x: b.x + b.width + MARGEM + 5, y: b.y + 20 };
  passar(500);
  assert.deepEqual(perto(), []);
  m.cursor = { x: b.x + b.width + MARGEM - 5, y: b.y + 20 };
  passar(100);
  assert.deepEqual(perto(), [true]);
});

await teste('saiu e voltou rápido: não pisca; saiu de vez: volta inteiro', (b) => {
  const emCima = { x: b.x + 20, y: b.y + 20 };
  m.cursor = emCima;
  passar(100);
  m.cursor = longe;
  passar(VOLTA_MS - 150);
  m.cursor = emCima;
  passar(200);
  assert.deepEqual(perto(), [true]);
  m.cursor = longe;
  passar(VOLTA_MS + 150);
  assert.deepEqual(perto(), [true, false]);
});

await teste('jogo saiu da frente: para de olhar o mouse e volta inteiro', (b) => {
  m.cursor = { x: b.x + 20, y: b.y + 20 };
  passar(100);
  fechar();
  assert.deepEqual(perto(), [true, false]);
  assert.equal(m.timers.size, 0);
  passar(500);
  assert.deepEqual(perto(), [true, false]);
});

console.log(`\n${feitos} testes ok`);
