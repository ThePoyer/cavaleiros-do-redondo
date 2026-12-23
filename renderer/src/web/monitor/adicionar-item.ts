// "Adicionar item" do monitor: o catálogo do site de trade vira sugestão, e a escolha vira a consulta que vai para a mesa.
// Sem Angular e sem import, para o teste rodar em Node puro (scripts/test-adicionar.mjs).

export interface DadosTrade {
  items: { id: string; entries: { type: string; text?: string; name?: string; flags?: { unique?: boolean } }[] }[];
  stats: { id: string; entries: { id: string; text: string }[] }[];
}

export interface OpcaoTipo {
  tipo: 'classe' | 'base' | 'unico';
  rotulo: string;
  detalhe: string;
  categoria?: string;
  base?: string;
  nome?: string;
  slot: string;
  busca: string;
}

export interface OpcaoAtributo {
  rotulo: string;
  detalhe: string;
  // Os ids que uma escolha nova usa: o pseudo, quando o site tem, ou só explicit, fractured e desecrated.
  ids?: string[];
  // Todo id do site com este texto (e o pseudo que soma): é o que se reconhece ao abrir uma busca para editar.
  todos?: string[];
  prop?: string;
  // Um atributo que o site não tem pronto: a caixa monta os mods dele por baixo (hoje, só os Charm Slots do cinto).
  total?: 'charm';
  // Mod difícil de achar: `usar` destaca o certo na lista, `dica` explica cada um, `ate` é o maior valor que existe à venda.
  usar?: boolean;
  dica?: string;
  ate?: number;
  busca: string;
}

export interface AtributoEscolhido extends OpcaoAtributo {
  chave: string;
  min: number | null;
}

/**
 * Os filtros do item que não são mod (pedido do grupo em 20/12: "+2 melee pra no máximo lv 36"). Nomes conferidos na lista
 * oficial do site (`/api/trade2/data/filters`, 20/12/2026). Nulo ou 'qualquer' não filtra.
 */
export interface Filtros {
  nivelAte: number | null;
  strAte: number | null;
  dexAte: number | null;
  intAte: number | null;
  ilvlMin: number | null;
  socketsMin: number | null;
  corrompido: 'qualquer' | 'nao' | 'sim';
}

export const SEM_FILTROS: Filtros = { nivelAte: null, strAte: null, dexAte: null, intAte: null, ilvlMin: null, socketsMin: null, corrompido: 'qualquer' };

// Cada número: grupo e chave do site, e se a caixa manda o mínimo ou o máximo.
const NUMEROS: readonly { campo: Exclude<keyof Filtros, 'corrompido'>; grupo: string; chave: string; lado: 'min' | 'max'; rotulo: string }[] = [
  { campo: 'nivelAte', grupo: 'req_filters', chave: 'lvl', lado: 'max', rotulo: 'level req up to' },
  { campo: 'strAte', grupo: 'req_filters', chave: 'str', lado: 'max', rotulo: 'Str req up to' },
  { campo: 'dexAte', grupo: 'req_filters', chave: 'dex', lado: 'max', rotulo: 'Dex req up to' },
  { campo: 'intAte', grupo: 'req_filters', chave: 'int', lado: 'max', rotulo: 'Int req up to' },
  { campo: 'ilvlMin', grupo: 'type_filters', chave: 'ilvl', lado: 'min', rotulo: 'item level' },
  { campo: 'socketsMin', grupo: 'equipment_filters', chave: 'rune_sockets', lado: 'min', rotulo: 'sockets' },
];

/** Algum filtro além do nível e do corrompido, que ficam sempre à vista: a caixa abre o "Mais filtros" sozinha. */
export const temMaisFiltros = (f: Filtros) => [f.strAte, f.dexAte, f.intAte, f.ilvlMin, f.socketsMin].some((n) => n !== null);

/** A linha da lista embaixo do nome: "level req up to 36", "item level 75+", "not corrupted". */
export function descreverFiltros(f: Filtros): string[] {
  const linhas = NUMEROS.filter((n) => f[n.campo] !== null).map((n) => (n.lado === 'max' ? `${n.rotulo} ${numero(f[n.campo]!)}` : `${n.rotulo} ${numero(f[n.campo]!)}+`));
  if (f.corrompido === 'nao') linhas.push('not corrupted');
  if (f.corrompido === 'sim') linhas.push('corrupted only');
  return linhas;
}

