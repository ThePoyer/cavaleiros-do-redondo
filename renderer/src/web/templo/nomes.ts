import type { GuiaTemplo, JogadaTemplo, UsoMedalhao } from '../background/bridge';

// Nomes do jogo: a carta mostra o nome do primeiro nível ("Workshop"), diferente do nome da sala ("Golem Works").
export const SALA: Record<string, { nome: string; carta?: string }> = {
  garrison: { nome: 'Garrison', carta: 'Guardhouse' },
  commander: { nome: 'Commander', carta: "Commander's Chamber" },
  armoury: { nome: 'Armoury', carta: 'Depot' },
  smithy: { nome: 'Smithy', carta: 'Bronzeworks' },
  generator: { nome: 'Generator', carta: 'Dynamo' },
  spymaster: { nome: 'Spymaster', carta: "Spymaster's Study" },
  legion_barracks: { nome: 'Legion Barracks' },
  transcendent_barracks: { nome: 'Transcendent Barracks' },
  synthflesh_lab: { nome: 'Synthflesh Lab', carta: 'Prosthetic Research' },
  flesh_surgeon: { nome: 'Flesh Surgeon', carta: "Surgeon's Ward" },
  golem_works: { nome: 'Golem Works', carta: 'Workshop' },
  alchemy_lab: { nome: 'Alchemy Lab', carta: 'Chamber of Souls' },
  thaumaturge: { nome: 'Thaumaturge', carta: "Thaumaturge's Laboratory" },
  corruption_chamber: { nome: 'Corruption Chamber', carta: 'Crimson Hall' },
  sacrificial_chamber: { nome: 'Sacrificial Chamber', carta: 'Altar of Sacrifice' },
  treasure_vault: { nome: 'Treasure Vault', carta: 'Sealed Vault' },
  sacrifice_room: { nome: 'Sacrifice Room' },
  architect_chamber: { nome: 'Architect' },
  royal_access_chamber: { nome: 'Royal Access Chamber' },
  currency_vault: { nome: 'Currency Vault', carta: "Kishara's Vault" },
  lineage_gems_vault: { nome: 'Lineage Gems Vault', carta: 'Vault of Reverence' },
  augments_vault: { nome: 'Augments Vault', carta: "Jiquani's Vault" },
  tablets_vault: { nome: 'Tablets Vault', carta: 'Tablet Research Vault' },
  uniques_vault: { nome: 'Uniques Vault', carta: 'Ancient Reliquary Vault' },
  extraction_chamber: { nome: 'Extraction Chamber' },
  terraforming_desert: { nome: 'Desert Terraforming', carta: 'Terraforming Research: Desert' },
  terraforming_forest: { nome: 'Forest Terraforming', carta: 'Terraforming Research: Forest' },
  terraforming_grass: { nome: 'Grass Terraforming', carta: 'Terraforming Research: Grass' },
  terraforming_mountain: { nome: 'Mountain Terraforming', carta: 'Terraforming Research: Mountain' },
  terraforming_swamp: { nome: 'Swamp Terraforming', carta: 'Terraforming Research: Swamp' },
  terraforming_water: { nome: 'Water Terraforming', carta: 'Terraforming Research: Water' },
};

export const MEDALHAO: Record<string, { nome: string; faz: string }> = {
  juatalotli: { nome: "Juatalotli's", faz: 'Lock: keeps one room when the temple closes' },
  quipolatl: { nome: "Quipolatl's", faz: 'Raises the tier of one room' },
  uromoti: { nome: "Uromoti's", faz: 'One extra room to place' },
  estazunti: { nome: "Estazunti's", faz: 'One extra Restricted Room, after the Architect' },
  puhuarte: { nome: "Puhuarte's", faz: 'Swaps the cards you have left' },
  hayoxi: { nome: "Hayoxi's", faz: 'Swaps a Restricted Room' },
  zantipi: { nome: "Zantipi's", faz: 'One more Waystone modifier in the temple' },
};

const ROMANO = ['', 'I', 'II', 'III', 'IV'];

