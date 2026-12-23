// O preço na tela contra prints dele de 23/12/2026. Os do ritual vão no repositório (só a janela Favours, o resto em preto); os do baú ficam em
// tools/teste/precos-tela, fora do app publicado, e sem eles essa parte é pulada.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { lerPng } from './png.mjs';

const require = createRequire(import.meta.url);
const { lerRitual, lerMoedas, mouseEmItem, lugarDaGrade } = require('../main/src/precos/telas.cjs');
const { montar, escrever, corteDasMoedas } = require('../main/src/precos/valores.cjs');
const m = require('../main/src/precos/arquivos.cjs').carregar();
const print = (n) => lerPng(new URL(`./fixtures/${n}.png`, import.meta.url));
const nomes = (casas) => casas.filter((k) => k.itens).map((k) => k.itens.map((i) => i[2]).join('/')).sort();

let feitos = 0;
let erros = 0;
function teste(nome, fn) {
  feitos++;
  try {
    fn();
  } catch (e) {
    erros++;
    console.log(`ERRO: ${nome}\n  ${String(e?.message || e).split('\n').slice(0, 14).join('\n  ')}`);
  }
}

const RITUAL = ["Atsak's Sight", 'Blackgleam', 'Feathered Fortress', 'Omen of Dextral Exaltation', 'Rearguard', 'Sanguine Diviner', 'The Dark Defiler'];
const ritual = print('precos/ritual');

teste('ritual: os seis uniques e o Omen, cada um no lugar e no tamanho dele', () => {
  const r = lerRitual(ritual, m);
  assert.deepEqual(nomes(r.blocos[0].casas), RITUAL);
  const g = lugarDaGrade('ritual', ritual.width, ritual.height);
  const escudo = r.blocos[0].casas.find((k) => k.itens[0][2] === 'Feathered Fortress');
  assert.deepEqual([escudo.x - g.x, escudo.y - g.y, escudo.w, escudo.h].map((v) => Math.round(v / g.casa)), [3, 3, 2, 3]);
});

teste('ritual com moedas: a waystone XV e o amuleto sem preço não viram outra coisa; Regal sai do tipo certo', () => {
  const c = lerRitual(print('precos/ritual-moedas'), m).blocos[0].casas;
  assert.deepEqual(nomes(c), [...RITUAL, 'Divine Orb', "Gemcutter's Prism", 'Greater Essence of Ruin', 'Greater Essence of the Body', 'Omen of Amelioration', 'Orb of Alchemy', 'Preserved Jawbone', 'Regal Orb', 'Vaal Orb'].sort());
  assert.equal(c.find((k) => k.itens?.[0][2] === 'Orb of Alchemy').qtd, 2);
});

teste('ritual cheio: o anel que tapa a cantoneira e o cinto adiado, que aparece cinza, também saem; o quarterstaff tem a arte de 1 casa no meio de 2', () => {
  // As etiquetas do próprio overlay estavam na tela deste print e tapam os dois Omens e o amuleto: eles não contam aqui.
  const c = lerRitual(print('precos/ritual-cheio'), m).blocos[0].casas;
  assert.deepEqual(nomes(c), ['Chober Chaber', "Solerai's Radiance", 'The Blood Thorn', 'The Three Dragons', "Ventor's Gamble"]);
  assert.ok(!c.some((k) => k.duvida));
});

teste('tela 16:9 (a dos amigos dele): a grade anda junto com o meio da tela', () => {
  const w = 1918;
  const x0 = (ritual.width - w - 1) / 2;
  const data = new Uint8Array(w * ritual.height * 4);
  for (let y = 0; y < ritual.height; y++) data.set(ritual.data.subarray((y * ritual.width + x0) * 4, (y * ritual.width + x0 + w) * 4), y * w * 4);
  assert.deepEqual(nomes(lerRitual({ width: w, height: ritual.height, data }, m).blocos[0].casas), RITUAL);
});

