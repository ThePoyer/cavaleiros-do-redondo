// O leitor do templo contra prints de verdade do jogo (só as partes lidas; o resto da tela está em preto).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { lerPng } from './png.mjs';

const require = createRequire(import.meta.url);
const { lerTemplo } = require('../main/src/templo/leitor.cjs');
const print = (n) => lerPng(new URL(`./fixtures/templo/${n}.png`, import.meta.url));

let feitos = 0;
let erros = 0;
function teste(nome, fn) {
  feitos++;
  try {
    fn();
  } catch (e) {
    erros++;
    console.log(`ERRO: ${nome}\n  ${String(e?.message || e).split('\n').slice(0, 12).join('\n  ')}`);
  }
}
const salas = (r) => Object.fromEntries(r.casas.filter((c) => c.tipo === 'sala').map((c) => [`${c.c},${c.l}`, c.sala]));
const paths = (r) => r.casas.filter((c) => c.tipo === 'path').map((c) => `${c.c},${c.l}:${c.portas.join('')}`);
const cartas = (r) => r.cartas.map((c) => c.sala ?? 'path:' + c.portas.join(''));
const meds = (r) => r.medalhoes.map((m) => m.medalhao + (m.sala ? '=' + m.sala : ''));

// Conferido no olho, casa por casa, em 17/12/2026.
const CHEIO = {
  salas: { '1,0': 'currency_vault', '8,0': 'augments_vault', '3,1': 'architect_chamber', '6,1': 'royal_access_chamber', '6,2': 'augments_vault', '4,3': 'garrison', '4,4': 'commander', '5,4': 'synthflesh_lab', '3,5': 'armoury', '4,5': 'garrison', '5,5': 'flesh_surgeon', '6,5': 'golem_works', '2,6': 'golem_works', '3,6': 'smithy', '7,6': 'golem_works', '2,7': 'corruption_chamber', '3,7': 'thaumaturge', '5,7': 'smithy', '6,7': 'legion_barracks', '5,8': 'golem_works', '6,8': 'spymaster', '7,8': 'legion_barracks' },
  paths: ['4,6:NSLO', '5,6:NSLO', '6,6:NSLO', '4,7:NSLO', '4,8:NSLO'],
  cartas: ['path:LO', 'alchemy_lab', 'path:SO', 'commander'],
  meds: ['estazunti', 'uromoti=commander', 'estazunti', 'uromoti=corruption_chamber'],
};
const igual = (r, e) => {
  assert.deepEqual(salas(r), e.salas);
  assert.deepEqual(paths(r), e.paths);
  assert.deepEqual(cartas(r), e.cartas);
  assert.deepEqual(meds(r), e.meds);
  assert.equal(r.duvidas, 0);
};

const cheio = print('cheio');
teste('templo cheio: 22 salas, corredores, cartas e medalhões', () => igual(lerTemplo(cheio), CHEIO));

teste('as casas verdes do jogo, com a carta na mão', () => {
  assert.deepEqual(lerTemplo(cheio).casas.filter((c) => c.verde).map((c) => `${c.c},${c.l}`), ['4,2', '3,3', '5,3', '3,8'], 'a (3,8) é mais apagada');
});

teste('print dele de 17/12 (1077 px): a última carta de Path tem duas saídas, e o Dynamo ilumina os corredores a 3 passos', () => {
  const r = lerTemplo(print('energia'));
  assert.deepEqual(salas(r), { '5,2': 'architect_chamber', '5,6': 'garrison', '1,8': 'garrison', '5,8': 'generator' });
  assert.deepEqual(cartas(r), ['armoury', 'thaumaturge', 'alchemy_lab', 'path:NSO', 'thaumaturge', 'path:NL']);
  assert.deepEqual(r.casas.filter((c) => c.energia).map((c) => `${c.c},${c.l}`), ['4,6', '4,7', '5,7', '2,8', '3,8', '4,8']);
  assert.equal(lerTemplo(print('novo-1.0')).casas.filter((c) => c.energia).length, 0, 'sem Generator não há energia');
});

