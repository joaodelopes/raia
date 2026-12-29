import { Color3, DynamicTexture, Matrix, Mesh, MeshBuilder, Scene, StandardMaterial, VertexBuffer, VertexData } from '@babylonjs/core';
import type { Look } from './look';
import { hash2 } from './noise';

export interface FlagSpot { x: number; y: number; z: number; size: number; royal: boolean; castile?: boolean }

/** Panos: colunas ao longo do vento, linhas na altura. */
const NX = 12, NY = 5;
const COLORS: [number, number, number][] = [[0.9, 0.14, 0.1], [1, 0.76, 0.12], [0.16, 0.36, 0.86], [0.95, 0.93, 0.88], [0.2, 0.6, 0.2]];
/** Rumo do vento (o mesmo que varre a erva). */
const WIND = -0.57;

/**
 * Bandeiras nas torres: a bandeira real (escudetes azuis em branco, bordadura vermelha com castelos)
 * na menagem e nas portas, e galhardetes de cores nos cubelos. A real e a de Castela mudam com a época. O pano ondula a sério, calculado em
 * cada frame numa malha partilhada (poucos vértices), por isso a sombra e o contorno também ondulam.
 */
export class Flags {
  private cloths: { mesh: Mesh; base: Float32Array; pos: Float32Array; nor: Float32Array; idx: number[]; phase: number }[] = [];
  private time = 0;

  private poleMat: StandardMaterial;
  private mats: Record<'royal' | 'castile' | 'plain', StandardMaterial>;

  constructor(private scene: Scene, private look: Look, spots: FlagSpot[]) {
    const pm = new StandardMaterial('mastro', scene);
    pm.diffuseColor = new Color3(0.62, 0.4, 0.2); pm.specularColor = Color3.Black();
    this.poleMat = pm;
    const royalMat = new StandardMaterial('bandeira_real', scene);
    royalMat.diffuseTexture = royalTexture(scene);
    const castileMat = new StandardMaterial('bandeira_castela', scene);
    castileMat.diffuseTexture = castileTexture(scene);
    const plainMat = new StandardMaterial('galhardete', scene);
    for (const m of [royalMat, castileMat, plainMat]) {
      m.specularColor = Color3.Black(); m.backFaceCulling = false; m.twoSidedLighting = true;
      m.emissiveColor = new Color3(0.16, 0.16, 0.16); // pano fino: a luz passa
    }
    this.mats = { royal: royalMat, castile: castileMat, plain: plainMat };
    this.add(spots);
  }

