import type { Mesh, Scene } from '@babylonjs/core';
import { Builder, v } from '../builder';
import type { Look } from '../look';

type P = { x: number; z: number };
type RGB = [number, number, number];
/** Uma porta da muralha: onde está, para que lado olha (−z local é o lado de fora) e quanto está aberta (0..1). */
interface Door extends P { k: number; y: number; rot: number; open: number; knock: number }

/** O arco da porta, em metros: meia largura, altura ao meio, onde nasce o arco e o raio dele (como em tools/blender/muralhas.py). */
const ARCH = { half: 1.7, top: 4.9, spring: 2.38, r: 2.72 };
/** Altura do arco a esta distância do meio. */
const arch = (x: number) => ARCH.spring + Math.sqrt(Math.max(0, ARCH.r ** 2 - (Math.abs(x) + ARCH.r - ARCH.half) ** 2));
const MOST = 48;
const OAK: RGB[] = [[0.72, 0.4, 0.16], [0.64, 0.34, 0.13], [0.78, 0.45, 0.19]], IRON: RGB = [0.2, 0.2, 0.23], STUD: RGB = [0.5, 0.48, 0.46], TILE: RGB[] = [[0.9, 0.42, 0.2], [0.82, 0.35, 0.16], [0.96, 0.5, 0.26]];
/** Onde ficam os gonzos: quase à face de fora. */
const FACE = -1.02;

/**
 * Os portões: duas folhas de madeira com ferragens que se abrem para fora, uma grade de ferro que desce do arco e um
 * telheiro por cima, para se ver de longe por onde se entra na vila. Estão abertos em tempo de paz, fecham-se quando os
 * inimigos se aproximam e abrem-se por um instante para a nossa tropa passar.
 */
export class Gates {
  private doors: Door[] = [];
  private parts: { mesh: Mesh; buf: Float32Array }[];
  private key = '';

  constructor(scene: Scene, look: Look) {
    this.parts = [leaf(scene, 1), leaf(scene, -1), grate(scene), shed(scene)].map(mesh => {
      const buf = new Float32Array(16 * MOST);
      mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.thinInstanceSetBuffer('matrix', buf, 16, false); mesh.thinInstanceCount = 0;
      look.addCaster(mesh); look.addReceiver(mesh);
      return { mesh, buf };
    });
  }

  /** As portas que há agora. */
  set(list: { k: number; x: number; y: number; z: number; rot: number }[]) {
    const was = new Map(this.doors.map(d => [d.k, d]));
    this.doors = list.slice(0, MOST).map(q => ({ ...q, open: was.get(q.k)?.open ?? 1, knock: 0 }));
    this.key = '';
  }

  /** `shut`: esta porta tem de estar fechada? `knock`: estão a tentar arrombá-la? */
  sync(dt: number, time: number, shut: (p: P) => boolean, knock: (p: P) => boolean) {
    let key = '';
    for (const d of this.doors) {
      d.open = Math.max(0, Math.min(1, d.open + (shut(d) ? -dt / 1.3 : dt / 1.6))); d.knock = d.open < 0.05 && knock(d) ? Math.max(0, Math.sin(time * 5.2)) ** 6 * 0.09 : 0;
      key += `${d.k}:${d.open.toFixed(2)}:${d.knock.toFixed(2)} `;
    }
    if (key === this.key) return;
    this.key = key;
    this.doors.forEach((d, i) => {
      const s = Math.sin(d.rot), c = Math.cos(d.rot), at = (x: number, z: number) => ({ x: d.x + c * x + s * z, z: d.z - s * x + c * z });
      const ease = d.open * d.open * (3 - 2 * d.open), turn = ease * 1.72 - d.knock;
      for (const [n, side] of [1, -1].entries()) { const h = at(-ARCH.half * side, FACE); place(this.parts[n].buf, i, h.x, d.y, h.z, d.rot + turn * side); }
      place(this.parts[2].buf, i, d.x, d.y + ease * 2.75, d.z, d.rot);
      place(this.parts[3].buf, i, d.x, d.y, d.z, d.rot);
    });
    for (const { mesh } of this.parts) { mesh.thinInstanceCount = this.doors.length; mesh.setEnabled(this.doors.length > 0); mesh.thinInstanceBufferUpdated('matrix'); }
  }
}

