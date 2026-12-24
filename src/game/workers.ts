import { Color3, Matrix, Mesh, MeshBuilder, Scene, StandardMaterial } from '@babylonjs/core';
import type { Look } from '../look';
import type { RGB } from '../builder';
import { kitRef } from '../models';
import type { BuildingType } from '../sim/data';
import { WorkFx, type Fx } from './sparks';

/**
 * Trabalhadores animados nos edifícios: o lenhador racha lenha no cepo, o pedreiro bate a marreta,
 * o ferreiro martela na bigorna, o padeiro mete o pão no forno, o recruta investe contra o estafermo...
 * Cada um é um corpo (sem o braço direito) e um braço com a ferramenta, que roda à volta do ombro.
 * Quando o edifício está parado, ficam à espera (braço caído, a balançar o corpo).
 */
type Body = 'obreiro' | 'recruta' | 'mulher' | 'besteiro';
type Arm = 'braco' | 'braco_machado' | 'braco_marreta' | 'braco_martelo' | 'braco_enxada' | 'braco_pa' | 'braco_lanca';
type Anim = 'chop' | 'slow' | 'hammer' | 'dig' | 'push' | 'thrust' | 'idle' | 'patrol' | 'shoot';

/** Posto de trabalho em coordenadas locais do edifício (x, z), a olhar para (tx, tz); y = altura acima da base. */
export interface Spot { x: number; z: number; tx: number; tz: number; body: Body; arm?: Arm; anim: Anim; tint?: RGB; y?: number; ground?: boolean; fx?: Fx; fy?: number }

const S = (x: number, z: number, tx: number, tz: number, body: Body, arm: Arm | undefined, anim: Anim, tint?: RGB, extra: Partial<Spot> = {}): Spot =>
  ({ x, z, tx, tz, body, arm, anim, tint, ...extra });

const GREEN: RGB = [0.3, 0.58, 0.26], OCHRE: RGB = [0.95, 0.66, 0.2], WHITE: RGB = [1, 1, 1], BROWN: RGB = [0.5, 0.32, 0.2];
const BLUE: RGB = [0.2, 0.42, 0.82], RED: RGB = [0.82, 0.2, 0.15], TEAL: RGB = [0.15, 0.55, 0.6], PURPLE: RGB = [0.55, 0.3, 0.62];

