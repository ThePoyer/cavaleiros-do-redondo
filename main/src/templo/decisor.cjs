'use strict';
// Onde pôr cada carta da mão: testa a mão inteira em sequência e fica com o templo de maior nota. Puro, sem Electron e sem IA.
// As regras (o que cabe, tier, energia) estão em regras.cjs e foram conferidas no jogo. A NOTA é estimativa: ninguém publicou
// quanto cada sala dropa, então ela usa o preço da moeda que a sala dá no tier III e o que cada sala faz pelas vizinhas.
const R = require('./regras.cjs');

/** Em divine, poe.ninja. Smithy é a média dos três Vaal Infusers (0,75, 0,56 e 0,22). */
const PRECO = { data: '17/12/2026', smithy: 0.51, sacrificial_chamber: 0.7, thaumaturge: 0.57, corruption_chamber: 0.39, alchemy_lab: 0.27 };
/** O que a sala rende sem moeda (pack, monstro raro, raridade, baú), por tier. Escala nossa, menor que a das moedas. */
const EFEITO = {
  garrison: [0.05, 0.09, 0.14, 0.16],
  legion_barracks: [0.05, 0.12, 0.18, 0.2],
  transcendent_barracks: [0.04, 0.09, 0.13, 0.15],
  commander: [0.05, 0.11, 0.16, 0.18],
  armoury: [0.04, 0.09, 0.13, 0.15],
  smithy: [0.04, 0.08, 0.12, 0.14],
  generator: [0.08, 0.12, 0.16, 0.18],
  golem_works: [0.04, 0.07, 0.1, 0.12],
  spymaster: [0.04, 0.07, 0.11, 0.13],
  synthflesh_lab: [0.03, 0.05, 0.08, 0.1],
  flesh_surgeon: [0.03, 0.05, 0.08, 0.1],
  alchemy_lab: [0.05, 0.12, 0.18, 0.2],
  thaumaturge: [0.04, 0.07, 0.11, 0.13],
  corruption_chamber: [0.04, 0.08, 0.12, 0.14],
  sacrificial_chamber: [0.05, 0.1, 0.15, 0.17],
  treasure_vault: [0.1, 0.1, 0.1, 0.1],
};
/** Uma fonte diz que a Alchemy Lab para no II: até conferir no jogo, o III dela vale a metade da moeda. */
const CERTEZA = { alchemy_lab: 0.5 };
/** Quem mais falta para a sala de moeda chegar ao III, por vizinho que ainda não está lá. */
const PARCEIROS = { smithy: ['golem_works'], alchemy_lab: ['thaumaturge', 'thaumaturge'], corruption_chamber: ['thaumaturge', 'sacrificial_chamber'] };
/**
 * Quanto cada sala tende a cair no fechamento, pelo número de ligações. Medido em 7 fechamentos dele (07 e 08/10): com uma ligação
 * caiu 17 de 41, com duas 7 de 32, com três 2 de 17. Cerca de 11% das salas caem por vez, sem matar o Architect.
 */
const PESO_QUEDA = { 0: 3.5, 1: 3.5, 2: 1.9, 3: 1, 4: 0.5 };
const CAI_POR_VEZ = 0.11;
/** Salas que não são minhas para julgar nem caem como as outras. */
const FORA = new Set(['path', 'duvida', 'architect_chamber']);
const FEIXE = 250;
/** Ganho menor que isto não paga a casa que a carta ocupa. Path ocupa as melhores, coladas no corredor. */
const MINIMO = { sala: 0.015, path: 0.04 };

const preco = (s) => (PRECO[s] ?? 0) * (CERTEZA[s] ?? 1);
const valor = (s, tier) => (EFEITO[s]?.[Math.min(4, tier) - 1] ?? 0) + (tier >= 3 ? preco(s) : 0);

/** A nota de um templo: o que cada sala rende, descontada a chance de cair, mais o espaço que sobra para crescer. */
function nota(t0, reforco) {
  const { t, tiers, forca, solto } = R.calcular(t0, reforco);
  const salas = [];
  let pesos = 0;
  t.forEach((x, i) => {
    if (!x || FORA.has(x.sala)) return;
    const ligacoes = R.VIZINHOS[i].filter(([lado, v]) => R.ligadas(t, i, lado, v)).length;
    const peso = PESO_QUEDA[ligacoes];
    pesos += peso;
    salas.push({ i, peso });
  });
  const caem = CAI_POR_VEZ * salas.length;
  let total = 0;
  for (const { i, peso } of salas) {
    if (solto.has(i)) continue;
    const fica = 1 - Math.min(0.9, (caem * peso) / pesos);
    // Duas runs à frente: sala boa numa ponta perde mais do que sala barata na mesma ponta.
    total += valor(t[i].sala, tiers[i]) * fica * fica;
  }
  return total + futuro(t, tiers, forca);
}

