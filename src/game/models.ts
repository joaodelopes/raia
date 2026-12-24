import { Mesh, Scene } from '@babylonjs/core';
import { Builder, C, v, RGB, tag } from '../builder';
import { houseDetailed } from '../architecture';
import { kitRef } from '../models';
import type { TownStyle } from '../castles';

const SHUTTER: RGB = tag([0.2, 0.42, 0.28], 'madeira');
import type { BuildingType } from '../sim/data';

const madeira: RGB = tag([0.45, 0.3, 0.18], 'madeira');
const madeiraClara: RGB = tag([0.62, 0.45, 0.28], 'madeira');
const trigo: RGB = [0.86, 0.72, 0.36];
const cortica: RGB = [0.66, 0.38, 0.2];

/** Modelos dos edifícios jogáveis, na escala do casario de Marvão. Origem no chão, ao centro. */
export function buildingModel(type: BuildingType, scene: Scene): { body: Mesh; sails?: Mesh } {
  // A casa do jogador é a mesma casa modelada no Blender que enche as vilas (variante 8,2 × 7 m).
  if (type === 'casa' && kitRef.kit) {
    const body = kitRef.kit.single(1, C.barraAzul, scene, 'm_casa');
    body.isPickable = false;
    return { body };
  }
  // Os outros edifícios do jogador também estão modelados no Blender (edificios.json).
  const edif = kitRef.edif, k = edif ? edif.index(type) : -1;
  if (edif && k >= 0) {
    const body = edif.single(k, C.barraAzul, scene, `m_${type}`);
    body.isPickable = false;
    let sails: Mesh | undefined;
    const kv = edif.index(`${type}_velas`), pv = edif.variants[k].pivot;
    if (kv >= 0 && pv) {
      sails = edif.single(kv, C.barraAzul, scene, `velas`);
      sails.isPickable = false;
      sails.parent = body;
      sails.position.set(...pv);
    }
    return { body, sails };
  }
  const b = new Builder();
  let sails: Mesh | undefined;
  // Casa alentejana com o mesmo pormenor do casario das vilas.
  const house = (x: number, z: number, w: number, d: number, h: number, chimney: number | null = null) =>
    houseDetailed(b, { x, z, y: 0, rot: 0, w, d, h, rh: 1.8, trim: C.barraAzul, shutter: SHUTTER, chimney, storeys: 1, seed: Math.round(w * 100 + h * 10) });
  switch (type) {
    case 'camara':
      house(0, 0, 14, 9, 8);
      break;
    case 'igreja':
      house(0, 0, 24, 11, 10);
      break;
    case 'casa':
      house(0, 0, 8, 7, 4.5, 2);
      break;
    case 'lenhador':
      b.box(v(0, 1.6, 0), v(7, 4.2, 6), madeira, 0, 0.08);
      b.gable(v(0, 3.7, 0), 7.6, 6.6, 2, [0.35, 0.25, 0.15], 0, madeira);
      for (let i = 0; i < 6; i++) b.cylinder(v(6, 0.4 + (i % 3) * 0.75, -2 + Math.floor(i / 3) * 0.8), 0.7, 4, madeiraClara, 6, 1, Math.PI / 2);
      b.cylinder(v(-5, 0.4, 3), 1.0, 0.8, madeiraClara, 7);
      break;
    case 'pedreira':
      b.slot = 'rocha';
      b.blob(v(0, 1.2, 0), v(10, 4.5, 8), [0.6, 0.58, 0.54], 0.18, 1);
      b.blob(v(4, 0.8, 3), v(5, 3, 4), [0.52, 0.5, 0.46], 0.18, 1);
      b.slot = null;
      for (let i = 0; i < 4; i++) b.box(v(-5 + i * 1.4, 0.6, 5), v(1.2, 1.2, 1.2), C.granito);
      b.box(v(-6, 3, -3), v(0.4, 6, 0.4), madeira); b.box(v(-4.5, 5.8, -3), v(3.4, 0.3, 0.3), madeira);
      break;
    case 'quinta':
      // Monte alentejano: comprido, baixo, caiado, com chaminé grande; seara ao lado.
      house(-6, 0, 12, 6, 3.6);
      b.box(v(-10, 5.2, 0), v(2.2, 3.2, 1.6), C.cal);
      b.box(v(7, 0.25, 0), v(16, 0.5, 22), trigo, 0, 0.12);
      for (let i = -3; i <= 3; i++) b.box(v(7, 0.55, i * 3), v(15.5, 0.2, 0.25), [0.74, 0.6, 0.28]);
      break;
    case 'moinho': {
      // Moinho de vento português: torre branca redonda, capelo escuro e velas de pano.
      b.cylinder(v(0, 4.5, 0), 5.5, 11, C.cal, 12, 0.9);
      b.cone(v(0, 11.8, 0), 5.6, 3, [0.32, 0.27, 0.22], 12);
      b.box(v(0, 1.2, 2.7), v(1.2, 2.2, 0.3), madeira);
      const s = new Builder();
      b.cylinder(v(0, 10.5, 2.6), 0.5, 1.6, madeira, 6); // eixo
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        // Vara da vela (radial) e pano triangular/retangular preso a ela.
        s.boxR(v(Math.cos(a) * 3.6, Math.sin(a) * 3.6, 0), v(7.2, 0.22, 0.22), madeira, 0, 0, a);
        s.boxR(v(Math.cos(a) * 4.1 + Math.cos(a + Math.PI / 2) * 0.75, Math.sin(a) * 4.1 + Math.sin(a + Math.PI / 2) * 0.75, 0.08), v(5.2, 1.4, 0.06), [0.95, 0.93, 0.86], 0, 0, a);
      }
      s.blob(v(0, 0, 0), v(0.9, 0.9, 0.6), madeira, 0, 1);
      sails = s.build(`velas`, scene);
      // Os eixos das velas: pano rodado em torno de z local.
      sails.position.set(0, 10.5, 3.2);
      break;
    }
    case 'padaria':
      house(-2, 0, 8, 7, 4);
      b.blob(v(4.5, 1.2, 0), v(4.5, 3.6, 4.5), C.cal, 0.05, 2);
      b.box(v(4.5, 3.8, 0), v(1, 2, 1), C.cal);
      break;
    case 'corticeiro':
      b.box(v(-2, 2, 0), v(6, 0.3, 6), [0.4, 0.3, 0.22]);
      for (const [x, z] of [[-4.8, -2.8], [0.8, -2.8], [-4.8, 2.8], [0.8, 2.8]]) b.box(v(x, 1, z), v(0.3, 2.2, 0.3), madeira);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) b.box(v(4 + i * 1.6, 0.4 + j * 0.5, -1.5 + (i % 2) * 0.5), v(1.4, 0.45, 3), cortica, 0.1 * i, 0.1);
      break;
    case 'mercado': {
      const aw: RGB[] = [[0.72, 0.18, 0.14], C.barraOcre, C.barraAzul, [0.3, 0.5, 0.25]];
      for (let i = 0; i < 4; i++) {
        const x = -6 + i * 4;
        b.box(v(x, 0.6, 0), v(3, 1.2, 2), madeiraClara);
        b.box(v(x, 2.6, 0), v(3.4, 0.2, 2.8), aw[i], 0.15);
        b.box(v(x - 1.4, 1.5, -1.2), v(0.2, 2.6, 0.2), madeira); b.box(v(x + 1.4, 1.5, -1.2), v(0.2, 2.6, 0.2), madeira);
      }
      b.box(v(0, 0.05, 0), v(18, 0.1, 9), [0.6, 0.55, 0.45]);
      break;
    }
    case 'armeiro':
      b.box(v(0, 2, 0), v(8, 5, 6), C.granito, 0, 0.06);
      b.gable(v(0, 4.5, 0), 8.6, 6.6, 1.8, C.telha, 0, C.granito);
      b.box(v(3, 5.5, 1.5), v(1.4, 4, 1.4), C.granitoEsc);
      b.box(v(-5.5, 0.6, 2), v(1.2, 1.2, 0.6), [0.2, 0.2, 0.22]);
      break;
    case 'quartel':
      b.box(v(0, 2.5, 0), v(14, 6, 8), C.granito, 0, 0.05);
      b.gable(v(0, 5.5, 0), 14.6, 8.6, 2, C.telha, 0, C.granito);
      b.box(v(8.5, 6, 3), v(0.3, 12, 0.3), madeira);
      b.box(v(10, 10.8, 3), v(3, 2, 0.1), [0.95, 0.95, 0.95]);
      b.box(v(10, 10.8, 3.06), v(1, 1, 0.05), C.barraAzul);
      break;
    case 'torre':
      b.box(v(0, 6, 0), v(6, 16, 6), C.granito, 0, 0.05);
      for (let i = 0; i < 4; i++) for (const [x, z] of [[-2.4, -2.4 + i * 1.6], [2.4, -2.4 + i * 1.6], [-2.4 + i * 1.6, -2.4], [-2.4 + i * 1.6, 2.4]]) b.box(v(x, 14.6, z), v(1, 1.2, 1), C.granito);
      break;
  }
  const body = b.build(`m_${type}`, scene);
  body.isPickable = false;
  if (sails) sails.parent = body;
  return { body, sails };
}

