import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { bridge } from '../background/bridge';
import { SelectComponent } from '../ui/select.component';
import type { ListedOption, Listing } from './filters/interfaces';
import { GamePipe, GameTextService } from './game-text.service';
import { PriceCheckState } from './price-check.state';
import type { ListingRow } from './trade/price.models';
import { PriceService } from './trade/price.service';

// Os anúncios que sustentam o preço lá de cima. Passar o mouse mostra o item inteiro ao lado.
@Component({
  selector: 'app-anuncios-lista',
  imports: [GamePipe, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './anuncios-lista.component.html',
  styleUrl: './anuncios-lista.component.scss',
})
export class AnunciosListaComponent {
  protected state = inject(PriceCheckState);
  protected svc = inject(PriceService);
  private game = inject(GameTextService);

  protected readonly venda = [
    { value: 'available', label: 'Todos que dá para comprar' },
    { value: 'securable', label: 'Só Instant Buyout' },
    { value: 'any', label: 'Todos, até quem saiu' },
  ];
  protected readonly datas = [
    { value: '', label: 'Qualquer data' },
    { value: '1day', label: 'Último dia' },
    { value: '3days', label: 'Últimos 3 dias' },
    { value: '1week', label: 'Última semana' },
    { value: '1month', label: 'Último mês' },
  ];

  protected readonly linhas = this.svc.listings;
  protected readonly esperando = computed(() => this.svc.busy() && !this.linhas().length);
  protected readonly vagas = Array.from({ length: 5 }, (_, i) => i);
  protected readonly temNivel = computed(() => !this.state.plan()?.gem && !this.state.plan()?.isWaystone);

  protected trocarVenda(v: string | number): void {
    this.state.setListing(v as Listing);
  }

  protected trocarData(v: string | number): void {
    this.state.setListed(v as ListedOption);
  }

  protected espiar(r: ListingRow | null, ev?: Event): void {
    if (!r?.tip) return bridge.price.tip(null, 0);
    const topo = (ev?.currentTarget as HTMLElement | undefined)?.getBoundingClientRect().top ?? 0;
    bridge.price.tip(this.game.tip(r.tip), topo);
  }
}
