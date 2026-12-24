import type { Corps } from './corps';

// Dados do jogo: recursos e edifícios da fatia de Marvão. Tudo o que é "afinação" vive aqui.

export const RESOURCES = ['madeira', 'pedra', 'cereal', 'pao', 'queijo', 'enchidos', 'vinho', 'cortica', 'azeite', 'moeda', 'armas', 'polvora', 'canhao'] as const;
export type Resource = typeof RESOURCES[number];
export type Stock = Record<Resource, number>;

export type BuildingType =
  | 'camara' | 'castelo' | 'igreja' | 'casa' | 'lenhador' | 'pedreira' | 'quinta' | 'moinho' | 'padaria'
  | 'corticeiro' | 'mercado' | 'armeiro' | 'quartel' | 'tiro' | 'cavalos' | 'torre'
  | 'lagar' | 'misericordia' | 'polvorista' | 'fundicao' | 'baluarte'
  | 'estalagem' | 'comenda' | 'paco'
  | 'queijaria' | 'fumeiro' | 'adega'
  | 'fonte' | 'pelourinho' | 'cruzeiro' | 'jardim';

export interface BuildingDef {
  cost: Partial<Stock>;
  buildTime: number;            // segundos de jogo
  workers: number;              // colonos necessários
  housing?: number;             // população que aloja
  inputs?: Partial<Stock>;      // gastos por ciclo
  outputs?: Partial<Stock>;     // produzidos por ciclo
  cycle?: number;               // segundos por ciclo
  footprint: number;            // raio em metros (escolher com o rato, pó das obras)
  lot?: [number, number, number, number]; // lote: frente e fundo em quadrados da grelha; meio do lote (m) a partir do modelo
  turn?: number;                // quartos de volta do modelo quando a porta não está na frente dele
  door?: number;                // quadrados entre o meio do lote e a porta
  territory?: number;           // alarga o território (m)
  defence?: number;             // força defensiva própria
  recruits?: number;            // lugares para soldados: quem tem `trains` vai-os enchendo sozinho
  trains?: Corps;               // o único tipo de soldado que aqui se treina
  boost?: { type: BuildingType; by: number; serves: number }; // moinho: quanto mais depressa trabalham estas oficinas, e a quantas chega
  buildable: boolean;           // aparece no menu
  stages?: number;              // obra com sítio marcado no mapa, feita por fases (castelo)
  perks?: Partial<Pick<BuildingDef, 'territory' | 'recruits' | 'housing'>>[]; // o que cada fase traz, além da defesa
  growth?: number;              // multiplica o tempo entre chegadas de colonos (igreja)
  era?: number;                 // só se pode fazer a partir desta época (1 = século XVI, 2 = século XVII)
  charter?: 'comercio' | 'guerra' | 'diplomacia'; // só depois de um privilégio deste caminho
  heals?: number;               // parte das baixas que sobra quando há onde tratar os feridos
  guns?: number;                // canhões que leva (baluarte); não precisa de rua: encosta-se à muralha por fora
  beauty?: number;              // prestígio que dá à vila (o segundo igual já só dá metade)
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  camara:     { cost: {}, buildTime: 0, workers: 0, housing: 10, footprint: 12, lot: [5, 3, 0, 3.2], territory: 650, defence: 2, buildable: false },
  casa:       { cost: { madeira: 3, pedra: 2 }, buildTime: 20, workers: 0, housing: 4, footprint: 7, lot: [3, 3, 0, 2.4], buildable: true },
  lenhador:   { cost: { madeira: 2 }, buildTime: 15, workers: 1, outputs: { madeira: 1 }, cycle: 10, footprint: 8, lot: [3, 3, -0.7, 3.2], buildable: true },
  pedreira:   { cost: { madeira: 3 }, buildTime: 20, workers: 1, outputs: { pedra: 1 }, cycle: 18, footprint: 9, lot: [3, 3, 0, 1.7], buildable: true },
  quinta:     { cost: { madeira: 3, pedra: 1 }, buildTime: 25, workers: 1, outputs: { cereal: 3 }, cycle: 30, footprint: 16, lot: [5, 5, 0.35, 5.5], door: -1, buildable: true },
  moinho:     { cost: { madeira: 2, pedra: 3 }, buildTime: 25, workers: 1, boost: { type: 'padaria', by: 0.5, serves: 2 }, footprint: 7, lot: [3, 3, 0, 2.3], buildable: true },
  padaria:    { cost: { madeira: 3, pedra: 2 }, buildTime: 25, workers: 1, inputs: { cereal: 1 }, outputs: { pao: 2 }, cycle: 15, footprint: 8, lot: [3, 3, -0.5, 3.6], buildable: true },
  corticeiro: { cost: { madeira: 2, pedra: 1 }, buildTime: 20, workers: 1, outputs: { cortica: 1 }, cycle: 20, footprint: 9, lot: [3, 3, 0.7, 2.8], buildable: true },
  mercado:    { cost: { madeira: 4, pedra: 4 }, buildTime: 35, workers: 1, inputs: { cortica: 2 }, outputs: { moeda: 3 }, cycle: 20, footprint: 11, lot: [3, 3, 0, 4.2], buildable: true },
  armeiro:    { cost: { madeira: 3, pedra: 3 }, buildTime: 30, workers: 1, inputs: { madeira: 2 }, outputs: { armas: 1 }, cycle: 20, footprint: 8, lot: [3, 3, -0.2, 4.6], buildable: true },
  // Cada um treina só o seu tipo de soldado; o que custa e quanto demora cada homem está em corps.ts (DRILL).
  quartel:    { cost: { madeira: 5, pedra: 6 }, buildTime: 40, workers: 0, trains: 'lanca', recruits: 8, footprint: 12, lot: [5, 3, 5, 2.7], buildable: true },
  tiro:       { cost: { madeira: 7, pedra: 4 }, buildTime: 40, workers: 0, trains: 'besta', recruits: 8, footprint: 12, lot: [5, 3, 5, 2.7], buildable: true },
  cavalos:    { cost: { madeira: 8, pedra: 10, moeda: 4 }, buildTime: 45, workers: 0, trains: 'cavalo', recruits: 8, footprint: 12, lot: [5, 3, 5, 2.7], buildable: true },
  torre:      { cost: { madeira: 2, pedra: 6 }, buildTime: 35, workers: 1, territory: 320, defence: 2, footprint: 6, lot: [3, 3, 0.7, 4], buildable: true },
  igreja:     { cost: { madeira: 6, pedra: 10, moeda: 10 }, buildTime: 60, workers: 0, growth: 0.6, beauty: 5, footprint: 15, lot: [5, 5, 0.1, 0.6], turn: 1, buildable: true },
  // Torre de menagem: vê-se longe, alarga o território; cerca: abriga mais tropa; torres e cisterna: água para mais gente.
  castelo:    { cost: { madeira: 6, pedra: 14 }, buildTime: 50, workers: 0, defence: 4, footprint: 40, stages: 3, perks: [{ territory: 850 }, { recruits: 6 }, { housing: 10 }], buildable: true },
  // Século XVI
  lagar:        { cost: { madeira: 4, pedra: 4 }, buildTime: 30, workers: 1, outputs: { azeite: 1 }, cycle: 15, footprint: 9, lot: [3, 3, 0.3, 2.4], era: 1, buildable: true },
  misericordia: { cost: { madeira: 6, pedra: 10, moeda: 12 }, buildTime: 50, workers: 0, heals: 0.5, beauty: 3, footprint: 12, lot: [5, 3, -1.1, 3.6], era: 1, buildable: true },
  polvorista:   { cost: { madeira: 4, pedra: 6, moeda: 6 }, buildTime: 35, workers: 1, inputs: { madeira: 1, moeda: 1 }, outputs: { polvora: 2 }, cycle: 20, footprint: 8, lot: [3, 3, 0.1, 3.3], era: 1, buildable: true },
  // Século XVII
  fundicao:     { cost: { madeira: 6, pedra: 10, moeda: 12 }, buildTime: 45, workers: 1, inputs: { madeira: 3, pedra: 2, moeda: 4 }, outputs: { canhao: 1 }, cycle: 45, footprint: 10, lot: [3, 3, 0.4, 3.7], era: 2, buildable: true },
  baluarte:     { cost: { madeira: 3, pedra: 16 }, buildTime: 50, workers: 0, defence: 2, guns: 2, footprint: 18, era: 2, buildable: true },
  // Dos privilégios: um por cada caminho. A estalagem põe mais uma récua na estrada, a comenda treina cavaleiros, e do paço cuida-se da amizade.
  estalagem:    { cost: { madeira: 6, pedra: 5 }, buildTime: 35, workers: 1, inputs: { pao: 1 }, outputs: { moeda: 2 }, cycle: 24, footprint: 11, lot: [5, 3, 0.7, 3.6], charter: 'comercio', buildable: true },
  comenda:      { cost: { madeira: 6, pedra: 12 }, buildTime: 45, workers: 0, trains: 'cavalo', recruits: 6, defence: 3, footprint: 13, lot: [5, 3, 5, 5], charter: 'guerra', buildable: true },
  paco:         { cost: { madeira: 8, pedra: 12, moeda: 8 }, buildTime: 50, workers: 0, housing: 8, growth: 0.85, beauty: 4, footprint: 13, lot: [5, 3, 0, 4], charter: 'diplomacia', buildable: true },
  // Petiscos: cada um tem a sua estação, e servem para a merenda das oficinas.
  queijaria:    { cost: { madeira: 4, pedra: 3 }, buildTime: 25, workers: 1, outputs: { queijo: 1 }, cycle: 22, footprint: 9, lot: [3, 3, 0, 1.6], beauty: 2, buildable: true },
  fumeiro:      { cost: { madeira: 3, pedra: 4 }, buildTime: 25, workers: 1, inputs: { madeira: 1 }, outputs: { enchidos: 2 }, cycle: 38, footprint: 9, lot: [3, 3, 0, 1.2], beauty: 2, buildable: true },
  adega:        { cost: { madeira: 5, pedra: 4 }, buildTime: 30, workers: 1, outputs: { vinho: 1 }, cycle: 22, footprint: 9, lot: [3, 3, 0, 1.6], beauty: 2, buildable: true },
  // Enfeites: não trabalham nem alojam ninguém, mas dão gosto de ver.
  fonte:        { cost: { pedra: 8, moeda: 5 }, buildTime: 25, workers: 0, footprint: 4, lot: [1, 1, 0, 0], beauty: 4, buildable: true },
  pelourinho:   { cost: { pedra: 6, moeda: 4 }, buildTime: 25, workers: 0, footprint: 4, lot: [1, 1, 0, 0], beauty: 3, buildable: true },
  cruzeiro:     { cost: { pedra: 5, moeda: 2 }, buildTime: 20, workers: 0, footprint: 4, lot: [1, 1, 0, 0], beauty: 2, buildable: true },
  jardim:       { cost: { madeira: 5, pedra: 6, moeda: 8 }, buildTime: 35, workers: 0, footprint: 9, lot: [3, 3, 0, 0], beauty: 6, buildable: true }
};

