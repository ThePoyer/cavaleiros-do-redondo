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
// A Sacrifice Room só existe como carta: na grade ela só atrapalhava (o Generator II, vermelho, ficava em dúvida entre os dois).
const { sacrifice_room: _soCarta, ...NA_GRADE } = DA_GRADE;
const SALAS = preparar(NA_GRADE);
/** Garrison, Legion Barracks e Transcendent Barracks têm quase o mesmo estandarte: quem decide é o vizinho, como no jogo. */
const ESTANDARTES = new Set(['garrison', 'legion_barracks', 'transcendent_barracks']);

/** O mesmo molde em outro tamanho (cinza e máscara, interpolados). */
function reduzir(m, f) {
  const g = Buffer.from(m.g, 'base64');
  const k = Buffer.from(m.m, 'base64');
  const l = Math.round(m.l * f);
  const G = Buffer.alloc(l * l);
  const K = Buffer.alloc(l * l);
  const em = (b, x, y) => b[y * m.l + x];
  for (let y = 0; y < l; y++)
    for (let x = 0; x < l; x++) {
      const sx = Math.min(m.l - 1.001, Math.max(0, (x + 0.5) / f - 0.5));
      const sy = Math.min(m.l - 1.001, Math.max(0, (y + 0.5) / f - 0.5));
      const [x0, y0, fx, fy] = [sx | 0, sy | 0, sx % 1, sy % 1];
      const v = (b) => (em(b, x0, y0) * (1 - fx) + em(b, x0 + 1, y0) * fx) * (1 - fy) + (em(b, x0, y0 + 1) * (1 - fx) + em(b, x0 + 1, y0 + 1) * fx) * fy;
      G[y * l + x] = Math.round(v(g));
      K[y * l + x] = v(k) > 0.5 ? 1 : 0;
    }
  return { l, a: l, g: G.toString('base64'), m: K.toString('base64') };
}
/**
 * Na coluna de cartas o desenho sai menor que na grade: 93% (medido em 17/12 no console do Architect e em 5 prints de cartas comuns).
 * Com o molde da grade, os cofres ficavam em 0,64 a 0,68, rente ao corte, e no F4 ao vivo dois Kishara's Vault viraram dúvida.
 */
const CARTAS = preparar(Object.fromEntries(Object.entries(DA_GRADE).map(([id, m]) => [id, reduzir(m, 0.93)])));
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

/**
 * Melhor desenho perto do ponto: procura de `passo` em `passo` px e refina em volta dos `topo` melhores. Desenho fino (os cofres) pode
 * ficar fora dos 5 melhores na peneira de 3 px: as cartas usam passo 2 e os 8 melhores.
 */
