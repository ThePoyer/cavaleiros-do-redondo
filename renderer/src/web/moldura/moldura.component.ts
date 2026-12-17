import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AmbienteService, NOME_TECLA } from '../background/ambiente.service';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import { MonitorStore } from '../monitor/monitor.store';
import { TavolaComponent } from '../monitor/tavola.component';

@Component({
  selector: 'app-moldura',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TavolaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './moldura.component.html',
  styleUrl: './moldura.component.scss',
})
export class MolduraComponent {
  protected readonly ambiente = inject(AmbienteService);
  protected readonly monitor = inject(MonitorStore);
  protected readonly teclas = inject(ConfigService).config;
  protected readonly nomeTecla = NOME_TECLA;

  protected readonly conflito = computed(() => {
    const c = this.ambiente.conflitos();
    if (!c.length) return '';
    const lista = c.map((x) => `${x.tecla} (${NOME_TECLA[x.acao]})`).join(' e ');
    return `${lista}: outro programa já usa ${c.length > 1 ? 'essas teclas' : 'essa tecla'}, provavelmente o Guia do Exilado.`;
  });

  constructor() {
    const router = inject(Router);
    bridge.app.onIr((rota) => void router.navigateByUrl('/' + String(rota).replace(/[^\w/?=&-]/g, '')));
  }
}
