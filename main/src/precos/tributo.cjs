'use strict';
// O alto da janela Favours: quanto tributo há e quantos rerolls restam. Só conta, sem Electron. Medidas em frações da altura do jogo, com o x
// a partir do meio da tela.
const { lerQuantidade } = require('./quantidade.cjs');

/** A faixa preta do número, por dentro da moldura. Dentro dela: caveira, número e a palavra "Tribute". */
const FAIXA = { x0: -0.468, x1: -0.16, y0: 0.1905, y1: 0.2305 };
/** A caveira mede 0,043 e o primeiro dígito começa a 0,047 do começo dela. */
const CAVEIRA = 0.0445;
const FOLGA = 0.007;
/** O dado do reroll: o número fica no canto de baixo à esquerda dele. O botão é vermelho; sem reroll, não. */
const DADO = { x: -0.5555, y: 0.2095, x0: -0.551, x1: -0.505, y0: 0.186, y1: 0.224 };
const VERMELHO_MIN = 25;
/** Onde fica o "Offer Tribute to the King". Nos mapas do Rite of the Nameless o botão não existe: 0 de dourado contra 0,23. */
const REI = { x0: -0.402, x1: -0.216, y0: 0.811, y1: 0.826 };
const DOURADO_MIN = 0.08;

const COLS = 10;
const ROWS = 14;
const CLARO = 85;
/** Nos quatro números de prova, de 900 a 1080 de altura, dígito certo deu 0,74 ou mais, com 0,21 de folga; letra, 0,68 no máximo. */
const NOTA_MIN = 0.7;
const FOLGA_MIN = 0.12;
/** Alturas medidas: ponto 0,003, vírgula 0,006, dígito 0,013 a 0,018. Vãos: entre dígitos 0,004 no máximo; antes da palavra, 0,0067 ou mais. */
const PONTUACAO = 0.0075;
const DIGITO = [0.0105, 0.021];
const ESPACO = 0.0055;

/** Brilho de um retângulo da foto, sem ligar para a ordem das cores. */
function recorte({ data, width, height }, x0, y0, x1, y1) {
  const [a, b, c, d] = [Math.max(0, Math.round(x0)), Math.max(0, Math.round(y0)), Math.min(width, Math.round(x1)), Math.min(height, Math.round(y1))];
  const w = Math.max(0, c - a);
  const h = Math.max(0, d - b);
  const px = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((b + y) * width + a + x) * 4;
      px[y * w + x] = (data[i] + data[i + 1] + data[i + 2]) / 3;
    }
  return { x: a, y: b, w, h, px };
}

/** Os pedaços claros ligados, da esquerda para a direita. */
function pedacos({ w, h, px }, claro = CLARO) {
  const visto = new Uint8Array(w * h);
  const out = [];
  for (let i = 0; i < px.length; i++) {
    if (visto[i] || px[i] < claro) continue;
    const b = { x0: w, x1: 0, y0: h, y1: 0, n: 0 };
    const fila = [i];
    visto[i] = 1;
    while (fila.length) {
      const k = fila.pop();
      const x = k % w;
      const y = (k / w) | 0;
      b.n++;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x + 1); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y + 1);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [X, Y] = [x + dx, y + dy];
          const K = Y * w + X;
          if (X >= 0 && Y >= 0 && X < w && Y < h && !visto[K] && px[K] >= claro) (visto[K] = 1), fila.push(K);
        }
    }
    out.push(b);
  }
  return out.sort((a, b) => a.x0 - b.x0);
}

/** A figura do pedaço num quadro de tamanho fixo, com média zero e soma dos quadrados 1. */
function forma({ w, px }, b) {
  const v = new Float32Array(COLS * ROWS);
  const S = 4;
  const [lw, lh] = [b.x1 - b.x0, b.y1 - b.y0];
  const em = (x, y) => px[Math.min(b.y1 - 1, Math.max(b.y0, y)) * w + Math.min(b.x1 - 1, Math.max(b.x0, x))];
  for (let r = 0; r < ROWS * S; r++)
    for (let c = 0; c < COLS * S; c++) {
      const fx = b.x0 + ((c + 0.5) * lw) / (COLS * S) - 0.5;
      const fy = b.y0 + ((r + 0.5) * lh) / (ROWS * S) - 0.5;
      const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
      const [ax, ay] = [fx - ix, fy - iy];
      v[((r / S) | 0) * COLS + ((c / S) | 0)] += em(ix, iy) * (1 - ax) * (1 - ay) + em(ix + 1, iy) * ax * (1 - ay) + em(ix, iy + 1) * (1 - ax) * ay + em(ix + 1, iy + 1) * ax * ay;
    }
  return normalizar(v);
}

