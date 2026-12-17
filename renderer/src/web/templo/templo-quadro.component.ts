import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, inject, signal } from '@angular/core';
import { bridge, type CasaTemplo, type LeituraTemplo } from '../background/bridge';
import { FORA, MEDALHAO, nomeDaCarta, nomeDaSala, porque } from './nomes';

const PASSO_X = 16.8;
const PASSO_Y = 14.3;
const PONTA: Record<string, [number, number]> = { N: [1, -1], S: [-1, 1], L: [1, 1], O: [-1, -1] };

// O que a tecla do templo leu: o mapa virado como no jogo, as cartas e os medalhões pelo nome.
@Component({
  selector: 'app-templo-quadro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './templo-quadro.component.html',
  styleUrl: './templo-quadro.component.scss',
})
export class TemploQuadroComponent implements AfterViewInit, OnDestroy {
  private host = inject(ElementRef<HTMLElement>);
  protected readonly leitura = signal<LeituraTemplo | null>(null);
  protected readonly nomeDaSala = nomeDaSala;
  private readonly desligar = bridge.templo.onLeitura((l) => this.leitura.set(l));
  private ro: ResizeObserver | null = null;

  protected readonly casas = computed(() =>
    (this.leitura()?.casas ?? []).map((c) => ({
      ...c,
      x: 150 + (c.c - c.l) * PASSO_X,
      y: 130 + (c.c + c.l - 8) * PASSO_Y,
      pontas: c.tipo === 'vazia' ? [] : c.portas.map((p) => ({ x: (PONTA[p][0] * PASSO_X) / 2, y: (PONTA[p][1] * PASSO_Y) / 2 })),
    })),
  );
  protected readonly cartas = computed(() =>
    (this.leitura()?.cartas ?? []).map((c) => ({ ...c, nome: c.tipo === 'path' ? 'Path' : nomeDaCarta(c.sala), outro: c.tipo !== 'path' && nomeDaCarta(c.sala) !== nomeDaSala(c.sala) ? nomeDaSala(c.sala) : '', pontas: (c.portas ?? []).map((p) => PONTA[p]) })),
  );
  protected readonly jogadas = computed(() =>
    (this.leitura()?.guia?.jogadas ?? []).map((j, i) => ({ ...this.cartas()[j.carta], n: i + 1, diz: porque(j), x: 150 + (j.c - j.l) * PASSO_X, y: 130 + (j.c + j.l - 8) * PASSO_Y })),
  );
  protected readonly sobras = computed(() => (this.leitura()?.guia?.fora ?? []).map((f) => ({ ...this.cartas()[f.carta], diz: FORA[f.motivo] })));
  protected readonly pelasVerdes = computed(() => {
    const k = this.leitura()?.guia?.pelasVerdes;
    return k === undefined ? '' : this.cartas()[k].nome;
  });
  // Iguais se juntam: "Estazunti's, 2".
  protected readonly medalhoes = computed(() => {
    const grupos = new Map<string, { icone: string; nome: string; faz: string; duvida: boolean; n: number }>();
    for (const m of this.leitura()?.medalhoes ?? []) {
      const k = m.medalhao + (m.sala ?? '') + (m.medalhao ? '' : m.parece);
      const g = grupos.get(k);
      if (g) g.n++;
      else if (!m.medalhao) grupos.set(k, { icone: '', nome: 'Não reconheci', faz: 'Veja no jogo qual é', duvida: true, n: 1 });
      else {
        const d = MEDALHAO[m.medalhao];
        grupos.set(k, { icone: m.sala ?? 'med-' + m.medalhao, nome: d.nome + (m.sala ? ': ' + nomeDaCarta(m.sala) : ''), faz: d.faz, duvida: false, n: 1 });
      }
    }
    return [...grupos.values()];
  });
  protected readonly emDuvida = computed(() => (this.leitura()?.casas ?? []).filter((c) => c.tipo === 'duvida').length);

  constructor() {
    document.body.classList.add('hud-mode');
  }

  protected losango(c: CasaTemplo & { x: number; y: number }): string {
    return `${c.x},${c.y - PASSO_Y + 1} ${c.x + PASSO_X - 1},${c.y} ${c.x},${c.y + PASSO_Y - 1} ${c.x - PASSO_X + 1},${c.y}`;
  }

  ngAfterViewInit(): void {
    const el = this.host.nativeElement as HTMLElement;
    this.ro = new ResizeObserver(() => bridge.templo.altura(Math.ceil(el.getBoundingClientRect().height)));
    this.ro.observe(el);
  }

  ngOnDestroy(): void {
    this.ro?.disconnect();
    this.desligar();
  }
}
