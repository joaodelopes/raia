import { Color3, DynamicTexture, Material, Mesh, MeshBuilder, Scene, StandardMaterial, VertexBuffer, VertexData } from '@babylonjs/core';
import type { Flags } from '../flags';
import type { Hot } from './alarm';
import type { GameView } from './view';

const LIFE = 0.55, STARS = 18, SPARE = 3, SHAPES = 5;
/** Raio (m) do anel no chão à volta de uma luta, por dentro e por fora. */
const RING = [15.6, 18.4];
/** Segundos que um edifício saqueado fica a fumegar. */
const SMOULDER = 40;

/**
 * As lutas à vista de longe: estandartes dos dois lados a crescer com a distância, uma nuvem de pó, estrelas de banda
 * desenhada a cada pancada, um anel no chão repartido entre os dois lados (o azul cresce quando estamos a ganhar) e fogo no
 * edifício atacado.
 */
export class BattleFx {
  private marks = new Map<string, { ring: Mesh; mat: StandardMaterial; x: number; z: number; push: number }>();
  private flags: { red: ReturnType<Flags['standard']>[]; blue: ReturnType<Flags['standard']>[] };
  private stars: { m: Mesh; t: number; x: number; y: number; z: number; spin: number }[] = [];
  private tpl: Mesh; private due = 0; private quiet = 0; private time = 0;
  private smoke = new Map<string, number>(); private lit = new Set<string>();

  constructor(private scene: Scene, private view: GameView, flags: Flags) {
    const make = (red: boolean) => Array.from({ length: SPARE }, () => flags.standard(red));
    this.flags = { red: make(true), blue: make(false) };
    const mat = new StandardMaterial('estrelas', scene), tex = starTexture(scene);
    mat.diffuseTexture = tex; mat.emissiveTexture = tex; mat.useAlphaFromDiffuseTexture = true; mat.transparencyMode = Material.MATERIAL_ALPHATEST;
    mat.diffuseColor = Color3.Black(); mat.specularColor = Color3.Black(); mat.disableLighting = true; mat.fogEnabled = false; mat.backFaceCulling = false;
    this.tpl = MeshBuilder.CreatePlane('estrela', { size: 1, updatable: true }, scene);
    this.tpl.material = mat; this.tpl.setEnabled(false);
    view.troops.onBlow = (x, y, z) => { if (this.quiet > 0) return; this.quiet = 0.07 + Math.random() * 0.08; this.due = 0.9; this.star(x, y, z); };
  }

  /** Fogo num sítio durante uns segundos (um edifício que os castelhanos deitaram abaixo). */
  burn(x: number, z: number) {
    const key = `saque${x.toFixed(0)}_${z.toFixed(0)}`;
    this.smoke.set(key, SMOULDER);
    this.view.plumes.set(key, { x, y: this.view.ground(x, z) + 1, z, kind: 'incendio', rate: 2.4, spread: 4 });
    this.view.debris.burst({ x, y: this.view.ground(x, z) + 3, z }, 26, 0, 0, 8, 0.6, 3);
  }

