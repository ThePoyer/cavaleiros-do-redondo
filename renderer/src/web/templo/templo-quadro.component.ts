import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, inject, signal } from '@angular/core';
import { bridge, type CasaTemplo, type LeituraTemplo } from '../background/bridge';
import { CONSELHO, FORA, MEDALHAO, destaRun, nomeDaCarta, nomeDaSala, porque, usoDoMedalhao } from './nomes';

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
  /**
   * Os passos numerados: cartas e salas de medalhão na ordem do guia, depois os medalhões de agora. Sem casa (troca de cartas,
   * Restricted Room a mais), o passo não ganha disco no mapa.
   */
  protected readonly jogadas = computed(() => {
    const l = this.leitura();
    const g = l?.guia;
    if (!l || !g) return [];
    const naCasa = (c: number, lin: number) => ({ x: 150 + (c - lin) * PASSO_X, y: 130 + (c + lin - 8) * PASSO_Y });
    const cartas = this.cartas();
    const salas = g.jogadas.map((j) => {
      const carta = j.carta >= 0 ? cartas[j.carta] : null;
      const nome = carta ? carta.nome : `${MEDALHAO['uromoti'].nome}: ${nomeDaCarta(j.sala)}`;
      return { tipo: carta?.tipo ?? 'sala', pontas: carta?.pontas ?? [], icone: j.sala, nome, carta: j.carta, diz: porque(j), ...naCasa(j.c, j.l) };
    });
    const usos = (g.usos ?? [])
      .filter((u) => u.agora)
      .map((u) => {
        const tipo = l.medalhoes[u.medalhao]?.medalhao ?? '';
        const casa = u.c !== undefined && u.l !== undefined ? naCasa(u.c, u.l) : { x: null, y: null };
        return { tipo: 'medalhao', pontas: [] as [number, number][], icone: 'med-' + tipo, nome: MEDALHAO[tipo]?.nome ?? '', carta: -1, diz: usoDoMedalhao(u, tipo), ...casa };
      });
    // Dois passos na mesma casa (a carta e depois o medalhão nela): o segundo disco anda para o lado.
    const vistos = new Map<string, number>();
    return [...salas, ...usos].map((p, i) => {
      const k = `${p.x},${p.y}`;
      const antes = p.x === null ? 0 : (vistos.get(k) ?? 0);
      if (p.x !== null) vistos.set(k, antes + 1);
      return { ...p, n: i + 1, x: p.x === null ? null : p.x + antes * 14 };
    });
  });
  /** Há passo de medalhão na lista: o título deixa de falar só em colocar. */
  protected readonly comMedalhao = computed(() => this.jogadas().some((j) => j.tipo === 'medalhao' || j.carta < 0));
  protected readonly sobras = computed(() => {
    const atziri = this.leitura()?.objetivo === 'atziri';
    // No console do Architect as cartas vão em lista própria, com o que fazer com cada uma.
    if (this.console()) return [];
    return (this.leitura()?.guia?.fora ?? []).map((f) => ({ ...this.cartas()[f.carta], diz: atziri && (f.motivo === 'path' || f.motivo === 'nao_compensa') ? 'Does not help reach Atziri' : FORA[f.motivo] }));
  });
  protected readonly run = computed(() => {
    const g = this.leitura()?.guia;
    const r = g?.run;
    // "Marcou" é carta posta na grade: passo de medalhão sem casa não conta.
    return r ? { ...destaRun(r, (g?.jogadas.length ?? 0) > 0), perdeChave: !!r.perdeChave } : null;
  });
  protected readonly console = computed(() => {
    const conselhos = this.leitura()?.guia?.run?.conselhos;
    if (!conselhos) return null;
    const marcada = new Set(this.jogadas().map((j) => j.carta));
    return this.cartas()
      .map((c, k) => ({ ...c, k, diz: conselhos[k] ? CONSELHO[conselhos[k]] : FORA.duvida }))
      .filter((c) => !marcada.has(c.k));
  });
  protected readonly pelasVerdes = computed(() => {
    const k = this.leitura()?.guia?.pelasVerdes;
    return k === undefined ? '' : this.cartas()[k].nome;
  });
  /**
   * Os medalhões que não viraram passo, com o que fazer com cada um. Iguais com o mesmo conselho se juntam: "Estazunti's, 2". Sem guia
   * (leitura antiga), diz só o que cada um faz.
   */
  protected readonly medalhoes = computed(() => {
    const l = this.leitura();
    const usos = l?.guia?.usos;
    const grupos = new Map<string, { icone: string; nome: string; faz: string; duvida: boolean; n: number }>();
    // No console do Architect os de sala têm todos o mesmo conselho: uma linha só, com os nomes.
    const aberto = (usos ?? []).filter((u) => u.porque === 'templo_aberto').map((u) => l!.medalhoes[u.medalhao]);
    if (aberto.length) {
      const nomes = [...new Set(aberto.map((m) => MEDALHAO[m.medalhao]?.nome ?? ''))];
      const icone = aberto[0].sala ?? 'med-' + aberto[0].medalhao;
      grupos.set('aberto', { icone, nome: nomes.join(', '), faz: usoDoMedalhao({ medalhao: 0, porque: 'templo_aberto' }, ''), duvida: false, n: aberto.length });
    }
    const lista = usos
      ? usos.filter((u) => !u.agora && u.porque !== 'templo_aberto').map((u) => ({ m: l!.medalhoes[u.medalhao], diz: usoDoMedalhao(u, l!.medalhoes[u.medalhao]?.medalhao ?? '') }))
      : (l?.medalhoes ?? []).map((m) => ({ m, diz: m.medalhao ? MEDALHAO[m.medalhao]?.faz ?? '' : '' }));
    for (const { m, diz } of lista) {
      if (!m) continue;
      const k = m.medalhao + (m.sala ?? '') + (m.medalhao ? '' : m.parece) + diz;
      const g = grupos.get(k);
      if (g) g.n++;
      else if (!m.medalhao) grupos.set(k, { icone: '', nome: 'Not recognised', faz: 'Check it in game', duvida: true, n: 1 });
      else {
        const d = MEDALHAO[m.medalhao];
        grupos.set(k, { icone: m.sala ?? 'med-' + m.medalhao, nome: d.nome + (m.sala ? ': ' + nomeDaCarta(m.sala) : ''), faz: diz, duvida: false, n: 1 });
      }
    }
    return [...grupos.values()];
  });
  /** Quantos medalhões viraram passo da lista de cima. */
  protected readonly medalhoesNosPassos = computed(() => {
    const g = this.leitura()?.guia;
    return (g?.jogadas.filter((j) => j.medalhao !== undefined).length ?? 0) + (g?.usos?.filter((u) => u.agora).length ?? 0);
  });
  protected readonly emDuvida = computed(() => (this.leitura()?.casas ?? []).filter((c) => c.tipo === 'duvida').length);

  constructor() {
    document.body.classList.add('hud-mode');
  }

  /** "17/12/2026" vira "17 Dec 2026": em inglês, dia e mês em número se confundem. */
  protected dia(data: string): string {
    const [d, m, a] = data.split('/').map(Number);
    return a ? new Date(a, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : data;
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
