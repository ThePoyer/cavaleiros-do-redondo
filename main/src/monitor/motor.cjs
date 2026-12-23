'use strict';
// Motor do monitor de mercado: repete as buscas da lista, uma por vez, e avisa do que entrou dentro do teto.
// Puro de propósito: relógio, pedidos, câmbio e disco chegam de fora, então o teste roda sem rede e sem Electron.
//
// Três regras que não mudam:
//  1. Nunca atropela o price check: só pede quando sobra cota (`folga`) e espera se ele acabou de apertar a tecla.
//  2. 429 nunca vira nova tentativa: para tudo por 10 min no mínimo, e o bloqueio sobrevive a fechar e abrir o app.
//  3. "Não achei" e "não consegui olhar" são estados diferentes (a tela mostra cada um com a sua cara).

const SEG = 1000;
const MIN = 60 * SEG;

// Ritmo: começa em 45 s entre buscas e vai ficando mais lento conforme a cota de 6 h do site é usada
// (45 s + 130 s × fração usada). Simulado em 14 h seguidas: a pior janela de 6 h gasta 48% da cota, e o resto
// fica para o price check dele e para o navegador.
const RITMO_BASE_MS = 45 * SEG;
const RITMO_EXTRA_MS = 130 * SEG;
// Depois de importar ou de abrir o jogo, a primeira volta é mais rápida: ele quer ver a mesa andando.
const RITMO_PRIMEIRA_MS = 12 * SEG;
const BATIDA_MS = 1 * SEG;
// O price check dele tem a vez: nada do monitor sai nestes segundos depois da tecla.
const VEZ_DO_PRECO_MS = 8 * SEG;
const BLOQUEIO_MIN_MS = 10 * MIN;
const ERRO_MS = [1 * MIN, 2 * MIN, 5 * MIN, 10 * MIN];
const LOTE = 10;
// Na primeira volta de cada busca ele está olhando a tela: pode usar mais da janela curta do site.
const PARTE_PRIMEIRA = 0.8;
// O filtro de preço do site vai com folga: a conversão dele não é a do mercado (1 chaos valia 6,7 ex lá e 6,2 no poe.ninja).
const FOLGA_FILTRO = 1.4;
// Dali para a frente na lista, tudo é mais caro que o teto mesmo com a diferença de conversão.
const FOLGA_ORDEM = 1.25;
// Ordem que desmente o preço conhecido por mais que isto quer dizer que o vendedor mexeu no preço.
const DESVIO_ORDEM = 0.12;
// Diferença menor que isto é o mesmo preço: empate muda de lugar na lista sem ninguém mexer em nada.
const MESMO_PRECO = 0.01;
// Achado é aberto de novo depois deste tempo, para o preço dele não envelhecer.
const REVER_MS = 20 * MIN;
// Teto muito abaixo do mercado: de 3 em 3 horas, olha quanto custa o mais barato sem o teto.
const SONDA_MS = 180 * MIN;
const MAX_BUSCAS = 24;
const MAX_ACHADOS = 60;
// Um id que saiu da lista é esquecido depois disto (se voltar, conta como novo).
const ESQUECE_MS = 24 * 60 * MIN;
// O mesmo item só avisa de novo se o preço cair pelo menos isto.
const QUEDA_QUE_AVISA = 0.1;
// Busca recusada pelo site (filtro que não existe mais, por exemplo) só é tentada de novo depois disto.
const RECUSADA_MS = 60 * MIN;
// O site devolve no máximo 100 anúncios por busca.
const LISTA_CHEIA = 100;

const ESTADOS = Object.freeze({
  VAZIO: 'vazio', // nenhuma busca na lista
  PAUSADO: 'pausado', // ele pausou
  SEM_JOGO: 'sem-jogo', // o jogo está fechado
  PROCURANDO: 'procurando', // ronda normal (entre uma busca e outra também)
  CEDENDO: 'cedendo', // cota apertada ou price check em uso: espera sem erro
  BLOQUEADO: 'bloqueado', // o site pediu para esperar (429)
  VERIFICAR: 'verificar', // o site pediu a verificação do navegador (Cloudflare)
  ERRO: 'erro', // sem resposta do site
});

