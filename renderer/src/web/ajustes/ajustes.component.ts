import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnDestroy } from '@angular/core';
import { AmbienteService, NOME_TECLA } from '../background/ambiente.service';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import type { AppConfig } from '../background/models';
import { lerNumero } from '../monitor/adicionar-item';
import { HotkeyFieldComponent } from '../ui/hotkey-field.component';
import { SelectComponent } from '../ui/select.component';

@Component({
  selector: 'app-ajustes',
  imports: [HotkeyFieldComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ajustes.component.html',
  styleUrl: './ajustes.component.scss',
})
export class AjustesComponent implements OnDestroy {
  protected readonly servico = inject(ConfigService);
  protected readonly cfg = this.servico.config;
  private readonly ambiente = inject(AmbienteService);

  protected readonly teclas: { acao: keyof AppConfig['hotkeys']; nome: string; diz: string }[] = [
    { acao: 'priceCheck', nome: NOME_TECLA.priceCheck, diz: 'With the mouse over an item. Press again, Esc or click outside to close.' },
    { acao: 'regexMenu', nome: NOME_TECLA.regexMenu, diz: 'Opens your saved searches. Pick one with the number keys and it is pasted into the game.' },
    { acao: 'templo', nome: NOME_TECLA.templo, diz: 'With the Temple Console open: reads the screen once and tells you where each card goes and what to do with each medallion. Press again to read it again; Esc closes.' },
    { acao: 'ritual', nome: NOME_TECLA.ritual, diz: 'With the Favours window open and the mouse off the items: prices the Omens, currency and uniques, and suggests what to do: take, defer, reroll or offer to the King. Press again after each step.' },
    { acao: 'moedas', nome: NOME_TECLA.moedas, diz: 'With the stash or inventory open and the mouse off the items: prices your currency and adds up the stacks. The minimum is set further down, under Currency. Press again when you change tabs; Esc closes.' },
    { acao: 'openApp', nome: NOME_TECLA.openApp, diz: 'Opens this window over the game. Esc takes you back.' },
  ];
  protected readonly presas = computed(() => new Set(this.ambiente.conflitos().map((c) => c.acao)));

  protected readonly objetivos = [
    { value: 'farm', label: 'Regular farm' },
    { value: 'atziri', label: 'Reach Atziri' },
  ];
  protected readonly arvores = [
    { value: 'incompleta', label: 'Incomplete (rooms up to III)' },
    { value: 'completa', label: 'Complete (rooms up to IV)' },
  ];
  protected readonly venda = [
    { value: 'available', label: 'Everything you can buy now' },
    { value: 'securable', label: 'Instant Buyout only' },
    { value: 'any', label: 'Everyone, even offline' },
  ];
  protected readonly ligas = signal<{ value: string; label: string }[]>([{ value: '', label: 'Automatic' }]);
  protected readonly versao = signal('');
  protected readonly movendo = signal(false);

  constructor() {
    void bridge.app.versao().then((v) => this.versao.set(v));
    void bridge.price.leagues().then((r) => {
      if (!r.ok) return;
      this.ligas.set([{ value: '', label: `Automatic (${r.data.suggested})` }, ...r.data.list.map((l) => ({ value: l.id, label: l.text }))]);
    });
  }

  ngOnDestroy(): void {
    if (this.movendo()) void bridge.monitor.mover(false);
  }

  protected mudar<K extends Exclude<keyof AppConfig, 'version'>>(secao: K, valores: Partial<AppConfig[K]>): void {
    this.servico.patch(secao, valores);
  }

  protected ouvir(): void {
    void bridge.monitor.testar();
  }

  protected async mover(): Promise<void> {
    this.movendo.set(await bridge.monitor.mover(!this.movendo()));
  }

  protected lugarPadrao(): void {
    void bridge.monitor.lugarPadrao();
  }

  protected abrirDados(): void {
    void bridge.files.openData();
  }

  protected abrir(url: string): void {
    void bridge.files.openExternal(url);
  }

  /** O campo aceita ponto ou vírgula. Texto que não é número volta ao que estava. */
  protected mudarMoeda(qual: keyof AppConfig['moedas'], campo: HTMLInputElement): void {
    const v = lerNumero(campo.value);
    if (v !== null && v >= 0) this.mudar('moedas', { [qual]: v });
    campo.value = String(this.cfg().moedas[qual]);
  }

  protected pct(v: number): string {
    return Math.round(v * 100) + '%';
  }
}
