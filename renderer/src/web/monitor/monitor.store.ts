import { Injectable, computed, signal } from '@angular/core';
import { bridge, type Resposta } from '../background/bridge';
import type { ResumoMonitor } from '../background/models';

const VISTO_KEY = 'cdr-achados-vistos';

/** Espelho do motor na janela principal. Quem manda é o processo principal; aqui só se mostra e se pede. */
@Injectable({ providedIn: 'root' })
export class MonitorStore {
  readonly resumo = signal<ResumoMonitor | null>(null);
  readonly agora = signal(Date.now());
  readonly aviso = signal('');
  private avisoTimer: ReturnType<typeof setTimeout> | null = null;
  /** Achado mais novo que ele já viu nesta tela: os depois deste contam como "novo". */
  readonly vistoAte = signal(Number(localStorage.getItem(VISTO_KEY)) || 0);

  readonly porVer = computed(() => (this.resumo()?.achados ?? []).filter((a) => a.em > this.vistoAte() && !a.saiuEm).length);

  constructor() {
    bridge.monitor.onResumo((r) => this.resumo.set(r));
    void this.pedir(bridge.monitor.estado());
    setInterval(() => this.agora.set(Date.now()), 1000);
  }

  marcarVistos(): void {
    const t = Math.max(0, ...(this.resumo()?.achados ?? []).map((a) => a.em));
    if (t <= this.vistoAte()) return;
    this.vistoAte.set(t);
    localStorage.setItem(VISTO_KEY, String(t));
  }

  async pedir<T>(p: Promise<Resposta<T>>): Promise<T | null> {
    const r = await p.catch((e: unknown) => ({ ok: false as const, error: String(e) }));
    if (!r.ok) {
      this.avisar(r.error);
      return null;
    }
    const d = r.data as unknown;
    if (d && typeof d === 'object' && 'buscas' in d && 'achados' in d) this.resumo.set(d as ResumoMonitor);
    return r.data;
  }

  avisar(texto: string): void {
    this.aviso.set(texto);
    if (this.avisoTimer) clearTimeout(this.avisoTimer);
    this.avisoTimer = setTimeout(() => this.aviso.set(''), 5000);
  }
}
