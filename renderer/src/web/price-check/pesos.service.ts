import { Injectable, signal } from '@angular/core';
import type { TabelaPesos } from './importancia';

/** Pesos medidos no mercado. Sem o arquivo, a marcação volta à regra do Guia (totais e propriedades). */
@Injectable({ providedIn: 'root' })
export class PesosService {
  readonly tabela = signal<TabelaPesos | null>(null);
  private pedido: Promise<void> | null = null;

  load(): Promise<void> {
    return (this.pedido ??= fetch('data/pesos-mods.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: TabelaPesos | null) => this.tabela.set(j?.classes ? j : null))
      .catch(() => undefined));
  }
}