  /** Iça bandeiras novas (uma torre acabada de construir); devolve como as arriar. */
  add(spots: FlagSpot[]): () => void {
    if (!spots.length) return () => {};
    const { scene, look } = this, mine: Mesh[] = [];
    const pole = MeshBuilder.CreateCylinder('mastros', { height: 1, diameterTop: 0.7, diameterBottom: 1, tessellation: 6 }, scene);
    pole.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0));
    pole.material = this.poleMat; pole.isPickable = false;
    const poles: number[] = [];
    for (const s of spots) {
      const m = Matrix.Scaling(0.13 * s.size, 5.2 * s.size, 0.13 * s.size).multiply(Matrix.Translation(s.x, s.y, s.z));
      poles.push(...m.asArray());
    }
    pole.thinInstanceSetBuffer('matrix', new Float32Array(poles), 16, true);
    pole.thinInstanceRefreshBoundingInfo(false);
    look.addCaster(pole);
    mine.push(pole);

    // Duas fases de cada feitio, para as bandeiras não baterem todas ao mesmo tempo.
    for (const kind of ['royal', 'castile', 'plain'] as const) for (const ph of [0, 1]) {
      const list = spots.filter((s, i) => (s.castile ? 'castile' : s.royal ? 'royal' : 'plain') === kind && i % 2 === ph), royal = kind !== 'plain';
      if (!list.length) continue;
      const mesh = cloth(scene, royal);
      mesh.material = this.mats[kind];
      mesh.isPickable = false;
      const mats: number[] = [], cols: number[] = [];
      for (const s of list) {
        const k = s.size, yaw = WIND + (hash2(Math.round(s.x), Math.round(s.z), 71) - 0.5) * 0.5;
        mats.push(...Matrix.Scaling(k, k, k).multiply(Matrix.RotationY(yaw)).multiply(Matrix.Translation(s.x, s.y + 5.1 * k, s.z)).asArray());
        const c = royal ? [1, 1, 1] : COLORS[Math.floor(hash2(Math.round(s.x), Math.round(s.z), 72) * COLORS.length)];
        cols.push(c[0], c[1], c[2], 1);
      }
      mesh.thinInstanceSetBuffer('matrix', new Float32Array(mats), 16, true);
      mesh.thinInstanceSetBuffer('color', new Float32Array(cols), 4, true);
      mesh.alwaysSelectAsActiveMesh = true;
      look.addCaster(mesh);
      const base = new Float32Array(mesh.getVerticesData(VertexBuffer.PositionKind)!);
      this.cloths.push({ mesh, base, pos: new Float32Array(base), nor: new Float32Array(base.length), idx: [...mesh.getIndices()!], phase: ph * 2.4 + (royal ? 0 : 1.1) });
      mine.push(mesh);
    }
    return () => { this.cloths = this.cloths.filter(c => !mine.includes(c.mesh)); for (const m of mine) { look.removeCaster(m); m.dispose(); } };
  }

  /** Estandarte que anda com a tropa: um mastro com o pano, que se muda de sítio (tamanho 0: guardado). */
  standard(castile: boolean): (x: number, y: number, z: number, size: number) => void {
    const pole = MeshBuilder.CreateCylinder('mastro_tropa', { height: 5.2, diameterTop: 0.09, diameterBottom: 0.15, tessellation: 6 }, this.scene), mesh = cloth(this.scene, true);
    pole.bakeTransformIntoVertices(Matrix.Translation(0, 2.6, 0));
    pole.material = this.poleMat; mesh.material = this.mats[castile ? 'castile' : 'royal'];
    mesh.parent = pole; mesh.position.y = 5.1; mesh.rotation.y = WIND;
    for (const m of [pole, mesh]) { m.isPickable = false; this.look.addCaster(m); }
    const base = new Float32Array(mesh.getVerticesData(VertexBuffer.PositionKind)!);
    this.cloths.push({ mesh, base, pos: new Float32Array(base), nor: new Float32Array(base.length), idx: [...mesh.getIndices()!], phase: this.cloths.length });
    pole.setEnabled(false);
    return (x, y, z, size) => { pole.setEnabled(size > 0); if (size > 0) { pole.position.set(x, y, z); pole.scaling.setAll(size); } };
  }

  /** Bandeiras de cada época: a antiga, a de D. Manuel (campo branco, coroa aberta) e a da Restauração (coroa fechada). */
  era(n: number) {
    if (n === this.age) return;
    this.age = n;
    const set = (m: StandardMaterial, make: () => DynamicTexture) => { m.diffuseTexture?.dispose(); m.diffuseTexture = make(); };
    set(this.mats.royal, () => (n ? crownTexture(this.scene, n > 1) : royalTexture(this.scene)));
    set(this.mats.castile, () => (n ? burgundyTexture(this.scene) : castileTexture(this.scene)));
  }
  private age = 0;

  sync(dt: number) {
    this.time += dt;
    for (const c of this.cloths) {
      if (!c.mesh.isEnabled()) continue;
      const t = this.time * 5.2 + c.phase, gust = 0.75 + 0.25 * Math.sin(this.time * 0.7 + c.phase);
      for (let i = 0; i < c.base.length; i += 3) {
        const x = c.base[i], y = c.base[i + 1], u = x / 3.4;
        const w = Math.sin(x * 2.1 - t + y * 0.35) * 0.42 * u * gust + Math.sin(x * 3.7 - t * 1.7) * 0.12 * u;
        c.pos[i] = x * (0.95 - 0.05 * u);
        c.pos[i + 1] = y + Math.sin(x * 1.6 - t * 0.8) * 0.16 * u - (1.15 - gust) * u * u * 0.9;
        c.pos[i + 2] = w;
      }
      VertexData.ComputeNormals(c.pos, c.idx, c.nor);
      c.mesh.updateVerticesData(VertexBuffer.PositionKind, c.pos);
      c.mesh.updateVerticesData(VertexBuffer.NormalKind, c.nor);
    }
  }
}

/** Pano local: x ao longo do vento (0 no mastro), y para baixo desde o topo; o galhardete acaba em bico duplo. */
function cloth(scene: Scene, royal: boolean): Mesh {
  const L = royal ? 3.4 : 3.6, H = royal ? 2.3 : 1.35;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const u = i / NX, v = j / NY, notch = royal ? 0 : Math.max(0, u - 0.55) / 0.45;
    const x = u * L - (royal ? 0 : notch * (1 - Math.abs(v - 0.5) * 2) * 1.1);
    pos.push(x, -(royal ? v * H : (0.5 + (v - 0.5) * (1 - 0.35 * u)) * H), 0);
    uv.push(u, 1 - v);
  }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const vd = new VertexData(), nor: number[] = [];
  VertexData.ComputeNormals(pos, idx, nor);
  vd.positions = pos; vd.uvs = uv; vd.indices = idx; vd.normals = nor;
  const m = new Mesh(royal ? 'bandeiras_reais' : 'galhardetes', scene);
  vd.applyToMesh(m, true);
  return m;
}

