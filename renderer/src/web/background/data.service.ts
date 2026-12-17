import { CURRENT_WAYSTONE_MODS, MAP_PROP_MODS } from '../map-check/map-mods-pt';
import { Injectable, computed, inject, signal } from '@angular/core';
import { ConfigService } from './config.service';
import { GAME_TERMS } from './game-terms';
import { swapGameTerms } from './game-text';
import type { MapModDef } from '../../parser/map-parser';

@Injectable({ providedIn: 'root' })
export class DataService {
  readonly mapMods = signal<MapModDef[]>([]);
  readonly namesPt = signal<{ classes: Record<string, string>; bases: Record<string, string>; uniques: Record<string, string>; areas: Record<string, string>; items: Record<string, string>; monsters: Record<string, string> }>({ classes: {}, bases: {}, uniques: {}, areas: {}, items: {}, monsters: {} });
  private cfg = inject(ConfigService);
  readonly loaded = signal(false);
  async load(): Promise<void> {
    if (this.loaded()) return;
    const mapMods = await fetch('data/map-mods.json').then((r) => r.json());
    try {
      const n = await fetch('data/names-pt.json').then((r) => r.json());
      this.namesPt.set({ classes: n.classes ?? {}, bases: n.bases ?? {}, uniques: n.uniques ?? {}, areas: n.areas ?? {}, items: n.items ?? {}, monsters: n.monsters ?? {} });
    } catch {
      /* no translation: stays in English */
    }
    this.mapMods.set([
      ...MAP_PROP_MODS.map((p) => ({ id: p.id, type: 'props' as const, patterns: [], prop: p.key })),
      ...(mapMods.mods as MapModDef[]).map((m) => ({ ...m, legacy: m.id !== '000' && !CURRENT_WAYSTONE_MODS.has(m.id) })),
    ]);
    this.loaded.set(true);
  }

  ptName(en: string, kind?: 'classes' | 'bases' | 'uniques' | 'areas' | 'items' | 'monsters'): string | undefined {
    const n = this.namesPt();
    if (!en) return undefined;
    if (kind) return n[kind][en];
    return n.uniques[en] ?? n.items[en] ?? n.monsters[en] ?? n.bases[en] ?? n.classes[en] ?? n.areas[en];
  }

  gameName(en: string, kind?: 'classes' | 'bases' | 'uniques' | 'areas' | 'items' | 'monsters'): string {
    if (this.namesMode() === 'en') return en;
    return this.ptName(en, kind) ?? en;
  }

  term(key: string, feminine = false): string {
    const t = GAME_TERMS[key];
    if (!t) return key;
    return this.namesMode() === 'pt' ? (feminine ? (t.ptF ?? t.pt) : t.pt) : t.en;
  }

  namesMode(): 'en' | 'pt' {
    return this.cfg.config().ui?.gameNames === 'pt' ? 'pt' : 'en';
  }

  private readonly ptPairs = computed(() => {
    const n = this.namesPt();
    const pairs: [string, string][] = [];
    for (const dict of [n.areas, n.monsters, n.items, n.uniques])
      for (const [en, pt] of Object.entries(dict)) if (en.length > 3 && pt && pt !== en) pairs.push([en, pt]);
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return pairs
      .sort((a, b) => b[0].length - a[0].length)
      .map(([en, pt]) => ({ en, pt, article: /^(O|A|Os|As) /.test(pt), re: new RegExp('(^|[^\\p{L}])(The )?' + esc(en) + '(?![\\p{L}])', 'gu') }));
  });

  localize(text: string): string {
    if (!text) return text;
    const mode = this.namesMode();
    const names = this.namesPt();
    const setup = mode + (this.cfg.config().ui?.lang ?? '');
    if (names !== this.localizeNames || setup !== this.localizeSetup) {
      this.localizeCache.clear();
      this.localizeNames = names;
      this.localizeSetup = setup;
    }
    const hit = this.localizeCache.get(text);
    if (hit !== undefined) return hit;
    const done = this.localizeRaw(text, mode);
    if (this.localizeCache.size > 2000) this.localizeCache.clear();
    this.localizeCache.set(text, done);
    return done;
  }

  private localizeCache = new Map<string, string>();
  private localizeNames: unknown = null;
  private localizeSetup = '';

  private localizeRaw(text: string, mode: 'en' | 'pt'): string {
    let out = text;
    if (mode === 'pt') {
      const english = this.cfg.config().ui?.lang === 'en';
      for (const { en, pt, article, re } of this.ptPairs()) {
        if (!out.includes(en)) continue;
        // An English "The" goes away when the Portuguese name brings its own article, or in Portuguese text.
        out = out.replace(re, (_m, pre: string, the?: string) => pre + (english && !article ? (the ?? '') : '') + pt);
      }
    }
    return swapGameTerms(out, mode);
  }
}
