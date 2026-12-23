import type { AppConfig, AvisoAchado, EnvInfo, MoedaTeto, PreviaCodigo, ResumoMonitor } from './models';

type Unsub = () => void;

export interface QuickRegexItem {
  id: string;
  name: string;
  variants: string[];
  /** Preset de mapa: vai na parte de baixo do menu. `ativo`: o selecionado na aba Regex. */
  mapa?: boolean;
  ativo?: boolean;
}

export interface QuickRegexPayload {
  items: QuickRegexItem[];
  last: string | null;
}

// The main process never throws: it returns ok/error. `status` = HTTP status when the site answered (0 = nothing reached it).
// code 'blocked' = the site wants its browser check passed first.
export type PriceReply<T> = { ok: true; data: T } | { ok: false; error: string; retry?: number; status?: number; code?: string };
export type Resposta<T> = { ok: true; data: T } | { ok: false; error: string };

export interface PriceShow {
  text: string;
  /** Nenhum item sob o mouse: só o aviso curto. */
  notice: boolean;
  token: number;
  maxHeight?: number;
}

export interface NinjaData {
  rates: Record<string, number>;
  primary: string;
  lines: Record<string, { name: string; value: number; change: number | null; volume: number | null; detailsId: string; image: string; spark: number[] }>;
  unpriced?: Record<string, { name: string; image: string }>;
  at: number;
}

export interface TradeData {
  stats: unknown[];
  items: unknown[];
  static: unknown[];
  at?: number;
}

export interface ExiladoPriceApi {
  onShow(cb: (p: PriceShow) => void): Unsub;
  size(h: number): void;
  ready(token: number): void;
  close(): void;
  dragStart(): void;
  dragEnd(): void;
  pin(on: boolean): void;
  tip(item: unknown, rowTop: number): void;
  onTip(cb: (item: unknown) => void): Unsub;
  tipSize(h: number): void;
  focus(): void;
  blur(): void;
  leagues(force?: boolean): Promise<PriceReply<{ list: { id: string; text: string }[]; suggested: string }>>;
  data(): Promise<PriceReply<TradeData>>;
  // Same lists in Portuguese, to translate items copied from a Portuguese client.
  statsPt(): Promise<PriceReply<TradeData>>;
  openCheck(): void;
  search(league: string, query: unknown): Promise<PriceReply<{ id: string; result: string[]; total: number; inexact?: boolean }>>;
  fetch(ids: string[], queryId: string): Promise<PriceReply<unknown[]>>;
  exchange(league: string, query: unknown): Promise<PriceReply<{ id: string; total: number; result: unknown[] }>>;
  ninja(league: string, type: string, force?: boolean): Promise<PriceReply<NinjaData | null>>;
  logUnmatched(list: { id: string; text: string }[]): void;
}