  /** `dt` a sério para o que se mexe; `on`: o jogo está a andar; `radius`: distância da câmara. */
  sync(dt: number, hots: Hot[], on: boolean, radius: number) {
    this.time += dt; this.quiet -= dt;
    const { view } = this, big = Math.max(1.6, Math.min(6, radius / 70)), seen = new Set<string>(), fires = new Set<string>();
    let red = 0, blue = 0;
    for (const h of hots) {
      const r = h.raid, face = r && h.kind !== 'siege' ? view.troops.face(r) : undefined, fight = h.kind === 'fight';
      const mid = fight && face && !r!.fight?.relief ? face.mid : h, yaw = face?.yaw ?? 0, s = Math.sin(yaw), c = Math.cos(yaw);
      // Estandartes: o deles atrás da tropa deles, o nosso do outro lado, e maior o de quem está a ganhar.
      if (red < SPARE) { const back = fight ? 7 : 1.5, x = mid.x - s * back, z = mid.z - c * back; this.flags.red[red++](x, view.ground(x, z), z, fight ? big * (1.35 - 0.7 * (h.push ?? 0.5)) : big); }
      if (!fight) continue;
      if (blue < SPARE && h.ours) { const x = mid.x + s * 8, z = mid.z + c * 8; this.flags.blue[blue++](x, view.ground(x, z), z, big * (0.65 + 0.7 * (h.push ?? 0.5))); }
      seen.add(h.id);
      this.ring(h.id, mid.x, mid.z, yaw, h.push ?? 0.5);
      view.plumes.set(`luta${h.id}`, on && !r?.fight?.relief ? { // (a batalha das linhas já tem a sua nuvem)
        x: mid.x, y: view.ground(mid.x, mid.z) + 0.6, z: mid.z, kind: 'batalha', rate: radius < 130 ? 0.9 : 2.6, spread: 5 } : null);
      this.lit.add(h.id);
      if (on && (this.due -= dt) <= 0) {
        this.due = 0.16 + Math.random() * 0.2;
        const k = (Math.random() - 0.5) * 11, u = (Math.random() - 0.5) * 4, x = mid.x + c * k + s * u, z = mid.z - s * k + c * u;
        this.star(x, view.ground(x, z) + 1.6 + Math.random() * 2, z);
      }
      // O alvo arde quando a luta está a correr mal.
      const b = r && !r.gate && !r.siege && !r.fight?.field && view.game.s.buildings.find(q => q.id === r.targetId);
      if (b && r!.fight && !r!.fight.win && r!.fight.t > r!.fight.dur * 0.35) { const key = `alvo${b.id}`; fires.add(key); view.plumes.set(key, { x: b.x, y: view.ground(b.x, b.z) + 5, z: b.z, kind: 'incendio', rate: 2.2, spread: 2.5 }); this.lit.add(key); }
    }
    for (let k = red; k < SPARE; k++) this.flags.red[k](0, 0, 0, 0);
    for (let k = blue; k < SPARE; k++) this.flags.blue[k](0, 0, 0, 0);
    for (const k of [...this.lit]) if (!seen.has(k) && !fires.has(k)) { this.lit.delete(k); view.plumes.set(k.startsWith('alvo') ? k : `luta${k}`, null); }
    for (const [id, m] of this.marks) { if (!seen.has(id)) { m.ring.dispose(); m.mat.dispose(); this.marks.delete(id); } else m.mat.alpha = 0.45 + 0.35 * Math.sin(this.time * 5); }
    for (const [k, left] of this.smoke) { if (left - dt > 0) this.smoke.set(k, left - dt); else { this.smoke.delete(k); view.plumes.set(k, null); } }
    this.moveStars(dt, Math.max(2.6, Math.min(11, radius * 0.032)));
  }

