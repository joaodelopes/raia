import { Mesh, Scene, Vector3 } from '@babylonjs/core';
import { Builder, C, v, RGB } from './builder';
import { Terrain } from './terrain';
import { Rng } from './noise';

export interface SettlementDef {
  id: string;
  name: string;
  lon: number; lat: number;     // ponto aproximado; o cume real é procurado no relevo
  wallDrop: number;             // metros abaixo do cume que definem o planalto amuralhado
  castleAtHighEnd: boolean;     // castelo no topo do planalto (ex.: Marvão, a noroeste)
  outerHouses: number;          // casas fora de muralhas (arrabalde)
  townBearing: number;          // rumo (graus, 0 = norte, 90 = este) do castelo para a vila
  reachAhead: number;           // alcance máximo da muralha para o lado da vila (m)
  reachBehind: number;          // alcance máximo para trás do castelo (m)
  reachSide: number;            // meia-largura máxima (m)
  seed: number;
}

export interface Settlement {
  def: SettlementDef;
  center: Vector3;
  summit: Vector3;
  radius: number;
  mesh: Mesh;
  /** Contorno das muralhas (pontos no mundo). */
  wall: { x: number; z: number }[];
}

/**
 * Gera uma vila amuralhada a partir do relevo real: a muralha segue o rebordo
 * do planalto à volta do cume, o castelo fica no ponto mais alto, e o casario
 * caiado enche o resto do recinto.
 */
