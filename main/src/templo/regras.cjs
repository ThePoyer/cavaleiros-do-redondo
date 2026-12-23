'use strict';
// As regras do Atziri's Temple: onde cada carta cabe, com quem liga, até onde vai a energia e que tier sai. Puro, sem Electron.
// Conferido contra prints reais do jogo em scripts/test-templo-regras.mjs.
const N = 9;
const LADOS = { N: [0, -1], S: [0, 1], L: [1, 0], O: [-1, 0] };
const OPOSTO = { N: 'S', S: 'N', L: 'O', O: 'L' };
const ENTRADA = { c: 4, l: 8, lado: 'S' };

/** Salas que uma sobe ou converte a outra: são as que ligam entre si sem Path. */
const PARES = [
  ['garrison', 'commander'], ['garrison', 'armoury'], ['garrison', 'spymaster'], ['garrison', 'synthflesh_lab'],
  ['legion_barracks', 'armoury'], ['legion_barracks', 'spymaster'],
  ['transcendent_barracks', 'commander'], ['transcendent_barracks', 'armoury'], ['transcendent_barracks', 'synthflesh_lab'],
  ['armoury', 'smithy'], ['armoury', 'alchemy_lab'], ['smithy', 'golem_works'],
  ['generator', 'thaumaturge'], ['generator', 'sacrificial_chamber'], ['synthflesh_lab', 'flesh_surgeon'],
  ['alchemy_lab', 'thaumaturge'], ['corruption_chamber', 'thaumaturge'], ['corruption_chamber', 'sacrificial_chamber'],
  ['thaumaturge', 'sacrificial_chamber'],
];
const LIGA = new Map();
for (const [a, b] of PARES) for (const [x, y] of [[a, b], [b, a]]) LIGA.set(x, (LIGA.get(x) ?? new Set()).add(y));
const interagem = (a, b) => !!LIGA.get(a)?.has(b);

const ALCANCE = { 1: 3, 2: 4, 3: 5, 4: 5 };
/** Restricted Rooms, as do console do Architect. Ligam com qualquer sala e, ligadas à entrada, sempre caem na saída da run. */
const RESTRITAS = new Set(['royal_access_chamber', 'currency_vault', 'lineage_gems_vault', 'augments_vault', 'tablets_vault', 'uniques_vault', 'extraction_chamber', ...['desert', 'forest', 'grass', 'mountain', 'swamp', 'water'].map((x) => 'terraforming_' + x)]);
const LIGA_COM_TUDO = new Set(['path', 'architect_chamber', ...RESTRITAS]);
const UNICAS = new Set(['sacrificial_chamber', 'royal_access_chamber']);
/** O que este guia sabe colocar. Restricted Room e Sacrifice Room seguem outra regra e ficam de fora. */
const COLOCAVEIS = new Set(['path', 'treasure_vault', ...PARES.flat().filter((s) => !s.endsWith('_barracks'))]);

const id = (c, l) => l * N + c;
const dentro = (c, l) => c >= 0 && c < N && l >= 0 && l < N;
/** Os vizinhos de cada casa, prontos: [lado, índice]. */
const VIZINHOS = Array.from({ length: N * N }, (_, i) =>
  Object.entries(LADOS).map(([lado, [dc, dl]]) => [lado, (i % N) + dc, Math.floor(i / N) + dl]).filter(([, c, l]) => dentro(c, l)).map(([lado, c, l]) => [lado, id(c, l)]),
);
const I_ENTRADA = id(ENTRADA.c, ENTRADA.l);

/** Do que o leitor viu para o tabuleiro do cálculo: 81 casas, null quando vazia. */
function tabuleiro(casas) {
  const t = new Array(N * N).fill(null);
  for (const c of casas) {
    if (c.tipo === 'path') t[id(c.c, c.l)] = { sala: 'path', saidas: c.saidas ?? c.portas };
    else if (c.tipo === 'sala') t[id(c.c, c.l)] = { sala: c.sala, lido: c.tier ?? 1, reforcada: !!c.reforcada };
    else if (c.tipo === 'duvida') t[id(c.c, c.l)] = { sala: 'duvida' };
  }
  return t;
}

/** Garrison ao lado de Spymaster ou de Synthflesh Lab muda de nome, e o Commander passa a ver outra sala. */
function converter(t) {
  let out = t;
  for (let i = 0; i < t.length; i++) {
    if (t[i]?.sala !== 'garrison') continue;
    const viz = VIZINHOS[i].map(([, v]) => t[v]?.sala);
    const vira = viz.includes('spymaster') ? 'legion_barracks' : viz.includes('synthflesh_lab') ? 'transcendent_barracks' : null;
    if (!vira) continue;
    if (out === t) out = t.slice();
    out[i] = { ...t[i], sala: vira };
  }
  return out;
}