/** Tira da consulta os filtros que a caixa mostra. Forma que ela não escreveria (nível com mínimo e máximo) fica no resto. */
function tirarFiltros(q: Livre): Filtros {
  const f: Filtros = { ...SEM_FILTROS };
  for (const n of NUMEROS) {
    const g = q['filters']?.[n.grupo]?.['filters'];
    const v = g?.[n.chave];
    if (!v || typeof v !== 'object') continue;
    const chaves = Object.keys(v);
    if (chaves.length === 1 && chaves[0] === n.lado && typeof v[n.lado] === 'number') {
      f[n.campo] = v[n.lado];
      delete g[n.chave];
    }
  }
  const misc = q['filters']?.['misc_filters']?.['filters'];
  const opcao = misc?.['corrupted']?.['option'];
  if (misc && Object.keys(misc['corrupted'] ?? {}).length === 1 && (opcao === 'true' || opcao === 'false')) {
    f.corrompido = opcao === 'true' ? 'sim' : 'nao';
    delete misc['corrupted'];
  }
  return f;
}

export interface Catalogo {
  tipos: OpcaoTipo[];
  atributos: OpcaoAtributo[];
  // Texto de todo stat do site, inclusive os que a caixa não oferece (skill de sceptre, runa): serve ao aviso da edição.
  textos: Record<string, string>;
}

// Pedaço de consulta do site, como chega (JSON livre).
type Livre = Record<string, any>;

const copia = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

const GRUPOS_ITEM = new Set(['accessory', 'armour', 'weapon', 'jewel', 'flask']);
// Os tipos de mod que um item à venda pode ter. Runa, encantamento e santuário ficam de fora: confundem mais do que ajudam.
const TIPOS_MOD = new Set(['explicit', 'implicit', 'fractured', 'desecrated', 'crafted']);
// O que uma escolha nova procura: implicit e crafted só gastam filtro (implicit de Spirit nunca chega a 45 num amulet).
const TIPOS_DA_BUSCA = new Set(['explicit', 'fractured', 'desecrated']);
// "+# total maximum Energy Shield" e "# to maximum Energy Shield" viram a mesma chave.
const chavePseudo = (texto: string) =>
  normalizar(texto)
    .split(' ')
    .filter((w) => w !== 'total' && w !== 'to')
    .join(' ');
const SINGULAR: Record<string, string> = { Foci: 'Focus', Staves: 'Staff', Quarterstaves: 'Quarterstaff', Gloves: 'Gloves', Boots: 'Boots' };

// O número do topo do tooltip. As chaves são as que o price check já manda ao site (`equipment_filters`).
export const PROPRIEDADES: readonly { prop: string; rotulo: string; detalhe: string }[] = [
  { prop: 'spirit', rotulo: 'Spirit', detalhe: 'on the item itself, the number at the top' },
  { prop: 'es', rotulo: 'Energy Shield', detalhe: 'on the item itself, the number at the top' },
  { prop: 'ar', rotulo: 'Armour', detalhe: 'on the item itself, the number at the top' },
  { prop: 'ev', rotulo: 'Evasion Rating', detalhe: 'on the item itself, the number at the top' },
  { prop: 'block', rotulo: 'Block chance', detalhe: 'on the shield itself' },
  { prop: 'pdps', rotulo: 'Physical DPS', detalhe: 'on the weapon' },
];

// Charm Slot do cinto, medido no site em 16/12/2026 (1.0, Conquerors of Wraeclast): o implícito vai de 1 a 2 (nenhum com 3) e
// o extra, fraturado, é sempre +1 (841 cintos; com mínimo 2, nenhum). Cinto de 3 é a soma dos dois: 485 à venda.
// O id explicit acha também o mod fraturado.
const CHARM_DO_CINTO = 'implicit.stat_1416292992';
const CHARM_EXTRA = 'explicit.stat_554899692';
const CHARM_TOTAL: OpcaoAtributo = {
  rotulo: '# Charm Slots in total',
  detalhe: 'belt',
  total: 'charm',
  dica: 'The belt ones plus the extra one. A normal belt goes up to 3.',
  ate: 3,
  todos: [],
  busca: normalizar('Charm Slots in total Has Charm Slot belt'),
};

/**
 * Guia dos mods confusos: entra aqui, pelo texto exato do site, o mod que alguém do grupo não conseguir achar. Só com
 * número medido no site: marca errada é pior que nenhuma. `ids` troca os da regra geral.
 */