/** O que ainda dá para montar: casa com energia e vizinha livre para uma Smithy III, e sala de moeda com lugar para o parceiro. */
function futuro(t, tiers, forca) {
  const sobra = [];
  R.energia(t, tiers, sobra);
  let melhor = 0;
  let segunda = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i]) continue;
    const viz = R.VIZINHOS[i];
    if (!viz.some(([, v]) => t[v]?.sala === 'path' && sobra[v] >= 1)) continue;
    const golem = viz.some(([, v]) => t[v]?.sala === 'golem_works') ? 1 : viz.some(([, v]) => !t[v]) ? 0.7 : 0;
    if (golem > melhor) [melhor, segunda] = [golem, melhor];
    else if (golem > segunda) segunda = golem;
  }
  let s = preco('smithy') * (0.35 * melhor + 0.12 * segunda);
  t.forEach((x, i) => {
    const pede = x && PARCEIROS[x.sala];
    if (!pede || tiers[i] >= 3) return;
    const viz = R.VIZINHOS[i].map(([, v]) => t[v]?.sala);
    const falta = [...pede];
    for (const v of viz) if (falta.includes(v)) falta.splice(falta.indexOf(v), 1);
    if (x.sala === 'smithy' && !forca[i]) return;
    if (falta.length && viz.filter((v) => v === undefined).length >= falta.length) s += preco(x.sala) * (falta.length === 1 ? 0.35 : 0.15);
  });
  return s;
}

const chaveCarta = (c) => c.sala + (c.saidas ? c.saidas.join('') : '');
const chaveTemplo = (t) => t.map((x) => (x ? x.sala + (x.saidas ? x.saidas.join('') : '') : '')).join(',');

/**
 * A mão inteira, em sequência. `verdes`: { chave da carta: Set de casas } quando o jogo mostrou onde ela cabe agora; o jogo vence.
 * Devolve as colocações na ordem em que rendem, cada uma permitida no templo daquele momento.
 */
function planejar(t0, mao, reforco, verdes = {}, largura = FEIXE) {
  const inicial = R.converter(t0);
  const pode = (t, i, carta) => {
    if (!R.cabe(R.converter(t), i, carta)) return false;
    const v = verdes[chaveCarta(carta)];
    return !v || v.has(i) || !R.cabe(inicial, i, carta);
  };
  const base = nota(t0, reforco);
  let feixe = [{ t: t0, resta: mao.map((_, k) => k), jogadas: [], n: base }];
  let melhor = feixe[0];
  for (let passo = 0; passo < mao.length; passo++) {
    const vistos = new Map();
    for (const e of feixe) {
      const tentadas = new Set();
      for (const k of e.resta) {
        const ck = chaveCarta(mao[k]);
        if (tentadas.has(ck)) continue; // duas cartas iguais: tanto faz qual vai primeiro
        tentadas.add(ck);
        for (let i = 0; i < t0.length; i++) {
          if (e.t[i] || !pode(e.t, i, mao[k])) continue;
          const t = e.t.slice();
          t[i] = mao[k].saidas ? { sala: 'path', saidas: mao[k].saidas } : { sala: mao[k].sala };
          const chave = chaveTemplo(t);
          if (vistos.has(chave)) continue;
          vistos.set(chave, { t, resta: e.resta.filter((x) => x !== k), jogadas: [...e.jogadas, { k, i }], n: nota(t, reforco) });
        }
      }
    }
    feixe = [...vistos.values()].sort((a, b) => b.n - a.n).slice(0, largura);
    if (!feixe.length) break;
    if (feixe[0].n > melhor.n + 1e-9) melhor = feixe[0];
  }
  const emOrdem = (jogadas, final) => ordenar(t0, jogadas, final, mao, reforco, pode);
  let atual = { ...melhor, ordem: emOrdem(melhor.jogadas, melhor.t) ?? melhor.jogadas };
  // Tira, da pior para a melhor, a carta que quase não muda a nota (e que nenhuma outra precisa para caber).
  for (;;) {
    let sai = null;
    for (const j of atual.ordem) {
      const t = atual.t.slice();
      t[j.i] = null;
      const perde = atual.n - nota(t, reforco);
      if (perde >= (mao[j.k].sala === 'path' ? MINIMO.path : MINIMO.sala) || (sai && perde >= sai.perde)) continue;
      const ordem = emOrdem(atual.ordem.filter((x) => x !== j), t);
      if (ordem) sai = { perde, t, ordem, n: atual.n - perde };
    }
    if (!sai) break;
    atual = sai;
  }
  return { ordem: atual.ordem, final: atual.t, base, n: atual.n };
}