function parecido(t, moldes, x, y, folga, passo = 3, topo = 5) {
  const { l, a } = moldes[0];
  const larg = l + folga * 2;
  const rec = t.cinza(x, y, larg, a + folga * 2);
  const cand = moldes.map((m) => {
    let b = { v: -1, dx: 0, dy: 0 };
    for (let dy = 0; dy <= folga * 2; dy += passo) for (let dx = 0; dx <= folga * 2; dx += passo) {
      const v = nota(rec, larg, m, dx, dy);
      if (v > b.v) b = { v, dx, dy };
    }
    return { m, ...b };
  });
  cand.sort((p, q) => q.v - p.v);
  const finos = cand.slice(0, topo).map((c) => {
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
      // A ponta que o corredor tem para aquele lado, mesmo sem nada do outro lado. Chão não separa: a 1/3 do caminho todo lado tem chão, e
      // virado para casa vazia o chão para antes da borda, aberto ou não. O lado fechado tem a parede dourada atravessando o caminho (22/12, no
      // print dele: o Path (1,5), fechado para baixo, mostra o dourado a 0,375 e 0,4; os abertos não têm dourado até a borda da sala vizinha).
      const saidas = Object.entries(LADOS)
        .filter(([, [dc, dl]]) => {
          const [vx, vy] = centroDaCasa(meio, c + dc, l + dl);
          for (let f = 0.25; f <= 0.451; f += 0.025) if (dourado(t.media(x + (vx - x) * f, y + (vy - y) * f, 1))) return false;
          return true;
        })
        .map(([k]) => k);
      const casa = { c, l, tipo: 'vazia', portas };
      // O jogo pinta de verde onde a carta na mão cabe.
      const cantos = [t.media(x, y - 22, 3), t.media(x, y + 22, 3)];
      if (cantos.every(([r, g, b]) => g - r >= 0.6 && g - b >= 3)) casa.verde = true;
      const rec = t.cinza(x, y, 30, 30);
      const claro = Math.max(...rec);
      // Casa verde vazia fica em 19 a 23 de brilho (medido nos 6 verdes dos prints), longe do corte: sala pintada de verde (talvez com
      // medalhão selecionado) continua sendo lida, e casa vazia não vira sala.
      // Passo 2: com o de 3, a Automaton Lab (asas finas) e os cofres saíam em dúvida conforme a fração de pixel da casa. Medido em 18/12 no
      // print dele deslocado de -2 a +2 px: 250 de 288 salas certas com passo 3, 288 de 288 com passo 2 (refinar 8 em vez de 5 não muda nada).
      const p = claro > 70 ? parecido(t, SALAS, x, y, 6, 2) : null;
      if (p && certo(p)) Object.assign(casa, { tipo: 'sala', sala: p.id, nota: arred(p.nota) }, lerTier(t, x, y));
      else if (portas.length && chao(t.media(x, y, 3))) Object.assign(casa, { tipo: 'path', saidas });
      else if (p && moldura(t, x, y, 45, 38) >= 3) Object.assign(casa, { tipo: 'duvida', sala: p.id, segundo: p.segundo, nota: arred(p.nota) });
      casas.push(casa);
    }
  for (const casa of casas) {
    if (casa.tipo !== 'duvida' || !ESTANDARTES.has(casa.sala) || !ESTANDARTES.has(casa.segundo)) continue;
    const viz = Object.values(LADOS).map(([dc, dl]) => casas.find((x) => x.c === casa.c + dc && x.l === casa.l + dl)?.sala);
    const sala = viz.includes('spymaster') ? 'legion_barracks' : viz.includes('synthflesh_lab') ? 'transcendent_barracks' : 'garrison';
    const [x, y] = centroDaCasa(meio, casa.c, casa.l);
    delete casa.segundo;
    Object.assign(casa, { tipo: 'sala', sala }, lerTier(t, x, y));
  }
  semVizinho(casas);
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
    // A carta do console do Architect tem a moldura mais apagada: com parte dela à vista, vale também o desenho reconhecido.
    const temCarta = (y) => {
      const lados = moldura(t, X, y, 57, 50);
      return lados >= 3 || (lados >= 2 && certo(parecido(t, CARTAS, X, y, 7, 2, 8)));
    };
    if (!ys.every(temCarta)) continue;
    const luz = ys.map((y) => brilho(t, X, y, 57, 50));
    // A carta na mão acende (182 contra 97 das outras, nos dois prints com carta selecionada).
    const acesa = luz.indexOf(Math.max(...luz));
    const naMao = luz[acesa] > 140 && luz.every((v, i) => i === acesa || v < luz[acesa] * 0.75) ? acesa : -1;
    const cartas = ys.map((y) => {
      const p = parecido(t, CARTAS, X, y, 7, 2, 8);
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
  return { aberto, salas, casas, cartas, medalhoes, duvidas };
}

/**
 * Path sem vizinho nenhum é coisa na tela na hora da foto, não corredor: todo Path entra encostado em outro ou na entrada. Em 18/12, 01h08,
 * um "Path" em 1,4 com as pontas da carta Path NLO da mão levou o guia a mandar um Dynamo para o canto, colado nele, e o jogo não aceitou.
 * Vira dúvida: o guia não constrói em cima dela e o quadro mostra o "?". Se um dia for corredor de verdade, solto da entrada ele não rende
 * nada, então a dúvida não custa jogada. A casa da entrada (4,8) fica de fora.
 */
function semVizinho(casas) {
  const ocupada = new Set(casas.filter((x) => x.tipo !== 'vazia').map((x) => `${x.c},${x.l}`));
  for (const a of casas) {
    if (a.tipo !== 'path' || (a.c === 4 && a.l === N - 1)) continue;
    if (Object.values(LADOS).some(([dc, dl]) => ocupada.has(`${a.c + dc},${a.l + dl}`))) continue;
    a.tipo = 'duvida';
    delete a.saidas;
  }
  return casas;
}

/**
 * A casa sob o ponto (x, y na escala de 1079 px; `largura` da tela na mesma escala), contando a sala da Atziri e a entrada; null fora da grade.
 * Mouse em cima de sala abre a dica do jogo por cima das casas: em 18/12, 01h47 e 01h48, a Automaton Lab sob o mouse virou "?" e depois
 * sumiu, um Path apareceu ao lado, e com a dica sobre a Atziri o templo nem foi achado.
 */
function casaSob(x, y, largura) {
  const u = (x - largura / 2) / 51.95;
  const v = (y - 520) / 44.2 + 8;
  // "+ 0": o arredondamento de um número negativo pequeno dá -0.
  const c = Math.round((u + v) / 2) + 0;
  const l = Math.round((v - u) / 2) + 0;
  return (c >= 0 && c < N && l >= 0 && l < N) || (c === 4 && (l === -1 || l === N)) ? { c, l } : null;
}

module.exports = { lerTemplo, centroDaCasa, semVizinho, casaSob, ALTURA };