export interface MonitorApi {
  estado(): Promise<Resposta<ResumoMonitor>>;
  onResumo(cb: (r: ResumoMonitor) => void): Unsub;
  onAchado(cb: (a: AvisoAchado) => void): Unsub;
  onMovendo(cb: (sim: boolean) => void): Unsub;
  /** O mouse chegou perto do quadro, ou se afastou. */
  onPerto(cb: (sim: boolean) => void): Unsub;
  /** Lê o que ele colou e devolve a prévia; nada entra na lista. */
  ler(texto: string): Promise<Resposta<PreviaCodigo>>;
  adicionar(entrada: { nome: string; slot?: string; teto: { valor: number; moeda: MoedaTeto }; consulta: unknown }): Promise<Resposta<ResumoMonitor>>;
  consultas(): Promise<Resposta<Record<string, unknown>>>;
  busca(id: string): Promise<Resposta<{ id: string; nome: string; slot: string; teto: { valor: number; moeda: MoedaTeto }; consulta: unknown }>>;
  editar(id: string, entrada: { nome: string; slot?: string; teto: { valor: number; moeda: MoedaTeto }; consulta: unknown }): Promise<Resposta<ResumoMonitor>>;
  importar(texto: string, opcoes: { trocar: boolean; tetos?: Record<string, { valor: number; moeda: MoedaTeto }>; nomes?: Record<string, string> }): Promise<Resposta<ResumoMonitor>>;
  remover(id: string): Promise<Resposta<ResumoMonitor>>;
  mudar(id: string, patch: { ativa?: boolean; alta?: boolean; teto?: { valor: number; moeda: string } }): Promise<Resposta<ResumoMonitor>>;
  ligar(sim: boolean): Promise<Resposta<ResumoMonitor>>;
  limpar(): Promise<Resposta<ResumoMonitor>>;
  tirar(chave: string): Promise<Resposta<ResumoMonitor>>;
  abrirAchado(chave: string): Promise<Resposta<boolean>>;
  abrirBusca(id: string): Promise<Resposta<boolean>>;
  copiarCodigo(): Promise<Resposta<boolean>>;
  testar(): Promise<Resposta<boolean>>;
  mover(sim: boolean): Promise<boolean>;
  lugarPadrao(): Promise<boolean>;
  tamanho(largura: number, altura: number): void;
  mouse(sim: boolean): void;
  arrastar(sim: boolean): void;
  abrirApp(): void;
}

export type PortaTemplo = 'N' | 'S' | 'L' | 'O';

/** Uma das 81 casas: coluna e linha de 0 a 8, linha 0 do lado da Atziri. */
export interface CasaTemplo {
  c: number;
  l: number;
  tipo: 'vazia' | 'path' | 'sala' | 'duvida';
  /** Porta aberta para o vizinho. */
  portas: PortaTemplo[];
  /** Só no Path: as pontas que ele tem, com ou sem vizinho. */
  saidas?: PortaTemplo[];
  sala?: string;
  /** O número romano que o jogo mostra; sem número é I. */
  tier?: number;
  /** Número verde-água: levou medalhão ou sacrifício. */
  reforcada?: boolean;
  segundo?: string;
  nota?: number;
  /** Corredor com a linha vermelha do Generator. */
  energia?: boolean;
  /** O jogo está pintando de verde: a carta na mão cabe aqui. */
  verde?: boolean;
}

export interface LeituraTemplo {
  aberto: boolean;
  semFoto?: boolean;
  /** A tecla veio com o mouse em cima do tabuleiro: não houve foto. */
  mouse?: boolean;
  salas?: number;
  casas: CasaTemplo[];
  cartas: { tipo: 'sala' | 'path' | 'duvida'; sala?: string; portas?: PortaTemplo[]; nota?: number; naMao?: boolean }[];
  /** `medalhao` vazio: há um ali, mas não deu para reconhecer. */
  medalhoes: { medalhao: string; sala?: string; parece?: string; nota: number }[];
  duvidas: number;
  /** Só com o templo aberto e carta na mão. */
  guia?: GuiaTemplo;
  objetivo?: 'farm' | 'atziri';
  /** Ajustes > Templo: com a árvore completa a sala vai ao IV. */
  arvore?: 'incompleta' | 'completa';
}

export interface JogadaTemplo {
  /** Posição da carta em `LeituraTemplo.cartas`; -1 quando a sala vem de medalhão. */
  carta: number;
  /** Sala que vem do Uromoti's: posição dele em `LeituraTemplo.medalhoes`. */
  medalhao?: number;
  c: number;
  l: number;
  sala: string;
  /** Tier ao entrar e no fim da jogada inteira. */
  entra: number;
  tier: number;
  ligacoes: number;
  sobe: { sala: string; tier: number; virou?: boolean }[];
  /** Só no objetivo Atziri: para que a carta serve. */
  papel?: 'linha' | 'proxima' | 'isca' | 'chave' | 'perto' | 'canto';
}

