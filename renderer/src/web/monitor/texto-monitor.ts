// Frases do monitor, num lugar só: o quadro sobre o jogo e a página dizem a mesma coisa. Puro.
import type { Preco, ResumoMonitor } from '../background/models';

const MOEDA: Record<string, string> = { divine: 'divine', exalted: 'exalted', chaos: 'chaos' };

export function numero(n: number): string {
  const r = n >= 100 ? Math.round(n) : n >= 10 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
  return r.toLocaleString('en-US');
}

export function preco(p: Preco | null | undefined): string {
  return p ? `${numero(p.valor)} ${MOEDA[p.moeda] ?? p.moeda}` : '';
}

/** "just now", "40s ago", "3 min ago", "2h ago", "3 days ago". */
export function faz(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export const hora = (t: number): string => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export interface Frase {
  titulo: string;
  detalhe: string;
  /** Como a tela deve tratar: andando, esperando sem problema, ou precisando dele. */
  tom: 'anda' | 'espera' | 'erro' | 'quieto';
}

export function frase(r: ResumoMonitor, agora: number): Frase {
  const ativas = r.buscas.filter((b) => b.ativa);
  const vistas = ativas.filter((b) => b.ultima > 0).length;
  switch (r.estado) {
    case 'vazio':
      return { titulo: 'Nothing to scan', detalhe: 'Add an item to start', tom: 'quieto' };
    case 'pausado':
      return { titulo: 'Paused', detalhe: r.ligado ? 'No search is turned on' : 'You paused the radar', tom: 'quieto' };
    case 'sem-jogo':
      return { titulo: 'Waiting for the game', detalhe: 'Scanning starts when Path of Exile 2 opens', tom: 'quieto' };
    case 'bloqueado':
      return { titulo: `On hold until ${hora(r.volta)}`, detalhe: 'The trade site asked for a break', tom: 'espera' };
    case 'verificar':
      return { titulo: 'Needs you', detalhe: 'The site asked for a check. Open the app', tom: 'erro' };
    case 'erro':
      if (!r.volta) return { titulo: 'Search refused', detalhe: 'The site did not accept the searches. See the list in the app', tom: 'erro' };
      return { titulo: 'No answer from the site', detalhe: `Trying again at ${hora(r.volta)}`, tom: 'erro' };
    case 'cedendo':
      return { titulo: 'In line', detalhe: 'The site only takes so many searches. Back soon', tom: 'espera' };
    default:
      if (vistas < ativas.length) return { titulo: 'Scanning', detalhe: `First sweep: ${vistas} of ${ativas.length}`, tom: 'anda' };
      return { titulo: 'Scanning', detalhe: `Nothing new, checked ${faz(agora - r.ultima)}`, tom: 'anda' };
  }
}
