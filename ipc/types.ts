import type { AppConfig, AvisoAchado, EnvInfo, MoedaTeto, PreviaCodigo, ResumoMonitor } from './models';

type Unsub = () => void;

export interface QuickRegexItem {
  id: string;
  name: string;
  variants: string[];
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
  salas?: number;
  /** Largura da tela na escala de 1079 px de altura: põe os números no lugar. */
  largura?: number;
  casas: CasaTemplo[];
  cartas: { tipo: 'sala' | 'path' | 'duvida'; sala?: string; portas?: PortaTemplo[]; nota?: number; naMao?: boolean }[];
  /** `medalhao` vazio: há um ali, mas não deu para reconhecer. */
  medalhoes: { medalhao: string; sala?: string; parece?: string; nota: number }[];
  duvidas: number;
  /** Só com o templo aberto e carta na mão. */
  guia?: GuiaTemplo;
}

export interface JogadaTemplo {
  /** Posição da carta em `LeituraTemplo.cartas`. */
  carta: number;
  c: number;
  l: number;
  sala: string;
  /** Tier ao entrar e no fim da jogada inteira. */
  entra: number;
  tier: number;
  ligacoes: number;
  sobe: { sala: string; tier: number; virou?: boolean }[];
}

export interface GuiaTemplo {
  jogadas: JogadaTemplo[];
  fora: { carta: number; motivo: 'duvida' | 'outra_regra' | 'path' | 'nao_compensa' }[];
  ganho: number;
  /** Dia dos preços usados na nota. */
  precos: string;
  /** Carta cujas casas vieram do verde do jogo. */
  pelasVerdes?: number;
  regraNaMao?: string[];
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
}
