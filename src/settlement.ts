import { Mesh, Scene, Vector3 } from '@babylonjs/core';
import type { FlagSpot } from './flags';
import { houseSpec, houseDetailed, houseSimple, roof } from './architecture';
import { Builder, C, v, RGB, tag } from './builder';
import { Terrain } from './terrain';
import { HouseKit, HouseInstance, FORT } from './models';
import { Rng } from './noise';
import { STYLES, type Piece, type TownStyleId } from './castles';
import { CELL, Grid } from './sim/grid';
import type { Seat } from './sim/seats';
import { townProps, PropHouse } from './townprops';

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
  /** Até onde (m) se procura o cume à volta do ponto dado (350, se não se disser). */
  search?: number;
  /** Começa só com a Casa da Câmara: o castelo é obra do jogador, por fases, e as muralhas é ele que as desenha. */
  empty?: boolean;
  /** Castelo, tom da pedra e casario próprios desta terra (os de Marvão, se não se disser). */
  style?: TownStyleId;
}

/** A terra de um jogador: um monte só com a Casa da Câmara (Marvão no jogo a sós; na sala, um dos oito lugares). */
export const homeDef = (s: Seat): SettlementDef => ({
  id: s.id, name: s.name, lon: s.lon, lat: s.lat, wallDrop: 40, castleAtHighEnd: true, outerHouses: 0, seed: 7,
  townBearing: s.town, reachAhead: 330, reachBehind: 45, reachSide: 95, empty: true
});

/** Uma fase do castelo (torre de menagem, cerca, torres e cisterna): escondida até ser construída. */
export interface Stage {
  mesh: Mesh;
  /** Meio da fase e os sítios dos módulos (para a câmara lá ir, cortar árvores e levantar pó). */
  x: number; z: number; r: number;
  spots: { x: number; y: number; z: number }[];
  /** Altura (m) que a obra sobe do chão. */
  rise: number;
  flags: FlagSpot[];
}

/** Uma porta: centro no chão e direção para fora. */
export interface Gate { x: number; z: number; ox: number; oz: number }

export interface Settlement {
  def: SettlementDef;
  center: Vector3;
  summit: Vector3;
  radius: number;
  mesh: Mesh;
  /** Casario com pormenor (perto da câmara) e simples (longe). */
  housesNear: Mesh;
  housesFar: Mesh;
  /** Contorno das muralhas (pontos no mundo); numa vila vazia, o traçado verdadeiro, que o jogador pode seguir ou não. */
  wall: { x: number; z: number }[];
  /** Muralhas, torres e castelo feitos com os módulos do Blender (nó vazio com uma malha por módulo). */
  fort?: Mesh;
  /** Igreja e cisterna modeladas no Blender. */
  landmarks?: Mesh;
  /** Ruas e becos entre o casario (linhas de pontos no mundo), para a gente passear. */
  streets: { x: number; z: number }[][];
  /** Largura de cada rua (m): ruas largas onde ficou uma fila sem casas, becos estreitos entre filas. */
  streetW: number[];
  /** Portas da muralha (com a direção para fora) e porta do castelo, virada à vila. */
  gates: Gate[];
  castleGate: Gate;
  /** Retângulo da cerca do castelo (centro, meias-medidas e rumo do eixo). */
  castle: { x: number; z: number; hx: number; hz: number; ax: number; az: number };
  /** Sítio da Casa da Câmara, no terreiro mais plano dentro das muralhas, virada à vila. */
  hall: { x: number; z: number; rot: number };
  /** Fases do castelo, por ordem de construção (só nas vilas que começam vazias). */
  stages: Stage[];
  /** Mastros nas torres. */
  flags: FlagSpot[];
  /** Casas do arrabalde, fora de portas (para os muros dos campos não lhes passarem por cima). */
  outer: { x: number; z: number }[];
}

