'use strict';
// O objetivo "atziri": a nota de um templo é quanto falta para chegar nela. São duas runs que se repetem: na primeira a linha vai
// até o Architect, que entrega a Royal Access Chamber (a chave); na segunda ela passa na chave e chega na Atziri. Qual das duas é
// a vez sai do próprio tabuleiro: a chave está nele ou não. Puro, sem Electron. As regras de ligação são as do regras.cjs.
const R = require('./regras.cjs');

/** A sala da Atziri fica fora da grade, encostada nesta casa, e abre porta para o que estiver nela. */
const PORTA = R.id(4, 0);
const CHAVE = 'royal_access_chamber';
const ARCHITECT = 'architect_chamber';
const LONGE = 99;
/** Onde a linha termina: dá para entrar, não dá para contar com ela para seguir. */
const PONTA = new Set([ARCHITECT, 'duvida', ...R.RESTRITAS]);

/**
 * Quanto vale cada coisa, em ordem de grandeza: chegar vem antes de tudo, depois segurar a linha no fechamento, depois não encher
 * o templo de sala (a porta do chefe só abre com metade delas limpa).
 */
const PESO = { falta: 1000, soPath: 100, chaveSozinha: 3000, seguinte: { pronto: 120, linha: 60 }, sala: 4, restrita: 8, moeda: 10 };
/** Isca atrás da ponta da linha: o fechamento come a isca antes. Matar chefe derruba umas três vezes mais, e pede mais isca. */
const ISCA = { comChefe: [24, 16, 10, 6], semChefe: [24, 8] };

const custo = (t, i) => (t[i] ? 0 : 1);
/** Path novo precisa de outro Path. Depois de uma sala só segue outra que interaja com ela, e essa carta é mais rara: custa 1 a mais. */
const DEPOIS_DE_SALA = 1;

/**
 * O que falta colocar de `inicios` até cada casa: `dist` é o esforço (casa ocupada custa 0) e `casas`, quantas cartas são. `volta`
 * anda do alvo para a entrada, e só muda de que lado a sala vem antes da casa vazia.
 */
function distancias(t, inicios, volta = false, depoisDeSala = DEPOIS_DE_SALA) {
  const dist = new Uint8Array(t.length).fill(LONGE);
  const casas = new Uint8Array(t.length);
  const de = new Int8Array(t.length).fill(-1);
  const niveis = [[]];
  const chega = (i, d, origem) => {
    if (d >= dist[i]) return;
    dist[i] = d;
    de[i] = origem;
    casas[i] = custo(t, i) + (origem < 0 ? 0 : casas[origem]);
    (niveis[d] ??= []).push(i);
  };
  for (const i of inicios) if (!t[i] || !PONTA.has(t[i].sala)) chega(i, custo(t, i), -1);
  for (let d = 0; d < niveis.length; d++) {
    for (let k = 0; k < (niveis[d]?.length ?? 0); k++) {
      const a = niveis[d][k];
      if (dist[a] !== d) continue;
      for (const [lado, b] of R.VIZINHOS[a]) {
        const y = t[b];
        if (y && PONTA.has(y.sala)) continue;
        if (t[a] && y && !R.ligadas(t, a, lado, b)) continue;
        const antes = volta ? y : t[a];
        const depois = volta ? t[a] : y;
        chega(b, d + custo(t, b) + (antes && antes.sala !== 'path' && !depois ? depoisDeSala : 0), a);
      }
    }
  }
  return { dist, de, casas };
}

const menor = (dist, casas) => casas.reduce((m, i) => (dist[i] < dist[m] ? i : m), casas[0]);
const emVolta = (i) => R.VIZINHOS[i].map(([, v]) => v);

/** O que falta para ligar, na mesma run, a entrada, a chave e a Atziri: a árvore mais curta entre as três. */
function faltaChave(t, ida, chave) {
  const daChave = distancias(t, emVolta(chave), true);
  const daPorta = distancias(t, [PORTA], true);
  let m = { falta: LONGE, casas: LONGE };
  for (let i = 0; i < t.length; i++) {
    if (ida.dist[i] === LONGE || daChave.dist[i] === LONGE || daPorta.dist[i] === LONGE) continue;
    const falta = ida.dist[i] + daChave.dist[i] + daPorta.dist[i] - 2 * custo(t, i);
    if (falta < m.falta) m = { falta, casas: ida.casas[i] + daChave.casas[i] + daPorta.casas[i] - 2 * custo(t, i) };
  }
  return m;
}

/** A última casa já posta no caminho mais curto até `i`: é ela que o fechamento pode comer. */
function ponta(t, ida, i) {
  let a = ida.dist[i] === LONGE ? -1 : i;
  while (a >= 0 && ida.dist[a] > 0) a = ida.de[a];
  return a;
}

