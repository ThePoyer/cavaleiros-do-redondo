// Código de monitoramento: o que ele cola é entrada de fora, então o teste cobre o caminho certo e os tortos.
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ler, escrever, buscaManual, CodigoInvalido } = require('../main/src/monitor/codigo.cjs');

const empacotar = (dados) => 'CDR1.' + zlib.gzipSync(Buffer.from(typeof dados === 'string' ? dados : JSON.stringify(dados))).toString('base64url');
const consulta = () => ({ query: { status: { option: 'available' }, stats: [{ type: 'and', filters: [{ id: 'explicit.stat_2162097452', value: { min: 3 } }] }], filters: { type_filters: { filters: { category: { option: 'accessory.amulet' } } }, trade_filters: { filters: { price: { option: 'divine', max: 5 }, collapse: { option: 'true' } } } } }, sort: { price: 'desc' } });
const pacote = (extra = {}) => ({ v: 1, nome: 'Infernalist', liga: 'Conquerors of Wraeclast', buscas: [{ id: 'amulet', nome: 'Amulet +3', slot: 'Amulet', porque: 'cada +1 rende 12% de dano', teto: { valor: 3, moeda: 'divine' }, alta: true, consulta: consulta() }], ...extra });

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
const recusa = (texto, re) => assert.throws(() => ler(texto), (e) => e instanceof CodigoInvalido && re.test(e.message), `devia recusar: ${re}`);

teste('ida e volta', () => {
  const r = ler(empacotar(pacote()));
  assert.equal(r.tipo, 'codigo');
  assert.equal(r.nome, 'Infernalist');
  assert.equal(r.buscas[0].nome, 'Amulet +3');
  assert.deepEqual(r.buscas[0].teto, { valor: 3, moeda: 'divine' });
  assert.equal(r.buscas[0].alta, true);
  const volta = ler(escrever({ nome: r.nome, liga: r.liga, buscas: r.buscas }));
  assert.deepEqual(volta.buscas, r.buscas);
});

teste('a busca sempre sai barata primeiro, em Instant Buyout e sem filtro de preço', () => {
  const c = ler(empacotar(pacote())).buscas[0].consulta;
  assert.deepEqual(c.sort, { price: 'asc' });
  assert.equal(c.query.status.option, 'securable');
  assert.equal(c.query.filters.trade_filters, undefined);
  assert.equal(c.query.filters.type_filters.filters.category.option, 'accessory.amulet');
});

teste('código no meio de uma mensagem, com texto em volta', () => {
  const r = ler(`Cola isso no app:\n\n${empacotar(pacote())}\n\nqualquer coisa me chama`);
  assert.equal(r.buscas.length, 1);
});

teste('chat que quebrou a linha no meio do código', () => {
  const c = empacotar(pacote());
  const meio = Math.floor(c.length / 2);
  assert.equal(ler(c.slice(0, meio) + '\n' + c.slice(meio)).buscas.length, 1);
  assert.equal(ler('"' + c.slice(0, meio) + '\r\n  ' + c.slice(meio) + '"\ncola lá').buscas.length, 1);
});

teste('cortado, vazio, outro texto', () => {
  recusa(empacotar(pacote()).slice(0, 80), /arrived cut/);
  recusa('', /Paste the import code/);
  recusa('bom dia', /not an import code/);
  recusa(empacotar('isto não é json'), /could not be opened/);
});

teste('bomba de compressão e lista enorme são recusadas', () => {
  recusa('CDR1.' + zlib.gzipSync(Buffer.alloc(50 * 1024 * 1024)).toString('base64url'), /arrived cut/);
  recusa(empacotar(pacote({ buscas: Array.from({ length: 25 }, () => pacote().buscas[0]) })), /limit is 24/);
  recusa(empacotar(pacote({ buscas: [] })), /no searches/);
  recusa(empacotar(pacote({ v: 2 })), /newer version/);
});

teste('busca sem teto, sem filtro ou com teto absurdo é recusada pelo nome', () => {
  const com = (b) => empacotar(pacote({ buscas: [{ ...pacote().buscas[0], ...b }] }));
  recusa(com({ teto: null }), /"Amulet \+3" came without a maximum price/);
  recusa(com({ teto: { valor: -1, moeda: 'divine' } }), /without a maximum price/);
  recusa(com({ teto: { valor: 1, moeda: 'real' } }), /without a maximum price/);
  recusa(com({ consulta: { query: { stats: [{ type: 'and', filters: [] }] } } }), /does not filter anything/);
  recusa(com({ consulta: null }), /is empty/);
});

