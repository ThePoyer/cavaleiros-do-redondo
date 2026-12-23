// Peso de cada mod e mínimo sem folga. Puro (scripts/test-importancia.mjs).
//
// O peso de cada mod foi medido no mercado, não escolhido: `pesos-mods.json` diz, por tipo de equipamento, quanto o preço
// sobe quando o mod está no máximo (tools/amostra_mercado.py colhe, tools/pesos_mods.mjs calcula). Aqui só se aplica ao
// item na mão: peso × quão alto é o valor dele. Até 21/12 o peso também escolhia de 1 a 4 mods para marcar; desde 22/12
// vêm marcados todos os prefixos e sufixos (pedido dele), e o peso ordena a lista e diz qual mod soltar primeiro.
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

// O que vem marcado se decide no create-presets.ts (desde 22/12: só os prefixos e sufixos do item comum). Aqui só se pesa cada
// filtro, para a lista pôr o que mais vale primeiro e o "soltar" saber qual mod sai antes.
function marcar(item: ParsedItem, plan: PricePlan, tabela: TabelaPesos | null): StatFilter[] {
  const categoria = CLASS_TO_CATEGORY[canonicalClass(item.itemClass)] ?? '';
  return plan.stats.map((s) => ({ ...s, peso: pesoDe(s, categoria, tabela) }));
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
