// O que vem marcado num item de verdade, e com que mínimo: é o que decide se o preço recomendado é do item ou de um pior.
import fs from 'node:fs';
import { makePriceData } from './item-fixtures.mjs';
const { parseItem } = await import('../renderer/src/parser/item-parser.ts');
const { buildPlan } = await import('../renderer/src/web/price-check/filters/create-plan.ts');
const { marcarImportantes } = await import('../renderer/src/web/price-check/importancia.ts');
const url = new URL('../.teste/demo/trade-data.json', import.meta.url);
if (!fs.existsSync(url)) { console.log('ok (pulado: sem .teste/demo/trade-data.json nesta máquina)'); process.exit(0); }
const dados = await makePriceData(JSON.parse(fs.readFileSync(url, 'utf8')));
const item = parseItem(fs.readFileSync(new URL('../.teste/demo/amulet.txt', import.meta.url), 'utf8').replace(/\r/g, ''));
const pesos = JSON.parse(fs.readFileSync(new URL('../renderer/public/data/pesos-mods.json', import.meta.url), 'utf8'));
const lista = marcarImportantes(item, buildPlan(item, dados, 10), pesos);
let falhas = 0;
const confere = (nome, ok, veio) => { if (ok) console.log('ok', nome); else { falhas++; console.log('FALHOU', nome, '| veio', JSON.stringify(veio)); } };
const minion = lista.find((f) => /Level of all Minion Skills/.test(f.text));
confere('+3 Minion Skills vem marcado', minion?.enabled === true, minion);
confere('+3 busca por 3, nunca por 2', minion?.min === 3, minion?.min);
// Desde 22/12 (pedido dele): vêm marcados todos os prefixos e sufixos, e mais nada.
const marcados = lista.filter((f) => f.enabled).map((f) => f.text).sort();
const esperados = ['+3 to Level of all Minion Skills', '+31% to Lightning Resistance', '+78 to maximum Energy Shield', '46% increased maximum Energy Shield'].sort();
confere('marcados: os 4 prefixos e sufixos do amulet', JSON.stringify(marcados) === JSON.stringify(esperados), marcados);
const implicito = lista.find((f) => f.tag === 'implicit');
confere('implícito desmarcado', implicito && !implicito.enabled, implicito);
confere('totais e pseudo desmarcados', lista.filter((f) => f.tag === 'pseudo' || f.kind === 'prop').every((f) => !f.enabled), lista.filter((f) => f.enabled && f.tag === 'pseudo'));
const raio = lista.find((f) => /Lightning Resistance/.test(f.text) && f.tag !== 'pseudo');
confere('a linha que o total somava fica à vista', raio && !raio.hidden, raio);
const res = lista.find((f) => /total Elemental Resistance/.test(f.text));
confere('valor grande continua com a folga de 10%', res?.min === 27, res?.min);
confere('todo filtro tem peso (o "soltar" usa)', lista.every((f) => typeof f.peso === 'number'), lista.find((f) => typeof f.peso !== 'number'));
process.exit(falhas ? 1 : 0);
