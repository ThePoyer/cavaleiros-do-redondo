import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import type { BuscaMonitor } from '../background/models';

const CENTRO = 100;
const R_FORA = 88;
const R_DENTRO = 76;
/** Em tamanho de ícone a faixa engorda, ou some. */
const R_DENTRO_PEQUENO = 62;
/** O achado fica em cima da borda do visor. */
const R_ACHADO = 82;
// O visor nunca parece quebrado: com poucas buscas, os outros trechos ficam apagados, sem dono.
const TRECHOS_MIN = 12;
const FOLGA_GRAUS = 3;
/** Tempo para o eco da última passada apagar. */
const APAGA_MS = 10 * 60 * 1000;

interface Trecho {
  id: string;
  nome: string;
  graus: number;
  d: string;
  /** A fatia inteira, do miolo à borda: é onde o clique pega. */
  alvo: string;
  achado: string;
  /** 0 a 100: quanto de claro. */
  luz: number;
  atual: boolean;
  desligada: boolean;
  problema: boolean;
  achou: boolean;
}

const f = (n: number) => n.toFixed(2);
const ponto = (graus: number, r: number): [number, number] => {
  const a = ((graus - 90) * Math.PI) / 180;
  return [CENTRO + r * Math.cos(a), CENTRO + r * Math.sin(a)];
};

function setor(de: number, ate: number, fora: number, dentro: number): string {
  const [x1, y1] = ponto(de, fora);
  const [x2, y2] = ponto(ate, fora);
  const [x3, y3] = ponto(ate, dentro);
  const [x4, y4] = ponto(de, dentro);
  return `M${f(x1)} ${f(y1)}A${fora} ${fora} 0 0 1 ${f(x2)} ${f(y2)}L${f(x3)} ${f(y3)}A${dentro} ${dentro} 0 0 0 ${f(x4)} ${f(y4)}Z`;
}

// O radar: cada busca é um trecho da borda. O feixe vai até a que está sendo olhada, e o trecho olhado acende e apaga conforme envelhece:
// dá para ver a ronda andando sem ler nada. O feixe só se mexe quando há busca nova sendo olhada, nunca gira de enfeite. Losango = achado.
@Component({
  selector: 'app-radar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.parada]': 'parada()' },
  template: `
    <svg viewBox="0 0 200 200" [attr.width]="tamanho()" [attr.height]="tamanho()" [attr.role]="interativa() ? 'group' : 'img'" [attr.aria-label]="descricao()">
      <circle cx="100" cy="100" r="96" class="visor" [class.fino]="grande()" />
      @if (grande()) {
        <circle cx="100" cy="100" r="50" class="anel" />
        <circle cx="100" cy="100" r="25" class="anel" />
      }
      <g class="feixe" [style.transform]="'rotate(' + giro() + 'deg)'">
        @for (r of rastro; track r.d) {
          <path [attr.d]="r.d" [style.opacity]="r.o" />
        }
        <line x1="100" y1="100" x2="100" y2="24" />
      </g>
      @for (t of trechos(); track t.id) {
        <path [attr.d]="t.d" class="trecho" [class.dona]="t.nome" [class.atual]="t.atual" [class.desligada]="t.desligada" [class.problema]="t.problema" [class.escolhida]="!!t.nome && escolhida() === t.id" [style.--luz]="t.luz + '%'" />
        @if (interativa() && t.nome) {
          <path [attr.d]="t.alvo" class="alvo" tabindex="0" role="button" [attr.aria-label]="t.nome" (click)="escolher.emit(t.id)" (keydown.enter)="escolher.emit(t.id)">
            <title>{{ t.nome }}</title>
          </path>
        }
      }
      @for (t of trechos(); track t.id) {
        @if (t.achou) {
          <path [attr.d]="t.achado" class="achado" />
        }
      }
      <circle cx="100" cy="100" [attr.r]="grande() ? 4 : 11" class="centro" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
    }
    .visor {
      fill: var(--elmo);
      stroke: var(--rebite);
      stroke-width: 6;
      &.fino {
        stroke-width: 1.5;
      }
    }
    .anel {
      fill: none;
      stroke: var(--rebite-2);
      stroke-width: 1.5;
    }
    .feixe {
      transform-origin: 100px 100px;
      transition:
        transform 1100ms var(--passa),
        opacity 600ms ease;
      path {
        fill: var(--celeste);
      }
      line {
        stroke: var(--celeste);
        stroke-width: 2;
        stroke-linecap: round;
      }
    }
    .trecho {
      fill: var(--chapa-2);
      transition: fill 900ms ease;
    }
    .dona {
      fill: color-mix(in srgb, var(--marfim) var(--luz), var(--rebite));
    }
    .dona.desligada {
      fill: var(--chapa-2);
    }
    .dona.problema {
      fill: color-mix(in srgb, var(--erro) 60%, var(--chapa));
    }
    .dona.atual {
      fill: var(--celeste);
      transition-duration: 300ms;
    }
    .escolhida {
      stroke: var(--celeste);
      stroke-width: 2.5;
    }
    :host(.parada) .feixe {
      opacity: 0;
    }
    :host(.parada) .dona:not(.problema):not(.desligada) {
      fill: var(--rebite);
    }
    .alvo {
      fill: transparent;
      cursor: pointer;
      outline: none;
      transition: fill 220ms ease;
      &:hover {
        fill: color-mix(in srgb, var(--marfim) 6%, transparent);
      }
      &:focus-visible {
        stroke: var(--celeste);
        stroke-width: 2.5;
      }
    }
    .achado {
      fill: var(--celeste-claro);
      stroke: var(--elmo);
      stroke-width: 5;
      paint-order: stroke;
      pointer-events: none;
      animation: surge 420ms var(--saida);
    }
    @keyframes surge {
      from {
        opacity: 0;
      }
    }
    .centro {
      fill: var(--malha);
    }
  `,
})
export class RadarComponent {
  readonly buscas = input.required<readonly BuscaMonitor[]>();
  readonly atualId = input('');
  readonly checando = input(false);
  /** Ids de busca com achado que ele ainda não viu. */
  readonly comAchado = input<ReadonlySet<string>>(new Set());
  readonly agora = input(Date.now());
  readonly tamanho = input(200);
  /** Nada está sendo olhado (pausado, bloqueado, jogo fechado): o visor inteiro apaga. */
  readonly parada = input(false);
  readonly interativa = input(false);
  readonly escolhida = input('');
  readonly escolher = output<string>();

