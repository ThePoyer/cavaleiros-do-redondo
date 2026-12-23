import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { GamePipe } from './game-text.service';
import { PriceCheckState } from './price-check.state';
import { anunciavel, type Valor } from './recomendado';
import { PriceService } from './trade/price.service';

// Moeda, essência, runa e tudo o que empilha: vale a cotação do dia (poe.ninja), com a fila de troca do site embaixo.
@Component({
  selector: 'app-troca',
  imports: [GamePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './troca.component.html',
  styleUrls: ['./preco-quadro.component.scss', './anuncios-lista.component.scss', './troca.component.scss'],
})
export class TrocaComponent {
  protected state = inject(PriceCheckState);
  protected svc = inject(PriceService);

  protected readonly item = computed(() => this.state.plan()?.bulk ?? null);
  protected readonly unidade = computed(() => this.valor(this.svc.reference()?.div ?? this.svc.bulk()[0]?.div ?? null, 1));
  protected readonly pilha = computed(() => {
    const n = this.item()?.stack ?? 1;
    return n > 1 ? this.valor(this.svc.reference()?.div ?? this.svc.bulk()[0]?.div ?? null, n) : null;
  });
  protected readonly filas = computed(() => {
    const have = this.svc.bulkHave();
    return this.svc.bulk().filter((r) => r.have === have).slice(0, 10);
  });

  private valor(div: number | null, n: number): { texto: string; v: Valor | null } | null {
    if (div === null) return null;
    const { exalted, chaos } = this.svc.porDivine();
    const total = div * n;
    // Menos de 1 exalted a unidade: o preço inteiro só existe para um punhado, então se diz quantas cabem em 1 exalted.
    if (exalted && total * exalted < 0.9) return { texto: `${this.svc.num(Math.round(1 / (total * exalted)))} per 1 exalted`, v: null };
    return { texto: '', v: anunciavel(total, { exalted, chaos }) };
  }
}
