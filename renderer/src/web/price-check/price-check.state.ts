import { Injectable, computed, inject, signal } from '@angular/core';
import { parseItem, type ParsedItem } from '../../parser/item-parser';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import { I18n } from '../i18n/i18n';
import { ItemLangService } from '../item-check/item-lang.service';
import { applyRange } from './filters/adjust-filters';
import { buildPlan } from './filters/create-plan';
import { GameTextService } from './game-text.service';
import type { ItemFilterState, ListedOption, Listing, PricePlan, StatFilter } from './filters/interfaces';
import { marcarImportantes, maisFraco } from './importancia';
import { PesosService } from './pesos.service';
import { recomendar } from './recomendado';
import { PriceDataService } from './trade/price-data.service';
import { PriceService } from './trade/price.service';

// 100% takes the minimum of its defense and damage down to 0.
const NORMAL_ITEM_RANGE_PCT = 100;
/** "Iguais ou melhores" com 10% de folga no número do mod: um +78 compara com +71 para cima. */
const BROAD_PCT = 10;

@Injectable()
export class PriceCheckState {
  // Each unrecognised line is logged once per session, so re-checking an item does not flood debug.log.
  private readonly loggedUnmatched = new Set<string>();
  private cfg = inject(ConfigService);
  private i18n = inject(I18n);
  private data = inject(PriceDataService);
  private svc = inject(PriceService);
  private itemLang = inject(ItemLangService);
  private game = inject(GameTextService);
  private pesos = inject(PesosService);

  readonly item = signal<ParsedItem | null>(null);
  readonly plan = signal<PricePlan | null>(null);
  readonly listing = signal<Listing>('available');
  /** Algo mudou depois da última busca: o preço na tela é da busca antiga. */
  readonly dirty = signal(false);
  readonly preparing = signal(false);
  readonly problem = signal<string | null>(null);
  readonly pinned = signal(false);
  readonly maisFiltros = signal(false);
  readonly maisMods = signal(false);

  readonly isExact = computed(() => !!this.cfg.config().price.exact);

  /** O preço de venda, calculado dos anúncios que estão na tela. */
  readonly recomendacao = computed(() => {
    if (this.plan()?.mode !== 'search') return null;
    const r = this.svc.porDivine();
    return recomendar(this.svc.listings(), r);
  });

  /** O mod marcado que menos pesa: é o primeiro a soltar quando ninguém vende um igual. */
  readonly soltavel = computed(() => maisFraco(this.plan()?.stats ?? []));

  rangePct(): number {
    // Normal item: the price is the base, so defense and damage start at 0 instead of narrowing the search.
    if (this.item()?.rarity === 'Normal') return NORMAL_ITEM_RANGE_PCT;
    return this.isExact() ? 0 : BROAD_PCT;
  }

  // When a newer check starts, older ones give up after each wait.
  private checkNo = 0;

  async start(text: string): Promise<void> {
    const check = ++this.checkNo;
    try {
      await this.startCheck(text, check);
    } catch {
      // An unexpected error must not leave the window stuck on "preparing" with no message.
      if (check !== this.checkNo) return;
      this.preparing.set(false);
      this.problem.set(this.i18n.t('price.unexpected'));
    }
  }

