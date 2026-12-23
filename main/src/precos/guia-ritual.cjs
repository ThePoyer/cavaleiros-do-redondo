'use strict';
// A dica do ritual: pega, adia, rerola ou manda o tributo para o rei. Só sugere, a partir do que está na tela; quem clica é o jogador.
// Regras em docs/ritual-guia.md. O custo exato de cada item só aparece com o mouse em cima, então aqui ele é uma faixa.

/** Vale parar para pegar ou adiar a partir daqui, em divine. */
const VALE = 1;
const REROLL = 1000;
/** O guia aconselha, não manda: o título diz isso (pedido do grupo). */
const SUGESTAO = 'Suggestion: ';
/** Quanto o jogo cobra para adiar, sem passiva nem tablet. */
const ADIAR = 0.15;
/** Sobra de tributo: item barato só entra antes do rei se render isto por 1.000 de tributo, em divine. */
const RENDE = 0.06;
const MIUDO = 0.01;
/** Item sem custo conhecido que vale citar na hora de gastar a sobra. */
const TALVEZ = 0.1;

/** Faixa de custo em tributo dos Omens (poe2wiki, 23/12/2026). */
const CUSTO = new Map(
  [
    [[9875, 18375], ['Sinistral Erasure', 'Dextral Erasure', 'Sinistral Annulment', 'Dextral Annulment', 'Chance', 'Sanctification']],
    [[3500, 6450], ['Whittling', 'Dextral Crystallisation', 'Sinistral Crystallisation']],
    [[2500, 2600], ['Catalysing Exaltation']],
    // A wiki põe o Blessed em dois tiers: vale a faixa inteira.
    [[700, 6450], ['the Blessed']],
    [[700, 1920], ['Amelioration', 'Dextral Exaltation', 'Sinistral Exaltation']],
    [[90, 270], ['Resurgence', 'Refreshment', 'Greater Exaltation', 'the Ancients', 'Bartering', 'Gambling']],
  ].flatMap(([faixa, nomes]) => nomes.map((n) => [`Omen of ${n}`, faixa])),
);

const milhar = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');
const redondo = (n) => milhar(n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n / 10) * 10);

function acao(item, tributo) {
  if (item.selo === 'dourado') return 'take';
  const c = CUSTO.get(item.nome);
  if (!c || tributo === null) return 'take or defer';
  return tributo >= c[1] * item.qtd ? 'take' : tributo < c[0] * item.qtd ? 'defer' : 'take or defer';
}

function porque(item, verbo, preco) {
  const c = CUSTO.get(item.nome);
  const vale = `Worth ${preco(item.total)}`;
  if (item.selo === 'dourado') return `${vale}. Already deferred, and your tribute covers it`;
  if (verbo === 'take') return `${vale}, and your tribute covers it`;
  if (!c) return `${vale}. If your tribute falls short, defer it`;
  return `${vale}. Costs about ${redondo(c[0] * item.qtd)} to ${redondo(c[1] * item.qtd)} tribute, or ${redondo(c[0] * item.qtd * ADIAR)} to ${redondo(c[1] * item.qtd * ADIAR)} to defer`;
}

/** O que comprar com a sobra antes do rei: os que cabem com certeza e, por último, um que talvez caiba. */
function sobra(itens, tributo) {
  let resto = tributo;
  const certos = [];
  const meio = (i) => (CUSTO.get(i.nome)[0] + CUSTO.get(i.nome)[1]) / 2;
  const conhecidos = itens.filter((i) => !i.selo && CUSTO.has(i.nome) && i.total / i.qtd >= MIUDO).map((i) => ({ i, rende: ((i.total / i.qtd) * 1000) / meio(i) })).filter((z) => z.rende >= RENDE);
  for (const { i } of [...itens.filter((i) => i.selo === 'dourado' && i.total >= MIUDO).map((i) => ({ i })), ...conhecidos.sort((a, b) => b.rende - a.rende)]) {
    const max = i.selo ? 0 : CUSTO.get(i.nome)[1] * i.qtd;
    if (certos.length === 2 || max > resto) continue;
    resto -= max;
    certos.push(i);
  }
  const talvez = itens.filter((i) => !i.selo && !CUSTO.has(i.nome) && i.total >= TALVEZ).sort((a, b) => b.total - a.total)[0];
  return { certos, talvez };
}

