// Leitor mínimo de PNG (8 bits, RGB ou RGBA, sem entrelaçar), para os testes lerem um print sem dependência.
import fs from 'node:fs';
import zlib from 'node:zlib';
export function lerPng(arquivo) {
  const b = fs.readFileSync(arquivo);
  let p = 8, width = 0, height = 0, ch = 0;
  const idat = [];
  while (p < b.length) {
    const n = b.readUInt32BE(p), tipo = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n);
    if (tipo === 'IHDR') {
      width = d.readUInt32BE(0); height = d.readUInt32BE(4); ch = { 2: 3, 6: 4 }[d[9]];
      if (d[8] !== 8 || !ch || d[12]) throw new Error('PNG fora do formato: ' + arquivo);
    } else if (tipo === 'IDAT') idat.push(d);
    p += n + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), l = width * ch, cur = Buffer.alloc(l * height), data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (l + 1)], o = y * (l + 1) + 1, q = y * l;
    for (let x = 0; x < l; x++) {
      const A = x >= ch ? cur[q + x - ch] : 0, B = y ? cur[q + x - l] : 0, C = y && x >= ch ? cur[q + x - l - ch] : 0;
      const e = Math.abs(B - C), g = Math.abs(A - C), h = Math.abs(A + B - 2 * C);
      cur[q + x] = raw[o + x] + [0, A, B, (A + B) >> 1, e <= g && e <= h ? A : g <= h ? B : C][f];
    }
    for (let x = 0; x < width; x++) { const i = (y * width + x) * 4, j = q + x * ch; data[i] = cur[j]; data[i + 1] = cur[j + 1]; data[i + 2] = cur[j + 2]; data[i + 3] = 255; }
  }
  return { width, height, data };
}