/** O que fazer com um medalhão que não virou sala. Os de `agora` são passos, numerados depois das jogadas. */
export interface UsoMedalhao {
  /** Posição em `LeituraTemplo.medalhoes`. */
  medalhao: number;
  agora?: boolean;
  /** Vale usar, mas é escolha dele (Zantipi's, Hayoxi's). */
  opcional?: boolean;
  /** Cadeado e tier: a sala em que vai, e o tier dela depois. */
  c?: number;
  l?: number;
  sala?: string;
  tier?: number;
  /** Puhuarte's: quantas cartas ele troca. */
  troca?: number;
  /** Por que guardar. */
  porque?: 'duvida' | 'nao_compensa' | 'so_console' | 'sem_sobra' | 'templo_aberto';
}

export interface GuiaTemplo {
  jogadas: JogadaTemplo[];
  fora: { carta: number; motivo: 'duvida' | 'outra_regra' | 'path' | 'nao_compensa' }[];
  /** Um por medalhão que não virou jogada. */
  usos?: UsoMedalhao[];
  /** 6 de 6: o próximo que cair se perde. */
  cheio?: boolean;
  ganho: number;
  /** Dia dos preços usados na nota. */
  precos: string;
  /** Carta cujas casas vieram do verde do jogo. */
  pelasVerdes?: number;
  regraNaMao?: string[];
  /** Só no objetivo Atziri: o que fazer nesta run. */
  run?: {
    /** Falta chegar no Architect, falta chegar na Atziri, a chave está na mão ou o console já não tem chave. */
    etapa: 'architect' | 'atziri' | 'chave' | 'console';
    /** Cartas que ainda faltam para a linha chegar, com as jogadas feitas. */
    falta: number;
    salas: number;
    /** Salas a limpar para a porta do chefe abrir. */
    limpar: number;
    /** A chave ficou ligada sem a Atziri: ela cai na saída. */
    perdeChave?: boolean;
    /** No console do Architect, o que fazer com cada carta (na ordem da tela). */
    conselhos?: ('chave' | 'perto' | 'canto' | null)[];
  };
}

/** O preço em cima das moedas do ritual, do baú e do inventário. Medidas em frações da altura do jogo, a partir do canto de cima à esquerda. */
export interface LeituraPrecos {
  /** `ok`, ou por que não há preço na tela. */
  estado: 'ok' | 'sem-ritual' | 'sem-bau' | 'sem-foto' | 'mouse' | 'nada' | 'sem-preco';
  blocos: {
    qual: 'ritual' | 'bau' | 'inventario';
    titulo: string;
    sub: string[];
    /** `pega`: leva contorno. No ritual, o item da dica; nas moedas, o que passa do valor escolhido em Ajustes. `duvida`: duas figuras parecidas demais. */
    casas: { x: number; y: number; w: number; h: number; preco: string; duvida: boolean; pega: boolean }[];
  }[];
}

export interface ExiladoBridge {
  isElectron: boolean;
  config: { get(): Promise<AppConfig | null>; set(c: AppConfig): Promise<boolean>; onChanged(cb: (c: AppConfig) => void): Unsub };
  env: { onUpdate(cb: (e: EnvInfo) => void): Unsub; keyCapture(on: boolean): void };
  clipboard: { write(text: string): Promise<boolean>; read(): Promise<string> };
  files: { openExternal(url: string): Promise<boolean>; openData(): Promise<string> };
  app: { versao(): Promise<string>; onIr(cb: (rota: string) => void): Unsub; fechar(): void };
  regex: { onShow(cb: (p: QuickRegexPayload) => void): Unsub; onKey(cb: (k: string) => void): Unsub; pick(id: string, variant: number): void; close(): void; size(h: number): void };
  price: ExiladoPriceApi;
  monitor: MonitorApi;
  templo: { onLeitura(cb: (l: LeituraTemplo) => void): Unsub; altura(h: number): void };
  precos: { onLeitura(cb: (l: LeituraPrecos) => void): Unsub };
}
