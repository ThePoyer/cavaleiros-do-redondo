'use strict';
// O quadro do monitor sobre o jogo, do lado esquerdo. Quatro regras de convivência:
//  - nunca pega o foco nem manda tecla;
//  - parado (só procurando), o mouse passa por ele: não rouba clique do baú, que abre embaixo;
//  - procurando, some quase todo quando o mouse chega perto, para ele ver o que está embaixo (a página decide; achado não some);
//  - só aparece com o jogo na frente. Fora dele, o achado vira aviso do Windows.
const { BrowserWindow, ipcMain, screen } = require('electron');
const { foregroundInfo } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { applyZoom, overlayZoom } = require('./zoom.cjs');
const { gameBounds } = require('./game-place.cjs');
const overlays = require('./overlays.cjs');
const overlayDrag = require('./overlay-drag.cjs');
const { vigiarMouse } = require('./mouse-perto.cjs');

const KIND = 'monitor';
// Encostado na esquerda, abaixo dos buffs e acima dos globos.
const LUGAR_X = 10;
const LUGAR_FY = 0.2;
const estado = { visivel: false, abrindo: null, largura: 220, altura: 56, mouse: false, movendo: false, temConteudo: false, resumo: null };

function criar() {
  shared.monitorWin = new BrowserWindow(
    overlays.overlayOptions({
      width: 240,
      height: 80,
      // O som do achado toca antes de qualquer clique nesta janela; e a página segue viva com o jogo na frente.
      webPreferences: { autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
    }),
  );
  const win = shared.monitorWin;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.loadURL(overlays.overlayUrl('monitor-quadro', 'monitor'));
  win.webContents.on('did-finish-load', () => {
    applyZoom(win);
    if (estado.resumo) overlays.send(win, 'monitor:resumo', estado.resumo);
  });
  win.webContents.on('render-process-gone', () => {
    dlog('monitor: quadro travou, será recriado');
    if (!win.isDestroyed()) win.destroy();
  });
  win.on('closed', () => {
    shared.monitorWin = null;
    estado.visivel = false;
    arrasto.cancel();
    mousePerto.parar();
  });
}

const arrasto = overlayDrag.createWindowDrag({ getWin: () => shared.monitorWin, onMoved: (b) => overlayDrag.savePos(KIND, b) });
const mousePerto = vigiarMouse({ getWin: () => shared.monitorWin, escala: overlayZoom, aoMudar: (sim) => overlays.send(shared.monitorWin, 'monitor:perto', sim) });

async function garantir() {
  if (shared.monitorWin && shared.monitorWin.__ready) return true;
  if (!estado.abrindo) {
    estado.abrindo = (async () => {
      if (!shared.monitorWin) criar();
      return overlays.whenOverlayReady(shared.monitorWin, 'app-monitor-quadro');
    })().finally(() => (estado.abrindo = null));
  }
  return estado.abrindo;
}

function tamanho() {
  const z = overlayZoom();
  return { width: Math.ceil(estado.largura * z), height: Math.ceil(estado.altura * z) };
}

function lugar() {
  if (!shared.monitorWin || shared.monitorWin.isDestroyed() || arrasto.isDragging()) return;
  const t = tamanho();
  const salvo = overlayDrag.savedPos(KIND);
  if (salvo) return shared.monitorWin.setBounds(overlayDrag.clampToScreen(salvo.x, salvo.y, t.width, t.height));
  const jogo = gameBounds() || screen.getPrimaryDisplay().bounds;
  shared.monitorWin.setBounds(overlayDrag.clampToScreen(jogo.x + Math.round(LUGAR_X * overlayZoom()), jogo.y + Math.round(jogo.height * LUGAR_FY), t.width, t.height));
}

const quer = () => estado.temConteudo && shared.config?.monitor?.quadro !== false;

function jogoNaFrente() {
  const preco = shared.priceWin && !shared.priceWin.isDestroyed() && shared.priceWin.isFocused();
  return !!preco || !!foregroundInfo().poeFocused;
}

async function mostrar() {
  if (!quer() || !(await garantir())) return;
  if (!shared.monitorWin || shared.monitorWin.isDestroyed()) return;
  // Enquanto a janela nascia, o jogo pode ter saído da frente.
  if (!estado.movendo && !jogoNaFrente()) return;
  if (estado.visivel) return;
  lugar();
  // Antes de mostrar: se o mouse já está ali, o quadro nasce apagado.
  mousePerto.comecar();
  shared.monitorWin.showInactive();
  shared.monitorWin.moveTop();
  estado.visivel = true;
}

function esconder() {
  if (!estado.visivel) return;
  estado.visivel = false;
  arrasto.cancel();
  mousePerto.parar();
  if (shared.monitorWin && !shared.monitorWin.isDestroyed()) shared.monitorWin.hide();
}

// Chamado a cada olhada na janela da frente (1 s) e a cada troca de janela.
function seguirJogo(naFrente) {
  if (estado.movendo) return;
  if (naFrente && quer()) void mostrar().catch((err) => dlog('monitor: quadro não abriu', { msg: err.message }));
  else esconder();
}

/** Estado novo do motor: atualiza o que está na tela e decide se ela deve existir. */
function atualizar(resumo) {
  estado.resumo = resumo;
  estado.temConteudo = resumo.estado !== 'vazio' && resumo.estado !== 'pausado';
  overlays.send(shared.monitorWin, 'monitor:resumo', resumo);
  if (!quer() && !estado.movendo) esconder();
}

/** Achado: cartão e som. A página toca o som mesmo escondida (ele pode estar no navegador). */
async function avisar(achado, som) {
  if (!(await garantir())) return dlog('monitor: aviso sem quadro');
  overlays.send(shared.monitorWin, 'monitor:achado', { ...achado, som });
  if (jogoNaFrente()) await mostrar();
}

// "Mudar de lugar": o quadro aparece mesmo sem o jogo e aceita o mouse, até ele terminar.
async function mover(sim) {
  estado.movendo = !!sim;
  if (sim) {
    estado.temConteudo = true;
    await mostrar();
  } else {
    if (estado.resumo) atualizar(estado.resumo);
    seguirJogo(jogoNaFrente());
  }
  overlays.send(shared.monitorWin, 'monitor:movendo', estado.movendo);
  aplicarMouse();
  return estado.movendo;
}

function aplicarMouse() {
  if (!shared.monitorWin || shared.monitorWin.isDestroyed()) return;
  shared.monitorWin.setIgnoreMouseEvents(!(estado.mouse || estado.movendo));
}

function destroyMonitorWindow() {
  if (shared.monitorWin && !shared.monitorWin.isDestroyed()) shared.monitorWin.destroy();
}

function resizeMonitorWindow() {
  if (!shared.monitorWin || shared.monitorWin.isDestroyed()) return;
  applyZoom(shared.monitorWin);
  lugar();
}

function registerMonitorWindowIpc() {
  ipcMain.on('monitor:tamanho', (_e, largura, altura) => {
    estado.largura = Math.max(40, Math.min(520, Number(largura) || estado.largura));
    estado.altura = Math.max(32, Math.min(900, Number(altura) || estado.altura));
    lugar();
  });
  // A página diz quando há algo clicável (cartão de achado ou selo de achados não vistos).
  ipcMain.on('monitor:mouse', (_e, sim) => {
    estado.mouse = sim === true;
    aplicarMouse();
  });
  ipcMain.on('monitor:arrastar', (_e, sim) => {
    if (!estado.movendo) return;
    if (sim) arrasto.start();
    else arrasto.end();
  });
  ipcMain.handle('monitor:mover', (_e, sim) => mover(sim === true));
  ipcMain.handle('monitor:lugar-padrao', () => {
    overlayDrag.resetPos(KIND);
    lugar();
    return true;
  });
}

Object.assign(exports, { atualizar, avisar, seguirJogo, destroyMonitorWindow, resizeMonitorWindow, registerMonitorWindowIpc, jogoNaFrente });
