'use strict';
// Acha o item de cada casa de uma grade do jogo comparando com as figuras do poe.ninja (moldes.json). Só conta, sem Electron.
// A comparação vem do Guia do Exilado (MIT), main/src/rewards-scan/icon-match.cjs, commit 7d97dab.

const N = 12;
/** Ponto mais transparente que isto mostra a casa por trás e fica de fora. */
const ALFA_MIN = 0.55 * 255;
const PONTOS_MIN = 30;
/** Medido em 23/12 com o ajuste fino: item certo deu 0,94 ou mais; a waystone, que não tem molde, chegou a 0,82 com o nome errado. */
const NOTA_MIN = 0.88;
const PRIMEIRA_VISTA = 0.6;
/** Nota tão perto assim é outra figura quase igual: o leitor não escolhe. */
const EMPATE = 0.03;
/** Item que o tributo ainda não paga aparece sem cor: compara em cinza, onde figuras parecidas ficam mais perto. */
const CINZA = 16;
const EMPATE_CINZA = 0.06;
/** Casa sem nenhum bloco mais claro que isto está vazia. */
const ESCURO = 26;
const PASSOS = [-0.03, 0, 0.03];
/** O ajuste fino, em partes da casa (0,02 é 1 px em 1080p): um deslize de 2 px tirava 0,3 da nota do Divine. */
const FINO = [-0.06, -0.04, -0.02, 0, 0.02, 0.04, 0.06];
const TAMANHOS = [0.96, 0.985, 1];

// O número da pilha e o selo dourado cobrem estes cantos.
const coberto = (x, y) => (y < 4 && x < 3) || (y > 7 && x > 6);

/** Média de cor de cada bloco da casa. */
function encolher(foto, x0, y0, lado) {
  const { data, width, bgra } = foto;
  const out = new Float32Array(N * N * 4);
  const n = new Float32Array(N * N);
  const [b, r] = bgra ? [0, 2] : [2, 0];
  for (let y = 0; y < lado; y++) {
    const linha = ((y * N) / lado) | 0;
    for (let x = 0; x < lado; x++) {
      const i = ((y0 + y) * width + x0 + x) * 4;
      const k = linha * N + (((x * N) / lado) | 0);
      out[k * 4] += data[i + b];
      out[k * 4 + 1] += data[i + 1];
      out[k * 4 + 2] += data[i + r];
      n[k]++;
    }
  }
  for (let k = 0; k < N * N; k++) for (let c = 0; c < 3; c++) out[k * 4 + c] /= n[k] || 1;
  return out;
}

function distanciaDoCinza(px) {
  let s = 0;
  for (let i = 0; i < px.length; i += 4) s += Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]);
  return s / (N * N);
}

function emCinza(px) {
  const out = Float32Array.from(px);
  for (let i = 0; i < px.length; i += 4) out[i] = out[i + 1] = out[i + 2] = 0.114 * px[i] + 0.587 * px[i + 1] + 0.299 * px[i + 2];
  return out;
}

function normal(px, em) {
  const media = em.reduce((s, i) => s + px[i], 0) / em.length;
  const val = Float32Array.from(em, (i) => px[i] - media);
  const tam = Math.sqrt(val.reduce((s, v) => s + v * v, 0));
  return tam > 0 ? { em: Uint16Array.from(em), val: val.map((v) => v / tam) } : null;
}

/** Os moldes do arquivo, prontos para comparar. */
function preparar(moldes) {
  const out = [];
  for (const m of moldes) {
    const px = Buffer.from(m.px, 'base64');
    const em = [];
    for (let k = 0; k < N * N; k++) if (px[k * 4 + 3] >= ALFA_MIN && !coberto(k % N, (k / N) | 0)) em.push(k * 4, k * 4 + 1, k * 4 + 2);
    if (em.length < PONTOS_MIN * 3) continue;
    const cor = normal(px, em);
    const cinza = normal(emCinza(px), em);
    if (cor && cinza) out.push({ itens: m.itens, cor, cinza });
  }
  return out;
}

function semelhanca(casa, molde) {
  let soma = 0, quad = 0, dot = 0;
  for (let i = 0; i < molde.em.length; i++) {
    const v = casa[molde.em[i]];
    soma += v;
    quad += v * v;
    dot += v * molde.val[i];
  }
  const espalha = quad - (soma * soma) / molde.em.length;
  return espalha > 1e-6 ? dot / Math.sqrt(espalha) : -1;
}

/**
 * O item numa casa: { itens, nota }; { itens: null, nota, perto, parece } quando não deu para afirmar (`perto`: duas figuras parecidas
 * demais); ou null para casa vazia.
 */
function lerCasa(foto, x, y, lado, moldes) {
  const visao = (nx, ny, tam = 1) => {
    const w = Math.round(lado * tam);
    const vx = Math.round(x + nx * lado);
    const vy = Math.round(y + ny * lado);
    return vx >= 0 && vy >= 0 && vx + w <= foto.width && vy + w <= foto.height ? encolher(foto, vx, vy, w) : null;
  };
  const reta = visao(0, 0);
  if (!reta) return null;
  if (reta.every((v) => v < ESCURO)) return null;
  const cinza = distanciaDoCinza(reta) < CINZA;
  const qual = cinza ? 'cinza' : 'cor';
  const olhar = cinza ? emCinza : (v) => v;
  const nota1 = (m, visoes) => Math.max(...visoes.map((v) => semelhanca(v, m[qual])));
  const largas = PASSOS.flatMap((ny) => PASSOS.map((nx) => visao(nx, ny))).filter(Boolean).map(olhar);
  const perto = moldes.filter((m) => nota1(m, largas) >= PRIMEIRA_VISTA);
  if (!perto.length) return null;
  const finas = TAMANHOS.flatMap((t) => FINO.flatMap((ny) => FINO.map((nx) => visao(nx, ny, t)))).filter(Boolean).map(olhar);
  const notas = perto.map((m) => ({ m, nota: nota1(m, finas) })).sort((a, b) => b.nota - a.nota);
  const [a, b] = notas;
  const nota = Math.round(a.nota * 1000) / 1000;
  const folga = b ? a.nota - b.nota : 1;
  if (a.nota >= NOTA_MIN && folga >= (cinza ? EMPATE_CINZA : EMPATE)) return { itens: a.m.itens, nota, cinza };
  return { itens: null, nota, cinza, perto: a.nota >= NOTA_MIN, parece: [a, b].filter(Boolean).map((z) => `${z.m.itens[0][2]} ${z.nota.toFixed(2)}`) };
}

/** O quanto a casa parece com UM molde, sem procurar entre os outros: serve para conferir uma posição já conhecida. */
function parecenca(foto, x, y, lado, molde) {
  let nota = -1;
  for (const ny of PASSOS)
    for (const nx of PASSOS) {
      const vx = Math.round(x + nx * lado);
      const vy = Math.round(y + ny * lado);
      const w = Math.round(lado);
      if (vx < 0 || vy < 0 || vx + w > foto.width || vy + w > foto.height) continue;
      const v = encolher(foto, vx, vy, w);
      nota = Math.max(nota, semelhanca(v, molde.cor), semelhanca(emCinza(v), molde.cinza));
    }
  return nota;
}

module.exports = { preparar, lerCasa, parecenca, normal, semelhanca, emCinza };