class Motor {
  /**
   * @param {object} d
   * @param {(liga: string, corpo: object) => Promise<{id: string, result: string[], total: number}>} d.buscar sem cache
   * @param {(ids: string[], consulta: string) => Promise<object[]>} d.anuncios
   * @param {(liga: string) => Promise<Record<string, number>>} d.cambio quantos divines vale 1 de cada moeda, na liga da busca
   * @param {(primeira: boolean) => { livre: boolean, usoLongo: number, bloqueadoAte: number }} d.folga sobra de cota do site
   *   (usoLongo = 0..1 da janela de 6 h; bloqueadoAte = castigo em vigor, mesmo que quem tenha levado seja o price check)
   * @param {() => string} d.liga liga atual (busca sem liga própria, ou com liga encerrada, usa esta)
   * @param {() => Set<string> | null} [d.vivas] as ligas que o site ainda tem; nula enquanto não carregou
   * @param {() => boolean} d.jogoAberto
   * @param {() => number} d.ultimoPreco quando ele usou o price check pela última vez (ms)
   */
  constructor({ buscar, anuncios, cambio, folga, liga, vivas = () => null, jogoAberto, ultimoPreco = () => 0, aoMudar = () => {}, aoAchar = () => {}, salvar = () => {}, log = () => {}, agora = Date.now }) {
    Object.assign(this, { buscar, anuncios, cambio, folga, liga, vivas, jogoAberto, ultimoPreco, aoMudar, aoAchar, salvar, log, agora });
    this.buscas = [];
    this.achados = [];
    this.ligado = true;
    this.codigoNome = '';
    this.bloqueadoAte = 0;
    this.erros = 0;
    this.erroAte = 0;
    this.precisaVerificar = false;
    this.proximaEm = 0;
    this.ocupado = false;
    this.atualId = '';
    this.estadoAntes = '';
  }

  // --- lista --------------------------------------------------------------------------------------

  /** Devolve o que precisa sobreviver a fechar o app. */
  exportar() {
    return {
      versao: 1,
      ligado: this.ligado,
      codigoNome: this.codigoNome,
      bloqueadoAte: this.bloqueadoAte,
      buscas: this.buscas.map(({ visto, ...b }) => ({ ...b, visto: Object.fromEntries(visto) })),
      achados: this.achados,
    };
  }

  carregar(dados) {
    if (!dados || typeof dados !== 'object') return;
    this.ligado = dados.ligado !== false;
    this.codigoNome = typeof dados.codigoNome === 'string' ? dados.codigoNome : '';
    const ate = Number(dados.bloqueadoAte);
    // Bloqueio de um relógio adiantado não pode travar o monitor por dias.
    this.bloqueadoAte = Number.isFinite(ate) ? Math.min(ate, this.agora() + 6 * 60 * MIN) : 0;
    this.buscas = (Array.isArray(dados.buscas) ? dados.buscas : []).slice(0, MAX_BUSCAS).filter((b) => b && b.id && b.consulta).map((b) => this.montar(b, b));
    this.achados = (Array.isArray(dados.achados) ? dados.achados : []).filter((a) => a && a.chave).slice(0, MAX_ACHADOS);
  }

  montar(b, antes = {}) {
    return {
      id: String(b.id),
      nome: String(b.nome || 'Search'),
      slot: String(b.slot || ''),
      porque: String(b.porque || ''),
      liga: String(b.liga || ''),
      teto: { valor: Number(b.teto?.valor) || 0, moeda: String(b.teto?.moeda || 'divine') },
      alta: b.alta === true,
      ativa: b.ativa !== false,
      consulta: b.consulta,
      // Resultado da última volta completa.
      ultima: Number(antes.ultima) || 0,
      total: Number.isFinite(antes.total) ? antes.total : null,
      menor: antes.menor && Number.isFinite(antes.menor.valor) ? antes.menor : null,
      dentro: Number(antes.dentro) || 0,
      problema: typeof antes.problema === 'string' ? antes.problema : '',
      primeira: antes.ultima ? antes.primeira === true : true,
      sondadoEm: Number(antes.sondadoEm) || 0,
      // Os ids na ordem da última volta.
      ordem: Array.isArray(antes.ordem) ? antes.ordem.filter((x) => typeof x === 'string').slice(0, LISTA_CHEIA) : [],
      visto: new Map(Object.entries(antes.visto || {}).filter(([, v]) => v && typeof v === 'object')),
    };
  }

