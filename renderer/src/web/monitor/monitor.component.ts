import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { bridge } from '../background/bridge';
import type { Achado, BuscaMonitor, MoedaTeto, PreviaCodigo, ResumoMonitor } from '../background/models';
import { IconComponent } from '../ui/icon.component';
import { SelectComponent } from '../ui/select.component';
import { resumoDaBusca } from './adicionar-item';
import { AdicionarItemComponent, catalogoDoSite } from './adicionar-item.component';
import { MonitorStore } from './monitor.store';
import { TavolaComponent } from './tavola.component';
import { faz, frase, hora, numero, preco } from './texto-monitor';

const MOEDAS = [
  { value: 'divine', label: 'divine' },
  { value: 'chaos', label: 'chaos' },
  { value: 'exalted', label: 'exalted' },
];
const ACHADOS_DE_CARA = 6;

@Component({
  selector: 'app-monitor',
  imports: [TavolaComponent, IconComponent, SelectComponent, AdicionarItemComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './monitor.component.html',
  styleUrl: './monitor.component.scss',
})
export class MonitorComponent {
  protected readonly store = inject(MonitorStore);
  private readonly caixa = viewChild.required<ElementRef<HTMLDialogElement>>('caixa');
  protected readonly adicionar = viewChild.required(AdicionarItemComponent);

  protected readonly r = this.store.resumo;
  protected readonly moedas = MOEDAS;
  protected readonly preco = preco;
  protected readonly numero = numero;
  protected readonly frase = computed(() => {
    const r = this.r();
    return r ? frase(r, this.store.agora()) : null;
  });
  protected readonly vazio = computed(() => !!this.r() && !this.r()!.buscas.length);
  protected readonly parada = computed(() => this.frase()?.tom !== 'anda');
  protected readonly escolhida = signal('');
  protected readonly todos = signal(false);
  protected readonly achados = computed(() => {
    const lista = this.r()?.achados ?? [];
    return this.todos() ? lista : lista.slice(0, ACHADOS_DE_CARA);
  });
  protected readonly comAchado = computed(() => new Set((this.r()?.achados ?? []).filter((a) => !a.saiuEm && !a.encareceu && a.em > this.vistoAntes).map((a) => a.buscaId)));
  // O que era novo quando ele abriu a tela continua marcado até ele sair dela.
  protected readonly vistoAntes = this.store.vistoAte();

  // --- colar código ---
  protected readonly colado = signal('');
  protected readonly previa = signal<PreviaCodigo | null>(null);
  protected readonly erro = signal('');
  protected readonly trocar = signal(true);
  protected readonly tetos = signal<Record<string, { valor: number; moeda: MoedaTeto }>>({});
  protected readonly nomes = signal<Record<string, string>>({});
  protected readonly ligaDiferente = computed(() => {
    const p = this.previa();
    return !!p && !!p.liga && !!p.ligaAtual && p.liga !== p.ligaAtual;
  });
  protected readonly podeMontar = computed(() => !!this.previa() && this.previa()!.buscas.every((b) => b.teto || (this.tetos()[b.id]?.valor ?? 0) > 0));

  // O que cada busca procura, em lista embaixo do nome (um atributo por linha, para ele notar o que montou errado). Refaz quando uma busca entra, sai, muda de nome ou recomeça (editada).
  protected readonly resumos = signal<Record<string, string[]>>({});
  private readonly assinatura = computed(() => (this.r()?.buscas ?? []).map((b) => `${b.id}|${b.nome}|${b.ultima ? 1 : 0}`).join(';'));

  constructor() {
    effect(() => {
      if (this.r()) this.store.marcarVistos();
    });
    effect(() => {
      if (this.assinatura()) void this.montarResumos();
    });
  }

  private async montarResumos(): Promise<void> {
    const [consultas, cat] = await Promise.all([bridge.monitor.consultas(), catalogoDoSite()]);
    // Sem o catálogo do site a linha só não aparece; a busca continua igual.
    if (!consultas.ok || typeof cat === 'string') return;
    this.resumos.set(Object.fromEntries(Object.entries(consultas.data).map(([id, c]) => [id, resumoDaBusca(c, cat)])));
  }

  protected quando(t: number): string {
    return t ? faz(this.store.agora() - t) : '';
  }

  protected anunciado(a: Achado): string {
    const t = Date.parse(a.desde);
    return Number.isFinite(t) ? 'anunciado ' + faz(this.store.agora() - t) : '';
  }

  protected situacao(a: Achado): string {
    if (a.saiuEm) return `saiu do teto às ${hora(a.saiuEm)}: vendido ou mais caro`;
    if (a.encareceu) return 'o vendedor subiu o preço';
    return '';
  }

  protected resultado(b: BuscaMonitor): string {
    if (b.problema) return 'O site recusou esta busca: ' + b.problema;
    if (!b.ultima) return 'Ainda não olhei';
    if (b.dentro) return `${b.dentro} dentro do teto, a partir de ${preco(b.menor)}`;
    return b.menor ? `Nada no teto. O mais barato custa ${preco(b.menor)}` : 'Ninguém vendendo';
  }

  protected mudarTeto(b: BuscaMonitor, ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const v = Number(el.value.replace(/\./g, '').replace(',', '.'));
    if (!(v > 0)) {
      el.value = numero(b.teto.valor);
      return;
    }
    if (v !== b.teto.valor) void this.store.pedir(bridge.monitor.mudar(b.id, { teto: { valor: v, moeda: b.teto.moeda } }));
  }

  protected mudarMoeda(b: BuscaMonitor, moeda: string | number): void {
    void this.store.pedir(bridge.monitor.mudar(b.id, { teto: { valor: b.teto.valor, moeda: String(moeda) } }));
  }

  protected ligarBusca(b: BuscaMonitor, sim: boolean): void {
    void this.store.pedir(bridge.monitor.mudar(b.id, { ativa: sim }));
  }

  protected prioridade(b: BuscaMonitor): void {
    void this.store.pedir(bridge.monitor.mudar(b.id, { alta: !b.alta }));
  }

  protected remover(b: BuscaMonitor): void {
    void this.store.pedir(bridge.monitor.remover(b.id));
  }

  protected abrirBusca(b: BuscaMonitor): void {
    void this.store.pedir(bridge.monitor.abrirBusca(b.id));
  }

  protected abrirAchado(a: Achado): void {
    void this.store.pedir(bridge.monitor.abrirAchado(a.chave));
  }

  protected tirar(a: Achado): void {
    void this.store.pedir(bridge.monitor.tirar(a.chave));
  }

  protected limpar(): void {
    void this.store.pedir(bridge.monitor.limpar());
  }

  protected pausar(): void {
    void this.store.pedir(bridge.monitor.ligar(!this.r()?.ligado));
  }

  protected verificar(): void {
    bridge.price.openCheck();
  }

  protected async copiarLista(): Promise<void> {
    if (await this.store.pedir(bridge.monitor.copiarCodigo())) this.store.avisar('Código da sua lista copiado.');
  }

  protected aoAdicionar(e: { resumo: ResumoMonitor; editou: boolean }): void {
    this.r.set(e.resumo);
    this.store.avisar(e.editou ? 'Busca salva.' : 'Busca posta na mesa. A ronda começa por ela.');
  }

  protected escolher(id: string): void {
    this.escolhida.set(this.escolhida() === id ? '' : id);
    document.getElementById('busca-' + id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // Se o código já está copiado, um clique basta.
  protected async abrirCaixa(): Promise<void> {
    this.colado.set('');
    this.previa.set(null);
    this.erro.set('');
    this.trocar.set(true);
    this.tetos.set({});
    this.nomes.set({});
    this.caixa().nativeElement.showModal();
    const copiado = await bridge.clipboard.read().catch(() => '');
    if (/CDR1\.|pathofexile\.com\/trade2\/search/.test(copiado) && !this.colado()) void this.ler(copiado);
  }

  protected async ler(texto: string): Promise<void> {
    this.colado.set(texto);
    this.erro.set('');
    if (!texto.trim()) return this.previa.set(null);
    const r = await bridge.monitor.ler(texto);
    if (this.colado() !== texto) return;
    this.previa.set(r.ok ? r.data : null);
    if (!r.ok) return this.erro.set(r.error);
    // Um link entra ao lado do que já existe; um código de importação é a lista nova.
    this.trocar.set(r.data.tipo === 'codigo');
    for (const b of r.data.buscas) if (!b.teto) this.tetos.update((t) => ({ ...t, [b.id]: { valor: 0, moeda: 'divine' } }));
  }

  protected darNome(id: string, nome: string): void {
    this.nomes.update((n) => ({ ...n, [id]: nome }));
  }

  protected tetoDoLink(id: string, patch: { valor?: string; moeda?: string | number }): void {
    this.tetos.update((t) => ({ ...t, [id]: { valor: patch.valor !== undefined ? Number(patch.valor.replace(',', '.')) || 0 : (t[id]?.valor ?? 0), moeda: (patch.moeda ?? t[id]?.moeda ?? 'divine') as MoedaTeto } }));
  }

  protected async montar(): Promise<void> {
    if (!this.podeMontar()) return;
    const r = await bridge.monitor.importar(this.colado(), { trocar: this.trocar(), tetos: this.tetos(), nomes: this.nomes() });
    if (!r.ok) return this.erro.set(r.error);
    this.r.set(r.data);
    this.caixa().nativeElement.close();
  }
}