/** Obras de melhorar um edifício: o que custam, quanto demoram e o que ele passa a ter (o que não vier aqui fica igual). */
export interface Upgrade extends Partial<Pick<BuildingDef, 'housing' | 'recruits' | 'defence' | 'territory'>> { cost: Partial<Stock>; seconds: number; /** Quantas vezes mais depressa trabalha. */ speed?: number; /** Moinho: a ajuda que passa a dar às padarias. */ boost?: number }
const SHOP: [Upgrade, Upgrade] = [
  { cost: { madeira: 3, pedra: 4 }, seconds: 25, speed: 1.5 },
  { cost: { madeira: 5, pedra: 8, moeda: 6 }, seconds: 40, speed: 2 }
];
const CAMP: [Upgrade, Upgrade] = [
  { cost: { madeira: 5, pedra: 8, moeda: 4 }, seconds: 30, recruits: 12, speed: 1.3 },
  { cost: { madeira: 8, pedra: 14, moeda: 10 }, seconds: 45, recruits: 16, speed: 1.6 }
];
/** O segundo e o terceiro nível de cada edifício. */
export const LEVELS: Partial<Record<BuildingType, [Upgrade, Upgrade]>> = {
  casa: [{ cost: { madeira: 2, pedra: 3 }, seconds: 20, housing: 6 }, { cost: { madeira: 4, pedra: 7, moeda: 4 }, seconds: 35, housing: 9 }],
  lenhador: SHOP, pedreira: SHOP, quinta: SHOP, padaria: SHOP, corticeiro: SHOP, mercado: SHOP, armeiro: SHOP, lagar: SHOP, polvorista: SHOP, fundicao: SHOP, queijaria: SHOP, fumeiro: SHOP, adega: SHOP,
  moinho: [{ cost: { madeira: 3, pedra: 4 }, seconds: 25, boost: 0.75 }, { cost: { madeira: 5, pedra: 8, moeda: 6 }, seconds: 40, boost: 1 }],
  quartel: CAMP, tiro: CAMP, cavalos: CAMP,
  torre: [{ cost: { madeira: 2, pedra: 7 }, seconds: 30, defence: 3, territory: 370 }, { cost: { madeira: 4, pedra: 12, moeda: 5 }, seconds: 45, defence: 5, territory: 420 }]
};
/** Onde se treina cada tipo de soldado. */
export const CAMPS: Record<Corps, BuildingType> = { lanca: 'quartel', besta: 'tiro', cavalo: 'cavalos' };
/** Época a partir da qual se chega ao terceiro nível, nas partidas em que o tempo passa. */
export const TOP_ERA = 1;