  /** Anel no chão à volta da luta, a acompanhar o terreno: o lado azul é o nosso, e o tamanho dele diz quem vai à frente. */
  private ring(id: string, x: number, z: number, yaw: number, push: number) {
    const was = this.marks.get(id);
    if (was && Math.hypot(was.x - x, was.z - z) < 1.5 && Math.abs(was.push - push) < 0.02) return;
    was?.ring.dispose(); was?.mat.dispose();
    const pos: number[] = [], col: number[] = [], idx: number[] = [], N = 72, share = Math.max(0.06, Math.min(0.94, push));
    for (const [from, part, c] of [[Math.PI / 2 - yaw, share, [0.16, 0.5, 1]], [-Math.PI / 2 - yaw, 1 - share, [1, 0.14, 0.07]]] as [number, number, number[]][]) {
      const n = Math.max(2, Math.round(N * part)), span = Math.max(0.1, Math.PI * 2 * part - 0.07), first = pos.length / 3;
      for (let k = 0; k <= n; k++) for (const r of RING) { const a = from + (k / n - 0.5) * span, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; pos.push(px, this.view.ground(px, pz) + 0.9, pz); col.push(c[0], c[1], c[2], 1); }
      for (let k = 0; k < n; k++) { const i = first + k * 2; idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
    }
    const v = new VertexData(), ring = new Mesh('anel_luta', this.scene), mat = new StandardMaterial('anel_luta', this.scene);
    v.positions = pos; v.indices = idx; v.colors = col; v.normals = pos.map((_, k) => (k % 3 === 1 ? 1 : 0)); v.applyToMesh(ring);
    mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.specularColor = Color3.Black(); mat.backFaceCulling = false; mat.zOffset = -6; mat.disableDepthWrite = true; mat.alpha = 0.6;
    ring.material = mat; ring.isPickable = false;
    this.marks.set(id, { ring, mat, x, z, push });
  }

  private star(x: number, y: number, z: number) {
    let e = this.stars.find(p => p.t >= LIFE);
    if (!e) {
      if (this.stars.length >= STARS) return;
      const m = this.tpl.clone('estrela'); m.makeGeometryUnique(); m.billboardMode = Mesh.BILLBOARDMODE_ALL; m.isPickable = false; m.renderingGroupId = 1;
      this.stars.push(e = { m, t: LIFE, x, y, z, spin: 0 });
    }
    const k = Math.floor(Math.random() * SHAPES), n = SHAPES;
    e.m.setVerticesData(VertexBuffer.UVKind, [k / n, 0, (k + 1) / n, 0, (k + 1) / n, 1, k / n, 1]);
    Object.assign(e, { t: 0, x, y, z, spin: (Math.random() - 0.5) * 0.9 });
    e.m.setEnabled(true);
  }
  private moveStars(dt: number, size: number) {
    for (const e of this.stars) {
      if (e.t >= LIFE) continue;
      if ((e.t += dt) >= LIFE) { e.m.setEnabled(false); continue; }
      const k = e.t / LIFE, s = size * (k < 0.25 ? 0.4 + 2.6 * k : 1.05 - Math.max(0, k - 0.7) * 3);
      e.m.scaling.setAll(Math.max(0.01, s)); e.m.position.set(e.x, e.y + k * 1.2, e.z); e.m.rotation.z = e.spin;
    }
  }
}

/** Três estrelas de pancada (amarela, laranja e branca) e dois golpes de lâmina em meia-lua, com o contorno escuro. */
function starTexture(scene: Scene): DynamicTexture {
  const S = 128, t = new DynamicTexture('estrelas', { width: S * SHAPES, height: S }, scene, true), c = t.getContext() as CanvasRenderingContext2D;
  c.clearRect(0, 0, S * SHAPES, S);
  ([['#ffd21f', '#fff3b0', 9], ['#ff8a1f', '#ffe06a', 11], ['#ffffff', '#ffe9a8', 8]] as const).forEach(([out, inn, n], i) => {
    const shape = (r0: number, r1: number, fill: string) => {
      c.beginPath();
      for (let k = 0; k < n * 2; k++) { const a = (k / (n * 2)) * Math.PI * 2 + i, r = k % 2 ? r1 : r0 * (0.82 + 0.18 * Math.sin(k * 2.7)); c.lineTo(i * S + S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r); }
      c.closePath(); c.fillStyle = fill; c.fill();
    };
    shape(62, 34, '#5a2410'); shape(53, 27, out); shape(30, 16, inn);
  });
  for (const i of [3, 4]) {
    const moon = (r: number, thick: number, fill: string) => {
      const x = i * S + S / 2, d = i === 3 ? 1 : -1;
      c.beginPath(); c.arc(x - d * 14, S / 2, r, -1.25 + (d < 0 ? Math.PI : 0), 1.25 + (d < 0 ? Math.PI : 0));
      c.quadraticCurveTo(x - d * 14 + d * (r - thick) * 1.35, S / 2, x - d * 14 + Math.cos(1.25) * r * d, S / 2 - Math.sin(1.25) * r * d); c.closePath(); c.fillStyle = fill; c.fill();
    };
    moon(62, 30, '#5a2410'); moon(57, 21, '#ffffff');
  }
  t.hasAlpha = true;
  t.update();
  return t;
}
