'use strict';
// Tecla do templo: UMA leitura da tela por tecla apertada (regra da GGG para overlay), com o jogo na frente. O retrato fica só
// na memória: não é salvo nem enviado. As duas janelas (o quadro ao lado e os números em cima das casas) não pegam foco nem mouse:
// o clique continua sendo do jogo.
const { BrowserWindow, desktopCapturer, ipcMain, screen } = require('electron');
const { foregroundInfo, isKeyDown } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { applyZoom, overlayZoom } = require('../windowing/zoom.cjs');
const { gameBounds } = require('../windowing/game-place.cjs');
const overlays = require('../windowing/overlays.cjs');
const { lerTemplo, casaSob, ALTURA } = require('./leitor.cjs');
const { decidir } = require('./decisor.cjs');

const VK_ESCAPE = 0x1b;
const LARGURA = 340;
/** O que a janela dos números cobre, na tela de 1079 px: só a grade, a partir do meio da tela. A página usa as mesmas medidas. */
const AREA = { y: 122, meiaGrade: 468, altura: 796 };
const estado = { visivel: false, lendo: false, altura: 300, vigia: null };

function criarCasas() {
  shared.temploCasasWin = new BrowserWindow(overlays.overlayOptions({ width: AREA.meiaGrade * 2, height: AREA.altura }));
  const win = shared.temploCasasWin;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.loadURL(overlays.overlayUrl('templo-casas', 'templo-casas'));
  win.on('closed', () => {
    shared.temploCasasWin = null;
    fechar();
  });
}

function criar() {
  shared.temploWin = new BrowserWindow(overlays.overlayOptions({ width: LARGURA, height: estado.altura }));
  const win = shared.temploWin;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.loadURL(overlays.overlayUrl('templo-quadro', 'templo'));
  win.webContents.on('did-finish-load', () => applyZoom(win));
  win.on('closed', () => {
    shared.temploWin = null;
    fechar();
  });
}

/** No vão entre a ponta direita da grade (467 px do meio) e o Temple Mods, cujas linhas começam a 829 px do meio. */
function lugar() {
  const win = shared.temploWin;
  if (!win || win.isDestroyed()) return;
  const jogo = gameBounds() || screen.getPrimaryDisplay().bounds;
  const z = overlayZoom();
  const k = jogo.height / 1079;
  const w = Math.ceil(LARGURA * z);
  const h = Math.min(Math.ceil(estado.altura * z), jogo.height - 20);
  const x = Math.min(jogo.x + jogo.width / 2 + 478 * k, jogo.x + jogo.width - 230 * k - w);
  win.setBounds({ x: Math.round(Math.max(jogo.x, x)), y: Math.round(jogo.y + 70 * k), width: w, height: h });
}

/** Os números ficam em cima das casas de verdade: a mesma conta que o leitor usa para achá-las. */
function lugarDasCasas() {
  const jogo = gameBounds() || screen.getPrimaryDisplay().bounds;
  const k = jogo.height / 1079;
  shared.temploCasasWin.setBounds({
    x: Math.round(jogo.x + jogo.width / 2 - AREA.meiaGrade * k),
    y: Math.round(jogo.y + AREA.y * k),
    width: Math.round(AREA.meiaGrade * 2 * k),
    height: Math.round(AREA.altura * k),
  });
}

/** Há número para pôr no tabuleiro: carta ou sala de medalhão, ou medalhão para usar agora numa sala. */
const temPasso = (guia) => !!guia && (guia.jogadas.length > 0 || !!guia.usos?.some((u) => u.agora && u.c !== undefined));

/**
 * A grade que o leitor viu, para conferir depois sem guardar a imagem: uma fileira por vez, do alto (linha 0, lado da Atziri) até a entrada.
 * "." vazia, "P" + portas, "?" dúvida, sala pelo começo do nome e o tier acima de I, "+" casa verde. Nasceu do Path fantasma de 18/12, 01h08,
 * que só o minimapa do quadro mostrava.
 */
function grade(casas) {
  const curta = (x) =>
    (x.tipo === 'vazia' ? '.' : x.tipo === 'path' ? 'P' + x.portas.join('') : (x.tipo === 'duvida' ? '?' : '') + (x.sala ?? x.portas.join('')).slice(0, 5) + (x.tier > 1 ? x.tier : '')) +
    (x.verde ? '+' : '');
  return Array.from({ length: 9 }, (_, l) => casas.filter((x) => x.l === l).sort((a, b) => a.c - b.c).map(curta).join(',')).join(' / ');
}

/** A casa do templo sob o mouse, ou null. Mouse em cima do tabuleiro abre a dica do jogo (ou a sombra da carta) por cima das casas. */
function mouseNaGrade() {
  const jogo = gameBounds();
  if (!jogo?.height) return null;
  const p = screen.getCursorScreenPoint();
  const k = ALTURA / jogo.height;
  return casaSob((p.x - jogo.x) * k, (p.y - jogo.y) * k, jogo.width * k);
}

