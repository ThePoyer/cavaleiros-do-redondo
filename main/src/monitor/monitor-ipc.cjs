'use strict';
// Liga o motor do monitor ao app: site de trade (sem login), disco, quadro sobre o jogo, som e aviso do Windows.
const { ipcMain, Notification, shell, clipboard } = require('electron');
const shared = require('../app/shared.cjs');
const { APP_NAME } = require('../app/constants.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { isOpenableUrl } = require('../app/security.cjs');
const { gameWindowExists } = require('../app/win32.cjs');
const monitorWindow = require('../windowing/monitor-window.cjs');
const mainWindow = require('../windowing/main-window.cjs');
const overlays = require('../windowing/overlays.cjs');
const tray = require('../windowing/tray.cjs');
const { Motor, BATIDA_MS, PARTE_PRIMEIRA } = require('./motor.cjs');
const { ler, escrever, buscaManual, CodigoInvalido, MAX_BUSCAS } = require('./codigo.cjs');

let motor = null;
let timer = null;
let ligaAtual = '';
let ligaEm = 0;
const LIGA_TTL_MS = 30 * 60 * 1000;
/**
 * As ligas que o site de trade ainda tem (a lista fica em cache no trade.cjs: não é pedido novo). Busca importada guarda a liga do dia
 * em que entrou; encerrada a liga, ela passa a usar a atual, como o preço já fazia. Nula até a lista carregar.
 */
let ligasVivas = null;
const viva = (lg) => !!lg && (!ligasVivas || ligasVivas.has(lg));

// A liga escolhida nos Ajustes (se o site ainda tiver), ou a de desafio atual. Nunca bloqueia a batida: sem resposta ainda, fica vazia.
function liga() {
  if (Date.now() - ligaEm > LIGA_TTL_MS) {
    ligaEm = Date.now();
    shared.trade
      .leagues()
      .then((r) => {
        ligaAtual = r.suggested || ligaAtual;
        if (r.list?.length) ligasVivas = new Set(r.list.map((l) => l.id));
        motor?.mudou();
      })
      .catch((err) => {
        // Tenta de novo em 1 min, não em 30.
        ligaEm = Date.now() - LIGA_TTL_MS + 60 * 1000;
        dlog('monitor: liga não carregou', { msg: err.message });
      });
  }
  const escolhida = shared.config?.price?.league;
  return viva(escolhida) ? escolhida : ligaAtual;
}

// `lg` vem da busca. O `liga()` daqui devolve vazio na primeira chamada (só dispara a carga), e liga vazia dá 400 no poe.ninja.
async function cambio(lg) {
  const r = await shared.trade.ninja(lg || liga(), 'Currency');
  const out = { divine: 1 };
  for (const [id, l] of Object.entries(r?.lines || {})) if (Number(l.value) > 0) out[id] = Number(l.value);
  return out;
}

const som = () => {
  const c = shared.config?.monitor || {};
  return { ligado: c.som !== false, volume: Number.isFinite(c.volume) ? Math.max(0, Math.min(1, c.volume)) : 0.5 };
};

function precoCurto(p) {
  const nome = { divine: 'div', exalted: 'ex', chaos: 'chaos' }[p.moeda] || p.moeda;
  return `${p.valor} ${nome}`;
}

function aoAchar({ busca, itens, jaEstavam }) {
  const ordem = [...itens].sort((a, b) => a.div - b.div);
  monitorWindow.avisar({ busca, itens: ordem.slice(0, 3), total: itens.length, jaEstavam }, som()).catch((err) => dlog('monitor: aviso falhou', { msg: err.message }));
  // Com o jogo na frente, o quadro basta. Fora dele, aviso do Windows (sem som: o som é o do app).
  if (monitorWindow.jogoNaFrente() || shared.mainWin?.isFocused() || !Notification.isSupported()) return;
  const n = new Notification({ title: `${itens.length > 1 ? `${itens.length} finds` : 'Found one'}: ${busca.nome}`, body: `${ordem[0].nome || ordem[0].base}, ${precoCurto(ordem[0].preco)}`, silent: true });
  n.on('click', () => mainWindow.showMain('monitor'));
  n.show();
}

function aoMudar(resumo) {
  monitorWindow.atualizar(resumo);
  overlays.send(shared.mainWin, 'monitor:resumo', resumo);
  tray.updateTray({ ligado: resumo.ligado, buscas: resumo.buscas.length });
}

/** Link do site só com aquele anúncio: a consulta da busca, mais a conta do vendedor e a base do item. */
function linkDoAchado(a) {
  const b = motor.buscas.find((x) => x.id === a.buscaId);
  const q = structuredClone(b?.consulta?.query || { stats: [], filters: {} });
  q.status = { option: 'securable' };
  q.filters = { ...(q.filters || {}), trade_filters: { filters: { ...(q.filters?.trade_filters?.filters || {}), account: { input: a.vendedor } } } };
  if (a.tipo && !q.type) q.type = a.tipo;
  const host = shared.config?.ui?.gameNames === 'pt' ? 'br' : 'www';
  return `https://${host}.pathofexile.com/trade2/search/poe2/${encodeURIComponent(a.liga || liga())}?q=${encodeURIComponent(JSON.stringify({ query: q, sort: { price: 'asc' } }))}`;
}

function linkDaBusca(b) {
  const host = shared.config?.ui?.gameNames === 'pt' ? 'br' : 'www';
  return `https://${host}.pathofexile.com/trade2/search/poe2/${encodeURIComponent(viva(b.liga) ? b.liga : liga())}?q=${encodeURIComponent(JSON.stringify(b.consulta))}`;
}

async function abrir(url) {
  if (!isOpenableUrl(url)) return false;
  await shell.openExternal(url);
  return true;
}

function iniciar() {
  motor = new Motor({
    buscar: (lg, corpo) => shared.trade.search(lg, corpo, { fresh: true, maxWaitMs: 0 }),
    anuncios: (ids, consulta) => shared.trade.fetchListings(ids, consulta, { fresh: true, maxWaitMs: 4000 }),
    cambio,
    folga: (primeira) => {
      const s = shared.trade.slack(primeira ? { share: PARTE_PRIMEIRA } : {});
      return { livre: s.free, usoLongo: s.longUse, bloqueadoAte: s.blockedUntil };
    },
    liga,
    vivas: () => ligasVivas,
    // Só com o jogo confirmado aberto: sem o koffi (antivírus, por exemplo) a checagem volta nula, e nulo não é jogo aberto.
    jogoAberto: () => !shared.gameMissing && gameWindowExists() === true,
    ultimoPreco: () => shared.lastPriceAt,
    aoMudar,
    aoAchar,
    salvar: (dados) => shared.monitorStore.write(dados),
    log: dlog,
  });
  motor.carregar(shared.monitorStore.read());
  aoMudar(motor.resumo());
  timer = setInterval(() => void motor.bater().catch((err) => dlog('monitor: erro na batida', { msg: String(err?.stack || err).slice(0, 400) })), BATIDA_MS);
}

function parar() {
  if (timer) clearInterval(timer);
  timer = null;
}

const alternar = () => motor.ligar(!motor.ligado);

function registerMonitorIpc() {
  const responder = (fn) => async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      if (!(err instanceof CodigoInvalido)) dlog('monitor: erro', { msg: String(err?.message || err) });
      return { ok: false, error: String(err?.message || err) };
    }
  };
  ipcMain.handle('monitor:estado', responder(() => motor.resumo()));
  // Só lê e mostra: nada entra na mesa antes de ele confirmar.
  ipcMain.handle('monitor:ler', responder((texto) => {
    const r = ler(texto);
    return { tipo: r.tipo, nome: r.nome, feitoEm: r.feitoEm, liga: r.liga, ligaAtual: liga(), buscas: r.buscas.map(({ consulta, ...b }) => b) };
  }));
  ipcMain.handle('monitor:importar', responder((texto, opcoes) => {
    const r = ler(texto);
    const tetos = opcoes?.tetos && typeof opcoes.tetos === 'object' ? opcoes.tetos : {};
    const buscas = r.buscas.map((b) => {
      const t = b.teto || tetos[b.id];
      if (!(Number(t?.valor) > 0) || !['exalted', 'chaos', 'divine'].includes(t?.moeda)) throw new CodigoInvalido(`Set a maximum price for "${b.nome}".`);
      return { ...b, nome: String(opcoes?.nomes?.[b.id] || b.nome).slice(0, 80), teto: { valor: Number(t.valor), moeda: t.moeda } };
    });
    motor.importar(buscas, { trocar: opcoes?.trocar === true, nome: opcoes?.trocar === true ? r.nome : motor.codigoNome });
    return motor.resumo();
  }));
  // Uma busca montada na tela "Adicionar item": entra ao lado das que já estão na mesa.
  ipcMain.handle('monitor:adicionar', responder((entrada) => {
    const b = buscaManual(entrada);
    // O motor corta a lista em 24 sem avisar: aqui a 25ª é recusada com o motivo.
    if (!motor.buscas.some((x) => x.id === b.id) && motor.buscas.length >= MAX_BUSCAS) throw new CodigoInvalido(`You already have ${MAX_BUSCAS} searches. Remove one before adding another.`);
    motor.importar([b], { trocar: false });
    return motor.resumo();
  }));
  // As consultas da mesa, para a lista mostrar o que cada busca procura (o resumo não leva a consulta).
  ipcMain.handle('monitor:consultas', responder(() => Object.fromEntries(motor.buscas.map((b) => [b.id, b.consulta]))));
  // A busca inteira, para a caixa de edição (o resumo que a tela recebe não leva a consulta).
  ipcMain.handle('monitor:busca', responder((id) => {
    const b = motor.buscas.find((x) => x.id === String(id));
    if (!b) throw new CodigoInvalido('That search is no longer on the list.');
    return { id: b.id, nome: b.nome, slot: b.slot, teto: b.teto, consulta: b.consulta };
  }));
  // A versão editada passa pela mesma limpeza da busca nova e fica no mesmo lugar da lista.
  ipcMain.handle('monitor:editar', responder((id, entrada) => {
    if (!motor.substituir(String(id), buscaManual(entrada))) throw new CodigoInvalido('That search is no longer on the list.');
    return motor.resumo();
  }));
  ipcMain.handle('monitor:remover', responder((id) => (motor.remover(String(id)), motor.resumo())));
  ipcMain.handle('monitor:mudar', responder((id, patch) => (motor.mudar(String(id), patch && typeof patch === 'object' ? patch : {}), motor.resumo())));
  ipcMain.handle('monitor:ligar', responder((sim) => (motor.ligar(sim === true), motor.resumo())));
  ipcMain.handle('monitor:limpar', responder(() => (motor.limparAchados(), motor.resumo())));
  ipcMain.handle('monitor:tirar', responder((chave) => (motor.tirarAchado(String(chave)), motor.resumo())));
  ipcMain.handle('monitor:abrir-achado', responder((chave) => {
    const a = motor.achados.find((x) => x.chave === String(chave));
    if (!a) throw new Error('That find is no longer on the list.');
    return abrir(linkDoAchado(a));
  }));
  ipcMain.handle('monitor:abrir-busca', responder((id) => {
    const b = motor.buscas.find((x) => x.id === String(id));
    if (!b) throw new Error('That search is no longer on the list.');
    return abrir(linkDaBusca(b));
  }));
  ipcMain.handle('monitor:copiar-codigo', responder(() => {
    clipboard.writeText(escrever({ nome: motor.codigoNome, liga: motor.buscas.find((b) => b.liga)?.liga || liga(), buscas: motor.buscas }));
    return true;
  }));
  // Ouvir o som e ver o cartão sem esperar um achado de verdade.
  ipcMain.handle('monitor:testar', responder(async () => {
    const exemplo = { chave: 'teste', id: 'teste', buscaId: 'teste', buscaNome: 'Alert test', nome: 'Gloom Medallion', base: 'Solar Amulet', raridade: 'Rare', icone: '', mods: ['+3 to Level of all Minion Skills', '+15 to Spirit'], defesa: [], ilvl: 76, preco: { valor: 20, moeda: 'chaos' }, div: 0.63, vendedor: '', desde: new Date().toISOString(), novo: true, baixou: false, em: Date.now(), saiuEm: 0, exemplo: true };
    await monitorWindow.avisar({ busca: { id: 'teste', nome: 'Alert test', porque: '' }, itens: [exemplo], total: 1, jaEstavam: false }, som());
    return true;
  }));
  ipcMain.on('monitor:abrir-app', () => mainWindow.showMain('monitor'));
  monitorWindow.registerMonitorWindowIpc();
}

Object.assign(exports, { iniciar, parar, alternar, registerMonitorIpc, verificado: () => motor?.verificado() });
