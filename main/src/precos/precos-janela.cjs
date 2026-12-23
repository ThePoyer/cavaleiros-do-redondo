'use strict';
// As duas teclas de preço na tela: a do ritual (Omens, moedas e uniques, com a dica do que fazer) e a das moedas do baú e do inventário. UMA leitura por tecla apertada,
// com o jogo na frente, e o preço em cima da casa de cada item. A janela não pega foco nem mouse: o clique continua sendo do jogo, e quem vende ou escolhe é o jogador.
const { BrowserWindow, screen } = require('electron');
const { foregroundInfo, isKeyDown } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { gameBounds } = require('../windowing/game-place.cjs');
const { fotoDoJogo } = require('../windowing/foto-do-jogo.cjs');
const overlays = require('../windowing/overlays.cjs');
const { carregar } = require('./arquivos.cjs');
const { lerRitual, lerMoedas, mouseEmItem } = require('./telas.cjs');
const { montar, corteDasMoedas } = require('./valores.cjs');

const VK_LBUTTON = 0x01;
/** Esc e I fecham as janelas do jogo; as setas trocam a aba do baú. */
const VK_FECHA = [0x1b, 0x49, 0x25, 0x27];
const ESPERA_PRECO_MS = 6000;
const estado = { visivel: false, lendo: false, vigia: null, areas: [] };

function criar() {
  shared.precosWin = new BrowserWindow(overlays.overlayOptions({ width: 800, height: 600 }));
  const win = shared.precosWin;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true);
  win.loadURL(overlays.overlayUrl('precos-tela', 'precos'));
  win.on('closed', () => {
    shared.precosWin = null;
    fechar();
  });
}

/** O mouse em frações da altura do jogo. */
function mouse() {
  const jogo = gameBounds();
  if (!jogo?.height) return null;
  const p = screen.getCursorScreenPoint();
  return { x: (p.x - jogo.x) / jogo.height, y: (p.y - jogo.y) / jogo.height };
}

function mouseNasCasas() {
  const p = mouse();
  return !!p && estado.areas.some((a) => p.x >= a.x && p.x < a.x + a.w && p.y >= a.y && p.y < a.y + a.h);
}

function mostrar({ areas = [], ...leitura }) {
  const win = shared.precosWin;
  const jogo = gameBounds();
  if (!win || win.isDestroyed() || !jogo) return;
  estado.areas = areas;
  overlays.send(win, 'precos:leitura', leitura);
  win.setBounds({ x: jogo.x, y: jogo.y, width: jogo.width, height: jogo.height });
  win.showInactive();
  win.moveTop();
  estado.visivel = true;
  clearInterval(estado.vigia);
  const abriu = Date.now();
  // Só olha as teclas, que continuam chegando ao jogo. Clique fora das casas troca a aba, faz o reroll ou fecha a janela: preço velho em
  // cima de item novo seria pior que nenhum.
  estado.vigia = setInterval(() => {
    const clicouFora = isKeyDown(VK_LBUTTON) && !mouseNasCasas();
    if (clicouFora || VK_FECHA.some((k) => isKeyDown(k)) || (leitura.estado !== 'ok' && Date.now() - abriu > 4000)) fechar();
  }, 40);
}

function fechar() {
  clearInterval(estado.vigia);
  estado.vigia = null;
  if (!estado.visivel) return;
  estado.visivel = false;
  if (shared.precosWin && !shared.precosWin.isDestroyed()) shared.precosWin.hide();
}

/** As cotações dos tipos que apareceram. O câmbio vem junto: sem ele não há como escrever em exalted. */
async function cotacoes(blocos) {
  const liga = shared.config?.price?.league || (await shared.trade.leagues()).suggested;
  const tipos = [...new Set(['Currency', ...blocos.flatMap((b) => b.casas).flatMap((k) => (k.itens ?? []).map((i) => i[0]))])];
  const respostas = await Promise.all(tipos.map((t) => shared.trade.ninja(liga, t).catch((err) => (dlog('preço na tela: cotação falhou', { tipo: t, msg: String(err?.message || err) }), null))));
  return new Map(tipos.map((t, i) => [t, respostas[i]]));
}

