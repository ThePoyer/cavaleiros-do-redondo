// Motor do monitor contra um site falso: relógio, anúncios, câmbio e cota são de mentira, a lógica é a de verdade.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Motor, ESTADOS, BLOQUEIO_MIN_MS } = require('../main/src/monitor/motor.cjs');

const SEG = 1000;
const MIN = 60 * SEG;
// Câmbio do mercado (poe.ninja) e o do site, que ordena a lista: de propósito um pouco diferentes.
const MERCADO = { divine: 1, chaos: 1 / 31.5, exalted: 1 / 196 };
const SITE = { divine: 1, chaos: 1 / 30, exalted: 1 / 150 };

let n = 0;
const anuncio = (valor, moeda, extra = {}) => ({ id: (++n).toString(16).padStart(64, '0'), valor, moeda, ...extra });

function mundo({ anuncios = [], uso = 0 } = {}) {
  const m = { t: Date.parse('2026-12-15T21:00:00-03:00'), anuncios, livre: true, uso, jogo: true, preco: 0, buscas: 0, pedidos: 0, erro: null, avisos: [], salvo: null, antesDoFetch: null };
  m.motor = new Motor({
    agora: () => m.t,
    liga: () => 'Liga',
    vivas: () => m.vivas ?? null,
    jogoAberto: () => m.jogo,
    ultimoPreco: () => m.preco,
    folga: () => ({ livre: m.livre, usoLongo: m.uso, bloqueadoAte: m.castigo || 0 }),
    cambio: async () => MERCADO,
    buscar: async (liga, consulta) => {
      m.buscas++;
      m.ligaUsada = liga;
      m.ultimaConsulta = consulta;
      const erro = typeof m.erro === 'function' ? m.erro(consulta) : m.erro;
      if (erro) throw erro;
      const max = consulta.query.filters?.trade_filters?.filters?.price?.max;
      const lista = [...m.anuncios]
        .filter((a) => !a.so || a.so === consulta.so)
        .filter((a) => max === undefined || (a.valor * SITE[a.moeda]) / SITE.exalted <= max)
        .sort((a, b) => a.valor * SITE[a.moeda] - b.valor * SITE[b.moeda]);
      return { id: 'q', total: lista.length, result: lista.slice(0, 100).map((a) => a.id) };
    },
    anuncios: async (ids) => {
      m.pedidos++;
      assert.ok(ids.length > 0 && ids.length <= 10, `lote de ${ids.length}`);
      m.antesDoFetch?.();
      return ids.map((id) => m.anuncios.find((a) => a.id === id)).filter(Boolean).map((a) => ({ id: a.id, listing: { indexed: '2026-12-15T23:00:00Z', fee: 1, price: { amount: a.valor, currency: a.moeda }, account: { name: 'Fulano#1' } }, item: { name: 'Gloom Medallion', typeLine: 'Solar Amulet', baseType: 'Solar Amulet', rarity: 'Rare', ilvl: 76, explicitMods: [{ description: '+3 to Level of all [Minion|Minion] Skills' }] } }));
    },
    aoAchar: (a) => m.avisos.push(a),
    salvar: (d) => (m.salvo = structuredClone(d)),
  });
  // Passa o tempo em passos de 1 s, como o timer do app.
  m.passar = async (ms) => {
    for (const fim = m.t + ms; m.t < fim; m.t += SEG) await m.motor.bater();
  };
  return m;
}

const busca = (id, valor, moeda = 'divine', extra = {}) => ({ id, nome: id, slot: 'Amulet', porque: '', liga: '', teto: { valor, moeda }, consulta: { so: extra.so, query: { filters: {} } }, ...extra });
const total = (m) => m.avisos.reduce((s, a) => s + a.itens.length, 0);

let erros = 0;
let feitos = 0;
async function teste(nome, fn) {
  feitos++;
  try {
    await fn();
  } catch (err) {
    erros++;
    console.log(`ERRO: ${nome}\n  ${String(err?.stack || err).split('\n').slice(0, 4).join('\n  ')}`);
  }
}