/** As casas `a` e `b`, vizinhas pelo lado `lado` de `a`, têm porta entre elas? */
function ligadas(t, a, lado, b) {
  const x = t[a];
  const y = t[b];
  if (!x || !y) return false;
  // O Generator só encosta num Path pela ponta que aponta para ele.
  if (x.sala === 'path' && y.sala === 'generator') return x.saidas.includes(lado);
  if (y.sala === 'path' && x.sala === 'generator') return y.saidas.includes(OPOSTO[lado]);
  // Architect e sala restrita abrem porta para qualquer sala: os prints do jogo mostram (Commander com Architect, dois Vaults lado a lado).
  if (LIGA_COM_TUDO.has(x.sala) || LIGA_COM_TUDO.has(y.sala)) return x.sala !== 'duvida' && y.sala !== 'duvida';
  return interagem(x.sala, y.sala);
}

/** Cabe ali? `carta`: { sala, saidas? }. Devolve false também no que não dá para ter certeza. */
function cabe(t, i, carta) {
  if (t[i] || !COLOCAVEIS.has(carta.sala)) return false;
  if (UNICAS.has(carta.sala) && t.some((x) => x?.sala === carta.sala)) return false;
  const viz = VIZINHOS[i].filter(([, v]) => t[v]);
  if (carta.sala === 'path') {
    // A ponta da carta tem que encontrar a ponta do corredor. Em 22/12 o jogo recusou a carta encostada no lado fechado do Path (1,5) e pintou
    // de verde só as casas diante de ponta aberta. A regra de 17/12 ("basta a ponta da carta") veio de um quadro de vídeo lido no olho, e o
    // leitor ainda não via a ponta virada para casa vazia: ela some no chão escuro, só a parede dourada do lado fechado mostra a diferença.
    if (i === I_ENTRADA && carta.saidas.includes(ENTRADA.lado)) return true;
    return viz.some(([lado, v]) => t[v].sala === 'path' && carta.saidas.includes(lado) && t[v].saidas.includes(OPOSTO[lado]));
  }
  if (carta.sala === 'generator') return viz.some(([lado, v]) => t[v].sala === 'path' && t[v].saidas.includes(OPOSTO[lado]));
  if (carta.sala === 'spymaster' && viz.some(([, v]) => t[v].sala === 'garrison' && VIZINHOS[v].some(([, w]) => t[w]?.sala === 'commander'))) return false;
  // Legion Barracks é a Garrison que já tem uma Spymaster do lado, e não segura outra: em 18/12 o jogo recusou a segunda. Ela também não segura
  // Commander (recusado em 08/10), mas não proíbe: com Garrison do lado, a casa fica verde (18/12).
  const segura = (v) => interagem(carta.sala, t[v].sala) && !(carta.sala === 'spymaster' && t[v].sala === 'legion_barracks');
  return i === I_ENTRADA || viz.some(([, v]) => t[v].sala === 'path' || segura(v));
}

/**
 * Quantos Generators alimentam cada casa. A energia anda só por Path; a sala recebe e não passa adiante. `sobra`, se vier, recebe
 * quantos passos ainda restam em cada Path (1 ou mais: uma sala colada ali também recebe).
 */
function energia(t, tiers, sobra) {
  const n = new Array(t.length).fill(0);
  for (let g = 0; g < t.length; g++) {
    if (t[g]?.sala !== 'generator') continue;
    const alcance = ALCANCE[tiers[g]] ?? 3;
    const dist = new Map([[g, 0]]);
    let fila = [g];
    for (let d = 1; d <= alcance && fila.length; d++) {
      const prox = [];
      for (const a of fila)
        for (const [lado, b] of VIZINHOS[a]) {
          if (dist.has(b) || !ligadas(t, a, lado, b)) continue;
          dist.set(b, d);
          n[b]++;
          if (sobra && t[b].sala === 'path') sobra[b] = Math.max(sobra[b] ?? 0, alcance - d);
          if (t[b].sala === 'path') prox.push(b);
        }
      fila = prox;
    }
  }
  return n;
}

