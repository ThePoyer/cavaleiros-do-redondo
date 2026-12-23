'use strict';
// O que está aberto na tela (ritual, baú ou inventário), o que há em cada casa e quantos. Só conta, sem Electron.
// Medidas em frações da altura do jogo, que valem em 21:9 e 16:9: o baú se prende à esquerda, o inventário à direita e o ritual ao meio.
const { lerCasa, parecenca } = require('./comparar.cjs');
const { lerQuantidade, brancura, LARG, ALT, REF } = require('./quantidade.cjs');
const { acharUniques } = require('./uniques.cjs');
const { lerSelo } = require('./selo.cjs');
const { lerTributo, lerRerolls, temRei } = require('./tributo.cjs');

const CASA = 0.0488;
/** Baú com a fileira de pastas (Things, Resources...) desce isto. */
const PASTA = 47 / 1440;
const GRADES = {
  ritual: { de: 'meio', x: -0.604, y: 0.2472, colunas: 12, linhas: 10 },
  inventario: { de: 'direita', x: -0.6012, y: 0.5477, colunas: 12, linhas: 5 },
  bau: { de: 'esquerda', x: 0.0165, y: 0.1511 - PASTA, colunas: 12, linhas: 12 },
};
/** As casas de baixo da aba Currency, onde o jogo deixa pôr moeda sem lugar próprio. Só elas se leem pela figura. */
const LIVRES = { currency1: { x: 0.1145, y: 0.6125 - PASTA, passo: 0.0562, lado: 0.05, colunas: 7, linhas: 2 } };

/** Parte das linhas douradas da grade que precisa aparecer entre casas vazias (item cobre ou apaga a linha dele). */
const LINHAS_MIN = 0.6;
/** Casa vazia é escura; com menos trechos vazios que isto não há o que medir. */
const ESCURO = 32;
const TRECHOS_MIN = 8;
/** Parte das casas em que está a figura que devia: 0,83 ou mais na aba certa, 0 nas outras (5 abas dele, 23/12/2026). */
const ABA_MIN = 0.5;
const FIGURA_MIN = 0.8;
/** Runa encaixada numa roupa chegou a 0,89 de "Ward Rune". Moeda sempre tem o número da pilha: sem ele, só com nota alta. */
const SEM_NUMERO_MIN = 0.93;
/** O fundo da casa com item é azul (vermelho quando o personagem não usa); a vazia mostra a figura apagada sobre preto ou marrom. */
const FUNDO_MIN = 10;

function lugarDaGrade(nome, largura, altura, pasta = false) {
  const g = GRADES[nome];
  const x0 = { esquerda: 0, meio: largura / 2, direita: largura }[g.de];
  return { x: x0 + g.x * altura, y: (g.y + (pasta ? PASTA : 0)) * altura, casa: CASA * altura, colunas: g.colunas, linhas: g.linhas };
}

/** Quanto das linhas verticais da grade está na foto, de 0 a 1: é como se sabe que aquela janela está aberta. */
function linhasVistas({ data, width, height }, g) {
  const f = height / 1079;
  const luz = (x, y0, y1) => {
    let s = 0;
    for (let y = y0; y < y1; y++) s += data[(y * width + x) * 4] + data[(y * width + x) * 4 + 1] + data[(y * width + x) * 4 + 2];
    return s / (3 * (y1 - y0));
  };
  let melhor = 0;
  for (let dx = -3; dx <= 3; dx++) {
    let vistas = 0;
    let total = 0;
    for (let k = 0; k <= g.colunas; k++) {
      const x = Math.round(g.x + k * g.casa) + dx;
      const longe = Math.round(5 * f);
      if (x - longe - 1 < 0 || x + longe + 1 >= width) return 0;
      for (let l = 0; l < g.linhas; l++) {
        const y0 = Math.round(g.y + (l + 0.25) * g.casa);
        const y1 = Math.round(g.y + (l + 0.75) * g.casa);
        const lados = Math.max(luz(x - longe, y0, y1), luz(x + longe, y0, y1));
        if (lados > ESCURO) continue;
        total++;
        const linha = Math.max(luz(x - 1, y0, y1), luz(x, y0, y1), luz(x + 1, y0, y1));
        if (linha > lados + 6) vistas++;
      }
    }
    if (total >= TRECHOS_MIN) melhor = Math.max(melhor, vistas / total);
  }
  return melhor;
}

/** A cor do fundo na beirada da casa diz se há item ali. */
function temItem({ data, width, bgra }, x, y, lado) {
  const m = Math.round(lado * 0.08);
  const [x0, y0, x1, y1] = [Math.round(x) + m, Math.round(y) + m, Math.round(x + lado) - 1 - m, Math.round(y + lado) - 1 - m];
  const azul = [];
  const ver = (px, py) => {
    const i = (py * width + px) * 4;
    azul.push(data[i + (bgra ? 0 : 2)] - Math.max(data[i + 1], data[i + (bgra ? 2 : 0)]));
  };
  for (let px = x0; px <= x1; px++) ver(px, y0), ver(px, y1);
  for (let py = y0; py <= y1; py++) ver(x0, py), ver(x1, py);
  azul.sort((a, b) => a - b);
  return azul[azul.length >> 1] >= FUNDO_MIN;
}

