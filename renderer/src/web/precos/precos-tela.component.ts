import { ChangeDetectionStrategy, Component, OnDestroy, computed, signal } from '@angular/core';
import { bridge, type LeituraPrecos } from '../background/bridge';

type Bloco = LeituraPrecos['blocos'][number];

const AVISO: Record<Exclude<LeituraPrecos['estado'], 'ok'>, [string, string]> = {
  'sem-ritual': ['Could not find the ritual window', 'Open Favours, move the mouse off the items and press again'],
  'sem-bau': ['Could not find the stash or inventory', 'Open one of them, move the mouse off the items and press again'],
  'sem-foto': ['Could not see the screen', 'The game needs to be in borderless window mode'],
  mouse: ['Move the mouse off the item', 'Its tooltip covers the slots. Press again'],
  nada: ['No priced currency here', 'For gear, use the price check'],
  'sem-preco': ['poe.ninja did not answer', 'Press again in a moment'],
};

// O preço em cima de cada item. A janela cobre o jogo inteiro e tudo se mede em `vh`, porque a leitura vem em frações da altura. A faixa
// de cada bloco fica num vão do jogo: acima da Favours, embaixo do baú e embaixo do inventário.
@Component({
  selector: 'app-precos-tela',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (l of leituras(); track l) {
      <div class="leitura">
        @if (aviso(); as a) {
          <header class="aviso">
            <strong>{{ a[0] }}</strong>
            <span>{{ a[1] }}</span>
          </header>
        }
        @for (b of blocos(); track b.qual) {
          @if (b.titulo) {
            <header [class]="b.qual">
              <strong>{{ b.titulo }}</strong>
              @for (s of b.sub; track $index) {
                <span>{{ s }}</span>
              }
            </header>
          }
          @for (k of b.casas; track $index) {
            <div class="casa" [class.pega]="k.pega" [style.left.vh]="k.x * 100" [style.top.vh]="k.y * 100" [style.width.vh]="k.w * 100" [style.height.vh]="k.h * 100">
              <span class="preco" [class.duvida]="k.duvida">{{ k.duvida ? '?' : k.preco }}</span>
            </div>
          }
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
    }
    /* Só opacidade: a etiqueta já nasce no lugar certo. */
    .leitura {
      animation: aparece 180ms ease both;
    }
    @keyframes aparece {
      from {
        opacity: 0;
      }
    }
    header {
      position: absolute;
      transform: translateX(-50%);
      width: max-content;
      max-width: 58vh;
      padding: 0.45vh 1.4vh;
      background: var(--elmo);
      border: 1px solid var(--rebite);
      border-radius: var(--raio-card);
      text-align: center;
    }
    /* O meio da Favours, do baú e do inventário, como em GRADES (telas.cjs). */
    .ritual,
    .aviso {
      top: 5.5vh;
      left: calc(50vw - 31.1vh);
    }
    .aviso {
      left: 50vw;
    }
    .bau {
      top: 74.2vh;
      left: 30.8vh;
    }
    .inventario {
      top: 80.2vh;
      left: calc(100vw - 25vh);
      max-width: 46vh;
    }
    strong {
      display: block;
      color: var(--marfim);
      font-size: 1.65vh;
      font-weight: 600;
      line-height: 1.25;
    }
    /* A dica do ritual cresce para cima, sem tapar o título da Favours, e se lê de relance. */
    .ritual {
      top: auto;
      bottom: 88.2vh;
    }
    .ritual strong {
      font-size: 2.2vh;
    }
    header span {
      display: block;
      color: var(--malha);
      font-size: 1.3vh;
      line-height: 1.3;
    }
    .casa {
      position: absolute;
    }
    .casa.pega {
      outline: 2px solid var(--marfim);
      outline-offset: -2px;
      border-radius: var(--raio-controle);
    }
    .preco {
      position: absolute;
      bottom: 0;
      left: 50%;
      transform: translateX(-50%);
      padding: 0 0.4vh;
      background: var(--elmo);
      color: var(--marfim);
      border-radius: var(--raio-controle);
      font-size: 1.4vh;
      font-weight: 600;
      line-height: 1.35;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .pega .preco {
      background: var(--marfim);
      color: var(--elmo);
    }
    .preco.duvida {
      color: var(--malha);
    }
  `,
})
export class PrecosTelaComponent implements OnDestroy {
  private readonly leitura = signal<LeituraPrecos | null>(null);
  private readonly desligar = bridge.precos.onLeitura((l) => this.leitura.set(l));

  /** Lista de uma só: leitura nova refaz os elementos, e a entrada suave roda de novo. */
  protected readonly leituras = computed(() => (this.leitura() ? [this.leitura()] : []));
  protected readonly aviso = computed((): [string, string] | null => {
    const e = this.leitura()?.estado;
    return e && e !== 'ok' ? AVISO[e] : null;
  });
  protected readonly blocos = computed((): Bloco[] => this.leitura()?.blocos ?? []);

  constructor() {
    document.body.classList.add('hud-mode');
  }

  ngOnDestroy(): void {
    this.desligar();
  }
}
