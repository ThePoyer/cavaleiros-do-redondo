'use strict';
// Onde pôr cada carta da mão: testa a mão inteira em sequência e fica com o templo de maior nota. Puro, sem Electron e sem IA.
// As regras (o que cabe, tier, energia) estão em regras.cjs e foram conferidas no jogo. A NOTA é estimativa: ninguém publicou
// quanto cada sala dropa, então ela usa o preço da moeda que a sala dá no tier III e o que cada sala faz pelas vizinhas.
// Com o objetivo "atziri" quem dá a nota é o caminho.cjs; o resto do cálculo é o mesmo.
const R = require('./regras.cjs');
const { caminho } = require('./caminho.cjs');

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
/**
 * A árvore do templo, escolhida em Ajustes > Templo (poe2db, Atlas_passive_skill, 22/12/2026). Completa: o notable Transcendent Progress
 * deixa a sala ir ao IV, e os 18 nós de "1% reduced Temple Destabilisation" tiram 18% da queda. Os outros nós não mudam onde pôr carta.
 */
const ARVORE = {
  incompleta: { nome: 'incompleta', teto: 3, queda: CAI_POR_VEZ },
  completa: { nome: 'completa', teto: 4, queda: CAI_POR_VEZ * (1 - 0.18) },
};
/**
 * O que o IV soma à moeda do III, em vezes o preço dela. Smithy IV: "Unique Boss drops additional Infusers" (poe2db), e o Spud viu "a lot
 * more valuable infusers a lot more often". Ninguém publicou quanto: estimativa de um Infuser a mais por run. Nas outras, o IV soma só o efeito.
 */
const EXTRA_IV = { smithy: 1 };
/** Salas que não são minhas para julgar nem caem como as outras. */
const FORA = new Set(['path', 'duvida', 'architect_chamber']);
/** Salas em que medalhão nenhum mexe: sem tier, ou caem por outra regra (a restrita acessível sempre cai na saída). */
const SEM_MEDALHAO = new Set([...FORA, ...R.RESTRITAS]);
const FEIXE = 250;
/**
 * Ganho menor que isto não paga a casa que a carta ocupa. Path ocupa as melhores, coladas no corredor. Medalhão fica guardado de
 * uma run para outra, então gastá-lo pede mais (com 6 de 6 não: o próximo que cair se perde).
 */
const MINIMO = { sala: 0.015, path: 0.04, medalhao: 0.05 };

const preco = (s) => (PRECO[s] ?? 0) * (CERTEZA[s] ?? 1);
const valor = (s, tier) => (EFEITO[s]?.[Math.min(4, tier) - 1] ?? 0) + (tier >= 3 ? preco(s) * (tier >= 4 ? 1 + (EXTRA_IV[s] ?? 0) : 1) : 0);

