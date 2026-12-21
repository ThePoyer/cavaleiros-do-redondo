import { ChangeDetectionStrategy, Component, ElementRef, computed, output, signal, viewChild } from '@angular/core';
import { bridge } from '../background/bridge';
import type { MoedaTeto, ResumoMonitor } from '../background/models';
import { CLASS_TO_CATEGORY } from '../price-check/filters/item-classes';
import { IconComponent } from '../ui/icon.component';
import { SelectComponent } from '../ui/select.component';
import { type AtributoEscolhido, type Catalogo, type DadosTrade, type Filtros, type OpcaoAtributo, type OpcaoTipo, LIMITE_SEM_LOGIN, SEM_FILTROS, avisoDoMinimo, complexidade, descreverResto, filtrar, lerConsulta, lerNumero, montarCatalogo, montarConsulta, nomeAutomatico, numero, semTipo, temMaisFiltros } from './adicionar-item';
import { type Sugestao, SugestaoComponent } from './sugestao.component';

const MOEDAS = [
  { value: 'divine', label: 'divine' },
  { value: 'chaos', label: 'chaos' },
  { value: 'exalted', label: 'exalted' },
];

const CORROMPIDO = [
  { value: 'qualquer', label: 'Tanto faz' },
  { value: 'nao', label: 'Sem corrompido' },
  { value: 'sim', label: 'Só corrompido' },
];

type CampoNumero = Exclude<keyof Filtros, 'corrompido'>;

// O catálogo do site é o mesmo para o app inteiro: monta uma vez por abertura do app (a lista de buscas usa também).
let guardado: Catalogo | null = null;

export async function catalogoDoSite(): Promise<Catalogo | string> {
  if (guardado) return guardado;
  const r = await bridge.price.data();
  if (!r.ok) return r.error;
  guardado = montarCatalogo(r.data as unknown as DadosTrade, CLASS_TO_CATEGORY);
  return guardado;
}

