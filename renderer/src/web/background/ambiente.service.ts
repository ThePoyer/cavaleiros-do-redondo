import { Injectable, computed, inject, signal } from '@angular/core';
import { bridge } from './bridge';
import { ConfigService } from './config.service';
import type { AppConfig, EnvInfo } from './models';

export const NOME_TECLA: Record<keyof AppConfig['hotkeys'], string> = { priceCheck: 'Price check', regexMenu: 'Regex', templo: 'Temple', ritual: 'Ritual', moedas: 'Currency', openApp: 'Open the app' };

/** O que o processo principal vê: jogo aberto, teclas que outro programa já pegou, jogo como administrador. */
@Injectable({ providedIn: 'root' })
export class AmbienteService {
  private cfg = inject(ConfigService);
  readonly env = signal<EnvInfo | null>(null);

  readonly conflitos = computed(() => {
    const presas = new Set((this.env()?.hotkeyConflicts ?? []).map((k) => k.toLowerCase()));
    return (Object.entries(this.cfg.config().hotkeys) as [keyof AppConfig['hotkeys'], string][]).filter(([, k]) => k && presas.has(k.toLowerCase())).map(([acao, tecla]) => ({ acao, tecla }));
  });

  constructor() {
    bridge.env.onUpdate((e) => this.env.set(e));
  }
}
