'use strict';
// O selo redondo que o jogo põe embaixo à direita do item adiado no ritual: dourado quando o tributo já paga, cinza quando ainda não.
// Só conta, sem Electron.

const N = 9;
/** Lado do selo e distância dele às bordas do item, em partes da casa. */
const LADO = 0.36;
const DIREITA = 0.02;
const BAIXO = 0.03;
/** Medido em 23/12/2026: três selos dourados e um cinza deram 0,89 ou mais; o resto das grades e do baú, 0,75 no máximo. */
const NOTA_MIN = 0.82;
/** O dourado tem cor (diferença entre o canal mais forte e o mais fraco); o cinza, quase nenhuma. */
const COR_MIN = 40;
const AMOSTRAS = 27;
const FINO = [-0.06, -0.04, -0.02, 0, 0.02, 0.04, 0.06];
const MOLDE = Float32Array.from([-0.1399, -0.0846, 0.1118, 0.1259, 0.0037, -0.1625, -0.0642, -0.0779, -0.1817, -0.0289, 0.0215, 0.1337, 0.0044, 0.1507, 0.1493, -0.0639, -0.0991, -0.187, 0.1257, 0.2107, 0.0519, 0.1474, 0.0648, 0.0908, 0.0919, -0.1341, -0.1904, 0.0406, 0.1237, 0.1469, 0.0149, 0.1125, 0.0853, 0.0682, -0.1412, -0.1909, -0.0212, 0.1601, 0.0561, 0.0711, 0.0304, 0.1287, 0.016, -0.1134, -0.1923, 0.0134, 0.1036, 0.0039, 0.106, 0.0046, 0.1192, 0.0491, -0.1295, -0.1936, 0.0794, 0.053, 0.0163, 0.1879, -0.0558, 0.1062, 0.0693, -0.1285, -0.1917, -0.0683, 0.1124, -0.0481, 0.1455, -0.0354, 0.13, -0.0883, -0.0864, -0.188, 0.0046, -0.0197, -0.047, -0.006, -0.0361, -0.0855, -0.0726, -0.107, -0.1823]);

/** O canto da foto em N x N blocos: o brilho com média zero e soma dos quadrados 1, e a cor dos pontos claros. */
function olhar({ data, width, height }, x, y, lado) {
  if (x < 0 || y < 0 || x + lado > width || y + lado > height) return null;
  const v = new Float32Array(N * N);
  const n = new Float32Array(N * N);
  let cor = 0;
  let claros = 0;
  for (let j = 0; j < AMOSTRAS; j++)
    for (let i = 0; i < AMOSTRAS; i++) {
      const px = Math.min(width - 1, Math.floor(x + ((i + 0.5) * lado) / AMOSTRAS));
      const py = Math.min(height - 1, Math.floor(y + ((j + 0.5) * lado) / AMOSTRAS));
      const k = (py * width + px) * 4;
      const forte = Math.max(data[k], data[k + 1], data[k + 2]);
      const q = (((j * N) / AMOSTRAS) | 0) * N + (((i * N) / AMOSTRAS) | 0);
      v[q] += forte;
      n[q]++;
      if (forte > 90) (cor += forte - Math.min(data[k], data[k + 1], data[k + 2])), claros++;
    }
  let media = 0;
  for (let q = 0; q < v.length; q++) media += (v[q] /= n[q]) / v.length;
  let s = 0;
  for (let q = 0; q < v.length; q++) s += (v[q] -= media) ** 2;
  const tam = Math.sqrt(s) || 1;
  return { v: v.map((z) => z / tam), cor: claros ? cor / claros : 0 };
}

/** O selo no canto de baixo à direita de um item que termina em (x2, y2): 'dourado', 'cinza' ou null. */
function lerSelo(foto, x2, y2, casa) {
  let nota = -1;
  let cor = 0;
  for (const dy of FINO)
    for (const dx of FINO) {
      const r = olhar(foto, x2 - (LADO + DIREITA - dx) * casa, y2 - (LADO + BAIXO - dy) * casa, LADO * casa);
      if (!r) continue;
      let s = 0;
      for (let i = 0; i < MOLDE.length; i++) s += r.v[i] * MOLDE[i];
      if (s > nota) (nota = s), (cor = r.cor);
    }
  return nota >= NOTA_MIN ? (cor >= COR_MIN ? 'dourado' : 'cinza') : null;
}

module.exports = { lerSelo };
