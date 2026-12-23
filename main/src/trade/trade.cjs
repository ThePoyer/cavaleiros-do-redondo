'use strict';
// Price check: one request per player action. Monitor: one search at a time, only with room to spare (see slack()).
// Rate limits read from `X-Rate-Limit-*` (a wait over 1.5 s warns instead of queuing).
// Closed host list; nothing from the game is sent, only the item search query.
const { app, net } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const checkWindow = require('./trade-check-window.cjs');

const GGG = 'https://www.pathofexile.com';
const NINJA = 'https://poe.ninja';
const ALLOWED_HOSTS = new Set(['www.pathofexile.com', 'br.pathofexile.com', 'poe.ninja']);
// Only the modifier list, to translate items copied from a Portuguese client.
const GGG_PT = 'https://br.pathofexile.com';
const MAX_WAIT_MS = 1500;
const REQUEST_TIMEOUT_MS = 15000;
const CACHE_TTL_MS = 5 * 60 * 1000;
// Memory only: checked every 4 min, downloaded again after 31 min, only for what was used in the last 20 min.
const PRICE_CHECK_MS = 4 * 60 * 1000;
const PRICE_AGE_MS = 31 * 60 * 1000;
const PRICE_INTEREST_MS = 20 * 60 * 1000;
const DATA_TTL_MS = 12 * 60 * 60 * 1000;
// A failed load is not asked again on every screen opening.
const FAIL_TTL_MS = 3 * 60 * 1000;
// Same names as the trade "static" group ids.
const NINJA_TYPES = new Set(['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium']);
// Uniques, cotados por outro endereço do poe.ninja. Os mesmos de tools/precos/gerar_uniques.py.
const TIPOS_UNIQUE = new Set(['UniqueWeapons', 'UniqueArmours', 'UniqueAccessories', 'UniqueFlasks', 'UniqueCharms', 'UniqueJewels', 'UniqueSanctumRelics', 'UniqueTablets']);

// The site has a rule its headers never show. Measured on 15/12/2026, three times: at about 30 requests of ANY kind (search
// plus listings) in a couple of minutes it answers 429 with a 600 s penalty that covers everything, while the header still
// says 22 of 50. So every search and listing request also passes this gate, and one 429 stops the whole host.
const HOUSE_RULE = { max: 36, period: 300 };
// What the market monitor may use, counting everything already used in the window: the rest is the player's.
const MONITOR_SHORT_SHARE = 0.5;
const MONITOR_LONG_SHARE = 0.7;
const LONG_WINDOW_S = 3600;
// Waiting exactly the advertised time sometimes earns another 429 (player report, r/pathofexiledev).
const PENALTY_SLACK_S = 10;


class TradeError extends Error {
  constructor(message, extra = {}) {
    super(message);
    Object.assign(this, extra);
  }
}

// Each rule has its OWN request list: a single list made hits from a 6 h window block the short windows for minutes.
class RateGate {
  constructor(rules) {
    this.rules = rules.map((r) => ({ max: r.max, period: r.period, hits: [] })); // the server corrects it on every response
    this.blockedUntil = 0;
  }

  prune(r, now) {
    r.hits = r.hits.filter((t) => now - t < r.period * 1000);
  }

  waitMs() {
    const now = Date.now();
    for (const r of this.rules) this.prune(r, now);
    return this.peekMs(now);
  }

  // Same answer as waitMs() without touching any list.
  peekMs(now = Date.now()) {
    let wait = Math.max(0, this.blockedUntil - now);
    for (const r of this.rules) {
      const live = r.hits.filter((t) => now - t < r.period * 1000);
      if (live.length >= r.max) wait = Math.max(wait, live[live.length - r.max] + r.period * 1000 - now);
    }
    return wait;
  }

  record() {
    const now = Date.now();
    for (const r of this.rules) r.hits.push(now);
  }