// Charm Slot: o certo é o do cinto (escolha dele em 16/12). A campanha já dá um, e o extra toma o lugar de um atributo melhor.
const GUIA: Record<string, { ids?: string[]; usar?: boolean; dica: string; ate?: number }> = {
  'Has # Charm Slot': { ids: [CHARM_DO_CINTO], usar: true, dica: 'The ones on the belt itself, which do not use up a stat. Goes up to 2.', ate: 2 },
  '# Charm Slot (Global)': { dica: 'The extra one, which takes the place of a stat. Always +1.', ate: 1 },
};

/**
 * Sem login, o site recusa a busca ("Query is too complex") quando filtros + grupos chegam a 20: medido em 16/12/2026 em 7
 * buscas (16 + 1 e 15 + 4 passaram; 16 + 4 não, com ou sem mínimo e base). Não deu para saber se grupo vazio conta: a caixa
 * não cria grupo vazio e para em 18, que passa nos dois casos.
 */
export const LIMITE_SEM_LOGIN = 18;

export function complexidade(consulta: { query: Livre }): number {
  const grupos = (consulta.query['stats'] ?? []) as Livre[];
  return grupos.reduce((n, g) => (g?.['filters']?.length ? n + g['filters'].length + 1 : n), 0);
}

/** Minúsculo, sem acento e sem símbolo: "+# to Level" e "level" se encontram. */
export function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `classes` é o CLASS_TO_CATEGORY do price check (passado de fora para este arquivo não ter import). */
export function montarCatalogo(dados: DadosTrade, classes: Record<string, string>): Catalogo {
  const tipos: OpcaoTipo[] = [];
  const categorias = new Set<string>();
  for (const [classe, categoria] of Object.entries(classes)) {
    if (categorias.has(categoria)) continue;
    categorias.add(categoria);
    const nome = SINGULAR[classe] ?? classe.replace(/s$/, '');
    tipos.push({ tipo: 'classe', rotulo: nome, detalhe: 'any base', categoria, slot: nome, busca: normalizar(`${nome} ${classe}`) });
  }
  const bases = new Set<string>();
  const unicos = new Set<string>();
  for (const grupo of dados.items ?? []) {
    if (!GRUPOS_ITEM.has(grupo.id)) continue;
    for (const e of grupo.entries ?? []) {
      if (e.flags?.unique && e.name) {
        if (unicos.has(e.name)) continue;
        unicos.add(e.name);
        tipos.push({ tipo: 'unico', rotulo: e.name, detalhe: `unique, ${e.type}`, nome: e.name, slot: '', busca: normalizar(`${e.name} ${e.type}`) });
      } else if (e.type && !bases.has(e.type)) {
        bases.add(e.type);
        tipos.push({ tipo: 'base', rotulo: e.type, detalhe: 'base', base: e.type, slot: '', busca: normalizar(e.type) });
      }
    }
  }
  const atributos: OpcaoAtributo[] = PROPRIEDADES.map((p) => ({ rotulo: p.rotulo, detalhe: p.detalhe, prop: p.prop, busca: normalizar(p.rotulo) }));
  // Mesmo texto com ids diferentes (o "# to Spirit" tem dois) vira uma opção só, e a busca aceita qualquer um deles.
  const porTexto = new Map<string, string[]>();
  const pseudos: { id: string; text: string }[] = [];
  const textos: Record<string, string> = {};
  for (const grupo of dados.stats ?? []) {
    for (const e of grupo.entries ?? []) textos[e.id] = e.text;
    if (grupo.id === 'pseudo') {
      for (const e of grupo.entries ?? []) pseudos.push(e);
      continue;
    }
    if (!TIPOS_MOD.has(grupo.id)) continue;
    for (const e of grupo.entries ?? []) {
      const ids = porTexto.get(e.text) ?? [];
      if (!ids.includes(e.id)) ids.push(e.id);
      porTexto.set(e.text, ids);
    }
  }
  // O pseudo soma o mod de todas as origens num filtro só: o site tem para Life, Mana, ES, resistência, atributo e Movement Speed.
  const pseudoPorChave = new Map(pseudos.map((e) => [chavePseudo(e.text), e.id]));
  const usados = new Set<string>();
  for (const [texto, todos] of porTexto) {
    const pseudo = pseudoPorChave.get(chavePseudo(texto));
    const daBusca = todos.filter((id) => TIPOS_DA_BUSCA.has(id.split('.')[0]));
    const so = (tipo: string) => todos.every((id) => id.startsWith(tipo + '.'));
    if (pseudo) {
      usados.add(pseudo);
      atributos.push({ rotulo: texto, detalhe: 'sum of every mod on the item', ids: [pseudo], todos: [...todos, pseudo], busca: normalizar(texto) });
    } else {
      atributos.push({ rotulo: texto, detalhe: so('implicit') ? 'implicit' : '', ids: daBusca.length ? daBusca : todos, todos, busca: normalizar(texto) });
    }
  }
  for (const e of pseudos) if (!usados.has(e.id)) atributos.push({ rotulo: e.text, detalhe: 'sum of every mod on the item', ids: [e.id], todos: [e.id], busca: normalizar(e.text) });
  for (const o of atributos) {
    const g = GUIA[o.rotulo];
    if (g) Object.assign(o, g);
  }
  if (textos[CHARM_DO_CINTO] && textos[CHARM_EXTRA]) atributos.push(CHARM_TOTAL);
  return { tipos, atributos, textos };
}

