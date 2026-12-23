import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AmbienteService, NOME_TECLA } from '../background/ambiente.service';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import { DataService } from '../background/data.service';
import { MapInfoService } from '../map-check/map-info.service';
import { MonitorStore } from '../monitor/monitor.store';
import { MarcaComponent } from '../ui/marca.component';

@Component({
  selector: 'app-moldura',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MarcaComponent],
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
    const lista = c.map((x) => `${x.tecla} (${NOME_TECLA[x.acao]})`).join(' and ');
    return `${lista}: another program already uses ${c.length > 1 ? 'these keys' : 'this key'}, probably Guia do Exilado.`;
  });

  constructor() {
    // O menu do F6 cola a busca de mapa sem abrir esta janela: o texto de cada preset fica pronto na configuração.
    const cfg = inject(ConfigService);
    const mapas = inject(MapInfoService);
    const dados = inject(DataService);
    effect(() => {
      if (!dados.loaded() || !cfg.loaded()) return;
      const prontas = mapas.prontas();
      if (JSON.stringify(prontas) !== JSON.stringify(cfg.config().mapInfo.prontas)) cfg.patch('mapInfo', { prontas });
    });
    const router = inject(Router);
    bridge.app.onIr((rota) => void router.navigateByUrl('/' + String(rota).replace(/[^\w/?=&-]/g, '')));
  }
}
