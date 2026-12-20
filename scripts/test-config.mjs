// Usage: node --no-warnings scripts/test-config.mjs
// Config on disk (JsonStore), defaults and migrations (ConfigService.load) and the main-side config:set handler.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { collector, installTsHarness, requireMain } from './fixtures/test-harness.mjs';

const { ok, same, fail, throwsNot, done } = collector('config');
const require = createRequire(import.meta.url);

// ---------- JsonStore (main/src/host-files/store.cjs) ----------
const { JsonStore } = require('../main/src/host-files/store.cjs');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gde-config-'));
const newStore = (name = 'config') => {
  const problems = [];
  const dir = fs.mkdtempSync(path.join(tmpRoot, 's-'));
  return { store: new JsonStore(dir, name, (p) => problems.push(p)), problems, dir };
};

{
  const nested = path.join(tmpRoot, 'a', 'b', 'c');
  new JsonStore(nested, 'config');
  ok(fs.existsSync(nested), 'store: cria a pasta (com subpastas) na primeira vez');
}
{
  const { store, problems } = newStore();
  same(store.read(), null, 'store: primeira vez (sem arquivo) = null');
  same(problems, [], 'store: primeira vez não é problema');
}
{
  const { store, problems, dir } = newStore();
  const data = { a: 1, nested: { list: [1, 'dois', null], txt: 'ção "aspas" \\ \n' } };
  ok(store.write(data) === true, 'store: write devolve true');
  same(store.read(), data, 'store: ida e volta');
  ok(!fs.existsSync(store.file + '.tmp'), 'store: não sobra .tmp');
  ok(!fs.existsSync(store.backup), 'store: primeira gravação não cria backup');
  store.write({ a: 2 });
  same(JSON.parse(fs.readFileSync(store.backup, 'utf8')), data, 'store: backup guarda a versão anterior');
  same(store.read(), { a: 2 }, 'store: lê a versão nova');
  same(problems, [], 'store: sem problema nas gravações');
  ok(fs.readdirSync(dir).length === 2, 'store: só o arquivo e o backup na pasta');
}
{
  // Truncated file (power cut while writing by hand) with a good backup.
  const { store, problems, dir } = newStore();
  store.write({ v: 1 });
  store.write({ v: 2 });
  fs.writeFileSync(store.file, '{"v": 3, "hud": {"ena');
  same(store.read(), { v: 1 }, 'store: JSON quebrado volta para o backup');
  same(problems.map((p) => [p.kind, p.restored]), [['corrupt', true]], 'store: avisa corrompido e recuperado');
  const aside = fs.readdirSync(dir).filter((f) => /^config\.corrupt-\d+\.json$/.test(f));
  ok(aside.length === 1, 'store: guarda o arquivo danificado ao lado');
  ok(aside.length === 1 && fs.readFileSync(path.join(dir, aside[0]), 'utf8') === '{"v": 3, "hud": {"ena', 'store: o arquivo guardado tem o texto danificado');
  ok(!fs.existsSync(store.file), 'store: o danificado sai do lugar (a próxima gravação recria)');
  ok(store.write({ v: 4 }) && store.read().v === 4, 'store: grava de novo depois do problema');
}
for (const [label, text] of [
  ['vazio (0 bytes)', ''],
  ['só espaços', '   \n'],
  ['lixo binário', '\u0000\u0001\u0002PK'],
  ['vírgula sobrando', '{"a": 1,}'],
  ['aspas simples', "{'a': 1}"],
  ['comentário', '// meu config\n{"a": 1}'],
  ['NaN', '{"a": NaN}'],
]) {
  const { store, problems } = newStore();
  fs.writeFileSync(store.file, text);
  const got = store.read();
  same(got, null, `store: ${label} sem backup = null (padrão)`);
  same(problems.map((p) => [p.kind, p.restored]), [['corrupt', false]], `store: ${label} avisa corrompido sem cópia`);
}
{
  const { store, problems } = newStore();
  fs.writeFileSync(store.file, '{bad');
  fs.writeFileSync(store.backup, '{also bad');
  same(store.read(), null, 'store: arquivo e backup corrompidos = null');
  same(problems[0]?.restored, false, 'store: avisa que não recuperou');
}
{
  // Notepad's "UTF-8 with BOM" adds \uFEFF; the JSON itself is fine.
  const { store, problems } = newStore();
  fs.writeFileSync(store.file, '\uFEFF{"ui": {"lang": "en"}}');
  // Regression: JsonStore.read used to hand the BOM to JSON.parse, so a config saved by Notepad was treated as damaged.
  same(store.read(), { ui: { lang: 'en' } }, 'store: config editado no Bloco de Notas com BOM é lido');
  same(problems, [], 'store: BOM não é arquivo danificado');
}
{
  // A JSON value that is not an object: the store returns it as is (the callers must check).
  for (const text of ['42', '"texto"', 'true', '[]', 'null']) {
    const { store } = newStore();
    fs.writeFileSync(store.file, text);
    same(store.read(), JSON.parse(text), `store: JSON válido não-objeto (${text}) volta como está`);
  }
}
{
  const { store, problems } = newStore();
  store.write({ ok: 1 });
  const circular = { a: 1 };
  circular.self = circular;
  ok(store.write(circular) === false, 'store: objeto circular = false');
  ok(store.write({ big: 10n }) === false, 'store: BigInt = false');
  same(problems.map((p) => p.kind), ['write', 'write'], 'store: avisa falha ao gravar');
  same(store.read(), { ok: 1 }, 'store: falha ao gravar não estraga o arquivo');
}
{
  // The config path is a folder (EISDIR): no crash, falls back to the backup.
  const { store, problems } = newStore();
  fs.writeFileSync(store.backup, '{"from":"backup"}');
  fs.mkdirSync(store.file);
  const got = await throwsNot(() => store.read(), 'store: arquivo virou pasta');
  same(got, { from: 'backup' }, 'store: arquivo ilegível usa o backup');
  ok(problems.length === 1, 'store: arquivo ilegível avisa');
  ok(store.write({ x: 1 }) === false, 'store: não grava por cima de uma pasta');
}

