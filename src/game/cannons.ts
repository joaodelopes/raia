import { Color4, Color3, Mesh, MeshBuilder, ParticleSystem, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import type { Look } from '../look';
import { kitRef } from '../models';
import type { Puffs } from './pops';

export interface P3 { x: number; y: number; z: number }
/** Uma peça no mapa: onde está e para onde aponta. */
export interface Gun extends P3 { yaw: number; size?: number }
interface Piece extends Gun { kick: number }
interface Shot { a: P3; b: P3; t: number; dur: number; arc: number; hit: () => void }
interface Blast extends P3 { dx: number; dy: number; dz: number; n: number }

const MAX = 48, BALLS = 24;
/** Boca do cano no modelo: distância ao eixo das rodas e altura. */
const MUZZLE = { out: 2.4, up: 1.62 };
/** Tamanho das peças: um pouco maiores do que ao natural, como a gente. */
const SIZE = 1.25;

/**
 * Artilharia à vista: as peças dos baluartes e as do acampamento castelhano, com o coice, o clarão, o fumo e a
 * bala no ar. O mesmo fumo, mais pequeno, serve às armas de fogo da tropa.
 */
export class Cannons {
  private mesh?: Mesh; private buf = new Float32Array(16 * MAX);
  private sets = new Map<string, Piece[]>();
  private shots: Shot[] = []; private balls: Mesh; private ballBuf = new Float32Array(16 * BALLS);
  private big: Smoke; private small: Smoke;
  private dirty = false;
  /** Tiro de canhão, de mosquete, ou uma bala que acerta (para o som). */
  onShot?: (x: number, z: number, what: 'canhao' | 'mosquete' | 'bala') => void;

  constructor(scene: Scene, look: Look, private puffs: Puffs) {
    const k = kitRef.edif?.index('canhao') ?? -1;
    if (kitRef.edif && k >= 0) {
      const m = this.mesh = kitRef.edif.single(k, [1, 1, 1], scene, 'canhoes');
      m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.makeGeometryUnique();
      m.thinInstanceSetBuffer('matrix', this.buf, 16, false); m.thinInstanceCount = 0;
      look.addCaster(m); look.addReceiver(m);
    }
    const b = this.balls = MeshBuilder.CreateSphere('balas', { diameter: 0.75, segments: 5 }, scene), mat = new StandardMaterial('balas', scene);
    mat.diffuseColor = new Color3(0.08, 0.08, 0.09); mat.specularColor = new Color3(0.2, 0.2, 0.2);
    b.material = mat; b.isPickable = false; b.alwaysSelectAsActiveMesh = true;
    b.thinInstanceSetBuffer('matrix', this.ballBuf, 16, false); b.thinInstanceCount = 0;
    this.big = new Smoke(scene, puffs.tex, 'fumo_canhao', 1, 260); this.small = new Smoke(scene, puffs.tex, 'fumo_mosquete', 0.34, 320);
  }

  /** Põe (ou tira, com uma lista vazia) as peças de um sítio. */
  set(key: string, list: Gun[]) {
    const old = this.sets.get(key);
    if (list.length) this.sets.set(key, list.map((g, i) => ({ ...g, kick: old?.[i]?.kick ?? 0 }))); else this.sets.delete(key);
    this.dirty = true;
  }

  /** Dispara a peça `i` de um sítio contra um ponto; `hit` corre quando a bala chega. */
  fire(key: string, i: number, to: P3, hit: () => void) {
    const g = this.sets.get(key)?.[i];
    if (!g || this.shots.length >= BALLS) return;
    const s = Math.sin(g.yaw), c = Math.cos(g.yaw), k = g.size ?? SIZE, a = { x: g.x + s * MUZZLE.out * k, y: g.y + MUZZLE.up * k, z: g.z + c * MUZZLE.out * k }, d = Math.hypot(to.x - a.x, to.z - a.z);
    g.kick = 1; this.dirty = true;
    this.big.blast({ ...a, dx: s, dy: 0.12, dz: c, n: 14 });
    this.shots.push({ a, b: { ...to }, t: 0, dur: Math.max(0.35, d / 120), arc: Math.min(16, d * 0.07), hit });
    this.onShot?.(a.x, a.z, 'canhao');
  }

  /** Tiro de arcabuz ou de mosquete: só fumo e clarão, que a bala não se vê. */
  musket(p: P3, yaw: number) {
    this.small.blast({ ...p, dx: Math.sin(yaw), dy: 0.1, dz: Math.cos(yaw), n: 5 });
    this.onShot?.(p.x, p.z, 'mosquete');
  }

  /** Bala que bate no chão ou na muralha: pó e estilhaços. */
  dust(p: P3, r = 1.6) { this.puffs.ring(p.x, p.y, p.z, r, 9); this.onShot?.(p.x, p.z, 'bala'); }

  sync(dt: number) {
    this.shots = this.shots.filter(s => { s.t += dt / s.dur; if (s.t < 1) return true; s.hit(); return false; });
    this.shots.forEach((s, i) => {
      const t = s.t, o = i * 16;
      this.ballBuf.fill(0, o, o + 16);
      this.ballBuf[o] = this.ballBuf[o + 5] = this.ballBuf[o + 10] = this.ballBuf[o + 15] = 1;
      this.ballBuf[o + 12] = s.a.x + (s.b.x - s.a.x) * t; this.ballBuf[o + 13] = s.a.y + (s.b.y - s.a.y) * t + s.arc * 4 * t * (1 - t); this.ballBuf[o + 14] = s.a.z + (s.b.z - s.a.z) * t;
    });
    if (this.shots.length || this.balls.thinInstanceCount) { this.balls.thinInstanceCount = this.shots.length; this.balls.thinInstanceBufferUpdated('matrix'); }
    if (!this.dirty || !this.mesh) return;
    let n = 0, moving = false;
    for (const l of this.sets.values()) for (const g of l) {
      if (n >= MAX) break;
      // O coice atira a peça para trás; volta devagar ao lugar.
      if (g.kick > 0) { g.kick = Math.max(0, g.kick - dt * 0.9); moving = true; }
      const k = g.size ?? SIZE, back = g.kick > 0.85 ? ((1 - g.kick) / 0.15) * 1.3 : 1.3 * (g.kick / 0.85) ** 1.5, s = Math.sin(g.yaw), c = Math.cos(g.yaw), hop = g.kick > 0.8 ? (1 - Math.abs(g.kick - 0.9) * 10) * 0.14 : 0;
      this.buf.set([c * k, 0, -s * k, 0, 0, k, 0, 0, s * k, 0, c * k, 0, g.x - s * back, g.y + hop, g.z - c * back, 1], n++ * 16);
    }
    this.dirty = moving;
    this.mesh.thinInstanceCount = n; this.mesh.thinInstanceBufferUpdated('matrix');
  }
}

/** Fumo de pólvora: uma língua de fogo e uma nuvem branca que sai para a frente e fica a pairar. */
class Smoke {
  private ps: ParticleSystem; private fire: ParticleSystem;
  private queue: Blast[] = []; private flames: Blast[] = [];

  constructor(scene: Scene, tex: Puffs['tex'], name: string, k: number, cap: number) {
    const make = (id: string, n: number, queue: Blast[], spread: number) => {
      const ps = new ParticleSystem(id, n, scene);
      ps.particleTexture = tex; ps.emitter = new Vector3(0, 0, 0); ps.emitRate = 0;
      ps.minSize = 1; ps.maxSize = 1; ps.minInitialRotation = -0.8; ps.maxInitialRotation = 0.8;
      let cur: Blast | undefined;
      ps.startPositionFunction = (_m, pos) => {
        cur = queue[0];
        if (!cur) { pos.set(0, -1000, 0); return; }
        const u = Math.random() * 1.6 * k;
        pos.set(cur.x + cur.dx * u, cur.y + cur.dy * u, cur.z + cur.dz * u);
        if (--cur.n <= 0) queue.shift();
      };
      ps.startDirectionFunction = (_m, dir) => { const r = () => (Math.random() - 0.5) * spread; if (cur) dir.set(cur.dx + r(), cur.dy + r() * 0.6, cur.dz + r()); else dir.set(0, 0, 0); };
      ps.start();
      return ps;
    };
    const p = this.ps = make(name, cap, this.queue, 0.7);
    p.minLifeTime = 1.5; p.maxLifeTime = 2.9; p.minEmitPower = 3 * k; p.maxEmitPower = 13 * k;
    p.color1 = new Color4(1, 1, 1, 0.95); p.color2 = new Color4(0.93, 0.92, 0.95, 0.9); p.colorDead = new Color4(0.95, 0.95, 1, 0);
    p.addSizeGradient(0, 0.9 * k, 1.5 * k); p.addSizeGradient(0.25, 2.6 * k, 4.2 * k); p.addSizeGradient(1, 4 * k, 6.4 * k);
    p.addDragGradient(0, 0.2); p.addDragGradient(0.3, 0.92); p.addDragGradient(1, 0.97);
    p.gravity = new Vector3(0.5, 0.35, 0.3); p.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    const f = this.fire = make(`${name}_fogo`, 60, this.flames, 0.35);
    f.minLifeTime = 0.09; f.maxLifeTime = 0.2; f.minEmitPower = 6 * k; f.maxEmitPower = 16 * k;
    f.color1 = new Color4(1, 0.86, 0.3, 1); f.color2 = new Color4(1, 0.5, 0.1, 1); f.colorDead = new Color4(1, 0.25, 0.05, 0);
    f.addSizeGradient(0, 1.4 * k, 2.2 * k); f.addSizeGradient(1, 2.4 * k, 3.6 * k); f.blendMode = ParticleSystem.BLENDMODE_ADD;
  }

  blast(b: Blast) {
    if (this.queue.length > 24) return;
    this.queue.push({ ...b }); this.ps.manualEmitCount = Math.max(0, this.ps.manualEmitCount) + b.n;
    const n = Math.max(2, Math.round(b.n / 3));
    this.flames.push({ ...b, n }); this.fire.manualEmitCount = Math.max(0, this.fire.manualEmitCount) + n;
  }
}