/** Postos por edifício (coordenadas dos modelos de tools/blender/edificios.py: x, e z = y do Blender). */
export const SPOTS: Partial<Record<BuildingType, Spot[]>> = {
  lenhador: [S(0.6, -4.45, 0.6, -3.6, 'obreiro', 'braco_machado', 'chop', GREEN, { fx: 'lascas', fy: 0.6 })],
  pedreira: [S(0.9, -3.95, 0.9, -3.0, 'obreiro', 'braco_marreta', 'slow', OCHRE, { fx: 'pedra', fy: 0.5 }), S(3.65, -4.35, 3.65, -3.4, 'obreiro', 'braco_martelo', 'hammer', BROWN, { fx: 'pedra', fy: 0.7 })],
  padaria: [S(3.4, -2.75, 3.4, -0.9, 'obreiro', 'braco_pa', 'push', WHITE), S(-1.6, -3.75, -1.6, -5.5, 'mulher', undefined, 'idle', RED)],
  corticeiro: [S(4.3, -3.15, 4.3, -1.8, 'obreiro', 'braco_machado', 'chop', TEAL, { fx: 'cortica', fy: 0.5 }), S(-2.65, -4.3, -1.0, -4.3, 'obreiro', 'braco_pa', 'push', BLUE)],
  armeiro: [S(-3.4, -4.1, -3.4, -3.3, 'obreiro', 'braco_martelo', 'hammer', BROWN, { fx: 'faiscas', fy: 0.85 }), S(-5.5, 1.15, -5.4, 2.0, 'obreiro', 'braco', 'push', OCHRE)],
  quartel: [S(2.35, -7.05, 2.35, -5.75, 'recruta', 'braco_lanca', 'thrust', WHITE), S(1.8, -2.3, 1.8, -6, 'recruta', 'braco_lanca', 'idle', WHITE)],
  // Os besteiros atiram aos alvos do meio e do lado; na cavalariça vira-se o feno e escova-se o cavalo do cercado.
  tiro: [S(4.0, -1.5, 4.0, 2.65, 'besteiro', undefined, 'shoot', WHITE, { fx: 'palha', fy: 2.2 }), S(6.9, -1.7, 7.2, 3.05, 'besteiro', undefined, 'shoot', WHITE, { fx: 'palha', fy: 1.7 }), S(-1.6, -1.8, 0.9, 3.05, 'besteiro', undefined, 'shoot', WHITE, { fx: 'palha', fy: 1.7 })],
  cavalos: [S(5.9, -1.6, 7.0, -2.2, 'obreiro', 'braco_pa', 'push', OCHRE), S(-2.6, -3.4, -4.2, -4.2, 'obreiro', 'braco', 'push', BLUE)],
  mercado: [
    S(-5.6, -1.75, -5.6, -4, 'obreiro', 'braco', 'idle', RED), S(5.6, -1.75, 5.6, -4, 'obreiro', 'braco', 'idle', GREEN),
    S(-5.6, 1.75, -5.6, 4, 'mulher', undefined, 'idle', BLUE), S(5.6, 1.75, 5.6, 4, 'obreiro', 'braco', 'idle', OCHRE),
    S(-5.2, -4.4, -5.6, -2.8, 'mulher', undefined, 'idle', PURPLE), S(6.1, 4.4, 5.6, 2.8, 'mulher', undefined, 'idle', TEAL),
    S(-1.6, 1.0, 0, 0, 'mulher', undefined, 'idle', OCHRE)
  ],
  lagar: [S(1.9, -5.5, 1.9, -4.6, 'obreiro', 'braco_pa', 'push', GREEN), S(-4.2, -5.6, -5.0, -4.6, 'mulher', undefined, 'idle', PURPLE)],
  queijaria: [S(3.5, -1.5, 3.5, -0.2, 'obreiro', 'braco_pa', 'push', WHITE), S(-1.0, -4.6, -3.4, -3.4, 'mulher', undefined, 'idle', BLUE)],
  fumeiro: [S(-3.4, 0.2, -3.4, 1.6, 'obreiro', 'braco_pa', 'push', BROWN), S(3.4, -3.9, 3.4, -2.7, 'mulher', undefined, 'idle', RED)],
  adega: [S(4.4, -2.0, 4.4, -0.4, 'obreiro', 'braco_pa', 'push', PURPLE), S(-0.6, -3.6, -0.6, -1.8, 'mulher', undefined, 'idle', OCHRE)],
  misericordia: [S(4.2, -5.4, 4.2, -8, 'mulher', undefined, 'idle', WHITE), S(-4.4, -7.2, -7.6, -6, 'obreiro', 'braco', 'idle', BROWN)],
  polvorista: [S(6.9, -2.0, 6.4, -0.9, 'obreiro', 'braco_pa', 'push', BROWN), S(-1.0, -5.0, 0.3, -4.6, 'obreiro', 'braco_enxada', 'dig', OCHRE)],
  fundicao: [S(-3.1, -3.2, -2.0, -2.8, 'obreiro', 'braco_pa', 'push', RED), S(2.3, -0.8, 2.3, 0.4, 'obreiro', 'braco_martelo', 'hammer', BROWN, { fx: 'faiscas', fy: 1.0 })],
  moinho: [S(1.6, -4.9, 1.6, -8, 'obreiro', 'braco', 'idle', WHITE)],
  torre: [S(1.5, 1.5, 0, 0, 'recruta', 'braco_lanca', 'patrol', WHITE, { y: 13.0, ground: false })],
  // a quinta trabalha na horta (ver EXTRAS em view.ts): lavrador de enxada entre os canteiros
  quinta: [S(-8.2, 8.5, -8.2, 7.9, 'obreiro', 'braco_enxada', 'dig', GREEN, { fx: 'terra', fy: 0.05 }), S(-7.0, 9.6, -7.0, 9.05, 'mulher', undefined, 'idle', RED)]
};

/** Ombro direito no corpo (coordenadas do Babylon). */
const SHOULDER = [0.34, 1.45, 0];
const SCALE = 0.95;
/** Em que altura da volta sai o tiro (o resto dela é o voo). */
const FLY = 0.9;

interface Live { bx: number; by: number; bz: number; rot: number; spots: Spot[]; working: () => boolean; here: () => boolean; phase: number }

export class Workers {
  private meshes = new Map<string, { mesh: Mesh; buf: Float32Array; tint?: Float32Array; n: number }>();
  private live = new Map<number, Live>();
  private time = 0;
  private m = new Matrix(); private t1 = new Matrix(); private t2 = new Matrix();
  private fx: WorkFx;
  /** Cada golpe de ferramenta, para o som. */
  onStrike?: (fx: Fx, x: number, z: number) => void;
  /** Último golpe de cada posto (para soltar as faíscas/lascas uma vez por golpe). */
  private beats = new Map<string, number>();

