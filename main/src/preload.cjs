'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('roundRadar', {
  isElectron: true,
  config: {
    get: () => ipcRenderer.invoke('config:get'),
    set: (cfg) => ipcRenderer.invoke('config:set', cfg),
    onChanged: on('config:changed'),
  },
  env: { onUpdate: on('env:update'), keyCapture: (on) => ipcRenderer.send('env:key-capture', !!on) },
  clipboard: { write: (text) => ipcRenderer.invoke('clipboard:write', text), read: () => ipcRenderer.invoke('clipboard:read') },
  files: {
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    openData: () => ipcRenderer.invoke('shell:openData'),
  },
  app: { versao: () => ipcRenderer.invoke('app:versao'), onIr: on('app:ir'), fechar: () => ipcRenderer.send('app:fechar') },
  regex: {
    onShow: on('regex:show'),
    onKey: on('regex:key'),
    pick: (id, variant) => ipcRenderer.send('regex:pick', id, variant),
    close: () => ipcRenderer.send('regex:close'),
    size: (h) => ipcRenderer.send('regex:size', h),
  },
  price: {
    onShow: on('price:show'),
    size: (h) => ipcRenderer.send('price:size', h),
    ready: (token) => ipcRenderer.send('price:ready', token),
    close: () => ipcRenderer.send('price:close'),
    dragStart: () => ipcRenderer.send('price:drag-start'),
    dragEnd: () => ipcRenderer.send('price:drag-end'),
    pin: (on) => ipcRenderer.send('price:pin', on),
    tip: (item, rowTop) => ipcRenderer.send('price:tip', item, rowTop),
    onTip: on('price:tip'),
    tipSize: (h) => ipcRenderer.send('price:tip-size', h),
    focus: () => ipcRenderer.send('price:focus'),
    blur: () => ipcRenderer.send('price:blur'),
    leagues: (force) => ipcRenderer.invoke('price:leagues', force),
    data: () => ipcRenderer.invoke('price:data'),
    statsPt: () => ipcRenderer.invoke('price:stats-pt'),
    openCheck: () => ipcRenderer.send('price:open-check'),
    search: (league, query) => ipcRenderer.invoke('price:search', league, query),
    fetch: (ids, queryId) => ipcRenderer.invoke('price:fetch', ids, queryId),
    exchange: (league, query) => ipcRenderer.invoke('price:exchange', league, query),
    ninja: (league, type, force) => ipcRenderer.invoke('price:ninja', league, type, force),
    logUnmatched: (list) => ipcRenderer.send('price:log-unmatched', list),
  },
  monitor: {
    estado: () => ipcRenderer.invoke('monitor:estado'),
    onResumo: on('monitor:resumo'),
    onAchado: on('monitor:achado'),
    onMovendo: on('monitor:movendo'),
    onPerto: on('monitor:perto'),
    ler: (texto) => ipcRenderer.invoke('monitor:ler', texto),
    importar: (texto, opcoes) => ipcRenderer.invoke('monitor:importar', texto, opcoes),
    adicionar: (entrada) => ipcRenderer.invoke('monitor:adicionar', entrada),
    busca: (id) => ipcRenderer.invoke('monitor:busca', id),
    consultas: () => ipcRenderer.invoke('monitor:consultas'),
    editar: (id, entrada) => ipcRenderer.invoke('monitor:editar', id, entrada),
    remover: (id) => ipcRenderer.invoke('monitor:remover', id),
    mudar: (id, patch) => ipcRenderer.invoke('monitor:mudar', id, patch),
    ligar: (sim) => ipcRenderer.invoke('monitor:ligar', sim),
    limpar: () => ipcRenderer.invoke('monitor:limpar'),
    tirar: (chave) => ipcRenderer.invoke('monitor:tirar', chave),
    abrirAchado: (chave) => ipcRenderer.invoke('monitor:abrir-achado', chave),
    abrirBusca: (id) => ipcRenderer.invoke('monitor:abrir-busca', id),
    copiarCodigo: () => ipcRenderer.invoke('monitor:copiar-codigo'),
    testar: () => ipcRenderer.invoke('monitor:testar'),
    mover: (sim) => ipcRenderer.invoke('monitor:mover', sim),
    lugarPadrao: () => ipcRenderer.invoke('monitor:lugar-padrao'),
    tamanho: (l, a) => ipcRenderer.send('monitor:tamanho', l, a),
    mouse: (sim) => ipcRenderer.send('monitor:mouse', sim),
    arrastar: (sim) => ipcRenderer.send('monitor:arrastar', sim),
    abrirApp: () => ipcRenderer.send('monitor:abrir-app'),
  },
  templo: { onLeitura: on('templo:leitura'), altura: (h) => ipcRenderer.send('templo:altura', h) },
  precos: { onLeitura: on('precos:leitura') },
});
