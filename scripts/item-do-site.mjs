// Transforma um anúncio da amostra (tools/amostra_mercado.py) no texto que o jogo põe no Ctrl+C, para o leitor de item do
// app trabalhar com itens reais aos milhares. Só para teste e para medir peso de mod.
import { CLASS_TO_CATEGORY } from '../renderer/src/web/price-check/filters/item-classes.ts';

const CLASSE_DE = Object.fromEntries(Object.entries(CLASS_TO_CATEGORY).map(([classe, cat]) => [cat, classe]).reverse());
const limpar = (s) => String(s ?? '').replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2');

// A amostra guarda a faixa do primeiro número do mod: ela entra como o jogo mostra, "44(39-45)%".
function comFaixa(texto, lo, hi) {
  if (lo == null || hi == null) return texto;
  const numeros = [...texto.matchAll(/[+-]?\d+(?:\.\d+)?/g)];
  if (numeros.length !== 1) return texto;
  const m = numeros[0];
  return texto.slice(0, m.index + m[0].length) + `(${lo}-${hi})` + texto.slice(m.index + m[0].length);
}

function cabecalho(m) {
  if (m.t === 'imp') return '{ Implicit Modifier }';
  if (m.t === 'run') return '{ Rune Modifier }';
  if (m.t === 'enc') return '{ Enhancement }';
  const tier = /^([PS])(\d+)/.exec(m.tier ?? '');
  const origem = m.o === 'fractured' ? 'Fractured ' : m.o === 'desecrated' ? 'Desecrated ' : m.o === 'crafted' ? 'Crafted ' : '';
  return `{ ${origem}${tier ? (tier[1] === 'P' ? 'Prefix' : 'Suffix') : 'Prefix'} Modifier "${m.n || 'x'}"${tier ? ` (Tier: ${tier[2]})` : ''} }`;
}

export function textoDoItem(x) {
  const blocos = [[`Item Class: ${CLASSE_DE[x.classe] ?? x.classe}`, 'Rarity: Rare', limpar(x.nome), limpar(x.base)]];
  const props = x.props.filter(([, v]) => v !== '').map(([n, v]) => `${limpar(n)}: ${limpar(v)}`);
  if (props.length) blocos.push(props);
  if (x.req?.length) blocos.push(['Requirements:', ...x.req.map(([n, v]) => `${limpar(n)}: ${v}`)]);
  if (x.sockets) blocos.push([`Sockets: ${Array(x.sockets).fill('S').join(' ')} `]);
  blocos.push([`Item Level: ${x.ilvl}`]);
  for (const t of ['enc', 'run', 'imp']) {
    const mods = x.mods.filter((m) => m.t === t);
    if (mods.length) blocos.push(mods.flatMap((m) => [cabecalho(m), ...comFaixa(limpar(m.d), m.lo, m.hi).split('\n')]));
  }
  const exp = x.mods.filter((m) => m.t === 'exp');
  if (exp.length) blocos.push(exp.flatMap((m) => [cabecalho(m), ...comFaixa(limpar(m.d), m.lo, m.hi).split('\n')]));
  if (x.corrompido) blocos.push(['Corrupted']);
  return blocos.map((b) => b.join('\n')).join('\n--------\n');
}