/** Greater e Perfect têm a mesma figura da moeda comum: o jogo escreve II ou III embaixo, à direita. Devolve 1, 2 ou 3. */
function grau(foto, x, y, lado) {
  const k = foto.height / REF;
  const img = brancura(foto, x + lado - LARG * k, y + lado - ALT * k);
  let melhor = 0;
  for (let y0 = 3; y0 <= ALT - 12; y0++) {
    // Risco: 8 dos 9 pontos brancos na vertical. Da direita para a esquerda, só conta o que está a 5 px do anterior, com preto entre os dois.
    const risco = (px) => {
      let claros = 0;
      for (let h = 0; h < 9; h++) if (img[(y0 + h) * LARG + px] > 135) claros++;
      return claros >= 8;
    };
    const preto = (px) => img[(y0 + 4) * LARG + px] < 60;
    let riscos = 0;
    let antes = 0;
    for (let px = LARG - 5; px >= LARG - 26; px--) {
      if (!risco(px) || risco(px + 1)) continue;
      if (riscos && (antes - px < 4 || antes - px > 6 || !(preto(px + 1) || preto(px + 2) || preto(px + 3)))) break;
      riscos++;
      antes = px;
    }
    melhor = Math.max(melhor, riscos);
  }
  return melhor === 2 || melhor === 3 ? melhor : 1;
}

function escolherGrau(itens, n) {
  const comeca = (p) => itens.filter((i) => i[2].startsWith(p));
  const [ii, iii] = [comeca('Greater '), comeca('Perfect ')];
  if (itens.length !== 3 || ii.length !== 1 || iii.length !== 1) return itens;
  return n === 3 ? iii : n === 2 ? ii : itens.filter((i) => i !== ii[0] && i !== iii[0]);
}

function lerPelaFigura(foto, x, y, lado, m) {
  const r = lerCasa(foto, x, y, lado, m.moldes);
  if (!r) return null;
  const casa = { x, y, lado, duvida: false, itens: null, nota: r.nota, parece: r.parece };
  if (!r.itens && !r.perto) return casa;
  const qtd = lerQuantidade(foto, x, y, m.digitos);
  if (!qtd && (!r.itens || r.nota < SEM_NUMERO_MIN)) return { ...casa, parece: r.parece ?? [`${r.itens[0][2]} sem número`] };
  if (!r.itens) return { ...casa, duvida: true };
  return { ...casa, itens: r.itens.length > 1 ? escolherGrau(r.itens, grau(foto, x, y, lado)) : r.itens, qtd };
}

function lerGrade(foto, g, m) {
  const casas = [];
  for (let l = 0; l < g.linhas; l++)
    for (let c = 0; c < g.colunas; c++) {
      const r = lerPelaFigura(foto, g.x + c * g.casa, g.y + l * g.casa, g.casa, m);
      if (r) casas.push(r);
    }
  return casas;
}

const caixa = (casas) => {
  const x = Math.min(...casas.map((c) => c.x));
  const y = Math.min(...casas.map((c) => c.y));
  return { x, y, w: Math.max(...casas.map((c) => c.x + c.lado)) - x, h: Math.max(...casas.map((c) => c.y + c.lado)) - y };
};
const caixaDaGrade = (g) => ({ x: g.x, y: g.y, w: g.casa * g.colunas, h: g.casa * g.linhas });

/** Qual aba especial está aberta: a que tem, em cada casa, a figura que devia ter. A figura apagada da casa vazia também conta. */
function acharAba(foto, m) {
  let melhor = null;
  for (const pasta of [true, false])
    for (const [aba, lista] of Object.entries(m.abas.abas)) {
      let certas = 0;
      let n = 0;
      for (const [x, y, w, , id] of lista) {
        const molde = m.porId.get(id);
        if (!molde) continue;
        n++;
        if (parecenca(foto, x * foto.height, (y + (pasta ? PASTA : 0)) * foto.height, w * foto.height, molde) >= FIGURA_MIN) certas++;
        // Quase nada nas doze primeiras: não é esta.
        else if (n >= 12 && certas < 2) break;
      }
      const parte = n ? certas / n : 0;
      if (!melhor || parte > melhor.parte) melhor = { aba, pasta, parte };
    }
  return melhor;
}

