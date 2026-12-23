'use strict';
// O número da pilha, no canto de cima à esquerda da casa: branco com contorno preto, na fonte do jogo. Só conta, sem Electron.

/** Tudo é medido na altura de referência em que os moldes dos dígitos foram tirados. */
const REF = 1079;
const LARG = 44;
const ALT = 22;
/** Medido em 65 pilhas (23/12): dígito de verdade deu 0,80 ou mais; depois do último, 0,57 no máximo. */
const NOTA_MIN = 0.75;
/** Entre os dois pode haver um dígito que não li, e 273 viraria 27: aí a quantidade não sai. */
const DUVIDA = 0.62;
/** Onde o primeiro dígito pode começar, em px de referência a partir do canto da casa. */
const INICIO = [2, 9];

/** O quanto cada ponto é branco (o menor dos três canais): cor de item não passa por número. */
function brancura(foto, x0, y0) {
  const { data, width, height } = foto;
  const k = height / REF;
  const out = new Float32Array(LARG * ALT);
  for (let y = 0; y < ALT; y++)
    for (let x = 0; x < LARG; x++) {
      const fx = x0 + (x + 0.5) * k - 0.5;
      const fy = y0 + (y + 0.5) * k - 0.5;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const ax = fx - ix;
      const ay = fy - iy;
      let v = 0;
      for (const [dx, dy, p] of [[0, 0, (1 - ax) * (1 - ay)], [1, 0, ax * (1 - ay)], [0, 1, (1 - ax) * ay], [1, 1, ax * ay]]) {
        if (!p) continue;
        const i = (Math.min(height - 1, Math.max(0, iy + dy)) * width + Math.min(width - 1, Math.max(0, ix + dx))) * 4;
        v += p * Math.min(data[i], data[i + 1], data[i + 2]);
      }
      out[y * LARG + x] = v;
    }
  return out;
}

function nota(img, molde, x0, y0) {
  const { w, h, px } = molde;
  if (x0 < 0 || y0 < 0 || x0 + w > LARG || y0 + h > ALT) return -1;
  let a = 0, b = 0, aa = 0, bb = 0, ab = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = img[(y0 + y) * LARG + x0 + x];
      const q = px[y * w + x];
      a += p; b += q; aa += p * p; bb += q * q; ab += p * q;
    }
  const n = w * h;
  const d = (aa - (a * a) / n) * (bb - (b * b) / n);
  return d > 0 ? (ab - (a * b) / n) / Math.sqrt(d) : -1;
}

/** O número escrito na casa, ou null quando não há número ou não deu para ler com certeza. */
function lerQuantidade(foto, x, y, digitos) {
  // A casa cai em fração de pixel: tenta os quartos de pixel e fica com a leitura melhor.
  let melhor = null;
  for (const sy of [0, 0.25, 0.5, 0.75]) for (const sx of [0, 0.25, 0.5, 0.75]) {
    const k = foto.height / REF;
    const img = brancura(foto, x + sx * k, y + sy * k);
    const r = decodificar(img, digitos);
    if (r && (!melhor || r.texto.length > melhor.texto.length || (r.texto.length === melhor.texto.length && r.nota > melhor.nota))) melhor = r;
  }
  return melhor && melhor.texto[0] !== '0' && melhor.parou < DUVIDA ? Number(melhor.texto) : null;
}

function decodificar(img, digitos) {
  let texto = '';
  let soma = 0;
  let de = INICIO[0];
  let ate = INICIO[1];
  let linha = null;
  let parou = 0;
  while (texto.length < 5) {
    let m = null;
    for (const d of digitos)
      for (let x0 = de; x0 <= ate; x0++)
        for (let y0 = linha === null ? 0 : linha - 1; y0 <= (linha === null ? 8 : linha + 1); y0++) {
          const s = nota(img, d, x0, y0 + d.dy);
          if (!m || s > m.s) m = { s, d, x0, y0 };
        }
    if (!m || m.s < NOTA_MIN) {
      parou = m?.s ?? 0;
      break;
    }
    texto += m.d.n;
    soma += m.s;
    linha ??= m.y0;
    // O próximo encosta: os moldes levam 1 px de contorno de cada lado.
    de = m.x0 + m.d.w - 3;
    ate = m.x0 + m.d.w + 1;
  }
  return texto ? { texto, nota: soma / texto.length, parou } : null;
}

module.exports = { lerQuantidade, brancura, LARG, ALT, REF };
