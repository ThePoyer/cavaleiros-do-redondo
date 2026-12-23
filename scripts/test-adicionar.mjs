// "Adicionar item" do monitor contra o catálogo real do site: sugestão, consulta e a validação do processo principal.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buscaManual } = require('../main/src/monitor/codigo.cjs');
const { montarCatalogo, filtrar, montarConsulta, nomeAutomatico, lerNumero, lerConsulta, semTipo, descreverResto, complexidade, LIMITE_SEM_LOGIN, resumoDaBusca, avisoDoMinimo } = await import('../renderer/src/web/monitor/adicionar-item.ts');
const { CLASS_TO_CATEGORY } = await import('../renderer/src/web/price-check/filters/item-classes.ts');

const url = new URL('../.teste/demo/trade-data.json', import.meta.url);
if (!fs.existsSync(url)) { console.log('ok (pulado: sem .teste/demo/trade-data.json nesta máquina)'); process.exit(0); }
const dados = JSON.parse(fs.readFileSync(url, 'utf8'));
const cat = montarCatalogo(dados, CLASS_TO_CATEGORY);
const escolhido = (o, min = null) => ({ ...o, chave: o.rotulo, min });
const atributo = (texto) => cat.atributos.find((a) => a.rotulo === texto);

let erros = 0;
let feitos = 0;
function teste(nome, fn) {
  feitos++;
  try {
    fn();
  } catch (err) {
    erros++;
    console.log(`ERRO: ${nome}\n  ${String(err?.stack || err).split('\n').slice(0, 3).join('\n  ')}`);
  }
}

teste('catálogo: classe, base e unique, cada um uma vez', () => {
  const sceptre = cat.tipos.find((t) => t.tipo === 'classe' && t.rotulo === 'Sceptre');
  assert.equal(sceptre?.categoria, 'weapon.sceptre');
  assert.equal(cat.tipos.filter((t) => t.tipo === 'base' && t.rotulo === 'Rattling Sceptre').length, 1);
  assert.equal(cat.tipos.filter((t) => t.rotulo === 'Bones of Ullr').length, 1, 'unique de duas bases apareceu duas vezes');
  assert.ok(cat.tipos.some((t) => t.tipo === 'classe' && t.rotulo === 'Focus' && t.categoria === 'armour.focus'));
});

teste('"# to Spirit" vira uma opção com os dois ids do site', () => {
  const s = atributo('# to Spirit');
  assert.ok(s.ids.includes('explicit.stat_3981240776') && s.ids.includes('explicit.stat_2704225257'), JSON.stringify(s.ids));
  assert.ok(cat.atributos.some((a) => a.prop === 'spirit'));
});

teste('sugestões: o que se digita acha o que ele quer primeiro', () => {
  assert.equal(filtrar(cat.tipos, 'ratt')[0].rotulo, 'Rattling Sceptre');
  assert.equal(filtrar(cat.tipos, 'sceptre')[0].rotulo, 'Sceptre');
  assert.equal(filtrar(cat.tipos, 'bones ullr')[0].rotulo, 'Bones of Ullr');
  assert.ok(filtrar(cat.atributos, '+4 minion skills').some((a) => a.rotulo === '# to Level of all Minion Skills'));
  const spirit = filtrar(cat.atributos, 'spirit').map((a) => a.rotulo);
  assert.equal(spirit[0], 'Spirit', spirit.slice(0, 5).join(' | '));
  assert.equal(filtrar(cat.atributos, 'minion skills')[0].rotulo, '# to Level of all Minion Skills', 'a frase inteira tem que vencer');
  assert.deepEqual(filtrar(cat.atributos, '4'), []);
  assert.ok(filtrar(cat.atributos, 'a').length <= 40);
});