  // e.g. rules "5:10:60,15:60:300" and state "1:10:0,1:60:0".
  sync(headers) {
    const names = (headers.get('x-rate-limit-rules') || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!names.length) return;
    // Keyed by rule name too: Ip and Account may share limits, and one request counts once in each.
    const old = new Map(this.rules.map((r) => [r.key, r]));
    const next = [];
    const now = Date.now();
    for (const n of names) {
      const limits = (headers.get('x-rate-limit-' + n) || '').split(',');
      const states = (headers.get('x-rate-limit-' + n + '-state') || '').split(',');
      limits.forEach((part, i) => {
        const [max, period] = part.split(':').map(Number);
        if (!(max > 0 && period > 0)) return;
        // 1 s of slack for the clock difference with the server.
        const key = `${n}|${max}:${period + 1}`;
        const r = old.get(key) ?? { key, max, period: period + 1, hits: [] };
        next.push(r);
        this.prune(r, now);
        const [hits, , restricted] = (states[i] || '').split(':').map(Number);
        // The server also counts other programs on the same network: add the missing hits to this rule only.
        for (let k = r.hits.length; k < (hits || 0); k++) r.hits.push(now);
        if (restricted > 0) this.blockedUntil = Math.max(this.blockedUntil, now + restricted * 1000);
      });
    }
    if (next.length) this.rules = next;
  }
}

class TradeClient {
  constructor(log = () => {}) {
    this.log = log;
    this.gates = {
      search: new RateGate([{ max: 5, period: 10 }, { max: 15, period: 60 }]),
      fetch: new RateGate([{ max: 12, period: 4 }, { max: 16, period: 12 }]),
      exchange: new RateGate([{ max: 5, period: 15 }, { max: 10, period: 90 }]),
      all: new RateGate([HOUSE_RULE]),
    };
    this.cache = new Map();
    this.prices = new Map();
    this.priceTimer = null;
    this.leagueList = null;
    this.leagueGuess = null;
    this.failures = new Map();
    this.hostBlockedUntil = new Map();
    this.blockFile = path.join(app.getPath('userData'), 'trade-block.json');
    this.readBlock();
    this.loading = new Map();
    this.dataDir = path.join(app.getPath('userData'), 'price-data');
  }

  // A penalty outlives the app: closing and opening must not knock on the door again.
  readBlock() {
    try {
      const until = Number(JSON.parse(fs.readFileSync(this.blockFile, 'utf8')).until);
      if (until > Date.now() && until < Date.now() + 6 * 3600 * 1000) this.hostBlockedUntil.set('www.pathofexile.com', until);
    } catch {
      /* never blocked */
    }
  }

  block(host, seconds) {
    const until = Date.now() + (seconds + PENALTY_SLACK_S) * 1000;
    this.hostBlockedUntil.set(host, Math.max(this.hostBlockedUntil.get(host) || 0, until));
    // Only the trade site's penalty outlives the app (readBlock puts it back on www): a 429 from poe.ninja must not
    // overwrite it, nor block the trade after a restart.
    if (!host.endsWith('.pathofexile.com')) return;
    const ggg = Math.max(this.hostBlockedUntil.get('www.pathofexile.com') || 0, this.hostBlockedUntil.get('br.pathofexile.com') || 0);
    try {
      fs.writeFileSync(this.blockFile, JSON.stringify({ until: ggg }));
    } catch {
      /* only lost on a restart */
    }
  }

  userAgent() {
    const base = (app.userAgentFallback || '').replace(/\s+Electron\/\S+/i, '').replace(/\s+poe2-round-radar\/\S+/i, '');
    return `${base} PoE2RoundRadar/${app.getVersion()}`.trim();
  }

  // After the player passes the site check, failed loads are asked again right away.
  forgetFailures() {
    this.failures.clear();
    this.leagueGuess = null;
  }

  recentFailure(key) {
    const f = this.failures.get(key);
    return f && Date.now() - f.at < FAIL_TTL_MS ? f.err : null;
  }

  failed(key, err) {
    this.failures.set(key, { at: Date.now(), err });
    return err;
  }

  cached(key, ttl) {
    const hit = this.cache.get(key);
    return hit && Date.now() - hit.at < ttl ? hit.value : undefined;
  }

  remember(key, value) {
    this.cache.set(key, { at: Date.now(), value });
    if (this.cache.size > 300) this.cache.delete(this.cache.keys().next().value);
    return value;
  }