export function buildSettlement(scene: Scene, t: Terrain, def: SettlementDef): Settlement {
  const rng = new Rng(def.seed);
  const p0 = t.lonLatToWorld(def.lon, def.lat);

  // 1) Cume real perto do ponto indicado.
  let sx = p0.x, sz = p0.z, sh = -1;
  for (let dz = -350; dz <= 350; dz += 10) for (let dx = -350; dx <= 350; dx += 10) {
    const h = t.heightAt(p0.x + dx, p0.z + dz);
    if (h > sh) { sh = h; sx = p0.x + dx; sz = p0.z + dz; }
  }
  const summit = v(sx, sh, sz);

  // 2) Planalto: raios a partir do cume até a cota descer wallDrop metros.
  const bear = (def.townBearing * Math.PI) / 180;
  const N = 40, radii: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const db = Math.cos(a) * Math.sin(bear) + Math.sin(a) * Math.cos(bear); // cos do ângulo ao rumo da vila
    const maxR = db >= 0 ? def.reachSide + (def.reachAhead - def.reachSide) * db * db : def.reachSide + (def.reachBehind - def.reachSide) * db * db;
    let r = 10;
    while (r < maxR && t.heightAt(sx + Math.cos(a) * r, sz + Math.sin(a) * r) > sh - def.wallDrop) r += 4;
    radii.push(r);
  }
  // Suavizar para uma muralha plausível.
  const sm = radii.map((_, i) => (radii[(i + N - 1) % N] + 2 * radii[i] + radii[(i + 1) % N]) / 4);
  const poly = sm.map((r, i) => {
    const a = (i / N) * Math.PI * 2;
    return { x: sx + Math.cos(a) * r, z: sz + Math.sin(a) * r };
  });
  let cx = 0, cz = 0; poly.forEach(p => { cx += p.x; cz += p.z; }); cx /= N; cz /= N;
  const inside = (x: number, z: number, shrink = 0) => {
    const a = Math.atan2(z - sz, x - sx);
    const fi = ((a / (Math.PI * 2)) * N + N) % N;
    const i0 = Math.floor(fi), i1 = (i0 + 1) % N, f = fi - i0;
    const r = sm[i0] * (1 - f) + sm[i1] * f - shrink;
    return Math.hypot(x - sx, z - sz) < r;
  };

  // Eixo principal do recinto (do cume para o centro), para alinhar ruas e castelo.
  let ax = cx - sx, az = cz - sz;
  const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
  const axisAngle = Math.atan2(az, ax);
  const yaw = -axisAngle; // convenção de rotação do Babylon (y para cima)

  const b = new Builder();
  const ground = (x: number, z: number) => t.heightAt(x, z);

  // 3) Muralha com ameias e torreões; duas portas no lado oposto ao castelo.
  const gateAngles = [axisAngle + 0.5, axisAngle - 0.9];
  for (let i = 0; i < N; i++) {
    const a = poly[i], c = poly[(i + 1) % N];
    const segA = Math.atan2((a.z + c.z) / 2 - sz, (a.x + c.x) / 2 - sx);
    const isGate = gateAngles.some(g => Math.abs(Math.atan2(Math.sin(segA - g), Math.cos(segA - g))) < 0.08);
    wallSegment(b, ground, a, c, 7.5, 2.4, isGate);
    if (i % 3 === 0) roundTower(b, ground, a.x, a.z, 6.5, 10.5); // cubelos semicirculares, como em Marvão
    if (isGate) { tower(b, ground, a.x, a.z, 6.5, 12, C.granito); tower(b, ground, c.x, c.z, 6.5, 12, C.granito); }
  }

  // 4) Castelo no cume: cerca com torres, torre de menagem quadrada e cisterna.
  const castleR = def.castleAtHighEnd ? 34 : 26;
  const cxC = sx + ax * 6, czC = sz + az * 6;
  const cw = castleR * 1.6, cd = castleR * 1.1;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const lx = (i * cw) / 2, lz = (j * cd) / 2;
    return { x: cxC + lx * Math.cos(axisAngle) - lz * Math.sin(axisAngle), z: czC + lx * Math.sin(axisAngle) + lz * Math.cos(axisAngle) };
  });
  for (let i = 0; i < 4; i++) {
    wallSegment(b, ground, corners[i], corners[(i + 1) % 4], 10, 3, false);
    tower(b, ground, corners[i].x, corners[i].z, 7.5, 14, C.granito);
  }
  // Torre de menagem.
  const kx = cxC - ax * cw * 0.18, kz = czC - az * cw * 0.18;
  const kg = ground(kx, kz);
  b.box(v(kx, kg + 9, kz), v(11, 26, 11), C.granitoEsc, yaw, 0.05);
  merlons(b, kx, kz, kg + 22, 11, 11, yaw);
  // Cisterna abobadada (a de Marvão é das maiores do país).
  const qx = cxC + ax * cw * 0.2, qz = czC + az * cw * 0.2;
  const qg = ground(qx, qz);
  b.box(v(qx, qg + 1.5, qz), v(16, 4, 9), C.granitoEsc, yaw);
  b.cylinder(v(qx, qg + 3.5, qz), 1, 1, C.granito, 6);

  // 5) Igreja matriz caiada perto do castelo.
  const ix = cxC + ax * (cw * 0.5 + 30), iz = czC + az * (cw * 0.5 + 30);
  if (inside(ix, iz, 8)) {
    const ig = ground(ix, iz);
    b.box(v(ix, ig + 4, iz), v(24, 12, 11), C.cal, yaw);
    b.gable(v(ix, ig + 10, iz), 24.5, 11.6, 3.5, C.telha, yaw);
    const bx = ix - ax * 12, bz = iz - az * 12;
    b.box(v(bx, ig + 7, bz), v(4.5, 18, 4.5), C.cal, yaw);
    b.cone(v(bx, ig + 17.5, bz), 5, 3.5, C.telha, 4);
  }

  // 6) Casario caiado em quarteirões ao longo do eixo, com ruas estreitas.
  const keepOut = (x: number, z: number) => Math.hypot(x - cxC, z - czC) < castleR + 10 || Math.hypot(x - ix, z - iz) < 18;
  const houses: { x: number; z: number; rot: number }[] = [];
  const ca = Math.cos(axisAngle), sa = Math.sin(axisAngle);
  for (let i = -60; i <= 60; i++) for (let j = -30; j <= 30; j++) {
    // Ruas a cada 2 filas; casas geminadas ao longo da rua, com pequenos desvios.
    if (j % 3 === 2) continue;
    const li = i * 8.5 + (j % 2) * 3 + rng.range(-0.8, 0.8), lj = j * 10 + rng.range(-1.2, 1.2) + (Math.sin(i * 0.35 + j) * 4);
    const x = cx + li * ca - lj * sa, z = cz + li * sa + lj * ca;
    if (!inside(x, z, 7) || keepOut(x, z)) continue;
    if (rng.next() < 0.16) continue; // pátios e quintais
    houses.push({ x, z, rot: yaw + rng.range(-0.06, 0.06) + Math.sin(i * 0.35 + j) * 0.12 });
  }
  // Arrabalde fora de portas, nas encostas suaves.
  for (let k = 0; k < def.outerHouses; k++) {
    const a = rng.next() * Math.PI * 2, r = rng.range(1, 2.2) * al + rng.range(60, 260);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (inside(x, z, -6) || t.slopeAt(x, z) > 0.4) continue;
    houses.push({ x, z, rot: a + Math.PI / 2 });
  }
  for (const hs of houses) house(b, ground, hs.x, hs.z, hs.rot, rng);

  const mesh = b.build(`vila_${def.id}`, scene);
  mesh.freezeWorldMatrix();
  mesh.isPickable = false;
  const radius = Math.max(...sm) + 40;
  return { def, center: v(cx, ground(cx, cz), cz), summit, radius, mesh, wall: poly };
}

type G = (x: number, z: number) => number;

