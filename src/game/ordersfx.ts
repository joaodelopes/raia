import { Color3, Material, Mesh, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import type { Flags } from '../flags';
import { FIELD } from '../sim/data';
import type { Vec2 } from '../sim/game';
import type { Survey } from '../sim/war';
import { BANNER } from './troops';
import type { GameView } from './view';

type RGB = [number, number, number];
const RED: RGB = [1, 0.14, 0.08], BLUE: RGB = [0.25, 0.6, 1];
/** Do vermelho ao verde, conforme as hipóteses de ganhar. */
const tone = (k: number): RGB => (k < 0.45 ? [1, 0.2, 0.1] : k < 0.7 ? [1, 0.76, 0.15] : [0.3, 1, 0.2]);

/** O caminho sem os degraus da grelha: ficam só as viragens a sério (`slack`: quanto se pode afastar, em metros), arredondadas. */
function smooth(path: Vec2[], slack = 9): Vec2[] {
  const thin = (p: Vec2[]): Vec2[] => {
    if (p.length < 3) return p;
    const a = p[0], b = p[p.length - 1], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    let at = 0, far = slack;
    p.forEach((q, k) => { const d = Math.abs((b.x - a.x) * (q.z - a.z) - (b.z - a.z) * (q.x - a.x)) / L; if (d > far) { far = d; at = k; } });
    return at ? [...thin(p.slice(0, at + 1)), ...thin(p.slice(at)).slice(1)] : [a, b];
  };
  let p = thin(path);
  const mix = (a: Vec2, b: Vec2, f: number) => ({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
  for (let n = 0; n < 2; n++) p = p.flatMap((q, k) => (k === 0 || k === p.length - 1 ? [q] : [mix(q, p[k - 1], 0.25), mix(q, p[k + 1], 0.25)]));
  return p;
}

/**
 * As ordens da tropa vistas no mapa: o estandarte onde ela espera, com o círculo até onde sai ao caminho de quem passa,
 * e, enquanto se escolhe o sítio, a linha vermelha por onde eles vêm.
 */
export class OrdersFx {
  private mat: StandardMaterial;
  private flags: ReturnType<Flags['standard']>[]; private ghost: ReturnType<Flags['standard']>;
  private strips = new Map<string, { mesh: Mesh; key: string }>();
  /** O sítio para onde se está a apontar. */
  private aim: { at: Vec2; color: RGB } | null = null;
  private route: Vec2[] | null = null;

  constructor(private scene: Scene, private view: GameView, flags: Flags) {
    const m = this.mat = new StandardMaterial('ordens', scene);
    m.disableLighting = true; m.emissiveColor = Color3.White(); m.specularColor = Color3.Black(); m.backFaceCulling = false; m.zOffset = -8; m.disableDepthWrite = true; m.fogEnabled = false;
    m.transparencyMode = Material.MATERIAL_ALPHABLEND;
    this.flags = Array.from({ length: 4 }, () => flags.standard(false)); this.ghost = flags.standard(false);
  }

  /** A escolher o sítio: por onde vêm (sem nada, acabou a escolha). */
  plan(route: Vec2[] | null) { this.route = route && smooth(route); if (!route) this.aim = null; }
  /** Para onde se aponta, e o que se ganha lá (`ok`: pode-se lá ir). */
  point(at: Vec2, v: Survey, ok: boolean) { this.aim = { at, color: !ok ? RED : v.onWay ? tone(v.odds) : [0.85, 0.85, 0.85] }; }

  /** Em cada frame. `radius`: a distância da câmara, para o estandarte se ver de longe. */
  sync(radius: number) {
    const { view } = this, big = Math.max(1.5, Math.min(6, radius / 75)), wide = radius < 260 ? 1.1 : radius < 600 ? 2.4 : 5, a = this.aim;
    const put = (f: ReturnType<Flags['standard']>, p: Vec2 | null) => f(p?.x ?? 0, p ? view.ground(p.x, p.z) : 0, p?.z ?? 0, p ? big : 0);
    // Onde está à espera a guarnição e cada companhia, com a cor do seu capitão.
    const { s, bands } = view.game, posts = [{ o: s.orders, color: BLUE }, ...bands.away.map(b => ({ o: b.orders, color: BANNER[b.who ?? 'soltos'] }))].flatMap(q => (q.o?.mode === 'hold' ? [{ at: { x: q.o.x, z: q.o.z }, color: q.color }] : []));
    this.flags.forEach((f, i) => put(f, posts[i]?.at ?? null)); put(this.ghost, a?.at ?? null);
    for (let i = 0; i < Math.max(this.flags.length, posts.length); i++) { const p = posts[i]; this.strip(`posto${i}`, p ? `${p.at.x},${p.at.z},${wide},${p.color}` : null, () => this.ring(p.at, p.color, wide * 0.8, 0.7)); }
    this.strip('mira', a && `${a.at.x.toFixed(0)},${a.at.z.toFixed(0)},${a.color},${wide}`, () => this.ring(a!.at, a!.color, wide, 0.95));
    this.strip('caminho', this.route && `${this.route.length},${this.route[0]?.x.toFixed(0)},${wide}`, () => this.dashes(this.route!, wide * 1.3));
  }

  /** Uma tira no chão, que só se refaz quando muda (`key` null: tira-se). */
  private strip(name: string, key: string | null, make: () => { pos: number[]; col: number[]; idx: number[] }) {
    const was = this.strips.get(name);
    if ((was?.key ?? null) === key) return;
    was?.mesh.dispose(); this.strips.delete(name);
    if (key === null) return;
    const { pos, col, idx } = make(), mesh = new Mesh(`ordens_${name}`, this.scene), v = new VertexData();
    v.positions = pos; v.colors = col; v.indices = idx; v.normals = pos.map((_, k) => (k % 3 === 1 ? 1 : 0)); v.applyToMesh(mesh);
    mesh.hasVertexAlpha = true; mesh.material = this.mat; mesh.isPickable = false; mesh.renderingGroupId = name.startsWith('posto') ? 0 : 1;
    this.strips.set(name, { mesh, key });
  }
  private ring(c: Vec2, color: RGB, w: number, alpha: number) {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], N = 96, R = FIELD.reach;
    for (let k = 0; k <= N; k++) for (const [r, f] of [[R - w, 0.25], [R, 1], [R + w, 0.25]] as const) { const a = (k / N) * Math.PI * 2, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; pos.push(x, this.view.ground(x, z) + 1, z); col.push(...color, alpha * f); }
    for (let k = 0; k < N; k++) for (const s of [0, 1]) { const n = k * 3 + s; idx.push(n, n + 1, n + 3, n + 1, n + 4, n + 3); }
    return { pos, col, idx };
  }
  /** Setas vermelhas ao longo do caminho, a apontar para a vila. */
  private dashes(path: Vec2[], w: number) {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], step = 9 + w * 2.5, len = step * 0.55;
    let left = 0;
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1], b = path[k], L = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / (L || 1), uz = (b.z - a.z) / (L || 1);
      for (; left < L; left += step) {
        const x = a.x + ux * left, z = a.z + uz * left, n = pos.length / 3;
        for (const [f, s] of [[0, -1], [0.3, 0], [0, 1], [1, 0]]) { const px = x + ux * f * len - uz * s * w, pz = z + uz * f * len + ux * s * w; pos.push(px, this.view.ground(px, pz) + 1.2, pz); col.push(...RED, 0.95); }
        idx.push(n, n + 1, n + 3, n + 1, n + 2, n + 3);
      }
      left -= L;
    }
    return { pos, col, idx };
  }
}
