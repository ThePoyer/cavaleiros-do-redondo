// Quais mods vêm marcados. Puro (scripts/test-importancia.mjs).
//
// O peso de cada mod foi medido no mercado, não escolhido: `pesos-mods.json` diz, por tipo de equipamento, quanto o preço
// sobe quando o mod está no máximo (tools/amostra_mercado.py colhe, tools/pesos_mods.mjs calcula). Aqui só se aplica ao
// item na mão: peso × quão alto é o valor dele. Marcam-se os que explicam a maior parte do preço, de 1 a 4.
import type { ParsedItem } from '../../parser/item-parser';
import type { PricePlan, StatFilter } from './filters/interfaces';
import { CLASS_TO_CATEGORY, canonicalClass } from './filters/item-classes';

export interface PesoMod {
  /** Quanto o logaritmo do preço sobe com o mod no valor `topo`. */
  peso: number;
  topo: number;
  /** Em quantos itens da amostra ele apareceu. */
  n: number;
}
export interface TabelaPesos {
  medidoEm: string;
  /** Categoria do site ("accessory.amulet") → id do filtro → peso. `*` vale para as que não têm linha própria. */
  classes: Record<string, Record<string, PesoMod>>;
}

const MAX_MARCADOS = 4;
// Parte do peso total do item que os marcados precisam explicar.
const ALVO = 0.8;
// Abaixo disto (preço ~20% maior) o mod não muda o preço, só estreita a busca.
const PESO_MIN = 0.18;

// O total do item (pseudo ou propriedade) e as linhas que o formam são a mesma coisa contada duas vezes. Fica o total, que
// também encontra quem chega no mesmo número por outro caminho; as linhas vão para trás.
const TOTAL_DE: Record<string, RegExp> = {
  'pseudo.pseudo_total_energy_shield': /^# to maximum energy shield$/,
  'pseudo.pseudo_increased_energy_shield': /^#% increased maximum energy shield$/,
  'pseudo.pseudo_total_mana': /^# to maximum mana$/,
  'pseudo.pseudo_total_strength': /^# to strength$/,
  'pseudo.pseudo_total_dexterity': /^# to dexterity$/,
  'pseudo.pseudo_total_intelligence': /^# to intelligence$/,
  'pseudo.pseudo_total_all_attributes': /^# to all attributes$/,
  'prop.es': /^(# to maximum energy shield|#% increased (armour and |evasion and )?energy shield)$/,
  'prop.ar': /^(# to armour|#% increased armour( and (evasion|energy shield))?)$/,
  'prop.ev': /^(# to evasion rating|#% increased (armour and evasion|evasion( rating)?( and energy shield)?))$/,
  'prop.pdps': /^(#% increased physical damage|adds # to # physical damage)$/,
  'prop.edps': /^adds # to # (fire|cold|lightning) damage$/,
  'prop.crit': /^(#% increased (local )?critical hit chance|#% to critical hit chance)$/,
  'prop.aps': /^#% increased attack speed$/,
  'prop.spirit': /^(# to spirit|#% increased spirit)$/,
};

export function semRepetir(stats: readonly StatFilter[]): StatFilter[] {
  const regras = stats.filter((s) => !s.hidden).map((s) => TOTAL_DE[chaveDoFiltro(s)]).filter(Boolean);
  if (!regras.length) return [...stats];
  return stats.map((s) => (s.kind === 'stat' && s.tag !== 'pseudo' && s.tag !== 'rune' && s.tag !== 'implicit' && !s.enabled && regras.some((r) => r.test(s.key)) ? { ...s, hidden: true } : s));
}

/** O mesmo filtro em qualquer origem: "explicit.stat_1", "fractured.stat_1" e "desecrated.stat_1" são o mesmo mod. */
export function chaveDoFiltro(s: Pick<StatFilter, 'kind' | 'tradeId' | 'propKey'>): string {
  if (s.kind === 'prop') return 'prop.' + s.propKey;
  return s.tradeId.replace(/^(fractured|crafted|desecrated|sanctum)\./, 'explicit.');
}

export function pesoDe(s: StatFilter, categoria: string, tabela: TabelaPesos | null): number {
  if (!tabela || s.value === null) return 0;
  const k = chaveDoFiltro(s);
  const p = tabela.classes[categoria]?.[k] ?? tabela.classes['*']?.[k];
  if (!p || p.peso <= 0 || !(p.topo > 0)) return 0;
  return p.peso * Math.min(1.15, Math.max(0, s.value / p.topo));
}

function marcar(item: ParsedItem, plan: PricePlan, tabela: TabelaPesos | null): StatFilter[] {
  const categoria = CLASS_TO_CATEGORY[canonicalClass(item.itemClass)] ?? '';
  const comPeso = (item.rarity === 'Rare' && !plan.isWaystone ? semRepetir(plan.stats) : plan.stats).map((s) => ({ ...s, peso: pesoDe(s, categoria, tabela) }));
  // Único, tábua, relíquia, frasco e item de duas corrupções têm regra própria (create-presets.ts), que fica valendo.
  if (!tabela || item.rarity !== 'Rare' || plan.statsIgnored || plan.isWaystone || !tabela.classes[categoria]) return comPeso;
  // Mod somado num total (resistências) aparece como total ou como linha, nunca marcado dos dois jeitos.
  const ordem = comPeso.filter((s) => s.tag !== 'rune').sort((a, b) => (b.peso ?? 0) - (a.peso ?? 0));
  const total = ordem.reduce((t, s) => t + (s.hidden ? 0 : (s.peso ?? 0)), 0);
  const marcados = new Set<StatFilter>();
  let soma = 0;
  for (const s of ordem) {
    if (marcados.size >= MAX_MARCADOS || s.hidden || (s.peso ?? 0) < PESO_MIN) continue;
    if (marcados.size && soma >= total * ALVO) break;
    marcados.add(s);
    soma += s.peso ?? 0;
  }
  // Nada pesa: fica pelo menos o melhor, senão a busca devolve qualquer item da classe.
  if (!marcados.size) {
    const melhor = ordem.find((s) => !s.hidden && s.value !== null);
    if (melhor) marcados.add(melhor);
  }
  return comPeso.map((s) => (s.origin === 'corrupted' || s.option !== undefined ? s : { ...s, enabled: marcados.has(s) }));
}

/** O marcado de menor peso, quando há pelo menos dois (soltar o único deixaria a busca sem mod nenhum). */
export function maisFraco(stats: readonly StatFilter[]): StatFilter | null {
  const marcados = stats.filter((s) => s.enabled && !s.hidden);
  if (marcados.length < 2) return null;
  return marcados.reduce((a, b) => ((b.peso ?? 0) < (a.peso ?? 0) ? b : a));
}

/** Nível e contagem (+3 Minion Skills, +1 Charm Slot) não têm folga: com 10% a menos, +3 viraria busca de +2. */
export function marcarImportantes(...dados: Parameters<typeof marcar>): ReturnType<typeof marcar> {
  return marcar(...dados).map((f) => {
    const v = f.value;
    const semFolga = typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 10 && typeof f.min === 'number' && f.min < v;
    return semFolga ? { ...f, min: v } : f;
  });
}