/** O retrato da tela do jogo, recortado na janela dele. Os nossos quadros saem da foto por um instante. */
async function retrato() {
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

async function garantir() {
  if (!shared.temploWin) criar();
  if (!shared.temploCasasWin) criarCasas();
  const prontas = await Promise.all([overlays.whenOverlayReady(shared.temploWin, 'app-templo-quadro'), overlays.whenOverlayReady(shared.temploCasasWin, 'app-templo-casas')]);
  return prontas[0];
}

function mostrar(leitura) {
  if (!shared.temploWin || shared.temploWin.isDestroyed()) return;
  const casas = shared.temploCasasWin;
  if (temPasso(leitura.guia) && casas && !casas.isDestroyed()) {
    overlays.send(casas, 'templo:leitura', leitura);
    lugarDasCasas();
    casas.showInactive();
    casas.moveTop();
  }
  overlays.send(shared.temploWin, 'templo:leitura', leitura);
  lugar();
  shared.temploWin.showInactive();
  shared.temploWin.moveTop();
  estado.visivel = true;
  clearInterval(estado.vigia);
  const abriu = Date.now();
  // Esc fecha o templo no jogo, e o quadro vai junto. Só olha a tecla: ela continua chegando ao jogo.
  estado.vigia = setInterval(() => {
    if (isKeyDown(VK_ESCAPE) || (!leitura.aberto && Date.now() - abriu > 4000)) fechar();
  }, 60);
}

function fechar() {
  clearInterval(estado.vigia);
  estado.vigia = null;
  if (!estado.visivel) return;
  estado.visivel = false;
  for (const w of [shared.temploWin, shared.temploCasasWin]) if (w && !w.isDestroyed()) w.hide();
}

/**
 * A tecla: lê e mostra. Apertada de novo, lê outra vez: cada carta colocada muda o lugar das outras na tela, e o guia velho fica
 * errado. Esc fecha; e se o templo já não está na tela, a tecla só esconde.
 */
async function tecla() {
  if (estado.lendo || !foregroundInfo().poeFocused) return;
  estado.lendo = true;
  try {
    const relendo = estado.visivel;
    if (relendo) {
      // Os nossos números saem da tela antes da foto, para não virarem parte dela.
      fechar();
      await new Promise((r) => setTimeout(r, 120));
    }
    // Sem foto: com o mouse no tabuleiro a leitura sai errada, e um guia errado é pior que nenhum. Ele tira o mouse e aperta de novo.
    const sob = mouseNaGrade();
    if (sob) {
      dlog('templo: mouse na grade', sob);
      if ((await garantir()) && foregroundInfo().poeFocused) mostrar({ aberto: false, mouse: true, casas: [], cartas: [], medalhoes: [], duvidas: 0 });
      return;
    }
    const t0 = Date.now();
    const foto = await retrato();
    const t1 = Date.now();
    const leitura = foto ? lerTemplo(foto) : null;
    const t2 = Date.now();
    // Ajustes > Templo. Qualquer outro valor é farm.
    const objetivo = shared.config?.templo?.objetivo === 'atziri' ? 'atziri' : 'farm';
    if (leitura) leitura.objetivo = objetivo;
    // Sem carta, o guia ainda diz o que fazer com os medalhões.
    if (leitura?.aberto && (leitura.cartas.length || leitura.medalhoes.length)) leitura.guia = decidir(leitura, objetivo);
    dlog('templo: leitura', foto ? { tela: `${foto.width}x${foto.height}`, foto: t1 - t0, ler: t2 - t1, guia: Date.now() - t2, aberto: leitura.aberto, salas: leitura.salas, cartas: leitura.cartas.length, medalhoes: leitura.medalhoes.length, duvidas: leitura.duvidas, ...(leitura.aberto ? { grade: grade(leitura.casas) } : {}) } : { semFoto: true });
    // Com carta na mão o jogo mostra onde ela cabe: fica no registro para conferir a regra (só casas, nunca a imagem).
    if (leitura?.guia) {
      const verdes = leitura.casas.filter((c) => c.verde).map((c) => `${c.c},${c.l}`);
      const naMao = leitura.cartas.find((c) => c.naMao);
      const medalhao = (u) => leitura.medalhoes[u.medalhao]?.medalhao || '?';
      const usos = (leitura.guia.usos ?? []).map((u) => `${medalhao(u)} ${u.agora ? (u.sala ? `${u.sala} ${u.c},${u.l}` : 'agora') : u.opcional ? 'opcional' : u.porque}`);
      dlog('templo: guia', {
        objetivo,
        jogadas: leitura.guia.jogadas.map((j) => `${j.medalhao !== undefined ? 'medalhao ' : ''}${j.sala} ${j.c},${j.l}`),
        ...(usos.length ? { usos } : {}),
        // Com carta na mão, a casa verde contra a regra; com medalhão selecionado, as verdes ficam para conferir se o jogo pinta.
        ...(naMao ? { naMao: naMao.sala ?? 'path ' + (naMao.portas ?? []).join(''), verdes, regra: leitura.guia.regraNaMao } : verdes.length ? { verdes } : {}),
      });
    }
    if ((relendo && leitura && !leitura.aberto) || !(await garantir()) || !foregroundInfo().poeFocused) return;
    mostrar(leitura ?? { aberto: false, semFoto: true, casas: [], cartas: [], medalhoes: [], duvidas: 0 });
  } finally {
    estado.lendo = false;
  }
}

function seguirJogo(naFrente) {
  if (!naFrente) fechar();
}

function destroyTemploWindow() {
  for (const w of [shared.temploWin, shared.temploCasasWin]) if (w && !w.isDestroyed()) w.destroy();
}

function registerTemploIpc() {
  ipcMain.on('templo:altura', (_e, h) => {
    estado.altura = Math.max(60, Math.min(1400, Math.ceil(Number(h) || estado.altura)));
    if (estado.visivel) lugar();
  });
}

Object.assign(exports, { tecla: () => tecla().catch((err) => dlog('templo: falhou', { msg: String(err?.message || err) })), fechar, seguirJogo, destroyTemploWindow, registerTemploIpc });