teste('chave estranha não passa, protótipo não é tocado', () => {
  const j = JSON.stringify(pacote()).replace('"stats":', '"__proto__":{"sujo":1},"constructor":{"a":1},"a b":2,"stats":');
  const r = ler(empacotar(j));
  assert.equal({}.sujo, undefined);
  assert.deepEqual(Object.keys(r.buscas[0].consulta.query).sort(), ['filters', 'stats', 'status']);
});

teste('ids repetidos viram ids diferentes; caractere de controle sai do nome', () => {
  const b = pacote().buscas[0];
  const r = ler(empacotar(pacote({ buscas: [b, { ...b, nome: 'Dois\u0000\nlinhas' }] })));
  assert.notEqual(r.buscas[0].id, r.buscas[1].id);
  assert.equal(r.buscas[1].nome, 'Dois linhas');
});

teste('link do site com a busca dentro (H4sI) entra, e o preço do link vira sugestão de teto', () => {
  const id = zlib.gzipSync(Buffer.from(JSON.stringify(consulta().query))).toString('base64url');
  const r = ler(`https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast/${id}`);
  assert.equal(r.tipo, 'link');
  assert.equal(r.liga, 'Conquerors of Wraeclast');
  assert.deepEqual(r.buscas[0].teto, { valor: 5, moeda: 'divine' });
  assert.equal(r.buscas[0].consulta.query.filters.trade_filters, undefined);
  const q = ler(`https://www.pathofexile.com/trade2/search/poe2/Standard?q=${encodeURIComponent(JSON.stringify({ query: { type: 'Solar Amulet', stats: [] } }))}`);
  assert.equal(q.buscas[0].nome, 'Solar Amulet');
  assert.equal(q.buscas[0].teto, null);
});

teste('link curto (sem a busca dentro) explica o que fazer', () => {
  recusa('https://www.pathofexile.com/trade2/search/poe2/Standard/abc123XY', /copy the address again/);
});

teste("busca montada na tela: Instant Buyout, mais barato primeiro, liga atual e id estável", () => {
  const entrada = { nome: "Rattling Sceptre, +4 Minion", teto: { valor: 3, moeda: "divine" }, consulta: { query: { type: "Rattling Sceptre", stats: [{ type: "count", value: { min: 1 }, filters: [{ id: "explicit.stat_2162097452", value: { min: 4 } }, { id: "desecrated.stat_2162097452", value: { min: 4 } }] }], filters: { equipment_filters: { filters: { spirit: { min: 100 } } } } }, sort: { price: "asc" } } };
  const b = buscaManual(entrada);
  assert.equal(b.liga, "");
  assert.equal(b.consulta.query.status.option, "securable");
  assert.deepEqual(b.consulta.sort, { price: "asc" });
  assert.equal(b.consulta.query.filters.equipment_filters.filters.spirit.min, 100);
  assert.match(b.id, /^item-[0-9a-f]{10}$/);
  assert.equal(buscaManual(structuredClone(entrada)).id, b.id, "a mesma busca mudou de id");
  assert.equal(b.teto.moeda, "divine");
});

teste("busca montada na tela sem preço, sem filtro ou com lixo é recusada", () => {
  const ok = { query: { type: "Rattling Sceptre" } };
  assert.throws(() => buscaManual({ nome: "x", teto: { valor: 0, moeda: "divine" }, consulta: ok }), /the most you would pay/);
  assert.throws(() => buscaManual({ nome: "x", teto: { valor: 2, moeda: "mirror" }, consulta: ok }), /the most you would pay/);
  assert.throws(() => buscaManual({ nome: "x", teto: { valor: 2, moeda: "chaos" }, consulta: { query: { stats: [] } } }), /does not filter anything/);
  assert.throws(() => buscaManual(null), /Pick the item/);
  const b = buscaManual({ nome: "a\u0007b".repeat(60), teto: { valor: 2, moeda: "chaos" }, consulta: { query: { type: "Solar Amulet", filters: { trade_filters: { filters: { price: { max: 1 } } } } } } });
  assert.ok(b.nome.length <= 80 && !/\u0007/.test(b.nome));
  assert.equal(b.consulta.query.filters.trade_filters, undefined, "o teto não pode ir no filtro do site");
});

console.log(`código: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