// "Adicionar item": quem não tem código monta a busca aqui (item, atributos e preço máximo). A mesma caixa edita uma busca
// que já está na mesa, venha ela daqui ou de um código.
@Component({
  selector: 'app-adicionar-item',
  imports: [IconComponent, SelectComponent, SugestaoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './adicionar-item.component.html',
  styleUrl: './adicionar-item.component.scss',
})
export class AdicionarItemComponent {
  readonly adicionado = output<{ resumo: ResumoMonitor; editou: boolean }>();
  private readonly caixa = viewChild.required<ElementRef<HTMLDialogElement>>('caixa');

  protected readonly moedas = MOEDAS;
  protected readonly corrompidoOpcoes = CORROMPIDO;
  protected readonly filtros = signal<Filtros>(SEM_FILTROS);
  // O texto digitado em cada número: "36", "" ou lixo, que a validação aponta ao salvar.
  protected readonly filtrosTexto = signal<Partial<Record<CampoNumero, string>>>({});
  protected readonly maisAberto = signal(false);
  protected readonly avisoDoMinimo = avisoDoMinimo;
  protected readonly catalogo = signal<Catalogo | null>(guardado);
  protected readonly carregando = signal(false);
  protected readonly falhaCatalogo = signal('');
  protected readonly tipo = signal<OpcaoTipo | null>(null);
  protected readonly atributos = signal<AtributoEscolhido[]>([]);
  protected readonly tetoTexto = signal('');
  protected readonly moeda = signal<MoedaTeto>('divine');
  protected readonly nomeProprio = signal<string | null>(null);
  protected readonly erro = signal('');
  protected readonly enviando = signal(false);
  protected readonly nome = computed(() => this.nomeProprio() ?? nomeAutomatico(this.tipo(), this.atributos()));
  // Editando: o id da busca. O `resto` guarda o que a caixa não mostra e volta igual ao salvar.
  protected readonly editando = signal<string | null>(null);
  protected readonly lendo = signal(false);
  protected readonly resto = signal<Record<string, unknown>>({});
  protected readonly aviso = computed(() => {
    const c = this.catalogo();
    return c ? descreverResto(this.resto(), c) : [];
  });

  protected readonly buscarTipo = (q: string): Sugestao[] => filtrar(this.catalogo()?.tipos ?? [], q).map((o) => ({ rotulo: o.rotulo, detalhe: o.detalhe, valor: o }));
  protected readonly buscarAtributo = (q: string): Sugestao[] => filtrar(this.catalogo()?.atributos ?? [], q).map((o) => ({ rotulo: o.rotulo, detalhe: o.detalhe, dica: o.dica, usar: o.usar, valor: o }));

  /** Sem busca: caixa vazia, para adicionar. Com busca: a caixa abre preenchida com ela, para editar. */
  async abrir(busca?: { id: string }): Promise<void> {
    this.tipo.set(null);
    this.atributos.set([]);
    this.tetoTexto.set('');
    this.moeda.set('divine');
    this.nomeProprio.set(null);
    this.erro.set('');
    this.resto.set({});
    this.filtros.set(SEM_FILTROS);
    this.filtrosTexto.set({});
    this.maisAberto.set(false);
    this.editando.set(busca?.id ?? null);
    this.caixa().nativeElement.showModal();
    if (!this.catalogo()) await this.carregar();
    if (!busca) return;
    this.lendo.set(true);
    const r = await bridge.monitor.busca(busca.id);
    this.lendo.set(false);
    if (!r.ok) return this.erro.set(r.error);
    const cat = this.catalogo();
    if (!cat) return;
    const lido = lerConsulta(r.data.consulta, cat);
    this.tipo.set(lido.tipo);
    this.atributos.set(lido.atributos);
    this.resto.set(lido.resto);
    this.filtros.set(lido.filtros);
    this.filtrosTexto.set(Object.fromEntries(Object.entries(lido.filtros).filter(([k, v]) => k !== 'corrompido' && v !== null).map(([k, v]) => [k, numero(v as number)])));
    this.maisAberto.set(temMaisFiltros(lido.filtros));
    this.tetoTexto.set(numero(r.data.teto.valor));
    this.moeda.set(r.data.teto.moeda);
    this.nomeProprio.set(r.data.nome);
  }

  protected async carregar(): Promise<void> {
    this.carregando.set(true);
    this.falhaCatalogo.set('');
    const c = await catalogoDoSite();
    this.carregando.set(false);
    if (typeof c === 'string') return this.falhaCatalogo.set(c);
    this.catalogo.set(c);
  }

  protected escolherTipo(s: Sugestao): void {
    this.tipo.set(s.valor as OpcaoTipo);
    this.resto.update(semTipo);
    this.erro.set('');
  }

  protected trocarTipo(): void {
    this.tipo.set(null);
    this.resto.update(semTipo);
  }

  protected escolherAtributo(s: Sugestao): void {
    const o = s.valor as OpcaoAtributo;
    const chave = o.total ? 'total:' + o.total : o.prop ? 'prop:' + o.prop : (o.ids ?? []).join(',');
    if (this.atributos().some((a) => a.chave === chave)) return;
    this.atributos.update((l) => [...l, { ...o, chave, min: null }]);
    this.erro.set('');
    // Escolheu o mod: o próximo passo é dizer o mínimo.
    const i = this.atributos().length - 1;
    setTimeout(() => document.getElementById('min-' + i)?.focus());
  }

  protected mudarMin(chave: string, v: string): void {
    this.atributos.update((l) => l.map((a) => (a.chave === chave ? { ...a, min: lerNumero(v) } : a)));
  }

  protected tirarAtributo(chave: string): void {
    this.atributos.update((l) => l.filter((a) => a.chave !== chave));
  }

  protected mudarFiltro(campo: CampoNumero, v: string): void {
    this.filtrosTexto.update((t) => ({ ...t, [campo]: v }));
    this.filtros.update((f) => ({ ...f, [campo]: lerNumero(v) }));
  }

  protected mudarCorrompido(v: string): void {
    this.filtros.update((f) => ({ ...f, corrompido: v as Filtros['corrompido'] }));
  }

  // Campo vazio volta ao nome automático.
  protected editarNome(v: string): void {
    this.nomeProprio.set(v.trim() ? v : null);
  }

  protected fechar(): void {
    this.caixa().nativeElement.close();
  }

  protected async adicionar(): Promise<void> {
    if (this.enviando() || this.lendo()) return;
    const teto = lerNumero(this.tetoTexto());
    if (!this.tipo() && !this.atributos().length) return this.erro.set('Escolha o item ou pelo menos um atributo.');
    if (teto === null || !(teto > 0)) return this.erro.set('Diga até quanto você paga.');
    // Número que não leu (letra, negativo) não some calado: a busca sairia mais larga do que ele pediu.
    const ruim = Object.entries(this.filtrosTexto()).find(([k, t]) => String(t ?? '').trim() && !((this.filtros()[k as CampoNumero] ?? -1) >= 0));
    if (ruim) return this.erro.set('Um dos filtros não é um número. Corrija ou apague o campo.');
    const consulta = montarConsulta(this.tipo(), this.atributos(), this.resto(), this.filtros());
    // O site recusa busca grande demais para quem não tem login; melhor saber agora do que ver a busca parada na mesa.
    if (complexidade(consulta) > LIMITE_SEM_LOGIN) return this.erro.set('Busca grande demais para o site sem login. Tire um atributo (o Spirit sozinho conta por seis).');
    this.enviando.set(true);
    const entrada = { nome: this.nome(), slot: this.tipo()?.slot ?? '', teto: { valor: teto, moeda: this.moeda() }, consulta };
    const id = this.editando();
    const r = id ? await bridge.monitor.editar(id, entrada) : await bridge.monitor.adicionar(entrada);
    this.enviando.set(false);
    if (!r.ok) return this.erro.set(r.error);
    this.adicionado.emit({ resumo: r.data, editou: !!id });
    this.fechar();
  }
}