async function ler(qual) {
  const p = mouse();
  const t0 = Date.now();
  const foto = await fotoDoJogo();
  if (!foto) return { estado: 'sem-foto', blocos: [] };
  const t1 = Date.now();
  const H = foto.height;
  const { notas, blocos } = (qual === 'ritual' ? lerRitual : lerMoedas)(foto, carregar());
  // Só nomes, quantidades e notas no registro, nunca a imagem.
  const resumo = blocos.map((b) => `${b.qual}${b.aba ? ' ' + b.aba : ''}: ${b.casas.filter((k) => k.itens || k.nota >= 0.75).map((k) => (k.itens ? `${k.qtd ?? '?'}x ${k.itens[0][2]}${k.itens.length > 1 ? '*' : ''}${k.nota ? ' ' + k.nota : ''}` : '? ' + k.parece.join(' / '))).join(', ')}`);
  dlog('preço na tela: leitura', { qual, tela: `${foto.width}x${H}`, foto: t1 - t0, ler: Date.now() - t1, notas, ...blocos[0]?.topo, adiados: blocos.flatMap((b) => b.casas).filter((k) => k.selo).map((k) => `${k.itens?.[0][2] ?? '?'} ${k.selo}`), blocos: resumo });
  if (!blocos.length) return { estado: qual === 'ritual' ? 'sem-ritual' : 'sem-bau', blocos: [] };
  if (p && mouseEmItem(foto, blocos, p.x * H, p.y * H)) return { estado: 'mouse', blocos: [] };
  const precos = await Promise.race([cotacoes(blocos), new Promise((ok) => setTimeout(ok, ESPERA_PRECO_MS, new Map()))]).catch((err) => (dlog('preço na tela: sem liga', { msg: String(err?.message || err) }), new Map()));
  if (![...precos.values()].some(Boolean)) return { estado: 'sem-preco', blocos: [] };
  const cambio = precos.get('Currency')?.rates;
  const corte = corteDasMoedas(shared.config?.moedas ?? { mostrar: 1, contorno: 10 }, cambio?.chaos);
  const prontos = blocos.map((b) => montar(b, (tipo, id) => precos.get(tipo)?.lines?.[id], cambio?.exalted, H, corte)).filter((b) => b.titulo || b.casas.length);
  if (qual === 'ritual') dlog('ritual: dica', { titulo: prontos[0]?.titulo, sub: prontos[0]?.sub });
  if (!prontos.length) return { estado: 'nada', blocos: [] };
  return { estado: 'ok', blocos: prontos, areas: blocos.map(({ area }) => ({ x: area.x / H, y: area.y / H, w: area.w / H, h: area.h / H })) };
}

/** A tecla: lê e mostra; apertada de novo, lê outra vez. Com as janelas do jogo já fechadas, só esconde. */
async function tecla(qual) {
  if (estado.lendo || !foregroundInfo().poeFocused) return;
  estado.lendo = true;
  try {
    const relendo = estado.visivel;
    if (relendo) {
      // Os nossos preços saem da tela antes da foto, para não virarem parte dela.
      fechar();
      await new Promise((r) => setTimeout(r, 120));
    }
    if (!shared.precosWin) criar();
    const [leitura, pronta] = await Promise.all([ler(qual), overlays.whenOverlayReady(shared.precosWin, 'app-precos-tela')]);
    if (!pronta || !foregroundInfo().poeFocused || (relendo && leitura.estado.startsWith('sem-'))) return;
    mostrar(leitura);
  } finally {
    estado.lendo = false;
  }
}

function seguirJogo(naFrente) {
  if (!naFrente) fechar();
}

function destruir() {
  if (shared.precosWin && !shared.precosWin.isDestroyed()) shared.precosWin.destroy();
}

Object.assign(exports, { tecla: (qual) => tecla(qual).catch((err) => dlog('preço na tela: falhou', { msg: String(err?.message || err) })), seguirJogo, destruir });