  constructor(scene: Scene, private terrain: { heightAt(x: number, z: number): number }, look: Look) {
    this.fx = new WorkFx(scene);
    const edif = kitRef.edif;
    if (!edif) return;
    const names = ['obreiro', 'recruta', 'mulher', 'besteiro', 'braco', 'braco_machado', 'braco_marreta', 'braco_martelo', 'braco_enxada', 'braco_pa', 'braco_lanca'];
    for (const name of names) {
      const k = edif.index(name);
      if (k < 0) continue;
      const mesh = edif.single(k, [1, 1, 1], scene, `trab_${name}`);
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = true;
      const buf = new Float32Array(16 * 128);
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
      let tint: Float32Array | undefined;
      if (!name.startsWith('braco')) { tint = new Float32Array(3 * 128); mesh.thinInstanceSetBuffer('tint', tint, 3, false); }
      mesh.thinInstanceCount = 0;
      look.addCaster(mesh);
      this.meshes.set(name, { mesh, buf, tint, n: 0 });
    }
    const bolt = MeshBuilder.CreateBox('virotes', { width: 0.09, height: 0.09, depth: 1.1 }, scene), m = new StandardMaterial('virotes', scene), buf = new Float32Array(16 * 128);
    m.diffuseColor = new Color3(0.4, 0.24, 0.12); m.emissiveColor = new Color3(0.2, 0.12, 0.06); m.specularColor = Color3.Black();
    bolt.material = m; bolt.isPickable = false; bolt.alwaysSelectAsActiveMesh = true; bolt.thinInstanceSetBuffer('matrix', buf, 16, false); bolt.thinInstanceCount = 0;
    this.meshes.set('virote', { mesh: bolt, buf, n: 0 });
  }

  /** Põe os trabalhadores de um edifício pronto (base em bx, by, bz, rodado de rot). */
  add(id: number, type: BuildingType, bx: number, by: number, bz: number, rot: number, working: () => boolean, here: () => boolean = () => true) {
    const spots = SPOTS[type];
    if (spots && this.meshes.size) this.live.set(id, { bx, by, bz, rot, spots, working, here, phase: (id * 0.37) % 1 });
  }

  remove(id: number) { this.live.delete(id); for (const k of [...this.beats.keys()]) if (k.startsWith(`${id}:`)) this.beats.delete(k); }

  private push(name: string, mat: Matrix, tint?: RGB) {
    const e = this.meshes.get(name);
    if (!e || e.n >= 128) return;
    mat.copyToArray(e.buf, e.n * 16);
    if (e.tint && tint) e.tint.set(tint, e.n * 3);
    e.n++;
  }

  /** Golpes por segundo de cada animação de golpe (o golpe acerta no fim de cada ciclo). */
  private static SPEED: Partial<Record<Anim, number>> = { chop: 0.9, slow: 0.6, hammer: 1.6, dig: 0.7, shoot: 0.36 };

  /** Ângulo do braço (radianos; -π/2 = esticado para a frente, -π = para cima) e avanço do corpo. */
  private pose(anim: Anim, t: number, on: boolean): [number, number, number] {
    const D = Math.PI / 180;
    if (!on || anim === 'idle' || anim === 'patrol') return [-8 * D + Math.sin(t * 0.9) * 6 * D, 0, Math.sin(t * 0.45) * 0.12];
    const cyc = (speed: number) => (t * speed) % 1;
    // golpe: sobe devagar (60% do ciclo), desce depressa
    const strike = (up: number, down: number, speed: number) => {
      const p = cyc(speed);
      const k = p < 0.6 ? p / 0.6 : 1 - (p - 0.6) / 0.4;
      const e = p < 0.6 ? k * k * (3 - 2 * k) : k * k;
      return down + (up - down) * e;
    };
    switch (anim) {
      case 'chop': return [strike(-172 * D, -62 * D, Workers.SPEED.chop!), 0, 0];
      case 'slow': return [strike(-165 * D, -55 * D, Workers.SPEED.slow!), 0, 0];
      case 'hammer': return [strike(-150 * D, -78 * D, Workers.SPEED.hammer!), 0, 0];
      case 'dig': return [strike(-140 * D, -40 * D, Workers.SPEED.dig!), 0, 0];
      case 'push': return [-72 * D + Math.sin(t * 2.2) * 6 * D, Math.sin(t * 2.2) * 0.28, 0];
      case 'shoot': { const p = cyc(Workers.SPEED.shoot!), k = p > FLY ? 1 - (p - FLY) / (1 - FLY) * 0.4 : p < 0.2 ? 0.6 * (1 - p / 0.2) : 0; return [0, -0.22 * k, 0]; }
      case 'thrust': { const p = cyc(0.8); const f = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75; return [-88 * D, f * 0.55 - 0.15, 0]; }
    }
    return [0, 0, 0];
  }

