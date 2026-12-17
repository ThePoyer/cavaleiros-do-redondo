// As regras e o decisor do templo contra o que o próprio jogo mostrou nos prints dele: casas verdes, tier escrito e energia.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { lerPng } from './png.mjs';

const require = createRequire(import.meta.url);
const { lerTemplo } = require('../main/src/templo/leitor.cjs');
const R = require('../main/src/templo/regras.cjs');
const { decidir } = require('../main/src/templo/decisor.cjs');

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

const NOMES = ['cheio', 'workshop', 'reforcadas', 'energia', 'novo-1.0', 'sacrificio'];
const L = Object.fromEntries(NOMES.map((n) => [n, lerTemplo(lerPng(new URL(`./fixtures/templo/${n}.png`, import.meta.url)))]));
const casa = (i) => `${i % R.N},${Math.floor(i / R.N)}`;
const onde = (leitura, carta) => {
  const t = R.converter(R.tabuleiro(leitura.casas));
  return t.map((_, i) => (R.cabe(t, i, carta) ? casa(i) : '')).filter(Boolean);
};
const verdes = (leitura) => leitura.casas.filter((c) => c.verde).map((c) => `${c.c},${c.l}`);

for (const [nome, sala] of [['cheio', 'commander'], ['workshop', 'golem_works']]) {
  teste(`${nome}: a regra dá exatamente as casas verdes do jogo (${sala})`, () => {
    const carta = L[nome].cartas.find((c) => c.naMao);
    assert.equal(carta?.sala, sala, 'a carta na mão');
    assert.ok(verdes(L[nome]).length, 'o print tem casas verdes');
    assert.deepEqual(onde(L[nome], { sala }), verdes(L[nome]));
  });
}

teste('sem carta na mão, nenhuma sai marcada', () => {
  for (const n of ['energia', 'novo-1.0', 'sacrificio']) assert.equal(L[n].cartas.filter((c) => c.naMao).length, 0, n);
});

// Sala reforçada fica de fora: o reforço sai do próprio número lido, então compará-los não provaria nada.
teste('o tier calculado é o número que o jogo escreve', () => {
  const fora = ['architect_chamber', 'royal_access_chamber', 'currency_vault', 'augments_vault', 'treasure_vault'];
  let conferidas = 0;
  for (const n of NOMES) {
    const t = R.tabuleiro(L[n].casas);
    const { tiers } = R.calcular(t, R.reforcos(t));
    L[n].casas.forEach((c, i) => {
      if (c.tipo !== 'sala' || fora.includes(c.sala) || c.reforcada || c.sala === 'spymaster' || c.sala === 'sacrificial_chamber') return;
      assert.equal(tiers[i], c.tier, `${n}: ${c.sala} (${c.c},${c.l})`);
      conferidas++;
    });
  }
  assert.ok(conferidas > 40, String(conferidas));
  console.log(`  tiers conferidos sem reforço: ${conferidas}`);
});

teste('número verde-água é lido como reforço', () => {
  const r = L.reforcadas.casas.filter((c) => c.reforcada).map((c) => `${c.sala} ${c.c},${c.l}`);
  assert.deepEqual(r, ['sacrificial_chamber 2,7', 'generator 3,7', 'spymaster 6,8']);
});

teste('a energia calculada é a linha vermelha do jogo', () => {
  for (const n of NOMES) {
    const t = R.tabuleiro(L[n].casas);
    const { forca } = R.calcular(t, R.reforcos(t));
    L[n].casas.forEach((c, i) => c.tipo === 'path' && assert.equal(forca[i] > 0, !!c.energia, `${n}: (${c.c},${c.l})`));
  }
});

// Cada jogada do guia tem que caber no templo como ele fica depois das anteriores.
function legal(leitura, guia) {
  const t = R.tabuleiro(leitura.casas);
  const usadas = new Set();
  for (const j of guia.jogadas) {
    const carta = leitura.cartas[j.carta];
    const peca = carta.tipo === 'path' ? { sala: 'path', saidas: carta.portas } : { sala: carta.sala };
    const i = R.id(j.c, j.l);
    assert.ok(!usadas.has(j.carta), 'a mesma carta duas vezes');
    assert.ok(R.cabe(R.converter(t), i, peca), `${j.sala} (${j.c},${j.l}) não cabe`);
    usadas.add(j.carta);
    t[i] = peca;
  }
  assert.equal(usadas.size + guia.fora.length, leitura.cartas.length, 'toda carta está na lista ou fora dela');
}