/** Castela e Leão, esquartelada: castelos de ouro em vermelho e leões de púrpura em prata. */
function castileTexture(scene: Scene): DynamicTexture {
  const W = 256, H = 176, t = new DynamicTexture('bandeira_castela', { width: W, height: H }, scene, true), c = t.getContext() as CanvasRenderingContext2D;
  for (const [x, y, lion] of [[0, 0, 0], [W / 2, 0, 1], [0, H / 2, 1], [W / 2, H / 2, 0]]) {
    const cx = x + W / 4, cy = y + H / 4;
    c.fillStyle = lion ? '#fbf6ea' : '#d8241c'; c.fillRect(x, y, W / 2, H / 2);
    c.fillStyle = lion ? '#7a2a8c' : '#ffcf33';
    if (lion) {
      // Leão rampante, em traços largos para se ler de longe.
      c.beginPath(); c.arc(cx + 12, cy - 18, 13, 0, Math.PI * 2); c.fill();
      c.lineCap = 'round'; c.strokeStyle = '#7a2a8c';
      for (const [w, ...q] of [[20, 6, -12, -10, 14], [9, 8, -4, 30, -8], [9, 2, 4, 26, 10], [10, -10, 14, 8, 32], [10, -12, 16, -20, 32]]) { c.lineWidth = w; c.beginPath(); c.moveTo(cx + q[0], cy + q[1]); c.lineTo(cx + q[2], cy + q[3]); c.stroke(); }
      c.lineWidth = 6; c.beginPath(); c.moveTo(cx - 16, cy + 14); c.quadraticCurveTo(cx - 42, cy + 6, cx - 30, cy - 24); c.stroke();
    } else {
      c.fillRect(cx - 30, cy - 4, 60, 34);
      for (const [d, h] of [[-30, 22], [-9, 32], [12, 22]]) { c.fillRect(cx + d, cy - h, 18, h); for (const k of [0, 7, 14]) c.fillRect(cx + d + k - 1, cy - h - 6, 5, 7); }
      c.fillStyle = '#2f5fbf'; c.fillRect(cx - 6, cy + 10, 12, 20); for (const d of [-24, 16]) c.fillRect(cx + d, cy + 6, 8, 10);
    }
  }
  t.update();
  return t;
}

/** Aspa de Borgonha: dois troncos encarnados podados, cruzados em branco. */
function burgundyTexture(scene: Scene): DynamicTexture {
  const W = 256, H = 176, t = new DynamicTexture('bandeira_castela', { width: W, height: H }, scene, true), c = t.getContext() as CanvasRenderingContext2D;
  c.fillStyle = '#fbf6ea'; c.fillRect(0, 0, W, H);
  c.strokeStyle = '#cf1f1a'; c.lineCap = 'butt';
  for (const s of [-1, 1]) {
    const dx = 104, dy = 70 * s, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l;
    c.lineWidth = 21; c.beginPath(); c.moveTo(W / 2 - dx, H / 2 - dy); c.lineTo(W / 2 + dx, H / 2 + dy); c.stroke();
    c.lineWidth = 11;
    for (let k = -4; k <= 4; k++) for (const q of [-1, 1]) {
      const d = k * 27 + q * 6, x = W / 2 + ux * d, y = H / 2 + uy * d;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (-uy * q + ux * 0.75) * 21, y + (ux * q + uy * 0.75) * 21); c.stroke();
    }
  }
  t.update();
  return t;
}

