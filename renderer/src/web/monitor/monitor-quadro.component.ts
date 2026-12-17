import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { bridge } from '../background/bridge';
import type { Achado, AvisoAchado, ResumoMonitor } from '../background/models';
import { IconComponent } from '../ui/icon.component';
import { tocarAchado } from './som';
import { TavolaComponent } from './tavola.component';
import { faz, frase, preco } from './texto-monitor';

// O cartão aberto vira selo depois disto, para não ficar em cima do jogo. O selo não some até ele olhar.
const CARTAO_MS = 60_000;
/** O cartão aparece debaixo do mouse: o clique que já vinha era para o jogo. */
const CLIQUE_PERDIDO_MS = 700;
const LINHAS = 3;

// O quadro do lado esquerdo do jogo. Parado, é uma roda e duas linhas, e o mouse passa por ele.
@Component({
  selector: 'app-monitor-quadro',
  imports: [TavolaComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './monitor-quadro.component.html',
  styleUrl: './monitor-quadro.component.scss',
})
export class MonitorQuadroComponent implements AfterViewInit, OnDestroy {
  private host = inject(ElementRef<HTMLElement>);
  protected readonly resumo = signal<ResumoMonitor | null>(null);
  protected readonly agora = signal(Date.now());
  /** Achados que ele ainda não viu, do mais novo para o mais antigo. */
  protected readonly novos = signal<Achado[]>([]);
  protected readonly jaEstavam = signal(false);
  protected readonly aberto = signal(false);
  protected readonly movendo = signal(false);
  protected readonly armado = signal(false);
  private readonly perto = signal(false);
  private abertoEm = 0;
  private mouseDentro = false;
  private readonly desligar: (() => void)[] = [];
  private ro: ResizeObserver | null = null;

  // O que o site já não tem, ou que encareceu, sai do aviso.
  protected readonly vivos = computed(() => {
    const atuais = new Map((this.resumo()?.achados ?? []).map((a) => [a.chave, a]));
    return this.novos()
      .map((a) => (a.exemplo ? a : atuais.get(a.chave)))
      .filter((a): a is Achado => !!a && !a.saiuEm && !a.encareceu);
  });
  protected readonly mostrados = computed(() => this.vivos().slice(0, LINHAS));
  protected readonly escondidos = computed(() => this.vivos().length - this.mostrados().length);
  protected readonly comAchado = computed(() => new Set(this.vivos().map((a) => a.buscaId)));
  protected readonly frase = computed(() => {
    const r = this.resumo();
    return r ? frase(r, this.agora()) : { titulo: 'Procurando', detalhe: '', tom: 'anda' as const };
  });
  protected readonly parada = computed(() => this.frase().tom !== 'anda');
  // Só enquanto procura: achado e "mudar de lugar" ficam inteiros mesmo com o mouse em cima.
  protected readonly apagado = computed(() => this.perto() && !this.vivos().length && !this.movendo());
  protected readonly cartao = computed(() => this.aberto() && this.vivos().length > 0);

  protected readonly preco = preco;

  constructor() {
    document.body.classList.add('hud-mode');
    this.desligar.push(
      bridge.monitor.onResumo((r) => this.resumo.set(r)),
      bridge.monitor.onAchado((a) => this.chegou(a)),
      bridge.monitor.onMovendo((sim) => this.movendo.set(sim)),
      bridge.monitor.onPerto((sim) => this.perto.set(sim)),
    );
    const t = setInterval(() => this.bater(), 1000);
    this.desligar.push(() => clearInterval(t));
    // Só há o que clicar quando há achado: no resto do tempo o clique é do jogo.
    effect(() => bridge.monitor.mouse(this.vivos().length > 0));
  }

  ngAfterViewInit(): void {
    const el = this.host.nativeElement as HTMLElement;
    this.ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) bridge.monitor.tamanho(Math.ceil(r.width), Math.ceil(r.height));
    });
    this.ro.observe(el);
  }

  ngOnDestroy(): void {
    this.ro?.disconnect();
    for (const f of this.desligar) f();
  }

  private chegou(a: AvisoAchado): void {
    const chaves = new Set(a.itens.map((i) => i.chave));
    this.novos.update((l) => [...a.itens, ...l.filter((x) => !chaves.has(x.chave))].slice(0, 30));
    this.jaEstavam.set(a.jaEstavam);
    this.abrir();
    if (a.som.ligado && a.som.volume > 0) void tocarAchado(a.som.volume).catch(() => undefined);
  }

  private abrir(): void {
    this.abertoEm = Date.now();
    this.aberto.set(true);
    this.armado.set(false);
    setTimeout(() => this.armado.set(true), CLIQUE_PERDIDO_MS);
  }

  private bater(): void {
    this.agora.set(Date.now());
    if (this.aberto() && !this.mouseDentro && Date.now() - this.abertoEm > CARTAO_MS) this.aberto.set(false);
  }

  protected mouse(dentro: boolean): void {
    this.mouseDentro = dentro;
    // Olhou e saiu: o tempo do cartão recomeça.
    if (!dentro) this.abertoEm = Date.now();
  }

  protected quando(a: Achado): string {
    const t = Date.parse(a.desde);
    return Number.isFinite(t) ? faz(this.agora() - t) : '';
  }

  protected abrirNoSite(a: Achado): void {
    if (!this.armado() || a.exemplo) return this.dispensar(a);
    void bridge.monitor.abrirAchado(a.chave);
    this.dispensar(a);
  }

  protected dispensar(a: Achado): void {
    this.novos.update((l) => l.filter((x) => x.chave !== a.chave));
  }

  protected dispensarTodos(): void {
    this.novos.set([]);
    this.aberto.set(false);
  }

  protected verNoApp(): void {
    bridge.monitor.abrirApp();
    this.dispensarTodos();
  }

  protected reabrir(): void {
    if (this.vivos().length) this.abrir();
  }

  protected arrastar(e: MouseEvent): void {
    if (!this.movendo() || e.button !== 0) return;
    const soltou = () => {
      window.removeEventListener('mouseup', soltou, true);
      bridge.monitor.arrastar(false);
    };
    window.addEventListener('mouseup', soltou, true);
    bridge.monitor.arrastar(true);
  }
}
