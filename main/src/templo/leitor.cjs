'use strict';
// Lê o Temple Console num retrato da tela: salas, corredores, cartas e medalhões. Puro (sem Electron): recebe os pixels e
// compara com a arte do jogo (moldes.json, feito por tools/templo/gerar_moldes.py). Nada aqui fala com o jogo.
// As medidas são da tela de 1079 px de altura; outras alturas são levadas para essa escala.
const MOLDES = require('./moldes.json');

const ALTURA = 1079;
const N = 9;
/** Acima disto o desenho é aquela sala; a vantagem sobre o segundo lugar diz se dá para ter certeza. */
const MIN = 0.6;
const VANTAGEM = 0.1;
const LADOS = { N: [0, -1], S: [0, 1], L: [1, 0], O: [-1, 0] };

const centroDaCasa = (meio, c, l) => [meio + 51.95 * (c - l), 520 + 44.2 * (c + l - 8)];

// --- pixels ----------------------------------------------------------------------------------------

/** A tela na altura de referência, sem copiar tudo: cada leitura interpola o retrato original. */
function tela(img) {
  const k = img.height / ALTURA;
  const canal = img.bgra ? [2, 1, 0] : [0, 1, 2];
  const { width: w, height: h, data } = img;
  function cor(x, y) {
    const px = Math.max(0, Math.min(w - 1.001, x * k + (k - 1) / 2));
    const py = Math.max(0, Math.min(h - 1.001, y * k + (k - 1) / 2));
    const x0 = px | 0;
    const y0 = py | 0;
    const fx = px - x0;
    const fy = py - y0;
    const i = (y0 * w + x0) * 4;
    const out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const d = canal[c];
      out[c] = (data[i + d] * (1 - fx) + data[i + 4 + d] * fx) * (1 - fy) + (data[i + w * 4 + d] * (1 - fx) + data[i + w * 4 + 4 + d] * fx) * fy;
    }
    return out;
  }
  function media(x, y, r) {
    const s = [0, 0, 0];
    let n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++, n++) cor(x + dx, y + dy).forEach((v, c) => (s[c] += v));
    return s.map((v) => v / n);
  }
  function cinza(x, y, l, a) {
    const g = new Float32Array(l * a);
    const x0 = Math.round(x - l / 2);
    const y0 = Math.round(y - a / 2);
    for (let j = 0; j < a; j++)
      for (let i = 0; i < l; i++) {
        const [r, v, b] = cor(x0 + i, y0 + j);
        g[j * l + i] = r * 0.299 + v * 0.587 + b * 0.114;
      }
    return g;
  }
  return { largura: w / k, cor, media, cinza };
}

// --- comparação com a arte ---------------------------------------------------------------------------

function preparar(moldes) {
  return Object.entries(moldes).map(([id, m]) => {
    const g = Buffer.from(m.g, 'base64');
    const mask = Buffer.from(m.m, 'base64');
    const pos = [];
    for (let i = 0; i < g.length; i++) if (mask[i]) pos.push(i);
    const med = pos.reduce((s, i) => s + g[i], 0) / pos.length;
    const v = Float32Array.from(pos, (i) => g[i] - med);
    return { id, l: m.l, a: m.a, pos, v, norma: Math.sqrt(v.reduce((s, x) => s + x * x, 0)) };
  });
}
// A sala da Atziri fica fora da grade: só serve para saber se o templo está na tela.
const { atziri_chamber: ATZIRI, ...DA_GRADE } = MOLDES.salas;
const SALAS = preparar(DA_GRADE);
const SO_ATZIRI = preparar({ atziri: ATZIRI });
const MEDALHOES = preparar(MOLDES.medalhoes);

/** Correlação normalizada (-1 a 1) do molde no canto (dx, dy) do recorte. */
function nota(rec, larg, m, dx, dy) {
  let s = 0;
  let s2 = 0;
  let sv = 0;
  for (let k = 0; k < m.pos.length; k++) {
    const p = m.pos[k];
    const x = rec[(((p / m.l) | 0) + dy) * larg + (p % m.l) + dx];
    s += x;
    s2 += x * x;
    sv += x * m.v[k];
  }
  const va = s2 - (s * s) / m.pos.length;
  return va > 1 ? sv / (Math.sqrt(va) * m.norma) : 0;
}