/** Quantas casas ficam soltas sem `fora`: são as que caem antes dela. */
function atras(t, ida, fora) {
  if (fora < 0 || fora === R.I_ENTRADA) return 0;
  let ligadas = 0;
  for (let i = 0; i < t.length; i++) if (ida.dist[i] === 0) ligadas++;
  const vistos = new Set([R.I_ENTRADA]);
  const fila = [R.I_ENTRADA];
  while (fila.length) {
    const a = fila.pop();
    for (const [lado, b] of R.VIZINHOS[a]) if (b !== fora && !vistos.has(b) && ida.dist[b] === 0 && R.ligadas(t, a, lado, b)) vistos.add(b), fila.push(b);
  }
  return ligadas - 1 - vistos.size;
}

/** Em que pé está a ida à Atziri neste templo. */
function situacao(t0) {
  const t = R.converter(t0);
  const ida = distancias(t, [R.I_ENTRADA]);
  const chave = t.findIndex((x) => x?.sala === CHAVE);
  const architect = t.findIndex((x) => x?.sala === ARCHITECT);
  const atziri = ida.dist[PORTA];
  const naPorta = (i) => (i < 0 ? -1 : menor(ida.dist, emVolta(i)));
  const s = { t, ida, chave, architect, atziri };
  // A mesma conta sem contar com a sorte de vir a sala que encaixa: só Path. Desempata a favor de usar o Path que veio.
  const firme = distancias(t, [R.I_ENTRADA], false, LONGE).dist;
  s.soPath = Math.min(LONGE, firme[PORTA]) + (chave >= 0 ? firme[menor(firme, emVolta(chave))] : architect >= 0 ? firme[menor(firme, emVolta(architect))] : 0);
  s.ateArchitect = architect < 0 ? LONGE : ida.dist[naPorta(architect)];
  if (chave >= 0) {
    s.ateChave = ida.dist[naPorta(chave)];
    Object.assign(s, faltaChave(t, ida, chave));
    s.seguinte = s.ateArchitect;
    // Depois da Atziri a chave some: o que precisa ficar de pé é a linha até ela.
    s.pontas = s.falta ? [PORTA, naPorta(chave)] : [PORTA];
  } else {
    // Sem o Architect à vista (desenho em dúvida), a linha até a Atziri serve para as duas runs.
    s.falta = architect < 0 ? atziri : s.ateArchitect;
    const alvo = architect < 0 ? PORTA : naPorta(architect);
    // Inalcançável (porta em dúvida, Architect cercado): o Uint8Array guarda 0 casas, e o quadro diria "falta 0".
    s.casas = ida.dist[alvo] === LONGE ? LONGE : ida.casas[alvo];
    s.seguinte = atziri;
    // Morto, o Architect muda de lugar: o ramo até ele não precisa sobreviver.
    s.pontas = s.falta ? [naPorta(architect < 0 ? PORTA : architect), PORTA] : [PORTA];
  }
  return s;
}

/** As salas que contam na porta do chefe: todas as ligadas à entrada, menos Path, com o Architect e as restritas. */
function salasLigadas({ t, ida }) {
  let salas = 0;
  let restritas = 0;
  t.forEach((x, i) => {
    if (!x || x.sala === 'path' || x.sala === 'duvida') return;
    if (!PONTA.has(x.sala)) salas += ida.dist[i] === 0 ? 1 : 0;
    else if (emVolta(i).some((v) => ida.dist[v] === 0 && t[v])) x.sala === ARCHITECT ? salas++ : restritas++;
  });
  return { salas, restritas };
}

/**
 * O console do Architect oferece salas restritas. A chave abre a Atziri. Cofre se saqueia na passagem, então vai perto da linha. O resto
 * vai para o canto: canto cheio faz o console oferecer a próxima chave perto da linha (Master T, GhazzyTV).
 */
const COFRES = new Set(['currency_vault', 'tablets_vault', 'uniques_vault', 'lineage_gems_vault', 'augments_vault']);
const conselho = (sala) => (sala === CHAVE ? 'chave' : COFRES.has(sala) ? 'perto' : R.RESTRITAS.has(sala) ? 'canto' : null);
const distancia = (a, b) => Math.abs((a % R.N) - (b % R.N)) + Math.abs(Math.floor(a / R.N) - Math.floor(b / R.N));

const somar = (valores, n) => valores.slice(0, n).reduce((a, b) => a + b, 0);