teste('a mão de 17/12: a jogada é legal casa por casa', () => {
  const g = decidir(L.energia);
  legal(L.energia, g);
  assert.deepEqual(g.jogadas.map((j) => `${j.sala} ${j.c},${j.l}`).sort(), ['alchemy_lab 6,7', 'armoury 6,6', 'thaumaturge 6,8', 'thaumaturge 7,7']);
  assert.deepEqual(g.fora.map((f) => f.motivo), ['path', 'path']);
});

teste('colocada a carta 1 e relido o templo, o resto da jogada não muda', () => {
  let leitura = L.energia;
  const plano = decidir(leitura).jogadas.map((j) => `${j.sala} ${j.c},${j.l}`);
  for (let feitas = 0; feitas < plano.length - 1; feitas++) {
    const j = decidir(leitura).jogadas[0];
    leitura = {
      ...leitura,
      casas: leitura.casas.map((c) => (c.c === j.c && c.l === j.l ? { ...c, tipo: 'sala', sala: j.sala, tier: j.entra } : c)),
      cartas: leitura.cartas.filter((_, k) => k !== j.carta),
    };
    assert.deepEqual(decidir(leitura).jogadas.map((x) => `${x.sala} ${x.c},${x.l}`).sort(), plano.slice(feitas + 1).sort(), `depois de ${feitas + 1}`);
  }
});

teste('toda mão real sai legal', () => {
  for (const n of NOMES) legal(L[n], decidir(L[n]));
});

teste('com carta na mão, casa que já estava aberta só vale se o jogo pintou de verde', () => {
  for (const n of ['cheio', 'workshop']) {
    const k = L[n].cartas.findIndex((c) => c.naMao);
    const j = decidir(L[n]).jogadas.find((x) => x.carta === k);
    // Casa que só abre depois de outra carta entrar não tem como estar verde agora.
    const casaDela = j && `${j.c},${j.l}`;
    if (j && onde(L[n], { sala: L[n].cartas[k].sala }).includes(casaDela)) assert.ok(verdes(L[n]).includes(casaDela), `${n}: ${casaDela}`);
  }
});

teste('sem carta, sem jogada', () => {
  assert.deepEqual(decidir({ ...L.energia, cartas: [] }).jogadas, []);
});

// Montados à mão: nenhum print dele testa estas. Provam o que está escrito em templo/regras.md, não o jogo.
const monta = (pecas) => {
  const t = new Array(81).fill(null);
  for (const [sala, c, l, saidas] of pecas) t[R.id(c, l)] = saidas ? { sala, saidas: [...saidas] } : { sala };
  return t;
};
const corredor = [['path', 4, 8, 'NSLO'], ['path', 4, 7, 'NS']];

teste('Commander não entra colado em Legion Barracks, mesmo encostado em Path', () => {
  assert.equal(R.cabe(monta([...corredor, ['legion_barracks', 6, 7]]), R.id(5, 7), { sala: 'commander' }), false);
  assert.equal(R.cabe(monta(corredor), R.id(5, 7), { sala: 'commander' }), true);
});

teste('Generator só onde um Path aponta para ele', () => {
  assert.equal(R.cabe(monta(corredor), R.id(4, 6), { sala: 'generator' }), true, 'o Path (4,7) tem ponta para o N');
  assert.equal(R.cabe(monta(corredor), R.id(5, 7), { sala: 'generator' }), false, 'não tem ponta para o L');
});

teste('Path novo precisa das duas pontas se encontrando (lado seguro da dúvida)', () => {
  assert.equal(R.cabe(monta(corredor), R.id(4, 6), { sala: 'path', saidas: ['S'] }), true);
  assert.equal(R.cabe(monta(corredor), R.id(4, 6), { sala: 'path', saidas: ['L', 'O'] }), false);
});

teste('uma Sacrificial Chamber por templo', () => {
  assert.equal(R.cabe(monta([...corredor, ['sacrificial_chamber', 3, 7]]), R.id(5, 7), { sala: 'sacrificial_chamber' }), false);
});

console.log(`templo-regras: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