  sync(dt: number) {
    this.time += dt;
    for (const e of this.meshes.values()) e.n = 0;
    for (const [id, L] of this.live) {
      if (!L.here()) continue; // fugiram ao toque do sino, ou andam com os baldes de água
      const on = L.working();
      const cr = Math.cos(L.rot), sr = Math.sin(L.rot);
      L.spots.forEach((sp, i) => {
        const t = this.time + L.phase * 10 + i * 1.7;
        let lx = sp.x, lz = sp.z, face = Math.atan2(sp.tx - sp.x, sp.tz - sp.z);
        if (sp.anim === 'patrol') {
          // volta ao adarve da torre: quadrado de lado 2·1,5 m, devagar, com paragens nos cantos
          const per = 8, u = (t * 0.35) % per, side = Math.floor(u / 2), f = Math.min(1, (u % 2) * 0.75);
          const C = [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]];
          const a = C[side % 4], b = C[(side + 1) % 4];
          lx = a[0] + (b[0] - a[0]) * f; lz = a[1] + (b[1] - a[1]) * f;
          face = Math.atan2(b[0] - a[0], b[1] - a[1]);
        }
        const [ang, fwd, sway] = this.pose(sp.anim, t, on);
        lx += Math.sin(face) * fwd; lz += Math.cos(face) * fwd;
        const wx = L.bx + lx * cr + lz * sr, wz = L.bz - lx * sr + lz * cr;
        const wy = sp.ground === false ? L.by + (sp.y ?? 0) : this.terrain.heightAt(wx, wz) + (sp.y ?? 0);
        const yaw = L.rot + face + sway;
        // No fim de cada golpe: faíscas, lascas, pó ou terra no sítio onde a ferramenta bate.
        const sp_ = Workers.SPEED[sp.anim];
        if (sp.fx && sp_ && on && dt > 0) {
          const key = `${id}:${i}`, beat = Math.floor(t * sp_);
          if (this.beats.has(key) && this.beats.get(key) !== beat) {
            const hx = L.bx + sp.tx * cr + sp.tz * sr, hz = L.bz - sp.tx * sr + sp.tz * cr;
            this.fx.burst(sp.fx, hx, wy + (sp.fy ?? 0.5), hz);
            this.onStrike?.(sp.fx, hx, hz);
          }
          this.beats.set(key, beat);
        }
        // O virote a voar até ao alvo, onde chega no fim da volta.
        const p = sp.anim === 'shoot' && on ? (t * sp_!) % 1 : 0;
        if (p > FLY) {
          const k = (p - FLY) / (1 - FLY), x = sp.x + (sp.tx - sp.x) * k, z = sp.z + (sp.tz - sp.z) * k, X = L.bx + x * cr + z * sr, Z = L.bz - x * sr + z * cr;
          Matrix.RotationYToRef(L.rot + face, this.t2); this.t2.setTranslationFromFloats(X, wy + 1.5 + (sp.fy! - 1.5) * k, Z); this.push('virote', this.t2);
        }
        // corpo
        Matrix.ScalingToRef(SCALE, SCALE, SCALE, this.t1);
        Matrix.RotationYToRef(yaw, this.t2);
        this.t1.multiplyToRef(this.t2, this.m);
        this.m.setTranslationFromFloats(wx, wy, wz);
        this.push(sp.body, this.m, sp.tint);
        if (!sp.arm || sp.body === 'mulher') return;
        // braço: roda no ombro, depois segue o corpo
        Matrix.RotationXToRef(ang, this.t1);
        Matrix.TranslationToRef(SHOULDER[0], SHOULDER[1], SHOULDER[2], this.t2);
        this.t1.multiplyToRef(this.t2, this.m);
        this.m.multiplyToRef(this.bodyMatrix(yaw, wx, wy, wz), this.t1);
        this.push(sp.arm, this.t1);
      });
    }
    for (const e of this.meshes.values()) {
      e.mesh.thinInstanceCount = e.n;
      e.mesh.thinInstanceBufferUpdated('matrix');
      if (e.tint) e.mesh.thinInstanceBufferUpdated('tint');
    }
  }

  private bm = new Matrix(); private bt = new Matrix();
  private bodyMatrix(yaw: number, x: number, y: number, z: number): Matrix {
    Matrix.ScalingToRef(SCALE, SCALE, SCALE, this.bm);
    Matrix.RotationYToRef(yaw, this.bt);
    this.bm.multiplyToRef(this.bt, this.bm);
    this.bm.setTranslationFromFloats(x, y, z);
    return this.bm;
  }
}