/** Melhor desenho perto do ponto: procura de 3 em 3 px e refina em volta dos melhores. */
function parecido(t, moldes, x, y, folga) {
  const { l, a } = moldes[0];
  const larg = l + folga * 2;
  const rec = t.cinza(x, y, larg, a + folga * 2);
  const cand = moldes.map((m) => {
    let b = { v: -1, dx: 0, dy: 0 };
    for (let dy = 0; dy <= folga * 2; dy += 3) for (let dx = 0; dx <= folga * 2; dx += 3) {
      const v = nota(rec, larg, m, dx, dy);
      if (v > b.v) b = { v, dx, dy };
    }
    return { m, ...b };
  });
  cand.sort((p, q) => q.v - p.v);
  const finos = cand.slice(0, 5).map((c) => {
    let v = c.v;
    for (let dy = Math.max(0, c.dy - 2); dy <= Math.min(folga * 2, c.dy + 2); dy++)
      for (let dx = Math.max(0, c.dx - 2); dx <= Math.min(folga * 2, c.dx + 2); dx++) v = Math.max(v, nota(rec, larg, c.m, dx, dy));
    return { id: c.m.id, v };
  });
  finos.sort((p, q) => q.v - p.v);
  return { id: finos[0].id, nota: finos[0].v, segundo: finos[1]?.id ?? '', vantagem: finos[0].v - (finos[1]?.v ?? 0) };
}

// Sala apagada tem nota menor, mas nenhum outro desenho chega perto.
const certo = (p) => (p.nota >= MIN && p.vantagem >= VANTAGEM) || (p.nota >= 0.5 && p.vantagem >= 0.2);
const arred = (n) => Math.round(n * 100) / 100;

// --- o que se vê sem molde ---------------------------------------------------------------------------

/** Chão de corredor: marrom, mais claro que a pedra. A borda dourada e a casa vazia ficam longe disto. */
const chao = ([r, g, b]) => r - b >= 5 && (r + g + b) / 3 >= 14 && (r + g + b) / 3 < 60;
/** Na carta o chão é mais escuro, e fora dele só há preto neutro. */
const chaoDaCarta = ([r, , b]) => r - b >= 3 && r - b < 18 && r >= 13;
/** Dourado do losango em volta de sala, carta e medalhão. */
const dourado = ([r, g, b]) => r - b > 25 && r > 60 && g > 45;

/** Quantos dos quatro lados de um losango têm a linha dourada (olha alguns px para dentro e para fora). */
function moldura(t, x, y, mx, my) {
  let lados = 0;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let n = 0;
    for (const f of [0.35, 0.5, 0.65]) {
      let ok = false;
      for (let d = -5; d <= 5 && !ok; d++) ok = dourado(t.cor(x + sx * (mx * f + d * 0.65), y + sy * (my * (1 - f) + d * 0.75)));
      if (ok) n++;
    }
    if (n >= 2) lados++;
  }
  return lados;
}

/** Linha vermelha de energia entre o centro da casa e a porta deste lado. */
function vermelho(t, meio, casa, [dc, dl]) {
  const [x, y] = centroDaCasa(meio, casa.c, casa.l);
  const [vx, vy] = centroDaCasa(meio, casa.c + dc, casa.l + dl);
  let passos = 0;
  for (let f = 0.12; f <= 0.45; f += 0.03) {
    let forte = 0;
    for (let e = -3; e <= 3; e++) {
      const [r, g, b] = t.cor(x + (vx - x) * f, y + (vy - y) * f + e);
      forte = Math.max(forte, Math.min(r - g, r - b));
    }
    if (forte > 30) passos++;
  }
  return passos >= 5;
}

/**
 * O tier em romano, embaixo à direita do ícone. Sala I não tem número. Amarelo é o tier que os vizinhos dão; verde-água é o que
 * levou medalhão ou sacrifício. O IV nunca apareceu num print: um traço só em pé é lido como IV (o V é inclinado).
 */