function place(out: Float32Array, i: number, x: number, y: number, z: number, rot: number) {
  const s = Math.sin(rot), c = Math.cos(rot);
  out.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1], i * 16);
}

/** Uma folha: tábuas até ao arco, duas ferragens com pregos e uma argola. `side` 1: roda no gonzo da esquerda (e cresce para +x). */
function leaf(scene: Scene, side: 1 | -1): Mesh {
  const b = new Builder(), n = 8, w = (ARCH.half - 0.03) / n;
  for (let k = 0; k < n; k++) {
    const x = (k + 0.5) * w, from = ARCH.half - x, h = arch(Math.max(0, from - w / 2)) + 0.06; // (o que passa do arco fica metido na pedra)
    b.box(v(x * side, h / 2 + 0.05, 0), v(w - (k % 2 ? 0.03 : 0), h - 0.1, 0.16), OAK[((k >> 1) + (side > 0 ? 0 : 1)) % OAK.length]);
  }
  for (const y of [0.75, 2.15]) {
    b.box(v(0.8 * side, y, 0), v(1.6, 0.2, 0.24), IRON);
    for (let k = 0; k < 4; k++) for (const z of [-0.14, 0.14]) b.box(v((0.22 + k * 0.4) * side, y, z), v(0.1, 0.1, 0.06), STUD);
  }
  for (const z of [-0.15, 0.15]) b.box(v(1.42 * side, 1.45, z), v(0.16, 0.26, 0.07), [0.95, 0.74, 0.25]);
  return b.build(`portao_${side}`, scene);
}

/** A grade que desce do arco. */
function grate(scene: Scene): Mesh {
  const b = new Builder(), z = 0.35;
  for (let k = -3; k <= 3; k++) {
    const x = k * 0.48, h = arch(Math.min(ARCH.half, Math.abs(x)));
    b.box(v(x, h / 2 + 0.12, z), v(0.11, h - 0.2, 0.11), IRON); b.box(v(x, 0.12, z), v(0.07, 0.22, 0.07), STUD);
  }
  for (const y of [0.7, 1.5, 2.3]) b.box(v(0, y, z), v(3.2, 0.1, 0.09), IRON);
  return b.build('grade', scene);
}

/** O telheiro por cima da porta: quatro prumos, travessas e duas águas de telha. */
function shed(scene: Scene): Mesh {
  const b = new Builder(), H = 9.3, up = 1.5, half = 1.75, len = 4.6;
  for (const x of [-1.9, 1.9]) for (const z of [-0.95, 1.05]) b.box(v(x, (6.6 + H) / 2, z), v(0.24, H - 6.6, 0.24), OAK[1]);
  for (const z of [-0.95, 1.05]) b.box(v(0, H - 0.1, z), v(len - 0.3, 0.22, 0.26), OAK[1]);
  const slope = Math.atan2(up, half), run = Math.hypot(up, half) + 0.3, rows = 9;
  for (const s of [-1, 1]) for (let k = 0; k < rows; k++) {
    const x = ((k + 0.5) / rows - 0.5) * len, zc = 0.05 + s * (half / 2 + 0.1), yc = H + up / 2 - 0.06;
    b.cylinderR(v(x, yc, zc), len / rows + 0.1, run, TILE[(k * 2 + (s > 0 ? 1 : 0)) % TILE.length], 8, 0, s * (slope - Math.PI / 2), 0);
  }
  b.cylinderR(v(0, H + up + 0.05, 0.05), 0.42, len + 0.15, TILE[1], 8, 0, 0, Math.PI / 2);
  return b.build('telheiro', scene);
}