/**
 * O tier que os vizinhos dão, sem medalhão: no máximo III, mesmo com a árvore completa (22/12: Commander com 4 Garrisons é III). `tiers` é o
 * da rodada anterior (Generator e Synthflesh dependem de outros tiers). `teto` só vale para quem copia o tier da vizinha (Thaumaturge e
 * Flesh Surgeon), que vai ao IV junto com ela: não conferido no jogo.
 */
function tierBase(t, i, tiers, forca, teto = 3) {
  const viz = VIZINHOS[i].filter(([, v]) => t[v]).map(([, v]) => v);
  const tem = (s) => viz.some((v) => t[v].sala === s);
  const conta = (...s) => viz.filter((v) => s.includes(t[v].sala)).length;
  const maior = (s) => Math.max(1, ...viz.filter((v) => t[v].sala === s).map((v) => tiers[v]));
  const soma = (...x) => Math.min(3, x.reduce((a, b) => a + Number(b), 1));
  switch (t[i].sala) {
    case 'garrison': return soma(tem('commander'), tem('armoury'));
    case 'legion_barracks': return Math.min(3, 2 + Number(tem('armoury')));
    case 'transcendent_barracks': return Math.min(3, 2 + Number(forca[i] > 0));
    case 'commander': return Math.min(3, Math.max(1, conta('garrison', 'transcendent_barracks')));
    case 'armoury': return soma(tem('smithy'), tem('alchemy_lab'));
    case 'smithy': return soma(tem('golem_works'), forca[i] > 0);
    case 'generator': return soma(tem('thaumaturge'), tem('sacrificial_chamber'));
    case 'synthflesh_lab': return soma(tem('flesh_surgeon'), forca[i] > 0);
    case 'golem_works': return soma(Math.min(2, forca[i]));
    case 'corruption_chamber': return soma(tem('thaumaturge'), tem('sacrificial_chamber'));
    case 'alchemy_lab': return soma(Math.min(2, conta('thaumaturge')));
    case 'thaumaturge': return Math.min(teto, maior('sacrificial_chamber'));
    case 'flesh_surgeon': return Math.min(teto, maior('synthflesh_lab'));
    default: return 1;
  }
}

/** O reforço (medalhão, sacrifício) de cada sala: o que o jogo mostra além do que os vizinhos dão. */
function reforcos(t0, teto = 3) {
  const t = converter(t0);
  const r = new Array(t.length).fill(0);
  const lidos = t.map((x) => x?.lido ?? 1);
  const forca = energia(t, lidos);
  t.forEach((x, i) => {
    if (!x || x.sala === 'path') return;
    // Só estas duas sobem sem vizinho e sem medalhão; nas outras, o verde-água do número é que avisa.
    if (x.reforcada || x.sala === 'spymaster' || x.sala === 'sacrificial_chamber') r[i] = Math.max(0, x.lido - tierBase(t, i, lidos, forca, teto));
  });
  return r;
}

/**
 * O templo inteiro: salas já convertidas, tier e energia de cada casa, e quem tem caminho até a entrada. `teto`: III sem o notable
 * Transcendent Progress da árvore do templo, IV com ele (patch 0.5.0: "Rooms can now be upgraded to Tier 4 after unlocking this ability").
 */
function calcular(t0, reforco = [], teto = 3) {
  const t = converter(t0);
  let tiers = t.map((x, i) => (x ? Math.min(teto, 1 + (reforco[i] ?? 0)) : 0));
  let forca = energia(t, tiers);
  for (let volta = 0; volta < 8; volta++) {
    const novo = t.map((x, i) => (!x ? 0 : x.sala === 'path' ? 1 : Math.min(teto, tierBase(t, i, tiers, forca, teto) + (reforco[i] ?? 0))));
    const igual = novo.every((v, i) => v === tiers[i]);
    tiers = novo;
    forca = energia(t, tiers);
    if (igual) break;
  }
  const solto = new Set(t.map((x, i) => (x ? i : -1)).filter((i) => i >= 0));
  if (t[I_ENTRADA]) {
    let fila = [I_ENTRADA];
    solto.delete(I_ENTRADA);
    while (fila.length) {
      const a = fila.pop();
      for (const [lado, b] of VIZINHOS[a]) if (solto.has(b) && ligadas(t, a, lado, b)) solto.delete(b), fila.push(b);
    }
  }
  return { t, tiers, forca, solto };
}

Object.assign(exports, { N, VIZINHOS, COLOCAVEIS, RESTRITAS, I_ENTRADA, id, tabuleiro, converter, cabe, calcular, energia, reforcos, ligadas, interagem });
