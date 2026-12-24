/**
 * Proporções de desenho animado, aplicadas aos modelos do Blender quando são carregados: as paredes
 * abrem para cima, os telhados crescem e as torres acabam numa coroa larga com ameias grandes. A base
 * fica igual, por isso os trabalhadores, os terreiros e as ruas continuam a bater certo.
 */
interface Shape {
  /** Eixo à volta do qual a forma abre (coordenadas locais x, z). */
  cx?: number; cz?: number;
  /** Quanto abre por metro de altura. */
  flare?: number;
  /** A partir desta altura (topo das paredes ou base das ameias) o que está acima cresce em altura. */
  from?: number; grow?: number;
  /** Coroa: alarga entre estas duas alturas até este fator. */
  crown?: [number, number, number];
}

const HOUSE: Shape = { flare: 0.032, grow: 1.32 };
const SHAPES: Record<string, Shape> = {
  lenhador: { cx: -2.2, cz: 1.4, flare: 0.035, from: 3.1, grow: 1.35 },
  quinta: { cx: -6.5, cz: 1.0, flare: 0.034, from: 3.5, grow: 1.35 },
  padaria: { cx: -2.4, cz: 0.4, flare: 0.034, from: 3.7, grow: 1.35 },
  armeiro: { cx: 1.4, cz: 0.8, flare: 0.034, from: 3.8, grow: 1.35 },
  quartel: { cx: 0, cz: 2.2, flare: 0.024, from: 6.3, grow: 1.35 },
  queijaria: { cx: -2.6, cz: 1.4, flare: 0.034, from: 3.6, grow: 1.35 }, fumeiro: { cx: 2.6, cz: 1.6, flare: 0.034, from: 3.5, grow: 1.35 }, adega: { cx: -2.4, cz: 2.3, flare: 0.03, from: 4.2, grow: 1.35 },
  tiro: { cx: -5, cz: 2.7, flare: 0.034, from: 3.6, grow: 1.35 }, cavalos: { flare: 0.02, from: 3.7, grow: 1.2 },
  igreja: { flare: 0.006, from: 12, grow: 1.1 },
  moinho: { flare: 0.012, from: 10, grow: 1.45 },
  lagar: { cx: -3.2, cz: 1.6, flare: 0.034, from: 3.6, grow: 1.35 },
  misericordia: { flare: 0.012, from: 8, grow: 1.2 },
  polvorista: { cx: -3, cz: 2.2, flare: 0.02, from: 3.1, grow: 1.3 },
  fundicao: { cx: -4.2, cz: 2.6, flare: 0.014, from: 3.7, grow: 1.12 },
  torre: { from: 15.2, grow: 1.35, crown: [8, 14, 1.2] },
  // O varandim e o telhado da torre melhorada entortam com ela.
  torre_galeria: { from: 15.2, grow: 1.35, crown: [8, 14, 1.2] }, torre_telhado: { from: 15.2, grow: 1.35, crown: [8, 14, 1.2] },
  casa_pobre: { flare: 0.036, from: 3, grow: 1.35 }, casa_colmo: { flare: 0.036, from: 2.8, grow: 1.25 },
  solar: { flare: 0.02, from: 6.9, grow: 1.25 }, solar_torre: { cx: -2, flare: 0.012, from: 10.6, grow: 1.35 },
  telheiro: { flare: 0.02, from: 2.5, grow: 1.35 }, armazem: { flare: 0.036, from: 3.3, grow: 1.35 },
  pombal: { flare: 0.02, from: 3.9, grow: 1.35 }, cavalarica: { flare: 0.02, from: 2.8, grow: 1.3 },
  estalagem: { cx: -4.2, cz: 2.3, flare: 0.026, from: 6.2, grow: 1.35 }, comenda: { cx: -6.8, cz: 2, flare: 0.012, from: 11.6, grow: 1.25 }, paco: { cx: -2, flare: 0.014, from: 7.6, grow: 1.25 }
};
const FORTS: Record<string, Shape> = {
  pano: { from: 6.8, grow: 1.35 }, porta: { from: 6.8, grow: 1.35 },
  cubelo: { from: 9.2, grow: 1.4, crown: [5, 8.8, 1.2] },
  torre: { from: 11.2, grow: 1.4, crown: [6.5, 10.6, 1.2] },
  menagem: { from: 21.2, grow: 1.4, crown: [13, 20, 1.18] },
  menagem_vide: { from: 20.9, grow: 1.4, crown: [15.5, 20, 1.12] },
  menagem_elvas: { from: 18.4, grow: 1.3, crown: [11.5, 17.5, 1.15] },
  menagem_cm: { from: 23.1, grow: 1.4, crown: [13, 17, 1.12] },
  poligonal: { from: 10.4, grow: 1.12, crown: [6, 9.5, 1.1] },
  torre_lisa: { from: 11.2, grow: 1.2, crown: [6.5, 10.8, 1.14] },
  esbelta: { from: 14.4, grow: 1.35, crown: [8, 13.4, 1.2] },
  esbelta_janela: { from: 14.4, grow: 1.35, crown: [8, 13.4, 1.2] },
  facetada: { from: 12.4, grow: 1.4, crown: [7.5, 11.4, 1.18] },
  brasao: { from: 6.8, grow: 1.35 },
  paco: { flare: 0.02, from: 6.6, grow: 1.25 }
};
/** Distância ao eixo (m) a partir da qual já não abre mais: o que está longe desloca-se sem esticar. */
const REACH = 7;

type P3 = [number, number, number];

export function shapeOf(set: string, name: string | undefined, h: number): Shape | null {
  if (set === 'casas') return { ...HOUSE, from: h };
  return (set === 'fortes' ? FORTS : SHAPES)[name ?? ''] ?? null;
}

export function warpPoint(s: Shape, [x, y, z]: P3): P3 {
  const up = Math.max(0, y);
  let k = 1 + (s.flare ?? 0) * Math.min(up, 9);
  if (s.crown) {
    const t = Math.min(1, Math.max(0, (y - s.crown[0]) / (s.crown[1] - s.crown[0])));
    k *= 1 + (s.crown[2] - 1) * t * t * (3 - 2 * t);
  }
  const cx = s.cx ?? 0, cz = s.cz ?? 0, dx = x - cx, dz = z - cz;
  const lim = (d: number) => Math.max(-REACH, Math.min(REACH, d));
  const from = s.from ?? Infinity;
  return [x + lim(dx) * (k - 1), y > from ? from + (y - from) * (s.grow ?? 1) : y, z + lim(dz) * (k - 1)];
}

/** Deforma as posições no próprio vetor (as normais mudam tão pouco que ficam as cozidas). */
export function caricature(s: Shape, positions: Float32Array) {
  for (let i = 0; i < positions.length; i += 3) {
    const p = warpPoint(s, [positions[i], positions[i + 1], positions[i + 2]]);
    positions[i] = p[0]; positions[i + 1] = p[1]; positions[i + 2] = p[2];
  }
}
