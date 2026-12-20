import { Injectable, signal } from '@angular/core';
import { bridge } from './bridge';
import type { AppConfig, SavedString } from './models';

const SEED_STRINGS: SavedString[] = [
  { id: 'seed-ms', name: 'Botas com velocidade de movimento', category: 'Vendedor', variants: ['"movement speed"'] },
  { id: 'seed-res', name: 'Resistências elementais', category: 'Vendedor', variants: ['"to (fire|cold|lightning) res"', '"all elemental res"'] },
  { id: 'seed-life', name: 'Vida máxima', category: 'Vendedor', variants: ['"to maximum life"'] },
  { id: 'seed-lvl', name: '+ nível de gemas', category: 'Vendedor', variants: ['"level of all"'] },
];

/** Formato da configuração; sobe quando um padrão muda e precisa de conversão. */
const CONFIG_VERSION = 1;

export const DEFAULT_CONFIG: AppConfig = {
  version: CONFIG_VERSION,
  // F2 e F9 não são usados pelo jogo, pelo Guia do Exilado nem pelo Discord dele; F6 é o do regex que ele já conhece.
  hotkeys: { priceCheck: 'F2', regexMenu: 'F6', templo: 'F4', openApp: 'F9' },
  overlay: { scale: 1 },
  monitor: { quadro: true, som: true, volume: 0.5, pos: null },
  templo: { objetivo: 'farm' },
  // `available` = Instant Buyout mais quem está online: só com Instant Buyout o preço de item raro sai de poucos anúncios.
  price: { league: '', exact: false, listing: 'available', coreCurrency: 'exalted', accountName: '', defaultAll: false, restoreClipboard: false },
  ui: { lang: 'pt-BR', gameNames: 'en', appScale: 1 },
  window: { startMinimized: false, openWithWindows: false },
  mapInfo: { ranks: {}, hidden: {}, profile: 'Padrão', profiles: {}, interest: { 'p-quantity': 3, 'p-rarity': 2, 'p-monsterRarity': 2 }, mins: {}, farmProfile: 'Currency', farmProfiles: {} },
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