/** A nota de um templo: o que cada sala rende, descontada a chance de cair, mais o espaço que sobra para crescer. */
function nota(t0, reforco, arvore = ARVORE.incompleta) {
  const { t, tiers, forca, solto } = R.calcular(t0, reforco, arvore.teto);
  const salas = [];
  let pesos = 0;
  t.forEach((x, i) => {
    if (!x || FORA.has(x.sala)) return;
    const ligacoes = R.VIZINHOS[i].filter(([lado, v]) => R.ligadas(t, i, lado, v)).length;
    const peso = PESO_QUEDA[ligacoes];
    pesos += peso;
    salas.push({ i, peso });
  });
  const caem = arvore.queda * salas.length;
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

/** O objetivo de sempre: moeda. `gasto` é o ganho que paga gastar um medalhão. */
const farm = (arvore) => ({ nota: (t, r) => nota(t, r, arvore), minimo: (peca) => (peca.sala === 'path' ? MINIMO.path : MINIMO.sala), largura: FEIXE, gasto: MINIMO.medalhao });
const FARM = farm(ARVORE.incompleta);

/**
 * A mão inteira, em sequência. `alvo` diz a nota de cada templo e o ganho que paga a casa. `verdes`: { chave da carta: Set de casas } quando o jogo mostrou onde ela cabe agora; o jogo vence.
 * Devolve as colocações na ordem em que rendem, cada uma permitida no templo daquele momento.
 */
function planejar(t0, mao, reforco, verdes = {}, alvo = FARM) {
  const { nota, minimo, largura } = alvo;
  const inicial = R.converter(t0);
  // O mesmo templo é testado em dezenas de casas: converte uma vez só.
  const convertidos = new WeakMap();
  const pode = (t, i, carta) => {
    let c = convertidos.get(t);
    if (!c) convertidos.set(t, (c = R.converter(t)));
    if (!R.cabe(c, i, carta)) return false;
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
  const emOrdem = (jogadas, final) => ordenar(t0, jogadas, final, mao, reforco, pode, nota);
  let atual = { ...melhor, ordem: emOrdem(melhor.jogadas, melhor.t) ?? melhor.jogadas };
  // Tira, da pior para a melhor, a carta que quase não muda a nota (e que nenhuma outra precisa para caber).
  for (;;) {
    let sai = null;
    for (const j of atual.ordem) {
      const t = atual.t.slice();
      t[j.i] = null;
      const perde = atual.n - nota(t, reforco);
      if (perde >= minimo(mao[j.k]) || (sai && perde >= sai.perde)) continue;
      const ordem = emOrdem(atual.ordem.filter((x) => x !== j), t);
      if (ordem) sai = { perde, t, ordem, n: atual.n - perde };
    }
    if (!sai) break;
    atual = sai;
  }
  return { ordem: atual.ordem, final: atual.t, base, n: atual.n };
}

/** A mesma jogada, na ordem em que cada carta mais rende: se ele parar no meio, o que ficou já é o melhor começo. */
function ordenar(t0, jogadas, final, mao, reforco, pode, nota) {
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

// --- medalhões ----------------------------------------------------------------------------------------

/** A sala `i` cai no fechamento: com outra ligação vira Path, sozinha some (templo/regras.md, Desestabilizar). */
function caida(t, i) {
  const c = R.converter(t);
  const lados = R.VIZINHOS[i].filter(([lado, v]) => R.ligadas(c, i, lado, v)).map(([lado]) => lado);
  const out = t.slice();
  out[i] = lados.length >= 2 ? { sala: 'path', saidas: lados } : null;
  return out;
}

/** A chance de cada sala cair no próximo fechamento, pelas ligações: a mesma conta da nota. */
function chances(t, queda = CAI_POR_VEZ) {
  const c = R.converter(t);
  const salas = [];
  let pesos = 0;
  c.forEach((x, i) => {
    if (!x || SEM_MEDALHAO.has(x.sala)) return;
    const peso = PESO_QUEDA[R.VIZINHOS[i].filter(([lado, v]) => R.ligadas(c, i, lado, v)).length];
    pesos += peso;
    salas.push([i, peso]);
  });
  const caem = queda * salas.length;
  return salas.map(([i, peso]) => [i, Math.min(0.9, (caem * peso) / pesos)]);
}

/**
 * Quipolatl's: +1 tier, e não acumula. Sala com o número verde-água já levou reforço e fica de fora; Sacrificial e Spymaster sobem por
 * mecânica própria (Sacrifice Room, assassinato), então o verde-água delas não diz que já houve medalhão.
 */
function melhorTier(t, reforco, nota, ja, teto) {
  const c = R.converter(t);
  const base = nota(t, reforco);
  const { tiers } = R.calcular(t, reforco, teto);
  let melhor = null;
  c.forEach((x, i) => {
    // Sem o Transcendent Progress o jogo não passa do III.
    if (!x || SEM_MEDALHAO.has(x.sala) || ja.has(i) || tiers[i] >= teto) return;
    if (x.reforcada && x.sala !== 'sacrificial_chamber' && x.sala !== 'spymaster') return;
    const r = reforco.slice();
    r[i] = (r[i] ?? 0) + 1;
    const ganho = nota(t, r) - base;
    if (ganho > 1e-9 && (!melhor || ganho > melhor.ganho)) melhor = { i, ganho, tier: R.calcular(t, r, teto).tiers[i] };
  });
  return melhor;
}

/** Juatalotli's: segura uma sala no próximo fechamento. Vale a perda que ele evita: a chance de cair vezes o que o templo perde sem ela. */
function melhorCadeado(t, reforco, nota, ja, queda) {
  const base = nota(t, reforco);
  let melhor = null;
  for (const [i, chance] of chances(t, queda)) {
    if (ja.has(i)) continue;
    const ganho = chance * (base - nota(caida(t, i), reforco));
    if (ganho > 1e-9 && (!melhor || ganho > melhor.ganho)) melhor = { i, ganho };
  }
  return melhor;
}

/** Ordem dos passos de medalhão, depois das cartas: tier antes do cadeado (a sala que sobe passa a valer mais), troca de cartas por último. */
const ORDEM_USO = { quipolatl: 0, juatalotli: 1, estazunti: 2, hayoxi: 3, zantipi: 4, puhuarte: 5, uromoti: 6 };
/** Os que mexem em sala. Patch 0.5.0: "Room-based Medallions can no longer be used inside of an active Temple", e o console do Architect é dentro dele. */
const DE_SALA = new Set(['uromoti', 'quipolatl', 'juatalotli']);

/**
 * O que fazer com cada medalhão, no templo como fica depois das cartas (`t`). `usadas`: os de sala que já viraram jogada.
 * `sobra`: cartas que ficaram sem uso. `console`: a mão é do console do Architect. `cheio`: 6 de 6, e o próximo que cair se perde;
 * se nada mais for gasto, gasta o de maior ganho (um só: cadeado em sala barata não paga a vaga). `arvore`: teto do tier e queda.
 */
function usarMedalhoes(medalhoes, t, reforco, alvo, { sobra, console, usadas, cheio, arvore = ARVORE.incompleta }) {
  const c = R.converter(t);
  const r = reforco.slice();
  const ja = { quipolatl: new Set(), juatalotli: new Set() };
  const fim = [];
  let trocou = false;
  const aplicar = (uso, tipo, b) => {
    ja[tipo].add(b.i);
    Object.assign(uso, { agora: true, c: b.i % R.N, l: Math.floor(b.i / R.N), sala: c[b.i].sala });
    delete uso.porque;
    if (tipo === 'quipolatl') {
      r[b.i] = (r[b.i] ?? 0) + 1;
      uso.tier = b.tier;
    } else uso.tier = R.calcular(t, r, arvore.teto).tiers[b.i];
  };
  const candidatos = [];
  const ordem = medalhoes.map((m, k) => ({ m, k })).filter(({ k }) => !usadas.has(k));
  ordem.sort((a, b) => (ORDEM_USO[a.m.medalhao] ?? 9) - (ORDEM_USO[b.m.medalhao] ?? 9));
  for (const { m, k } of ordem) {
    const uso = { medalhao: k };
    fim.push(uso);
    const tipo = m.medalhao;
    if (!tipo) uso.porque = 'duvida';
    else if (console && DE_SALA.has(tipo)) uso.porque = 'templo_aberto';
    else if (tipo === 'quipolatl' || tipo === 'juatalotli') {
      const b = tipo === 'quipolatl' ? melhorTier(t, r, alvo.nota, ja.quipolatl, arvore.teto) : melhorCadeado(t, r, alvo.nota, ja.juatalotli, arvore.queda);
      if (b && b.ganho >= alvo.gasto) aplicar(uso, tipo, b);
      else {
        uso.porque = 'nao_compensa';
        if (b) candidatos.push({ uso, tipo, b });
      }
    } else if (tipo === 'uromoti') uso.porque = R.COLOCAVEIS.has(m.sala) ? 'nao_compensa' : 'duvida';
    else if (tipo === 'estazunti') console ? (uso.agora = true) : (uso.porque = 'so_console');
    else if (tipo === 'hayoxi') console ? (uso.opcional = true) : (uso.porque = 'so_console');
    else if (tipo === 'zantipi') uso.opcional = true;
    else if (tipo === 'puhuarte') {
      // Restricted Room Card não se troca assim, e um por visita basta: a mão nova pede outra leitura.
      if (!console && !trocou && sobra >= 2) Object.assign(uso, { agora: true, troca: sobra }), (trocou = true);
      else uso.porque = 'sem_sobra';
    }
  }
  if (cheio && !usadas.size && !fim.some((u) => u.agora)) {
    const melhor = candidatos.sort((a, b) => b.b.ganho - a.b.ganho)[0];
    const puhuarte = fim.find((u) => medalhoes[u.medalhao].medalhao === 'puhuarte');
    if (melhor) aplicar(melhor.uso, melhor.tipo, melhor.b);
    else if (puhuarte && !console && sobra >= 1) Object.assign(puhuarte, { agora: true, troca: sobra }), delete puhuarte.porque;
  }
  // Os de agora na ordem dos passos; os outros na ordem da tela.
  return [...fim.filter((u) => u.agora), ...fim.filter((u) => !u.agora).sort((a, b) => a.medalhao - b.medalhao)];
}

/**
 * Da leitura da tela para o guia. `jogadas` em ordem; `fora` é o que não vale ou não dá para colocar. `objetivo`: 'farm' ou 'atziri'.
 * `arvore`: 'completa' com todos os pontos da árvore do templo (sala até IV); qualquer outro valor é 'incompleta'.
 */
function decidir(leitura, objetivo = 'farm', arvore = 'incompleta') {
  const a = ARVORE[arvore] ?? ARVORE.incompleta;
  const t0 = R.tabuleiro(leitura.casas);
  const reforco = R.reforcos(t0, a.teto);
  const mao = [];
  const fora = [];
  leitura.cartas.forEach((c, carta) => {
    if (c.tipo === 'duvida') fora.push({ carta, motivo: 'duvida' });
    else if (c.tipo === 'path') mao.push({ carta, sala: 'path', saidas: c.portas });
    else if (R.COLOCAVEIS.has(c.sala)) mao.push({ carta, sala: c.sala });
    else fora.push({ carta, motivo: 'outra_regra' });
  });
  // Só carta restrita na mão: é o console do Architect, dentro do templo aberto.
  // Carta em dúvida guarda só um palpite em `sala`: não conta como restrita.
  const restrita = (c) => c.tipo === 'sala' && R.RESTRITAS.has(c.sala);
  const doConsole = leitura.cartas.some(restrita) && leitura.cartas.every((c) => restrita(c) || c.tipo === 'duvida');
  // Medalhão de sala ("add Room: X") é uma carta a mais. Vem depois das cartas: com a mesma sala na mão, a carta vai primeiro.
  // Com o templo aberto o jogo não deixa usar (patch 0.5.0).
  const medalhoes = leitura.medalhoes ?? [];
  if (!doConsole)
    medalhoes.forEach((m, k) => {
      if (m.medalhao === 'uromoti' && R.COLOCAVEIS.has(m.sala)) mao.push({ carta: -1, medalhao: k, sala: m.sala });
    });
  const cheio = medalhoes.length >= 6;
  // Carta na mão na hora da foto: o jogo pintou de verde onde ela cabe, e isso vale mais que a regra.
  const verdes = {};
  const naMao = mao.find((m) => leitura.cartas[m.carta]?.naMao);
  const pintadas = leitura.casas.map((c, i) => (c.verde ? i : -1)).filter((i) => i >= 0);
  if (naMao && pintadas.length) verdes[chaveCarta(naMao)] = new Set(pintadas);

  const inicial = R.converter(t0);
  const regraNaMao = naMao ? inicial.map((_, i) => (R.cabe(inicial, i, naMao) ? `${i % R.N},${Math.floor(i / R.N)}` : '')).filter(Boolean) : undefined;

  const moeda = (t, r) => nota(t, r, a);
  const rota = objetivo === 'atziri' ? caminho(t0, reforco, moeda) : null;
  const alvoBase = rota ?? farm(a);
  // Medalhão de sala pede o ganho que paga gastá-lo. Com 6 de 6, o mesmo de uma carta: sala é o medalhão mais comum, e a vaga vale mais.
  const alvo ={ ...alvoBase, minimo: (p) => (p.medalhao !== undefined && !cheio ? Math.max(alvoBase.gasto, alvoBase.minimo(p)) : alvoBase.minimo(p)) };
  const { ordem, final, base, n } = planejar(t0, mao, reforco, verdes, alvo);
  const antes = R.calcular(t0, reforco, a.teto);
  const fim = R.calcular(final, reforco, a.teto);
  const papel = rota?.papeis(final);
  let t = t0;
  let passado = antes;
  const jogadas = ordem.map(({ k, i }) => {
    t = t.slice();
    t[i] = final[i];
    const agora = R.calcular(t, reforco, a.teto);
    const sobe = [];
    agora.t.forEach((x, j) => {
      const virou = passado.t[j] && x && x.sala !== passado.t[j].sala;
      if (j !== i && x && x.sala !== 'path' && (virou || agora.tiers[j] > passado.tiers[j])) sobe.push({ sala: x.sala, tier: agora.tiers[j], ...(virou ? { virou: true } : {}) });
    });
    const ligacoes = R.VIZINHOS[i].filter(([lado, v]) => R.ligadas(agora.t, i, lado, v)).length;
    passado = agora;
    const deMedalhao = mao[k].medalhao !== undefined ? { medalhao: mao[k].medalhao } : {};
    return { ...(papel ? { papel: papel(i) } : {}), carta: mao[k].carta, ...deMedalhao, c: i % R.N, l: Math.floor(i / R.N), sala: mao[k].sala, tier: fim.tiers[i], entra: agora.tiers[i], sobe, ligacoes };
  });
  // Medalhão que não virou jogada continua guardado: quem fala dele é a lista de usos.
  mao.forEach((m, k) => {
    if (m.medalhao === undefined && !ordem.some((j) => j.k === k)) fora.push({ carta: m.carta, motivo: m.sala === 'path' ? 'path' : 'nao_compensa' });
  });
  const run = rota?.run(final, leitura.cartas, pintadas);
  // Carta do console do Architect: não é de construir, quem escolhe entre as casas verdes é o caminho.
  if (run?.coloca) {
    const { carta, i, papel } = run.coloca;
    jogadas.push({ papel, carta, c: i % R.N, l: Math.floor(i / R.N), sala: leitura.cartas[carta].sala, tier: 1, entra: 1, sobe: [], ligacoes: 0 });
    fora.splice(fora.findIndex((f) => f.carta === carta), 1);
  }
  const usos = usarMedalhoes(medalhoes, final, reforco, alvo, {
    sobra: fora.filter((f) => f.motivo === 'path' || f.motivo === 'nao_compensa').length,
    console: doConsole,
    usadas: new Set(jogadas.filter((j) => j.medalhao !== undefined).map((j) => j.medalhao)),
    cheio,
    arvore: a,
  });
  return {
    jogadas,
    fora,
    ...(usos.length ? { usos } : {}),
    ...(cheio ? { cheio: true } : {}),
    objetivo,
    arvore: a.nome,
    ...(run ? { run: run.resumo } : {}),
    ganho: Math.round((n - base) * 100) / 100,
    precos: PRECO.data,
    ...(Object.keys(verdes).length ? { pelasVerdes: naMao.carta } : {}),
    ...(regraNaMao ? { regraNaMao } : {}),
  };
}

Object.assign(exports, { decidir, planejar, nota, caida, chances, PRECO, EFEITO, ARVORE });
