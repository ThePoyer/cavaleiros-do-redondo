import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';

export interface Sugestao {
  rotulo: string;
  detalhe?: string;
  /** Explica o mod embaixo do nome, quando o nome sozinho confunde. */
  dica?: string;
  /** O certo entre parecidos: ganha cor e a etiqueta "use this one". */
  usar?: boolean;
  valor: unknown;
}

let proximo = 0;

// Campo que sugere enquanto digita (combobox com lista). Setas andam, Enter escolhe, Esc limpa.
@Component({
  selector: 'app-sugestao',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <input
      #campo
      type="text"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      [id]="campoId()"
      [attr.aria-labelledby]="rotuloId() || null"
      [attr.aria-describedby]="descricaoId() || null"
      [attr.aria-expanded]="aberta()"
      [attr.aria-controls]="listaId"
      [attr.aria-activedescendant]="aberta() && opcoes().length ? listaId + '-' + ativa() : null"
      [placeholder]="placeholder()"
      [disabled]="desligado()"
      [value]="texto()"
      (input)="digitar($any($event.target).value)"
      (keydown)="tecla($event)"
      (focus)="foco.set(true)"
      (blur)="foco.set(false)"
    />
    @if (aberta()) {
      <ul class="lista" role="listbox" [id]="listaId">
        @for (o of opcoes(); track $index) {
          <li role="option" [id]="listaId + '-' + $index" [attr.aria-selected]="$index === ativa()" [class.ativa]="$index === ativa()" (mousedown)="$event.preventDefault(); pegar(o)" (mouseenter)="ativa.set($index)">
            <span class="r" [class.usar]="o.usar"
              >{{ o.rotulo }}
              @if (o.dica) {
                <small>{{ o.dica }}</small>
              }
            </span>
            @if (o.usar) {
              <span class="etiqueta">use this one</span>
            } @else if (o.detalhe) {
              <span class="d">{{ o.detalhe }}</span>
            }
          </li>
        } @empty {
          <li class="vazia">Nothing by that name. Try another word.</li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    input {
      width: 100%;
    }
    .lista {
      margin: 4px 0 0;
      padding: 4px;
      max-height: 232px;
      overflow-y: auto;
      overscroll-behavior: contain;
      list-style: none;
      border: 1px solid var(--rebite);
      border-radius: var(--raio-controle);
      background: var(--elmo);
    }
    li {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      padding: 8px 12px;
      border-radius: var(--raio-controle);
      cursor: pointer;
    }
    .ativa {
      background: var(--celeste-fundo);
      color: var(--marfim);
    }
    .r {
      min-width: 0;
    }
    .r small {
      display: block;
      color: var(--malha);
      font-size: var(--fs-sm);
    }
    .usar,
    .etiqueta {
      color: var(--certo);
    }
    .etiqueta {
      flex: none;
      font-size: var(--fs-sm);
      font-weight: 600;
    }
    .d {
      flex: none;
      color: var(--malha);
      font-size: var(--fs-sm);
    }
    .vazia {
      color: var(--malha);
      cursor: default;
    }
  `,
})
export class SugestaoComponent {
  readonly placeholder = input('');
  readonly rotuloId = input('');
  readonly descricaoId = input('');
  readonly campoId = input('');
  readonly desligado = input(false);
  readonly buscar = input.required<(consulta: string) => Sugestao[]>();
  readonly escolher = output<Sugestao>();

  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');
  protected readonly listaId = 'sugestao-' + ++proximo;
  protected readonly texto = signal('');
  protected readonly foco = signal(false);
  protected readonly ativa = signal(0);
  protected readonly opcoes = computed(() => (this.texto().trim().length >= 2 ? this.buscar()(this.texto()) : []));
  protected readonly aberta = computed(() => this.foco() && this.texto().trim().length >= 2);

  protected digitar(v: string): void {
    this.texto.set(v);
    this.ativa.set(0);
  }

  protected tecla(e: KeyboardEvent): void {
    const n = this.opcoes().length;
    if (e.key === 'ArrowDown' && n) {
      e.preventDefault();
      this.ativa.set((this.ativa() + 1) % n);
    } else if (e.key === 'ArrowUp' && n) {
      e.preventDefault();
      this.ativa.set((this.ativa() - 1 + n) % n);
    } else if (e.key === 'Enter') {
      // Enter aqui nunca envia a caixa: ou escolhe a sugestão, ou não faz nada.
      e.preventDefault();
      if (this.aberta() && n) this.pegar(this.opcoes()[this.ativa()]);
    } else if (e.key === 'Escape' && this.texto()) {
      // Primeiro Esc limpa o campo; o segundo fecha a caixa.
      e.preventDefault();
      this.limpar();
    }
  }

  protected pegar(o: Sugestao): void {
    this.escolher.emit(o);
    this.limpar();
    this.ativa.set(0);
  }

  // Limpa o campo na mão também: digitando rápido, o texto ia e voltava a vazio antes de a tela se atualizar, e o
  // valor antigo ficava no campo (visto em 15/12 com o Enter logo depois de digitar).
  private limpar(): void {
    this.texto.set('');
    this.campo().nativeElement.value = '';
  }
}
