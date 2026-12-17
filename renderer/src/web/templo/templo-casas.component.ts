import { ChangeDetectionStrategy, Component, OnDestroy, computed, signal } from '@angular/core';
import { bridge, type LeituraTemplo } from '../background/bridge';

// Medidas da tela de 1079 px, as mesmas do leitor: a janela vai da coluna de cartas à ponta da grade (`AREA` no
// templo-janela.cjs) e o SVG estica junto com ela.
const PONTA: Record<string, [number, number]> = { N: [1, -1], S: [-1, 1], L: [1, 1], O: [-1, -1] };

// O guia em cima do jogo: em cada casa, a carta que vai ali e a ordem; o mesmo número ao lado da carta. O mouse passa por tudo.
@Component({
  selector: 'app-templo-casas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.viewBox]="caixa()" aria-hidden="true">
      @for (j of jogadas(); track j.carta) {
        <g [attr.transform]="'translate(' + j.x + ' ' + j.y + ')'">
          <path class="casa" d="M0 -41 48 0 0 41 -48 0Z" />
          @if (j.pontas) {
            @for (p of j.pontas; track $index) {
              <line class="corredor" x1="0" y1="0" [attr.x2]="p[0] * 17" [attr.y2]="p[1] * 14.5" />
            }
          } @else {
            <image [attr.href]="'templo/' + j.sala + '.webp'" x="-21" y="-21" width="42" height="42" />
          }
          <circle class="disco" cx="0" cy="-38" r="15" />
          <text x="0" y="-31.5">{{ j.n }}</text>
        </g>
        <g [attr.transform]="'translate(362 ' + j.cartaY + ')'">
          <circle class="disco" r="17" />
          <text x="0" y="7">{{ j.n }}</text>
        </g>
      }
    </svg>
  `,
  styles: `
    svg {
      display: block;
      width: 100vw;
      height: 100vh;
    }
    .casa {
      fill: color-mix(in srgb, var(--elmo) 55%, transparent);
      stroke: var(--marfim);
      stroke-width: 2.5;
    }
    .corredor {
      stroke: var(--marfim-2);
      stroke-width: 8;
      stroke-linecap: round;
    }
    .disco {
      fill: var(--marfim);
      stroke: var(--elmo);
      stroke-width: 2;
    }
    text {
      fill: var(--elmo);
      font: 700 20px var(--fonte-corpo);
      text-anchor: middle;
    }
  `,
})
export class TemploCasasComponent implements OnDestroy {
  private readonly leitura = signal<LeituraTemplo | null>(null);
  private readonly desligar = bridge.templo.onLeitura((l) => this.leitura.set(l));
  private readonly meio = computed(() => (this.leitura()?.largura ?? 2560) / 2);
  protected readonly caixa = computed(() => `200 122 ${this.meio() + 268} 796`);
  protected readonly jogadas = computed(() => {
    const l = this.leitura();
    const meio = this.meio();
    const cartas = l?.cartas.length ?? 0;
    return (l?.guia?.jogadas ?? []).map((j, i) => ({
      carta: j.carta,
      sala: j.sala,
      n: i + 1,
      x: meio + 51.95 * (j.c - j.l),
      y: 520 + 44.2 * (j.c + j.l - 8),
      cartaY: 522 - 54 * (cartas - 1) + 108 * j.carta,
      pontas: j.sala === 'path' ? (l?.cartas[j.carta].portas ?? []).map((p) => PONTA[p]) : null,
    }));
  });

  constructor() {
    document.body.classList.add('hud-mode');
  }

  ngOnDestroy(): void {
    this.desligar();
  }
}