function lerTier(t, x, y) {
  const linha = [];
  for (let dx = 5; dx <= 26; dx += 0.5) {
    let min = [255, 255, 255];
    for (const dy of [12, 13.5, 15]) {
      const c = t.cor(x + dx, y + dy);
      if (c[1] < min[1]) min = c;
    }
    const [r, g, b] = min;
    linha.push(g > 85 && g >= r - 8 && g - b >= 20 ? { g, agua: g - r > 25 } : null);
  }
  // Cada traço vale pelo seu ponto mais claro: a beirada mistura com o fundo e perde a cor.
  const tracos = [];
  linha.forEach((p, i) => {
    if (!p) return;
    if (!linha[i - 1]) tracos.push(p);
    else if (p.g > tracos[tracos.length - 1].g) tracos[tracos.length - 1] = p;
  });
  if (!tracos.length || tracos.length > 3) return { tier: 1 };
  return { tier: tracos.length === 1 ? 4 : tracos.length, ...(tracos.filter((p) => p.agua).length * 2 > tracos.length ? { reforcada: true } : {}) };
}

/** Quanto brilha a moldura da carta: a que está na mão acende em dourado. */
function brilho(t, x, y, mx, my) {
  let s = 0;
  let n = 0;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]])
    for (const f of [0.3, 0.4, 0.5, 0.6, 0.7]) {
      let m = 0;
      for (let d = -6; d <= 6; d++) m = Math.max(m, t.cor(x + sx * (mx * f + d * 0.65), y + sy * (my * (1 - f) + d * 0.75))[1]);
      s += m;
      n++;
    }
  return s / n;
}

// --- as três partes ------------------------------------------------------------------------------------

function lerGrade(t) {
  const meio = t.largura / 2;
  const casas = [];
  for (let l = 0; l < N; l++)
    for (let c = 0; c < N; c++) {
      const [x, y] = centroDaCasa(meio, c, l);
      const portas = Object.entries(LADOS)
        .filter(([, [dc, dl]]) => {
          const [vx, vy] = centroDaCasa(meio, c + dc, l + dl);
          return chao(t.media((x + vx) / 2, (y + vy) / 2, 3));
        })
        .map(([k]) => k);
      // A ponta que o corredor tem para aquele lado, mesmo sem nada do outro lado: só o Path desenha.
      const saidas = Object.entries(LADOS)
        .filter(([, [dc, dl]]) => {
          const [vx, vy] = centroDaCasa(meio, c + dc, l + dl);
          return chao(t.media(x + (vx - x) * 0.33, y + (vy - y) * 0.33, 1));
        })
        .map(([k]) => k);
      const casa = { c, l, tipo: 'vazia', portas };
      // O jogo pinta de verde onde a carta na mão cabe.
      const cantos = [t.media(x, y - 22, 3), t.media(x, y + 22, 3)];
      if (cantos.every(([r, g, b]) => g - r >= 0.6 && g - b >= 3)) casa.verde = true;
      const rec = t.cinza(x, y, 30, 30);
      const claro = Math.max(...rec);
      const p = claro > 70 && !casa.verde ? parecido(t, SALAS, x, y, 6) : null;
      if (p && certo(p)) Object.assign(casa, { tipo: 'sala', sala: p.id, nota: arred(p.nota) }, lerTier(t, x, y));
      else if (portas.length && chao(t.media(x, y, 3))) Object.assign(casa, { tipo: 'path', saidas });
      else if (p && moldura(t, x, y, 45, 38) >= 3) Object.assign(casa, { tipo: 'duvida', sala: p.id, segundo: p.segundo, nota: arred(p.nota) });
      casas.push(casa);
    }
  // O Generator desenha uma linha vermelha nos corredores que alimenta.
  for (const a of casas.filter((c) => c.tipo === 'path')) {
    a.energia = a.portas.some((p) => vermelho(t, meio, a, LADOS[p])) || undefined;
  }
  return casas;
}