function normalizar(v) {
  const m = v.reduce((s, z) => s + z, 0) / v.length;
  let q = 0;
  for (let i = 0; i < v.length; i++) q += (v[i] -= m) ** 2;
  const d = Math.sqrt(q) || 1;
  return v.map((z) => z / d);
}

/** Qual dígito é o pedaço: { n, nota, folga }. `lado` é largura sobre altura, que separa o 1 dos outros. */
function digito(img, b, moldes) {
  const v = forma(img, b);
  const lado = (b.x1 - b.x0) / (b.y1 - b.y0);
  const melhor = new Map();
  for (const m of moldes) {
    let s = 0;
    for (let i = 0; i < v.length; i++) s += v[i] * m.px[i];
    s -= Math.max(0, Math.abs(lado - m.lado) - 0.08);
    if (s > (melhor.get(m.n) ?? -1)) melhor.set(m.n, s);
  }
  const [a, z] = [...melhor].sort((p, q) => q[1] - p[1]);
  return { n: a[0], nota: a[1], folga: a[1] - (z?.[1] ?? 0) };
}

/** O tributo escrito na faixa, ou null quando não deu para ler com certeza. */
function lerTributo(foto, moldes) {
  const H = foto.height;
  const meio = foto.width / 2;
  const img = recorte(foto, meio + FAIXA.x0 * H, FAIXA.y0 * H, meio + FAIXA.x1 * H, FAIXA.y1 * H);
  const todos = pedacos(img);
  if (todos.length < 8) return null;
  // A caveira tem largura fixa e vem antes; o número começa no primeiro pedaço depois dela, logo em seguida.
  const caveira = todos[0].x0;
  const resto = todos.filter((b) => b.x0 >= caveira + CAVEIRA * H);
  if (!resto.length || resto[0].x0 > caveira + (CAVEIRA + FOLGA) * H) return null;
  const ler = (b) => {
    const h = (b.y1 - b.y0) / H;
    if (h < DIGITO[0] || h > DIGITO[1]) return null;
    const d = digito(img, b, moldes);
    return d.nota >= NOTA_MIN && d.folga >= FOLGA_MIN ? d.n : null;
  };
  let texto = '';
  let antes = null;
  for (const b of resto) {
    if (antes && b.x0 - antes.x1 > ESPACO * H) {
      // Fim do número. Depois do espaço vem a palavra; outro dígito é milhar separado por espaço, que este leitor não junta.
      return ler(b) === null && /^\d{1,3}(\.\d{3})*$/.test(texto) ? Number(texto.replaceAll('.', '')) : null;
    }
    const n = (b.y1 - b.y0) / H < PONTUACAO ? '.' : ler(b);
    if (n === null) return null;
    texto += n;
    antes = b;
  }
  return null;
}

/** Quantos rerolls o dado mostra: o número, 0 com o botão apagado, null quando não sei. */
function lerRerolls(foto, digitos) {
  const H = foto.height;
  const meio = foto.width / 2;
  const n = lerQuantidade(foto, meio + DADO.x * H, DADO.y * H, digitos);
  if (n) return n;
  const { data, width, bgra } = foto;
  let s = 0;
  let t = 0;
  for (let y = Math.round(DADO.y0 * H); y < DADO.y1 * H; y++)
    for (let x = Math.round(meio + DADO.x0 * H); x < meio + DADO.x1 * H; x++) {
      const i = (y * width + x) * 4;
      s += data[i + (bgra ? 2 : 0)] - Math.max(data[i + 1], data[i + (bgra ? 0 : 2)]);
      t++;
    }
  return s / t < VERMELHO_MIN ? 0 : null;
}

/** O botão de mandar o tributo para o rei está na janela? */
function temRei({ data, width, height, bgra }) {
  const meio = width / 2;
  let ouro = 0;
  let t = 0;
  for (let y = Math.round(REI.y0 * height); y < REI.y1 * height; y++)
    for (let x = Math.round(meio + REI.x0 * height); x < meio + REI.x1 * height; x++) {
      const i = (y * width + x) * 4;
      const [r, b] = bgra ? [data[i + 2], data[i]] : [data[i], data[i + 2]];
      if (r > 120 && r - b > 30) ouro++;
      t++;
    }
  return ouro / t >= DOURADO_MIN;
}

module.exports = { lerTributo, lerRerolls, temRei, recorte, pedacos, forma, digito };
