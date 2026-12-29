import type { Mesh, Scene } from '@babylonjs/core';
import type { Game } from '../sim/game';
import { TRADE } from '../sim/trade';
import type { Look } from '../look';
import type { Route } from '../roads';
import { kitRef } from '../models';
import { figureModel } from './models';
import { idleMatrix, walkMatrix } from './motion';

const MAX = 64, MULES = 3;
/** Metros entre mulas, e a que distância da Câmara carregam. */
const GAP = 4.6, START = 9;

/**
 * Récuas de almocreves a caminho de Castelo de Vide: carregam no largo da Câmara, descem pela porta e somem-se na
 * curva da estrada; à volta fazem o mesmo ao contrário.
 */
export class Caravans {
  private mule?: Mesh; private man: Mesh;
  private muleBuf = new Float32Array(16 * MAX); private manBuf = new Float32Array(16 * MAX);
  private muleTint = new Float32Array(3 * MAX).fill(1); private manTint = new Float32Array(3 * MAX).fill(1);
  private time = 0;

  constructor(scene: Scene, look: Look, private game: Game, private route: Route, private ground: (x: number, z: number) => number) {
    const kit = kitRef.edif, k = kit?.index('mula') ?? -1;
    if (kit && k >= 0) this.mule = kit.single(k, [1, 1, 1], scene, 'mulas');
    this.man = figureModel(scene, [0.2, 0.42, 0.3], false, 'colono');
    for (const [m, buf, tint] of [[this.mule, this.muleBuf, this.muleTint], [this.man, this.manBuf, this.manTint]] as const) {
      if (!m) continue;
      m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
      m.thinInstanceSetBuffer('matrix', buf, 16, false); m.thinInstanceSetBuffer('tint', tint, 3, false);
      m.thinInstanceCount = 0;
      look.addCaster(m);
    }
  }

  /** Onde vai o almocreve desta récua (para a câmara e para o som). */
  lead(t: number) { const L = Math.min(this.route.length, 560), d = START + (L - START) * (t < 0.5 ? t * 2 : 2 - t * 2); return { ...this.route.at(d / this.route.length), d, L }; }

  sync(dt: number, scale: number) {
    this.time += dt;
    let m = 0, h = 0;
    const foes = this.game.s.raids;
    this.game.s.trade.trips.forEach((q, i) => {
      const back = q.t >= 0.5, { d, L } = this.lead(q.t), wait = !q.ready, k = Math.max(1, scale / 1.4);
      for (let j = 0; j <= MULES && m < MAX && h < MAX; j++) {
        // Quem vem atrás está mais perto de casa à ida e mais longe à volta; as récuas à espera ficam em fila.
        const at = Math.max(0.5, d + (back ? 1 : -1) * j * GAP * k + (wait ? (MULES - 1) * GAP * k + i * 18 : 0)), p = this.route.at(at / this.route.length), yaw = back ? p.yaw + Math.PI : p.yaw;
        // Com inimigos na estrada, saem do caminho e escondem-se.
        const foe = foes.reduce((n, r) => Math.min(n, Math.hypot(r.x - p.x, r.z - p.z)), Infinity);
        const s = scale * Math.max(0, Math.min(1, (L - at) / 22, (foe - 60) / 30)), y = this.ground(p.x, p.z), side = j ? 0 : 0.6;
        if (s <= 0.01) continue;
        const x = p.x + Math.cos(yaw) * side, z = p.z - Math.sin(yaw) * side, phase = this.time * 8.5 + j * 1.7 + q.id;
        const buf = j ? this.muleBuf : this.manBuf, n = j ? m++ : h++;
        (j ? this.muleTint : this.manTint).set(CLOTH[(q.id + j) % CLOTH.length], n * 3);
        if (wait) idleMatrix(buf, n, x, y, z, yaw, s * (j ? 1.15 : 1), phase * 0.25); else walkMatrix(buf, n, x, y, z, yaw, s * (j ? 1.15 : 1), phase, j ? 0.05 : 0.16, j ? 0.06 : 0.13);
      }
    });
    for (const [mesh, n] of [[this.mule, m], [this.man, h]] as const) {
      if (!mesh) continue;
      mesh.thinInstanceCount = n; mesh.thinInstanceBufferUpdated('matrix'); mesh.thinInstanceBufferUpdated('tint');
    }
  }
  /** Segundos que faltam a esta récua. */
  static left(t: number) { return Math.ceil((1 - t) * TRADE.seconds); }
}
const CLOTH = [[0.2, 0.5, 0.75], [0.95, 0.72, 0.2], [0.3, 0.6, 0.3], [0.8, 0.3, 0.5]];