/** A coluna da esquerda: de 0 a 6 cartas, sempre centradas na mesma altura. */
function lerCartas(t) {
  const X = 284;
  for (let n = 6; n >= 1; n--) {
    const ys = Array.from({ length: n }, (_, i) => 522 - 54 * (n - 1) + 108 * i);
    if (!ys.every((y) => moldura(t, X, y, 57, 50) >= 3)) continue;
    const luz = ys.map((y) => brilho(t, X, y, 57, 50));
    // A carta na mão acende (182 contra 97 das outras, nos dois prints com carta selecionada).
    const acesa = luz.indexOf(Math.max(...luz));
    const naMao = luz[acesa] > 140 && luz.every((v, i) => i === acesa || v < luz[acesa] * 0.75) ? acesa : -1;
    const cartas = ys.map((y) => {
      const p = parecido(t, SALAS, X, y, 7);
      if (certo(p)) return { tipo: 'sala', sala: p.id, nota: arred(p.nota) };
      // O desenho do corredor acaba a 21 px do centro: olhar a 20 pegava a beirada (print dele de 17/12).
      const pontas = { N: [17, -14.5], S: [-17, 14.5], L: [17, 14.5], O: [-17, -14.5] };
      const portas = Object.entries(pontas).filter(([, [dx, dy]]) => chaoDaCarta(t.media(X + dx, y + dy, 1))).map(([k]) => k);
      // Corredor tem de 2 a 4 saídas e chão marrom no meio. Carta de desenho desconhecido (a adaga vermelha) não passa aqui.
      const [r, g] = t.media(X, y, 3);
      return p.nota < MIN && portas.length >= 2 && r - g < 8 && chaoDaCarta(t.media(X, y, 3)) ? { tipo: 'path', portas } : { tipo: 'duvida', sala: p.id, segundo: p.segundo, nota: arred(p.nota) };
    });
    if (naMao >= 0) cartas[naMao].naMao = true;
    return cartas;
  }
  return [];
}

/** O painel da direita: até 6, a coluna da direita enche primeiro, e as linhas ficam centradas na mesma altura. */
function lerMedalhoes(t) {
  const colunas = [t.largura - 59.5, t.largura - 167.5];
  const ver = (x, y) => {
    if (Math.max(...t.cinza(x, y - 8, 60, 50)) < 60) return null;
    const m = parecido(t, MEDALHOES, x, y, 5);
    const s = parecido(t, SALAS, x, y - 10, 6);
    if (certo(m) && m.nota >= s.nota - 0.05) return { medalhao: m.id, nota: arred(m.nota) };
    if (certo(s)) return { medalhao: 'uromoti', sala: s.id, nota: arred(s.nota) };
    // Losango sem desenho conhecido é dúvida; sem losango, não há medalhão ali.
    return moldura(t, x, y - 9, 43, 35) >= 3 ? { medalhao: '', parece: m.nota > s.nota ? m.id : s.id, nota: arred(Math.max(m.nota, s.nota)) } : null;
  };
  let melhor = [];
  for (const linhas of [1, 2, 3]) {
    const ys = Array.from({ length: linhas }, (_, i) => 665 - 54 * (linhas - 1) + 108 * i);
    const direita = ys.map((y) => ver(colunas[0], y));
    if (!direita.every(Boolean)) continue;
    const todos = ys.flatMap((y, i) => [direita[i], ver(colunas[1], y)]).filter(Boolean);
    if (todos.filter((m) => m.medalhao).length >= melhor.filter((m) => m.medalhao).length) melhor = todos;
  }
  return melhor;
}

/** `img`: { width, height, data, bgra? }. `aberto` falso quer dizer que o templo não está na tela. */
function lerTemplo(img) {
  const t = tela(img);
  // A sala da Atziri aparece sempre, até no templo vazio.
  const [ax, ay] = centroDaCasa(t.largura / 2, 4, -1);
  const aberto = parecido(t, SO_ATZIRI, ax, ay, 7).nota >= MIN && moldura(t, ax, ay, 45, 38) >= 3;
  if (!aberto) return { aberto, casas: [], cartas: [], medalhoes: [], duvidas: 0 };
  const casas = lerGrade(t);
  const salas = casas.filter((c) => c.tipo === 'sala').length;
  const cartas = lerCartas(t);
  const medalhoes = lerMedalhoes(t);
  const duvidas = casas.filter((c) => c.tipo === 'duvida').length + cartas.filter((c) => c.tipo === 'duvida').length + medalhoes.filter((m) => !m.medalhao).length;
  return { aberto, largura: t.largura, salas, casas, cartas, medalhoes, duvidas };
}

module.exports = { lerTemplo, centroDaCasa, ALTURA };
