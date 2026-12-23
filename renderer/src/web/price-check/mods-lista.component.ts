import { NgTemplateOutlet } from '@angular/common';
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
  imports: [NgTemplateOutlet, NumFieldComponent],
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

  /**
   * Três grupos, cada um com cor própria (21/12) e lugar próprio (22/12): o mod que o item rolou fica em cima, sempre todos;
   * embaixo, o que vem da base ou do encaixe (implicit, rune, enchant, corrupção) e por último o número somado (DPS, defesa,
   * crit, pseudo). Waystone fica em cima: as propriedades dele são o que se procura.
   */
  protected grupo(s: StatFilter): 'mod' | 'total' | 'base' {
    if (s.kind === 'prop' || s.tag === 'pseudo' || (s.tag === 'property' && s.kind !== 'map')) return 'total';
    if (s.tag === 'implicit' || s.tag === 'rune' || s.tag === 'enchant' || s.tag === 'skill' || s.origin === 'corrupted') return 'base';
    return 'mod';
  }

  protected readonly topo = computed(() => this.lista().filter((s) => this.grupo(s) === 'mod'));
  private readonly baixo = computed(() => [...this.lista().filter((s) => this.grupo(s) === 'base'), ...this.lista().filter((s) => this.grupo(s) === 'total')]);
  // Sem mod do item (base normal), a parte de baixo já vem aberta: senão a lista ficaria vazia.
  protected readonly aberto = computed(() => this.state.maisMods() || !this.topo().length);
  // Fechada, a parte de baixo ainda mostra o que está marcado: filtro ligado nunca fica escondido.
  protected readonly baixoMostrado = computed(() => (this.aberto() ? this.baixo() : this.baixo().filter((s) => s.enabled)));
  protected readonly qtdBaixo = computed(() => this.baixo().length);
  protected readonly nomeBaixo = computed(() => {
    const g = new Set(this.baixo().map((s) => this.grupo(s)));
    return g.has('base') && g.has('total') ? 'implicits and totals' : g.has('base') ? 'implicits' : 'totals';
  });
  protected readonly grupos = computed(() => new Set([...this.topo(), ...this.baixoMostrado()].map((s) => this.grupo(s))));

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