await teste('primeira volta mostra o que já está à venda dentro do teto, e só isso', async () => {
  const m = mundo({ anuncios: [anuncio(15, 'chaos'), anuncio(20, 'chaos'), anuncio(2, 'divine'), anuncio(5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(30 * SEG);
  assert.equal(total(m), 2);
  assert.equal(m.avisos[0].jaEstavam, true);
  assert.equal(m.avisos[0].itens[0].novo, false);
  const b = m.motor.resumo().buscas[0];
  assert.equal(b.dentro, 2);
  assert.deepEqual([b.menor.valor, b.menor.moeda], [15, 'chaos']);
  assert.equal(b.primeira, false);
});

await teste('nada novo: nenhuma repetição de aviso, e um pedido só por volta', async () => {
  const m = mundo({ anuncios: [anuncio(15, 'chaos'), ...Array.from({ length: 40 }, (_, i) => anuncio(2 + i, 'divine'))] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(20 * SEG);
  assert.equal(total(m), 1);
  const [b0, p0] = [m.buscas, m.pedidos];
  await m.passar(10 * MIN);
  assert.equal(total(m), 1);
  assert.ok(m.buscas - b0 >= 10, `só ${m.buscas - b0} voltas em 10 min`);
  assert.equal(m.pedidos - p0, 0, 'abriu anúncio sem nada ter mudado');
});

await teste('cada volta pergunta de novo ao site (sem cache no caminho)', async () => {
  const m = mundo({ anuncios: [anuncio(5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(5 * MIN);
  assert.ok(m.buscas >= 5, `${m.buscas} buscas em 5 min`);
});

await teste('anúncio novo dentro do teto avisa uma vez, como novo', async () => {
  const m = mundo({ anuncios: [anuncio(5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(MIN);
  assert.equal(total(m), 0);
  m.anuncios.push(anuncio(18, 'chaos'));
  await m.passar(5 * MIN);
  assert.equal(total(m), 1);
  assert.equal(m.avisos[0].jaEstavam, false);
  assert.equal(m.avisos[0].itens[0].novo, true);
  assert.equal(m.avisos[0].itens[0].mods[0], '+3 to Level of all Minion Skills');
});

await teste('item caro que baixou de preço avisa, mesmo com o mesmo id', async () => {
  const caro = anuncio(5, 'divine');
  const m = mundo({ anuncios: [caro, anuncio(6, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(MIN);
  caro.valor = 0.8;
  await m.passar(3 * MIN);
  assert.equal(total(m), 1);
});

await teste('moeda trocada: o que o site põe depois de um item acima do teto não escapa', async () => {
  // No site, 160 ex (1,07 div) vem depois de 31 chaos (1,03 div). No mercado, 160 ex são 0,82 div: dentro do teto de 0,9.
  const m = mundo({ anuncios: [anuncio(31, 'chaos'), anuncio(160, 'exalted'), anuncio(3, 'divine')] });
  m.motor.importar([busca('a', 0.9)]);
  await m.passar(30 * SEG);
  assert.equal(total(m), 1);
  assert.equal(m.avisos[0].itens[0].preco.moeda, 'exalted');
});

await teste('já avisado só avisa de novo se cair 10% ou mais', async () => {
  const a = anuncio(0.9, 'divine');
  const m = mundo({ anuncios: [a, anuncio(4, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(MIN);
  a.valor = 0.86;
  await m.passar(25 * MIN);
  assert.equal(total(m), 1);
  assert.equal(m.motor.resumo().achados[0].preco.valor, 0.86, 'preço do achado fica em dia');
  a.valor = 0.7;
  await m.passar(25 * MIN);
  assert.equal(total(m), 2);
  assert.equal(m.avisos[1].itens[0].baixou, true);
});

await teste('vendedor que subiu o preço: o achado fica marcado, sem novo aviso', async () => {
  const [a, c] = [anuncio(0.5, 'divine'), anuncio(0.6, 'divine')];
  const m = mundo({ anuncios: [a, c, anuncio(4, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(MIN);
  a.valor = 1.2; // passou do teto, mas ainda aparece na busca
  c.valor = 3; // sumiu da busca
  await m.passar(25 * MIN);
  assert.equal(total(m), 2);
  const achado = (id) => m.motor.resumo().achados.find((x) => x.id === id);
  assert.equal(achado(a.id).encareceu, true);
  assert.equal(achado(a.id).preco.valor, 1.2);
  assert.ok(achado(c.id).saiuEm > 0);
});

await teste('item conhecido acima do teto que baixou e mudou de lugar na lista é aberto logo', async () => {
  const [a, c] = [anuncio(1.2, 'divine'), anuncio(1.3, 'divine')];
  const m = mundo({ anuncios: [a, c] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(6 * MIN);
  assert.equal(total(m), 0);
  c.valor = 0.9;
  await m.passar(2 * MIN);
  assert.equal(total(m), 1);
  assert.equal(m.avisos[0].itens[0].novo, true);
});

await teste('achado que sumiu do site fica marcado como vendido', async () => {
  const a = anuncio(0.5, 'divine');
  const m = mundo({ anuncios: [a, anuncio(4, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(MIN);
  m.anuncios.splice(0, 1);
  await m.passar(3 * MIN);
  assert.ok(m.motor.resumo().achados[0].saiuEm > 0);
  assert.equal(m.motor.resumo().buscas[0].dentro, 0);
});

await teste('teto abaixo do mercado: mostra quanto custa o mais barato, sem perguntar toda hora', async () => {
  const m = mundo({ anuncios: [anuncio(9, 'divine'), anuncio(12, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(30 * SEG);
  const b = m.motor.resumo().buscas[0];
  assert.deepEqual([b.menor.valor, b.menor.moeda, b.dentro], [9, 'divine', 0]);
  const p0 = m.pedidos;
  await m.passar(50 * MIN);
  assert.equal(m.pedidos, p0);
  assert.equal(m.motor.resumo().buscas[0].menor.valor, 9, 'a informação fica na tela');
});

await teste('castigo que o price check levou também para a ronda', async () => {
  const m = mundo({ anuncios: [anuncio(5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  m.castigo = m.t + 10 * MIN;
  await m.passar(5 * MIN);
  assert.equal(m.buscas, 0);
  assert.equal(m.motor.estado(), ESTADOS.BLOQUEADO);
  assert.equal(m.motor.resumo().volta, m.castigo);
});

await teste('busca larga (250 dentro do teto): tudo conta como "já à venda", sem falsa novidade', async () => {
  const m = mundo({ anuncios: Array.from({ length: 250 }, (_, i) => anuncio(0.1 + i / 1000, 'divine')) });
  m.motor.importar([busca('a', 1)]);
  await m.passar(60 * MIN);
  assert.ok(m.avisos.every((a) => a.jaEstavam), 'virou novidade');
  assert.equal(total(m), 100);
});

await teste('429: para por 10 min no mínimo, e o bloqueio sobrevive a reabrir o app', async () => {
  const m = mundo({ anuncios: [anuncio(5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  m.erro = Object.assign(new Error('limite'), { status: 429, retry: 60 });
  await m.passar(5 * SEG);
  assert.equal(m.buscas, 1);
  assert.equal(m.motor.estado(), ESTADOS.BLOQUEADO);
  await m.passar(BLOQUEIO_MIN_MS - 10 * SEG);
  assert.equal(m.buscas, 1, 'insistiu durante o bloqueio');
  const outro = mundo();
  outro.t = m.t;
  outro.motor.carregar(m.salvo);
  assert.equal(outro.motor.estado(), ESTADOS.BLOQUEADO);
  m.erro = null;
  await m.passar(MIN);
  assert.ok(m.buscas >= 2);
  assert.equal(m.motor.estado(), ESTADOS.PROCURANDO);
});

await teste('castigo maior que 10 min vale inteiro', async () => {
  const m = mundo();
  m.motor.importar([busca('a', 1)]);
  m.erro = Object.assign(new Error('limite'), { status: 429, retry: 3600 });
  await m.passar(5 * SEG);
  m.erro = null;
  await m.passar(59 * MIN);
  assert.equal(m.buscas, 1);
});

await teste('cota cheia do nosso lado espera sem virar erro nem bloqueio', async () => {
  const m = mundo({ anuncios: [anuncio(5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  m.erro = Object.assign(new Error('Aguarde 20 s'), { retry: 20 });
  await m.passar(5 * SEG);
  assert.equal(m.motor.estado(), ESTADOS.PROCURANDO);
  m.erro = null;
  await m.passar(MIN);
  assert.ok(m.buscas >= 2);
});

await teste('sem folga de cota ou logo depois do price check: cede a vez', async () => {
  const m = mundo({ anuncios: [anuncio(1.2, 'divine')] });
  m.livre = false;
  m.motor.importar([busca('a', 1)]);
  await m.passar(2 * MIN);
  assert.equal(m.buscas, 0);
  assert.equal(m.motor.estado(), ESTADOS.CEDENDO);
  m.livre = true;
  m.preco = m.t;
  await m.passar(6 * SEG);
  assert.equal(m.buscas, 0, 'pediu em cima do price check');
  await m.passar(10 * SEG);
  assert.equal(m.buscas, 1);
});

await teste('sem resposta do site: estado de erro, espera 1, 2, 5 e 10 min, e se recupera', async () => {
  const m = mundo({ anuncios: [anuncio(5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  m.erro = Object.assign(new Error('sem conexão'), { network: true });
  await m.passar(5 * SEG);
  assert.equal(m.motor.estado(), ESTADOS.ERRO);
  await m.passar(50 * MIN);
  assert.ok(m.buscas <= 8, `${m.buscas} tentativas em 50 min fora do ar`);
  m.erro = null;
  await m.passar(12 * MIN);
  assert.equal(m.motor.estado(), ESTADOS.PROCURANDO);
  assert.equal(m.motor.erros, 0);
});

await teste('verificação do site: para e só volta quando ele passar por ela', async () => {
  const m = mundo({ anuncios: [anuncio(1.2, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  m.erro = Object.assign(new Error('verificação'), { status: 403, code: 'blocked' });
  await m.passar(5 * SEG);
  assert.equal(m.motor.estado(), ESTADOS.VERIFICAR);
  await m.passar(20 * MIN);
  assert.equal(m.buscas, 1);
  m.erro = null;
  m.motor.verificado();
  await m.passar(5 * SEG);
  assert.equal(m.buscas, 2);
});

await teste('jogo fechado: nenhum pedido', async () => {
  const m = mundo({ anuncios: [anuncio(0.5, 'divine')] });
  m.jogo = false;
  m.motor.importar([busca('a', 1)]);
  await m.passar(10 * MIN);
  assert.equal(m.buscas, 0);
  assert.equal(m.motor.estado(), ESTADOS.SEM_JOGO);
});

await teste('busca recusada pelo site fica marcada e as outras seguem', async () => {
  const m = mundo({ anuncios: [anuncio(0.5, 'divine')] });
  m.erro = (c) => (c.so === 'ruim' ? Object.assign(new Error('Unknown stat'), { status: 400 }) : null);
  m.motor.importar([busca('ruim', 1, 'divine', { so: 'ruim' }), busca('boa', 1)]);
  await m.passar(5 * MIN);
  const [ruim, boa] = m.motor.resumo().buscas;
  assert.match(ruim.problema, /Unknown stat/);
  assert.equal(boa.problema, '');
  assert.ok(boa.ultima > 0);
  assert.equal(m.motor.estado(), ESTADOS.PROCURANDO);
});

await teste('busca complexa demais para o site sem login: o aviso diz o que fazer, em português', async () => {
  const m = mundo();
  m.erro = Object.assign(new Error('Query is too complex. Please reduce the amount of filters used.\nLogging in will increase this limit.'), { status: 400 });
  m.motor.importar([busca('grande', 1)]);
  await m.passar(5 * SEG);
  assert.match(m.motor.resumo().buscas[0].problema, /grande demais.*lápis/);
});

await teste('todas recusadas: não diz que está procurando', async () => {
  const m = mundo();
  m.erro = Object.assign(new Error('Unknown stat'), { status: 400 });
  m.motor.importar([busca('ruim', 1)]);
  await m.passar(10 * MIN);
  assert.equal(m.motor.estado(), ESTADOS.ERRO);
  assert.ok(m.buscas <= 2, `${m.buscas} buscas numa consulta recusada`);
  m.erro = null;
  await m.passar(65 * MIN);
  assert.equal(m.motor.estado(), ESTADOS.PROCURANDO);
});

await teste('prioridade alta roda perto do dobro', async () => {
  const m = mundo();
  const conta = {};
  m.erro = (c) => ((conta[c.so] = (conta[c.so] || 0) + 1), null);
  m.motor.importar([busca('alta', 1, 'divine', { so: 'alta', alta: true }), busca('b', 1, 'divine', { so: 'b' }), busca('c', 1, 'divine', { so: 'c' }), busca('d', 1, 'divine', { so: 'd' })]);
  await m.passar(3 * 60 * MIN);
  const razao = conta.alta / ((conta.b + conta.c + conta.d) / 3);
  assert.ok(razao > 1.5 && razao < 2.6, `razão ${razao.toFixed(2)}`);
});

// A conta da casa: 24 pedidos de qualquer tipo em 5 min (trade.cjs); o monitor fica com metade, ou 80% na primeira volta.
await teste('oito horas seguidas: menos da metade da cota de 6 h e nunca perto dos 24 pedidos em 5 min', async () => {
  const m = mundo({ anuncios: [anuncio(5, 'divine'), anuncio(0.8, 'divine'), anuncio(1.2, 'divine')] });
  const [buscas, todos] = [[], []];
  m.erro = () => (buscas.push(m.t), todos.push(m.t), null);
  m.antesDoFetch = () => todos.push(m.t);
  const na = (lista, ms) => lista.filter((x) => m.t - x < ms).length;
  m.motor.folga = (primeira) => ({ livre: na(todos, 5 * MIN) + 1 <= Math.floor(24 * (primeira ? 0.8 : 0.5)), usoLongo: na(buscas, 6 * 60 * MIN) / 600, bloqueadoAte: 0 });
  m.motor.importar(Array.from({ length: 8 }, (_, i) => busca(`b${i}`, i % 2 ? 1 : 0.1)));
  await m.passar(8 * 60 * MIN);
  const pior = (lista, ms) => Math.max(...lista.map((h) => lista.filter((x) => x >= h && x < h + ms).length));
  assert.ok(pior(buscas, 6 * 60 * MIN) < 300, `${pior(buscas, 6 * 60 * MIN)} buscas em 6 h`);
  assert.ok(pior(todos, 5 * MIN) <= 22, `${pior(todos, 5 * MIN)} pedidos em 5 min`);
  assert.ok(m.motor.resumo().buscas.every((b) => b.ultima > m.t - 20 * MIN), 'alguma busca ficou para trás');
});

await teste('moeda sem cotação é ignorada sem derrubar a busca', async () => {
  const m = mundo({ anuncios: [anuncio(1, 'divine')] });
  SITE['moeda-nova'] = 0.001;
  m.anuncios.push(anuncio(1, 'moeda-nova'));
  m.motor.importar([busca('a', 2)]);
  await m.passar(30 * SEG);
  assert.equal(total(m), 1);
  assert.equal(m.motor.estado(), ESTADOS.PROCURANDO);
});

await teste('teto maior mostra o que já existia como "já à venda"', async () => {
  const m = mundo({ anuncios: [anuncio(2, 'divine'), anuncio(9, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(MIN);
  assert.equal(total(m), 0);
  m.motor.mudar('a', { teto: { valor: 3, moeda: 'divine' } });
  await m.passar(MIN);
  assert.equal(total(m), 1);
  assert.equal(m.avisos[0].jaEstavam, true);
});

await teste('busca removida no meio do pedido não avisa nem volta', async () => {
  const m = mundo({ anuncios: [anuncio(0.5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  m.antesDoFetch = () => m.motor.remover('a');
  await m.passar(30 * SEG);
  assert.equal(total(m), 0);
  assert.equal(m.motor.estado(), ESTADOS.VAZIO);
});

await teste('reabrir o app não avisa de novo o que já tinha avisado', async () => {
  const m = mundo({ anuncios: [anuncio(0.5, 'divine'), anuncio(4, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  await m.passar(MIN);
  const outro = mundo({ anuncios: m.anuncios });
  outro.t = m.t + 30 * 60 * MIN;
  outro.motor.carregar(m.salvo);
  await outro.passar(5 * MIN);
  assert.equal(total(outro), 0);
  outro.anuncios.push(anuncio(0.4, 'divine'));
  await outro.passar(3 * MIN);
  assert.equal(total(outro), 1);
  assert.equal(outro.avisos[0].jaEstavam, false);
});

await teste('importar de novo a mesma lista mantém o que já foi visto; busca mudada recomeça', async () => {
  const m = mundo({ anuncios: [anuncio(0.5, 'divine'), anuncio(4, 'divine')] });
  m.motor.importar([busca('a', 1), busca('b', 1)]);
  await m.passar(MIN);
  assert.equal(total(m), 2);
  m.motor.importar([busca('a', 1), busca('b', 5)]);
  await m.passar(MIN);
  assert.equal(total(m), 4, 'a busca b, com teto novo, mostra os dois');
});

await teste('editar: fica no mesmo lugar; nome novo mantém o que viu, consulta nova recomeça e perde o "por que"', async () => {
  const m = mundo({ anuncios: [anuncio(0.5, 'divine'), anuncio(4, 'divine')] });
  m.motor.importar([busca('a', 1), busca('b', 1, 'divine', { porque: 'do código' }), busca('c', 1)]);
  await m.passar(3 * MIN);
  const consultaB = m.motor.buscas.find((b) => b.id === 'b').consulta;
  const viuAntes = m.motor.resumo().buscas[1].ultima;
  assert.ok(viuAntes > 0);
  assert.equal(m.motor.substituir('b', { nome: 'B renomeada', teto: { valor: 1, moeda: 'divine' }, consulta: consultaB }), true);
  let b = m.motor.resumo().buscas;
  assert.deepEqual(b.map((x) => x.id), ['a', 'b', 'c'], 'a busca editada mudou de lugar');
  assert.equal(b[1].nome, 'B renomeada');
  assert.equal(b[1].ultima, viuAntes, 'renomear apagou o que ela já tinha visto');
  assert.equal(b[1].porque, 'do código');
  m.motor.substituir('b', { nome: 'B', teto: { valor: 2, moeda: 'divine' }, consulta: consultaB });
  b = m.motor.resumo().buscas;
  assert.equal(b[1].primeira, true, 'teto novo não voltou a mostrar o que já existe');
  m.motor.substituir('b', { nome: 'B nova', teto: { valor: 2, moeda: 'divine' }, consulta: { so: 'outra', query: { filters: {} } } });
  b = m.motor.resumo().buscas;
  assert.equal(b[1].ultima, 0);
  assert.equal(b[1].porque, '');
  assert.equal(m.motor.substituir('nao-existe', { nome: 'x', teto: { valor: 1, moeda: 'divine' }, consulta: consultaB }), false);
});

await teste('pausado por ele não pede nada', async () => {
  const m = mundo({ anuncios: [anuncio(0.5, 'divine')] });
  m.motor.importar([busca('a', 1)]);
  m.motor.ligar(false);
  await m.passar(5 * MIN);
  assert.equal(m.buscas, 0);
  assert.equal(m.motor.estado(), ESTADOS.PAUSADO);
});

await teste('ao abrir, com a liga global ainda vazia, o câmbio usa a liga da busca e a busca não vira "recusada"', async () => {
  // 15/12: o primeiro câmbio depois de abrir ia ao poe.ninja sem liga, voltava 400 ("The league field is required")
  // e a busca ficava 1 h parada como se o site de trade a tivesse recusado.
  const m = mundo({ anuncios: [anuncio(0.5, 'divine')] });
  m.motor.liga = () => '';
  const ligas = [];
  m.motor.cambio = async (lg) => {
    ligas.push(lg);
    if (!lg) throw Object.assign(new Error('Resposta inesperada do site (400).'), { status: 400 });
    return MERCADO;
  };
  m.motor.importar([busca('a', 1, 'divine', { liga: 'Conquerors of Wraeclast' })]);
  await m.passar(30 * SEG);
  assert.deepEqual(ligas, ['Conquerors of Wraeclast']);
  assert.equal(m.motor.resumo().buscas[0].problema, '');
  assert.equal(m.buscas, 1);
  assert.equal(total(m), 1);
});

// Achado da revisão de 17/12: busca importada guarda a liga do dia e, encerrada a liga, o monitor parava. Agora segue a atual.
await teste('busca com liga encerrada segue a liga atual; com a liga viva (ou sem a lista ainda), usa a dela', async () => {
  const m = mundo({ anuncios: [anuncio(15, 'chaos')] });
  m.motor.importar([busca('a', 1, 'divine', { liga: 'Velha' })]);
  await m.passar(5 * SEG);
  assert.equal(m.ligaUsada, 'Velha', 'sem a lista de ligas, fica com a da busca');
  m.vivas = new Set(['Liga', 'Standard']);
  m.t += 10 * MIN;
  await m.passar(5 * SEG);
  assert.equal(m.ligaUsada, 'Liga', 'liga encerrada: usa a atual');
  m.vivas = new Set(['Liga', 'Velha']);
  m.t += 10 * MIN;
  await m.passar(5 * SEG);
  assert.equal(m.ligaUsada, 'Velha', 'liga viva: usa a da busca');
});

console.log(`monitor: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