/** Todas as palavras digitadas têm que estar na opção. Número digitado ("+4 minion") não atrapalha: o mínimo vem depois. */
export function filtrar<T extends { busca: string; rotulo: string; usar?: boolean }>(lista: readonly T[], consulta: string, max = 40): T[] {
  const termos = normalizar(consulta)
    .split(' ')
    .filter((t) => t && !/^\d+$/.test(t));
  if (!termos.length) return [];
  // A frase digitada inteira vale mais que a primeira palavra: "minion skills" acha "Level of all Minion Skills" antes de
  // "Minions deal ... with Command Skills", que só começa parecido.
  const frase = termos.join(' ');
  const nota = (o: T) => (o.usar ? -4 : 0) + (o.busca.includes(frase) ? 0 : 2) + (o.busca.startsWith(termos[0]) ? 0 : 1);
  return lista
    .filter((o) => termos.every((t) => o.busca.includes(t)))
    .sort((a, b) => nota(a) - nota(b) || a.rotulo.length - b.rotulo.length)
    .slice(0, max);
}

/** "4", "4.5", "4,5", "1,250" ou vazio (sem número). Vírgula com três dígitos depois é milhar; sozinha, é decimal: quem joga daqui digita assim. */
export function lerNumero(s: string): number | null {
  const texto = String(s ?? '').trim();
  const limpo = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(texto) ? texto.replaceAll(',', '') : texto.replace(',', '.');
  if (!limpo) return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

export const numero = (n: number) => String(Math.round(n * 100) / 100);

/** A consulta no formato do site: sempre Instant Buyout, do mais barato para o mais caro. */
export function montarConsulta(tipo: OpcaoTipo | null, atributos: readonly AtributoEscolhido[], resto: Livre = {}, extras: Filtros = SEM_FILTROS) {
  const todos: { id: string; value?: { min: number } }[] = [];
  const grupos: { type: 'count'; value: { min: number }; filters: { id: string; value?: { min: number } }[] }[] = [];
  const equipamento: Record<string, { min: number }> = {};
  for (const a of atributos) {
    const valor = a.min !== null && Number.isFinite(a.min) ? { min: a.min } : undefined;
    if (a.prop) {
      // Propriedade sem número quer dizer "tem": Spirit 1 ou mais.
      equipamento[a.prop] = valor ?? { min: 1 };
      continue;
    }
    if (a.total === 'charm') {
      const n = a.min ?? 1;
      const doCinto = { id: CHARM_DO_CINTO, value: { min: Math.min(2, Math.max(1, n)) } };
      // 1: todo cinto. 2: dois do cinto, ou um mais o extra. 3: dois do cinto e o extra.
      if (n <= 1) todos.push(doCinto);
      else if (n <= 2) grupos.push({ type: 'count', value: { min: 1 }, filters: [doCinto, { id: CHARM_EXTRA, value: { min: 1 } }] });
      else todos.push(doCinto, { id: CHARM_EXTRA, value: { min: n - 2 } });
      continue;
    }
    const filtros = (a.ids ?? []).map((id) => (valor ? { id, value: valor } : { id }));
    if (filtros.length === 1) todos.push(filtros[0]);
    else if (filtros.length > 1) grupos.push({ type: 'count', value: { min: 1 }, filters: filtros });
  }
  const filters: Record<string, unknown> = {};
  if (tipo?.tipo === 'classe' && tipo.categoria) filters['type_filters'] = { filters: { category: { option: tipo.categoria } } };
  if (Object.keys(equipamento).length) filters['equipment_filters'] = { filters: equipamento };
  for (const n of NUMEROS) {
    const v = extras[n.campo];
    if (v === null || !Number.isFinite(v)) continue;
    const g = ((filters[n.grupo] as Livre | undefined) ??= { filters: {} }) as Livre;
    g['filters'][n.chave] = { [n.lado]: v };
  }
  if (extras.corrompido !== 'qualquer') filters['misc_filters'] = { filters: { corrupted: { option: extras.corrompido === 'sim' ? 'true' : 'false' } } };
  // Grupo vazio não vai: pode contar no limite do site.
  const query: Record<string, unknown> = { status: { option: 'securable' }, stats: [...(todos.length ? [{ type: 'and', filters: todos }] : []), ...grupos], filters };
  if (tipo?.tipo === 'base' && tipo.base) query['type'] = tipo.base;
  if (tipo?.tipo === 'unico' && tipo.nome) query['name'] = tipo.nome;
  // O que a caixa não mostra (raridade, a skill do sceptre, filtro feito no site) volta como estava; o que a caixa mostra vence.
  const extra = copia(resto) ?? {};
  if (Array.isArray(extra['stats'])) (query['stats'] as unknown[]).push(...extra['stats']);
  for (const [k, g] of Object.entries((extra['filters'] ?? {}) as Livre)) {
    const atual = filters[k] as Livre | undefined;
    filters[k] = atual?.['filters'] && g?.['filters'] ? { ...g, filters: { ...g['filters'], ...atual['filters'] } } : (atual ?? g);
  }
  if (!tipo) for (const k of ['type', 'name']) if (typeof extra[k] === 'string') query[k] = extra[k];
  for (const [k, v] of Object.entries(extra)) if (!['stats', 'filters', 'type', 'name', 'status'].includes(k) && !(k in query)) query[k] = v;
  return { query, sort: { price: 'asc' } };
}

/** Um atributo com o mínimo dentro: "+4 to Level of all Minion Skills", "40% increased Spirit", "Spirit 100+". */
export function rotuloComMin(a: AtributoEscolhido): string {
  if (a.prop) return a.min !== null ? `${a.rotulo} ${numero(a.min)}+` : a.rotulo;
  // O site escreve "# to Level" e "#% to Fire"; o jogo mostra "+4 to Level" e "+30% to Fire".
  return a.min !== null ? a.rotulo.replace(/^#(%?) to /, '+#$1 to ').replace('#', numero(a.min)) : a.rotulo;
}

/** Só o nome do item (pedido dele em 16/12): os atributos aparecem na linha de baixo. Sem item, os atributos viram o nome. */
export function nomeAutomatico(tipo: OpcaoTipo | null, atributos: readonly AtributoEscolhido[]): string {
  return (tipo ? tipo.rotulo : atributos.map(rotuloComMin).join(', ')).slice(0, 80);
}

/** A lista embaixo do nome: o que a busca procura, um por linha, lido do mesmo jeito que a edição lê. */
export function resumoDaBusca(consulta: unknown, cat: Catalogo): string[] {
  const { atributos, filtros, resto } = lerConsulta(consulta, cat);
  return [...atributos.map(rotuloComMin), ...descreverFiltros(filtros), ...descreverResto(resto, cat)];
}

const soMin = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === 'object' && Object.keys(v as object).every((k) => k === 'min') && ['number', 'undefined'].includes(typeof (v as Livre)['min']));
const minDe = (v: unknown): number | null => (v && typeof (v as Livre)['min'] === 'number' ? ((v as Livre)['min'] as number) : null);

/**
 * O caminho de volta, para editar: a consulta de uma busca vira item e atributos da caixa. O que a caixa não sabe mostrar
 * fica em `resto` e volta igual no `montarConsulta`: editar e salvar sem mexer em nada devolve a mesma busca.
 */
export function lerConsulta(corpo: unknown, cat: Catalogo): { tipo: OpcaoTipo | null; atributos: AtributoEscolhido[]; filtros: Filtros; resto: Livre } {
  const bruto = corpo && typeof corpo === 'object' && 'query' in (corpo as Livre) ? (corpo as Livre)['query'] : corpo;
  const q: Livre = copia(bruto && typeof bruto === 'object' ? (bruto as Livre) : {});
  delete q['status'];
  let tipo: OpcaoTipo | null = null;
  if (typeof q['name'] === 'string') {
    tipo = cat.tipos.find((t) => t.tipo === 'unico' && t.nome === q['name']) ?? null;
    // Unique vai só pelo nome: a base dele não estreita nada.
    if (tipo) {
      delete q['name'];
      delete q['type'];
    }
  }
  if (!tipo && typeof q['type'] === 'string') {
    tipo = cat.tipos.find((t) => t.tipo === 'base' && t.base === q['type']) ?? null;
    if (tipo) delete q['type'];
  }
  const tf = q['filters']?.['type_filters']?.['filters'];
  if (!tipo && tf?.['category']?.['option']) {
    tipo = cat.tipos.find((t) => t.tipo === 'classe' && t.categoria === tf['category']['option']) ?? null;
    if (tipo) delete tf['category'];
  }
  const atributos: AtributoEscolhido[] = [];
  const usados = new Set<string>();
  const charm = tirarCharmTotal(q);
  const total = charm ? cat.atributos.find((a) => a.total === 'charm') : undefined;
  if (total) atributos.push({ ...total, chave: 'total:charm', min: charm });
  const pegar = (o: OpcaoAtributo, ids: string[] | undefined, min: number | null): boolean => {
    const chave = o.prop ? 'prop:' + o.prop : (ids ?? []).join(',');
    if (usados.has(chave)) return false;
    usados.add(chave);
    // Os ids que a busca já usava ficam (um código pode usar só parte deles): salvar não alarga a busca calado.
    atributos.push({ ...o, ...(ids ? { ids } : {}), chave, min });
    return true;
  };
  const ef = q['filters']?.['equipment_filters']?.['filters'];
  if (ef) {
    for (const p of PROPRIEDADES) {
      const o = cat.atributos.find((a) => a.prop === p.prop);
      if (o && ef[p.prop] !== undefined && soMin(ef[p.prop]) && pegar(o, undefined, minDe(ef[p.prop]))) delete ef[p.prop];
    }
  }
  const porId = new Map<string, OpcaoAtributo>();
  for (const o of cat.atributos) for (const id of o.todos ?? o.ids ?? []) if (!porId.has(id)) porId.set(id, o);
  // A caixa antiga (até 16/12) punha todos os ids do mod: essa forma encolhe para a de hoje, que cabe no limite do site.
  const mesmo = (a: string[], b: string[] | undefined) => !!b && a.length === b.length && a.every((x) => b.includes(x));
  const idsDe = (o: OpcaoAtributo, ids: string[]) => (mesmo(ids, (o.todos ?? []).filter((x) => !x.startsWith('pseudo.'))) ? (o.ids ?? ids) : ids);
  const sobra: Livre[] = [];
  for (const g of Array.isArray(q['stats']) ? (q['stats'] as Livre[]) : []) {
    const filtros: Livre[] = Array.isArray(g?.['filters']) ? g['filters'] : [];
    if (g?.['type'] === 'and') {
      const resta = filtros.filter((f) => {
        const o = f && !f['disabled'] && soMin(f['value']) ? porId.get(f['id']) : undefined;
        return !(o && pegar(o, [f['id']], minDe(f['value'])));
      });
      if (resta.length) sobra.push({ ...g, filters: resta });
      continue;
    }
    // "Basta um" com o mesmo mod e o mesmo mínimo em todos (o "# to Spirit" em explicit, fractured e desecrated) vira um atributo.
    const opcoes = new Set(filtros.map((f) => porId.get(f?.['id'])));
    const valores = new Set(filtros.map((f) => JSON.stringify(f?.['value'] ?? null)));
    const [o] = [...opcoes];
    const contaUm = g?.['type'] === 'count' && JSON.stringify(g['value']) === JSON.stringify({ min: 1 });
    const umMod = filtros.length > 0 && opcoes.size === 1 && !!o && valores.size === 1 && filtros.every((f) => f && !f['disabled'] && soMin(f['value']));
    if (contaUm && umMod && o && pegar(o, idsDe(o, filtros.map((f) => f['id'] as string)), minDe(filtros[0]['value']))) continue;
    sobra.push(g);
  }
  if (sobra.length) q['stats'] = sobra;
  else delete q['stats'];
  const filtros = tirarFiltros(q);
  return { tipo, atributos, filtros, resto: limpo(q) };
}

/** Acha na consulta os Charm Slots que o `montarConsulta` escreveu, tira de lá e devolve o total (0: não tem). */
function tirarCharmTotal(q: Livre): number {
  const stats = (Array.isArray(q['stats']) ? q['stats'] : []) as Livre[];
  const ler = (g: Livre, id: string): Livre | undefined => {
    const f = ((g?.['filters'] ?? []) as Livre[]).filter((x) => x?.['id'] === id && !x['disabled'] && soMin(x['value']) && minDe(x['value']) !== null);
    return f.length === 1 ? f[0] : undefined;
  };
  for (const g of stats) {
    const cinto = ler(g, CHARM_DO_CINTO);
    const extra = ler(g, CHARM_EXTRA);
    if (!cinto || !extra || minDe(cinto['value']) !== 2) continue;
    const n = minDe(extra['value']) as number;
    if (g['type'] === 'count' && JSON.stringify(g['value']) === JSON.stringify({ min: 1 }) && g['filters'].length === 2 && n === 1) {
      q['stats'] = stats.filter((x) => x !== g);
      return 2;
    }
    if (g['type'] === 'and') {
      g['filters'] = (g['filters'] as Livre[]).filter((f) => f !== cinto && f !== extra);
      return 2 + n;
    }
  }
  return 0;
}

/** O mínimo passou do que existe: a busca rodaria para sempre sem achar nada. */
export function avisoDoMinimo(a: AtributoEscolhido): string {
  return a.ate !== undefined && a.min !== null && a.min > a.ate ? `Normal items go up to ${numero(a.ate)}. With ${numero(a.min)} it finds nothing.` : '';
}

/** Tira grupo de filtro que ficou vazio. */
function limpo(q: Livre): Livre {
  for (const [k, g] of Object.entries((q['filters'] ?? {}) as Livre)) {
    if (g && typeof g === 'object' && g['filters'] && !Object.keys(g['filters']).length) delete q['filters'][k];
  }
  if (q['filters'] && !Object.keys(q['filters']).length) delete q['filters'];
  return q;
}

/** Trocou o item: o tipo antigo que a caixa não mostrava (base, unique, classe) sai junto. */
export function semTipo(resto: Livre): Livre {
  const r = copia(resto) ?? {};
  delete r['type'];
  delete r['name'];
  const tf = r['filters']?.['type_filters']?.['filters'];
  if (tf) delete tf['category'];
  return limpo(r);
}

/** O aviso da edição: "Esta busca também filtra: ...". */
export function descreverResto(resto: Livre, cat: Catalogo): string[] {
  const faixa = (v: unknown) => {
    const mn = (v as Livre | undefined)?.['min'];
    const mx = (v as Livre | undefined)?.['max'];
    return mn != null && mx != null ? ` (${mn} to ${mx})` : mn != null ? ` (${mn}+)` : mx != null ? ` (up to ${mx})` : '';
  };
  const itens: string[] = [];
  for (const g of (resto['stats'] ?? []) as Livre[]) for (const f of (g?.['filters'] ?? []) as Livre[]) itens.push((cat.textos[f?.['id']] ?? f?.['id'] ?? 'filter') + faixa(f?.['value']));
  const tf = resto['filters']?.['type_filters']?.['filters'] ?? {};
  if (tf['rarity']?.['option']) itens.push('rarity ' + tf['rarity']['option']);
  if (tf['category']?.['option']) itens.push('class ' + tf['category']['option']);
  if (tf['ilvl']) itens.push('item level' + faixa(tf['ilvl']));
  for (const [k, v] of Object.entries((resto['filters']?.['equipment_filters']?.['filters'] ?? {}) as Livre)) itens.push(k + faixa(v));
  for (const k of Object.keys(resto['filters'] ?? {})) if (!['type_filters', 'equipment_filters'].includes(k)) itens.push('site filter: ' + k.replace('_filters', ''));
  if (typeof resto['type'] === 'string') itens.push('base ' + resto['type']);
  if (typeof resto['name'] === 'string') itens.push(resto['name']);
  return itens;
}