  /** Troca a lista (ou junta). Busca com o mesmo id e a mesma consulta continua de onde estava. */
  importar(lista, { trocar = true, nome = '' } = {}) {
    const velhas = new Map(this.buscas.map((b) => [b.id, b]));
    const novas = lista.map((b) => {
      const v = velhas.get(String(b.id));
      const igual = v && JSON.stringify(v.consulta) === JSON.stringify(b.consulta) && v.teto.valor === b.teto?.valor && v.teto.moeda === b.teto?.moeda && v.liga === String(b.liga || '');
      const m = this.montar(b, igual ? { ...v, visto: Object.fromEntries(v.visto) } : {});
      return igual ? { ...m, ativa: v.ativa } : m;
    });
    const ids = new Set(novas.map((b) => b.id));
    this.buscas = (trocar ? novas : [...this.buscas.filter((b) => !ids.has(b.id)), ...novas]).slice(0, MAX_BUSCAS);
    if (nome || trocar) this.codigoNome = nome;
    this.proximaEm = 0;
    this.gravar();
  }

  remover(id) {
    this.buscas = this.buscas.filter((b) => b.id !== id);
    this.gravar();
  }

  mudar(id, patch) {
    this.buscas = this.buscas.map((b) => {
      if (b.id !== id) return b;
      const novo = { ...b };
      if (typeof patch.ativa === 'boolean') novo.ativa = patch.ativa;
      if (typeof patch.alta === 'boolean') novo.alta = patch.alta;
      if (patch.teto && Number(patch.teto.valor) > 0) {
        novo.teto = { valor: Number(patch.teto.valor), moeda: String(patch.teto.moeda || b.teto.moeda) };
        // Teto novo mostra anúncio que já existia: a próxima volta conta como primeira ("já à venda"), não como novidade.
        novo.ultima = 0;
        novo.primeira = true;
      }
      return novo;
    });
    this.proximaEm = Math.min(this.proximaEm, this.agora() + 2 * SEG);
    this.gravar();
  }

  /**
   * Troca a busca pela versão editada, no mesmo lugar da lista. Consulta nova recomeça do zero (e o "por que" do código deixa
   * de valer); só o teto novo mostra de novo o que já existe como "já à venda"; só o nome novo não mexe em nada.
   */
  substituir(id, nova) {
    const i = this.buscas.findIndex((x) => x.id === id);
    if (i < 0) return false;
    const v = this.buscas[i];
    const mesmaConsulta = JSON.stringify(v.consulta) === JSON.stringify(nova.consulta);
    const mesmoTeto = v.teto.valor === nova.teto?.valor && v.teto.moeda === nova.teto?.moeda;
    const antes = mesmaConsulta ? { ...v, visto: Object.fromEntries(v.visto), ...(mesmoTeto ? {} : { ultima: 0, primeira: true }) } : {};
    const m = this.montar({ ...nova, id, liga: v.liga, slot: nova.slot || v.slot, porque: mesmaConsulta ? v.porque : '', alta: v.alta }, antes);
    this.buscas = this.buscas.map((x, j) => (j === i ? { ...m, ativa: v.ativa } : x));
    this.proximaEm = Math.min(this.proximaEm, this.agora() + 2 * SEG);
    this.gravar();
    return true;
  }

  ligar(sim) {
    this.ligado = !!sim;
    if (this.ligado) this.proximaEm = 0;
    this.gravar();
  }

  limparAchados() {
    this.achados = [];
    this.gravar();
  }

  tirarAchado(chave) {
    this.achados = this.achados.filter((a) => a.chave !== chave);
    this.gravar();
  }

  /** Ele passou pela verificação do site: volta a tentar já. */
  verificado() {
    this.precisaVerificar = false;
    this.erros = 0;
    this.erroAte = 0;
    this.proximaEm = 0;
    this.mudou();
  }

  // --- estado -------------------------------------------------------------------------------------

