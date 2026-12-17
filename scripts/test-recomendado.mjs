// Preço recomendado: os quatro itens precificados à mão em 15/12/2026 e os casos que enganam.
import assert from 'node:assert/strict';
import { recomendar, anunciavel } from '../renderer/src/web/price-check/recomendado.ts';

const POR = { chaos: 30, exalted: 197 };
const AGORA = Date.parse('2026-12-15T21:00:00-03:00');
const h = (n) => new Date(AGORA - n * 3600_000).toISOString();
// "1c 10ex 2d" vira anúncios de vendedores diferentes, todos de 5 h atrás.
const lista = (s) => s.split(' ').map((x, i) => {
  const [, n, m] = /^([\d.]+)(c|ex|d)$/.exec(x);
  return { div: Number(n) / { c: POR.chaos, ex: POR.exalted, d: 1 }[m], account: 'v' + i, instant: true, indexed: h(5) };
});
const diz = (v) => `${v.n} ${v.moeda}`;

let erros = 0;
let feitos = 0;
function teste(nome, fn) {
  feitos++;
  try {
    fn();
  } catch (err) {
    erros++;
    console.log(`ERRO: ${nome}\n  ${String(err?.message || err).split('\n').slice(0, 4).join('\n  ')}`);
  }
}

teste('Loath Stone (à mão: 3 chaos)', () => {
  const r = recomendar(lista('1c 10ex 4c 4c 10c 10c 100ex 15c 18c 20c'), POR, AGORA);
  assert.ok(r.recomendado.div * POR.chaos >= 2 && r.recomendado.div * POR.chaos <= 3.5, diz(r.recomendado));
  // 2,4 chaos não se digita: sai em exalted, e a venda rápida acompanha a moeda.
  assert.equal(r.recomendado.moeda, 'exalted');
  assert.ok(Math.abs(r.rapida.div * POR.chaos - 1) < 0.12, diz(r.rapida));
});
teste('Havoc Keep (à mão: 1 divine, com 2 de teto)', () => {
  const r = recomendar(lista('1d 1d 2d 2d 2d 2d 2d 3d 3d 3d'), POR, AGORA);
  assert.ok(r.recomendado.div >= 1.2 && r.recomendado.div <= 1.6, diz(r.recomendado));
  assert.equal(r.recomendado.moeda, 'chaos', 'valor quebrado sai em chaos, que dá para digitar');
  assert.equal(diz(r.rapida), '30 chaos');
  // De 1 a 3 divines entre o 2º e o 8º: o mercado não se decidiu, e a confiança diz isso.
  assert.equal(r.confianca, 'media');
});
teste('Vengeance Shroud (à mão: 1,5 divine)', () => {
  const r = recomendar(lista('30c 40c 2d 2d 3d 3d 3d 3d 4d 4d'), POR, AGORA);
  assert.ok(r.recomendado.div >= 1.4 && r.recomendado.div <= 1.8, diz(r.recomendado));
});
teste('Phoenix Heart (à mão: 3 exalted)', () => {
  const r = recomendar(lista('2ex 3ex 3ex 3ex 3ex 5ex 5ex 5ex 5ex 1c'), POR, AGORA);
  assert.equal(diz(r.recomendado), '3 exalted');
  assert.equal(diz(r.rapida), '2 exalted');
});

teste('o mesmo vendedor com cinco cópias conta uma vez', () => {
  const r = recomendar([...lista('1c 1c 1c 1c 1c').map((a) => ({ ...a, account: 'loja' })), ...lista('10c 12c 12c')], POR, AGORA);
  assert.equal(r.vendedores, 4);
  assert.ok(r.recomendado.div * POR.chaos > 9, diz(r.recomendado));
});
teste('erro de digitação recém-anunciado não puxa a venda rápida', () => {
  const a = lista('1ex 20c 22c 22c 25c');
  a[0].indexed = h(0.02);
  const r = recomendar(a, POR, AGORA);
  assert.equal(r.iscaIgnorada, true);
  assert.equal(diz(r.rapida), '20 chaos');
  // Parado ali há horas, é preço de verdade.
  a[0].indexed = h(6);
  assert.equal(recomendar(a, POR, AGORA).iscaIgnorada, false);
});
teste('vendido, o próprio anúncio e moeda sem cotação ficam fora', () => {
  const a = lista('1c 1c 10c 10c 10c');
  a[0].gone = true;
  a[1].mine = true;
  const r = recomendar([...a, { div: null, account: 'x', instant: true }], POR, AGORA);
  assert.equal(r.vendedores, 3);
  assert.equal(diz(r.recomendado), '10 chaos');
});
teste('muita gente no mesmo preço: confiança alta', () => {
  assert.equal(recomendar(lista('9c 10c 10c 10c 11c 12c 12c 12c 14c 15c'), POR, AGORA).confianca, 'alta');
});
teste('poucos vendedores: número sai, confiança baixa', () => {
  assert.equal(recomendar([], POR, AGORA), null);
  const um = recomendar(lista('5d'), POR, AGORA);
  assert.equal(diz(um.recomendado), '5 divine');
  assert.equal(um.confianca, 'baixa');
  assert.equal(recomendar(lista('4d 6d'), POR, AGORA).confianca, 'baixa');
});
teste('mais baratos parados há dias: avisa', () => {
  const a = lista('10c 10c 11c 12c').map((x) => ({ ...x, indexed: h(75) }));
  assert.equal(recomendar(a, POR, AGORA).parados, 3);
  a[2].indexed = h(1);
  assert.equal(recomendar(a, POR, AGORA).parados, 0);
});
teste('rápida nunca passa do recomendado, paciência nunca fica abaixo', () => {
  for (const s of ['1c 9c 10c', '3d 3d 3d 3d', '1ex 1ex 1ex 2ex', '1d 5d 40d 60d', '7c', '2d 2d']) {
    const r = recomendar(lista(s), POR, AGORA);
    assert.ok(r.rapida.div <= r.recomendado.div * 1.13, s);
    assert.ok(r.paciencia.div >= r.recomendado.div * 0.88, s);
  }
});
teste('valor anunciável é inteiro e não distorce mais que 12%, menos no piso de 1 exalted', () => {
  for (let div = 0.006; div < 300; div *= 1.07) {
    const v = anunciavel(div, POR);
    assert.ok(Number.isInteger(v.n) && v.n >= 1);
    if (div * POR.exalted >= 4.2) assert.ok(Math.abs(v.div - div) / div <= 0.121, `${div.toFixed(3)} div virou ${diz(v)}`);
  }
  assert.equal(diz(anunciavel(2.05, POR)), '2 divine');
  assert.equal(diz(anunciavel(0.0001, POR)), '1 exalted');
});
teste('lixo: avisa que não vale 1 exalted', () => {
  assert.equal(recomendar([{ div: 0.002, account: 'a', instant: true }, { div: 0.002, account: 'b', instant: true }, { div: 0.003, account: 'c', instant: true }], POR, AGORA).quaseNada, true);
});
teste('sem cotação do dia, ainda sai em divine', () => {
  assert.equal(diz(recomendar(lista('2d 2d 2d'), {}, AGORA).recomendado), '2 divine');
});

console.log(`recomendado: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
