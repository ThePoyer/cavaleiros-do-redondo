'use strict';
// Do que foi lido ao que aparece: preço de 1 unidade em cada casa e, na faixa, quanto vale tudo e as pilhas que mais valem. No ritual a faixa
// é a dica do que fazer (guia-ritual.cjs).

const { sugerir } = require('./guia-ritual.cjs');

const NOME_DA_ABA = { currency1: 'Currency', fragments: 'Fragments', essences: 'Essences', runes1: 'Runes', runes2: 'Runes', soulcores: 'Soul Cores', idols: 'Idols', delirium: 'Delirium', ritual: 'Ritual', breach: 'Breach', expedition: 'Expedition', abyss: 'Abyss' };

/** "2.4 div" a partir de meio divine, "9 ex" abaixo. */
function escrever(div, exaltedPorDiv) {
  const n = (v) => (v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
  if (div >= 0.5) return n(div) + ' div';
  if (!(exaltedPorDiv > 0)) return String(Math.round(div * 100) / 100) + ' div';
  const ex = div * exaltedPorDiv;
  // O câmbio e a linha do Exalted vêm com um triz de diferença: 0,99 é 1.
  return ex < 0.95 ? '<1 ex' : n(ex) + ' ex';
}

/** Itens de mesma figura que não deu para separar saem com a faixa, e contam pelo mais barato. */
function daCasa(k, cotacao, ex) {
  if (!k.itens) return k.duvida ? { nome: '', preco: '', duvida: true, valor: 0, total: 0, semQtd: false } : null;
  const linhas = k.itens.map(([tipo, id]) => cotacao(tipo, id)).filter((l) => l?.value > 0);
  const valores = linhas.map((l) => l.value).sort((a, b) => a - b);
  if (!valores.length) return null;
  const de = escrever(valores[0], ex);
  const ate = escrever(valores.at(-1), ex);
  const nome = k.itens.length === 1 ? k.itens[0][2] : [...k.itens].map((i) => i[2]).sort((a, b) => a.length - b.length)[0] + ' (any type)';
  const preco = de === ate ? de + (linhas.some((l) => l.mais) ? '+' : '') : `${de.split(' ')[1] === ate.split(' ')[1] ? de.split(' ')[0] : de} to ${ate}`;
  return { nome, preco, duvida: false, valor: valores[0], ate: valores.at(-1), qtd: k.qtd ?? null, total: valores[0] * (k.qtd ?? 1), semQtd: !k.qtd };
}

/** O câmbio e a linha do próprio Chaos Orb vêm com um triz de diferença: 0,97 é 1. */
const TRIZ = 0.97;

/** Os dois cortes de Ajustes, de chaos para divine. Sem o câmbio do chaos não há corte: mostra tudo e não contorna nada. */
function corteDasMoedas(moedas, chaosPorDiv) {
  const emDiv = (v) => (chaosPorDiv > 0 && v > 0 ? v / chaosPorDiv : 0);
  return { mostrar: emDiv(moedas?.mostrar), contorno: emDiv(moedas?.contorno), chaos: moedas?.mostrar };
}

/** Um bloco pronto para a tela. No ritual, o contorno marca o item da dica; nas moedas, `corte` diz o que aparece e o que ganha contorno. */
function montar(bloco, cotacao, ex, altura, corte = null) {
  const casas = bloco.casas.map((k) => ({ k, v: daCasa(k, cotacao, ex) })).filter((z) => z.v);
  const pagas = casas.filter((z) => z.v.valor > 0).sort((a, b) => b.v.total - a.v.total);
  const duvidas = casas.filter((z) => z.v.duvida).length;
  const ritual = bloco.qual === 'ritual';
  const itens = pagas.map((z) => ({ z, nome: z.v.nome, qtd: z.v.qtd ?? 1, total: z.v.total, selo: z.k.selo ?? null }));
  const dica = ritual ? sugerir({ itens, ...bloco.topo, duvidas }, (v) => escrever(v, ex)) : null;
  const pilha = ({ v }) => `${v.qtd > 1 ? v.qtd + ' ' : ''}${v.nome} ${escrever(v.total, ex)}`;
  const passa = (v, minimo) => minimo > 0 && v >= minimo * TRIZ;
  const caro = (z) => !ritual && !z.v.duvida && passa(z.v.valor, corte?.contorno);
  // Figura que serve a mais de um item conta pelo mais caro: na dúvida aparece.
  const some = (z) => !ritual && !z.v.duvida && corte?.mostrar > 0 && !passa(z.v.ate, corte.mostrar) && !caro(z);
  const escondidas = casas.filter(some).length;
  let titulo = '';
  const sub = [];
  if (dica) {
    titulo = dica.titulo;
    sub.push(...dica.sub);
  } else if (pagas.length) {
    const onde = bloco.qual === 'inventario' ? 'Inventory' : bloco.aba ? NOME_DA_ABA[bloco.aba] : 'Stash';
    titulo = `${onde}: ${escrever(pagas.reduce((s, z) => s + z.v.total, 0), ex)} in total`;
    sub.push((pagas.length > 1 ? 'Worth most: ' : '') + pagas.slice(0, 3).map(pilha).join(', '));
    const semQtd = pagas.filter((z) => z.v.semQtd).length;
    if (semQtd) sub.push(semQtd === 1 ? 'Could not read one stack size: counted 1' : `Could not read ${semQtd} stack sizes: counted 1 each`);
    if (escondidas) sub.push(`${escondidas} without a label, under ${corte.chaos} chaos (${escrever(corte.mostrar, ex)}) each`);
    if (duvidas) sub.push(`${duvidas} with "?": price check to be sure`);
  }
  return {
    qual: bloco.qual,
    titulo,
    sub,
    casas: casas.filter((z) => !some(z)).map((z) => ({ x: z.k.x / altura, y: z.k.y / altura, w: (z.k.w ?? z.k.lado) / altura, h: (z.k.h ?? z.k.lado) / altura, preco: z.v.preco, duvida: z.v.duvida, pega: dica ? z === dica.alvo?.z : caro(z) })),
  };
}

module.exports = { montar, escrever, corteDasMoedas };
