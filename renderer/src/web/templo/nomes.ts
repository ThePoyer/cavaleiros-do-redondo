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
  juatalotli: { nome: "Juatalotli's", faz: 'Cadeado: segura uma sala no fechamento' },
  quipolatl: { nome: "Quipolatl's", faz: 'Sobe o tier de uma sala' },
  uromoti: { nome: "Uromoti's", faz: 'Uma sala a mais para colocar' },
  estazunti: { nome: "Estazunti's", faz: 'Uma Restricted Room a mais, depois do Architect' },
  puhuarte: { nome: "Puhuarte's", faz: 'Troca as cartas que sobraram' },
  hayoxi: { nome: "Hayoxi's", faz: 'Troca uma Restricted Room' },
  zantipi: { nome: "Zantipi's", faz: 'Mais um modificador de Waystone no templo' },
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
  duvida: 'Não reconheci: veja no jogo qual é',
  nao_compensa: 'Guarde: não melhora o templo agora',
  so_console: 'Guarde para o console do Architect',
  sem_sobra: 'Guarde para uma mão ruim',
  templo_aberto: 'Só no console de fora, antes da próxima run: com o templo aberto o jogo não deixa',
};

/** O que fazer com um medalhão, em uma linha. `tipo`: o nome curto dele no leitor ("quipolatl"). */
export function usoDoMedalhao(u: UsoMedalhao, tipo: string): string {
  if (u.porque) return GUARDAR[u.porque];
  switch (tipo) {
    case 'quipolatl':
      return `${nomeNoTabuleiro(u.sala, (u.tier ?? 2) - 1)} sobe para ${ROMANO[u.tier ?? 2]}` + (u.iv ? ' (o IV pede o notable Transcendent Progress)' : '');
    case 'juatalotli':
      return `${nomeNoTabuleiro(u.sala, u.tier ?? 1)} não cai no próximo fechamento`;
    case 'puhuarte':
      return `Por último: troca ${u.troca === 1 ? 'a carta que sobrou' : `as ${u.troca} cartas que sobraram`}. Depois aperte a tecla de novo.`;
    case 'estazunti':
      return 'Antes de escolher: uma Restricted Room a mais neste console';
    case 'hayoxi':
      return 'Se quiser: troca uma carta sem uso (Extraction, Terraforming) por outra';
    case 'zantipi':
      return 'Se quiser, antes de abrir: +1 modificador de Waystone por 10 templos. Mais perigo, mais loot.';
    default:
      return MEDALHAO[tipo]?.faz ?? '';
  }
}
/** Uma fonte diz que a Alchemy Lab para no II: até conferir no jogo, o III dela sai como "deve". */
const A_CONFERIR = (sala: string, tier: number): boolean => sala === 'alchemy_lab' && tier >= 3;

const PAPEL: Record<NonNullable<JogadaTemplo['papel']>, string> = {
  linha: 'Caminho desta run',
  proxima: 'Já adianta a próxima run',
  isca: 'Isca: cai no lugar da linha',
  chave: 'A chave, na casa verde com o caminho mais curto',
  perto: 'Cofre perto da linha: saqueia na run da Atziri',
  canto: 'No canto: a próxima chave cai perto da linha',
};

/** No console do Architect, o que cada carta é, antes de ele escolher uma. */
export const CONSELHO: Record<'chave' | 'perto' | 'canto', string> = {
  chave: 'Primeiro: a chave da Atziri',
  perto: 'Cofre: vai perto da linha',
  canto: 'Sem uso na corrida: vai no canto',
};

/** O objetivo Atziri em duas frases: onde ir nesta run e o que não esquecer. */
export function destaRun(r: NonNullable<GuiaTemplo['run']>, marcou = false): { vai: string; lembre: string } {
  const falta = (ate: string): string => (r.falta ? `${r.falta === 1 ? 'Falta 1 carta' : `Faltam ${r.falta} cartas`} para a linha chegar ${ate}.` : `A linha já chega ${ate}.`);
  const porta = r.limpar > 1 ? ` Limpe umas ${r.limpar} salas para a porta abrir.` : '';
  if (r.etapa === 'chave' || r.etapa === 'console') {
    if (marcou) return { vai: 'Ponha a carta na casa 1.', lembre: 'Depois clique na próxima carta e aperte a tecla de novo.' };
    return r.etapa === 'chave'
      ? { vai: 'Comece pela chave: clique na Royal Access Chamber e aperte a tecla.', lembre: 'As casas verdes só aparecem com a carta selecionada. Aí eu marco a melhor.' }
      : { vai: 'A chave já está no templo. Clique num cofre e aperte a tecla.', lembre: 'As casas verdes só aparecem com a carta selecionada. Aí eu marco a melhor.' };
  }
  if (r.etapa === 'architect')
    return {
      vai: falta('no Architect') + (r.falta ? '' : ' Mate e ponha a chave pelo console dele.'),
      lembre: 'Ele só libera a chave com o templo no nível 75 ou mais.' + porta,
    };
  return {
    vai: falta('na chave e na Atziri') + (r.falta ? ' Não rode para matar chefe ainda.' : ''),
    lembre: 'Passe na chave primeiro, não mate o Architect e pegue o Atziri\'s Medallion.' + porta,
  };
}

/** Por que esta carta vai nesta casa, em uma linha. */
export function porque(j: JogadaTemplo): string {
  if (j.papel) return PAPEL[j.papel];
  const partes = j.sobe.map((s) => {
    if (s.virou) return `Garrison vira ${nomeDaSala(s.sala)}`;
    return `${nomeDaSala(s.sala)} ${A_CONFERIR(s.sala, s.tier) ? 'deve subir' : 'sobe'} para ${ROMANO[s.tier]}`;
  });
  if (j.sala === 'path') return partes.length ? `Leva a energia: ${partes.join(', ')}` : 'Abre casa boa perto do corredor';
  if (j.entra > 1) partes.unshift(`Já entra no ${ROMANO[j.entra]}`);
  else if (j.tier > 1) partes.unshift(`Chega ao ${ROMANO[j.tier]} com as outras cartas`);
  if (partes.length) return partes.join('. ');
  if (j.sala === 'treasure_vault') return 'Um baú a mais nesta run';
  if (j.sala === 'generator') return 'Leva energia aos Paths em volta';
  return j.ligacoes > 1 ? 'Segura as salas vizinhas no fechamento' : 'Isca: pode cair no lugar de uma sala boa';
}

export const FORA: Record<GuiaTemplo['fora'][number]['motivo'], string> = {
  duvida: 'Não reconheci esta carta',
  outra_regra: 'O guia ainda não cobre esta carta',
  path: 'Não abre casa melhor agora',
  nao_compensa: 'Não melhora o templo agora',
};

export const nomeDaSala = (id: string | undefined): string => (id ? (SALA[id]?.nome ?? id) : '');
export const nomeDaCarta = (id: string | undefined): string => (id ? (SALA[id]?.carta ?? nomeDaSala(id)) : '');
