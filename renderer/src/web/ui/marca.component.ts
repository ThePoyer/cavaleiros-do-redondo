import { ChangeDetectionStrategy, Component, input } from '@angular/core';

// O símbolo do app: o rastro da última passada do radar. É a versão de tamanho pequeno (até 32 px), a mesma do ícone da bandeja; os traços
// saem de build/icone.py. O trecho mais novo acende enquanto o radar está rodando.
@Component({
  selector: 'app-marca',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 256 256" [attr.width]="tamanho()" [attr.height]="tamanho()" aria-hidden="true">
      <path class="rastro" d="M238.32 163.85A116 116 0 0 1 96.03 239.51L105.95 204.90A80 80 0 0 0 204.08 152.72ZM57.29 212.26A110 110 0 0 1 32.74 73.00L51.79 84.00A88 88 0 0 0 71.43 195.41Z" />
      <circle class="rastro" cx="128" cy="128" r="32" />
      <path class="novo" [class.aceso]="aceso()" d="M128.00 6.00A122 122 0 0 1 249.33 115.25L193.64 121.10A66 66 0 0 0 128.00 62.00Z" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
    }
    .rastro {
      fill: var(--marfim);
    }
    .novo {
      fill: var(--malha);
      transition: fill 600ms ease;
      &.aceso {
        fill: var(--celeste);
      }
    }
  `,
})
export class MarcaComponent {
  readonly tamanho = input(24);
  readonly aceso = input(false);
}