/** A mesma jogada, na ordem em que cada carta mais rende: se ele parar no meio, o que ficou já é o melhor começo. */
function ordenar(t0, jogadas, final, mao, reforco, pode) {
  const falta = [...jogadas];
  const ordem = [];
  let t = t0;
  while (falta.length) {
    let escolha = null;
    for (const j of falta) {
      if (!pode(t, j.i, mao[j.k])) continue;
      const prox = t.slice();
      prox[j.i] = final[j.i];
      const n = nota(prox, reforco);
      if (!escolha || n > escolha.n) escolha = { j, prox, n };
    }
    if (!escolha) return null;
    ordem.push(escolha.j);
    falta.splice(falta.indexOf(escolha.j), 1);
    t = escolha.prox;
  }
  return ordem;
}

/** Da leitura da tela para o guia. `jogadas` em ordem; `fora` é o que não vale ou não dá para colocar. */
function decidir(leitura) {
  const t0 = R.tabuleiro(leitura.casas);
  const reforco = R.reforcos(t0);
  const mao = [];
  const fora = [];
  leitura.cartas.forEach((c, carta) => {
    if (c.tipo === 'duvida') fora.push({ carta, motivo: 'duvida' });
    else if (c.tipo === 'path') mao.push({ carta, sala: 'path', saidas: c.portas });
    else if (R.COLOCAVEIS.has(c.sala)) mao.push({ carta, sala: c.sala });
    else fora.push({ carta, motivo: 'outra_regra' });
  });
  // Carta na mão na hora da foto: o jogo pintou de verde onde ela cabe, e isso vale mais que a regra.
  const verdes = {};
  const naMao = mao.find((m) => leitura.cartas[m.carta].naMao);
  const pintadas = leitura.casas.map((c, i) => (c.verde ? i : -1)).filter((i) => i >= 0);
  if (naMao && pintadas.length) verdes[chaveCarta(naMao)] = new Set(pintadas);

  const inicial = R.converter(t0);
  const regraNaMao = naMao ? inicial.map((_, i) => (R.cabe(inicial, i, naMao) ? `${i % R.N},${Math.floor(i / R.N)}` : '')).filter(Boolean) : undefined;

  const { ordem, final, base, n } = planejar(t0, mao, reforco, verdes);
  const antes = R.calcular(t0, reforco);
  const fim = R.calcular(final, reforco);
  let t = t0;
  let passado = antes;
  const jogadas = ordem.map(({ k, i }) => {
    t = t.slice();
    t[i] = final[i];
    const agora = R.calcular(t, reforco);
    const sobe = [];
    agora.t.forEach((x, j) => {
      const virou = passado.t[j] && x && x.sala !== passado.t[j].sala;
      if (j !== i && x && x.sala !== 'path' && (virou || agora.tiers[j] > passado.tiers[j])) sobe.push({ sala: x.sala, tier: agora.tiers[j], ...(virou ? { virou: true } : {}) });
    });
    const ligacoes = R.VIZINHOS[i].filter(([lado, v]) => R.ligadas(agora.t, i, lado, v)).length;
    passado = agora;
    return { carta: mao[k].carta, c: i % R.N, l: Math.floor(i / R.N), sala: mao[k].sala, tier: fim.tiers[i], entra: agora.tiers[i], sobe, ligacoes };
  });
  mao.forEach((m, k) => {
    if (!ordem.some((j) => j.k === k)) fora.push({ carta: m.carta, motivo: m.sala === 'path' ? 'path' : 'nao_compensa' });
  });
  return { jogadas, fora, ganho: Math.round((n - base) * 100) / 100, precos: PRECO.data, ...(Object.keys(verdes).length ? { pelasVerdes: naMao.carta } : {}), ...(regraNaMao ? { regraNaMao } : {}) };
}

Object.assign(exports, { decidir, planejar, nota, PRECO, EFEITO });
