// Frases do monitor, num lugar só: o quadro sobre o jogo e a página dizem a mesma coisa. Puro.
import type { Preco, ResumoMonitor } from '../background/models';

const MOEDA: Record<string, string> = { divine: 'divine', exalted: 'exalted', chaos: 'chaos' };

export function numero(n: number): string {
  const r = n >= 100 ? Math.round(n) : n >= 10 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
  return r.toLocaleString('pt-BR');
}

export function preco(p: Preco | null | undefined): string {
  return p ? `${numero(p.valor)} ${MOEDA[p.moeda] ?? p.moeda}` : '';
}

/** "agora", "há 40 s", "há 3 min", "há 2 h", "há 3 dias". */
export function faz(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return 'agora';
  if (s < 60) return `há ${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

export const hora = (t: number): string => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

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
      return { titulo: 'Mesa vazia', detalhe: 'Cole um código para começar', tom: 'quieto' };
    case 'pausado':
      return { titulo: 'Pausado', detalhe: r.ligado ? 'Nenhuma busca está ligada' : 'Você pausou a ronda', tom: 'quieto' };
    case 'sem-jogo':
      return { titulo: 'Esperando o jogo', detalhe: 'A ronda começa quando o Path of Exile 2 abrir', tom: 'quieto' };
    case 'bloqueado':
      return { titulo: `Parado até ${hora(r.volta)}`, detalhe: 'O site de trade pediu uma pausa', tom: 'espera' };
    case 'verificar':
      return { titulo: 'Preciso de você', detalhe: 'O site pediu uma verificação. Abra o app', tom: 'erro' };
    case 'erro':
      if (!r.volta) return { titulo: 'Busca recusada', detalhe: 'O site não aceitou as buscas. Veja a lista no app', tom: 'erro' };
      return { titulo: 'Sem resposta do site', detalhe: `Tento de novo às ${hora(r.volta)}`, tom: 'erro' };
    case 'cedendo':
      return { titulo: 'Na fila', detalhe: 'O site aceita poucas buscas. Já volto', tom: 'espera' };
    default:
      if (vistas < ativas.length) return { titulo: 'Procurando', detalhe: `Primeira volta: ${vistas} de ${ativas.length}`, tom: 'anda' };
      return { titulo: 'Procurando', detalhe: `Nada novo, olhei ${faz(agora - r.ultima)}`, tom: 'anda' };
  }
}
