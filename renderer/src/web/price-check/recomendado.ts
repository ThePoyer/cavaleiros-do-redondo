// Preço de venda recomendado, a partir dos anúncios iguais ou melhores que o site devolveu. Puro (scripts/test-recomendado.mjs).
//
// A conta: um anúncio por vendedor, do mais barato ao mais caro.
//  - recomendado = média geométrica do 2º e do 3º. O 1º pode ser erro de preço ou alguém com pressa; do 4º em diante já é fila.
//  - venda rápida = o mais barato de verdade.
//  - com paciência = o do meio entre os 10 mais baratos.
// Preço anunciado não é preço vendido: por isso a conta olha o começo da fila, e nunca a média de tudo.

export interface AnuncioParaConta {
  div: number | null;
  account: string;
  instant: boolean;
  /** ISO; vazio = sem data. */
  indexed?: string;
  gone?: boolean;
  mine?: boolean;
}

export interface Valor {
  /** Inteiro que dá para digitar no jogo. */
  n: number;
  moeda: 'divine' | 'chaos' | 'exalted';
  div: number;
}

export type Confianca = 'alta' | 'media' | 'baixa';

export interface Recomendacao {
  recomendado: Valor;
  rapida: Valor;
  paciencia: Valor;
  confianca: Confianca;
  vendedores: number;
  /** Dias em que os mais baratos estão parados (0 = algum é recente). */
  parados: number;
  /** O mais barato destoa dos outros e acabou de entrar: pode ser erro de digitação. */
  iscaIgnorada: boolean;
  /** Não vale nem 1 exalted. */
  quaseNada: boolean;
}

/** Quantas unidades de cada moeda valem 1 divine. */
export type PorDivine = { chaos?: number; exalted?: number };

const AMOSTRA = 10;
const ISCA_RAZAO = 0.5;
const ISCA_MIN = 10;
const DIA_MS = 24 * 60 * 60 * 1000;
// Arredondar para uma moeda maior só quando o preço quase não muda.
const ERRO_ACEITO = 0.12;

const geo = (a: number, b: number): number => Math.sqrt(a * b);

/** "Redondo" como gente anuncia: inteiro até 20, de 5 em 5 até 100, de 10 em 10 depois. */
function redondo(n: number): number {
  const passo = n < 20 ? 1 : n < 100 ? 5 : 10;
  return Math.max(1, Math.round(n / passo) * passo);
}

/** O preço na maior moeda em que ele cabe sem distorcer: 1,43 divine vira 45 chaos, 2,05 vira 2 divine. */
export function anunciavel(div: number, porDiv: PorDivine): Valor {
  const opcoes: { moeda: Valor['moeda']; por: number }[] = [{ moeda: 'divine', por: 1 }];
  if (porDiv.chaos && porDiv.chaos > 1) opcoes.push({ moeda: 'chaos', por: porDiv.chaos });
  if (porDiv.exalted && porDiv.exalted > 1) opcoes.push({ moeda: 'exalted', por: porDiv.exalted });
  opcoes.sort((a, b) => a.por - b.por);
  for (const [i, o] of opcoes.entries()) {
    const cru = div * o.por;
    const ultima = i === opcoes.length - 1;
    if (cru < 0.9 && !ultima) continue;
    const n = redondo(cru);
    if (ultima || Math.abs(n - cru) / cru <= ERRO_ACEITO) return { n, moeda: o.moeda, div: n / o.por };
  }
  return { n: redondo(div), moeda: 'divine', div: redondo(div) };
}

/** Um por vendedor (o mais barato dele), sem o que já foi vendido, sem o próprio e sem moeda desconhecida. */
export function filaDeVendedores<T extends AnuncioParaConta>(anuncios: readonly T[]): (T & { div: number })[] {
  const porConta = new Map<string, T & { div: number }>();
  for (const a of anuncios) {
    if (a.div === null || !(a.div > 0) || a.gone || a.mine) continue;
    const atual = porConta.get(a.account);
    if (!atual || a.div < atual.div) porConta.set(a.account, a as T & { div: number });
  }
  return [...porConta.values()].sort((a, b) => a.div - b.div);
}

export function recomendar(anuncios: readonly AnuncioParaConta[], porDiv: PorDivine, agora = Date.now()): Recomendacao | null {
  const fila = filaDeVendedores(anuncios);
  if (!fila.length) return null;
  const idade = (a: AnuncioParaConta): number => {
    const t = Date.parse(a.indexed ?? '');
    return Number.isFinite(t) ? Math.max(0, agora - t) : 0;
  };
  // Isca: menos da metade do segundo e no ar há poucos minutos. Se estivesse ali há horas, já teria sido comprado ou é real.
  const iscaIgnorada = fila.length >= 3 && fila[0].div < fila[1].div * ISCA_RAZAO && !!fila[0].indexed && idade(fila[0]) < ISCA_MIN * 60 * 1000;
  const d = (iscaIgnorada ? fila.slice(1) : fila).map((a) => a.div);
  const perto = d.slice(0, AMOSTRA);
  const meio = perto.length % 2 ? perto[(perto.length - 1) / 2] : geo(perto[perto.length / 2 - 1], perto[perto.length / 2]);
  const alvo = d.length >= 3 ? geo(d[1], d[2]) : d.length === 2 ? geo(d[0], d[1]) : d[0];
  const recomendado = anunciavel(alvo, porDiv);
  // Os três números na mesma moeda quando dá, para comparar sem fazer conta.
  const naMesma = (div: number): Valor => {
    const por = recomendado.moeda === 'divine' ? 1 : (porDiv[recomendado.moeda] ?? 1);
    const n = redondo(div * por);
    return Math.abs(n - div * por) / (div * por) <= ERRO_ACEITO ? { n, moeda: recomendado.moeda, div: n / por } : anunciavel(div, porDiv);
  };
  const espalhado = perto[Math.min(7, perto.length - 1)] / (perto[1] ?? perto[0]);
  const confianca: Confianca = d.length >= 8 && espalhado <= 2.5 ? 'alta' : d.length >= 4 && espalhado <= 4 ? 'media' : 'baixa';
  const parados = Math.floor(Math.min(...fila.slice(0, 3).map(idade)) / DIA_MS);
  return {
    recomendado,
    rapida: naMesma(Math.min(d[0], alvo)),
    paciencia: naMesma(Math.max(meio, alvo)),
    confianca,
    vendedores: d.length,
    parados: fila.length >= 3 ? parados : 0,
    iscaIgnorada,
    quaseNada: !!porDiv.exalted && alvo * porDiv.exalted < 0.75,
  };
}
