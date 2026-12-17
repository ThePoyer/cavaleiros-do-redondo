import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { bridge } from '../background/bridge';
import { IconComponent } from '../ui/icon.component';
import { AnunciosListaComponent } from './anuncios-lista.component';
import { ItemFiltersComponent } from './filters/item-filters.component';
import { GamePipe } from './game-text.service';
import { ModsListaComponent } from './mods-lista.component';
import { PrecoQuadroComponent } from './preco-quadro.component';
import { PriceCheckState } from './price-check.state';
import { PriceService } from './trade/price.service';
import { TrocaComponent } from './troca.component';

// A janela de preço. Só pergunta ao site quando ele aperta a tecla ou um botão de busca.
@Component({
  selector: 'app-price-check',
  imports: [IconComponent, GamePipe, PrecoQuadroComponent, ModsListaComponent, AnunciosListaComponent, ItemFiltersComponent, TrocaComponent],
  providers: [PriceCheckState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './price-check.component.html',
  styleUrl: './price-check.component.scss',
})
export class PriceCheckComponent implements AfterViewInit, OnDestroy {
  private host = inject(ElementRef<HTMLElement>);
  protected state = inject(PriceCheckState);
  protected svc = inject(PriceService);
  private unsub: (() => void) | null = null;
  private ro: ResizeObserver | null = null;
  /** Tecla apertada sem item embaixo do mouse. */
  protected readonly semItem = signal(false);
  // Check waiting to be shown: it shows as soon as the item is read (filters on screen, offers still loading).
  private readonly waiting = signal(0);

  protected readonly titulo = computed(() => {
    const p = this.state.plan();
    const it = this.state.item();
    if (p && p.mode !== 'search') return p.title;
    if (!it) return '';
    return it.name || it.base;
  });
  protected readonly base = computed(() => {
    const it = this.state.item();
    return it && it.name && it.base && it.base !== it.name ? it.base : '';
  });
  protected readonly raridade = computed(() => 'r-' + (this.state.item()?.rarity || 'normal').toLowerCase());

  constructor() {
    document.body.classList.add('hud-mode');
    this.unsub = bridge.price.onShow((p) => {
      if (p.maxHeight) (this.host.nativeElement as HTMLElement).style.setProperty('--altura-max', `${p.maxHeight}px`);
      this.semItem.set(p.notice);
      this.waiting.set(p.token);
      if (!p.notice) void this.state.start(p.text);
    });
    effect(() => {
      const token = this.waiting();
      if (!token || (!this.semItem() && !this.state.plan() && !this.state.problem())) return;
      this.waiting.set(0);
      this.reveal(token);
    });
    // Warm-up so the first check does not wait for the network; a failure here is reported again by the check itself.
    void this.svc.prepare().catch(() => null);
  }

  ngAfterViewInit(): void {
    this.ro = new ResizeObserver(() => this.sendSize());
    this.ro.observe(this.host.nativeElement as HTMLElement);
  }

  private sendSize(): void {
    const el = (this.host.nativeElement as HTMLElement).querySelector('.janela') as HTMLElement | null;
    if (el) bridge.price.size(Math.ceil(el.getBoundingClientRect().height) + 2);
  }

  // Timers, not animation frames: the window is still hidden and hidden pages skip frames. The second one runs after the
  // change detection that draws the item and the loading rows, so the size sent is about the final one.
  private reveal(token: number): void {
    setTimeout(() =>
      setTimeout(() => {
        this.sendSize();
        bridge.price.ready(token);
      }),
    );
  }

  ngOnDestroy(): void {
    this.unsub?.();
    this.ro?.disconnect();
  }

  @HostListener('document:keydown.escape')
  protected close(): void {
    bridge.price.close();
  }

  protected togglePin(): void {
    this.state.pinned.update((v) => !v);
    bridge.price.pin(this.state.pinned());
  }

  // Arrastar pelo cabeçalho. Um clique sem mover continua sendo um clique.
  protected barDown(e: MouseEvent): void {
    if (e.button !== 0 || (e.target as HTMLElement | null)?.closest('button')) return;
    const onUp = () => {
      window.removeEventListener('mouseup', onUp, true);
      bridge.price.dragEnd();
    };
    window.addEventListener('mouseup', onUp, true);
    bridge.price.dragStart();
  }
}
