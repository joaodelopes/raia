// Dados do jogo: recursos e edifícios da fatia de Marvão. Tudo o que é "afinação" vive aqui.

export const RESOURCES = ['madeira', 'pedra', 'cereal', 'farinha', 'pao', 'cortica', 'moeda', 'armas'] as const;
export type Resource = typeof RESOURCES[number];
export type Stock = Record<Resource, number>;

export type BuildingType =
  | 'camara' | 'castelo' | 'igreja' | 'casa' | 'lenhador' | 'pedreira' | 'quinta' | 'moinho' | 'padaria'
  | 'corticeiro' | 'mercado' | 'armeiro' | 'quartel' | 'torre';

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
  recruits?: number;            // quartel: transforma colonos em soldados, até este número por quartel
  buildable: boolean;           // aparece no menu
  stages?: number;              // obra com sítio marcado no mapa, feita por fases (castelo)
  perks?: Partial<Pick<BuildingDef, 'territory' | 'recruits' | 'housing'>>[]; // o que cada fase traz, além da defesa
  growth?: number;              // multiplica o tempo entre chegadas de colonos (igreja)
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  camara:     { cost: {}, buildTime: 0, workers: 0, housing: 10, footprint: 12, lot: [5, 3, 0, 3.2], territory: 650, defence: 2, buildable: false },
  casa:       { cost: { madeira: 3, pedra: 2 }, buildTime: 20, workers: 0, housing: 4, footprint: 7, lot: [3, 3, 0, 2.4], buildable: true },
  lenhador:   { cost: { madeira: 2 }, buildTime: 15, workers: 1, outputs: { madeira: 1 }, cycle: 10, footprint: 8, lot: [3, 3, -0.7, 3.2], buildable: true },
  pedreira:   { cost: { madeira: 3 }, buildTime: 20, workers: 1, outputs: { pedra: 1 }, cycle: 18, footprint: 9, lot: [3, 3, 0, 1.7], buildable: true },
  quinta:     { cost: { madeira: 3, pedra: 1 }, buildTime: 25, workers: 1, outputs: { cereal: 2 }, cycle: 30, footprint: 16, lot: [5, 5, 0.35, 5.5], door: -1, buildable: true },
  moinho:     { cost: { madeira: 2, pedra: 3 }, buildTime: 25, workers: 1, inputs: { cereal: 1 }, outputs: { farinha: 1 }, cycle: 12, footprint: 7, lot: [3, 3, 0, 2.3], buildable: true },
  padaria:    { cost: { madeira: 3, pedra: 2 }, buildTime: 25, workers: 1, inputs: { farinha: 1 }, outputs: { pao: 2 }, cycle: 15, footprint: 8, lot: [3, 3, -0.5, 3.6], buildable: true },
  corticeiro: { cost: { madeira: 2, pedra: 1 }, buildTime: 20, workers: 1, outputs: { cortica: 1 }, cycle: 20, footprint: 9, lot: [3, 3, 0.7, 2.8], buildable: true },
  mercado:    { cost: { madeira: 4, pedra: 4 }, buildTime: 35, workers: 1, inputs: { cortica: 2 }, outputs: { moeda: 3 }, cycle: 20, footprint: 11, lot: [3, 3, 0, 4.2], buildable: true },
  armeiro:    { cost: { madeira: 3, pedra: 3 }, buildTime: 30, workers: 1, inputs: { madeira: 2 }, outputs: { armas: 1 }, cycle: 20, footprint: 8, lot: [3, 3, -0.2, 4.6], buildable: true },
  quartel:    { cost: { madeira: 5, pedra: 6 }, buildTime: 40, workers: 0, inputs: { pao: 1, armas: 1, moeda: 2 }, cycle: 15, recruits: 8, footprint: 12, lot: [5, 3, 5, 2.7], buildable: true },
  torre:      { cost: { madeira: 2, pedra: 6 }, buildTime: 35, workers: 1, territory: 320, defence: 2, footprint: 6, lot: [3, 3, 0.7, 4], buildable: true },
  igreja:     { cost: { madeira: 6, pedra: 10, moeda: 10 }, buildTime: 60, workers: 0, growth: 0.6, footprint: 15, lot: [5, 5, 0.1, 0.6], turn: 1, buildable: true },
  // Torre de menagem: vê-se longe, alarga o território; cerca: abriga mais tropa; torres e cisterna: água para mais gente.
  castelo:    { cost: { madeira: 6, pedra: 14 }, buildTime: 50, workers: 0, defence: 4, footprint: 40, stages: 3, perks: [{ territory: 850 }, { recruits: 6 }, { housing: 10 }], buildable: true }
};

/** Muralha: desenha-se no chão como as estradas e vai-se erguendo quadrado a quadrado, com a pedra que houver. */
export const WALL = {
  perStone: 2,      // quadrados que uma pedra faz
  seconds: 1.1,     // tempo de cada quadrado
  reserve: 6,       // pedras que ficam sempre no armazém para outras obras
  defence: 8        // o que uma muralha fechada soma à defesa de quem está lá dentro
};

export const START_STOCK: Stock = { madeira: 24, pedra: 16, cereal: 0, farinha: 0, pao: 12, cortica: 0, moeda: 6, armas: 0 };

export const BALANCE = {
  startSettlers: 8,
  startSoldiers: 2,
  breadPerSettlerPerMinute: 0.1,   // 10 colonos comem 1 pão por minuto
  growthEvery: 25,                 // segundos para nascer/chegar um colono se houver casa e pão
  carrierSpeed: 7.5,               // m/s pela rua (acelerado, ao estilo dos jogos do género)
  threatPerMinute: 8,               // ameaça base
  threatPerWealth: 0.02,           // por unidade de recursos guardados, por minuto
  raidAt: 100,
  raidBase: 3, raidGrowth: 2,      // soldados castelhanos na incursão n: base + growth*n
  raiderSpeed: 5,
  /** Lenha que a Câmara vai juntando (madeira por segundo) quando não há lenhador nem madeira para o fazer. */
  twigs: 0.1,
  soldierSpeed: 7,
  firstRaidGrace: 300              // segundos sem incursões no início
};

export function emptyStock(): Stock {
  return { madeira: 0, pedra: 0, cereal: 0, farinha: 0, pao: 0, cortica: 0, moeda: 0, armas: 0 };
}