function wallSegment(b: Builder, g: G, a: { x: number; z: number }, c: { x: number; z: number }, h: number, th: number, gate: boolean) {
  const len = Math.hypot(c.x - a.x, c.z - a.z);
  const rot = -Math.atan2(c.z - a.z, c.x - a.x);
  const pieces = Math.max(1, Math.ceil(len / 6));
  for (let k = 0; k < pieces; k++) {
    const f = (k + 0.5) / pieces;
    const x = a.x + (c.x - a.x) * f, z = a.z + (c.z - a.z) * f;
    if (gate && Math.abs(f - 0.5) < 0.22) {
      // Arco da porta: só a parte de cima da muralha.
      const y = g(x, z);
      b.box(v(x, y + h - 1.2, z), v(len / pieces + 0.3, 2.6, th + 0.4), C.granitoEsc, rot);
      continue;
    }
    const y = g(x, z);
    b.box(v(x, y + h / 2 - 3, z), v(len / pieces + 0.3, h + 6, th), C.granito, rot, 0.06);
    // Ameias.
    const n = Math.max(1, Math.round(len / pieces / 2.4));
    for (let m = 0; m < n; m++) {
      const ff = (k + (m + 0.5) / n) / pieces;
      const mx = a.x + (c.x - a.x) * ff, mz = a.z + (c.z - a.z) * ff;
      b.box(v(mx, y + h + 0.6, mz), v(1.2, 1.2, th * 0.6), C.granito, rot);
    }
  }
}

function tower(b: Builder, g: G, x: number, z: number, w: number, h: number, col: RGB) {
  const y = g(x, z);
  b.box(v(x, y + h / 2 - 3, z), v(w, h + 6, w), col, 0, 0.05);
  merlons(b, x, z, y + h - 3, w, w, 0);
}

function roundTower(b: Builder, g: G, x: number, z: number, d: number, h: number) {
  const y = g(x, z);
  b.cylinder(v(x, y + h / 2 - 3, z), d, h + 6, C.granito, 10);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    b.box(v(x + Math.cos(a) * (d / 2 - 0.5), y + h - 2.3, z + Math.sin(a) * (d / 2 - 0.5)), v(1.1, 1.4, 1.1), C.granito, -a);
  }
}

function merlons(b: Builder, x: number, z: number, top: number, w: number, d: number, rot: number) {
  const ca = Math.cos(rot), sa = Math.sin(rot);
  const put = (lx: number, lz: number) => b.box(v(x + lx * ca + lz * sa, top + 0.7, z - lx * sa + lz * ca), v(1.1, 1.4, 1.1), C.granito, rot);
  const n = Math.max(2, Math.round(w / 2.4));
  for (let i = 0; i < n; i++) {
    const f = -w / 2 + 0.55 + (i / (n - 1)) * (w - 1.1);
    put(f, -d / 2 + 0.55); put(f, d / 2 - 0.55);
    const fz = -d / 2 + 0.55 + (i / (n - 1)) * (d - 1.1);
    put(-w / 2 + 0.55, fz); put(w / 2 - 0.55, fz);
  }
}

/** Casa alentejana: paredes caiadas, barra colorida, telha de canudo e chaminé alta. */
function house(b: Builder, g: G, x: number, z: number, rot: number, rng: Rng) {
  const w = rng.range(6, 9), d = rng.range(6.5, 8.5), h = rng.range(3.6, 6.2);
  const y = Math.min(g(x - 3, z - 3), g(x + 3, z + 3), g(x, z));
  b.box(v(x, y + h / 2 - 2, z), v(w, h + 4, d), C.cal, rot, 0.03);
  const barra: RGB = rng.next() < 0.5 ? C.barraAzul : rng.next() < 0.6 ? C.barraOcre : [0.6, 0.6, 0.6];
  b.box(v(x, y + 0.5, z), v(w + 0.08, 1.0, d + 0.08), barra, rot);
  // Porta e janela com moldura colorida na fachada da rua.
  const ca0 = Math.cos(rot), sa0 = Math.sin(rot);
  const P = (lx: number, ly: number, lz: number) => v(x + lx * ca0 + lz * sa0, y + ly, z - lx * sa0 + lz * ca0);
  const frame: RGB = barra === C.barraOcre ? C.barraOcre : C.barraAzul;
  b.box(P(-w * 0.18, 1.2, -d / 2 - 0.05), v(1.5, 2.5, 0.1), frame, rot);
  b.box(P(-w * 0.18, 1.1, -d / 2 - 0.1), v(1.1, 2.2, 0.1), [0.34, 0.22, 0.13], rot);
  const wy = Math.min(h - 1.1, 2.5);
  b.box(P(w * 0.22, wy, -d / 2 - 0.05), v(1.2, 1.2, 0.1), frame, rot);
  b.box(P(w * 0.22, wy, -d / 2 - 0.1), v(0.85, 0.9, 0.1), [0.14, 0.12, 0.12], rot);
  b.gable(v(x, y + h - 2 + 2, z), w + 0.6, d + 0.6, rng.range(1.3, 2.0), C.telha, rot);
  if (rng.next() < 0.7) {
    const ox = (rng.next() - 0.5) * w * 0.6;
    const ca = Math.cos(rot), sa = Math.sin(rot);
    b.box(v(x + ox * ca, y + h + 2.0, z - ox * sa), v(1.3, 3.2, 1.3), C.cal, rot);
    b.box(v(x + ox * ca, y + h + 3.8, z - ox * sa), v(1.6, 0.4, 1.6), C.cal, rot);
  }
}