// ---------- ConfigService (renderer/src/web/background/config.service.ts) ----------
const bridgeState = { stored: null, sets: [], listeners: [] };
const fakeBridge = {
  config: {
    get: async () => structuredClone(bridgeState.stored),
    set: async (c) => {
      bridgeState.sets.push(structuredClone(c));
      return true;
    },
    onChanged: (cb) => bridgeState.listeners.push(cb),
  },
};
installTsHarness({ virtual: { './bridge': { bridge: fakeBridge } }, only: { './bridge': ['background/config.service.ts'] } });
const { ConfigService, DEFAULT_CONFIG } = await import('../renderer/src/web/background/config.service.ts');

async function load(stored) {
  bridgeState.stored = stored;
  bridgeState.sets = [];
  bridgeState.listeners = [];
  const svc = new ConfigService();
  await svc.load();
  return { svc, cfg: svc.config(), sets: bridgeState.sets };
}

{
  const { cfg, sets } = await load(null);
  same(cfg.hotkeys, { priceCheck: 'F2', regexMenu: 'F6', templo: 'F4', openApp: 'F9' }, 'primeira vez: teclas padrão');
  ok(cfg.regex.saved.length === 4 && cfg.regex.seeded, 'primeira vez: quatro buscas de exemplo');
  ok(cfg.price.listing === 'available', 'preço compara com Instant Buyout e online');
  ok(cfg.templo.objetivo === 'farm', 'guia do templo começa no farm');
  ok(sets.length === 1, 'primeira vez: grava uma vez');
  ok(new Set(Object.values(DEFAULT_CONFIG.hotkeys)).size === Object.keys(DEFAULT_CONFIG.hotkeys).length, 'nenhuma tecla padrão repetida');
  ok(!Object.values(DEFAULT_CONFIG.hotkeys).some((k) => /^ctrl\+d$/i.test(k)), 'Ctrl+D é do Discord dele');
}
{
  // O que veio do Guia na primeira abertura: só regex. O resto entra pelo padrão, e as buscas dele vêm na frente.
  const { cfg } = await load({ regex: { saved: [{ id: 'x', name: 'Minha', category: '', variants: ['a'], fav: true }], seeded: true, quick: { onlyFavorites: true, closeAfter: true, remember: true } } });
  same(cfg.regex.saved.map((s) => s.id), ['x'], 'herdado do Guia: não mistura exemplo com busca dele');
  ok(cfg.monitor.som === true && cfg.overlay.scale === 1, 'herdado do Guia: as outras seções vêm do padrão');
}
{
  const { cfg } = await load({ hotkeys: { priceCheck: 'Alt+X', regexMenu: 42 }, monitor: 'quebrado', overlay: { scale: 'grande' }, regex: { saved: [], seeded: true } });
  same(cfg.hotkeys, { priceCheck: 'Alt+X', regexMenu: 'F6', templo: 'F4', openApp: 'F9' }, 'tipo errado volta ao padrão, o certo fica');
  ok(cfg.monitor.volume === 0.5 && cfg.overlay.scale === 1, 'seção quebrada volta ao padrão');
}
{
  const { svc } = await load(null);
  svc.patch('monitor', { volume: 0.2 });
  ok(svc.config().monitor.volume === 0.2 && svc.config().monitor.som === true, 'mudar um campo não apaga os vizinhos');
  ok(bridgeState.sets.at(-1).monitor.volume === 0.2, 'a mudança vai para o disco');
}

// ---------- herança do Guia do Exilado ----------
const { herdarDoGuia } = require('../main/src/app/herdar.cjs');
{
  const doGuia = { version: 21, hotkeys: { priceCheck: 'Ctrl+D' }, regex: { saved: [{ id: 'a', name: 'Mercador', category: '', variants: ['"x"', 7], fav: true, sel: { classes: [] } }, { id: 'b', variants: [] }, 'lixo', { id: 'c', name: 'C', variants: ['y'], kind: 'tablet' }], quick: { closeAfter: false, lastId: 'a' } }, mapInfo: { ranks: { m1: 2, m2: 'x' }, hidden: { m3: true }, interest: {}, mins: {} } };
  const r = herdarDoGuia(doGuia);
  same(r.regex.saved, [{ id: 'a', name: 'Mercador', category: '', variants: ['"x"'], fav: true, sel: { classes: [] } }, { id: 'c', name: 'C', category: '', variants: ['y'], kind: 'tablet' }], 'Guia: traz as buscas boas e ignora as quebradas');
  same(r.regex.quick, { onlyFavorites: true, closeAfter: false, remember: true, lastId: 'a' }, 'Guia: traz as preferências do menu');
  same(r.mapInfo.ranks, { m1: 2 }, 'Guia: perfil de mapa só com número');
  ok(r.hotkeys === undefined, 'Guia: não traz as teclas dele (Ctrl+D é do Discord)');
  for (const x of [null, 5, [], {}, { regex: { saved: 'x' } }, { regex: { saved: [] } }]) ok(herdarDoGuia(x) === null, 'Guia sem busca aproveitável = nada');
}

fs.rmSync(tmpRoot, { recursive: true, force: true });
done();
