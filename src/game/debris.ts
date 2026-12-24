import { Color3, Color4, Mesh, MeshBuilder, ParticleSystem, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import type { Look } from '../look';
import { smokeTone, type Puffs } from './pops';

interface Stone { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; wx: number; wy: number; s: number; t: number; floor: number }
const MAX = 200, LIFE = 3.4;

/** Pedras que saltam: lascas quando uma bala acerta na muralha, e uma chuva delas quando um pano vem abaixo. */
export class Debris {
  private mesh: Mesh; private buf = new Float32Array(16 * MAX); private stones: Stone[] = [];

  constructor(scene: Scene, look: Look, private ground: (x: number, z: number) => number) {
    const m = this.mesh = MeshBuilder.CreateBox('pedras_soltas', { width: 1.25, height: 0.8, depth: 1 }, scene), mat = new StandardMaterial('pedras_soltas', scene);
    mat.diffuseColor = new Color3(0.56, 0.48, 0.39); mat.specularColor = Color3.Black();
    m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
    m.thinInstanceSetBuffer('matrix', this.buf, 16, false); m.thinInstanceCount = 0;
    look.addCaster(m);
  }

  /** `n` pedras a saltar de um ponto, para o lado (dx, dz); `power`: força do salto; `size`: tamanho. */
  burst(p: { x: number; y: number; z: number }, n: number, dx = 0, dz = 0, power = 7, size = 0.5, spread = 1.5) {
    const r = () => Math.random() - 0.5;
    for (let k = 0; k < n && this.stones.length < MAX; k++) {
      const x = p.x + r() * spread * 2, z = p.z + r() * spread * 2;
      this.stones.push({ x, y: p.y + r() * spread, z, vx: dx * power * (0.3 + Math.random() * 0.7) + r() * power, vy: power * (0.35 + Math.random() * 0.75), vz: dz * power * (0.3 + Math.random() * 0.7) + r() * power, rx: r() * 6, ry: r() * 6, wx: r() * 14, wy: r() * 14, s: size * (0.5 + Math.random()), t: 0, floor: this.ground(x, z) });
    }
  }

  sync(dt: number) {
    if (!this.stones.length && !this.mesh.thinInstanceCount) return;
    dt = Math.min(dt, 0.08);
    this.stones = this.stones.filter(q => {
      if ((q.t += dt) > LIFE) return false;
      q.vy -= 19 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rx += q.wx * dt; q.ry += q.wy * dt;
      const low = q.floor + q.s * 0.35;
      if (q.y < low && q.vy < 0) { q.y = low; q.vy *= -0.32; q.vx *= 0.55; q.vz *= 0.55; q.wx *= 0.4; q.wy *= 0.4; q.floor = this.ground(q.x, q.z); }
      return true;
    });
    this.stones.forEach((q, i) => {
      const s = q.s * Math.min(1, (LIFE - q.t) / 0.5), a = Math.cos(q.rx), b = Math.sin(q.rx), c = Math.cos(q.ry), d = Math.sin(q.ry);
      this.buf.set([c * s, 0, -d * s, 0, d * b * s, a * s, c * b * s, 0, d * a * s, -b * s, c * a * s, 0, q.x, q.y, q.z, 1], i * 16);
    });
    this.mesh.thinInstanceCount = this.stones.length; this.mesh.thinInstanceBufferUpdated('matrix');
  }
}

/** Fumo de uma fogueira, de um sítio a arder ou de uma batalha: tamanho, tom e quanto tempo dura cada baforada. */
const KINDS = {
  fogueira: { size: 0.75, tone: 0.97, life: 4, rise: 2.6, cap: 160 },
  incendio: { size: 2.1, tone: 0.42, life: 6.5, rise: 4.2, cap: 200 },
  batalha: { size: 2.6, tone: 1, life: 6, rise: 0.9, cap: 200 },
  chama: { size: 1.9, tone: 1, life: 0.95, rise: 5.5, cap: 320 }
};
export type Smoke = keyof typeof KINDS;
/** Onde sai fumo: `rate`: baforadas por segundo; `spread`: até onde se espalham (m). */
export interface Plume { x: number; y: number; z: number; kind: Smoke; rate: number; spread?: number }

/** Colunas de fumo que ficam no ar: fogueiras do acampamento, muralhas acabadas de cair e a nuvem de uma batalha. */
export class Plumes {
  private due = { fogueira: [] as Plume[], incendio: [] as Plume[], batalha: [] as Plume[], chama: [] as Plume[] };
  private all: { ps: ParticleSystem; due: Plume[] }[];
  private list = new Map<string, Plume>(); private wait = new Map<string, number>();

  constructor(scene: Scene, tex: Puffs['tex']) {
    this.all = (Object.keys(KINDS) as Smoke[]).map(kind => {
      const K = KINDS[kind], due = this.due[kind], ps = new ParticleSystem(`fumo_${kind}`, K.cap, scene);
      ps.particleTexture = tex; if (kind !== 'chama') ps.textureMask = smokeTone; ps.emitter = new Vector3(0, 0, 0); ps.emitRate = 0;
      ps.startPositionFunction = (_m, pos) => {
        const p = due.shift(), r = () => (Math.random() - 0.5) * 2 * (p?.spread ?? 0.25);
        if (p) pos.set(p.x + r(), p.y + Math.random() * (kind === 'chama' ? 2.2 : 0.6), p.z + r()); else pos.set(0, -1000, 0);
      };
      ps.direction1 = new Vector3(-0.15, 1, -0.1); ps.direction2 = new Vector3(0.3, 1, 0.25);
      ps.minLifeTime = K.life * 0.75; ps.maxLifeTime = K.life; ps.minEmitPower = K.rise * 0.7; ps.maxEmitPower = K.rise;
      ps.minSize = 1; ps.maxSize = 1;
      ps.addSizeGradient(0, 0.6 * K.size, 0.95 * K.size); if (kind !== 'chama') ps.addSizeGradient(0.3, 1.5 * K.size, 2.1 * K.size); if (kind !== 'chama') ps.addSizeGradient(1, 2.7 * K.size, 3.7 * K.size);
      if (kind === 'chama') {
        // Lume: nasce amarelo, passa a laranja e acaba a sumir-se em vermelho, cada vez mais fino.
        ps.addSizeGradient(0.2, 1.1 * K.size, 1.7 * K.size); ps.addSizeGradient(1, 0.15, 0.4);
        ps.addColorGradient(0, new Color4(1, 0.82, 0.3, 0)); ps.addColorGradient(0.08, new Color4(1, 0.68, 0.14, 0.95)); ps.addColorGradient(0.35, new Color4(1, 0.4, 0.05, 0.92)); ps.addColorGradient(1, new Color4(0.7, 0.1, 0.03, 0));
        ps.minAngularSpeed = -2; ps.maxAngularSpeed = 2; ps.minInitialRotation = 0; ps.maxInitialRotation = 6.28;
        ps.minScaleY = 1.2; ps.maxScaleY = 1.7; ps.blendMode = ParticleSystem.BLENDMODE_STANDARD; ps.gravity = new Vector3(0.4, 1.5, 0.3);
        ps.start();
        return { ps, due };
      }
      const c = K.tone, light = Math.min(1, c + 0.25);
      ps.addColorGradient(0, new Color4(c, c, c, 0)); ps.addColorGradient(0.08, new Color4(c, c, c, 0.92));
      ps.addColorGradient(0.6, new Color4(light, light, light, 0.7)); ps.addColorGradient(1, new Color4(light, light, light, 0));
      ps.gravity = new Vector3(0.55, 0, 0.35);
      ps.minInitialRotation = -0.7; ps.maxInitialRotation = 0.7; ps.minAngularSpeed = -0.3; ps.maxAngularSpeed = 0.3;
      ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      ps.start();
      return { ps, due };
    });
  }

  /** Acende (ou apaga, com `null`) uma coluna. */
  set(key: string, p: Plume | null) { if (p) this.list.set(key, p); else { this.list.delete(key); this.wait.delete(key); } }
  /** Apaga todas as que começam por este nome. */
  clear(prefix: string) { for (const k of [...this.list.keys()]) if (k.startsWith(prefix)) this.set(k, null); }
  /** Baforadas soltas, já. */
  puff(p: Plume, n = 1) { for (let i = 0; i < n && this.due[p.kind].length < 40; i++) this.due[p.kind].push(p); }

  sync(dt: number) {
    for (const [k, p] of this.list) {
      const w = (this.wait.get(k) ?? Math.random() / p.rate) - dt;
      this.wait.set(k, w > 0 ? w : (0.7 + Math.random() * 0.6) / p.rate);
      if (w <= 0) this.puff(p);
    }
    for (const q of this.all) q.ps.manualEmitCount = q.due.length;
  }
}
