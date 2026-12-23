// O guia do ritual: ler o tributo, os rerolls, o botão do rei e o selo de adiado em prints reais, e a dica que sai disso.
// Os dígitos do tributo foram aprendidos na vida, no escudo e no ouro do jogo; nenhum destes números entrou nos moldes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { lerPng } from './png.mjs';

const require = createRequire(import.meta.url);
const { lerTributo, lerRerolls, temRei, recorte, pedacos, digito } = require('../main/src/precos/tributo.cjs');
const { lerSelo } = require('../main/src/precos/selo.cjs');
const { lerRitual } = require('../main/src/precos/telas.cjs');
const { sugerir, CUSTO } = require('../main/src/precos/guia-ritual.cjs');
const { escrever } = require('../main/src/precos/valores.cjs');
const m = require('../main/src/precos/arquivos.cjs').carregar();
const print = (n) => lerPng(new URL(`./fixtures/precos/${n}.png`, import.meta.url));
const fora = path.resolve(import.meta.dirname, '../../tools/teste/precos-tela/tributo');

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

const topo = (f) => [lerTributo(f, m.digitosTributo), lerRerolls(f, m.digitos), temRei(f)];
const bgra = (f) => {
  const data = Uint8Array.from(f.data);
  for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
  return { ...f, data, bgra: true };
};

// --- leitura ---------------------------------------------------------------------------------------------
teste('tributo, rerolls e botão do rei nos dois prints dele, e com as cores na ordem da captura', () => {
  for (const [n, certo] of [['topo-2389', [2389, 1, true]], ['topo-2358', [2358, 1, true]]]) {
    assert.deepEqual(topo(print(n)), certo, n);
    assert.deepEqual(topo(bgra(print(n))), certo, n + ' bgra');
  }
});

teste('sem a janela inteira na foto, "não li": nunca um número inventado', () => {
  for (const n of ['ritual', 'ritual-moedas', 'ritual-cheio']) assert.equal(lerTributo(print(n), m.digitosTributo), null, n);
});

teste('dígito tapado: o número todo vira "não li"', () => {
  const f = print('topo-2389');
  // Um borrão claro em cima de cada dígito, um por vez.
  for (const x of [899, 917, 930, 943]) {
    const data = Uint8Array.from(f.data);
    for (let y = 218; y < 240; y++) for (let k = x; k < x + 11; k++) data.fill(170, (y * f.width + k) * 4, (y * f.width + k) * 4 + 3);
    assert.equal(lerTributo({ ...f, data }, m.digitosTributo), null, `x ${x}`);
  }
  // E o primeiro apagado.
  const data = Uint8Array.from(f.data);
  for (let y = 210; y < 245; y++) data.fill(0, (y * f.width + 897) * 4, (y * f.width + 911) * 4);
  assert.equal(lerTributo({ ...f, data }, m.digitosTributo), null, 'sem o primeiro dígito');
});

teste('selo de adiado: dourado nos três Omens pagos, cinza no cinto, nenhum no resto', () => {
  const f = print('adiados-4k');
  const casa = 105.4;
  assert.deepEqual([0, 1, 2, 3, 4].map((l) => lerSelo(f, 10 + casa, 10 + (l + 1) * casa, casa)), ['dourado', 'dourado', 'dourado', null, null]);
  const selos = (n) => lerRitual(print(n), m).blocos[0].casas.filter((k) => k.selo).map((k) => [k.itens?.[0][2], k.selo]);
  assert.deepEqual(selos('ritual-cheio'), [["Solerai's Radiance", 'cinza']]);
  assert.deepEqual([selos('ritual'), selos('ritual-moedas')], [[], []]);
});

if (fs.existsSync(path.join(fora, 'textos.json'))) {
  teste('print de vídeo em 1600x900, com vírgula no milhar: cinco dígitos, dado em 4 e em 0, mapa do Rite sem o rei', () => {
    const f = (n) => lerPng(path.join(fora, n));
    assert.deepEqual(topo(f('topo-10254.png')), [10254, 4, false]);
    assert.deepEqual(topo(f('topo-2508.png')), [2508, 0, false]);
  });
  const { gerar } = await import(new URL('../../tools/precos/gerar_digitos_tributo.mjs', import.meta.url));
  teste('cada dígito se lê com moldes tirados de outros prints, o 6 e o 7 inclusive', () => {
    const textos = JSON.parse(fs.readFileSync(path.join(fora, 'textos.json'), 'utf8'));
    const vistos = new Set();
    for (const { arquivo, texto, claro } of textos) {
      const f = lerPng(path.join(fora, arquivo));
      const img = recorte(f, 0, 0, f.width, f.height);
      let p = [];
      for (let c = claro; c <= 210 && p.length !== texto.length; c += 5) p = pedacos(img, c).filter((b) => b.n >= 2);
      if (p.length !== texto.length) continue;
      const moldes = gerar(arquivo);
      [...texto].forEach((n, i) => {
        if (!/\d/.test(n)) return;
        assert.equal(digito(img, p[i], moldes).n, n, `${arquivo} "${texto}" posição ${i}`);
        vistos.add(n);
      });
    }
    assert.equal(vistos.size, 10);
  });
}

// --- dica ------------------------------------------------------------------------------------------------
const preco = (v) => escrever(v, 300);
const i = (nome, total, selo = null, qtd = 1) => ({ nome, total, selo, qtd });
const dica = (itens, resto = {}) => sugerir({ itens, tributo: 2400, rerolls: 1, rei: true, ...resto }, preco);
const W = i('Omen of Whittling', 3.7);
const A = i('Omen of Sinistral Annulment', 5.4);
const lixo = i('Omen of Refreshment', 0.0017);