  // A search whose listing pages would have to wait is refused before it spends a search slot.
  precheck(gates) {
    const wait = Math.max(0, ...[...gates, 'all'].map((name) => this.gates[name].peekMs()));
    if (wait < MAX_WAIT_MS) return;
    const s = Math.ceil(wait / 1000);
    throw new TradeError(`Wait ${s} s before searching again.`, { retry: s });
  }

  // Minutes matter here: a clock time is easier to act on than "wait 587 s".
  waitError(until) {
    const s = Math.ceil((until - Date.now()) / 1000);
    const at = new Date(until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return new TradeError(s > 90 ? `The trade site blocked searches until ${at}.` : `Wait ${s} s before searching again.`, { retry: s, until, code: s > 90 ? 'penalty' : '' });
  }

  // Never signed in: the app has no account and keeps no session of the trade site.
  async http(url, { method = 'GET', body, gate, fresh, maxWaitMs = MAX_WAIT_MS } = {}) {
    const host = new URL(url).host;
    if (!ALLOWED_HOSTS.has(host)) throw new TradeError('Host not allowed');
    const until = this.hostBlockedUntil.get(host) || 0;
    // During a penalty even the site's own lists (leagues, stats) answer 429 (seen on 15/12/2026): nothing is sent.
    if (until > Date.now()) throw this.waitError(until);
    const gates = gate ? [this.gates[gate], this.gates.all] : [];
    // Asks again after sleeping: another waiting request may have taken the free slot.
    let waited = 0;
    const waitMs = () => Math.max(0, ...gates.map((g) => g.waitMs()));
    for (let wait = waitMs(); wait > 0; wait = waitMs()) {
      if (waited + wait > maxWaitMs) {
        const s = Math.ceil(wait / 1000);
        throw new TradeError(`Wait ${s} s before searching again.`, { retry: s });
      }
      await new Promise((r) => setTimeout(r, wait));
      waited += wait;
    }
    // The wait above may have crossed a 429 taken by another request: look at the penalty again before sending.
    const still = this.hostBlockedUntil.get(host) || 0;
    if (still > Date.now()) throw this.waitError(still);
    for (const g of gates) g.record(); // right after the check, with no await in between
    let res;
    const t0 = Date.now();
    // The trade site gets the default session's cookies, so a Cloudflare pass from the check window counts.
    const ggg = host !== 'poe.ninja';
    const doFetch = ggg ? (u, init) => checkWindow.siteSession().fetch(u, { ...init, credentials: 'include' }) : (u, init) => net.fetch(u, init);
    // Same user agent as the check window (Cloudflare ties its pass to it).
    const userAgent = ggg ? checkWindow.siteUserAgent() : this.userAgent();
    try {
      res = await doFetch(url, {
        method,
        headers: { Accept: 'application/json', 'User-Agent': userAgent, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        ...(fresh ? { cache: 'no-cache' } : {}),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new TradeError('No connection to the trade site.', { network: true, detail: String(err && err.message) });
    }
    this.log('preço: pedido', { path: new URL(url).pathname.slice(0, 40), ms: Date.now() - t0, status: res.status });
    if (gate) this.gates[gate].sync(res.headers);
    if (res.status === 429) {
      const retry = Number(res.headers.get('retry-after')) || 10;
      this.block(host, retry);
      this.log('trade: 429', { retry, house: this.gates.all.rules[0].hits.length });
      throw Object.assign(this.waitError(this.hostBlockedUntil.get(host)), { status: 429 });
    }
    let text = '';
    try {
      text = await res.text();
    } catch (err) {
      throw new TradeError('No connection to the trade site.', { network: true, detail: String(err && err.message) });
    }
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* response that is not JSON (e.g. a Cloudflare page) */
    }
    if (!res.ok || json === null) {
      const blocked = res.status === 403 && json === null;
      // A check page can be passed by the player in the check window.
      if (blocked && ggg)
        throw new TradeError('The trade site asked for a check. Open the check, pass it and try again.', { status: 403, blocked, code: 'blocked' });
      const msg = json?.error?.message || (res.status === 403 ? 'The trade site refused access (403).' : `Unexpected response from the site (${res.status}).`);
      throw new TradeError(msg, { status: res.status, blocked });
    }
    if (json.error) throw new TradeError(json.error.message || 'Trade site error.', { code: json.error.code });
    return json;
  }

  async leagues(force = false) {
    if (this.leagueList && !force) return this.leagueList;
    const guess = this.leagueGuess;
    if (guess && !force && Date.now() - guess.at < FAIL_TTL_MS) return guess.value;
    const failure = !force && this.recentFailure('leagues');
    if (failure) throw failure;
    const tradeList = this.http(`${GGG}/api/trade2/data/leagues`, { fresh: force }).catch((err) => ({ result: null, err }));
    const [j, st] = await Promise.all([tradeList, this.http(`${NINJA}/poe2/api/data/index-state`, { fresh: force }).catch((err) => { this.log('liga: index-state falhou, liga adivinhada', { msg: err.message }); return null; })]);
    let list = (j.result || []).map((l) => ({ id: l.id, text: l.text || l.id }));
    // Site closed for us: poe.ninja also knows the league names, and the monitor needs one to start.
    if (!list.length) list = (st?.economyLeagues || []).filter((l) => l?.name).map((l) => ({ id: l.name, text: l.name }));
    if (!list.length) throw this.failed('leagues', j.err || new TradeError('No connection to the trade site.', { network: true }));
    let suggested = '';
    try {
      const cur = (st?.economyLeagues || []).find((l) => l.indexed && !l.hardcore && l.name !== 'Standard' && list.some((x) => x.id === l.name));
      suggested = cur?.name || '';
    } catch {
      /* without poe.ninja, use the first item that is neither Standard nor Hardcore */
    }
    if (!suggested) suggested = list.find((l) => !/^(HC |Hardcore|Standard|SSF)/i.test(l.id))?.id || list[0]?.id || 'Standard';
    const result = { list, suggested };
    if (j.result && st) {
      this.leagueList = result;
      this.leagueGuess = null;
    } else if (list.length) {
      this.leagueGuess = { at: Date.now(), value: result };
    }
    return result;
  }

  async warmUp(league, pt = false) {
    // The first request to the br site takes a few seconds.
    if (pt) void this.statsPt().catch(() => null);
    const [, l] = await Promise.allSettled([this.data(), this.leagues()]);
    const id = league || (l.status === 'fulfilled' ? l.value.suggested : '');
    if (id) await this.ninja(id, 'Currency').catch(() => null);
  }

  data() {
    return this.siteData('data', GGG, 'trade-data-en.json', true);
  }

  // Same lists in the same order as the English site (same ids).
  statsPt() {
    return this.siteData('data-pt', GGG_PT, 'trade-data-pt.json', false);
  }

  // The start-up warm-up and the window ask at the same time: one download serves both.
  siteData(key, base, name, stamp) {
    const mem = this.cached(key, DATA_TTL_MS);
    if (mem) return Promise.resolve(mem);
    let pending = this.loading.get(key);
    if (!pending) {
      pending = this.loadSiteData(key, base, name, stamp).finally(() => this.loading.delete(key));
      this.loading.set(key, pending);
    }
    return pending;
  }

  async loadSiteData(key, base, name, stamp) {
    const file = path.join(this.dataDir, name);
    try {
      const st = fs.statSync(file);
      if (Date.now() - st.mtimeMs < DATA_TTL_MS) return this.remember(key, JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      /* no disk cache */
    }
    let failure = this.recentFailure(key);
    if (!failure) {
      try {
        const [stats, items, stat] = await Promise.all(['stats', 'items', 'static'].map((p) => this.http(`${base}/api/trade2/data/${p}`)));
        const data = { stats: stats.result, items: items.result, static: stat.result, ...(stamp ? { at: Date.now() } : {}) };
        try {
          fs.mkdirSync(this.dataDir, { recursive: true });
          fs.writeFileSync(file, JSON.stringify(data));
        } catch {
          /* just not saved to disk */
        }
        return this.remember(key, data);
      } catch (err) {
        failure = this.failed(key, err);
        this.log('preço: dados do site falharam', { key, msg: err.message });
      }
    }
    let old;
    try {
      old = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw failure;
    }
    // Kept only until the failure expires, so the site is asked again then.
    this.cache.set(key, { at: Date.now() - DATA_TTL_MS + FAIL_TTL_MS, value: old });
    return old;
  }

  // `fresh`: the market monitor asks again on purpose; a five-minute-old answer would look like "nothing new".
  async search(league, query, { fresh = false, maxWaitMs } = {}) {
    const key = 'search:' + league + JSON.stringify(query);
    const hit = fresh ? undefined : this.cached(key, CACHE_TTL_MS);
    if (hit) return hit;
    if (maxWaitMs == null) this.precheck(['search', 'fetch']);
    const j = await this.http(`${GGG}/api/trade2/search/poe2/${encodeURIComponent(league)}`, { method: 'POST', body: query, gate: 'search', maxWaitMs });
    const value = { id: j.id, result: j.result || [], total: j.total || 0, inexact: !!j.inexact };
    return fresh ? value : this.remember(key, value);
  }

  async fetchListings(ids, queryId, { fresh = false, maxWaitMs } = {}) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 10) throw new TradeError('Invalid batch');
    if (!/^[A-Za-z0-9_-]+$/.test(queryId) || ids.some((i) => !/^[a-f0-9]+$/i.test(i))) throw new TradeError('Invalid query');
    const key = 'fetch:' + ids.join(',');
    const hit = fresh ? undefined : this.cached(key, CACHE_TTL_MS);
    if (hit) return hit;
    const j = await this.http(`${GGG}/api/trade2/fetch/${ids.join(',')}?query=${queryId}&realm=poe2`, { gate: 'fetch', maxWaitMs });
    const value = (j.result || []).filter(Boolean);
    return fresh ? value : this.remember(key, value);
  }

  // Room left for the monitor. It only asks when the player's next price checks would still fit in every window.
  // `share`: how much of the short windows it may fill (more on its first round, when the player is waiting for it).
  slack({ share = MONITOR_SHORT_SHARE, now = Date.now() } = {}) {
    let free = (this.hostBlockedUntil.get('www.pathofexile.com') || 0) <= now;
    let longUse = 0;
    for (const name of ['search', 'fetch', 'all']) {
      for (const r of this.gates[name].rules) {
        const used = r.hits.filter((t) => now - t < r.period * 1000).length;
        const long = r.period > LONG_WINDOW_S;
        if (used + 1 > Math.max(1, Math.floor(r.max * (long ? MONITOR_LONG_SHARE : share)))) free = false;
        if (long) longUse = Math.max(longUse, used / r.max);
      }
    }
    return { free, longUse, blockedUntil: this.hostBlockedUntil.get('www.pathofexile.com') || 0 };
  }

  async exchange(league, query) {
    const key = 'exchange:' + league + JSON.stringify(query);
    const hit = this.cached(key, CACHE_TTL_MS);
    if (hit) return hit;
    this.precheck(['exchange']);
    const j = await this.http(`${GGG}/api/trade2/exchange/poe2/${encodeURIComponent(league)}`, { method: 'POST', body: query, gate: 'exchange' });
    const result = Array.isArray(j.result) ? j.result : Object.values(j.result || {});
    return this.remember(key, { id: j.id, total: j.total || 0, result });
  }

  // Prices in Divine; a failed download keeps the old prices, but with `force` the failure is reported.
  async ninja(league, type, force = false) {
    if (!NINJA_TYPES.has(type) && !TIPOS_UNIQUE.has(type)) return null;
    const key = `${league}:${type}`;
    let entry = this.prices.get(key);
    if (!entry) this.prices.set(key, (entry = { league, type, value: null, interest: 0, loading: null }));
    entry.interest = Date.now();
    this.watchPrices();
    if (entry.value && !force && Date.now() - entry.value.at < PRICE_AGE_MS) return entry.value;
    // poe.ninja just failed: keep the old prices for a while instead of waiting on it at every check.
    if (entry.value && !force && Date.now() - (entry.failedAt || 0) < FAIL_TTL_MS) return entry.value;
    try {
      return await this.downloadPrices(entry);
    } catch (err) {
      entry.failedAt = Date.now();
      if (entry.value && !force) return entry.value;
      throw err;
    }
  }

  downloadPrices(entry) {
    entry.loading ??= this.fetchPrices(entry.league, entry.type)
      .then((value) => {
        // A 200 with no price at all (poe.ninja changed its format) must not wipe good prices: an empty answer and a
        // failure cannot look the same. Keep the old ones and retry later, like a failed download.
        if (!Object.keys(value.lines).length && entry.value && Object.keys(entry.value.lines).length) {
          entry.failedAt = Date.now();
          this.log('poe.ninja: resposta sem preço, mantive o câmbio anterior', { league: entry.league, type: entry.type });
          return entry.value;
        }
        return (entry.value = value);
      })
      .finally(() => (entry.loading = null));
    return entry.loading;
  }

  watchPrices() {
    if (this.priceTimer) return;
    this.priceTimer = setInterval(() => {
      const now = Date.now();
      for (const e of this.prices.values()) {
        if (!e.value || now - e.value.at < PRICE_AGE_MS || now - e.interest > PRICE_INTEREST_MS) continue;
        void this.downloadPrices(e).catch(() => null);
      }
    }, PRICE_CHECK_MS);
    this.priceTimer.unref?.();
  }

  /**
   * Uniques pelo nome. O mesmo unique tem várias linhas (a base comum, a Runeforged, a corrompida): fica a mais anunciada, que é a que se
   * acha no chão, e `mais` avisa que outra versão vale bem mais.
   */
  async fetchUniques(league, type) {
    const j = await this.http(`${NINJA}/poe2/api/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`, { fresh: true });
    const porNome = new Map();
    for (const l of j.lines || []) if (l?.name && l.primaryValue > 0) porNome.set(l.name, [...(porNome.get(l.name) ?? []), l]);
    const lines = {};
    for (const [nome, versoes] of porNome) {
      const comuns = versoes.filter((v) => !v.corrupted);
      const base = (comuns.length ? comuns : versoes).reduce((a, b) => ((b.listingCount || 0) > (a.listingCount || 0) ? b : a));
      lines[nome] = { name: nome, value: base.primaryValue, mais: comuns.some((v) => v.primaryValue > base.primaryValue * 2), change: base.sparkLine?.totalChange ?? null, volume: base.listingCount ?? null, detailsId: base.detailsId || '', image: base.icon || '', spark: [] };
    }
    return { rates: j.core?.rates || {}, primary: j.core?.primary || 'divine', lines, unpriced: {}, at: Date.now() };
  }

  async fetchPrices(league, type) {
    if (TIPOS_UNIQUE.has(type)) return this.fetchUniques(league, type);
    // Always revalidated: our memory is the cache, so `at` is the real time of the prices.
    const j = await this.http(`${NINJA}/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`, { fresh: true });
    const names = new Map((j.items || []).map((i) => [i.id, i]));
    const lines = {};
    for (const l of j.lines || []) {
      const it = names.get(l.id);
      lines[l.id] = {
        name: it?.name || l.id,
        value: l.primaryValue,
        change: l.sparkline?.totalChange ?? null,
        volume: l.volumePrimaryValue ?? null,
        detailsId: it?.detailsId || '',
        image: it?.image || '',
        spark: Array.isArray(l.sparkline?.data) ? l.sparkline.data : [],
      };
    }
    // Divine has no line of its own: it enters with value 1.
    const primary = j.core?.primary || 'divine';
    const pit = names.get(primary);
    if (pit && !lines[primary]) lines[primary] = { name: pit.name, value: 1, change: null, volume: null, detailsId: pit.detailsId || '', image: pit.image || '', spark: [] };
    const unpriced = {};
    for (const [id, it] of names) if (!lines[id]) unpriced[id] = { name: it.name || id, image: it.image || '' };
    return { rates: j.core?.rates || {}, primary, lines, unpriced, at: Date.now() };
  }
}

module.exports = { TradeClient, TradeError, RateGate, HOUSE_RULE };