/**
 * O nome que o jogo escreve na sala posta, do I ao IV (ExileDB 0.5.5; o 1.0 mostrou "Automaton Lab, Golem Works Tier 2" igual). Medalhão aponta
 * sala que já está no tabuleiro, e ali o nome é o do tier: em 18/12 o guia disse "Alchemy Lab" e ele procurou uma, sem saber que a Chamber of
 * Souls dele era ela.
 */
const TIERS: Record<string, (string | undefined)[]> = {
  garrison: ['Guardhouse', 'Barracks', 'Hall of War', 'Warrior Assembly'],
  commander: ["Commander's Chamber", "Commander's Hall", "Commander's Headquarters", "Commander's Station"],
  armoury: ['Depot', 'Arsenal', 'Gallery', 'Royal Reserves'],
  smithy: ['Bronzeworks', 'Chamber of Iron', 'Golden Forge', 'Immaculate Forge'],
  generator: ['Dynamo', 'Shrine of Empowerment', 'Solar Nexus', 'Infinite Horizon'],
  spymaster: ["Spymaster's Study", 'Hall of Shadows', 'Omnipresent Panopticon', 'Espionage Core'],
  legion_barracks: [undefined, "Viper's Loyals", 'Elite Legion', 'Unmatched Legionnaires'],
  synthflesh_lab: ['Prosthetic Research', 'Synthflesh Sanctum', 'Crucible of Transcendence', 'Supremacy of Function'],
  flesh_surgeon: ["Surgeon's Ward", "Surgeon's Theatre", "Surgeon's Symphony", 'Surgical Glory'],
  transcendent_barracks: [undefined, 'Steelflesh Quarters', 'Collective Legion', 'Chamber of the Perfected'],
  alchemy_lab: ['Chamber of Souls', 'Core Machinarium', 'Grand Phylactory', 'Decorous Phylactory'],
  thaumaturge: ["Thaumaturge's Laboratory", "Thaumaturge's Cuttery", "Thaumaturge's Cathedral", "Thaumaturge's Culmination"],
  golem_works: ['Workshop', 'Automaton Lab', 'Stone Legion', 'Precision of Science'],
  corruption_chamber: ['Crimson Hall', 'Catalyst of Corruption', 'Locus of Corruption', 'Rapture of Corruption'],
  sacrificial_chamber: ['Altar of Sacrifice', 'Hall of Offerings', 'Apex of Oblation', 'Empyrean of Blood'],
};

/** Como a dica do jogo mostra a sala posta: "Chamber of Souls (Alchemy Lab I)". Sem nome de tier, só a família. */
export function nomeNoTabuleiro(id: string | undefined, tier: number): string {
  const familia = `${nomeDaSala(id)} ${ROMANO[tier] ?? ''}`.trim();
  const nome = id ? TIERS[id]?.[tier - 1] : undefined;
  return nome ? `${nome} (${familia})` : familia;
}

const GUARDAR: Record<NonNullable<UsoMedalhao['porque']>, string> = {
  duvida: 'Not recognised: check it in game',
  nao_compensa: 'Keep it: does not help the temple right now',
  so_console: 'Keep it for the Architect console',
  sem_sobra: 'Keep it for a bad hand',
  templo_aberto: 'Only at the outside console, before your next run: the game does not allow it while the temple is open',
};

/** O que fazer com um medalhão, em uma linha. `tipo`: o nome curto dele no leitor ("quipolatl"). */
export function usoDoMedalhao(u: UsoMedalhao, tipo: string): string {
  if (u.porque) return GUARDAR[u.porque];
  switch (tipo) {
    case 'quipolatl':
      return `${nomeNoTabuleiro(u.sala, (u.tier ?? 2) - 1)} goes up to ${ROMANO[u.tier ?? 2]}`;
    case 'juatalotli':
      return `${nomeNoTabuleiro(u.sala, u.tier ?? 1)} is safe the next time the temple closes`;
    case 'puhuarte':
      return `Last: swaps ${u.troca === 1 ? 'the card you have left' : `the ${u.troca} cards you have left`}. Then press the key again.`;
    case 'estazunti':
      return 'Before you pick: one extra Restricted Room at this console';
    case 'hayoxi':
      return 'Optional: swaps a card you do not need (Extraction, Terraforming) for another';
    case 'zantipi':
      return 'Optional, before opening: +1 Waystone modifier for 10 temples. More danger, more loot.';
    default:
      return MEDALHAO[tipo]?.faz ?? '';
  }
}
/** Uma fonte diz que a Alchemy Lab para no II: até conferir no jogo, o III dela sai como "should". */
const A_CONFERIR = (sala: string, tier: number): boolean => sala === 'alchemy_lab' && tier >= 3;

