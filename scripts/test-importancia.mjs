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
const marcados = lista.filter((f) => f.enabled).length;
confere('marca de 1 a 4 mods', marcados >= 1 && marcados <= 4, marcados);
const res = lista.find((f) => /total Elemental Resistance/.test(f.text));
confere('valor grande continua com a folga de 10%', res?.min === 27, res?.min);
process.exit(falhas ? 1 : 0);
