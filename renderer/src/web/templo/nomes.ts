import type { GuiaTemplo, JogadaTemplo } from '../background/bridge';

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
  currency_vault: { nome: 'Currency Vault' },
  lineage_gems_vault: { nome: 'Lineage Gems Vault' },
  augments_vault: { nome: 'Augments Vault' },
  tablets_vault: { nome: 'Tablets Vault' },
  uniques_vault: { nome: 'Uniques Vault' },
  extraction_chamber: { nome: 'Extraction Chamber' },
  terraforming_desert: { nome: 'Desert Terraforming' },
  terraforming_forest: { nome: 'Forest Terraforming' },
  terraforming_grass: { nome: 'Grass Terraforming' },
  terraforming_mountain: { nome: 'Mountain Terraforming' },
  terraforming_swamp: { nome: 'Swamp Terraforming' },
  terraforming_water: { nome: 'Water Terraforming' },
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
/** Uma fonte diz que a Alchemy Lab para no II: até conferir no jogo, o III dela sai como "deve". */
const A_CONFERIR = (sala: string, tier: number): boolean => sala === 'alchemy_lab' && tier >= 3;

/** Por que esta carta vai nesta casa, em uma linha. */
export function porque(j: JogadaTemplo): string {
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