teste('sem a janela aberta não há leitura', () => {
  for (const n of ['templo/cheio', 'templo/energia']) {
    assert.equal(lerRitual(print(n), m).blocos.length, 0, n);
    assert.equal(lerMoedas(print(n), m).blocos.length, 0, n);
  }
  assert.equal(lerMoedas(ritual, m).blocos.length, 0, 'a tecla das moedas não lê o ritual');
});

teste('mouse em cima de item impede a leitura; em casa vazia, não', () => {
  const r = lerRitual(ritual, m);
  const g = lugarDaGrade('ritual', ritual.width, ritual.height);
  const em = (c, l) => mouseEmItem(ritual, r.blocos, g.x + (c + 0.5) * g.casa, g.y + (l + 0.5) * g.casa);
  assert.deepEqual([em(0, 0), em(1, 2), em(0, 8), em(8, 8)], [true, true, true, false]);
});

// --- baú -------------------------------------------------------------------------------------------------
const dir = path.resolve(import.meta.dirname, '../../tools/teste/precos-tela');
if (fs.existsSync(path.join(dir, 'quantidades.json'))) {
  const anotado = JSON.parse(fs.readFileSync(path.join(dir, 'quantidades.json'), 'utf8'));
  // Duas pilhas ficam sem número (figura encostada nele): tem que sair "não li", nunca um número errado.
  const semNumero = new Set(['diluted-liquid-greed', 'expedition-logbook']);
  for (const [p, { aba, itens }] of Object.entries(anotado))
    teste(`baú, aba ${p}: cada pilha com o nome e a quantidade contados no olho`, () => {
      const f = lerPng(path.join(dir, `bau-${p}.png`));
      const b = lerMoedas(f, m).blocos;
      assert.deepEqual(b.map((x) => x.qual), ['bau', 'inventario']);
      assert.equal(b[0].aba, aba);
      const lido = Object.fromEntries(b[0].casas.filter((k) => k.itens && !k.nota).map((k) => [k.itens[0][1], k.qtd]));
      // O logbook quase cobre o fundo da casa: pode ficar de fora.
      for (const [id, q] of Object.entries(itens)) assert.ok(lido[id] === q || (semNumero.has(id) && !lido[id]), `${id}: ${q}, li ${lido[id]}`);
      for (const id of Object.keys(lido)) assert.ok(id in itens, `${id} não está na aba`);
      assert.deepEqual(nomes(b[1].casas), ['Omen of Amelioration']);
    });
  teste('baú comum: roupa com runa encaixada não vira runa', () => {
    const b = lerMoedas(lerPng(path.join(dir, 'bau-comum.png')), m).blocos;
    assert.deepEqual(b.map((x) => [x.qual, x.aba]), [['bau', undefined], ['inventario', undefined]]);
    assert.deepEqual(nomes(b[0].casas), []);
  });
}

// --- preço -----------------------------------------------------------------------------------------------
teste('preço escrito: divine a partir de meio, exalted abaixo', () => {
  assert.deepEqual([escrever(2.41, 296.9), escrever(377, 296.9), escrever(0.0305, 296.9), escrever(0.001, 296.9)], ['2.4 div', '377 div', '9.1 ex', '<1 ex']);
  assert.equal(escrever(0.03, undefined), '0.03 div', 'sem câmbio não inventa exalted');
});

const item = (id, extra = {}) => ({ x: 0, y: 0, lado: 50, itens: [['T', id, id]], qtd: 1, ...extra });
const cota = (v) => (_t, id) => v[id];

teste('ritual: o preço em cada item, e a dica na faixa com contorno só no item dela', () => {
  const v = { barato: { value: 0.02 }, bom: { value: 0.9 }, Mageblood: { value: 377 }, forjado: { value: 0.02, mais: true } };
  const topo = { tributo: 2389, rerolls: 1, rei: true };
  const pobre = montar({ qual: 'ritual', casas: [item('barato'), item('bom'), item('forjado')], topo }, cota(v), 300, 1000);
  assert.deepEqual([pobre.titulo, pobre.casas.map((c) => c.preco), pobre.casas.some((c) => c.pega)], ['Suggestion: reroll', ['6 ex', '0.9 div', '6 ex+'], false]);
  const rico = montar({ qual: 'ritual', casas: [item('barato'), item('Mageblood', { w: 100, h: 50 })], topo }, cota(v), 300, 1000);
  assert.deepEqual([rico.titulo, rico.casas.map((c) => c.pega)], ['Suggestion: take or defer Mageblood', [false, true]]);
  assert.deepEqual([rico.casas[1].w, rico.casas[1].h], [0.1, 0.05]);
  assert.equal(montar({ qual: 'ritual', casas: [], topo }, cota(v), 300, 1000).titulo, 'Suggestion: reroll', 'página vazia também tem dica');
});

