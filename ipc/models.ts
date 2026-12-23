// Formato da configuração (config.json) e do que o processo principal manda para as telas.

type GameNamesMode = 'en' | 'pt';

export type UiLang = 'pt-BR' | 'en';

export interface SavedString {
  id: string;
  name: string;
  category: string;
  variants: string[];
  kind?: 'tablet' | 'relic' | 'base';
  fav?: boolean;
  // What Create chose to make it; missing = written by hand.
  sel?: SavedVendorSel | SavedModSel;
}

export interface SavedVendorSel {
  classes: string[];
  // "group:option", as in the generator.
  options: string[];
  modMode: 'any' | 'all';
  moveSpeed: number;
  minItemLevel: number;
  maxReqLevel: number;
}

export interface SavedModSel {
  cls: string;
  bases: string[];
  attr: string;
  rarity: string[];
  mods: Record<string, number>;
  mode: 'any' | 'all' | 'affix';
  minUses: number;
  minItemLevel: number;
  // Bases: list the modifiers of every equipment, not only the chosen class's.
  allMods?: boolean;
}

/** O que a busca de mapa evita (a partir de quantas caveiras) e procura (a partir de quantas estrelas). */
export interface BuscaMapa {
  avoid: boolean;
  avoidSkulls: number;
  find: boolean;
  minStars: number;
  all: boolean;
}

export interface AppConfig {
  version?: number;
  // As teclas só ficam registradas com o PoE2 na frente.
  hotkeys: { priceCheck: string; regexMenu: string; templo: string; ritual: string; moedas: string; openApp: string };
  // scale: 1 = tamanho pensado para 1080p, acompanha a altura da tela.
  overlay: { scale: number };
  // pos é gravada pelo processo principal quando ele solta o quadro.
  monitor: { quadro: boolean; som: boolean; volume: number; pos?: { x: number; y: number } | null };
  /** Para que o guia do templo trabalha, e se a árvore do templo está toda feita (com o Transcendent Progress a sala vai ao IV). */
  templo: { objetivo: 'farm' | 'atziri'; arvore: 'incompleta' | 'completa' };
  /** Preço nas moedas do baú e do inventário, em chaos por unidade: a partir de quanto a etiqueta aparece e ganha contorno. 0 desliga o corte. */
  moedas: { mostrar: number; contorno: number };
  price: { league: string; exact: boolean; listing: 'securable' | 'available' | 'online' | 'any'; coreCurrency: 'exalted' | 'chaos'; accountName: string; defaultAll: boolean; restoreClipboard: boolean };
  ui: { lang: UiLang; gameNames: GameNamesMode; /** Escolhido à mão: a detecção automática não muda mais. */ gameNamesManual?: boolean; appScale?: number; avisouBandeja?: boolean };
  window: { startMinimized: boolean; openWithWindows: boolean };
  mapInfo: {
    ranks: Record<string, number>;
    hidden: Record<string, boolean>;
    profile: string;
    /** Presets guardados. `farm` e `busca`: o perfil de farm e as opções da busca que cada um usa. */
    profiles: Record<string, { ranks: Record<string, number>; hidden: Record<string, boolean>; farm?: string; busca?: BuscaMapa }>;
    busca: BuscaMapa;
    /** A busca pronta de cada preset, para o menu do F6; o ativo vem primeiro. Quem escreve é a janela principal. */
    prontas: { nome: string; texto: string }[];
    // 1 desejável, 2 prioridade (ausente = sem interesse).
    interest: Record<string, number>;
    // 0 ou ausente = sem mínimo.
    mins: Record<string, number>;
    farmProfile: string;
    farmProfiles: Record<string, { interest: Record<string, number>; mins: Record<string, number> }>;
  };
  regex: {
    saved: SavedString[];
    seeded: boolean;
    quick: { onlyFavorites: boolean; closeAfter: boolean; remember: boolean; lastId?: string };
  };
}

export interface EnvInfo {
  focusDetection: boolean;
  poeFocused: boolean;
  appFocused: boolean;
  /** Teclas que outro programa já pegou. */
  hotkeyConflicts?: string[];
  /** O jogo roda como administrador e nós não: o Windows não entrega as teclas. */
  gameElevated?: boolean;
  gameMissing?: boolean;
}

// --- monitor de mercado -----------------------------------------------------------------------------

export type MoedaTeto = 'exalted' | 'chaos' | 'divine';
export interface Preco {
  valor: number;
  moeda: string;
}

/** Os mesmos nomes de ESTADOS em main/src/monitor/motor.cjs. */
export type EstadoMonitor = 'vazio' | 'pausado' | 'sem-jogo' | 'procurando' | 'cedendo' | 'bloqueado' | 'verificar' | 'erro';

export interface BuscaMonitor {
  id: string;
  nome: string;
  slot: string;
  porque: string;
  liga: string;
  teto: Preco;
  alta: boolean;
  ativa: boolean;
  /** Hora da última volta completa; 0 = ainda não olhada. */
  ultima: number;
  total: number | null;
  menor: (Preco & { div: number }) | null;
  dentro: number;
  problema: string;
  primeira: boolean;
}

export interface Achado {
  chave: string;
  id: string;
  buscaId: string;
  buscaNome: string;
  liga: string;
  em: number;
  saiuEm: number;
  encareceu: boolean;
  novo: boolean;
  baixou: boolean;
  nome: string;
  base: string;
  tipo: string;
  raridade: string;
  icone: string;
  ilvl: number;
  corrompido: boolean;
  defesa: string[];
  mods: string[];
  preco: Preco;
  div: number;
  vendedor: string;
  /** Quando foi anunciado (ISO). */
  desde: string;
  imediata: boolean;
  exemplo?: boolean;
}

export interface ResumoMonitor {
  estado: EstadoMonitor;
  ligado: boolean;
  codigoNome: string;
  volta: number;
  proximaEm: number;
  ultima: number;
  atualId: string;
  checando: boolean;
  buscas: BuscaMonitor[];
  achados: Achado[];
}

export interface AvisoAchado {
  busca: { id: string; nome: string; porque: string };
  itens: Achado[];
  total: number;
  jaEstavam: boolean;
  som: { ligado: boolean; volume: number };
}

/** O que o código colado traz, antes de ele confirmar. */
export interface PreviaCodigo {
  tipo: 'codigo' | 'link';
  nome: string;
  feitoEm: string;
  liga: string;
  ligaAtual: string;
  buscas: { id: string; nome: string; slot: string; porque: string; liga: string; teto: (Preco & { moeda: MoedaTeto }) | null; alta: boolean }[];
}