teste('omen bom que o tributo não paga: adia, e depois rerola', () => {
  const d = dica([lixo, W]);
  assert.deepEqual([d.titulo, d.alvo], ['Suggestion: defer Omen of Whittling', W]);
  assert.deepEqual(d.sub, ['Worth 3.7 div. Costs about 3,500 to 6,500 tribute, or 530 to 970 to defer', 'Then reroll if you have 1,000 left']);
});

teste('o mesmo omen com tributo de sobra: pega; no meio da faixa, pega ou adia', () => {
  assert.equal(dica([W], { tributo: 6450 }).titulo, 'Suggestion: take Omen of Whittling');
  assert.equal(dica([W], { tributo: 6449 }).titulo, 'Suggestion: take or defer Omen of Whittling');
  assert.equal(dica([W], { tributo: 3499 }).titulo, 'Suggestion: defer Omen of Whittling');
  assert.equal(dica([W], { tributo: null }).titulo, 'Suggestion: take or defer Omen of Whittling');
});

teste('unique bom não tem custo conhecido: pega ou adia', () => {
  const d = dica([i('Mageblood', 377)], { rerolls: 0 });
  assert.deepEqual([d.titulo, d.sub], ['Suggestion: take or defer Mageblood', ['Worth 377 div. If your tribute falls short, defer it', 'Then offer the rest to the King']]);
});

teste('selo dourado passa na frente do mais caro; selo cinza não é dica, só lembrete', () => {
  const d = dica([A, { ...W, selo: 'dourado' }]);
  assert.equal(d.titulo, 'Suggestion: take Omen of Whittling');
  assert.equal(d.sub[1], 'Then defer Omen of Sinistral Annulment and reroll if you have 1,000 left');
  const c = dica([{ ...W, selo: 'cinza' }]);
  assert.deepEqual([c.titulo, c.alvo], ['Suggestion: reroll', null]);
  assert.match(c.sub[1], /Whittling \(3\.7 div\): defer it again/);
});

teste('nada de bom: rerola com 1.000 ou mais e o dado acima de zero; senão, rei', () => {
  assert.deepEqual([dica([lixo]).titulo, dica([lixo]).sub[0]], ['Suggestion: reroll', 'Nothing worth 1 div or more here. Leaves you about 1,400 tribute']);
  assert.equal(dica([lixo], { tributo: 1000 }).titulo, 'Suggestion: reroll');
  assert.equal(dica([lixo], { tributo: 999 }).titulo, 'Suggestion: offer your tribute to the King');
  assert.match(dica([lixo], { tributo: 999 }).sub[0], /you have 999\. If yours is cheaper, reroll first/);
  assert.deepEqual([dica([lixo], { rerolls: 0 }).titulo, dica([lixo], { rerolls: 0 }).sub], ['Suggestion: offer your tribute to the King', ['No rerolls left']]);
  assert.equal(dica([], { rerolls: null }).titulo, 'Suggestion: reroll, if you still can');
  assert.match(dica([], { tributo: null }).sub[0], /Could not read your tribute/);
});

teste('antes do rei, a sobra compra o barato que rende: cabe no tributo e nunca mais de dois', () => {
  const baratos = [i('Omen of Greater Exaltation', 0.016), i('Omen of Resurgence', 0.016), i('Omen of the Ancients', 0.055), lixo];
  assert.deepEqual(dica(baratos, { rerolls: 0 }).sub[1], 'First, take Omen of the Ancients (17 ex) and Omen of Greater Exaltation (4.8 ex)');
  assert.equal(dica(baratos, { rerolls: 0, tributo: 300 }).sub[1], 'First, take Omen of the Ancients (17 ex)');
  assert.equal(dica(baratos, { rerolls: 0, tributo: null }).sub[1], undefined, 'sem saber o tributo não diz que cabe');
  assert.match(dica([i("Solerai's Radiance", 0.15)], { rerolls: 0 }).sub[1], /Solerai's Radiance \(45 ex\) if it fits/);
});

teste('mapa do Rite, sem o botão do rei: nunca manda pro rei', () => {
  for (const itens of [[], [lixo], [W], [i('Omen of the Ancients', 0.055)]])
    for (const rerolls of [0, 1]) for (const tributo of [0, 500, 9000]) {
      const d = dica(itens, { rerolls, tributo, rei: false });
      assert.ok(!/to the King/.test(d.titulo + d.sub.join()), JSON.stringify(d));
    }
  assert.equal(dica([i('Omen of the Ancients', 0.055)], { rerolls: 0, rei: false }).titulo, 'Suggestion: spend the rest on Omen of the Ancients');
});

teste('a faixa nunca passa de três linhas embaixo do título', () => {
  const tudo = [A, { ...W, selo: 'dourado' }, i('Mageblood', 377), i("Solerai's Radiance", 2.4, 'cinza'), i('Omen of the Ancients', 0.055), i("Ventor's Gamble", 0.12), i('Omen of Greater Exaltation', 0.016)];
  for (const itens of [tudo, tudo.slice(3)]) for (const rei of [true, false]) for (const rerolls of [0, 1, null]) for (const tributo of [null, 0, 900, 2400, 30000])
    assert.ok(sugerir({ itens, tributo, rerolls, rei, duvidas: 2 }, preco).sub.length <= 3);
});

teste('item com "?" avisa antes de rerolar', () => {
  assert.match(dica([], { duvidas: 1 }).sub.at(-1), /"\?": check its price first/);
});

teste('os nomes da tabela de custo existem no poe.ninja', () => {
  const nomes = new Set(require('../main/src/precos/moldes.json').moldes.flatMap((z) => z.itens.map((t) => t[2])));
  for (const n of CUSTO.keys()) assert.ok(nomes.has(n), n);
});

console.log(`guia do ritual: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
