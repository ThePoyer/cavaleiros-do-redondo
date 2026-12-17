import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { GameTextService } from './game-text.service';
import { PriceCheckState } from './price-check.state';
import type { Valor } from './recomendado';
import { PriceService } from './trade/price.service';

const NOME: Record<Valor['moeda'], string> = { divine: 'divine', chaos: 'chaos', exalted: 'exalted' };

// O quadro grande: por quanto anunciar. Tudo o que está embaixo existe para ele poder confiar (ou não) neste número.
@Component({
  selector: 'app-preco-quadro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './preco-quadro.component.html',
  styleUrl: './preco-quadro.component.scss',
})
export class PrecoQuadroComponent {
  protected state = inject(PriceCheckState);
  protected svc = inject(PriceService);
  private game = inject(GameTextService);

  protected readonly rec = this.state.recomendacao;
  protected readonly nome = NOME;
  protected readonly carregando = computed(() => this.svc.busy() && !this.svc.listings().length);
  protected readonly ninguem = computed(() => !this.svc.busy() && this.svc.searched() && !this.svc.error() && !this.rec());

  /** O mesmo valor em divine (ou em chaos, quando o número já está em divine), para quem pensa na outra moeda. */
  protected readonly equivale = computed(() => {
    const r = this.rec();
    if (!r) return '';
    const { chaos } = this.svc.porDivine();
    if (r.recomendado.moeda === 'divine') return chaos ? `cerca de ${this.svc.num(Math.round(r.recomendado.div * chaos))} chaos` : '';
    return r.recomendado.div >= 0.1 ? `cerca de ${this.svc.num(r.recomendado.div)} divine` : '';
  });

  protected readonly base = computed(() => {
    const r = this.rec();
    if (!r) return '';
    const total = this.svc.total();
    const gente = r.vendedores === 1 ? 'Só uma pessoa vende um igual ou melhor' : `${total > r.vendedores ? this.svc.num(total) : r.vendedores} à venda, iguais ou melhores`;
    if (r.confianca === 'alta') return `${gente}, com preços parecidos.`;
    if (r.confianca === 'media') return `${gente}, com preços variados.`;
    return `${gente}. É pouca gente para confiar no número.`;
  });

  protected readonly avisos = computed(() => {
    const r = this.rec();
    if (!r) return [];
    const out: string[] = [];
    if (r.quaseNada) out.push('Vale menos de 1 exalted: melhor vender ao mercador ou desencantar.');
    if (r.iscaIgnorada) out.push('O mais barato acabou de entrar e destoa dos outros. Pode ser erro de digitação, então deixei fora da conta.');
    if (r.parados >= 2) out.push(`Os três mais baratos estão parados há ${r.parados} dias ou mais. Talvez nem por esse preço venda.`);
    return out;
  });

  protected imagem(v: Valor): string {
    return this.svc.image(v.moeda);
  }

  protected modSolto(): string {
    const s = this.state.soltavel();
    return s ? this.game.filter(s) : '';
  }

  protected soltar(): void {
    const s = this.state.soltavel();
    if (s) void this.state.soltar(s);
  }
}