const PAPEL: Record<NonNullable<JogadaTemplo['papel']>, string> = {
  linha: 'Path for this run',
  proxima: 'Gets a head start on the next run',
  isca: 'Decoy: falls instead of the line',
  chave: 'The key, on the green tile with the shortest path',
  perto: 'Vault near the line: loot it on the Atziri run',
  canto: 'In the corner: the next key lands near the line',
};

/** No console do Architect, o que cada carta é, antes de ele escolher uma. */
export const CONSELHO: Record<'chave' | 'perto' | 'canto', string> = {
  chave: 'First: the Atziri key',
  perto: 'Vault: goes near the line',
  canto: 'No use for this route: goes in the corner',
};

/** O objetivo Atziri em duas frases: onde ir nesta run e o que não esquecer. */
export function destaRun(r: NonNullable<GuiaTemplo['run']>, marcou = false): { vai: string; lembre: string } {
  const falta = (ate: string): string => (r.falta ? `${r.falta === 1 ? '1 more card' : `${r.falta} more cards`} for the line to reach ${ate}.` : `The line already reaches ${ate}.`);
  const porta = r.limpar > 1 ? ` Clear about ${r.limpar} rooms for the door to open.` : '';
  if (r.etapa === 'chave' || r.etapa === 'console') {
    if (marcou) return { vai: 'Place the card on tile 1.', lembre: 'Then click the next card and press the key again.' };
    return r.etapa === 'chave'
      ? { vai: 'Start with the key: click Royal Access Chamber and press the hotkey.', lembre: 'Green tiles only show with the card selected. Then the best one gets marked.' }
      : { vai: 'The key is already in the temple. Click a vault and press the hotkey.', lembre: 'Green tiles only show with the card selected. Then the best one gets marked.' };
  }
  if (r.etapa === 'architect')
    return {
      vai: falta('the Architect') + (r.falta ? '' : ' Kill it and place the key at its console.'),
      lembre: 'It only gives the key with the temple at level 75 or higher.' + porta,
    };
  return {
    vai: falta('the key and Atziri') + (r.falta ? ' Do not run for bosses yet.' : ''),
    lembre: 'Go through the key first, do not kill the Architect, and grab Atziri\'s Medallion.' + porta,
  };
}

/** Por que esta carta vai nesta casa, em uma linha. */
export function porque(j: JogadaTemplo): string {
  if (j.papel) return PAPEL[j.papel];
  const partes = j.sobe.map((s) => {
    if (s.virou) return `Garrison becomes ${nomeDaSala(s.sala)}`;
    return `${nomeDaSala(s.sala)} ${A_CONFERIR(s.sala, s.tier) ? 'should go up' : 'goes up'} to ${ROMANO[s.tier]}`;
  });
  if (j.sala === 'path') return partes.length ? `Carries power: ${partes.join(', ')}` : 'Opens a good tile near the corridor';
  if (j.entra > 1) partes.unshift(`Starts at ${ROMANO[j.entra]}`);
  else if (j.tier > 1) partes.unshift(`Reaches ${ROMANO[j.tier]} with the other cards`);
  if (partes.length) return partes.join('. ');
  if (j.sala === 'treasure_vault') return 'One more chest this run';
  if (j.sala === 'generator') return 'Powers the Paths around it';
  return j.ligacoes > 1 ? 'Protects its neighbours when the temple closes' : 'Decoy: may fall instead of a good room';
}

export const FORA: Record<GuiaTemplo['fora'][number]['motivo'], string> = {
  duvida: 'Card not recognised',
  outra_regra: 'The guide does not cover this card yet',
  path: 'Does not open a better tile right now',
  nao_compensa: 'Does not help the temple right now',
};

export const nomeDaSala = (id: string | undefined): string => (id ? (SALA[id]?.nome ?? id) : '');
export const nomeDaCarta = (id: string | undefined): string => (id ? (SALA[id]?.carta ?? nomeDaSala(id)) : '');