/** Na aba especial cada casa tem item fixo: a posição dá o nome exato, e a figura só diz qual aba é. */
function lerAba(foto, { aba, pasta }, m) {
  const H = foto.height;
  const dy = pasta ? PASTA : 0;
  const casas = m.abas.abas[aba]
    .map(([x, y, w, tipo, id, nome]) => ({ x: x * H, y: (y + dy) * H, lado: w * H, duvida: false, itens: [[tipo, id, nome]] }))
    .map((c) => (temItem(foto, c.x, c.y, c.lado) ? { ...c, qtd: lerQuantidade(foto, c.x, c.y, m.digitos) } : { ...c, itens: null }));
  const livres = LIVRES[aba];
  if (livres)
    for (let l = 0; l < livres.linhas; l++)
      for (let c = 0; c < livres.colunas; c++) {
        const r = lerPelaFigura(foto, (livres.x + c * livres.passo) * H, (livres.y + dy + l * livres.passo) * H, livres.lado * H, m);
        if (r) casas.push(r);
      }
  return casas;
}

const linhasDaGrade = (foto, m, notas) => (nome, pasta) => {
  const g = lugarDaGrade(nome, foto.width, foto.height, pasta);
  const v = linhasVistas(foto, g);
  notas[nome] = Math.max(notas[nome] ?? 0, Math.round(v * 100) / 100);
  return v >= LINHAS_MIN ? g : null;
};

/**
 * O ritual: Omens e moedas, e os uniques pela figura. `m` são os arquivos (`carregar()`); devolve { notas, blocos }, com um bloco por janela
 * aberta: { qual, aba?, area, casas, topo }. O `topo` é o tributo, os rerolls e se há o botão do rei.
 */
function lerRitual(foto, m) {
  const notas = {};
  const g = linhasDaGrade(foto, m, notas)('ritual');
  if (!g) return { notas, blocos: [] };
  const selos = new Map();
  for (let l = 0; l < g.linhas; l++)
    for (let c = 0; c < g.colunas; c++) {
      const s = lerSelo(foto, g.x + (c + 1) * g.casa, g.y + (l + 1) * g.casa, g.casa);
      if (s) selos.set(`${c},${l}`, s);
    }
  const uniques = acharUniques(foto, g, m.uniques, selos);
  const dono = (c) => uniques.some((u) => c.x >= g.x + (u.c - 0.1) * g.casa && c.x < g.x + (u.c + u.w - 0.1) * g.casa && c.y >= g.y + (u.l - 0.1) * g.casa && c.y < g.y + (u.l + u.h - 0.1) * g.casa);
  const moedas = lerGrade(foto, g, m)
    .filter((c) => (c.itens || c.duvida) && !dono(c))
    .map((c) => ({ ...c, selo: selos.get(`${Math.round((c.x - g.x) / g.casa)},${Math.round((c.y - g.y) / g.casa)}`) ?? null }));
  const casas = uniques.map((u) => ({
    x: g.x + u.c * g.casa, y: g.y + u.l * g.casa, lado: g.casa, w: u.w * g.casa, h: u.h * g.casa, nota: u.nota, parece: u.parece, qtd: 1, selo: selos.get(`${u.c + u.w - 1},${u.l + u.h - 1}`) ?? null,
    duvida: !u.nome, itens: u.nome ? [[u.tipo, u.nome, u.nome]] : null,
  }));
  const topo = { tributo: lerTributo(foto, m.digitosTributo), rerolls: lerRerolls(foto, m.digitos), rei: temRei(foto) };
  return { notas, blocos: [{ qual: 'ritual', area: caixaDaGrade(g), casas: [...moedas, ...casas], topo }] };
}

/** As moedas do baú (aba comum ou especial) e do inventário. */
function lerMoedas(foto, m) {
  const notas = {};
  const aberta = linhasDaGrade(foto, m, notas);
  const bloco = (qual, g) => ({ qual, area: caixaDaGrade(g), casas: lerGrade(foto, g, m) });
  const blocos = [];
  const comum = aberta('bau', true) ?? aberta('bau', false);
  if (comum) blocos.push(bloco('bau', comum));
  else {
    const a = acharAba(foto, m);
    notas.aba = `${a.aba} ${a.parte.toFixed(2)}`;
    if (a.parte >= ABA_MIN) {
      const casas = lerAba(foto, a, m);
      blocos.push({ qual: 'bau', aba: a.aba, area: caixa(casas), casas });
    }
  }
  const inventario = aberta('inventario');
  if (inventario) blocos.push(bloco('inventario', inventario));
  return { notas, blocos };
}

/** O mouse em cima de item abre a descrição do jogo, que tapa as outras casas. */
function mouseEmItem(foto, blocos, px, py) {
  for (const b of blocos) {
    if (px < b.area.x || py < b.area.y || px >= b.area.x + b.area.w || py >= b.area.y + b.area.h) continue;
    if (b.casas.some((c) => (b.aba || c.itens) && px >= c.x && px < c.x + (c.w ?? c.lado) && py >= c.y && py < c.y + (c.h ?? c.lado))) return true;
    if (b.aba) return false;
    const lado = CASA * foto.height;
    return temItem(foto, b.area.x + Math.floor((px - b.area.x) / lado) * lado, b.area.y + Math.floor((py - b.area.y) / lado) * lado, lado);
  }
  return false;
}

module.exports = { lerRitual, lerMoedas, mouseEmItem, lugarDaGrade };