teste('o exemplo dele: Rattling Sceptre com +4 Minion Skills e Spirit, e o processo principal aceita', () => {
  const tipo = cat.tipos.find((t) => t.tipo === 'base' && t.rotulo === 'Rattling Sceptre');
  const attrs = [escolhido(atributo('# to Level of all Minion Skills'), 4), escolhido(cat.atributos.find((a) => a.prop === 'spirit'), 100)];
  const c = montarConsulta(tipo, attrs);
  assert.equal(c.query.type, 'Rattling Sceptre');
  assert.equal(c.query.status.option, 'securable');
  assert.deepEqual(c.sort, { price: 'asc' });
  assert.deepEqual(c.query.filters.equipment_filters, { filters: { spirit: { min: 100 } } });
  const minion = c.query.stats.flatMap((g) => g.filters).filter((f) => /stat_/.test(f.id));
  assert.ok(minion.length >= 1 && minion.every((f) => f.value.min === 4), JSON.stringify(c.query.stats));
  assert.equal(nomeAutomatico(tipo, attrs), 'Rattling Sceptre');
  assert.equal(nomeAutomatico(null, attrs), '+4 to Level of all Minion Skills, Spirit 100+');
  const b = buscaManual({ nome: nomeAutomatico(tipo, attrs), teto: { valor: 3, moeda: 'divine' }, consulta: c });
  assert.equal(b.consulta.query.filters.equipment_filters.filters.spirit.min, 100);
  assert.equal(b.consulta.query.type, 'Rattling Sceptre');
});

teste('classe vira categoria, unique vira nome, atributo sem mínimo só exige o mod', () => {
  const amulet = cat.tipos.find((t) => t.tipo === 'classe' && t.rotulo === 'Amulet');
  const c = montarConsulta(amulet, [escolhido(atributo('# to Level of all Minion Skills'))]);
  assert.equal(c.query.filters.type_filters.filters.category.option, 'accessory.amulet');
  assert.ok(c.query.stats.flatMap((g) => g.filters).every((f) => f.value === undefined));
  const ullr = montarConsulta(cat.tipos.find((t) => t.rotulo === 'Bones of Ullr'), []);
  assert.equal(ullr.query.name, 'Bones of Ullr');
  assert.equal(ullr.query.type, undefined);
  assert.deepEqual(montarConsulta(null, [escolhido(cat.atributos.find((a) => a.prop === 'es'))]).query.filters.equipment_filters, { filters: { es: { min: 1 } } });
});

teste('número digitado: vírgula, vazio e lixo', () => {
  assert.equal(lerNumero('4,5'), 4.5);
  assert.equal(lerNumero('1.5'), 1.5, 'ponto é decimal: 1.5 divine nunca vira 15');
  assert.equal(lerNumero('1,250'), 1250, 'milhar como a tela escreve');
  assert.equal(lerNumero('1,250.5'), 1250.5);
  assert.equal(lerNumero('1,25'), 1.25);
  assert.equal(lerNumero(' 30 '), 30);
  assert.equal(lerNumero(''), null);
  assert.equal(lerNumero('abc'), null);
});