/** Porta e janelas com moldura azul numa fachada (z = plano da fachada). */
export function facade(b: Builder, x: number, z: number, w: number, h: number, back = false) {
  const dz = back ? 0.08 : -0.08;
  const dark: RGB = [0.14, 0.12, 0.12];
  if (!back) {
    b.box(v(x - w * 0.15, 1.15, z + dz), v(1.5, 2.5, 0.1), C.barraAzul);
    b.box(v(x - w * 0.15, 1.1, z + dz * 1.6), v(1.1, 2.2, 0.1), madeira);
  }
  const n = w > 7 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const wx = x + (n === 1 ? w * 0.22 : (i === 0 ? w * 0.22 : -w * 0.4) + (back ? 0 : 0));
    const wy = Math.min(h - 1.2, 2.4);
    b.box(v(wx, wy, z + dz), v(1.2, 1.2, 0.1), C.barraAzul);
    b.box(v(wx, wy, z + dz * 1.6), v(0.85, 0.9, 0.1), dark);
  }
}

/** Andaimes de obra, mostrados enquanto o edifício sobe. */
export function scaffoldModel(scene: Scene): Mesh {
  const b = new Builder();
  for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) b.box(v(x, 3, z), v(0.3, 6, 0.3), madeiraClara);
  for (const y of [2, 4.5]) { b.box(v(0, y, -4), v(8.3, 0.25, 0.4), madeira); b.box(v(0, y, 4), v(8.3, 0.25, 0.4), madeira); }
  b.box(v(5.5, 0.5, 0), v(2, 1, 2), C.granito);
  b.box(v(5.5, 0.4, 3), v(2.4, 0.8, 1), madeiraClara);
  const m = b.build('m_obra', scene);
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

