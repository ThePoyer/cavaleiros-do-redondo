'use strict';
// Acha os uniques da janela do ritual. O jogo põe uma cantoneira laranja no alto à esquerda e outra embaixo à direita de cada unique
// (cantos.json): as duas dão o tamanho e provam que é unique; a figura (uniques.json) dá o nome. Raro e mágico não têm preço pela figura.
const { normal, semelhanca, emCinza } = require('./comparar.cjs');

const ALFA_MIN = 0.55 * 255;
/**
 * A cantoneira já provou que é unique: falta o nome. Com os 512 uniques colados na grade (23/12/2026), nenhum saiu com o nome de outro; os
 * seis do ritual dele deram 0,94 ou mais. Figura com irmã parecida (folga pequena) só passa com a nota quase cheia.
 */
const passa = (nota, folga) => (nota >= 0.78 && folga >= 0.1) || (nota >= 0.93 && folga >= 0.04);
const PRIMEIRA_VISTA = 0.5;
/** Semelhança com a cantoneira: 0,85 ou mais nas de verdade, 0,67 no máximo no resto da grade dele. */
const CANTO_MIN = 0.75;
/** Cantoneira com a figura por cima: o anel do dado deu 0,73. Só vale junto com a outra inteira. */
const CANTO_TAPADO = 0.6;
/** Sem cantoneira nenhuma, só a figura quase igual serve: o cinto cinza deu 0,96. */
const SO_FIGURA_MIN = 0.93;
/** O selo e a moldura tapam um pedaço da figura, mas provam que há item adiado ali. */
const SELADO_MIN = 0.85;
/** Brilho médio da casa: com item, o fundo azul ou vermelho passa disto; a vazia fica em 9. */
const VAZIA = 14;
const LARGOS = [-0.03, 0.02, 0.06];
const FINOS = [-0.05, -0.03, -0.01, 0.01, 0.03, 0.05, 0.07];

function prepararUniques({ uniques }, cantos) {
  const porTamanho = new Map();
  for (const u of uniques) {
    const px = Buffer.from(u.px, 'base64');
    const em = [];
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] >= ALFA_MIN) em.push(i, i + 1, i + 2);
    if (em.length < 36) continue;
    const cor = normal(px, em);
    const cinza = normal(emCinza(px), em);
    const k = `${u.w}x${u.h}`;
    if (!porTamanho.has(k)) porTamanho.set(k, { w: u.w, h: u.h, lista: [] });
    if (cor && cinza) porTamanho.get(k).lista.push({ tipo: u.tipo, nome: u.nome, B: u.b, cor, cinza });
  }
  const canto = (b64) => {
    const px = Buffer.from(b64, 'base64');
    const em = [];
    for (let i = 0; i < px.length; i += 4) if (px[i + 3]) em.push(i, i + 1, i + 2);
    return normal(px, em);
  };
  return { tamanhos: [...porTamanho.values()], cantos: { n: cantos.n, lado: cantos.lado, alto: canto(cantos.alto), baixo: canto(cantos.baixo) } };
}

/** Média de cor em blocos de um retângulo da foto. */
function encolher({ data, width, height, bgra }, x0, y0, larg, alt, cols, rows) {
  if (x0 < 0 || y0 < 0 || x0 + larg > width || y0 + alt > height) return null;
  const out = new Float32Array(cols * rows * 4);
  const n = new Float32Array(cols * rows);
  const [b, r] = bgra ? [0, 2] : [2, 0];
  const passo = Math.max(1, Math.floor(larg / cols / 4));
  if (larg < cols) return null;
  for (let y = 0; y < alt; y += passo) {
    const linha = Math.min(rows - 1, ((y * rows) / alt) | 0) * cols;
    for (let x = 0; x < larg; x += passo) {
      const i = ((y0 + y) * width + x0 + x) * 4;
      const k = linha + Math.min(cols - 1, ((x * cols) / larg) | 0);
      out[k * 4] += data[i + b];
      out[k * 4 + 1] += data[i + 1];
      out[k * 4 + 2] += data[i + r];
      n[k]++;
    }
  }
  for (let k = 0; k < n.length; k++) for (let c = 0; c < 3; c++) out[k * 4 + c] /= n[k] || 1;
  return out;
}

function notaDoCanto(foto, x, y, casa, molde, { n, lado }) {
  const w = Math.max(n, Math.round(lado * casa));
  let nota = -1;
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const v = encolher(foto, Math.round(x + dx * 0.02 * casa), Math.round(y + dy * 0.02 * casa), w, w, n, n);
      if (v) nota = Math.max(nota, semelhanca(v, molde));
    }
  return nota;
}

/** O unique de um tamanho dado num lugar dado: { certo, folga, nota, tipo, nome } ou { parece }. */
function comparar(foto, g, c, l, { w, h, lista }) {
  // Figura fina tem blocos menores (B): cada tamanho de bloco vê a foto do seu jeito, e todas disputam a mesma nota.
  const visoes = (passos, tiras) => {
    const feitas = new Map();
    return (B) => {
      if (!feitas.has(B)) {
        const ver = (dx, dy, tira) => encolher(foto, Math.round(g.x + (c + dx) * g.casa), Math.round(g.y + (l + dy) * g.casa), Math.round((w - tira) * g.casa), Math.round((h - tira) * g.casa), w * B, h * B);
        feitas.set(B, passos.flatMap((dy) => passos.flatMap((dx) => tiras.map((t) => ver(dx, dy, t)))).filter(Boolean).map((v) => ({ cor: v, cinza: emCinza(v) })));
      }
      return feitas.get(B);
    };
  };
  const melhorDe = (u, vs) => vs(u.B).reduce((m, v) => Math.max(m, semelhanca(v.cor, u.cor), semelhanca(v.cinza, u.cinza)), -1);
  const largas = visoes(LARGOS, [0.03]);
  const finas = visoes(FINOS, [0, 0.03, 0.06]);
  const notas = lista
    .filter((u) => melhorDe(u, largas) >= PRIMEIRA_VISTA)
    .map((u) => ({ u, nota: melhorDe(u, finas) }))
    .sort((a, b) => b.nota - a.nota);
  const nota = notas[0]?.nota ?? 0;
  const folga = nota - (notas.find((z) => z.u.nome !== notas[0].u.nome)?.nota ?? 0);
  const base = { c, l, w, h, nota: Math.round(nota * 1000) / 1000 };
  return { folga, certo: notas.length > 0 && passa(nota, folga), sim: { ...base, tipo: notas[0]?.u.tipo, nome: notas[0]?.u.nome }, nao: { ...base, parece: notas.slice(0, 2).map((z) => `${z.u.nome} ${z.nota.toFixed(2)}`) } };
}