/** Armas do Reino em campo branco, debaixo da coroa: aberta no século XVI, fechada a partir do fim dele. */
function crownTexture(scene: Scene, closed: boolean): DynamicTexture {
  const W = 256, H = 176, t = new DynamicTexture('bandeira_real', { width: W, height: H }, scene, true), c = t.getContext() as CanvasRenderingContext2D, x = W / 2;
  c.fillStyle = '#fdfaf2'; c.fillRect(0, 0, W, H);
  const coat = (w: number, h: number, y: number) => { c.beginPath(); c.moveTo(x - w, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h * 0.55); c.quadraticCurveTo(x + w, y + h * 0.88, x, y + h); c.quadraticCurveTo(x - w, y + h * 0.88, x - w, y + h * 0.55); c.closePath(); };
  c.fillStyle = '#d8241c'; coat(48, 112, 56); c.fill(); c.lineWidth = 4; c.strokeStyle = '#ffcf33'; c.stroke();
  c.fillStyle = '#ffcf33';
  for (const [dx, dy] of [[-36, 68], [0, 66], [36, 68], [-37, 100], [37, 100], [-24, 142], [24, 142]]) { c.fillRect(x + dx - 6, dy - 2, 12, 8); for (const k of [-6, -1.5, 3]) c.fillRect(x + dx + k, dy - 6, 3.4, 5); }
  c.fillStyle = '#fdfaf2'; coat(27, 72, 77); c.fill();
  for (const [dx, dy] of [[0, 108], [-15, 108], [15, 108], [0, 90], [0, 126]]) {
    c.fillStyle = '#1d4fb8'; c.fillRect(x + dx - 6, dy - 8, 12, 11); c.beginPath(); c.arc(x + dx, dy + 3, 6, 0, Math.PI); c.fill();
    c.fillStyle = '#ffffff'; for (const [a, b] of [[-3, -5], [3, -5], [0, -1], [-3, 3], [3, 3]]) c.fillRect(x + dx + a - 1, dy + b - 1, 2, 2);
  }
  // Coroa
  c.fillStyle = '#ffc21f'; c.strokeStyle = '#a86a08'; c.lineWidth = 2;
  c.fillRect(x - 38, 40, 76, 11); c.strokeRect(x - 38, 40, 76, 11);
  for (const k of [-34, -17, 0, 17, 34]) { c.beginPath(); c.moveTo(x + k - 8, 40); c.lineTo(x + k, closed ? 24 : 18); c.lineTo(x + k + 8, 40); c.fill(); c.beginPath(); c.arc(x + k, closed ? 23 : 17, 4, 0, Math.PI * 2); c.fill(); }
  c.fillStyle = '#d8241c'; for (const k of [-24, 0, 24]) c.fillRect(x + k - 3, 43, 6, 5);
  if (closed) {
    c.strokeStyle = '#ffc21f'; c.lineWidth = 6;
    for (const k of [34, 14]) { c.beginPath(); c.ellipse(x, 26, k, 17, 0, Math.PI, Math.PI * 2); c.stroke(); }
    c.fillStyle = '#ffc21f'; c.fillRect(x - 2.5, 0, 5, 12); c.fillRect(x - 6, 3, 12, 4);
  }
  t.update();
  return t;
}

function royalTexture(scene: Scene): DynamicTexture {
  const W = 256, H = 176, t = new DynamicTexture('bandeira_real', { width: W, height: H }, scene, true);
  const c = t.getContext() as CanvasRenderingContext2D;
  c.fillStyle = '#d8241c'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#fbf6ea'; c.fillRect(34, 32, W - 68, H - 64);
  // castelos de ouro na bordadura
  const castle = (x: number, y: number) => {
    c.fillStyle = '#ffcf33';
    c.fillRect(x - 9, y - 4, 18, 12);
    for (const d of [-9, -2.5, 4]) c.fillRect(x + d, y - 10, 5, 7);
    c.fillStyle = '#d8241c'; c.fillRect(x - 2.5, y + 1, 5, 7);
  };
  for (const x of [22, 92, 164, 234]) { castle(x, 16); castle(x, H - 16); }
  for (const y of [62, 114]) { castle(17, y); castle(W - 17, y); }
  // cinco escudetes em cruz, com besantes de prata
  const shield = (x: number, y: number) => {
    c.fillStyle = '#1d4fb8';
    c.beginPath(); c.moveTo(x - 13, y - 14); c.lineTo(x + 13, y - 14); c.lineTo(x + 13, y + 2); c.quadraticCurveTo(x + 11, y + 13, x, y + 17); c.quadraticCurveTo(x - 11, y + 13, x - 13, y + 2); c.fill();
    c.fillStyle = '#ffffff';
    for (const [dx, dy] of [[-6, -8], [6, -8], [0, -1], [-6, 5], [6, 5]]) { c.beginPath(); c.arc(x + dx, y + dy, 2.6, 0, Math.PI * 2); c.fill(); }
  };
  const cx = W / 2, cy = H / 2;
  for (const [dx, dy] of [[0, 0], [-46, 0], [46, 0], [0, -36], [0, 34]]) shield(cx + dx, cy + dy);
  t.update();
  return t;
}