/**
 * Gera uma vila amuralhada a partir do relevo real: a muralha segue o rebordo
 * do planalto à volta do cume, o castelo fica no ponto mais alto, e o casario
 * caiado enche o resto do recinto.
 */
export function buildSettlement(scene: Scene, t: Terrain, def: SettlementDef, kit?: HouseKit, fort?: HouseKit, edif?: HouseKit, plan = t): Settlement {
  const rng = new Rng(def.seed), style = STYLES[def.style ?? 'marvao'];
  const p0 = t.lonLatToWorld(def.lon, def.lat);
  // O traçado (cume, muralha, Câmara) sai sempre do relevo completo, para um jogo gravado servir nas duas qualidades.

  // 1) Cume real perto do ponto indicado.
  const seek = def.search ?? 350;
  let sx = p0.x, sz = p0.z, sh = -1;
  for (let dz = -seek; dz <= seek; dz += 10) for (let dx = -seek; dx <= seek; dx += 10) {
    const h = plan.heightAt(p0.x + dx, p0.z + dz);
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
    while (r < maxR && plan.heightAt(sx + Math.cos(a) * r, sz + Math.sin(a) * r) > sh - def.wallDrop) r += 4;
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

  // Casa da Câmara: o sítio mais plano dentro das muralhas, perto do meio e com largueza à volta.
  const castleR = def.castleAtHighEnd ? 34 : 26;
  const cxC = sx + ax * 6, czC = sz + az * 6;
  const hall = { x: cx, z: cz, rot: Math.atan2(-ax, -az) };
  let best = Infinity;
  for (let dx = -120; dx <= 120; dx += 6) for (let dz = -120; dz <= 120; dz += 6) {
    const x = cx + dx, z = cz + dz;
    if (!inside(x, z, 34) || Math.hypot(x - cxC, z - czC) < castleR + 42) continue;
    let s = 0;
    for (let a = 0; a < 8; a++) for (const r of [8, 16]) s += Math.abs(plan.heightAt(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r) - plan.heightAt(x, z));
    s = s / 16 + Math.hypot(dx, dz) * 0.03;
    if (s < best) { best = s; hall.x = x; hall.z = z; }
  }
  // Marvão tem mais uma porta na ponta da vila: a rua do meio atravessa-a toda.
  const staged = !!def.empty && !!fort;
  const gateAngles = [axisAngle + 0.5, axisAngle - 0.9, ...(staged ? [axisAngle] : [])];
  const isGate = (i: number) => {
    const a = Math.PI * 2 * ((i + 0.5) / N);
    return gateAngles.some(g => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) < 0.08);
  };
  if (staged) {
    // Tudo no mesmo xadrez: a Câmara no eixo do castelo, e cada porta de frente para uma rua da grelha.
    const off = (hall.x - cxC) * -az + (hall.z - czC) * ax;
    if (Math.abs(off) < 14) { hall.x += off * az; hall.z -= off * ax; }
    const grid = new Grid(hall);
    for (let i = 0; i < N; i++) {
      if (!isGate(i)) continue;
      const p = poly[i], q = poly[(i + 1) % N], [px, pz] = grid.local(p.x, p.z), [qx, qz] = grid.local(q.x, q.z);
      const mx = (px + qx) / 2, mz = (pz + qz) / 2, snap = (v: number) => Math.round(v / CELL) * CELL, half = Math.hypot(qx - px, qz - pz) / 2;
      const wide = Math.abs(qx - px) > Math.abs(qz - pz); // o lanço corre mais ao longo de x ou de z?
      const s = Math.sign(wide ? qx - px : qz - pz) * half;
      Object.assign(p, wide ? grid.world(snap(mx) - s, mz) : grid.world(mx, snap(mz) - s));
      Object.assign(q, wide ? grid.world(snap(mx) + s, mz) : grid.world(mx, snap(mz) + s));
    }
  }

  const b = new Builder();
  const ground = (x: number, z: number) => t.heightAt(x, z);

  // 3) Muralha com ameias e torreões; duas portas no lado oposto ao castelo.
  // Com os módulos do Blender: panos de 4 m em degraus a seguir o relevo, cubelos, torres e portas.
  const F: (HouseInstance & { stage: string })[] = [];
  const flags: (FlagSpot & { stage: string })[] = [];
  /** Fase a que pertencem os módulos que se estão a pôr. */
  let stage = '';
  /** Bandeira no terraço do último módulo posto (altura do chão do terraço no modelo). */
  const flagOn = (floor: number, size: number, royal: boolean) => { const f = F[F.length - 1]; flags.push({ x: f.x, y: f.y + floor * (f.sy ?? 1), z: f.z, size, royal, stage }); };
  const low = (x: number, z: number, r: number) => Math.min(ground(x, z), ground(x - r, z - r), ground(x + r, z + r), ground(x - r, z + r), ground(x + r, z - r));
  const put = (k: number, x: number, z: number, rot: number, sx = 1, sy = 1, sz = 1, r = 2) =>
    F.push({ variant: k, x, y: low(x, z, r), z, rot, sx, sy, sz, tint: style.stone, stage });
  /** Rotação que põe o x local ao longo de a→c e a face de fora (-z local) virada para longe de (ox, oz). */
  const faceOut = (a: { x: number; z: number }, c: { x: number; z: number }, ox: number, oz: number) => {
    let rot = Math.atan2(-(c.z - a.z), c.x - a.x);
    const mx = (a.x + c.x) / 2 - ox, mz = (a.z + c.z) / 2 - oz;
    if (-Math.sin(rot) * mx - Math.cos(rot) * mz < 0) rot += Math.PI;
    return rot;
  };
  const panels = (a: { x: number; z: number }, c: { x: number; z: number }, rot: number, sy: number, sz: number) => {
    const len = Math.hypot(c.x - a.x, c.z - a.z);
    if (len < 0.5) return;
    const n = Math.max(1, Math.round(len / 4));
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n;
      put(FORT.pano, a.x + (c.x - a.x) * f, a.z + (c.z - a.z) * f, rot, (len / n / 4) * 1.06, sy, sz);
    }
  };
  const fortWall = (a: { x: number; z: number }, c: { x: number; z: number }, ox: number, oz: number, h: number, th: number, gate: boolean) => {
    const rot = faceOut(a, c, ox, oz), sy = h / 7.5, sz = th / 2.4;
    if (!gate) { panels(a, c, rot, sy, sz); return; }
    const len = Math.hypot(c.x - a.x, c.z - a.z), dx = (c.x - a.x) / len, dz = (c.z - a.z) / len;
    const mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2;
    put(FORT.porta, mx, mz, rot, 1, sy, sz, 0.3); // a soleira da porta fica à cota do caminho, não abaixo
    panels(a, { x: mx - dx * 3, z: mz - dz * 3 }, rot, sy, sz);
    panels({ x: mx + dx * 3, z: mz + dz * 3 }, c, rot, sy, sz);
  };
  const gates: Gate[] = [];
  const gateOf = (a: { x: number; z: number }, c: { x: number; z: number }, ox: number, oz: number): Gate => {
    const x = (a.x + c.x) / 2, z = (a.z + c.z) / 2, l = Math.hypot(c.x - a.x, c.z - a.z) || 1;
    const nx = -(c.z - a.z) / l, nz = (c.x - a.x) / l, s = nx * (x - ox) + nz * (z - oz) < 0 ? -1 : 1;
    return { x, z, ox: nx * s, oz: nz * s };
  };
  for (let i = 0; i < N; i++) {
    const a = poly[i], c = poly[(i + 1) % N];
    const gate = isGate(i);
    if (gate) gates.push(gateOf(a, c, sx, sz));
    if (staged) continue;
    if (fort) {
      fortWall(a, c, sx, sz, 7.5, 2.4, gate);
      if (i % 3 === 0) { // cubelos, como em Marvão
        put(FORT.cubelo, a.x, a.z, 0, 1, 1, 1, 3);
        if (i % 2 === 0) flagOn(8.6, 1.35, false);
      }
      if (gate) for (const p of [a, c]) put(FORT.torre, p.x, p.z, faceOut(a, c, sx, sz), 1, 1, 1, 3), flagOn(10.6, 1.5, true);
      continue;
    }
    wallSegment(b, ground, a, c, 7.5, 2.4, gate);
    if (i % 3 === 0) roundTower(b, ground, a.x, a.z, 6.5, 10.5); // cubelos semicirculares, como em Marvão
    if (gate) { tower(b, ground, a.x, a.z, 6.5, 12, C.granito); tower(b, ground, c.x, c.z, 6.5, 12, C.granito); }
  }

  // 4) Castelo no cume, pela planta da terra (castles.ts): u aponta à vila, v à esquerda de quem a olha.
  const cw = castleR * 1.6, cd = castleR * 1.1, K = castleR / 34;
  const at = (u: number, w: number) => ({ x: cxC + (u * ax - w * az) * K, z: czC + (u * az + w * ax) * K });
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => at((i * cw) / 2 / K, (j * cd) / 2 / K));
  // A porta de fora (a da barbacã, onde a há), sempre do lado da vila.
  const door = style.plan.runs.filter(q => q.gate !== undefined).pop()!, dl = Math.hypot(door.to[0] - door.from[0], door.to[1] - door.from[1]);
  const castleGate: Gate = { ...at(door.from[0] + ((door.to[0] - door.from[0]) * door.gate!) / dl, door.from[1] + ((door.to[1] - door.from[1]) * door.gate!) / dl), ox: ax, oz: az };
  const E: HouseInstance[] = [];
  const high_ = (x: number, z: number, r: number) => Math.max(ground(x, z), ground(x - r, z - r), ground(x + r, z + r), ground(x - r, z + r), ground(x + r, z - r));
  /** Um edifício no alto da pegada, com um soco de granito por baixo, como as casas. */
  const seated = (x: number, z: number, rot: number, r: number, hx: number, hz: number) => {
    const y = high_(x, z, r) + 0.05, bot = low(x, z, r);
    if (y - bot > 0.2) b.box(v(x, (y + 0.1 + bot - 0.6) / 2, z), v(hx * 2, y + 0.1 - bot + 0.6, hz * 2), C.granito, rot, 0.02);
    return y;
  };
  const piece = (q: Piece) => {
    const { x, z } = at(q.u, q.v), f = (q.face * Math.PI) / 180, dx = Math.cos(f) * ax - Math.sin(f) * az, dz = Math.cos(f) * az + Math.sin(f) * ax;
    const rot = Math.atan2(-dx, -dz), kit = q.edif ? edif : fort, k = kit?.index(q.name) ?? -1, w = q.w ?? 1, h = q.h ?? 1;
    if (k < 0) return;
    const y = q.seat ? seated(x, z, rot, Math.max(...q.seat) * 0.9, ...q.seat) : low(x, z, 3.5);
    if (q.edif) E.push({ variant: k, x, y, z, rot, sx: w, sy: h, sz: w, tint: C.barraOcre });
    else F.push({ variant: k, x, y, z, rot, sx: w, sy: h, sz: w, tint: q.name === 'paco' ? style.trims[0][0] : style.stone, stage });
    if (q.flag) flags.push({ x, y: y + q.flag[0] * h, z, size: q.flag[1], royal: q.flag[2], stage });
  };
  if (fort) {
    stage = 'castelo0';
    for (const q of style.plan.keep) piece(q);
    stage = 'castelo1';
    for (const { from, to, h, th, gate, over } of style.plan.runs) {
      const a = at(...from), c = at(...to), rot = faceOut(a, c, cxC, czC), sy = h / 7.5, sz = th / 2.4;
      if (gate === undefined) { panels(a, c, rot, sy, sz); continue; }
      const len = Math.hypot(c.x - a.x, c.z - a.z), dx = (c.x - a.x) / len, dz = (c.z - a.z) / len, g = gate * K, m = { x: a.x + dx * g, z: a.z + dz * g };
      put(FORT.porta, m.x, m.z, rot, 1, sy, sz, 0.3); // a soleira da porta fica à cota do caminho, não abaixo
      if (over) { const p = F[F.length - 1], k = fort.index(over); if (k >= 0) F.push({ ...p, variant: k, tint: over === 'brasao' ? [1, 1, 1] : p.tint }); }
      panels(a, { x: m.x - dx * 3, z: m.z - dz * 3 }, rot, sy, sz);
      panels({ x: m.x + dx * 3, z: m.z + dz * 3 }, c, rot, sy, sz);
    }
    stage = 'castelo2';
    for (const q of style.plan.rest) piece(q);
  } else {
    // Sem os modelos: cerca com torres, torre de menagem e cisterna, em blocos.
    for (let i = 0; i < 4; i++) {
      wallSegment(b, ground, corners[i], corners[(i + 1) % 4], 10, 3, i === 1);
      tower(b, ground, corners[i].x, corners[i].z, 7.5, 14, C.granito);
    }
    const p = at(-9.8, 0), kg = ground(p.x, p.z), q = at(10.9, 0), qg = ground(q.x, q.z);
    b.box(v(p.x, kg + 9, p.z), v(11, 26, 11), C.granitoEsc, yaw, 0.05);
    merlons(b, p.x, p.z, kg + 22, 11, 11, yaw);
    b.box(v(q.x, qg + 1.5, q.z), v(16, 4, 9), C.granitoEsc, yaw);
    b.cylinder(v(q.x, qg + 3.5, q.z), 1, 1, C.granito, 6);
  }

  // 5) Igreja matriz caiada perto do castelo.
  const ix = cxC + ax * (cw * 0.5 + 30), iz = czC + az * (cw * 0.5 + 30);
  if (inside(ix, iz, 8)) {
    const ig = ground(ix, iz);
    const k = edif?.index('igreja') ?? -1;
    if (k < 0) church(b, ix, iz, ig, yaw, ax, az);
    else if (!staged) E.push({ variant: k, x: ix, y: seated(ix, iz, yaw, 8, 9, 9), z: iz, rot: yaw, sx: 1, sy: 1, sz: 1, tint: [1, 1, 1] }); // na terra do jogador é ele que a faz, onde quiser
  }

  // 6) Casario caiado em quarteirões ao longo do eixo, com ruas estreitas.
  const keepOut = (x: number, z: number) => Math.hypot(x - cxC, z - czC) < castleR + 10 || Math.hypot(x - ix, z - iz) < 18;
  const houses: { x: number; z: number; rot: number; outer?: boolean }[] = [];
  const ca = Math.cos(axisAngle), sa = Math.sin(axisAngle);
  if (!staged) for (let i = -60; i <= 60; i++) for (let j = -30; j <= 30; j++) {
    // Ruas a cada 2 filas; casas geminadas ao longo da rua, com pequenos desvios.
    if (j % 3 === 2) continue;
    const li = i * 8.5 + (j % 2) * 3 + rng.range(-0.8, 0.8), lj = j * 10 + rng.range(-1.2, 1.2) + (Math.sin(i * 0.35 + j) * 4);
    const x = cx + li * ca - lj * sa, z = cz + li * sa + lj * ca;
    if (!inside(x, z, 7) || keepOut(x, z)) continue;
    if (rng.next() < 0.16) continue; // pátios e quintais
    houses.push({ x, z, rot: yaw + rng.range(-0.06, 0.06) + Math.sin(i * 0.35 + j) * 0.12 });
  }
  // Ruas (as filas que ficaram sem casas) e becos entre filas, a meio caminho das casas vizinhas.
  const streets: { x: number; z: number }[][] = [];
  const streetW: number[] = [];
  if (!staged) for (let j = -30; j <= 30; j++) {
    const street = j % 3 === 2, alley = j <= 0 && j % 3 === 0;
    if (!street && !alley) continue;
    let run: { x: number; z: number }[] = [];
    for (let i = -60; i <= 61; i++) {
      const a = i * 0.35 + j;
      const lj = street ? j * 10 + 2 * (Math.sin(a - 1) + Math.sin(a + 1)) : j * 10 + 5 + 2 * (Math.sin(a) + Math.sin(a + 1));
      const li = i * 8.5;
      const x = cx + li * ca - lj * sa, z = cz + li * sa + lj * ca;
      const ok = i <= 60 && inside(x, z, 9) && !keepOut(x, z);
      if (ok) run.push({ x, z });
      else { if (run.length >= 4) { streets.push(run); streetW.push(street ? 6.5 : 3.0); } run = []; }
    }
  }
  // Arrabalde fora de portas, nas encostas suaves.
  const outer: { x: number; z: number }[] = [];
  for (let k = 0; k < (staged ? 0 : def.outerHouses); k++) {
    const a = rng.next() * Math.PI * 2, r = rng.range(1, 2.2) * al + rng.range(60, 260);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (inside(x, z, -6) || t.slopeAt(x, z) > 0.4) continue;
    houses.push({ x, z, rot: a + Math.PI / 2, outer: true });
    outer.push({ x, z });
  }
  // O casario é feito duas vezes: com pormenor (perto) e simples (longe). Com pormenor, as casas
  // são os modelos do Blender (variante sorteada, ligeiramente esticada); o simples usa as mesmas medidas.
  const near = new Builder(), far = new Builder();
  const inst: HouseInstance[] = [];
  const weights = [3, 3, 1, 2, 1.5, 2], own = style.house && kit ? kit.index(style.house.name) : -1;
  const propHouses: PropHouse[] = [];
  for (const hs of houses) {
    let y = Math.min(ground(hs.x - 3, hs.z - 3), ground(hs.x + 3, hs.z + 3), ground(hs.x, hs.z));
    if (kit) {
      let r = rng.next() * weights.reduce((a, b) => a + b, 0), k = 0;
      while (k < weights.length - 1 && (r -= weights[k]) > 0) k++;
      if (own >= 0 && rng.next() < style.house!.share) k = own;
      const V = kit.variants[k];
      const sc = rng.range(0.92, 1.06), sx = sc * rng.range(0.97, 1.03), sz = sc * rng.range(0.97, 1.03), sy = sc * rng.range(0.95, 1.05);
      // Na encosta a casa assenta no ponto mais alto da pegada, sobre um soco de granito que desce
      // até ao chão do lado de baixo (como as casas de Marvão): nada fica enterrado.
      const hw = V.w * sx / 2 + 0.2, hd = V.d * sz / 2 + 0.2, c = Math.cos(hs.rot), s = Math.sin(hs.rot);
      let top = -Infinity, bot = Infinity;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
        const lx = -hw + hw * i / 2, lz = -hd + hd * j / 2, g = ground(hs.x + lx * c + lz * s, hs.z - lx * s + lz * c);
        top = Math.max(top, g); bot = Math.min(bot, g);
      }
      y = top + 0.05;
      if (top - bot > 0.15) b.box(v(hs.x, (y + 0.12 + bot - 0.6) / 2, hs.z), v(hw * 2 + 0.3, y + 0.12 - (bot - 0.6), hd * 2 + 0.3), C.granito, hs.rot, 0.02);
      const spec = houseSpec(rng, hs.x, hs.z, y, hs.rot, style.trims, V.w * sx, V.d * sz, V.h * sy);
      spec.rh = V.rh * sy * 1.32; spec.storeys = V.storeys; // telhado alto, como o do modelo de perto (caricature.ts)
      spec.chimney = V.chimney === null ? null : V.chimney * sx;
      houseSimple(far, spec);
      inst.push({ variant: k, x: hs.x, y, z: hs.z, rot: hs.rot, sx, sy, sz, tint: spec.trim });
      propHouses.push({ x: hs.x, z: hs.z, rot: hs.rot, hw: V.w * sx / 2 + 0.45, hd: V.d * sz / 2 + 0.45, outer: !!hs.outer });
    } else {
      const spec = houseSpec(rng, hs.x, hs.z, y, hs.rot, style.trims);
      houseDetailed(near, spec);
      houseSimple(far, spec);
    }
  }

  // Fases do castelo: cada uma com a sua malha, que sobe do chão quando é construída.
  const stages: Stage[] = [];
  if (staged) for (let k = 0; k < 3; k++) {
    const id = `castelo${k}`, mine = F.filter(f => f.stage === id);
    const m = fort!.build(`${id}_${def.id}`, scene, mine, false);
    if (k === 2 && edif && E.length) { // o que há no pátio (e os seus socos) vem com as torres
      const e = edif.build('patio', scene, E, false), soco = b.build('soco_patio', scene);
      e.parent = m; soco.parent = m;
    }
    m.setEnabled(false);
    const x = mine.reduce((a, f) => a + f.x, 0) / mine.length, z = mine.reduce((a, f) => a + f.z, 0) / mine.length;
    stages.push({
      mesh: m, x, z, r: Math.max(...mine.map(f => Math.hypot(f.x - x, f.z - z))), rise: 31,
      spots: mine.map(f => ({ x: f.x, y: f.y, z: f.z })), flags: flags.filter(f => f.stage === id)
    });
  }

  const mesh = staged ? new Mesh(`vila_${def.id}`, scene) : b.build(`vila_${def.id}`, scene);
  mesh.freezeWorldMatrix();
  mesh.isPickable = false;
  const housesNear = kit ? kit.build(`casario_${def.id}`, scene, inst) : near.build(`casario_${def.id}`, scene);
  const housesFar = staged ? new Mesh(`casario_l_${def.id}`, scene) : far.build(`casario_l_${def.id}`, scene);
  for (const m of [housesNear, housesFar]) { m.freezeWorldMatrix(); m.isPickable = false; }
  // (com o kit, housesNear é um nó vazio com uma malha por variante)
  // Adereços (lenha, barris, laranjeiras, roupa a secar, poços...) ligam-se e desligam-se com o casario.
  if (kit && edif && !staged) {
    const P = townProps({
      kit: edif, houses: propHouses, streets, streetW, inside: (x, z, m) => inside(x, z, m), keepOut, ground,
      box: { x0: Math.min(...poly.map(p => p.x)), z0: Math.min(...poly.map(p => p.z)), x1: Math.max(...poly.map(p => p.x)), z1: Math.max(...poly.map(p => p.z)) },
      seed: def.id.length * 7919 + Math.round(cx)
    });
    if (P.length) {
      const pm = edif.build(`aderecos_${def.id}`, scene, P);
      pm.parent = housesNear;
    }
  }
  housesNear.setEnabled(false);
  const radius = Math.max(...sm) + 40;
  const fortMesh = fort && !staged ? fort.build(`forte_${def.id}`, scene, F) : undefined;
  const landmarks = edif && E.length && !staged ? edif.build(`marcos_${def.id}`, scene, E) : undefined;
  return { def, center: v(cx, ground(cx, cz), cz), summit, radius, mesh, housesNear, housesFar, wall: poly, fort: fortMesh, landmarks, streets, streetW, gates: gates.length ? gates : [gateOf(poly[0], poly[1], sx, sz)], castleGate, castle: { x: cxC, z: czC, hx: cw / 2, hz: cd / 2, ax, az }, hall, stages, flags: staged ? [] : flags, outer };
}