// Seis buscas reais do código da Infernalist (monitor.py, 15/12): mod sozinho, "basta um", soma de resistência, propriedade,
// raridade, a skill do sceptre e base de jewel.
const REAIS = {"amulet-3ms-spirit":{"query":{"status":{"option":"securable"},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2162097452","value":{"min":3.0}}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_3981240776","value":{"min":30.0}},{"id":"fractured.stat_3981240776","value":{"min":30.0}},{"id":"desecrated.stat_3981240776","value":{"min":30.0}}]}],"filters":{"type_filters":{"filters":{"category":{"option":"accessory.amulet"}}}}},"sort":{"price":"asc"}},"sceptre-4ms":{"query":{"status":{"option":"securable"},"stats":[{"type":"and","filters":[{"id":"explicit.stat_2162097452","value":{"min":4.0}},{"id":"skill.summon_skeleton_warrior"}]}],"filters":{"type_filters":{"filters":{"category":{"option":"weapon.sceptre"}}}}},"sort":{"price":"asc"}},"ring-lightning":{"query":{"status":{"option":"securable"},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_lightning_resistance","value":{"min":35.0}},{"id":"pseudo.pseudo_total_elemental_resistance","value":{"min":60.0}},{"id":"pseudo.pseudo_total_intelligence","value":{"min":10.0}}]}],"filters":{"type_filters":{"filters":{"category":{"option":"accessory.ring"},"rarity":{"option":"rare"}}}}},"sort":{"price":"asc"}},"gloves-es-lightning":{"query":{"status":{"option":"securable"},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_lightning_resistance","value":{"min":30.0}}]}],"filters":{"type_filters":{"filters":{"category":{"option":"armour.gloves"},"rarity":{"option":"rare"}}},"equipment_filters":{"filters":{"es":{"min":120}}}}},"sort":{"price":"asc"}},"jewel-time-lost":{"query":{"status":{"option":"securable"},"stats":[{"type":"and","filters":[{"id":"explicit.stat_3106718406","value":{"min":2.0}}]}],"filters":{},"type":"Time-Lost Sapphire"},"sort":{"price":"asc"}},"body-es-spirit":{"query":{"status":{"option":"securable"},"stats":[{"type":"and","filters":[{"id":"pseudo.pseudo_total_elemental_resistance","value":{"min":70.0}}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_3981240776","value":{"min":60.0}},{"id":"fractured.stat_3981240776","value":{"min":60.0}},{"id":"desecrated.stat_3981240776","value":{"min":60.0}},{"id":"explicit.stat_2704225257","value":{"min":60.0}},{"id":"fractured.stat_2704225257","value":{"min":60.0}},{"id":"desecrated.stat_2704225257","value":{"min":60.0}}]}],"filters":{"type_filters":{"filters":{"category":{"option":"armour.chest"},"rarity":{"option":"rare"}}},"equipment_filters":{"filters":{"es":{"min":400}}}}},"sort":{"price":"asc"}}};
const ordenar = (v) => (Array.isArray(v) ? v.map(ordenar) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])])) : v);
// Mesma busca para o site: grupos "and" se juntam, a ordem dos filtros não importa e grupo vazio não conta.
function canon(c) {
  const q = c.query ?? c;
  const ands = [];
  const outros = [];
  for (const g of q.stats ?? []) {
    if (g.type === 'and') ands.push(...g.filters.map((f) => JSON.stringify(ordenar(f))));
    else outros.push(JSON.stringify(ordenar({ ...g, filters: g.filters.map((f) => JSON.stringify(ordenar(f))).sort() })));
  }
  const filtros = Object.fromEntries(Object.entries(q.filters ?? {}).filter(([, v]) => v?.filters && Object.keys(v.filters).length));
  return JSON.stringify(ordenar({ ands: ands.sort(), outros: outros.sort(), filtros, type: q.type ?? null, name: q.name ?? null, status: q.status ?? null }));
}

teste('editar e salvar sem mexer devolve a mesma busca, nas seis buscas reais', () => {
  for (const [id, c] of Object.entries(REAIS)) {
    const { tipo, atributos, resto } = lerConsulta(c, cat);
    assert.equal(canon(montarConsulta(tipo, atributos, resto)), canon(c), `a busca ${id} mudou na ida e volta`);
  }
});

teste('o que cada busca real vira na caixa, e o que fica no aviso', () => {
  const sceptre = lerConsulta(REAIS['sceptre-4ms'], cat);
  assert.equal(sceptre.tipo?.rotulo, 'Sceptre');
  assert.deepEqual(sceptre.atributos.map((a) => [a.rotulo, a.min]), [['# to Level of all Minion Skills', 4]]);
  const aviso = descreverResto(sceptre.resto, cat).join(' | ');
  assert.match(aviso, /skelet/i, aviso);
  const body = lerConsulta(REAIS['body-es-spirit'], cat);
  assert.deepEqual(body.atributos.map((a) => [a.rotulo, a.min]).sort(), [['# to Spirit', 60], ['+#% total Elemental Resistance', 70], ['Energy Shield', 400]].sort());
  assert.equal(body.atributos.find((a) => a.rotulo === '# to Spirit').ids.length, 6, 'os seis ids do grupo ficam');
  assert.deepEqual(descreverResto(body.resto, cat), ['rarity rare']);
  const amulet = lerConsulta(REAIS['amulet-3ms-spirit'], cat);
  assert.equal(amulet.resto.stats, undefined, 'sobrou filtro no amulet: ' + JSON.stringify(amulet.resto));
});

