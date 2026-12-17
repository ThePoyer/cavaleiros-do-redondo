import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { BuscaMonitor } from '../background/models';

const CENTRO = 100;
const R_FORA = 84;
const R_DENTRO = 27;
const R_CADEIRA = 93;
// Mesa nunca parece vazia: com poucas buscas, as outras fatias ficam em aço, sem dono.
const FATIAS_MIN = 12;
const FOLGA_GRAUS = 1.6;
/** Tempo para a fatia recém-olhada apagar até o aço. */
const APAGA_MS = 10 * 60 * 1000;

interface Fatia {
  id: string;
  nome: string;
  d: string;
  cx: number;
  cy: number;
  /** 0 a 100: quanto de marfim. */
  luz: number;
  atual: boolean;
  desligada: boolean;
  problema: boolean;
  achou: boolean;
}

const ponto = (graus: number, r: number): [number, number] => {
  const a = ((graus - 90) * Math.PI) / 180;
  return [CENTRO + r * Math.cos(a), CENTRO + r * Math.sin(a)];
};

function setor(de: number, ate: number): string {
  const f = (n: number) => n.toFixed(2);
  const [x1, y1] = ponto(de, R_FORA);
  const [x2, y2] = ponto(ate, R_FORA);
  // A folga em graus encolhe no miolo: lá dentro a fatia termina reta, como na mesa de verdade.
  const [x3, y3] = ponto(ate, R_DENTRO);
  const [x4, y4] = ponto(de, R_DENTRO);
  return `M${f(x1)} ${f(y1)}A${R_FORA} ${R_FORA} 0 0 1 ${f(x2)} ${f(y2)}L${f(x3)} ${f(y3)}A${R_DENTRO} ${R_DENTRO} 0 0 0 ${f(x4)} ${f(y4)}Z`;
}

// A mesa redonda: cada busca é uma fatia. A que acabou de ser olhada fica marfim e apaga até o aço conforme envelhece,
// então dá para ver a ronda andando sem ler nada. Cadeira azul na borda = tem achado ali.
@Component({
  selector: 'app-tavola',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.parada]': 'parada()' },
  template: `
    <svg viewBox="0 0 200 200" [attr.width]="tamanho()" [attr.height]="tamanho()" [attr.role]="interativa() ? 'group' : 'img'" [attr.aria-label]="descricao()">
      <circle cx="100" cy="100" r="88" class="aro" />
      @for (f of fatias(); track f.id) {
        @if (interativa() && f.nome) {
          <path [attr.d]="f.d" class="fatia dona" [class.atual]="f.atual" [class.desligada]="f.desligada" [class.problema]="f.problema" [class.escolhida]="escolhida() === f.id" [style.--luz]="f.luz + '%'" tabindex="0" role="button" [attr.aria-label]="f.nome" (click)="escolher.emit(f.id)" (keydown.enter)="escolher.emit(f.id)" (mouseenter)="apontar.emit(f.id)" (mouseleave)="apontar.emit('')">
            <title>{{ f.nome }}</title>
          </path>
        } @else {
          <path [attr.d]="f.d" class="fatia" [class.dona]="f.nome" [class.atual]="f.atual" [class.desligada]="f.desligada" [class.problema]="f.problema" [style.--luz]="f.luz + '%'" />
        }
        @if (f.achou) {
          <circle [attr.cx]="f.cx" [attr.cy]="f.cy" r="5.5" class="cadeira" />
        }
      }
      <circle cx="100" cy="100" r="23" class="miolo" />
      @if (tamanho() >= 120) {
        <!-- A rosa do centro, como na távola de Winchester. -->
        <g class="rosa">
          @for (p of petalas; track p) {
            <ellipse cx="100" cy="89.5" rx="6.4" ry="7.4" [attr.transform]="'rotate(' + p + ' 100 100)'" />
          }
          <circle cx="100" cy="100" r="5" class="botao" />
        </g>
      } @else {
        <circle cx="100" cy="100" r="10" class="botao" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
    }
    .aro {
      fill: none;
      stroke: var(--rebite);
      stroke-width: 2.5;
    }
    .fatia {
      fill: var(--chapa);
      transition: fill 600ms ease;
    }
    .dona {
      fill: color-mix(in srgb, var(--marfim) var(--luz), var(--rebite));
    }
    .dona.desligada {
      fill: var(--chapa-2);
    }
    .dona.problema {
      fill: color-mix(in srgb, var(--erro) 55%, var(--chapa));
    }
    .dona.atual {
      fill: var(--celeste);
    }
    .parada .dona:not(.problema) {
      fill: var(--chapa-2);
    }
    [role='button'] {
      cursor: pointer;
      outline: none;
      stroke: transparent;
      stroke-width: 2.5;
      &:hover,
      &:focus-visible,
      &.escolhida {
        stroke: var(--celeste);
      }
    }
    .cadeira {
      fill: var(--celeste);
      stroke: var(--elmo);
      stroke-width: 2;
    }
    .miolo {
      fill: var(--elmo);
      stroke: var(--rebite);
      stroke-width: 2.5;
    }
    .rosa ellipse {
      fill: var(--rebite);
    }
    .botao {
      fill: var(--malha);
    }
  `,
})
export class TavolaComponent {
  readonly buscas = input.required<readonly BuscaMonitor[]>();
  readonly atualId = input('');
  readonly checando = input(false);
  /** Ids de busca com achado que ele ainda não viu. */
  readonly comAchado = input<ReadonlySet<string>>(new Set());
  readonly agora = input(Date.now());
  readonly tamanho = input(200);
  /** Nada está sendo olhado (pausado, bloqueado, jogo fechado): a mesa inteira fica em aço. */
  readonly parada = input(false);
  readonly interativa = input(false);
  readonly escolhida = input('');
  readonly escolher = output<string>();
  readonly apontar = output<string>();

  protected readonly petalas = [0, 72, 144, 216, 288];

  protected readonly fatias = computed<Fatia[]>(() => {
    const b = this.buscas();
    const n = Math.max(FATIAS_MIN, b.length);
    // Poucas buscas: espalhadas pela mesa, em vez de amontoadas no alto.
    const passo = b.length ? Math.max(1, Math.floor(n / b.length)) : 1;
    const dono = new Map(b.map((x, i) => [(i * passo) % n, x]));
    return Array.from({ length: n }, (_, i) => {
      const x = dono.get(i);
      const meio = (i * 360) / n;
      const [cx, cy] = ponto(meio, R_CADEIRA);
      const idade = x?.ultima ? this.agora() - x.ultima : APAGA_MS;
      return {
        id: x?.id ?? 'vaga-' + i,
        nome: x?.nome ?? '',
        d: setor(meio - 180 / n + FOLGA_GRAUS / 2, meio + 180 / n - FOLGA_GRAUS / 2),
        cx,
        cy,
        luz: Math.round(88 * Math.max(0, 1 - idade / APAGA_MS)),
        atual: !!x && this.checando() && x.id === this.atualId(),
        desligada: !!x && !x.ativa,
        problema: !!x?.problema,
        achou: !!x && this.comAchado().has(x.id),
      };
    });
  });

  protected readonly descricao = computed(() => {
    const n = this.buscas().filter((b) => b.ativa).length;
    return n === 1 ? 'Mesa com uma busca' : `Mesa com ${n} buscas`;
  });
}
