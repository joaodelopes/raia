// Dados do jogo: recursos e edifícios da fatia de Marvão. Tudo o que é "afinação" vive aqui.

export const RESOURCES = ['madeira', 'pedra', 'cereal', 'farinha', 'pao', 'cortica', 'moeda', 'armas'] as const;
export type Resource = typeof RESOURCES[number];
export type Stock = Record<Resource, number>;

export type BuildingType =
  | 'camara' | 'castelo' | 'muralha' | 'igreja' | 'casa' | 'lenhador' | 'pedreira' | 'quinta' | 'moinho' | 'padaria'
  | 'corticeiro' | 'mercado' | 'armeiro' | 'quartel' | 'torre';

export interface BuildingDef {
  cost: Partial<Stock>;
  buildTime: number;            // segundos de jogo
  workers: number;              // colonos necessários
  housing?: number;             // população que aloja
  inputs?: Partial<Stock>;      // gastos por ciclo
  outputs?: Partial<Stock>;     // produzidos por ciclo
  cycle?: number;               // segundos por ciclo
  footprint: number;            // raio em metros para colocação
  territory?: number;           // alarga o território (m)
  defence?: number;             // força defensiva própria
  recruits?: number;            // quartel: transforma colonos em soldados, até este número por quartel
  buildable: boolean;           // aparece no menu
  stages?: number;              // obra com sítio marcado no mapa, feita por fases (castelo, muralhas)
  growth?: number;              // multiplica o tempo entre chegadas de colonos (igreja)
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  camara:     { cost: {}, buildTime: 0, workers: 0, housing: 10, footprint: 12, territory: 650, defence: 2, buildable: false },
  casa:       { cost: { madeira: 3, pedra: 2 }, buildTime: 20, workers: 0, housing: 4, footprint: 7, buildable: true },
  lenhador:   { cost: { madeira: 2 }, buildTime: 15, workers: 1, outputs: { madeira: 1 }, cycle: 10, footprint: 8, buildable: true },
  pedreira:   { cost: { madeira: 3 }, buildTime: 20, workers: 1, outputs: { pedra: 1 }, cycle: 18, footprint: 9, buildable: true },
  quinta:     { cost: { madeira: 3, pedra: 1 }, buildTime: 25, workers: 1, outputs: { cereal: 2 }, cycle: 30, footprint: 16, buildable: true },
  moinho:     { cost: { madeira: 2, pedra: 3 }, buildTime: 25, workers: 1, inputs: { cereal: 1 }, outputs: { farinha: 1 }, cycle: 12, footprint: 7, buildable: true },
  padaria:    { cost: { madeira: 3, pedra: 2 }, buildTime: 25, workers: 1, inputs: { farinha: 1 }, outputs: { pao: 2 }, cycle: 15, footprint: 8, buildable: true },
  corticeiro: { cost: { madeira: 2, pedra: 1 }, buildTime: 20, workers: 1, outputs: { cortica: 1 }, cycle: 20, footprint: 9, buildable: true },
  mercado:    { cost: { madeira: 4, pedra: 4 }, buildTime: 35, workers: 1, inputs: { cortica: 2 }, outputs: { moeda: 3 }, cycle: 20, footprint: 11, buildable: true },
  armeiro:    { cost: { madeira: 3, pedra: 3 }, buildTime: 30, workers: 1, inputs: { madeira: 2 }, outputs: { armas: 1 }, cycle: 20, footprint: 8, buildable: true },
  quartel:    { cost: { madeira: 5, pedra: 6 }, buildTime: 40, workers: 0, inputs: { pao: 1, armas: 1, moeda: 2 }, cycle: 15, recruits: 8, footprint: 12, buildable: true },
  torre:      { cost: { madeira: 2, pedra: 6 }, buildTime: 35, workers: 1, territory: 320, defence: 2, footprint: 6, buildable: true },
  igreja:     { cost: { madeira: 6, pedra: 10, moeda: 10 }, buildTime: 60, workers: 0, growth: 0.6, footprint: 15, buildable: true },
  castelo:    { cost: { madeira: 6, pedra: 14 }, buildTime: 50, workers: 0, defence: 4, footprint: 40, stages: 3, buildable: true },
  muralha:    { cost: { madeira: 4, pedra: 12 }, buildTime: 45, workers: 0, defence: 2, footprint: 8, stages: 4, buildable: true }
};

export const START_STOCK: Stock = { madeira: 24, pedra: 16, cereal: 0, farinha: 0, pao: 12, cortica: 0, moeda: 6, armas: 0 };

export const BALANCE = {
  startSettlers: 8,
  startSoldiers: 2,
  breadPerSettlerPerMinute: 0.1,   // 10 colonos comem 1 pão por minuto
  growthEvery: 25,                 // segundos para nascer/chegar um colono se houver casa e pão
  carrierSpeed: 6,                 // m/s (acelerado, ao estilo dos jogos do género)
  gap: 12,                         // espaço livre (m) entre edifícios: cabe uma rua e respira-se
  threatPerMinute: 8,               // ameaça base
  threatPerWealth: 0.02,           // por unidade de recursos guardados, por minuto
  raidAt: 100,
  raidBase: 3, raidGrowth: 2,      // soldados castelhanos na incursão n: base + growth*n
  raiderSpeed: 3.5,
  firstRaidGrace: 300              // segundos sem incursões no início
};

export function emptyStock(): Stock {
  return { madeira: 0, pedra: 0, cereal: 0, farinha: 0, pao: 0, cortica: 0, moeda: 0, armas: 0 };
}