  estado() {
    const t = this.agora();
    const ativas = this.buscas.filter((b) => b.ativa);
    if (!ativas.length) return this.buscas.length ? ESTADOS.PAUSADO : ESTADOS.VAZIO;
    if (!this.ligado) return ESTADOS.PAUSADO;
    if (this.bloqueio() > t) return ESTADOS.BLOQUEADO;
    if (this.precisaVerificar) return ESTADOS.VERIFICAR;
    if (!this.jogoAberto()) return ESTADOS.SEM_JOGO;
    if (this.erroAte > t) return ESTADOS.ERRO;
    // Todas recusadas pelo site: nada está sendo olhado, e dizer "procurando" seria mentira.
    if (ativas.every((b) => b.problema)) return ESTADOS.ERRO;
    if (!this.ocupado && this.proximaEm <= t && !this.podePedir()) return ESTADOS.CEDENDO;
    return ESTADOS.PROCURANDO;
  }

  bloqueio() {
    return Math.max(this.bloqueadoAte, this.folga(false).bloqueadoAte || 0);
  }

  /** O que a tela recebe (sem o mapa de ids vistos, que só interessa ao motor). */
  resumo() {
    const t = this.agora();
    const estado = this.estado();
    return {
      estado,
      ligado: this.ligado,
      codigoNome: this.codigoNome,
      // Quando volta a tentar, nos estados que têm hora.
      volta: estado === ESTADOS.BLOQUEADO ? this.bloqueio() : estado === ESTADOS.ERRO ? this.erroAte : 0,
      proximaEm: this.proximaEm > t ? this.proximaEm : 0,
      ultima: Math.max(0, ...this.buscas.map((b) => b.ultima)),
      atualId: this.atualId,
      checando: this.ocupado,
      buscas: this.buscas.map(({ visto, consulta, sondadoEm, ordem, ...b }) => ({ ...b, liga: b.liga || this.liga() || '' })),
      achados: this.achados,
    };
  }

  mudou() {
    this.aoMudar(this.resumo());
  }

  gravar() {
    this.salvar(this.exportar());
    this.mudou();
  }

  podePedir() {
    return this.folga(this.naPrimeira()).livre && this.agora() - this.ultimoPreco() >= VEZ_DO_PRECO_MS;
  }

  naPrimeira() {
    return this.buscas.some((b) => b.ativa && !b.ultima);
  }

  /** Intervalo entre duas buscas agora. */
  ritmo() {
    if (this.naPrimeira()) return RITMO_PRIMEIRA_MS;
    const uso = Math.max(0, Math.min(1, this.folga(false).usoLongo || 0));
    return RITMO_BASE_MS + RITMO_EXTRA_MS * uso;
  }

  /** A mais atrasada vence; prioridade alta atrasa duas vezes mais rápido, então roda o dobro. */
  escolher() {
    const t = this.agora();
    let melhor = null;
    let nota = -1;
    for (const b of this.buscas) {
      if (!b.ativa || (b.problema && t - b.ultima < RECUSADA_MS)) continue;
      const n = (b.ultima ? t - b.ultima : Number.MAX_SAFE_INTEGER / 4) * (b.alta ? 2 : 1);
      if (n > nota) {
        nota = n;
        melhor = b;
      }
    }
    return melhor;
  }

  // --- ronda --------------------------------------------------------------------------------------

  /** Chamado a cada segundo. Devolve true quando fez um pedido ao site. */
  async bater() {
    const t = this.agora();
    const estado = this.estado();
    if (estado !== this.estadoAntes) {
      this.estadoAntes = estado;
      this.log('monitor: estado', { estado });
      this.mudou();
    }
    if (this.ocupado || t < this.proximaEm) return false;
    const recusadas = estado === ESTADOS.ERRO && this.erroAte <= t;
    if (estado !== ESTADOS.PROCURANDO && !recusadas) return false;
    // Recusadas voltam a tentar, mas com a mesma folga de cota e a mesma vez do preço que a ronda normal.
    if (recusadas && !this.podePedir()) return false;
    const b = this.escolher();
    if (!b) return false;
    this.ocupado = true;
    this.atualId = b.id;
    this.mudou();
    try {
      await this.volta(b);
      this.erros = 0;
      this.erroAte = 0;
    } catch (err) {
      this.falhou(b, err);
    } finally {
      this.ocupado = false;
      this.proximaEm = Math.max(this.proximaEm, this.agora() + this.ritmo());
      this.estadoAntes = this.estado();
      this.gravar();
    }
    return true;
  }

