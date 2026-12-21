import { Mesh, Scene } from '@babylonjs/core';
import { Builder, C, v, RGB } from '../builder';
import type { BuildingType } from '../sim/data';

const madeira: RGB = [0.45, 0.3, 0.18];
const madeiraClara: RGB = [0.62, 0.45, 0.28];
const trigo: RGB = [0.86, 0.72, 0.36];
const cortica: RGB = [0.66, 0.38, 0.2];

/** Modelos dos edifícios jogáveis, na escala do casario de Marvão. Origem no chão, ao centro. */
export function buildingModel(type: BuildingType, scene: Scene): { body: Mesh; sails?: Mesh } {
  const b = new Builder();
  let sails: Mesh | undefined;
  const house = (x: number, z: number, w: number, d: number, h: number, wall: RGB = C.cal, roof: RGB = C.telha) => {
    b.box(v(x, h / 2 - 1, z), v(w, h + 2, d), wall, 0, 0.03);
    b.box(v(x, 0.5, z), v(w + 0.06, 1, d + 0.06), C.barraAzul);
    b.gable(v(x, h, z), w + 0.6, d + 0.6, 1.8, roof);
  };
  switch (type) {
    case 'castelo': break;
    case 'casa':
      house(0, 0, 8, 7, 4.5);
      b.box(v(2, 6.4, 0), v(1.3, 3, 1.3), C.cal);
      break;
    case 'lenhador':
      b.box(v(0, 1.6, 0), v(7, 4.2, 6), madeira, 0, 0.08);
      b.gable(v(0, 3.7, 0), 7.6, 6.6, 2, [0.35, 0.25, 0.15]);
      for (let i = 0; i < 6; i++) b.cylinder(v(6, 0.4 + (i % 3) * 0.75, -2 + Math.floor(i / 3) * 0.8), 0.7, 4, madeiraClara, 6, 1, Math.PI / 2);
      b.cylinder(v(-5, 0.4, 3), 1.0, 0.8, madeiraClara, 7);
      break;
    case 'pedreira':
      b.blob(v(0, 1.2, 0), v(10, 4.5, 8), C.granito, 0.18, 1);
      b.blob(v(4, 0.8, 3), v(5, 3, 4), C.granitoEsc, 0.18, 1);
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
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        s.box(v(Math.cos(a) * 3.5, Math.sin(a) * 3.5, 0), v(7, 0.25, 0.25), madeira, 0, 0);
      }
      // Panos triangulares das velas (planos finos)
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + 0.25;
        s.box(v(Math.cos(a) * 3.8, Math.sin(a) * 3.8, 0.1), v(5.5, 1.6, 0.08), [0.93, 0.92, 0.86], 0, 0);
      }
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
      b.gable(v(0, 4.5, 0), 8.6, 6.6, 1.8, C.telha);
      b.box(v(3, 5.5, 1.5), v(1.4, 4, 1.4), C.granitoEsc);
      b.box(v(-5.5, 0.6, 2), v(1.2, 1.2, 0.6), [0.2, 0.2, 0.22]);
      break;
    case 'quartel':
      b.box(v(0, 2.5, 0), v(14, 6, 8), C.granito, 0, 0.05);
      b.gable(v(0, 5.5, 0), 14.6, 8.6, 2, C.telha);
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

/** Figura humana simples (escala exagerada para se ver de longe). */
export function figureModel(scene: Scene, tunic: RGB, spear = false): Mesh {
  const b = new Builder();
  b.cylinder(v(0, 0.75, 0), 0.7, 1.5, tunic, 6, 0.75);
  b.blob(v(0, 1.8, 0), v(0.55, 0.6, 0.55), [0.86, 0.68, 0.52], 0, 1);
  if (spear) b.box(v(0.45, 1.4, 0), v(0.08, 3, 0.08), madeira);
  const m = b.build('fig', scene);
  m.isPickable = false;
  m.makeGeometryUnique();
  return m;
}

export function cargoModel(scene: Scene): Mesh {
  const b = new Builder();
  b.box(v(0, 1.3, -0.45), v(0.8, 0.8, 0.5), madeiraClara);
  const m = b.build('carga', scene);
  m.isPickable = false;
  return m;
}