/** Os uniques da grade: { c, l, w, h, tipo, nome, nota }. Sem `nome` é unique que não reconheci. `selos`: as casas com o selo de adiado. */
function acharUniques(foto, g, { tamanhos, cantos }, selos = new Map()) {
  const alto = new Map();
  const baixo = new Map();
  const vazias = new Set();
  const lado = cantos.lado * g.casa;
  for (let l = 0; l < g.linhas; l++)
    for (let c = 0; c < g.colunas; c++) {
      const [x, y] = [g.x + c * g.casa, g.y + l * g.casa];
      alto.set(`${c},${l}`, notaDoCanto(foto, x, y, g.casa, cantos.alto, cantos));
      baixo.set(`${c},${l}`, notaDoCanto(foto, x + g.casa - lado, y + g.casa - lado, g.casa, cantos.baixo, cantos));
      const v = encolher(foto, Math.round(x), Math.round(y), Math.floor(g.casa), Math.floor(g.casa), 1, 1);
      if (!v || Math.max(v[0], v[1], v[2]) < VAZIA) vazias.add(`${c},${l}`);
    }
  const achados = [];
  const dono = new Set();
  const casasDe = (c, l, w, h) => Array.from({ length: w * h }, (_, i) => `${c + (i % w)},${l + ((i / w) | 0)}`);
  const guardar = (a) => {
    achados.push(a);
    for (const k of casasDe(a.c, a.l, a.w, a.h)) dono.add(k);
  };
  const melhorPrimeiro = (a, b) => b.nota - a.nota;
  const lugares = [];
  for (let l = 0; l < g.linhas; l++) for (let c = 0; c < g.colunas; c++) lugares.push([c, l]);
  const cabe = (c, l, { w, h }) => c + w <= g.colunas && l + h <= g.linhas;

  // 1. As duas cantoneiras à vista: é unique, com ou sem nome.
  const comecos = lugares.filter(([c, l]) => alto.get(`${c},${l}`) >= CANTO_MIN);
  for (const [c, l] of comecos) {
    const possiveis = [];
    for (const t of tamanhos) {
      if (!cabe(c, l, t) || !(baixo.get(`${c + t.w - 1},${l + t.h - 1}`) >= CANTO_MIN)) continue;
      // Outro item começa aqui dentro: este retângulo junta dois.
      if (comecos.some(([c2, l2]) => (c2 !== c || l2 !== l) && c2 >= c && c2 < c + t.w && l2 >= l && l2 < l + t.h)) continue;
      const r = comparar(foto, g, c, l, t);
      possiveis.push(r.certo ? r.sim : r.nao);
    }
    // Com nome ganha de sem nome; depois, a nota maior; sem nome nenhum, o menor retângulo que fecha.
    possiveis.sort((a, b) => !!b.nome - !!a.nome || (a.nome ? b.nota - a.nota : a.w * a.h - b.w * b.h));
    if (possiveis.length) guardar(possiveis[0]);
  }

  // 2. Figura grande tapa uma das cantoneiras (o anel Ventor's Gamble), e item adiado aparece cinza, sem elas (o cinto do ritual de 23/12).
  // Aqui é a figura que prova, então a exigência é maior. Item de uma casa e frasco só com pelo menos uma cantoneira: a figura deles, pequena,
  // casa com pedaço de armadura.
  const soFigura = [];
  for (const [c, l] of lugares)
    for (const t of tamanhos) {
      // Adiado que o tributo já paga ganha moldura dourada no lugar das cantoneiras: o selo faz a vez delas.
      const selado = t.w * t.h > 1 && selos.has(`${c + t.w - 1},${l + t.h - 1}`);
      if (!cabe(c, l, t) || casasDe(c, l, t.w, t.h).some((k) => dono.has(k) || vazias.has(k))) continue;
      const cantosAqui = [alto.get(`${c},${l}`), baixo.get(`${c + t.w - 1},${l + t.h - 1}`)];
      const umCanto = Math.max(...cantosAqui) >= CANTO_MIN && Math.min(...cantosAqui) >= CANTO_TAPADO;
      if (!umCanto && !selado && t.w * t.h < 2 + (t.w === 1)) continue;
      const r = comparar(foto, g, c, l, t);
      if (r.certo && r.folga >= 0.15 && (umCanto || (selado && r.sim.nota >= SELADO_MIN) || r.sim.nota >= SO_FIGURA_MIN)) soFigura.push(r.sim);
    }
  for (const a of soFigura.sort(melhorPrimeiro)) if (!casasDe(a.c, a.l, a.w, a.h).some((k) => dono.has(k))) guardar(a);
  return achados;
}

module.exports = { prepararUniques, acharUniques };