  falhou(b, err) {
    const t = this.agora();
    const status = Number(err?.status) || 0;
    this.log('monitor: falhou', { busca: b.nome, status, msg: String(err?.message || err).slice(0, 160) });
    if (status === 429) {
      this.bloqueadoAte = t + Math.max(BLOQUEIO_MIN_MS, (Number(err.retry) || 0) * SEG);
      return;
    }
    // Cota cheia do nosso lado: não é erro, é a vez de outro pedido.
    if (Number(err?.retry) > 0 && !status) {
      this.proximaEm = t + Math.max(5, Number(err.retry)) * SEG;
      return;
    }
    if (err?.code === 'blocked') {
      this.precisaVerificar = true;
      return;
    }
    // Consulta recusada pelo site (400): o defeito é desta busca, e as outras seguem.
    if (status === 400) {
      const msg = String(err?.message || 'The site refused this search.');
      // "Query is too complex": o limite de filtros de quem não tem login (medido em 16/12/2026).
      const problema = /too complex/i.test(msg) ? 'too big for the site without a login. Click the pencil and remove a stat.' : msg;
      this.trocar(b.id, { problema: problema.slice(0, 200), ultima: t });
      return;
    }
    this.erros = Math.min(this.erros + 1, ERRO_MS.length);
    this.erroAte = t + ERRO_MS[this.erros - 1];
  }

  trocar(id, patch) {
    this.buscas = this.buscas.map((x) => (x.id === id ? { ...x, ...patch } : x));
  }

  emDiv(preco, cambio) {
    const v = Number(preco?.amount);
    const c = cambio[String(preco?.currency || '')];
    return Number.isFinite(v) && v > 0 && Number.isFinite(c) && c > 0 ? v * c : null;
  }

  /** A consulta com o teto do lado do site: em "exalted equivalente", que vale para anúncio em qualquer moeda. */
  comTeto(consulta, teto, cambio) {
    const ex = cambio.exalted;
    if (!(ex > 0)) return consulta;
    const c = structuredClone(consulta);
    const f = (c.query.filters ??= {});
    const venda = (f.trade_filters ??= { filters: {} });
    venda.filters = { ...venda.filters, price: { max: Math.max(1, Math.ceil((teto / ex) * FOLGA_FILTRO)) } };
    return c;
  }

  /**
   * Quais anúncios vale abrir nesta volta. A lista vem do mais barato para o mais caro, pela conversão do site, que não é a
   * do mercado (150 exalted aparece entre 22 e 23 chaos); as folgas existem por causa disso.
   */
  paraAbrir(ids, visto, teto, t, ordem) {
    const novos = [];
    for (const id of ids) {
      const v = visto.get(id);
      if (!v) novos.push(id);
      else if (v.div > teto * FOLGA_ORDEM) break;
    }
    // Anúncio que passou na frente de um mais barato, em relação à volta anterior: um dos dois mudou de preço.
    const antes = new Map(ordem.map((id, i) => [id, i]));
    const conhecidos = ids.filter((id) => Number.isFinite(visto.get(id)?.div));
    const mudou = new Set();
    for (let i = 0; i < conhecidos.length; i++) {
      for (let j = i + 1; j < conhecidos.length; j++) {
        const [x, y] = [conhecidos[i], conhecidos[j]];
        const [dx, dy] = [visto.get(x).div, visto.get(y).div];
        if (dy >= dx * (1 - MESMO_PRECO)) continue;
        const trocou = antes.has(x) && antes.has(y) && antes.get(y) < antes.get(x);
        // Também vale quando a ordem desmente o preço por muito: a troca pode ter vindo numa volta em que o lote encheu.
        const desmente = dy < dx * (1 - DESVIO_ORDEM) && t - (visto.get(x).ver || 0) > REVER_MS / 4;
        if (!trocou && !desmente) continue;
        mudou.add(x);
        if (this.conhecidoDentro(visto.get(y), teto)) mudou.add(y);
      }
    }
    // O preço do que está no teto ou perto dele não pode envelhecer, mesmo sem nada ter mudado de lugar.
    const velhos = conhecidos.filter((id) => visto.get(id).div <= teto * FOLGA_FILTRO && t - (visto.get(id).ver || 0) > REVER_MS && !mudou.has(id));
    return { lote: [...novos, ...mudou, ...velhos].slice(0, LOTE), faltam: novos.length > LOTE };
  }

