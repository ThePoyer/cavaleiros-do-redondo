import { Injectable, signal } from '@angular/core';
import { bridge } from './bridge';
import type { AppConfig, SavedString } from './models';

const SEED_STRINGS: SavedString[] = [
  { id: 'seed-ms', name: 'Boots with movement speed', category: 'Vendor', variants: ['"movement speed"'] },
  { id: 'seed-res', name: 'Elemental resistances', category: 'Vendor', variants: ['"to (fire|cold|lightning) res"', '"all elemental res"'] },
  { id: 'seed-life', name: 'Maximum life', category: 'Vendor', variants: ['"to maximum life"'] },
  { id: 'seed-lvl', name: '+ level of skills', category: 'Vendor', variants: ['"level of all"'] },
];

/** Formato da configuração; sobe quando um padrão muda e precisa de conversão. */
const CONFIG_VERSION = 2;

/** Os nomes de exemplo que a versão em português gravava: só estes mudam de língua. O que ele mesmo escreveu fica como está. */
const SEEDS_ANTES: Record<string, string> = { 'seed-ms': 'Botas com velocidade de movimento', 'seed-res': 'Resistências elementais', 'seed-life': 'Vida máxima', 'seed-lvl': '+ nível de gemas' };

export const DEFAULT_CONFIG: AppConfig = {
  version: CONFIG_VERSION,
  // F2 e F9 não são usados pelo jogo, pelo Guia do Exilado nem pelo Discord dele; F6 é o do regex que ele já conhece.
  hotkeys: { priceCheck: 'F2', regexMenu: 'F6', templo: 'F4', ritual: 'F3', moedas: 'F5', openApp: 'F9' },
  overlay: { scale: 1 },
  monitor: { quadro: true, som: true, volume: 0.5, pos: null },
  templo: { objetivo: 'farm', arvore: 'incompleta' },
  // Medido no 12º dia da liga, com 1 chaos a 12 exalted; no começo de liga se baixa em Ajustes.
  moedas: { mostrar: 1, contorno: 10 },
  // `available` = Instant Buyout mais quem está online: só com Instant Buyout o preço de item raro sai de poucos anúncios.
  price: { league: '', exact: false, listing: 'available', coreCurrency: 'exalted', accountName: '', defaultAll: false, restoreClipboard: false },
  ui: { lang: 'en', gameNames: 'en', appScale: 1 },
  window: { startMinimized: false, openWithWindows: false },
  mapInfo: { ranks: {}, hidden: {}, profile: 'Padrão', profiles: {}, interest: { 'p-quantity': 3, 'p-rarity': 2, 'p-monsterRarity': 2 }, mins: {}, farmProfile: 'Currency', farmProfiles: {}, busca: { avoid: true, avoidSkulls: 3, find: true, minStars: 1, all: false }, prontas: [] },
  regex: { saved: [], seeded: false, quick: { onlyFavorites: true, closeAfter: true, remember: true } },
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// A null default (positions) takes any value; finite numbers only, since NaN breaks the sliders.
function sameType(base: unknown, v: unknown): boolean {
  if (base === null || base === undefined) return true;
  if (Array.isArray(base)) return Array.isArray(v);
  if (typeof base === 'number') return typeof v === 'number' && Number.isFinite(v);
  return typeof v === typeof base;
}

// A hand-edited file can hold anything: a value with the wrong type falls back to the default instead of crashing later.
function merge<T>(base: T, over: unknown): T {
  if (!isPlainObject(base)) return sameType(base, over) ? (over as T) : base;
  if (!isPlainObject(over)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = k in base ? merge(base[k], v) : v;
  return out as T;
}

// The farm stars are the player's own list: the saved one replaces the default instead of merging.
function withDefaults(stored: unknown): AppConfig {
  const cfg = merge(structuredClone(DEFAULT_CONFIG), stored ?? {});
  // Tecla que não existe mais sai do arquivo.
  cfg.hotkeys = Object.fromEntries(Object.entries(cfg.hotkeys).filter(([k]) => k in DEFAULT_CONFIG.hotkeys)) as unknown as AppConfig['hotkeys'];
  // Versão 2: o app passou a ser em inglês.
  if ((isPlainObject(stored) ? Number(stored['version'] ?? 1) : CONFIG_VERSION) < 2) {
    cfg.version = CONFIG_VERSION;
    cfg.ui.lang = 'en';
    cfg.regex.saved = cfg.regex.saved.map((s) => {
      const novo = SEED_STRINGS.find((x) => x.id === s.id);
      return novo && s.name === SEEDS_ANTES[s.id] ? { ...s, name: novo.name, category: s.category === 'Vendedor' ? novo.category : s.category } : s;
    });
  }
  const interest = isPlainObject(stored) && isPlainObject(stored['mapInfo']) ? stored['mapInfo']['interest'] : undefined;
  return isPlainObject(interest) ? { ...cfg, mapInfo: { ...cfg.mapInfo, interest: { ...(interest as Record<string, number>) } } } : cfg;
}

@Injectable({ providedIn: 'root' })
export class ConfigService {
  readonly config = signal<AppConfig>(structuredClone(DEFAULT_CONFIG));
  readonly loaded = signal(false);

  async load(): Promise<void> {
    const stored = await bridge.config.get();
    let cfg = withDefaults(stored);
    if (!cfg.regex.seeded) cfg = { ...cfg, regex: { ...cfg.regex, saved: [...cfg.regex.saved, ...SEED_STRINGS.filter((x) => !cfg.regex.saved.some((y) => y.id === x.id))], seeded: true } };
    if (JSON.stringify(stored ?? {}) !== JSON.stringify(cfg)) await bridge.config.set(cfg);
    this.config.set(cfg);
    this.loaded.set(true);
    bridge.config.onChanged((c) => this.config.set(withDefaults(c)));
  }

  update(fn: (c: AppConfig) => AppConfig): void {
    const next = fn(structuredClone(this.config()));
    this.config.set(next);
    void bridge.config.set(next);
  }

  patch<K extends Exclude<keyof AppConfig, 'version'>>(section: K, values: Partial<AppConfig[K]>): void {
    this.update((c) => ({ ...c, [section]: { ...c[section], ...values } }));
  }
}
