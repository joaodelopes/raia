import { Rivers } from './rivers';
import { homeDef, type SettlementDef } from './settlement';
import type { ChapterId } from './sim/chapters';
import { SEATS, type Seat } from './sim/seats';
import { Terrain, type TerrainMeta } from './terrain';

/** Um sítio onde se joga: o relevo, a terra do jogador, o vizinho com quem se negoceia e para que lado fica Castela. */
export interface MapDef {
  /** Ficheiro em public/data (sem isto, o mapa de Marvão: terrain.f32 e rios.json). */
  file?: string;
  home: SettlementDef;
  neighbour: SettlementDef;
  /** Ponto na beira do mapa por onde a estrada real segue para Castela (lon, lat); sem isto, a nascente da vila. */
  castile?: [number, number];
  /** Traçado de um aqueduto, da serra para a vila (lon, lat). */
  aqueduct?: [number, number][];
}

const CASTELO_DE_VIDE: SettlementDef = { id: 'cvide', name: 'Castelo de Vide', lon: -7.4565, lat: 39.417, wallDrop: 22, castleAtHighEnd: false, outerHouses: 260, seed: 11, townBearing: 90, reachAhead: 150, reachBehind: 60, reachSide: 80, style: 'vide' };
const MARVAO: SettlementDef = { id: 'marvao', name: 'Marvão', lon: -7.377, lat: 39.394, wallDrop: 40, castleAtHighEnd: true, outerHouses: 40, seed: 7, townBearing: 160, reachAhead: 330, reachBehind: 45, reachSide: 95 };
const OUGUELA: SettlementDef = { id: 'ouguela', name: 'Ouguela', lon: -7.0318, lat: 39.0785, wallDrop: 16, castleAtHighEnd: true, outerHouses: 26, seed: 5, townBearing: 100, reachAhead: 110, reachBehind: 45, reachSide: 60, search: 160 };
const VILA_BOIM: SettlementDef = { id: 'vilaboim', name: 'Vila Boim', lon: -7.2797, lat: 38.873, wallDrop: 12, castleAtHighEnd: false, outerHouses: 120, seed: 9, townBearing: 60, reachAhead: 110, reachBehind: 60, reachSide: 70, search: 200 };

const start = (id: string, name: string, lon: number, lat: number, townBearing: number, more: Partial<SettlementDef> = {}): SettlementDef =>
  ({ ...homeDef({ id, name, lon, lat, town: townBearing } as Seat), ...more });

/** O mapa do jogo livre e da sala de rivais: Marvão ou um dos oito lugares, com Castelo de Vide por vizinho. */
export const homeMap = (seat: number): MapDef => ({ home: homeDef(SEATS[seat]), neighbour: CASTELO_DE_VIDE });

export const CHAPTER_MAPS: Record<ChapterId, MapDef> = {
  marvao: homeMap(0),
  vide: { file: 'mapa_vide', home: start('vide', 'Castelo de Vide', -7.4575, 39.4175, 130, { search: 160, style: 'vide' }), neighbour: MARVAO, castile: [-7.45, 39.459] },
  campomaior: { file: 'mapa_campomaior', home: start('campomaior', 'Campo Maior', -7.0715, 39.0108, 350, { search: 90, wallDrop: 26, style: 'campomaior' }), neighbour: OUGUELA },
  elvas: { file: 'mapa_elvas', home: start('elvas', 'Elvas', -7.1636, 38.8823, 190, { search: 120, style: 'elvas' }), neighbour: VILA_BOIM,
    // O vale a poente da vila, onde os arcos do da Amoreira chegam aos 31 m.
    aqueduct: [[-7.17769, 38.87887], [-7.17504, 38.87921], [-7.17273, 38.879], [-7.17134, 38.87963], [-7.16978, 38.87981]] }
};

/** Relevo e rios de um mapa. */
export async function loadMap(base: string, def: MapDef): Promise<{ terrain: Terrain; rivers: Rivers }> {
  if (!def.file) { const [terrain, rivers] = await Promise.all([Terrain.load(base), Rivers.load(base)]); return { terrain, rivers }; }
  const res = await fetch(`${base}data/${def.file}.json`);
  if (!res.ok) throw new Error(`${def.file}: ${res.status}`);
  const { meta, heights, lines } = (await res.json()) as { meta: TerrainMeta; heights: string; lines: number[][][] };
  // As alturas vêm em centímetros, cada uma como a diferença para a anterior (ver tools/mapas.py).
  const raw = atob(heights), out = new Float32Array(raw.length / 2);
  for (let i = 0, h = 0; i < out.length; i++) { h = (h + raw.charCodeAt(2 * i) + 256 * raw.charCodeAt(2 * i + 1)) & 0xffff; out[i] = meta.minH + h / 100; }
  return { terrain: new Terrain(meta, out), rivers: new Rivers(lines, meta.widthM / 2, meta.depthM / 2) };
}
