import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnDestroy } from '@angular/core';
import { AmbienteService, NOME_TECLA } from '../background/ambiente.service';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import type { AppConfig } from '../background/models';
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
    { acao: 'priceCheck', nome: NOME_TECLA.priceCheck, diz: 'Com o mouse em cima do item. Aperte de novo, Esc ou clique fora para fechar.' },
    { acao: 'regexMenu', nome: NOME_TECLA.regexMenu, diz: 'Abre o menu das buscas salvas. Escolha com os números e ela é colada no jogo.' },
    { acao: 'templo', nome: NOME_TECLA.templo, diz: 'Com o Temple Console aberto: lê a tela uma vez e diz onde pôr cada carta e o que fazer com cada medalhão. Aperte de novo para ler outra vez; Esc fecha.' },
    { acao: 'openApp', nome: NOME_TECLA.openApp, diz: 'Abre esta janela por cima do jogo. Esc volta para ele.' },
  ];
  protected readonly presas = computed(() => new Set(this.ambiente.conflitos().map((c) => c.acao)));

  protected readonly objetivos = [
    { value: 'farm', label: 'Farm normal' },
    { value: 'atziri', label: 'Chegar na Atziri' },
  ];
  protected readonly venda = [
    { value: 'available', label: 'Todos que dá para comprar agora' },
    { value: 'securable', label: 'Só Instant Buyout' },
    { value: 'any', label: 'Todos, até de quem está fora' },
  ];
  protected readonly ligas = signal<{ value: string; label: string }[]>([{ value: '', label: 'Automática' }]);
  protected readonly versao = signal('');
  protected readonly movendo = signal(false);

  constructor() {
    void bridge.app.versao().then((v) => this.versao.set(v));
    void bridge.price.leagues().then((r) => {
      if (!r.ok) return;
      this.ligas.set([{ value: '', label: `Automática (${r.data.suggested})` }, ...r.data.list.map((l) => ({ value: l.id, label: l.text }))]);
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

  protected pct(v: number): string {
    return Math.round(v * 100) + '%';
  }
}
