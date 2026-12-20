import { ChangeDetectionStrategy, Component, OnDestroy, computed, signal } from '@angular/core';
import { bridge, type LeituraTemplo } from '../background/bridge';

// Medidas da tela de 1079 px, as mesmas do leitor, com o zero no meio da tela: a janela cobre só a grade (`AREA` no templo-janela.cjs) e o
// SVG estica junto com ela.
const PONTA: Record<string, [number, number]> = { N: [1, -1], S: [-1, 1], L: [1, 1], O: [-1, -1] };

// O guia em cima do jogo: em cada casa, a carta que vai ali e a ordem. Medalhão de cadeado e de tier marca a sala que já existe (só o
// contorno, para ela continuar à vista). O mouse passa por tudo. Carta e medalhão não levam número (pedido dele, 18/12): a lista do jogo anda a
// cada carta colocada, e o número ficava ao lado da carta errada.
@Component({
  selector: 'app-templo-casas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="-468 122 936 796" aria-hidden="true">
      @for (p of passos(); track p.n) {
        @if (p.casa; as c) {
          <g [attr.transform]="'translate(' + c.x + ' ' + c.y + ')'">
            <path class="casa" [class.alvo]="!p.icone" d="M0 -41 48 0 0 41 -48 0Z" />
            @if (p.pontas) {
              @for (q of p.pontas; track $index) {
                <line class="corredor" x1="0" y1="0" [attr.x2]="q[0] * 17" [attr.y2]="q[1] * 14.5" />
              }
            } @else if (p.icone) {
              <image [attr.href]="'templo/' + p.sala + '.webp'" x="-21" y="-21" width="42" height="42" />
            }
            <circle class="disco" [attr.cx]="c.lado" cy="-38" r="15" />
            <text [attr.x]="c.lado" y="-31.5">{{ p.n }}</text>
          </g>
        }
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
    .casa.alvo {
      fill: none;
      stroke-width: 4;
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
  /** Na mesma ordem do quadro: as jogadas (cartas e salas de medalhão), depois os medalhões de agora. Passo sem casa só aparece no quadro. */
  protected readonly passos = computed(() => {
    const l = this.leitura();
    const g = l?.guia;
    if (!l || !g) return [];
    const naCasa = (c: number, lin: number) => ({ x: 51.95 * (c - lin), y: 520 + 44.2 * (c + lin - 8), lado: 0 });
    const jogadas = g.jogadas.map((j) => ({
      casa: naCasa(j.c, j.l),
      sala: j.sala,
      icone: true,
      pontas: j.sala === 'path' ? (l.cartas[j.carta]?.portas ?? []).map((p) => PONTA[p]) : null,
    }));
    const usos = (g.usos ?? [])
      .filter((u) => u.agora)
      .map((u) => ({
        casa: u.c !== undefined && u.l !== undefined ? naCasa(u.c, u.l) : null,
        sala: u.sala ?? '',
        icone: false,
        pontas: null,
      }));
    // Dois passos na mesma casa (a carta e depois o medalhão nela): o segundo disco anda para o lado.
    const vistos = new Map<string, number>();
    return [...jogadas, ...usos].map((p, i) => {
      if (p.casa) {
        const k = `${p.casa.x},${p.casa.y}`;
        const antes = vistos.get(k) ?? 0;
        vistos.set(k, antes + 1);
        p.casa.lado = antes * 32;
      }
      return { ...p, n: i + 1 };
    });
  });

  constructor() {
    document.body.classList.add('hud-mode');
  }

  ngOnDestroy(): void {
    this.desligar();
  }
}