/** Mudar um edifício de sítio não gasta materiais, mas parte da obra tem de ser feita outra vez. */
export const MOVE = { built: 0.5 };
/** Quanto tempo de jogo (s) se pode desfazer uma obra com os materiais todos de volta, e quantas se guardam. */
export const UNDO = { seconds: 120, steps: 12 };

/** Muralha: desenha-se no chão como as estradas e vai-se erguendo quadrado a quadrado, com a pedra que houver. */
export const WALL = {
  perStone: 2,      // quadrados que uma pedra faz
  seconds: 1.1,     // tempo de cada quadrado
  reserve: 6,       // pedras que ficam sempre no armazém para outras obras
  defence: 8        // o que uma muralha fechada soma à defesa de quem está lá dentro
};

export const START_STOCK: Stock = { ...emptyStock(), madeira: 24, pedra: 16, pao: 12, moeda: 6 };

export const BALANCE = {
  startSettlers: 8,
  startSoldiers: 2,
  breadPerSettlerPerMinute: 0.1,   // 10 colonos comem 1 pão por minuto
  recruitBread: 5,                 // com menos pão do que isto, o quartel espera
  growthEvery: 25,                 // segundos para nascer/chegar um colono se houver casa e pão
  carrierSpeed: 7.5,               // m/s pela rua (acelerado, ao estilo dos jogos do género)
  threatPerMinute: 8,               // ameaça base
  threatPerWealth: 0.02,           // por unidade de recursos guardados, por minuto
  threatWealthMax: 300,            // daí para cima, mais riqueza não os traz mais depressa
  raidAt: 100,
  raidBase: 3, raidGrowth: 2,      // soldados castelhanos na incursão n: base + growth*n
  raiderSpeed: 5,
  /** Lenha que a Câmara vai juntando (madeira por segundo) quando não há lenhador nem madeira para o fazer. */
  twigs: 0.1,
  soldierSpeed: 7,
  firstRaidGrace: 300              // segundos sem incursões no início
};