/** Distância (m) à linha da muralha de uma vila. */
export function wallDistance(s: Settlement, x: number, z: number): number {
  let d = Infinity;
  for (let i = 0, j = s.wall.length - 1; i < s.wall.length; j = i++) {
    const a = s.wall[i], b = s.wall[j], dx = b.x - a.x, dz = b.z - a.z;
    const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(x - a.x - u * dx, z - a.z - u * dz));
  }
  return d;
}
/** Distância (m) à cerca do castelo (0 lá dentro). */
export function castleDistance(s: Settlement, x: number, z: number): number {
  const c = s.castle, dx = x - c.x, dz = z - c.z;
  return Math.hypot(Math.max(0, Math.abs(dx * c.ax + dz * c.az) - c.hx), Math.max(0, Math.abs(dz * c.ax - dx * c.az) - c.hz));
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

/** Igreja matriz: nave caiada com cunhais e cornija de granito, portal, janelas altas e torre sineira. */
function church(b: Builder, ix: number, iz: number, ig: number, yaw: number, ax: number, az: number) {
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  const P = (lx: number, ly: number, lz: number) => v(ix + lx * ca + lz * sa, ig + ly, iz - lx * sa + lz * ca);
  const W = 24, D = 11, H = 10;
  b.box(P(0, H / 2 - 1, 0), v(W, H + 2, D), C.cal, yaw, 0.02);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(P(sx * (W / 2 - 0.3), H / 2, sz * (D / 2 - 0.3)), v(0.7, H, 0.7), C.granito, yaw);
  b.box(P(0, H - 0.3, 0), v(W + 0.3, 0.5, D + 0.3), C.granito, yaw);
  roof(b, P(0, H, 0), yaw, W, D, 3.6, 0.25, 0.4, 0.25);
  const dark: RGB = [0.1, 0.1, 0.12];
  for (const sz of [-1, 1]) for (const lx of [-6, 0, 6]) {
    b.box(P(lx, 5.5, sz * (D / 2 + 0.04)), v(1.5, 3.4, 0.1), C.granito, yaw);
    b.box(P(lx, 5.5, sz * (D / 2 + 0.08)), v(0.9, 2.8, 0.1), dark, yaw);
  }
  // Portal de granito na fachada principal (topo da nave virado para longe do castelo).
  b.box(P(W / 2 + 0.05, 2.2, 0), v(0.2, 4.6, 3.4), C.granito, yaw);
  b.box(P(W / 2 + 0.12, 1.9, 0), v(0.1, 3.8, 2.2), tag([0.36, 0.22, 0.13], 'madeira'), yaw);
  b.box(P(W / 2 + 0.06, 7.5, 0), v(0.1, 1.6, 1.6), dark, yaw); // óculo
  // Torre sineira com sineiras e coruchéu.
  const bx = ix - ax * 12, bz = iz - az * 12;
  const T = (ly: number) => v(bx, ig + ly, bz);
  b.box(T(8), v(4.8, 20, 4.8), C.cal, yaw, 0.02);
  b.box(T(13.6), v(5.1, 0.4, 5.1), C.granito, yaw);
  for (const [lx, lz] of [[0, 2.45], [0, -2.45], [2.45, 0], [-2.45, 0]]) {
    b.box(v(bx + lx * ca + lz * sa, ig + 15.6, bz - lx * sa + lz * ca), v(lz ? 1.6 : 0.1, 2.4, lz ? 0.1 : 1.6), dark, yaw);
  }
  b.box(T(17.9), v(5.2, 0.5, 5.2), C.granito, yaw);
  b.cone(T(19.9), 5.6, 3.6, C.telha, 4);
}