/** Figura humana (escala exagerada para se ver de longe): modelo do Blender ou, sem ele, feita em código. */
/** Gente do Blender (edificios.py e epocas.py). */
export type Figure = 'colono' | 'soldado' | 'castelhano' | 'arcabuzeiro' | 'arcabuzeiro_c' | 'mosqueteiro' | 'mosqueteiro_c' | 'piqueiro' | 'piqueiro_c' | 'cavaleiro' | 'cavaleiro_c' | 'besteiro' | 'besteiro_c' | 'cavaleiro_m' | 'cavaleiro_m_c';

export function figureModel(scene: Scene, tunic: RGB, spear = false, kind?: Figure): Mesh {
  const edif = kitRef.edif, k = edif && kind ? edif.index(kind) : -1;
  if (edif && k >= 0) {
    const m = edif.single(k, [1, 1, 1], scene, 'fig');
    m.isPickable = false;
    m.makeGeometryUnique();
    return m;
  }
  const b = new Builder();
  // Proporções de boneco: cabeça grande, túnica, cinto e chapéu, para se lerem de longe.
  b.cylinder(v(-0.15, 0.3, 0), 0.22, 0.6, [0.3, 0.22, 0.15], 5);
  b.cylinder(v(0.15, 0.3, 0), 0.22, 0.6, [0.3, 0.22, 0.15], 5);
  b.cylinder(v(0, 0.95, 0), 0.78, 1.1, tunic, 8, 0.7);
  b.cylinder(v(0, 0.85, 0), 0.8, 0.14, [0.35, 0.22, 0.12], 8);
  b.puff(v(0, 1.85, 0), v(0.72, 0.76, 0.72), [0.82, 0.62, 0.46], [0.92, 0.74, 0.58], 1, 0);
  if (spear) {
    b.box(v(0.5, 1.5, 0), v(0.08, 3.2, 0.08), madeira);
    b.cone(v(0.5, 3.2, 0), 0.22, 0.5, [0.75, 0.75, 0.78], 4);
    b.cone(v(0, 2.25, 0), 0.8, 0.5, [0.6, 0.6, 0.64], 8); // capacete
  } else {
    b.cylinder(v(0, 2.2, 0), 0.95, 0.08, [0.7, 0.58, 0.32], 10); // aba do chapéu de palha
    b.cylinder(v(0, 2.32, 0), 0.5, 0.25, [0.72, 0.6, 0.34], 8, 0.85);
  }
  const m = b.build('fig', scene);
  m.isPickable = false;
  m.makeGeometryUnique();
  return m;
}

