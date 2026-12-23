// Acesso ao processo principal (window.roundRadar), com um substituto para abrir as telas num navegador comum.
// O substituto só existe para desenho e teste: lê os dados de `demo/` (scripts/servir-demo.mjs) e nunca vai ao site.
import type { ExiladoBridge, LeituraPrecos, LeituraTemplo, PriceReply, Resposta } from '../../../../ipc/types';
import type { AvisoAchado, ResumoMonitor } from './models';

export type * from '../../../../ipc/types';

const param = (nome: string): string => new URLSearchParams(location.hash.split('?')[1] || '').get(nome) ?? '';

async function demo<T>(arquivo: string): Promise<T | null> {
  try {
    const r = await fetch('demo/' + arquivo);
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

function substituto(): ExiladoBridge {
  const nada = () => () => {};
  const ler = <T>(k: string): T | null => {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null') as T;
    } catch {
      return null;
    }
  };
  const soNoApp = { ok: false as const, error: 'Only available in the app.' };
  const preco = async <T>(arquivo: string): Promise<PriceReply<T>> => {
    const data = await demo<T>(arquivo);
    return data === null ? soNoApp : { ok: true, data };
  };
  const caso = () => param('demo') || 'amulet';
  let resumo: ResumoMonitor | null = null;
  const ouvintes = new Set<(r: ResumoMonitor) => void>();
  const estado = async (): Promise<Resposta<ResumoMonitor>> => {
    resumo ??= await demo<ResumoMonitor>(`monitor-${param('estado') || 'procurando'}.json`);
    if (!resumo) return soNoApp;
    // As horas do arquivo são relativas (minutos atrás), para o exemplo não envelhecer.
    const agora = Date.now();
    const atras = (v: number) => (v <= 0 ? (v === 0 ? 0 : agora + v * 60000) : v < 1e6 ? agora + v * 60000 : v);
    resumo = { ...resumo, ultima: atras(resumo.ultima), volta: atras(resumo.volta), proximaEm: atras(resumo.proximaEm), buscas: resumo.buscas.map((b) => ({ ...b, ultima: atras(b.ultima) })), achados: resumo.achados.map((a) => ({ ...a, em: atras(a.em), saiuEm: atras(a.saiuEm) })) };
    return { ok: true, data: resumo };
  };
  const mudar = async (fn: (r: ResumoMonitor) => ResumoMonitor): Promise<Resposta<ResumoMonitor>> => {
    const r = await estado();
    if (!r.ok) return r;
    resumo = fn(r.data);
    for (const cb of ouvintes) cb(resumo);
    return { ok: true, data: resumo };
  };
  // Na demonstração toda busca abre como o sceptre do exemplo, com raridade e a skill do item para mostrar o aviso.
  const consultaDemo = { query: { status: { option: 'securable' }, type: 'Rattling Sceptre', stats: [{ type: 'and', filters: [{ id: 'explicit.stat_2162097452', value: { min: 4 } }, { id: 'skill.summon_skeleton_warrior' }] }], filters: { type_filters: { filters: { rarity: { option: 'rare' } } }, equipment_filters: { filters: { spirit: { min: 100 } } } } }, sort: { price: 'asc' } };
  return {
    isElectron: false,
    config: {
      get: async () => ler('cdr-config'),
      set: async (c) => (localStorage.setItem('cdr-config', JSON.stringify(c)), true),
      onChanged: nada,
    },
    env: {
      onUpdate: (cb) => {
        const t = setTimeout(() => cb({ focusDetection: true, poeFocused: false, appFocused: true, gameMissing: param('jogo') === 'nao', hotkeyConflicts: param('conflito') ? [param('conflito')] : [] }), 0);
        return () => clearTimeout(t);
      },
      keyCapture: () => undefined,
    },
    clipboard: { write: async (t) => (await navigator.clipboard?.writeText(t), true), read: async () => (await navigator.clipboard?.readText?.()) ?? '' },
    files: { openExternal: async (url) => (window.open(url, '_blank'), true), openData: async () => '' },
    app: { versao: async () => 'demo', onIr: nada, fechar: () => undefined },
    regex: {
      onShow: (cb) => {
        void demo<never>('regex-menu.json').then((d) => d && cb(d));
        return () => {};
      },
      onKey: nada,
      pick: () => {},
      close: () => {},
      size: () => {},
    },
    price: {
      // #/price?demo=amulet mostra o item guardado em demo/amulet.txt com os anúncios de demo/amulet-busca.json.
      onShow: (cb) => {
        void fetch(`demo/${caso()}.txt`)
          .then((r) => (r.ok ? r.text() : ''))
          .then((text) => cb({ text, notice: !text, token: 1, maxHeight: Number(param('altura')) || 1060 }));
        return () => {};
      },
      size: () => {},
      ready: () => {},
      close: () => {},
      dragStart: () => {},
      dragEnd: () => {},
      pin: () => {},
      tip: () => {},
      onTip: (cb) => {
        if (location.hash.startsWith('#/price-tip')) void demo<{ item: unknown }[]>(`${caso()}-anuncios.json`).then((d) => d && cb(d[0].item));
        return () => {};
      },
      tipSize: () => {},
      focus: () => {},
      blur: () => {},
      leagues: async () => ({ ok: true, data: { list: [{ id: 'Conquerors of Wraeclast', text: 'Conquerors of Wraeclast' }, { id: 'Standard', text: 'Standard' }], suggested: 'Conquerors of Wraeclast' } }),
      data: () => preco('trade-data.json'),
      statsPt: async () => soNoApp,
      openCheck: () => {},
      search: async () => {
        if (param('falha')) return { ok: false, error: param('falha') === 'bloqueio' ? 'The trade site asked for a check. Open the check, pass it and try again.' : 'Wait 38 s before searching again.', code: param('falha') === 'bloqueio' ? 'blocked' : '', retry: 38 };
        if (param('lento')) await new Promise((r) => setTimeout(r, 60000));
        return preco(`${caso()}-busca.json`);
      },
      fetch: async (ids) => {
        const todos = await demo<{ id: string }[]>(`${caso()}-anuncios.json`);
        return todos ? { ok: true, data: todos.filter((x) => ids.includes(x.id)) } : soNoApp;
      },
      exchange: () => preco(`${caso()}-troca.json`),
      ninja: (_l, tipo) => preco(`ninja-${tipo}.json`),
      logUnmatched: (l) => console.info('linhas sem id no site', l),
    },
    monitor: {
      estado,
      onResumo: (cb) => {
        ouvintes.add(cb);
        void estado().then((r) => r.ok && cb(r.data));
        return () => ouvintes.delete(cb);
      },
      onAchado: (cb) => {
        if (param('achado')) void demo<AvisoAchado>(`achado-${param('achado')}.json`).then((a) => a && setTimeout(() => cb(a), 250));
        return () => {};
      },
      onMovendo: (cb) => {
        if (param('movendo')) setTimeout(() => cb(true), 100);
        return () => {};
      },
      onPerto: (cb) => {
        if (param('perto')) setTimeout(() => cb(true), 100);
        return () => {};
      },
      ler: async (texto) => {
        const d = texto.trim().startsWith('CDR1.') || texto.includes('pathofexile.com') ? await demo<never>(texto.includes('pathofexile.com') ? 'previa-link.json' : 'previa.json') : null;
        return d ? { ok: true, data: d } : { ok: false, error: 'This is not an import code or a trade site search link.' };
      },
      importar: () => mudar((r) => r),
      adicionar: () => mudar((r) => r),
      busca: async (id) => ({ ok: true, data: { id, nome: 'Rattling Sceptre', slot: '', teto: { valor: 3, moeda: 'divine' }, consulta: consultaDemo } }),
      editar: () => mudar((r) => r),
      consultas: async () => {
        const r = await estado();
        if (!r.ok) return r;
        return { ok: true, data: Object.fromEntries(r.data.buscas.map((b) => [b.id, consultaDemo])) };
      },
      remover: (id) => mudar((r) => ({ ...r, buscas: r.buscas.filter((b) => b.id !== id) })),
      mudar: (id, patch) => mudar((r) => ({ ...r, buscas: r.buscas.map((b) => (b.id === id ? { ...b, ...patch } : b)) })),
      ligar: (sim) => mudar((r) => ({ ...r, ligado: sim, estado: sim ? 'procurando' : 'pausado' })),
      limpar: () => mudar((r) => ({ ...r, achados: [] })),
      tirar: (chave) => mudar((r) => ({ ...r, achados: r.achados.filter((a) => a.chave !== chave) })),
      abrirAchado: async () => ({ ok: true, data: true }),
      abrirBusca: async () => ({ ok: true, data: true }),
      copiarCodigo: async () => ({ ok: true, data: true }),
      testar: async () => ({ ok: true, data: true }),
      mover: async (sim) => sim,
      lugarPadrao: async () => true,
      tamanho: () => {},
      mouse: () => {},
      arrastar: () => {},
      abrirApp: () => {},
    },
    templo: {
      onLeitura: (cb) => {
        void demo<LeituraTemplo>(`templo-${param('caso') || 'cheio'}.json`).then((l) => l && cb(l));
        return () => {};
      },
      altura: () => {},
    },
    precos: {
      onLeitura: (cb) => {
        void demo<LeituraPrecos>(`precos-${param('caso') || 'currency'}.json`).then((l) => l && cb(l));
        return () => {};
      },
    },
  };
}

declare global {
  interface Window {
    roundRadar?: ExiladoBridge;
  }
}

export const bridge: ExiladoBridge = window.roundRadar ?? substituto();
