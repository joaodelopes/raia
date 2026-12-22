/** Um dos oito sítios da sala: um monte a sério, ao pé de uma terra a sério. */
export interface Seat { id: string; name: string; lon: number; lat: number; color: string; town: number; x: number; z: number }

/** Quantos jogadores cabem na sala. */
export const SEATS_MAX = 8;

/**
 * Os oito lugares da sala de rivais, todos no mapa de Marvão e Castelo de Vide. `town` é o rumo (graus) do cume
 * para onde a vila cresce; `x`, `z` é onde fica a Câmara no mapa (m), medido uma vez. Castelo de Vide fica de fora: é o vizinho com quem todos negoceiam.
 */
export const SEATS: Seat[] = [
  { id: 'marvao', name: 'Marvão', lon: -7.377, lat: 39.394, color: '#e5484d', town: 160, x: 2741, z: -513 },
  { id: 'escusa', name: 'Escusa', lon: -7.4092, lat: 39.3927, color: '#2f7de1', town: 200, x: 329, z: -527 },
  { id: 'aramenha', name: 'Aramenha', lon: -7.385, lat: 39.3775, color: '#f2b705', town: 200, x: 2527, z: -2623 },
  { id: 'areias', name: 'Santo António das Areias', lon: -7.3407, lat: 39.4128, color: '#30a46c', town: 270, x: 5827, z: 1737 },
  { id: 'galegos', name: 'Galegos', lon: -7.345, lat: 39.3765, color: '#8e4ec6', town: 270, x: 5749, z: -2483 },
  { id: 'espada', name: 'Porto da Espada', lon: -7.3585, lat: 39.3622, color: '#f76b15', town: 0, x: 4641, z: -3799 },
  { id: 'carreiras', name: 'Carreiras', lon: -7.427, lat: 39.366, color: '#12a5a5', town: 20, x: -1083, z: -3357 },
  { id: 'abegoa', name: 'Abegoa', lon: -7.387, lat: 39.4235, color: '#e550a5', town: 180, x: 1569, z: 2188 }
];

/** Como o sítio se chama para os jogadores: A a H. O nome verdadeiro (`name`) não aparece na sala. */
export const seatLetter = (seat: number) => String.fromCharCode(65 + seat);