teste('baú: soma as pilhas, diz as que mais valem e avisa quando não leu a quantidade; nada de contorno', () => {
  const v = { Chaos: { value: 0.04 }, Divine: { value: 1 }, Etcher: { value: 0.001 } };
  const b = montar({ qual: 'bau', aba: 'currency1', casas: [item('Chaos', { qtd: 200 }), item('Divine', { qtd: 2 }), item('Etcher', { qtd: null }), { x: 0, y: 0, lado: 50, itens: null, duvida: true }, item('sem cotação')] }, cota(v), 300, 1000);
  assert.equal(b.titulo, 'Currency: 10 div in total');
  assert.deepEqual(b.sub, ['Worth most: 200 Chaos 8 div, 2 Divine 2 div, Etcher <1 ex', 'Could not read one stack size: counted 1', '1 with "?": price check to be sure']);
  assert.ok(!b.casas.some((c) => c.pega));
  assert.equal(b.casas.length, 4);
});

teste('moedas: abaixo do mínimo some a etiqueta, no segundo valor ganha contorno, e a soma conta tudo', () => {
  // 1 div = 25 chaos = 300 ex. O Chaos Orb vem um triz abaixo do câmbio e ainda conta como 1.
  const v = { Exalted: { value: 1 / 300 }, Chaos: { value: 0.0393 }, meio: { value: 0.2 }, Divine: { value: 1 }, ii: { value: 0.01 }, iii: { value: 0.3 } };
  const casas = () => [item('Exalted', { qtd: 300 }), item('Chaos'), item('meio'), item('Divine'), { x: 0, y: 0, lado: 50, itens: null, duvida: true }, item('ii', { itens: [['T', 'ii', 'ii'], ['T', 'iii', 'iii']] })];
  const ver = (moedas, chaos = 25, qual = 'bau') => montar({ qual, casas: casas(), topo: { tributo: 0, rerolls: 0, rei: true } }, cota(v), 300, 1000, corteDasMoedas(moedas, chaos));
  const b = ver({ mostrar: 1, contorno: 10 });
  assert.deepEqual(b.casas.map((c) => [c.preco, c.pega]), [['12 ex', false], ['60 ex', false], ['1 div', true], ['', false], ['3 to 90 ex', false]]);
  assert.equal(b.titulo, 'Stash: 2.2 div in total');
  assert.ok(b.sub.includes('1 without a label, under 1 chaos (12 ex) each'), b.sub.join(' | '));
  assert.equal(ver({ mostrar: 0, contorno: 0 }).casas.length, 6, '0 mostra tudo');
  assert.ok(!ver({ mostrar: 0, contorno: 0 }).casas.some((c) => c.pega), '0 tira o contorno');
  assert.deepEqual(ver({ mostrar: 50, contorno: 5 }).casas.map((c) => c.preco), ['60 ex', '1 div', ''], 'o que ganha contorno aparece mesmo abaixo do mínimo');
  assert.ok(ver({ mostrar: 0.05, contorno: 10 }).casas.length === 6, 'começo de liga: valor quebrado');
  const semCambio = ver({ mostrar: 1, contorno: 10 }, null);
  assert.deepEqual([semCambio.casas.length, semCambio.casas.some((c) => c.pega)], [6, false], 'sem o câmbio do chaos, mostra tudo');
  assert.equal(ver({ mostrar: 50, contorno: 1 }, 25, 'ritual').casas.length, 6, 'o ritual não usa este corte');
});

console.log(`preço na tela: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