/** O objetivo para o `planejar`, a explicação de cada jogada e o que fazer nesta run. `moeda` é a nota do farm, que só desempata. */
function caminho(t0, reforco, moeda) {
  const vista = (t) => {
    const s = situacao(t);
    return { ...s, pronto: s.falta === 0, perdeChave: s.chave >= 0 && s.ateChave === 0 && s.atziri > 0 };
  };

  /** `r`: o reforço de cada sala; muda quando o guia testa um Quipolatl's. */
  function nota(t, r = reforco) {
    const s = vista(t);
    const { salas, restritas } = salasLigadas(s);
    const iscas = s.pronto ? ISCA.comChefe : ISCA.semChefe;
    const casas = [...new Set(s.pontas.map((p) => ponta(s.t, s.ida, p)))];
    let n = -PESO.falta * s.falta - PESO.soPath * s.soPath - PESO.seguinte[s.pronto ? 'pronto' : 'linha'] * s.seguinte;
    if (s.perdeChave) n -= PESO.chaveSozinha;
    casas.forEach((p, k) => (n += somar(iscas, atras(s.t, s.ida, p)) / (k + 1)));
    return n - PESO.sala * salas - (s.pronto ? 0 : PESO.restrita * restritas) + PESO.moeda * moeda(t, r);
  }

  /** Para que serve a carta posta em `i`, no templo `final`: está na linha desta run, na da próxima, ou é isca. */
  function papeis(final) {
    const s = vista(final);
    const trilha = (alvo) => {
      const casas = new Set();
      for (let a = alvo < 0 || s.ida.dist[alvo] === LONGE ? -1 : alvo; a >= 0; a = s.ida.de[a]) casas.add(a);
      return casas;
    };
    const ate = (sala) => (sala < 0 ? new Set() : trilha(menor(s.ida.dist, emVolta(sala))));
    const daqui = s.chave >= 0 ? new Set([...ate(s.chave), ...trilha(PORTA)]) : s.architect >= 0 ? ate(s.architect) : trilha(PORTA);
    const depois = s.chave >= 0 ? ate(s.architect) : trilha(PORTA);
    // Fora do traçado mais curto, mas encurta o caminho só de Path: também é linha, não isca.
    const semEla = (i) => final.map((x, j) => (j === i ? null : x));
    return (i) => (daqui.has(i) ? 'linha' : depois.has(i) ? 'proxima' : vista(semEla(i)).soPath > s.soPath ? 'linha' : 'isca');
  }

  /** As casas do caminho mais curto desta run e da próxima, já postas ou não: é onde cofre e canto não podem entrar. */
  function linhaPlanejada(s) {
    const casas = new Set();
    const ate = (alvo) => {
      for (let a = alvo < 0 || s.ida.dist[alvo] === LONGE ? -1 : alvo; a >= 0; a = s.ida.de[a]) casas.add(a);
    };
    ate(PORTA);
    for (const sala of [s.chave, s.architect]) if (sala >= 0) ate(menor(s.ida.dist, emVolta(sala)));
    return casas.size ? casas : new Set([PORTA]);
  }

  /** O resumo da run com tudo colocado. `cartas` e `verdes` são os da tela: no console do Architect, eles dizem onde vai a carta escolhida. */
  function run(final, cartas, verdes) {
    const s = vista(final);
    const { salas, restritas } = salasLigadas(s);
    const total = salas + restritas;
    const resumo = { etapa: s.chave >= 0 ? 'atziri' : 'architect', falta: s.casas, salas: total, limpar: Math.floor(total / 2), ...(s.perdeChave ? { perdeChave: true } : {}) };
    // Só carta restrita (e alguma em dúvida) na mão: é o console do Architect.
    // Carta em dúvida guarda só um palpite em `sala`: não conta como restrita nem ganha conselho.
    const restrita = (c) => c.tipo === 'sala' && R.RESTRITAS.has(c.sala);
    const doConsole = cartas.some(restrita) && cartas.every((c) => restrita(c) || c.tipo === 'duvida');
    if (!doConsole) return { resumo };
    resumo.etapa = cartas.some((c) => c.sala === CHAVE) ? 'chave' : 'console';
    resumo.conselhos = cartas.map((c) => (c.tipo === 'sala' ? conselho(c.sala) : null));
    // As casas verdes só aparecem com a carta selecionada no jogo.
    const k = cartas.findIndex((c) => c.naMao);
    const papel = k < 0 || cartas[k].tipo !== 'sala' ? null : conselho(cartas[k].sala);
    const livres = verdes.filter((i) => !final[i]);
    if (!papel || !livres.length) return { resumo };
    const linha = linhaPlanejada(s);
    const opcoes = livres
      .map((i) => {
        const t = final.slice();
        t[i] = { sala: cartas[k].sala };
        const v = vista(t);
        const longe = Math.min(...[...linha].map((j) => distancia(i, j)));
        // A chave mede o que falta até ela e a Atziri; as outras, o quanto atrapalham as duas linhas.
        const custo = papel === 'chave' ? v.falta : v.falta + v.seguinte;
        return { i, custo, casas: v.casas, sozinha: v.perdeChave, longe, atziri: distancia(i, PORTA) };
      })
      .sort((a, b) =>
        papel === 'chave'
          ? a.custo - b.custo || a.sozinha - b.sozinha || a.atziri - b.atziri
          : a.custo - b.custo || (papel === 'perto' ? a.longe - b.longe || a.atziri - b.atziri : b.longe - a.longe),
      );
    if (papel === 'chave') resumo.falta = opcoes[0].casas;
    return { resumo, coloca: { carta: k, i: opcoes[0].i, papel } };
  }

  // Gastar medalhão pede ganho de verdade na corrida: 50 é 5% de chance de perder uma carta da linha (cada carta que falta vale 1000).
  return { nota, minimo: () => 1, largura: 30, gasto: 50, papeis, run };
}

Object.assign(exports, { caminho, situacao, PORTA });
