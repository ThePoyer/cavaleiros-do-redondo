import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NumFieldComponent } from './filters/num-field.component';
import type { StatFilter } from './filters/interfaces';
import { GameTextService } from './game-text.service';
import { PriceCheckState } from './price-check.state';
import { PriceService } from './trade/price.service';

const ORIGEM: Partial<Record<StatFilter['tag'] | 'corrupted', string>> = { implicit: 'Implicit', fractured: 'Fractured', crafted: 'Crafted', desecrated: 'Desecrated', enchant: 'Enchant', rune: 'Rune', skill: 'Skill', corrupted: 'Corrupted' };

// Os mods que entram na comparação. Os que mais pesam no preço já vêm marcados; os outros ficam a um clique.
@Component({
  selector: 'app-mods-lista',
  imports: [NumFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mods-lista.component.html',
  styleUrl: './mods-lista.component.scss',
})
export class ModsListaComponent {
  protected state = inject(PriceCheckState);
  protected svc = inject(PriceService);
  protected game = inject(GameTextService);

  private readonly visiveis = computed(() => (this.state.plan()?.stats ?? []).filter((s) => !s.hidden || s.enabled));
  // A ordem se decide uma vez por item: marcar e desmarcar não faz a linha pular de lugar.
  private ordemDe: unknown = null;
  private ordem = new Map<string, number>();
  protected readonly lista = computed(() => {
    const item = this.state.item();
    const todos = this.visiveis();
    if (this.ordemDe !== item) {
      this.ordemDe = item;
      const porPeso = [...todos].sort((a, b) => Number(b.enabled) - Number(a.enabled) || (b.peso ?? 0) - (a.peso ?? 0));
      this.ordem = new Map(porPeso.map((s, i) => [s.key + s.text, i]));
    }
    return [...todos].sort((a, b) => (this.ordem.get(a.key + a.text) ?? 99) - (this.ordem.get(b.key + b.text) ?? 99));
  });

  // De cara, os marcados e mais alguns; o resto abre com um clique.
  private readonly corte = computed(() => Math.max(4, this.lista().filter((s) => s.enabled).length + 1));
  protected readonly mostrados = computed(() => (this.state.maisMods() ? this.lista() : this.lista().slice(0, this.corte())));
  protected readonly guardados = computed(() => Math.max(0, this.lista().length - this.corte()));
  protected readonly marcados = computed(() => this.lista().filter((s) => s.enabled).length);

  /**
   * As três cores da lista (pedido dele em 21/12): o mod que o item rolou fica na cor normal; o número somado (DPS, defesa,
   * crit, pseudo) e o que vem da base ou do encaixe (implicit, rune, enchant, skill da base) ganham cor própria.
   */
  protected grupo(s: StatFilter): 'mod' | 'total' | 'base' {
    if (s.kind !== 'stat' || s.tag === 'pseudo' || s.tag === 'property') return 'total';
    if (s.tag === 'implicit' || s.tag === 'rune' || s.tag === 'enchant' || s.tag === 'skill') return 'base';
    return 'mod';
  }

  protected readonly grupos = computed(() => new Set(this.mostrados().map((s) => this.grupo(s))));

  protected origem(s: StatFilter): string {
    return s.origin === 'corrupted' ? 'Corrupted' : (ORIGEM[s.origin ?? s.tag] ?? '');
  }

  protected alternar(s: StatFilter): void {
    s.enabled = !s.enabled;
    this.state.touch();
  }

  protected minimo(s: StatFilter, v: number | null): void {
    s.min = v;
    this.state.touch();
  }

  protected maximo(s: StatFilter, v: number | null): void {
    s.max = v;
    this.state.touch();
  }

  // Números em destaque: é o que se confere num item.
  protected partes(texto: string): { t: string; n: boolean }[] {
    return texto
      .split(/([+-]?\d+(?:[.,]\d+)?%?)/)
      .filter((t) => t !== '')
      .map((t) => ({ t, n: /^[+-]?\d/.test(t) }));
  }
}