teste('trocar o item tira o tipo antigo que a caixa não mostrava', () => {
  const r = semTipo({ type: 'Velha', name: 'Unique Velho', filters: { type_filters: { filters: { category: { option: 'weapon.sceptre' }, rarity: { option: 'rare' } } } } });
  assert.equal(r.type, undefined);
  assert.equal(r.name, undefined);
  assert.deepEqual(r.filters, { type_filters: { filters: { rarity: { option: 'rare' } } } });
});

// A busca que o site recusou em 16/12 ("Query is too complex"), como a caixa antiga montava: 16 filtros em 4 grupos.
const ANTIGA = {"query":{"status":{"option":"securable"},"stats":[{"type":"and","filters":[]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_3981240776","value":{"min":45}},{"id":"explicit.stat_2704225257","value":{"min":45}},{"id":"implicit.stat_3981240776","value":{"min":45}},{"id":"fractured.stat_3981240776","value":{"min":45}},{"id":"fractured.stat_2704225257","value":{"min":45}},{"id":"crafted.stat_3981240776","value":{"min":45}},{"id":"desecrated.stat_3981240776","value":{"min":45}},{"id":"desecrated.stat_2704225257","value":{"min":45}}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_2162097452","value":{"min":2}},{"id":"fractured.stat_2162097452","value":{"min":2}},{"id":"crafted.stat_2162097452","value":{"min":2}},{"id":"desecrated.stat_2162097452","value":{"min":2}}]},{"type":"count","value":{"min":1},"filters":[{"id":"explicit.stat_3489782002"},{"id":"implicit.stat_3489782002"},{"id":"fractured.stat_3489782002"},{"id":"desecrated.stat_3489782002"}]}],"filters":{},"type":"Solar Amulet"},"sort":{"price":"asc"}};

teste('a busca dele (Solar Amulet, Spirit 45, Minion 2, ES) cabe no limite do site sem login', () => {
  // Sem contar o grupo vazio, como a caixa conta: 16 filtros + 3 grupos = 19, e o site recusou. O 18 (15 + 3) passou.
  assert.equal(complexidade(ANTIGA), 19, 'a medida da busca recusada mudou');
  const tipo = cat.tipos.find((t) => t.tipo === 'base' && t.rotulo === 'Solar Amulet');
  const c = montarConsulta(tipo, [escolhido(atributo('# to Spirit'), 45), escolhido(atributo('# to Level of all Minion Skills'), 2), escolhido(atributo('# to maximum Energy Shield'))]);
  assert.ok(complexidade(c) <= LIMITE_SEM_LOGIN, `complexidade ${complexidade(c)}`);
  assert.ok(c.query.stats.every((g) => g.filters.length), 'grupo vazio na busca');
});

teste('ES, Life e resistência usam o pseudo; Spirit fica sem implicit e crafted', () => {
  assert.deepEqual(atributo('# to maximum Energy Shield').ids, ['pseudo.pseudo_total_energy_shield']);
  assert.deepEqual(atributo('# to maximum Life').ids, ['pseudo.pseudo_total_life']);
  assert.deepEqual(atributo('#% to Lightning Resistance').ids, ['pseudo.pseudo_total_lightning_resistance']);
  const spirit = atributo('# to Spirit').ids;
  assert.ok(spirit.length === 6 && spirit.every((id) => /^(explicit|fractured|desecrated)\./.test(id)), spirit.join(' '));
});

teste('a busca antiga de 16 filtros, aberta e salva, encolhe e mantém o que ele pediu', () => {
  const { tipo, atributos, resto } = lerConsulta(ANTIGA, cat);
  assert.equal(tipo?.rotulo, 'Solar Amulet');
  assert.deepEqual(atributos.map((a) => [a.rotulo, a.min]).sort(), [['# to Level of all Minion Skills', 2], ['# to Spirit', 45], ['# to maximum Energy Shield', null]].sort());
  assert.deepEqual(resto, {});
  assert.ok(complexidade(montarConsulta(tipo, atributos, resto)) <= LIMITE_SEM_LOGIN);
});