  private async startCheck(text: string, check: number): Promise<void> {
    this.preparing.set(false);
    this.pinned.set(false);
    this.problem.set(null);
    this.maisFiltros.set(false);
    this.maisMods.set(false);
    this.dirty.set(false);
    this.plan.set(null);
    this.item.set(null);
    this.rarityPicked.set(false);
    bridge.price.tip(null, 0);
    this.svc.reset();
    this.game.prepare();
    // Portuguese client: translate the item text into the English format before reading.
    if (this.itemLang.isPt(text)) {
      this.preparing.set(true); // the first time downloads the Portuguese lists (a few seconds)
      const lerr = await this.itemLang.load();
      if (check !== this.checkNo) return;
      this.preparing.set(false);
      if (lerr) {
        this.problem.set(lerr);
        return;
      }
    }
    const parsed = parseItem(this.itemLang.translate(text));
    this.item.set(parsed);
    if (!parsed) {
      this.problem.set(this.i18n.t('price.notItem'));
      return;
    }
    this.listing.set(this.cfg.config().price.listing);
    this.svc.syncLeague();
    this.preparing.set(true);
    const [err] = await Promise.all([this.svc.prepare(), this.pesos.load()]);
    if (check !== this.checkNo) return;
    this.preparing.set(false);
    if (err) {
      this.problem.set(err);
      return;
    }
    const plan = this.montar(parsed);
    this.plan.set(plan);
    // Lines the site did not recognise go to debug.log, so a player's report shows which mod failed.
    const fresh = plan.unmatched.filter((x) => !this.loggedUnmatched.has(x));
    fresh.forEach((x) => this.loggedUnmatched.add(x));
    if (fresh.length) bridge.price.logUnmatched(fresh.map((x) => ({ id: parsed.itemClass, text: x })));
    if (plan.mode === 'unsupported') {
      this.problem.set(plan.reason ? this.i18n.t(plan.reason, { cls: plan.reasonArg ?? '?' }) : this.i18n.t('price.unsupported'));
      return;
    }
    await this.search();
  }

  private montar(item: ParsedItem, preset: 'pseudo' | 'base' = 'pseudo'): PricePlan {
    const plan = buildPlan(item, this.data, this.rangePct(), preset);
    return plan.mode === 'search' && plan.preset !== 'base' ? { ...plan, stats: marcarImportantes(item, plan, this.pesos.tabela()) } : plan;
  }

  // The rarity, currency and date the player picked stay.
  rebuild(preset: 'pseudo' | 'base'): void {
    const it = this.item();
    if (!it) return;
    const prev = this.plan()?.filters;
    const next = this.montar(it, preset);
    const picked = prev && this.rarityPicked() ? { rarity: prev.rarity } : {};
    this.plan.set(prev ? { ...next, filters: { ...next.filters, ...picked, currency: prev.currency, listed: prev.listed } } : next);
  }

  // Set by the rarity selector, cleared for each new item.
  readonly rarityPicked = signal(false);

  // `force`: a result option changed; it runs at once and the search still running is dropped.
  async search(force = false): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    // A search is still running: what changed now is not in it, so the "search again" state stays on.
    if (this.svc.busy() && !force) {
      this.dirty.set(true);
      return;
    }
    this.dirty.set(false);
    bridge.price.tip(null, 0);
    await this.svc.run(plan, this.listing());
  }

  touch(): void {
    this.plan.update((p) => (p ? { ...p, filters: { ...p.filters }, stats: [...p.stats] } : p));
    this.dirty.set(true);
  }

  /** Um clique: solta este mod e busca de novo. Nunca acontece sozinho (uma ação dele = uma busca). */
  async soltar(s: StatFilter): Promise<void> {
    this.plan.update((p) => (p ? { ...p, stats: p.stats.map((x) => (x === s ? { ...x, enabled: false } : x)) } : p));
    await this.search(true);
  }

  setExact(exact: boolean): void {
    if (exact === this.isExact()) return;
    this.cfg.patch('price', { exact });
    this.plan.update((p) => (p ? applyRange(p, this.rangePct()) : p));
    this.dirty.set(true);
  }

  setFilter<K extends keyof ItemFilterState>(key: K, patch: Partial<ItemFilterState[K]> | ItemFilterState[K]): void {
    this.plan.update((p) => {
      if (!p) return p;
      const cur = p.filters[key];
      const next = typeof patch === 'object' && patch !== null && typeof cur === 'object' ? { ...cur, ...patch } : patch;
      return { ...p, filters: { ...p.filters, [key]: next as ItemFilterState[K] } };
    });
    this.dirty.set(true);
  }

  setListed(v: ListedOption): void {
    this.setFilter('listed', v);
    void this.search(true);
  }

  setListing(l: Listing): void {
    this.listing.set(l);
    void this.search(true);
  }

  // The site's protection wants a check in the browser before searches work again.
  openCheck(): void {
    bridge.price.openCheck();
  }

  openTrade(): void {
    const url = this.svc.tradeUrl();
    if (url) void bridge.files.openExternal(url);
  }
}