teste('a carta Sacrifice Room (a adaga vermelha) não é Path', () => {
  assert.deepEqual(cartas(lerTemplo(print('sacrificio'))), ['path:NL', 'path:NLO', 'path:NSLO', 'sacrifice_room']);
});

teste('templo novo da 1.0: 3 Garrison, o Architect e as 6 cartas', () => {
  const r = lerTemplo(print('novo-1.0'));
  assert.deepEqual(salas(r), { '5,2': 'architect_chamber', '4,5': 'garrison', '5,6': 'garrison', '1,8': 'garrison' });
  assert.deepEqual(paths(r), ['4,6:NSL', '4,7:NSL', '5,7:NO', '2,8:LO', '3,8:LO', '4,8:NSO']);
  assert.deepEqual(cartas(r), ['path:NSLO', 'treasure_vault', 'generator', 'generator', 'golem_works', 'garrison']);
  assert.deepEqual(meds(r), []);
});

teste("medalhões: Puhuarte's e os dois de sala", () => {
  assert.deepEqual(meds(lerTemplo(print('medalhoes'))), ['estazunti', 'uromoti=smithy', 'estazunti', 'uromoti=garrison', 'puhuarte']);
});

teste('6 de 6 medalhões, e as Restricted Rooms na mão', () => {
  const r = lerTemplo(print('restritas'));
  assert.deepEqual(meds(r), ['juatalotli', 'uromoti=generator', 'estazunti', 'uromoti=golem_works', 'quipolatl', 'juatalotli']);
  assert.deepEqual(cartas(r), ['royal_access_chamber', 'lineage_gems_vault', 'lineage_gems_vault', 'augments_vault', 'uniques_vault', 'extraction_chamber']);
});

teste('BGRA, que é como o Electron entrega a foto', () => {
  const data = new Uint8Array(cheio.data);
  for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
  igual(lerTemplo({ ...cheio, data, bgra: true }), CHEIO);
});

// As telas dos amigos, montadas a partir do print dele: prova a conta de escala, não substitui um print de lá.
function refazer(img, width, height) {
  const k = height / img.height;
  const lados = Math.round(img.width * k);
  const data = new Uint8Array(width * height * 4);
  const um = (x, y, c) => {
    const px = Math.max(0, Math.min(img.width - 1.001, (x + 0.5) / k - 0.5));
    const py = Math.max(0, Math.min(img.height - 1.001, (y + 0.5) / k - 0.5));
    const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, i = (y0 * img.width + x0) * 4 + c, d = img.data, w = img.width * 4;
    return (d[i] * (1 - fx) + d[i + 4] * fx) * (1 - fy) + (d[i + w] * (1 - fx) + d[i + w + 4] * fx) * fy;
  };
  const borda = 400 * k;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // As cartas grudam na esquerda, os medalhões na direita, a grade fica no meio.
      const ox = x < borda ? x : x >= width - borda * 0.7 ? x + lados - width : x + (lados - width) / 2;
      for (let c = 0; c < 3; c++) data[(y * width + x) * 4 + c] = um(ox, y, c);
    }
  return { width, height, data };
}
for (const [w, h] of [[1920, 1080], [2560, 1440], [3440, 1440]]) teste(`tela de ${w}x${h} (montada)`, () => igual(lerTemplo(refazer(cheio, w, h)), CHEIO));

teste('tela sem templo: diz que não achou, sem inventar sala', () => {
  const ruido = { width: 1920, height: 1080, data: new Uint8Array(1920 * 1080 * 4).map((_, i) => (i * 7919) % 97) };
  assert.equal(lerTemplo(ruido).aberto, false);
  assert.equal(lerTemplo({ ...ruido, data: new Uint8Array(1920 * 1080 * 4) }).aberto, false);
});

console.log(`templo: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