teste('a lista embaixo do nome diz o que a busca procura, um por linha, com o mínimo', () => {
  const sceptre = resumoDaBusca(REAIS['sceptre-4ms'], cat).join(', ');
  assert.match(sceptre, /^\+4 to Level of all Minion Skills, .*Skeletal Warrior/, sceptre);
  assert.deepEqual(resumoDaBusca(REAIS['gloves-es-lightning'], cat), ['Energy Shield 120+', '+30% to Lightning Resistance', 'rarity rare']);
});

// Charm Slot, medido no site em 16/12: implícito 1 a 2, extra sempre +1, cinto de 3 = os dois juntos (485 à venda).
const CINTO = 'implicit.stat_1416292992';
const EXTRA = 'explicit.stat_554899692';
const belt = cat.tipos.find((t) => t.tipo === 'classe' && t.rotulo === 'Belt');

teste('charm slot: o certo vem primeiro e destacado, e cada parecido se explica', () => {
  for (const q of ['charm slot', 'char slot', 'charm']) {
    const l = filtrar(cat.atributos, q);
    assert.equal(l[0].rotulo, 'Has # Charm Slot', q);
    assert.deepEqual(l.filter((a) => a.usar).map((a) => a.rotulo), ['Has # Charm Slot'], q);
  }
  assert.ok(atributo('Has # Charm Slot').dica && atributo('# Charm Slot (Global)').dica);
  assert.deepEqual(atributo('Has # Charm Slot').ids, [CINTO], 'sem o implícito, esta escolha não acha cinto nenhum');
  assert.ok(!filtrar(cat.atributos, 'spirit').slice(0, 5).some((a) => a.usar), 'destaque vazou para outra busca');
});

teste('charm slot: 1, 2 e 3 viram os mods certos', () => {
  const stats = (min) => montarConsulta(belt, [escolhido(atributo('# Charm Slots in total'), min)]).query.stats;
  assert.deepEqual(stats(null), [{ type: 'and', filters: [{ id: CINTO, value: { min: 1 } }] }]);
  assert.deepEqual(stats(2), [{ type: 'count', value: { min: 1 }, filters: [{ id: CINTO, value: { min: 2 } }, { id: EXTRA, value: { min: 1 } }] }]);
  assert.deepEqual(stats(3), [{ type: 'and', filters: [{ id: CINTO, value: { min: 2 } }, { id: EXTRA, value: { min: 1 } }] }]);
});

teste('charm slot: abrir para editar devolve o total, junto com os outros atributos', () => {
  for (const n of [2, 3]) {
    const c = montarConsulta(belt, [escolhido(atributo('# Charm Slots in total'), n), escolhido(atributo('# to maximum Life'), 120)]);
    const lido = lerConsulta(c, cat);
    assert.deepEqual(lido.atributos.map((a) => [a.rotulo, a.min]), [['# Charm Slots in total', n], ['# to maximum Life', 120]]);
    assert.deepEqual(lido.resto, {});
    assert.equal(canon(montarConsulta(lido.tipo, lido.atributos, lido.resto)), canon(c));
    assert.deepEqual(resumoDaBusca(c, cat), [`${n} Charm Slots in total`, '120 to maximum Life'].map((x) => x.replace('120 to', '+120 to')));
  }
});

teste('charm slot: a busca de cinto dele (extra com mínimo 2) abre com o aviso de que não acha nada', () => {
  const c = { query: { status: { option: 'securable' }, stats: [{ type: 'count', value: { min: 1 }, filters: [{ id: EXTRA, value: { min: 2 } }, { id: 'fractured.stat_554899692', value: { min: 2 } }] }], filters: { type_filters: { filters: { category: { option: 'accessory.belt' } } } } } };
  const [a] = lerConsulta(c, cat).atributos;
  assert.equal(a.rotulo, '# Charm Slot (Global)');
  assert.match(avisoDoMinimo(a), /up to 1/);
  assert.equal(avisoDoMinimo({ ...a, min: 1 }), '');
  assert.equal(avisoDoMinimo({ ...a, min: null }), '');
});

