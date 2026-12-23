'use strict';
// Primeira abertura: traz do Guia do Exilado instalado as buscas de regex e os perfis de mapa dele. Só lê o arquivo do Guia;
// nada é mudado lá. Cada campo é conferido, porque o arquivo é de outro programa e pode ter sido mexido à mão.
const fs = require('node:fs');
const path = require('node:path');

const MAX_SALVAS = 200;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

function busca(s) {
  if (!isObj(s)) return null;
  const variants = (Array.isArray(s.variants) ? s.variants : []).filter((v) => typeof v === 'string' && v).slice(0, 10).map((v) => v.slice(0, 500));
  const id = texto(s.id, 80);
  if (!id || !variants.length) return null;
  const out = { id, name: texto(s.name, 80) || 'Search', category: texto(s.category, 60), variants };
  if (s.fav === true) out.fav = true;
  if (['tablet', 'relic', 'base'].includes(s.kind)) out.kind = s.kind;
  if (isObj(s.sel)) out.sel = s.sel;
  return out;
}

const numeros = (v) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k, n]) => k.length < 60 && Number.isFinite(n)).slice(0, 500)) : {});

/** Devolve a parte da configuração que dá para aproveitar, ou null. */
function herdarDoGuia(config) {
  if (!isObj(config)) return null;
  const salvas = (Array.isArray(config.regex?.saved) ? config.regex.saved : []).map(busca).filter(Boolean).slice(0, MAX_SALVAS);
  if (!salvas.length) return null;
  const q = isObj(config.regex.quick) ? config.regex.quick : {};
  const out = { regex: { saved: salvas, seeded: true, quick: { onlyFavorites: q.onlyFavorites !== false, closeAfter: q.closeAfter !== false, remember: q.remember !== false, ...(typeof q.lastId === 'string' ? { lastId: q.lastId } : {}) } } };
  const m = config.mapInfo;
  if (isObj(m) && isObj(m.ranks)) out.mapInfo = { ranks: numeros(m.ranks), hidden: isObj(m.hidden) ? Object.fromEntries(Object.entries(m.hidden).filter(([, v]) => typeof v === 'boolean')) : {}, interest: numeros(m.interest), mins: numeros(m.mins) };
  if (config.ui?.gameNames === 'pt') out.ui = { gameNames: 'pt' };
  return out;
}

function lerDoGuia(appData) {
  try {
    const arquivo = path.join(appData, 'guia-do-exilado', 'config.json');
    if (fs.statSync(arquivo).size > 5 * 1024 * 1024) return null;
    return herdarDoGuia(JSON.parse(fs.readFileSync(arquivo, 'utf8').replace(/^﻿/, '')));
  } catch {
    return null;
  }
}

module.exports = { herdarDoGuia, lerDoGuia };
