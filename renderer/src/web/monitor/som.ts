// O aviso sonoro: duas notas de sino de vidro, feitas na hora com Web Audio. Sem arquivo, sem licença, sem susto.
// Volume sobe em 12 ms (sem estalo) e some sozinho em pouco mais de um segundo.
const NOTAS = [
  { hz: 659.26, em: 0, ganho: 1 }, // mi
  { hz: 987.77, em: 0.16, ganho: 0.8 }, // si, uma quinta acima: aberto, sem tom de alarme
];
// Parciais de sino: o segundo e o terceiro são fracos e somem antes, o que dá o brilho sem metal.
const PARCIAIS = [
  { vezes: 1, ganho: 1, dura: 1.15 },
  { vezes: 2.01, ganho: 0.22, dura: 0.5 },
  { vezes: 3.02, ganho: 0.07, dura: 0.25 },
];
const TETO = 0.32;

let ctx: AudioContext | null = null;

export async function tocarAchado(volume: number): Promise<void> {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') await ctx.resume();
  const t0 = ctx.currentTime + 0.02;
  const saida = ctx.createGain();
  // Curva quadrática: metade do controle soa como metade.
  saida.gain.value = TETO * Math.max(0, Math.min(1, volume)) ** 2;
  saida.connect(ctx.destination);
  for (const n of NOTAS) {
    for (const p of PARCIAIS) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const inicio = t0 + n.em;
      osc.type = 'sine';
      osc.frequency.value = n.hz * p.vezes;
      g.gain.setValueAtTime(0.0001, inicio);
      g.gain.exponentialRampToValueAtTime(n.ganho * p.ganho, inicio + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, inicio + p.dura);
      osc.connect(g).connect(saida);
      osc.start(inicio);
      osc.stop(inicio + p.dura + 0.05);
    }
  }
  setTimeout(() => saida.disconnect(), 1800);
}