  /** Uma volta de uma busca: um pedido de lista e, só se houver o que abrir, um de anúncios. */
  async volta(b) {
    // A liga da busca (a do código de importação) só enquanto o site tiver essa liga; encerrada, segue a atual, como o preço faz.
    const vivas = this.vivas();
    const liga = b.liga && (!vivas || vivas.has(b.liga)) ? b.liga : this.liga();
    if (!liga) throw Object.assign(new Error('league not loaded yet'), { retry: 5 });
    // A liga da busca, nunca a global: logo depois de abrir, a global ainda está vazia e o poe.ninja responde 400.
    const cambio = await this.cambio(liga);
    const teto = this.emDiv({ amount: b.teto.valor, currency: b.teto.moeda }, cambio);
    if (teto === null) throw new Error('exchange rates unavailable');
    const r = await this.buscar(liga, this.comTeto(b.consulta, teto, cambio));
    const ids = Array.isArray(r?.result) ? r.result : [];
    const t = this.agora();
    const visto = new Map(b.visto);
    const primeira = b.primeira;
    const novos = [];
    const mudancas = new Map();
    const { lote, faltam } = this.paraAbrir(ids, visto, teto, t, b.ordem);
    if (lote.length) {
      const itens = new Map((await this.anuncios(lote, r.id)).map((x) => [String(x.id), x]));
      for (const id of lote) {
        const item = itens.get(id);
        const preco = item?.listing?.price;
        const div = this.emDiv(preco, cambio);
        const antes = visto.get(id);
        const avisado = Number.isFinite(antes?.avisado) ? antes.avisado : null;
        const ficha = { div, valor: Number(preco?.amount) || 0, moeda: String(preco?.currency || ''), em: t, ver: t, avisado };
        visto.set(id, ficha);
        // Vendido no meio do caminho, sem preço ou em moeda sem cotação: não diz nada sobre o teto.
        if (div === null) continue;
        if (avisado !== null && antes.div !== div) mudancas.set(id, ficha);
        if (div > teto) continue;
        if (avisado !== null && div > avisado * (1 - QUEDA_QUE_AVISA)) continue;
        ficha.avisado = div;
        novos.push(this.cartao(b, item, div, t, primeira, avisado !== null));
      }
    }
    const presentes = new Set(ids);
    for (const [id, v] of visto) {
      if (presentes.has(id)) v.em = t;
      else if (t - (v.em || 0) > ESQUECE_MS) visto.delete(id);
    }
    const conhecidos = ids.map((id) => visto.get(id)).filter((v) => v && Number.isFinite(v.div));
    let menor = conhecidos.reduce((m, v) => (m === null || v.div < m.div ? { div: v.div, valor: v.valor, moeda: v.moeda } : m), null);
    let { sondadoEm } = b;
    if (!ids.length && this.precoNoFiltro(cambio)) {
      menor = b.menor;
      if (t - sondadoEm > SONDA_MS) {
        sondadoEm = t;
        menor = await this.sondar(liga, b.consulta, cambio);
      }
    }
    // A busca pode ter sido removida ou mudada enquanto o site respondia.
    const atual = this.buscas.find((x) => x.id === b.id);
    if (!atual || JSON.stringify(atual.teto) !== JSON.stringify(b.teto) || JSON.stringify(atual.consulta) !== JSON.stringify(b.consulta) || (atual.liga || '') !== (b.liga || '')) return;
    const dentro = conhecidos.filter((v) => v.div <= teto).length;
    this.trocar(b.id, { visto, ordem: ids, ultima: t, total: Number(r.total) || 0, menor, dentro, primeira: primeira && faltam, sondadoEm, problema: '' });
    // Preço novo em achado antigo: atualiza, ou marca que saiu do teto.
    if (mudancas.size) {
      this.achados = this.achados.map((a) => {
        const m = a.buscaId === b.id ? mudancas.get(a.id) : null;
        if (!m) return a;
        return { ...a, div: m.div, preco: { valor: m.valor, moeda: m.moeda }, encareceu: m.div > teto };
      });
    }
    // Achado que sumiu do site foi vendido ou retirado. Só dá para afirmar quando a lista inteira coube, ou passa do preço dele.
    const alcance = ids.length < LISTA_CHEIA ? Infinity : Math.max(0, ...conhecidos.map((v) => v.div));
    this.achados = this.achados.map((a) => (a.buscaId === b.id && !a.saiuEm && a.div < alcance && !presentes.has(a.id) ? { ...a, saiuEm: t } : a));
    if (!novos.length) return;
    const chaves = new Set(novos.map((n) => n.chave));
    this.achados = [...novos, ...this.achados.filter((a) => !chaves.has(a.chave))].slice(0, MAX_ACHADOS);
    this.log('monitor: achou', { busca: b.nome, quantos: novos.length, primeira });
    this.aoAchar({ busca: { id: b.id, nome: b.nome, porque: b.porque }, itens: novos, jaEstavam: primeira });
  }

