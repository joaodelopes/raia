import { Color3, Color4, DynamicTexture, Mesh, ParticleSystem, Scene, StandardMaterial, Vector3, VertexBuffer, VertexData } from '@babylonjs/core';
import type { Look } from '../look';

type P = { x: number; z: number };
const COLORS: [number, number, number][] = [[0.93, 0.16, 0.12], [1, 0.78, 0.14], [0.16, 0.42, 0.92], [0.2, 0.66, 0.26], [1, 0.97, 0.9], [0.94, 0.4, 0.62]];
/** Altura dos mastros, e quanto o cordel descai ao meio (m). */
const POLE = 7.6, SAG = 1.5;
/** Segundos a erguer e a arrear. */
const RISE = 0.9;

/** O arraial: mastros à volta do largo com cordéis de bandeirinhas que abanam, e papelinhos de cor a cair. */
export class Feast {
  private mesh: Mesh | null = null; private base = new Float32Array(0); private tips: { at: number; seed: number }[] = [];
  private ends: [P[], P[]] | null = null; private up = 0; private time = 0; private paper: ParticleSystem; private rain = 0;
  private spot = { x: 0, y: 0, z: 0, r: 10 };

  constructor(private scene: Scene, private look: Look, private ground: (x: number, z: number) => number, low: boolean) {
    const S = 32, t = new DynamicTexture('papelinhos', { width: S * COLORS.length, height: S }, scene, false), c = t.getContext() as CanvasRenderingContext2D;
    COLORS.forEach((q, i) => { c.fillStyle = `rgb(${q.map(v => Math.round(v * 255)).join()})`; c.fillRect(i * S + 5, 8, S - 10, S - 16); });
    t.hasAlpha = true; t.update();
    const ps = new ParticleSystem('papelinhos', low ? 160 : 420, scene, null, true);
    ps.particleTexture = t; ps.spriteCellWidth = S; ps.spriteCellHeight = S; ps.startSpriteCellID = 0; ps.endSpriteCellID = COLORS.length - 1; ps.spriteRandomStartCell = true; ps.spriteCellChangeSpeed = 0;
    ps.emitter = Vector3.Zero(); ps.emitRate = 0; ps.minLifeTime = 3.2; ps.maxLifeTime = 5; ps.minSize = 0.5; ps.maxSize = 0.95;
    ps.color1 = ps.color2 = new Color4(1, 1, 1, 1); ps.colorDead = new Color4(1, 1, 1, 0); ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.gravity = new Vector3(0, -1.1, 0); ps.minEmitPower = 0.6; ps.maxEmitPower = 1.6; ps.minAngularSpeed = -7; ps.maxAngularSpeed = 7; ps.maxInitialRotation = 6.3;
    ps.direction1 = new Vector3(-1.4, -1.6, -1.4); ps.direction2 = new Vector3(1.4, -0.4, 1.4);
    ps.startPositionFunction = (_m, pos) => { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * this.spot.r; pos.set(this.spot.x + Math.cos(a) * r, this.spot.y + Math.random() * 5, this.spot.z + Math.sin(a) * r); };
    this.paper = ps;
  }

  /** Papelinhos a cair à volta deste sítio, durante uns segundos. */
  confetti(x: number, z: number, r: number, seconds: number, high = 14) {
    this.spot = { x, y: this.ground(x, z) + high, z, r }; this.rain = seconds;
    this.paper.emitRate = this.paper.getCapacity() / 4.4; this.paper.start();
  }

