// Os presets de busca de mapa (renderer/src/web/map-check/map-info.service.ts) e o que o F6 mostra deles (main/src/windowing/regex-menu.cjs).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, collector, installTsHarness, provide, requireMain, signal } from './fixtures/test-harness.mjs';

const { ok, same, done } = collector('presets de mapa');
class ConfigService {}
class DataService {}
class I18n {}
installTsHarness({
  virtual: { '../background/config.service': { ConfigService }, '../background/data.service': { DataService }, '../i18n/i18n': { I18n } },
});
const { CURRENT_WAYSTONE_MODS, MAP_PROP_MODS } = await import('../renderer/src/web/map-check/map-mods-pt.ts');
const { MapInfoService } = await import('../renderer/src/web/map-check/map-info.service.ts');

const mods = JSON.parse(fs.readFileSync(path.join(ROOT, 'renderer/public/data/map-mods.json'), 'utf8')).mods;
const mapMods = [...MAP_PROP_MODS.map((p) => ({ id: p.id, type: 'props', patterns: [], prop: p.key })), ...mods.map((m) => ({ ...m, legacy: m.id !== '000' && !CURRENT_WAYSTONE_MODS.has(m.id) }))];
const config = signal({
  mapInfo: { ranks: { '049': 4 }, hidden: {}, profile: 'Padrão', profiles: {}, interest: { 'p-quantity': 3 }, mins: {}, farmProfile: 'Currency', farmProfiles: {}, busca: { avoid: true, avoidSkulls: 3, find: true, minStars: 1, all: false }, prontas: [] },
});
const cfg = {
  config,
  update: (fn) => config.set(fn(structuredClone(config()))),
  patch: (k, v) => config.set({ ...config(), [k]: { ...config()[k], ...v } }),
};
provide(ConfigService, cfg);
provide(DataService, { mapMods: () => mapMods, namesMode: () => 'en' });
provide(I18n, { t: (k) => k });
const s = new MapInfoService();
const nomes = () => s.prontas().map((p) => p.nome);
const texto = (n) => s.prontas().find((p) => p.nome === n)?.texto;

same(nomes(), ['map.profile.default'], 'começa com um preset só, com o nome na língua do app');
ok(texto('map.profile.default') === s.searchBy(config().mapInfo.busca).text && texto('map.profile.default').length > 5, 'o F6 cola a mesma busca que a tela mostra');

s.renameProfile('Padrão', 'Infernalist');
const infernalist = texto('Infernalist');
s.createProfile('Chayula');
same(nomes(), ['Chayula', 'Infernalist'], 'o selecionado vem primeiro');
ok(texto('Chayula') === infernalist, 'preset novo nasce igual ao que estava aberto');

s.setRank('049', 0);
s.setRank('047', 4);
s.createFarm('Rares', 'rares');
cfg.patch('mapInfo', { busca: { ...config().mapInfo.busca, avoidSkulls: 2 } });
const chayula = texto('Chayula');
ok(chayula !== infernalist, 'mexer no Chayula muda a busca dele');
ok(texto('Infernalist') === infernalist, 'e não encosta na do Infernalist, nem no farm, nem nas opções');

s.switchProfile('Infernalist');
same([nomes(), config().mapInfo.farmProfile, config().mapInfo.busca.avoidSkulls], [['Infernalist', 'Chayula'], 'Currency', 3], 'trocar de preset traz o farm e as opções dele');
ok(texto('Infernalist') === infernalist && texto('Chayula') === chayula, 'as duas buscas continuam as mesmas depois da troca');

s.renameFarm('Rares', 'Raros');
ok(texto('Chayula') === chayula, 'renomear o farm não solta o preset que usa ele');
s.deleteFarmNamed('Raros');
ok(texto('Chayula')?.length > 5, 'farm apagado: o preset segue com o farm ativo');

// Preset guardado antes desta versão: sem farm nem opções.
cfg.patch('mapInfo', { profiles: { Velho: { ranks: { '047': 4 }, hidden: {} } } });
ok(texto('Velho')?.length > 5, 'preset antigo também ganha a busca');
s.switchProfile('Velho');
ok(config().mapInfo.busca.avoidSkulls === 3 && config().mapInfo.farmProfile === 'Currency', 'preset antigo mantém as opções da tela');

s.setInterest('p-quantity', 0);
cfg.patch('mapInfo', { busca: { ...config().mapInfo.busca, avoid: false } });
ok(!nomes().includes('Velho'), 'preset sem busca nenhuma não vai para o menu');

// ---------- F6 ----------
const shared = { config: { regex: { saved: [{ id: 'a', name: 'Botas', variants: ['"x"'], fav: true }, { id: 'b', name: 'Outra', variants: ['"y"'] }], quick: {} }, mapInfo: { prontas: [{ nome: 'Infernalist', texto: '"!abc"' }, { nome: 'Chayula', texto: '"!def"' }, { nome: 'Vazio', texto: '' }, 7] } } };
const menu = requireMain('windowing/regex-menu.cjs', { electron: { ipcMain: { on() {} }, BrowserWindow: class {}, screen: {}, globalShortcut: {}, clipboard: {} }, stubs: { 'app/shared.cjs': shared, 'shortcuts/one-press.cjs': { createPressGuard: () => ({}) } } });
same(menu.regexItems().map((i) => [i.id, i.variants[0], !!i.mapa, !!i.ativo]), [['a', '"x"', false, false], ['mapa:Infernalist', '"!abc"', true, true], ['mapa:Chayula', '"!def"', true, false]], 'F6: as de item em cima, os mapas embaixo, só o que tem busca');
delete shared.config.mapInfo;
same(menu.regexItems().length, 1, 'F6: sem mapa pronto, só as de item');
done();