// Filtros do item (pedido do grupo em 20/12: "um amuleto com +2 melee skill pra no máximo lv 36").
const { SEM_FILTROS, descreverFiltros } = await import('../renderer/src/web/monitor/adicionar-item.ts');
const amuletoMelee = () => [cat.tipos.find((t) => t.tipo === 'classe' && t.rotulo === 'Amulet'), [escolhido(atributo('# to Level of all Melee Skills'), 2)]];

teste('o pedido do grupo: Amulet, +2 Melee Skills e nível exigido até 36, e o processo principal aceita', () => {
  const [tipo, attrs] = amuletoMelee();
  const c = montarConsulta(tipo, attrs, {}, { ...SEM_FILTROS, nivelAte: 36 });
  assert.deepEqual(c.query.filters.req_filters, { filters: { lvl: { max: 36 } } });
  assert.equal(c.query.filters.type_filters.filters.category.option, 'accessory.amulet');
  const b = buscaManual({ nome: 'Amulet', teto: { valor: 1, moeda: 'divine' }, consulta: c });
  assert.deepEqual(b.consulta.query.filters.req_filters, { filters: { lvl: { max: 36 } } });
  assert.deepEqual(resumoDaBusca(c, cat), ['+2 to Level of all Melee Skills', 'level req up to 36']);
});

teste('todos os filtros vão no formato do site e voltam iguais ao abrir para editar', () => {
  const [tipo, attrs] = amuletoMelee();
  const f = { nivelAte: 36, strAte: 50, dexAte: 60, intAte: 70, ilvlMin: 75, socketsMin: 2, corrompido: 'nao' };
  const c = montarConsulta(tipo, attrs, {}, f);
  assert.deepEqual(c.query.filters.req_filters, { filters: { lvl: { max: 36 }, str: { max: 50 }, dex: { max: 60 }, int: { max: 70 } } });
  assert.deepEqual(c.query.filters.type_filters.filters.ilvl, { min: 75 });
  assert.deepEqual(c.query.filters.equipment_filters, { filters: { rune_sockets: { min: 2 } } });
  assert.deepEqual(c.query.filters.misc_filters, { filters: { corrupted: { option: 'false' } } });
  const lido = lerConsulta(c, cat);
  assert.deepEqual(lido.filtros, f);
  assert.deepEqual(lido.resto, {}, 'filtro da caixa vazou para o aviso de "também filtra"');
  assert.equal(canon(montarConsulta(lido.tipo, lido.atributos, lido.resto, lido.filtros)), canon(c));
  assert.deepEqual(descreverFiltros({ ...SEM_FILTROS, corrompido: 'sim' }), ['corrupted only']);
  assert.deepEqual(montarConsulta(tipo, attrs, {}, { ...SEM_FILTROS, corrompido: 'sim' }).query.filters.misc_filters, { filters: { corrupted: { option: 'true' } } });
});

teste('sem filtro nenhum, a consulta é a mesma de antes', () => {
  const [tipo, attrs] = amuletoMelee();
  assert.equal(canon(montarConsulta(tipo, attrs, {}, SEM_FILTROS)), canon(montarConsulta(tipo, attrs)));
  assert.equal(montarConsulta(tipo, attrs).query.filters.req_filters, undefined);
});

teste('filtro de site que a caixa não escreveria (nível de 20 a 40) fica no aviso, intocado', () => {
  const [tipo, attrs] = amuletoMelee();
  const c = montarConsulta(tipo, attrs, { filters: { req_filters: { filters: { lvl: { min: 20, max: 40 } } }, misc_filters: { filters: { corrupted: { option: 'false' }, mirrored: { option: 'false' } } } } });
  const lido = lerConsulta(c, cat);
  assert.equal(lido.filtros.nivelAte, null);
  assert.equal(lido.filtros.corrompido, 'nao');
  assert.deepEqual(lido.resto.filters.req_filters, { filters: { lvl: { min: 20, max: 40 } } });
  assert.equal(canon(montarConsulta(lido.tipo, lido.atributos, lido.resto, lido.filtros)), canon(c));
});

console.log(`adicionar item: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