/**
 * `itens`: { nome, qtd, total, selo } com preço, total em divine. `tributo` e `rerolls`: null quando não li. `rei`: o botão de oferecer está
 * na janela (nos mapas do Rite of the Nameless, não). Devolve { titulo, sub, alvo }, com o item da dica em `alvo`.
 */
function sugerir({ itens, tributo = null, rerolls = null, rei = true, duvidas = 0 }, preco) {
  const bons = itens
    .filter((i) => i.total >= VALE && i.selo !== 'cinza')
    .sort((a, b) => (b.selo === 'dourado') - (a.selo === 'dourado') || b.total - a.total)
    .map((i) => ({ i, verbo: acao(i, tributo) }));
  // Um lembrete só: a faixa se lê de relance.
  const cinza = itens.filter((i) => i.selo === 'cinza' && i.total >= VALE).sort((a, b) => b.total - a.total)[0];
  const avisos = [];
  if (cinza) avisos.push(`${cinza.nome} (${preco(cinza.total)}): defer it again if you have not in this map`);
  else if (duvidas) avisos.push(duvidas === 1 ? 'One item shows "?": check its price first' : `${duvidas} items show "?": check their prices first`);
  const daReroll = rerolls !== 0 && (tributo === null || tributo >= REROLL);
  const doRei = rei ? 'offer the rest to the King' : '';

  if (bons.length) {
    const [{ i, verbo }, ...outros] = bons;
    const depois = outros.slice(0, 1).map((z) => `${z.verbo} ${z.i.nome}`);
    if (daReroll) depois.push('reroll if you have 1,000 left');
    else if (doRei) depois.push(doRei);
    return { titulo: `${SUGESTAO}${verbo} ${i.nome}`, sub: [porque(i, verbo, preco), ...(depois.length ? [`Then ${depois.join(' and ')}`] : []), ...avisos], alvo: i };
  }
  if (daReroll) {
    const motivo = tributo === null ? 'Nothing worth 1 div or more here. Could not read your tribute: it costs about 1,000' : `Nothing worth 1 div or more here. Leaves you about ${redondo(tributo - REROLL)} tribute`;
    return { titulo: SUGESTAO + (rerolls === null ? 'reroll, if you still can' : 'reroll'), sub: [motivo, ...avisos], alvo: null };
  }

  const motivo = rerolls === 0 ? 'No rerolls left' : `A reroll costs about 1,000 and you have ${milhar(tributo)}. If yours is cheaper, reroll first`;
  const { certos, talvez } = sobra(itens, tributo ?? 0);
  const diz = (i) => `${i.nome} (${preco(i.total)})`;
  const antes = certos.map(diz);
  if (talvez && antes.length < 2) antes.push(`${diz(talvez)} if it fits`);
  if (rei) return { titulo: `${SUGESTAO}offer your tribute to the King`, sub: [motivo, ...(antes.length ? [`First, take ${antes.join(' and ')}`] : []), ...avisos], alvo: null };
  const alvo = certos[0] ?? talvez ?? null;
  if (!alvo) return { titulo: 'Nothing left to take', sub: [`${motivo}. The King takes no tribute in this map`, ...avisos], alvo: null };
  return { titulo: `${SUGESTAO}spend the rest on ${alvo.nome}`, sub: [`${motivo}. The King takes no tribute in this map`, ...(antes.length > 1 ? [`Take ${antes.join(' and ')}`] : []), ...avisos], alvo };
}

module.exports = { sugerir, CUSTO };
