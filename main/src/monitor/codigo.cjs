'use strict';
// Código de monitoramento: um texto só, com todas as buscas, que ele cola e já monta a mesa.
//   CDR1.<base64url do gzip do JSON>
// Quem escreve é uma ferramenta de fora; quem lê é este arquivo, que trata o conteúdo como
// entrada de fora: tamanho limitado, só chaves conhecidas, e nada dele vira comando, caminho ou endereço.
// Também aceita o link de uma busca do site de trade, que hoje já carrega a consulta inteira (gzip em base64url).
const zlib = require('node:zlib');

const PREFIXO = 'CDR1.';
const CODIGO_RE = /CDR1\.([A-Za-z0-9_-]+)/;
const LINK_RE = /https:\/\/(?:www\.|br\.)?pathofexile\.com\/trade2\/search\/poe2\/([^/?#\s]{1,120})(?:\/([A-Za-z0-9_-]{4,16000}={0,2}))?(?:\/live)?\/?(?:\?([^#\s]*))?/i;
const MAX_JSON = 512 * 1024;
const MAX_CONSULTA = 24 * 1024;
const MAX_BUSCAS = 24;
const MAX_TEXTO = 400_000;
const MOEDAS = new Set(['exalted', 'chaos', 'divine']);
const LIGA_RE = /^[\p{L}\p{N} .'()&:_-]{1,80}$/u;

class CodigoInvalido extends Error {}

const objeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function abrir(pacote) {
  let json;
  try {
    json = zlib.gunzipSync(Buffer.from(pacote, 'base64url'), { maxOutputLength: MAX_JSON }).toString('utf8');
  } catch {
    throw new CodigoInvalido('O código chegou cortado ou alterado. Copie de novo, inteiro.');
  }
  try {
    return JSON.parse(json);
  } catch {
    throw new CodigoInvalido('O conteúdo do código não abriu. Peça um código novo a quem mandou.');
  }
}

// Só o que a busca do site entende. Número, texto curto, verdadeiro/falso, lista e objeto comum, até 8 níveis.
function copiaLimpa(v, nivel = 0) {
  if (nivel > 8) throw new CodigoInvalido('Uma das buscas do código tem um formato que eu não conheço.');
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new CodigoInvalido('Uma das buscas do código tem um número inválido.');
    return v;
  }
  if (typeof v === 'string') return v.slice(0, 200);
  if (Array.isArray(v)) return v.slice(0, 120).map((x) => copiaLimpa(x, nivel + 1));
  if (!objeto(v)) throw new CodigoInvalido('Uma das buscas do código tem um formato que eu não conheço.');
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (!/^[A-Za-z0-9_.]{1,60}$/.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = copiaLimpa(x, nivel + 1);
  }
  return out;
}

/**
 * A consulta sempre vai do mais barato para o mais caro e só com Instant Buyout (a compra dele é por Travel to
 * Hideout). O teto de preço sai daqui: no filtro do site ele esconderia anúncio em outra moeda.
 */
function consultaDoMonitor(bruta) {
  const corpo = objeto(bruta?.query) ? bruta.query : bruta;
  if (!objeto(corpo)) throw new CodigoInvalido('Uma das buscas do código veio vazia.');
  const q = copiaLimpa(corpo);
  q.status = { option: 'securable' };
  if (!Array.isArray(q.stats)) q.stats = [];
  if (!objeto(q.filters)) q.filters = {};
  const venda = q.filters.trade_filters?.filters;
  if (objeto(venda)) {
    delete venda.price;
    // Agrupar por vendedor esconderia o segundo item da mesma pessoa, que pode ser justamente o novo.
    delete venda.collapse;
    if (!Object.keys(venda).length) delete q.filters.trade_filters;
  }
  const temAlgo = q.name || q.type || q.term || q.stats.some((g) => Array.isArray(g?.filters) && g.filters.some((f) => f && f.disabled !== true)) || Object.keys(q.filters).length;
  if (!temAlgo) throw new CodigoInvalido('Uma das buscas do código não filtra nada.');
  const consulta = { query: q, sort: { price: 'asc' } };
  if (JSON.stringify(consulta).length > MAX_CONSULTA) throw new CodigoInvalido('Uma das buscas do código é grande demais.');
  return consulta;
}

function teto(v) {
  const valor = Number(v?.valor);
  const moeda = String(v?.moeda || '').toLowerCase();
  if (!(valor > 0 && valor < 1e6) || !MOEDAS.has(moeda)) return null;
  return { valor, moeda };
}

function lerPacote(dados) {
  if (!objeto(dados) || !Array.isArray(dados.buscas)) throw new CodigoInvalido('Esse código não tem nenhuma busca.');
  if (Number(dados.v) > 1) throw new CodigoInvalido('Esse código é de uma versão mais nova do app.');
  if (!dados.buscas.length) throw new CodigoInvalido('Esse código não tem nenhuma busca.');
  if (dados.buscas.length > MAX_BUSCAS) throw new CodigoInvalido(`Esse código tem ${dados.buscas.length} buscas; o limite é ${MAX_BUSCAS}.`);
  const liga = texto(dados.liga, 80);
  if (liga && !LIGA_RE.test(liga)) throw new CodigoInvalido('O nome da liga no código é inválido.');
  const ids = new Set();
  const buscas = dados.buscas.map((b, i) => {
    const nome = texto(b?.nome, 80) || `Busca ${i + 1}`;
    const limite = teto(b?.teto);
    if (!limite) throw new CodigoInvalido(`A busca "${nome}" veio sem preço máximo.`);
    let id = texto(b?.id, 60).replace(/[^A-Za-z0-9_-]/g, '-') || `busca-${i + 1}`;
    while (ids.has(id)) id += '-2';
    ids.add(id);
    return { id, nome, slot: texto(b?.slot, 30), porque: texto(b?.porque, 240), liga, teto: limite, alta: b?.alta === true, ativa: true, consulta: consultaDoMonitor(b?.consulta) };
  });
  return { tipo: 'codigo', nome: texto(dados.nome, 80), feitoEm: texto(dados.feitoEm, 40), liga, buscas };
}

// O preço máximo do link, quando houver, vira a sugestão de teto.
function tetoDoLink(corpo) {
  const p = corpo?.filters?.trade_filters?.filters?.price;
  const moeda = String(p?.option || 'exalted');
  return teto({ valor: p?.max, moeda: moeda === 'exalted_divine' ? 'exalted' : moeda });
}

function lerLink(m) {
  const liga = texto(decodeURIComponent(m[1]), 80);
  if (!LIGA_RE.test(liga)) throw new CodigoInvalido('O nome da liga no link é inválido.');
  let bruta = null;
  if (m[2]?.startsWith('H4sI')) bruta = abrir(m[2]);
  else {
    const q = new URLSearchParams(m[3] ?? '').get('q');
    if (q && q.length <= MAX_CONSULTA * 2) {
      try {
        bruta = JSON.parse(q);
      } catch {
        bruta = null;
      }
    }
  }
  if (!bruta) throw new CodigoInvalido('Esse link não traz a busca dentro dele. Abra a busca no site e copie o endereço de novo.');
  const corpo = objeto(bruta.query) ? bruta.query : bruta;
  const consulta = consultaDoMonitor(bruta);
  const nome = texto([typeof corpo.name === 'string' ? corpo.name : '', typeof corpo.type === 'string' ? corpo.type : ''].filter(Boolean).join(' '), 80) || 'Busca do site';
  return { tipo: 'link', nome: '', feitoEm: '', liga, buscas: [{ id: `link-${resumoCurto(JSON.stringify(consulta) + liga)}`, nome, slot: '', porque: '', liga, teto: tetoDoLink(corpo), alta: false, ativa: true, consulta }] };
}

function resumoCurto(s) {
  return require('node:crypto').createHash('sha1').update(s).digest('hex').slice(0, 10);
}

/**
 * Lê o que ele colou: o código (mesmo no meio de uma mensagem) ou um link de busca do site.
 * Busca vinda de link sem preço volta com `teto: null`, e a tela pede o valor.
 */
function ler(colado) {
  const bruto = String(colado ?? '').slice(0, MAX_TEXTO);
  if (!bruto.trim()) throw new CodigoInvalido('Cole o código de importação.');
  let m = CODIGO_RE.exec(bruto);
  if (m) {
    try {
      return lerPacote(abrir(m[1]));
    } catch (err) {
      // Chat que quebra linha no meio do código: junta os pedaços e tenta de novo.
      const junto = CODIGO_RE.exec(bruto.slice(m.index).replace(/\s+/g, ''));
      if (!junto || junto[1] === m[1]) throw err;
      return lerPacote(abrir(junto[1]));
    }
  }
  m = LINK_RE.exec(bruto);
  if (m) return lerLink(m);
  throw new CodigoInvalido('Isso não é um código de importação nem um link de busca do site de trade.');
}

/**
 * Busca montada na tela "Adicionar item". A consulta passa pela mesma limpeza do código importado. A liga fica vazia para
 * seguir a liga atual do app, e o id sai da consulta: a mesma busca duas vezes não vira duas cadeiras na mesa.
 */
function buscaManual(entrada) {
  if (!objeto(entrada)) throw new CodigoInvalido('Escolha o item ou um atributo.');
  const limite = teto(entrada.teto);
  if (!limite) throw new CodigoInvalido('Diga até quanto você paga.');
  const consulta = consultaDoMonitor(entrada.consulta);
  return { id: `item-${resumoCurto(JSON.stringify(consulta))}`, nome: texto(entrada.nome, 80) || 'Busca', slot: texto(entrada.slot, 30), porque: '', liga: '', teto: limite, alta: false, ativa: true, consulta };
}

/** Para os testes e para exportar a lista que está no app. */
function escrever({ nome = '', liga = '', buscas }) {
  const dados = { v: 1, nome, liga, feitoEm: new Date().toISOString(), buscas: buscas.map((b) => ({ id: b.id, nome: b.nome, slot: b.slot, porque: b.porque, teto: b.teto, alta: b.alta, consulta: b.consulta })) };
  return PREFIXO + zlib.gzipSync(Buffer.from(JSON.stringify(dados), 'utf8'), { level: 9 }).toString('base64url');
}

module.exports = { ler, escrever, buscaManual, consultaDoMonitor, CodigoInvalido, PREFIXO, MAX_BUSCAS };