export function cargoModel(scene: Scene): Mesh {
  const edif = kitRef.edif, k = edif ? edif.index('carga') : -1;
  if (edif && k >= 0) {
    const m = edif.single(k, [1, 1, 1], scene, 'carga');
    m.isPickable = false;
    return m;
  }
  const b = new Builder();
  b.box(v(0, 1.3, -0.45), v(0.8, 0.8, 0.5), madeiraClara);
  const m = b.build('carga', scene);
  m.isPickable = false;
  return m;
}

export interface Home { body: Mesh; smoke?: [number, number, number] }
/** Anexos que as oficinas ganham em cada nível (modelos de niveis.py): nome, posição local x, z e rotação. Ficam no quintal, atrás. */
export const ANNEXES: Partial<Record<BuildingType, [[string, number, number, number], [string, number, number, number]]>> = {
  lenhador: [['telheiro', -5.6, 9.4, 0], ['armazem', 4.4, 9.8, 0]],
  pedreira: [['telheiro', -5, 9.2, 0], ['armazem', 4.9, 9.4, 0]],
  quinta: [['pombal', 4.6, 14, 0], ['armazem', 11.6, 15.6, 0]],
  moinho: [['armazem', -4.8, 9.2, 0], ['pombal', 5.4, 8.6, 0]],
  padaria: [['telheiro', -5.4, 9, 0], ['latada', 4.6, 9.4, 0]],
  corticeiro: [['telheiro', -4.4, 9, 0], ['armazem', 5.8, 9.6, 0]],
  mercado: [['telheiro', -5, 9.6, 0], ['latada', 5, 9.8, 0]],
  armeiro: [['telheiro', -5, 9.6, 0], ['armazem', 5, 10.4, 0]],
  quartel: [['armazem', -5.4, 10.6, 0], ['parada', 5.6, 10, 0]],
  tiro: [['telheiro', -5.4, 10.6, 0], ['parada', 5.6, 10, 0]],
  cavalos: [['armazem', -5.4, 10.6, 0], ['telheiro', 5.6, 10, 0]],
  lagar: [['telheiro', -5, 9.4, 0], ['armazem', 5, 9.8, 0]],
  polvorista: [['telheiro', -5.2, 10.6, 0], ['armazem', 5, 10.6, 0]],
  fundicao: [['telheiro', -5, 10, 0], ['armazem', 5.2, 10.8, 0]],
  queijaria: [['telheiro', -4.8, 9.4, 0], ['latada', 4.8, 9.6, 0]],
  fumeiro: [['telheiro', -5, 9.2, 0], ['armazem', 5, 9.8, 0]],
  adega: [['armazem', -4.8, 9.8, 0], ['telheiro', 5, 9.4, 0]],
  torre: [['torre_galeria', 0, 0, 0], ['torre_telhado', 0, 0, 0]]
};
/** Anexos que assentam no próprio edifício, e não no chão. */
export const ATTACHED = new Set(['torre_galeria', 'torre_telhado']);
/** Casas de cada nível: as pobres, de pedra, e os solares. As caiadas, do segundo nível, são as de `playerHouses`. */
export const RANKS = [['casa_pobre', 'casa_colmo'], [], ['solar', 'solar_torre']];
export function rankHouses(scene: Scene, style: TownStyle, level: number): Home[] {
  const edif = kitRef.edif;
  if (!edif) return [];
  return RANKS[level - 1].map(n => edif.index(n)).filter(k => k >= 0).map((k, i) => {
    const body = edif.single(k, style.trims[i % style.trims.length][0], scene, `m_casa_n${level}_${i}`);
    body.isPickable = false; body.setEnabled(false);
    // Sem chaminé, o fumo das casas pobres sai pelo telhado.
    return { body, smoke: edif.variants[k].smoke ?? [1.4, 5.6, 0.4] };
  });
}

/** Casas do jogador numa terra: metade com o modelo de lá, metade com a casa comum, nas duas cores mais usadas. */
export function playerHouses(scene: Scene, style: TownStyle): Home[] {
  const kit = kitRef.kit, own = kit && style.house ? kit.index(style.house.name) : -1;
  if (!kit) return [];
  return (own < 0 ? [[1, 0]] : [[own, 0], [own, 1], [1, 0], [own, 0]]).map(([k, c], i) => {
    const body = kit.single(k, own < 0 ? C.barraAzul : style.trims[c][0], scene, `m_casa_${i}`);
    body.isPickable = false; body.setEnabled(false);
    return { body, smoke: kit.chimneyTop(k) ?? undefined };
  });
}