  /** Onde hão de ficar os cordéis: entre estes dois lados do largo (pontos na mesma ordem). Só se fazem quando houver festa. */
  string(a: P[], b: P[]) { this.ends = [a, b]; }
  private hang([a, b]: [P[], P[]]) {
    this.ends = null;
    this.mesh && this.look.removeCaster(this.mesh); this.mesh?.dispose();
    const pos: number[] = [], col: number[] = [], idx: number[] = []; this.tips = [];
    const tri = (p: number[][], c: readonly number[]) => { const n = pos.length / 3; for (const q of p) { pos.push(...q); col.push(c[0], c[1], c[2], 1); } for (let i = 1; i < p.length - 1; i++) idx.push(n, n + i, n + i + 1); };
    const y0 = Math.min(...[...a, ...b].map(p => this.ground(p.x, p.z)));
    this.mesh = new Mesh('arraial', this.scene); this.mesh.position.y = y0;
    const top = (p: P) => [p.x, this.ground(p.x, p.z) - y0 + POLE, p.z];
    const red = COLORS[0], white = COLORS[4], rope = [0.36, 0.24, 0.14];
    for (const p of [...a, ...b]) {
      // Mastro às riscas, com uma bola em cima.
      const g = this.ground(p.x, p.z) - y0, ring = (k: number, r: number, y: number) => [p.x + Math.cos((k * Math.PI) / 3) * r, y, p.z + Math.sin((k * Math.PI) / 3) * r];
      for (let j = 0; j < 8; j++) for (let k = 0; k < 6; k++) { const lo = g - 0.4 + ((POLE + 0.6) * j) / 8, hi = g - 0.4 + ((POLE + 0.6) * (j + 1)) / 8; tri([ring(k, 0.17, lo), ring(k + 1, 0.17, lo), ring(k + 1, 0.17, hi), ring(k, 0.17, hi)], j % 2 ? white : red); }
      for (let k = 0; k < 6; k++) { const y = g + POLE + 0.42; tri([ring(k, 0.36, y), ring(k + 1, 0.36, y), [p.x, y + 0.4, p.z]], COLORS[1]); tri([ring(k, 0.36, y), ring(k + 1, 0.36, y), [p.x, y - 0.4, p.z]], COLORS[1]); }
    }
    let n = 0;
    const line = (p: P, q: P) => {
      const A = top(p), B = top(q), l = Math.hypot(B[0] - A[0], B[2] - A[2]), steps = Math.max(4, Math.round(l / 1.05)), ux = (B[0] - A[0]) / l, uz = (B[2] - A[2]) / l;
      const at = (t: number) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - SAG * 4 * t * (1 - t), A[2] + (B[2] - A[2]) * t];
      for (let k = 0; k < steps; k++) {
        const s = at(k / steps), e = at((k + 1) / steps), m = at((k + 0.5) / steps);
        tri([s, e, [e[0], e[1] - 0.09, e[2]], [s[0], s[1] - 0.09, s[2]]], rope);
        this.tips.push({ at: pos.length / 3 + 2, seed: n * 1.7 });
        tri([[m[0] - ux * 0.36, m[1], m[2] - uz * 0.36], [m[0] + ux * 0.36, m[1], m[2] + uz * 0.36], [m[0], m[1] - 0.98, m[2]]], COLORS[n++ % COLORS.length]);
      }
    };
    for (let i = 0; i < a.length; i++) { line(a[i], b[i]); if (i) { line(a[i - 1], b[i]); line(a[i - 1], a[i]); line(b[i - 1], b[i]); } }
    const vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.colors = col; vd.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0));
    vd.applyToMesh(this.mesh, true);
    let mat = this.scene.getMaterialByName('arraial') as StandardMaterial | null;
    if (!mat) { mat = new StandardMaterial('arraial', this.scene); mat.backFaceCulling = false; mat.specularColor = Color3.Black(); mat.emissiveColor = new Color3(0.14, 0.14, 0.14); }
    this.mesh.material = mat; this.mesh.isPickable = false; this.mesh.setEnabled(this.up > 0);
    this.look.addCaster(this.mesh);
    this.base = new Float32Array(pos);
  }

  /** `on`: há festa. */
  sync(dt: number, on: boolean) {
    this.time += dt;
    if (this.rain > 0 && (this.rain -= dt) <= 0) { this.paper.emitRate = 0; this.paper.stop(); }
    this.up = Math.max(0, Math.min(1, this.up + (on ? dt : -dt) / RISE));
    if (this.ends && this.up) this.hang(this.ends);
    const m = this.mesh; if (!m) return;
    m.setEnabled(this.up > 0);
    if (!this.up || !dt) return;
    const a = this.up, k = on ? 1 + 2.7 * (a - 1) ** 3 + 1.7 * (a - 1) ** 2 : a;
    m.scaling.y = Math.max(0.01, k);
    const pos = m.getVerticesData(VertexBuffer.PositionKind) as Float32Array | null; if (!pos) return;
    for (const { at, seed } of this.tips) {
      const w = Math.sin(this.time * 3.4 + seed) * 0.26 + Math.sin(this.time * 5.7 + seed * 2.3) * 0.12, i = at * 3;
      pos[i] = this.base[i] + w; pos[i + 1] = this.base[i + 1] + Math.abs(w) * 0.3; pos[i + 2] = this.base[i + 2] + w * 0.6;
    }
    m.updateVerticesData(VertexBuffer.PositionKind, pos);
  }
}