  protected readonly grande = computed(() => this.tamanho() >= 120);
  /** O rastro atrás do feixe: três fatias, da mais clara à mais apagada. */
  protected readonly rastro = [0.2, 0.11, 0.05].map((o, i) => ({ o, d: `M100 100L${ponto(-16 * i, 76).map(f).join(' ')}A76 76 0 0 0 ${ponto(-16 * (i + 1), 76).map(f).join(' ')}Z` }));
  protected readonly giro = signal(0);

  protected readonly trechos = computed<Trecho[]>(() => {
    const b = this.buscas();
    const n = Math.max(TRECHOS_MIN, b.length);
    // Poucas buscas: espalhadas em volta, em vez de amontoadas no alto.
    const passo = b.length ? Math.max(1, Math.floor(n / b.length)) : 1;
    const dono = new Map(b.map((x, i) => [(i * passo) % n, x]));
    const dentro = this.grande() ? R_DENTRO : R_DENTRO_PEQUENO;
    const lado = this.grande() ? 9 : 22;
    return Array.from({ length: n }, (_, i) => {
      const x = dono.get(i);
      const meio = (i * 360) / n;
      const de = meio - 180 / n + FOLGA_GRAUS / 2;
      const ate = meio + 180 / n - FOLGA_GRAUS / 2;
      const [cx, cy] = ponto(meio, R_ACHADO);
      const idade = x?.ultima ? this.agora() - x.ultima : APAGA_MS;
      return {
        id: x?.id ?? 'vaga-' + i,
        nome: x?.nome ?? '',
        graus: meio,
        d: setor(de, ate, R_FORA, dentro),
        alvo: setor(de, ate, 94, 14),
        achado: `M${f(cx)} ${f(cy - lado)}l${lado} ${lado}l${-lado} ${lado}l${-lado} ${-lado}Z`,
        luz: Math.round(85 * Math.max(0, 1 - idade / APAGA_MS)),
        atual: !!x && this.checando() && x.id === this.atualId(),
        desligada: !!x && !x.ativa,
        problema: !!x?.problema,
        achou: !!x && this.comAchado().has(x.id),
      };
    });
  });

  private readonly destino = computed(() => this.trechos().find((t) => t.nome && t.id === this.atualId())?.graus ?? null);

  constructor() {
    // Sempre para a frente, pelo caminho que o ponteiro de um radar faria: nunca volta atrás.
    effect(() => {
      const alvo = this.destino();
      if (alvo === null) return;
      const de = untracked(this.giro);
      this.giro.set(de + ((((alvo - de) % 360) + 360) % 360));
    });
  }

  protected readonly descricao = computed(() => {
    const n = this.buscas().filter((b) => b.ativa).length;
    return n === 1 ? 'Radar with one search' : `Radar with ${n} searches`;
  });
}