/** Um paço onde receber quem vem de Castelo de Vide: segundos por cada ponto de amizade, e até onde ela sobe sozinha. */
export const COURT = { seconds: 40, most: 60 };

/** Com isto guardado, quem o faz descansa: assim as armas não comem a madeira toda. */
export const ENOUGH: Partial<Stock> = { armas: 16, polvora: 40, canhao: 6, queijo: 24, enchidos: 24, vinho: 24 };

/** Pólvora e canhões. */
export const POWDER = {
  arms: [1, 1.25, 1.5],            // quanto vale um soldado em cada época, se houver pólvora (besta, arcabuz, mosquete)
  foe: [1, 1.3, 1.7],              // e um castelhano, que traz sempre a dele
  perMen: 4,                       // homens que uma medida de pólvora serve numa luta
  gun: 3,                          // o que cada canhão montado num baluarte soma à defesa
  mount: 10                        // segundos para pôr um canhão no sítio
};

/** Lutar em campo aberto, longe da defesa da vila. */
export const FIELD = {
  reach: 70,                       // metros a que a tropa parada num sítio sai ao caminho de quem passa
  contact: 14,                     // e a que se começa a lutar
  still: 0.15,                     // vantagem de quem espera formado
  rise: 20, high: 0.35, low: -0.25, // metros de altura que valem uma vantagem inteira, e os limites dela
  tower: 130,                      // metros até onde uma torre nossa ajuda
  present: 90                      // mais longe do que isto, a tropa não chega a tempo de defender a vila
};

export function emptyStock(): Stock {
  return Object.fromEntries(RESOURCES.map(r => [r, 0])) as Stock;
}