  precoNoFiltro(cambio) {
    return cambio.exalted > 0;
  }

  /** Ninguém perto do teto: quanto custa o mais barato do mercado, para ele saber se o teto faz sentido. */
  async sondar(liga, consulta, cambio) {
    const r = await this.buscar(liga, consulta);
    const id = r?.result?.[0];
    if (!id) return null;
    const [x] = await this.anuncios([id], r.id);
    const div = this.emDiv(x?.listing?.price, cambio);
    return div === null ? null : { div, valor: Number(x.listing.price.amount), moeda: String(x.listing.price.currency) };
  }

  conhecidoDentro(v, teto) {
    return !!v && Number.isFinite(v.div) && v.div <= teto && Number.isFinite(v.avisado);
  }

  cartao(b, r, div, t, primeira, baixou) {
    const it = r.item || {};
    const l = r.listing || {};
    const linha = (m) => limpar(typeof m === 'string' ? m : m?.description || '');
    // Os mods que a busca pediu vêm primeiro: no cartão só cabem quatro.
    const pedidos = new Set([...JSON.stringify(b.consulta || {}).matchAll(/stat_\d+/g)].map((m) => m[0]));
    const pedido = (m) => pedidos.has(/stat_\d+/.exec(m?.hash || '')?.[0]);
    const brutos = [...(it.implicitMods || []), ...(it.explicitMods || [])];
    const prop = (nome) => (it.properties || []).find((p) => limpar(p?.name) === nome)?.values?.[0]?.[0];
    return {
      chave: `${b.id}:${r.id}`,
      id: String(r.id),
      buscaId: b.id,
      buscaNome: b.nome,
      liga: b.liga || this.liga() || '',
      em: t,
      // Hora em que sumiu da busca (vendido, retirado ou bem mais caro); 0 = continua lá.
      saiuEm: 0,
      // O vendedor subiu o preço para cima do teto depois do aviso.
      encareceu: false,
      // false = já estava à venda quando a busca começou.
      novo: !primeira,
      baixou,
      nome: String(it.name || '').slice(0, 80),
      base: String(it.typeLine || it.baseType || '').slice(0, 80),
      tipo: String(it.baseType || it.typeLine || '').slice(0, 80),
      raridade: String(it.rarity || ''),
      icone: /^https:\/\/web\.poecdn\.com\//.test(it.icon || '') ? it.icon : '',
      ilvl: Number(it.ilvl) || 0,
      corrompido: !!it.corrupted,
      defesa: ['Energy Shield', 'Armour', 'Evasion Rating'].map((n) => [n, prop(n)]).filter(([, v]) => v).map(([n, v]) => `${n} ${v}`),
      mods: [...brutos.filter(pedido), ...brutos.filter((m) => !pedido(m))].map(linha).filter(Boolean).slice(0, 12),
      preco: { valor: Number(l.price?.amount) || 0, moeda: String(l.price?.currency || '') },
      div,
      vendedor: String(l.account?.name || ''),
      desde: String(l.indexed || ''),
      imediata: l.fee != null,
    };
  }
}

/** "[Resistances|Fire Resistance]" vira "Fire Resistance". */
function limpar(s) {
  return String(s || '').replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2').slice(0, 160);
}

module.exports = { Motor, ESTADOS, MAX_BUSCAS, MAX_ACHADOS, BATIDA_MS, BLOQUEIO_MIN_MS, PARTE_PRIMEIRA, limpar };
