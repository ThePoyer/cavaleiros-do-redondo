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

/** A peça da jogada: a carta, ou a sala do medalhão (Uromoti's). */
const pecaDa = (leitura, j) => {
  if (j.medalhao !== undefined) return { sala: leitura.medalhoes[j.medalhao].sala };
  const carta = leitura.cartas[j.carta];
  return carta.tipo === 'path' ? { sala: 'path', saidas: carta.portas } : { sala: carta.sala };
};

// Cada jogada do guia tem que caber no templo como ele fica depois das anteriores.
function legal(leitura, guia) {
  const t = R.tabuleiro(leitura.casas);
  const usadas = new Set();
  const medalhoes = new Set();
  for (const j of guia.jogadas) {
    const peca = pecaDa(leitura, j);
    const i = R.id(j.c, j.l);
    if (j.medalhao !== undefined) {
      assert.equal(j.carta, -1, 'sala de medalhão não aponta carta');
      assert.equal(leitura.medalhoes[j.medalhao].medalhao, 'uromoti', 'só o Uromoti\'s vira sala');
      assert.ok(!medalhoes.has(j.medalhao), 'o mesmo medalhão duas vezes');
      medalhoes.add(j.medalhao);
    } else {
      assert.ok(!usadas.has(j.carta), 'a mesma carta duas vezes');
      usadas.add(j.carta);
    }
    assert.ok(R.cabe(R.converter(t), i, peca), `${j.sala} (${j.c},${j.l}) não cabe`);
    t[i] = peca;
  }
  assert.equal(usadas.size + guia.fora.length, leitura.cartas.length, 'toda carta está na lista ou fora dela');
  // Todo medalhão tem destino: virou sala ou tem uso (agora, opcional ou guardar).
  assert.equal(medalhoes.size + (guia.usos?.length ?? 0), (leitura.medalhoes ?? []).length, 'todo medalhão tem destino');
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

// Os dois prints com medalhão de sala e o console do Architect com 6 de 6 entram aqui, não nos testes de tier e energia.
for (const n of ['medalhoes', 'restritas']) L[n] = lerTemplo(lerPng(new URL(`./fixtures/templo/${n}.png`, import.meta.url)));

teste('toda mão real sai legal', () => {
  for (const n of [...NOMES, 'medalhoes', 'restritas']) for (const objetivo of ['farm', 'atziri']) legal(L[n], decidir(L[n], objetivo));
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

teste('Legion Barracks não segura Commander: sozinha não serve de apoio, mas com Path do lado ele entra', () => {
  // 08/10: recusado em casa só com Legion do lado. 18/12: verde em casa com Legion e Garrison do lado.
  assert.equal(R.cabe(monta([['legion_barracks', 6, 7]]), R.id(5, 7), { sala: 'commander' }), false);
  assert.equal(R.cabe(monta([...corredor, ['legion_barracks', 6, 7]]), R.id(5, 7), { sala: 'commander' }), true);
});

teste('Generator só onde um Path aponta para ele', () => {
  assert.equal(R.cabe(monta(corredor), R.id(4, 6), { sala: 'generator' }), true, 'o Path (4,7) tem ponta para o N');
  assert.equal(R.cabe(monta(corredor), R.id(5, 7), { sala: 'generator' }), false, 'não tem ponta para o L');
});

// Até 22/12 a regra era "basta a ponta da carta". O jogo recusou a carta contra o lado fechado do corredor (ver "Ponta do corredor").
teste('Path novo: a ponta da carta precisa encontrar a ponta do corredor', () => {
  assert.equal(R.cabe(monta(corredor), R.id(5, 7), { sala: 'path', saidas: ['O'] }), false, 'o (4,7) é fechado para o L');
  assert.equal(R.cabe(monta(corredor), R.id(4, 6), { sala: 'path', saidas: ['S'] }), true, 'o (4,7) tem ponta para o N');
  assert.equal(R.cabe(monta(corredor), R.id(4, 6), { sala: 'path', saidas: ['L', 'O'] }), false);
});

teste('uma Sacrificial Chamber por templo', () => {
  assert.equal(R.cabe(monta([...corredor, ['sacrificial_chamber', 3, 7]]), R.id(5, 7), { sala: 'sacrificial_chamber' }), false);
});

// Objetivo Atziri (templo/caminho.cjs): quanto falta para chegar.
const C = require('../main/src/templo/caminho.cjs');
const depois = (leitura, guia) => {
  const t = R.tabuleiro(leitura.casas);
  for (const j of guia.jogadas) t[R.id(j.c, j.l)] = pecaDa(leitura, j);
  return t;
};

teste('Atziri sem chave: a jogada encurta o caminho até o Architect', () => {
  const g = decidir(L.energia, 'atziri');
  legal(L.energia, g);
  assert.equal(g.run.etapa, 'architect');
  assert.ok(C.situacao(depois(L.energia, g)).falta < C.situacao(R.tabuleiro(L.energia.casas)).falta);
});

// Força bruta em 17/12: nenhuma colocação da mão deste print encurta o caminho principal. O que dá é encurtar o caminho só de Path.
teste('templo novo: sem carta que encurte a linha, abre o caminho só de Path e não piora', () => {
  const g = decidir(L['novo-1.0'], 'atziri');
  legal(L['novo-1.0'], g);
  const antes = C.situacao(R.tabuleiro(L['novo-1.0'].casas));
  const fim = C.situacao(depois(L['novo-1.0'], g));
  assert.equal(fim.falta, antes.falta);
  assert.ok(fim.soPath < antes.soPath);
  assert.deepEqual(g.jogadas.map((j) => j.papel), ['linha']);
});

teste('Atziri com a chave no templo: encurta até chave + Atziri, sem ligar a chave sozinha', () => {
  const g = decidir(L.cheio, 'atziri');
  legal(L.cheio, g);
  assert.equal(g.run.etapa, 'atziri');
  const antes = C.situacao(R.tabuleiro(L.cheio.casas));
  const fim = C.situacao(depois(L.cheio, g));
  assert.ok(fim.falta < antes.falta);
  assert.equal(g.run.perdeChave, undefined);
});

teste('o Architect abre porta para sala, não só para corredor (print do jogo)', () => {
  const restritas = lerTemplo(lerPng(new URL('./fixtures/templo/restritas.png', import.meta.url)));
  assert.equal(C.situacao(R.tabuleiro(restritas.casas)).ateArchitect, 0);
});

teste('chave na mão: escolhe a casa verde que deixa menos a construir', () => {
  const t = [...corredor, ['path', 4, 6, 'NS'], ['architect_chamber', 4, 2]];
  const casas = monta(t).map((x, i) => ({ c: i % 9, l: Math.floor(i / 9), portas: [], ...(x ? (x.sala === 'path' ? { tipo: 'path', saidas: x.saidas } : { tipo: 'sala', sala: x.sala }) : { tipo: 'vazia' }) }));
  for (const [c, l] of [[0, 4], [3, 2]]) casas[R.id(c, l)].verde = true;
  const g = decidir({ casas, cartas: [{ tipo: 'sala', sala: 'royal_access_chamber', naMao: true }] }, 'atziri');
  assert.equal(g.run.etapa, 'chave');
  assert.deepEqual(g.jogadas.map((j) => [j.c, j.l, j.papel]), [[3, 2, 'chave']]);
});

teste('console do Architect: cofre perto da linha, o resto no canto, e a chave antes de tudo', () => {
  const t = [...corredor, ['path', 4, 6, 'NS'], ['path', 4, 5, 'NS'], ['architect_chamber', 6, 2]];
  const casas = monta(t).map((x, i) => ({ c: i % 9, l: Math.floor(i / 9), portas: [], ...(x ? (x.sala === 'path' ? { tipo: 'path', saidas: x.saidas } : { tipo: 'sala', sala: x.sala }) : { tipo: 'vazia' }) }));
  for (const [c, l] of [[3, 3], [0, 8], [3, 7]]) casas[R.id(c, l)].verde = true;
  const cartas = (mao) => ['royal_access_chamber', 'currency_vault', 'extraction_chamber'].map((sala, k) => ({ tipo: 'sala', sala, ...(k === mao ? { naMao: true } : {}) }));
  const g = (mao) => decidir({ casas, cartas: cartas(mao) }, 'atziri');
  const sem = g(-1);
  assert.equal(sem.run.etapa, 'chave');
  assert.deepEqual(sem.run.conselhos, ['chave', 'perto', 'canto']);
  assert.deepEqual(sem.jogadas, []);
  assert.deepEqual(g(1).jogadas.map((j) => [j.c, j.l, j.papel]), [[3, 3, 'perto']], 'cofre colado na linha, o mais perto da Atziri');
  assert.deepEqual(g(2).jogadas.map((j) => [j.c, j.l, j.papel]), [[0, 8, 'canto']], 'o canto mais longe da linha');
});

teste('farm continua o padrão, e objetivo estranho cai nele', () => {
  const rota = (g) => g.jogadas.map((j) => `${j.sala} ${j.c},${j.l}`);
  assert.deepEqual(rota(decidir(L.energia, 'xyz')), rota(decidir(L.energia)));
  assert.equal(decidir(L.energia).run, undefined);
});

// --- Medalhões (critério em docs/templo-plano.md, "Medalhões") ------------------------------------------------
const leituraDe = (pecas, cartas = [], medalhoes = [], reforcadas = []) => ({
  casas: monta(pecas).map((x, i) => ({
    c: i % 9,
    l: Math.floor(i / 9),
    portas: [],
    ...(x ? (x.sala === 'path' ? { tipo: 'path', saidas: x.saidas } : { tipo: 'sala', sala: x.sala, ...(reforcadas.includes(i) ? { reforcada: true, tier: 2 } : {}) }) : { tipo: 'vazia' }),
  })),
  cartas,
  medalhoes,
});
const med = (medalhao, sala) => ({ medalhao, ...(sala ? { sala } : {}), nota: 0.9 });
const uso = (g, tipo, l) => g.usos.filter((u) => l.medalhoes[u.medalhao].medalhao === tipo);
// Smithy em (3,7) com Workshop: II sem energia. Garrison barata do outro lado do corredor.
const smithyII = [...corredor, ['smithy', 3, 7], ['golem_works', 2, 7], ['garrison', 5, 7]];

teste("Uromoti's: a sala do medalhão entra como carta, legal casa por casa e marcada como medalhão", () => {
  const g = decidir(L.medalhoes);
  legal(L.medalhoes, g);
  assert.ok(g.jogadas.some((j) => j.medalhao !== undefined), 'algum medalhão de sala vira jogada');
});

teste("Uromoti's: com a mesma sala na carta, a carta vai antes do medalhão", () => {
  const l = leituraDe(corredor, [{ tipo: 'sala', sala: 'golem_works' }], [med('uromoti', 'golem_works')]);
  const g = decidir(l);
  const gw = g.jogadas.filter((j) => j.sala === 'golem_works');
  assert.ok(gw.length >= 1);
  assert.equal(gw[0].carta, 0, 'a primeira Workshop é a da carta');
});

teste("Quipolatl's: vai na Smithy II, que chega ao III; em sala já reforçada, não", () => {
  const l = leituraDe(smithyII, [], [med('quipolatl')]);
  assert.deepEqual(uso(decidir(l), 'quipolatl', l).map((u) => [u.sala, u.c, u.l, u.tier, !!u.agora]), [['smithy', 3, 7, 3, true]]);
  const ja = leituraDe(smithyII, [], [med('quipolatl')], [R.id(3, 7)]);
  const u = uso(decidir(ja), 'quipolatl', ja)[0];
  assert.ok(!(u.sala === 'smithy' && u.c === 3 && u.l === 7), 'não acumula na Smithy reforçada');
});

// Generator em (5,7) leva energia à Smithy (3,7): Smithy III. O Generator só liga pela ponta do corredor, então é uma ponta solta.
const smithyIII = [['path', 4, 8, 'NSLO'], ['path', 4, 7, 'NSLO'], ['generator', 5, 7], ['smithy', 3, 7], ['golem_works', 2, 7], ['garrison', 4, 6]];

teste("Juatalotli's: o cadeado vai na corrente da Smithy III, nunca na Garrison barata", () => {
  const l = leituraDe(smithyIII, [], [med('juatalotli')]);
  const { tiers } = R.calcular(R.tabuleiro(l.casas), []);
  assert.equal(tiers[R.id(3, 7)], 3, 'a Smithy está no III');
  const [u] = uso(decidir(l), 'juatalotli', l);
  assert.ok(u.agora, 'usa agora');
  assert.ok(['generator', 'golem_works', 'smithy'].includes(u.sala), u.sala);
});

// Sala no meio da linha vira Path quando cai (0.5): a linha não quebra. Quebra a sala da ponta que encosta na porta da Atziri ("lock the room
// that connects to Siri", GhazzyTV 8:30). Linha pronta pela coluna 4, chave colada nela, isca na entrada.
teste('Atziri: o cadeado segura a sala que encosta na porta da Atziri, não a isca', () => {
  const linha = [8, 7, 6, 5, 4, 3, 2, 1].map((l) => ['path', 4, l, 'NS']);
  const l = leituraDe([...linha, ['garrison', 4, 0], ['royal_access_chamber', 3, 4], ['garrison', 5, 8], ['architect_chamber', 6, 2]], [], [med('juatalotli')]);
  assert.equal(C.situacao(R.tabuleiro(l.casas)).falta, 0, 'a linha está pronta');
  const [u] = uso(decidir(l, 'atziri'), 'juatalotli', l);
  assert.deepEqual([u.c, u.l, !!u.agora], [4, 0, true]);
});

teste('console do Architect: templo aberto, os de sala ficam guardados e o Estazunti\'s vai agora', () => {
  const g = decidir(L.restritas);
  assert.equal(g.cheio, true);
  assert.ok(!g.jogadas.some((j) => j.medalhao !== undefined), 'nenhuma sala de medalhão com o templo aberto');
  for (const tipo of ['uromoti', 'quipolatl', 'juatalotli']) for (const u of uso(g, tipo, L.restritas)) assert.equal(u.porque, 'templo_aberto', tipo);
  assert.ok(uso(g, 'estazunti', L.restritas).every((u) => u.agora));
});

// Entrada com as três vizinhas tomadas: Treasure Vault só entra colada em corredor, então não cabe em lugar nenhum.
const fechado = [['path', 4, 8, 'NSLO'], ['garrison', 3, 8], ['garrison', 5, 8], ['garrison', 4, 7]];
const cofre = { tipo: 'sala', sala: 'treasure_vault' };

teste("Puhuarte's: troca as cartas só quando sobram duas ou mais sem uso", () => {
  const duas = leituraDe(fechado, [cofre, cofre], [med('puhuarte')]);
  assert.deepEqual(uso(decidir(duas), 'puhuarte', duas).map((u) => [!!u.agora, u.troca]), [[true, 2]]);
  const uma = leituraDe(fechado, [cofre], [med('puhuarte')]);
  assert.equal(uso(decidir(uma), 'puhuarte', uma)[0].porque, 'sem_sobra');
});

teste('6 de 6: se nada mais for gasto, gasta um só, o de maior ganho', () => {
  const l = leituraDe(fechado, [], [med('juatalotli'), med('juatalotli'), ...Array(4).fill(med('estazunti'))]);
  const g = decidir(l);
  assert.equal(g.cheio, true);
  assert.equal(uso(g, 'juatalotli', l).filter((u) => u.agora).length, 1);
  const p = leituraDe(fechado, [cofre], [med('puhuarte'), ...Array(5).fill(med('estazunti'))]);
  assert.deepEqual(uso(decidir(p), 'puhuarte', p).map((u) => [!!u.agora, u.troca]), [[true, 1]], 'sem cadeado nem tier, troca a carta que sobrou');
});

teste('sem medalhão, nada de usos; e o cálculo com medalhão fica abaixo de 0,5 s', () => {
  assert.equal(decidir(L.energia).usos, undefined);
  for (const objetivo of ['farm', 'atziri']) {
    const t0 = performance.now();
    decidir(L.medalhoes, objetivo);
    const ms = performance.now() - t0;
    assert.ok(ms < 500, `${objetivo}: ${Math.round(ms)} ms`);
  }
});

// 18/12, 01h08: o F4 leu um Path em 1,4 (as pontas da carta Path NLO da mão) que não estava no jogo, e o guia mandou um Dynamo colado
// nele, no canto, onde o jogo não aceita. O templo dele daquela hora, montado à mão: a linha da coluna 4, o Dynamo, o Architect e 3 cofres.
const { semVizinho } = require('../main/src/templo/leitor.cjs');
function templo0108(fantasma) {
  const casas = [];
  for (let l = 0; l < 9; l++) for (let c = 0; c < 9; c++) casas.push({ c, l, tipo: 'vazia', portas: [] });
  const em = (c, l) => casas[l * 9 + c];
  const portas = { 1: 'S', 2: 'NSL', 8: 'NSO' };
  for (let l = 1; l <= 8; l++) Object.assign(em(4, l), { tipo: 'path', portas: [...(portas[l] ?? 'NS')], saidas: [...'NSLO'] });
  Object.assign(em(5, 2), { tipo: 'sala', sala: 'generator', tier: 1, portas: ['O'] });
  Object.assign(em(7, 2), { tipo: 'sala', sala: 'architect_chamber', tier: 1 });
  for (const [c, l] of [[1, 0], [0, 3], [8, 0]]) Object.assign(em(c, l), { tipo: 'sala', sala: 'currency_vault', tier: 1 });
  if (fantasma) Object.assign(em(1, 4), { tipo: 'path', portas: [...'NLO'], saidas: [...'NLO'] });
  const cartas = [{ tipo: 'sala', sala: 'garrison' }, { tipo: 'path', portas: [...'SLO'] }, { tipo: 'sala', sala: 'generator' }, { tipo: 'path', portas: [...'NLO'] }, { tipo: 'sala', sala: 'commander' }, { tipo: 'path', portas: [...'SO'] }];
  const medalhoes = [...Array(3).fill({ medalhao: 'puhuarte' }), { medalhao: 'uromoti', sala: 'garrison' }, { medalhao: 'uromoti', sala: 'generator' }];
  return { aberto: true, casas, cartas, medalhoes: medalhoes.map((m) => ({ ...m })) };
}

teste('Path sem vizinho nenhum vira dúvida, e o guia não constrói colado nele (18/12, 01h08)', () => {
  const lida = templo0108(true);
  semVizinho(lida.casas);
  assert.equal(lida.casas[4 * 9 + 1].tipo, 'duvida', 'o Path de 1,4');
  assert.equal(lida.casas.filter((c) => c.tipo === 'path').length, 8, 'a linha da coluna 4 continua inteira');
  // Toda jogada tem que caber no templo de verdade, o que não tem o Path de 1,4.
  for (const objetivo of ['farm', 'atziri']) legal(templo0108(false), decidir(lida, objetivo));
});

teste('nos prints reais, nenhum Path virou dúvida por falta de vizinho', () => {
  for (const n of [...NOMES, 'medalhoes', 'restritas']) assert.equal(L[n].casas.filter((c) => c.tipo === 'duvida' && !c.sala).length, 0, n);
});

// Pontos do print dele de 18/12, 01h48 (2559 x 1079): o mouse estava na Automaton Lab, e a dica do jogo cobria a Chamber of Souls e a Atziri.
const { casaSob } = require('../main/src/templo/leitor.cjs');
teste('mouse em cima do tabuleiro: a casa certa; fora dele, nada', () => {
  const sob = (x, y) => casaSob(x, y, 2559);
  assert.deepEqual(sob(1488, 430), { c: 5, l: 1 }, 'a Automaton Lab sob o mouse');
  assert.deepEqual(sob(1488, 343), { c: 4, l: 0 }, 'a Chamber of Souls');
  assert.deepEqual(sob(1540, 299), { c: 4, l: -1 }, 'a sala da Atziri');
  assert.deepEqual(sob(1695, 520), { c: 8, l: 0 }, 'o cofre da ponta direita');
  assert.deepEqual(sob(1020, 741), { c: 4, l: 9 }, 'a entrada');
  for (const [x, y, onde] of [[284, 414, 'coluna de cartas'], [2390, 555, 'medalhão'], [1900, 400, 'quadro do guia'], [1280, 30, 'título do console'], [1280, 987, 'Run Temple']])
    assert.equal(sob(x, y), null, onde);
});

const { nomeNoTabuleiro, usoDoMedalhao } = await import('../renderer/src/web/templo/nomes.ts');
teste('medalhão em sala posta: o nome que o jogo escreve nela, com a família', () => {
  assert.equal(usoDoMedalhao({ medalhao: 0, agora: true, sala: 'alchemy_lab', tier: 2 }, 'quipolatl'), 'Chamber of Souls (Alchemy Lab I) goes up to II');
  assert.equal(usoDoMedalhao({ medalhao: 0, agora: true, sala: 'golem_works', tier: 2 }, 'juatalotli'), 'Automaton Lab (Golem Works II) is safe the next time the temple closes');
  assert.equal(nomeNoTabuleiro('legion_barracks', 1), 'Legion Barracks I', 'sem nome de tier, só a família');
});

// 18/12, 02h00: a Automaton Lab do alto da linha saía em dúvida ("Spymaster?") em toda leitura, e as outras duas não. A busca de 3 em 3 px perdia
// o desenho fino dela conforme a fração de pixel da casa. O recorte é do print dele (2560 x 1080), colado onde estava na tela e deslocado
// de 0 a 2 px: as 16 salas têm que sair certas em todo deslocamento.
teste('a sala sai a mesma em qualquer fração de pixel (Automaton Lab e cofres, 18/12)', () => {
  const recorte = lerPng(new URL('./fixtures/templo/automaton-recorte.png', import.meta.url));
  const certo = { '1,0': 'currency_vault', '4,0': 'alchemy_lab', '8,0': 'currency_vault', '3,1': 'generator', '5,1': 'golem_works', '3,2': 'synthflesh_lab', '7,2': 'architect_chamber', '0,3': 'currency_vault', '2,3': 'commander', '3,3': 'transcendent_barracks', '2,4': 'garrison', '3,4': 'commander', '2,5': 'armoury', '5,5': 'golem_works', '3,6': 'generator', '5,6': 'golem_works' };
  const W = 2559;
  const H = 1079;
  for (let dy = 0; dy <= 2; dy++)
    for (let dx = 0; dx <= 2; dx++) {
      const data = new Uint8Array(W * H * 4);
      for (let y = 0; y < recorte.height; y++)
        for (let x = 0; x < recorte.width; x++) {
          const i = (y * recorte.width + x) * 4;
          const j = ((y + 16 + dy) * W + x + 830 + dx) * 4;
          data.set(recorte.data.subarray(i, i + 3), j);
          data[j + 3] = 255;
        }
      const lida = lerTemplo({ width: W, height: H, data });
      assert.ok(lida.aberto, `${dx},${dy}: templo achado`);
      const errada = Object.entries(certo).filter(([k, s]) => lida.casas.find((c) => `${c.c},${c.l}` === k)?.sala !== s || lida.casas.find((c) => `${c.c},${c.l}` === k)?.tipo !== 'sala');
      assert.deepEqual(errada.map(([k]) => k), [], `deslocado ${dx},${dy}`);
    }
});

// Um templo dele a partir da linha `grade` do registro (`templo: leitura`): serve para qualquer F4 gravado, sem guardar a imagem.
const SALAS_DO_REGISTRO = [...R.COLOCAVEIS, ...R.RESTRITAS, 'legion_barracks', 'transcendent_barracks', 'architect_chamber'].filter((s) => s !== 'path');
function doRegistro(grade) {
  const casas = grade.split(' / ').flatMap((fileira, l) =>
    fileira.split(',').map((x, c) => {
      if (x === '.') return { c, l, tipo: 'vazia', portas: [] };
      if (/^P[NSLO]*$/.test(x)) return { c, l, tipo: 'path', portas: [...x.slice(1)], saidas: [...'NSLO'] };
      const [, curto, tier] = x.match(/^([a-z_]+?)([2-4])?$/);
      const sala = SALAS_DO_REGISTRO.filter((s) => s.startsWith(curto));
      assert.equal(sala.length, 1, `sala "${x}"`);
      return { c, l, tipo: 'sala', sala: sala[0], tier: Number(tier ?? 1), portas: [] };
    }),
  );
  assert.equal(casas.length, 81);
  return casas;
}
// 18/12, 14h39: a Commander na mão. Verde forte (cantos marcados) é casa colada em sala que liga; verde fraco, casa só encostada em Path.
const T1439 =
  '.,.,.,.,.,.,.,.,curre / spyma,legio3,.,.,.,synth,.,.,. / .,armou,garri3,armou,PSLO,trans3,.,archi,royal / .,garri3,comma3,.,PNS,.,.,.,uniqu / .,.,garri2,.,PNSL,gener2,.,.,. / augme,.,.,.,PNSL,golem3,.,table,. / .,.,.,gener,PNSLO,smith3,.,.,. / .,.,.,.,PNSL,armou3,.,.,. / .,.,.,.,PNSL,alche3,thaum,.,.';
// 18/12, 14h40: o guia mandou a segunda Spymaster para 1,0, em cima da Legion Barracks que já tem uma, e o jogo não deixa.
const T1440 =
  '.,.,.,.,.,.,.,.,curre / spyma,legio3,.,.,.,synth,.,.,. / .,armou,garri3,armou,PSLO,trans3,.,archi,royal / .,garri3,comma3,.,PNS,.,.,.,uniqu / .,comma2,garri2,treas,PNSLO,gener2,.,.,. / augme,.,.,.,PNSL,golem3,.,table,. / .,.,.,gener,PNSLO,smith3,armou2,.,. / .,.,.,.,PNSL,armou3,.,.,. / .,.,.,.,PNSL,alche3,thaum,.,.';

teste('Commander: as 12 casas verdes do jogo, com Legion Barracks do lado em uma delas (18/12, 14h39)', () => {
  const forte = ['2,1', '6,2', '0,3', '5,3', '1,4', '3,4', '2,5'];
  const fraco = ['4,1', '3,3', '3,5', '3,7', '3,8'];
  assert.deepEqual(onde({ casas: doRegistro(T1439) }, { sala: 'commander' }).sort(), [...forte, ...fraco].sort());
});

teste('Legion Barracks não serve de apoio para outra Spymaster (18/12, 14h40)', () => {
  const casas = doRegistro(T1440);
  assert.ok(!onde({ casas }, { sala: 'spymaster' }).includes('1,0'), 'a casa do topo, só com a Legion do lado');
  const cartas = [{ tipo: 'path', portas: [...'NLO'] }, { tipo: 'sala', sala: 'spymaster' }, { tipo: 'path', portas: [...'LO'] }];
  for (const objetivo of ['farm', 'atziri']) {
    const g = decidir({ casas, cartas, medalhoes: [] }, objetivo);
    assert.ok(!g.jogadas.some((j) => j.c === 1 && j.l === 0), objetivo);
  }
  // A primeira Spymaster continua entrando colada numa Garrison, e a Legion continua ligada à dela.
  assert.equal(R.cabe(monta([...corredor, ['garrison', 5, 7]]), R.id(6, 7), { sala: 'spymaster' }), true);
  assert.equal(R.cabe(monta([...corredor, ['legion_barracks', 5, 7], ['spymaster', 6, 7]]), R.id(5, 6), { sala: 'spymaster' }), false);
  assert.equal(R.ligadas(monta([['legion_barracks', 5, 7], ['spymaster', 6, 7]]), R.id(5, 7), 'L', R.id(6, 7)), true);
});

// --- Árvore do templo (critério em docs/templo-plano.md, "Árvore completa") ----------------------------------------
const { ARVORE, chances } = require('../main/src/templo/decisor.cjs');
// A Smithy III com Workshop e energia, e uma sala lida no IV com reforço.
const comTier = (pecas, i, tier) => {
  const l = leituraDe(pecas, [], []);
  Object.assign(l.casas[i], { tier, reforcada: true });
  return l;
};

teste('árvore incompleta é o padrão, e valor estranho cai nela', () => {
  const rota = (g) => g.jogadas.map((j) => `${j.sala} ${j.c},${j.l}`);
  assert.deepEqual(rota(decidir(L.energia, 'farm', 'xyz')), rota(decidir(L.energia)));
  assert.equal(decidir(L.energia).arvore, 'incompleta');
  assert.equal(decidir(L.energia, 'farm', 'completa').arvore, 'completa');
});

teste("árvore completa: o Quipolatl's leva a Smithy III ao IV; na incompleta, não", () => {
  const l = leituraDe(smithyIII, [], [med('quipolatl')]);
  const [u] = uso(decidir(l, 'farm', 'completa'), 'quipolatl', l);
  assert.deepEqual([u.sala, u.c, u.l, u.tier, !!u.agora], ['smithy', 3, 7, 4, true]);
  for (const objetivo of ['farm', 'atziri']) {
    const g = decidir(l, objetivo);
    for (const x of uso(g, 'quipolatl', l)) assert.ok(!x.tier || x.tier <= 3, `${objetivo}: ${x.sala} ${x.tier}`);
  }
});

teste('nenhuma sala passa do III com a árvore incompleta, nem lida no IV', () => {
  const l = comTier(smithyIII, R.id(3, 7), 4);
  const t = R.tabuleiro(l.casas);
  assert.equal(R.calcular(t, R.reforcos(t, 4), 4).tiers[R.id(3, 7)], 4, 'completa: IV');
  assert.equal(R.calcular(t, R.reforcos(t)).tiers[R.id(3, 7)], 3, 'incompleta: III');
  for (const n of [...NOMES, 'medalhoes', 'restritas']) {
    const g = decidir(L[n]);
    assert.ok(g.jogadas.every((j) => j.tier <= 3 && j.sobe.every((x) => x.tier <= 3)), n);
    assert.ok((g.usos ?? []).every((u) => !u.tier || u.tier <= 3), n);
  }
});

// Não conferido no jogo: Thaumaturge copia o tier da Sacrificial vizinha, então vai ao IV com ela.
teste('árvore completa: o Thaumaturge segue a Sacrificial IV', () => {
  const pecas = [['path', 4, 8, 'NSLO'], ['path', 4, 7, 'NSLO'], ['sacrificial_chamber', 3, 7], ['thaumaturge', 2, 7]];
  const t = R.tabuleiro(comTier(pecas, R.id(3, 7), 4).casas);
  assert.equal(R.calcular(t, R.reforcos(t, 4), 4).tiers[R.id(2, 7)], 4);
  assert.equal(R.calcular(t, R.reforcos(t)).tiers[R.id(2, 7)], 3);
});

teste('árvore completa: a queda por fechamento é 18% menor', () => {
  assert.ok(Math.abs(ARVORE.completa.queda - 0.11 * 0.82) < 1e-9);
  const t = R.tabuleiro(leituraDe(smithyIII).casas);
  const menos = chances(t, ARVORE.completa.queda);
  chances(t).forEach(([i, p], k) => assert.ok(Math.abs(menos[k][1] - p * 0.82) < 1e-9, String(i)));
});

teste('árvore completa: toda mão real sai legal, abaixo de 0,5 s', () => {
  for (const n of [...NOMES, 'medalhoes', 'restritas'])
    for (const objetivo of ['farm', 'atziri']) {
      const t0 = performance.now();
      const g = decidir(L[n], objetivo, 'completa');
      const ms = performance.now() - t0;
      legal(L[n], g);
      assert.ok(ms < 500, `${n} ${objetivo}: ${Math.round(ms)} ms`);
    }
});

// --- Ponta do corredor (22/12, 12h15) ---------------------------------------------------------------------------
// O guia mandou uma carta Path para (1,6), encostada no Path (1,5), e o jogo não deixou: o (1,5) é fechado para baixo (parede dourada
// atravessando o caminho). Com a carta "<" (N e L) na mão o jogo pintou de verde (3,4) e (3,8) (registro das 15h15m43), contra corredores
// com a ponta aberta para elas. O print tem o quadro e os números do guia por cima: eles cobrem (1,6), a Smithy (3,6) e o Generator (5,7).
L.ponta = lerTemplo(lerPng(new URL('./fixtures/templo/ponta-fechada.png', import.meta.url)));
const casaDe = (leitura, c, l) => leitura.casas.find((x) => x.c === c && x.l === l);

teste('a ponta do corredor sai do desenho: lado fechado tem a parede dourada (22/12)', () => {
  assert.deepEqual([...casaDe(L.ponta, 1, 5).saidas].sort(), ['N', 'O'], '(1,5) só para cima');
  for (const [c, l, lado] of [[4, 4, 'O'], [4, 8, 'O'], [4, 3, 'N']]) assert.ok(casaDe(L.ponta, c, l).saidas.includes(lado), `(${c},${l}) ${lado}`);
});

teste('toda porta lida é ponta aberta, em todo print', () => {
  for (const [n, leitura] of Object.entries(L))
    for (const x of leitura.casas) if (x.tipo === 'path') for (const p of x.portas) assert.ok(x.saidas.includes(p), `${n} (${x.c},${x.l}) porta ${p} sem ponta`);
});

teste('Path novo: a ponta da carta encontra a ponta do corredor; carta "<" só nas verdes do jogo (22/12)', () => {
  assert.deepEqual(onde(L.ponta, { sala: 'path', saidas: ['N', 'L'] }).sort(), ['3,4', '3,8']);
  for (const arvore of ['incompleta', 'completa'])
    for (const objetivo of ['farm', 'atziri']) {
      const g = decidir(L.ponta, objetivo, arvore);
      legal(L.ponta, g);
      assert.ok(!g.jogadas.some((j) => j.sala === 'path' && j.c === 1 && j.l === 6), `${objetivo} ${arvore}: Path em 1,6`);
    }
});

console.log(`templo-regras: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
