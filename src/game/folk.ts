import type { BuildingType } from '../sim/data';

export interface P { x: number; z: number }
/** Um sítio a que se vai: a porta de um edifício (o número dele) ou o largo da Câmara (0). `way`: ruas desde o largo. */
export interface Place { id: number; type: BuildingType | 'largo'; door: P; way: number[] }
/** O que o povo precisa de saber da vila. */
export interface Town {
  places: Place[];
  center(cell: number): P;
  /** Meio da fogueira do largo, quando a há. */
  fire: P | null;
  /** O largo, para a criançada: um ponto dentro dele a partir de dois números de 0 a 1. */
  square(u: number, v: number): P;
}
/** `dentro`: em casa ou numa loja, não se vê. `fica`: parado à porta. `acena`: tocaram-lhe. `festeja`: acabou uma obra ao lado. */
export type Mode = 'anda' | 'dentro' | 'fica' | 'fala' | 'danca' | 'brinca' | 'acena' | 'festeja';
export interface Person extends P {
  id: number; woman: boolean; kid: boolean; tint: number; phase: number; yaw: number;
  mode: Mode; /** O que fazia antes de lhe tocarem ou de parar para falar. */ was: Mode;
  /** Segundos até deixar o que está a fazer. */
  wait: number;
  path: P[]; seg: number; t: number; speed: number;
  /** Onde está ou para onde vai, de onde veio e onde mora. */
  at: number; from: number; home: number;
  /** Para onde olha quando está parado, com quem fala e segundos até poder voltar a parar. */
  look: number; with?: number; rest: number;
  /** Mostrou agora um balão com este desenho. */
  say?: string;
  fear: number;
}
export interface Dog extends P { yaw: number; phase: number; moving: boolean; lead: number; joy: number }
/** O que se passa na vila, para se saber o que a gente faz e do que fala. */
export interface Mood { people: number; /** Fim do dia: acaba o trabalho, acende-se a fogueira e recolhe-se. */ late: boolean; /** Há festa no largo, seja a que horas for. */ party?: boolean; foes: { x: number; z: number; r: number }[]; /** De que se fala agora, do mais importante para o menos. */ topics: string[] }

/** Vontade de ir a cada sítio durante o dia, e onde se fica à porta em vez de entrar. */
const PULL: Partial<Record<Place['type'], number>> = { fonte: 6, mercado: 6, padaria: 4, jardim: 5, igreja: 3, cruzeiro: 2.5, pelourinho: 2.5, estalagem: 4, casa: 1, largo: 4, queijaria: 2 };
const OUTSIDE = new Set<Place['type']>(['fonte', 'mercado', 'jardim', 'cruzeiro', 'pelourinho', 'largo']);
/** Quantos dançam à volta da fogueira, o raio da roda e a distância (m) a que duas pessoas se cruzam e param. */
export const DANCE = { most: 14, r: 3.7 }, MEET = 2.6;

/** Quadrados de rua entre dois edifícios: volta-se atrás só até onde os dois caminhos se juntam. */
export function streetsBetween(a: readonly number[], b: readonly number[]): number[] {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return [...a.slice(Math.max(0, n - 1)).reverse(), ...b.slice(n)];
}

/**
 * O povo da vila do jogador. Cada pessoa mora numa casa e tem recados: vai à fonte, ao mercado, à padaria, entra, sai, e
 * volta. Quem se cruza para a conversar; à noite uns dançam à volta da fogueira e os outros recolhem; as crianças correm
 * no largo com os cães atrás. Só para se ver: não gasta nada nem produz nada.
 */
export class Folk {
  people: Person[] = []; dogs: Dog[] = [];
  private town: Town | null = null; private byId = new Map<number, Place>();
  private seq = 0; private st: number; private meet = 0; private turn = 0; private feast = false; private dusk = false;

  constructor(seed = 77, private clothes = 10) { this.st = seed; }

  private rnd() { this.st = (Math.imul(this.st, 1664525) + 1013904223) >>> 0; return this.st / 4294967296; }

  /** A vila mudou: quem ia para um sítio que já não existe volta ao largo. */
  setTown(town: Town) {
    this.town = town;
    this.byId = new Map(town.places.map(p => [p.id, p]));
    const homes = town.places.filter(p => p.type === 'casa' || p.type === 'camara');
    for (const p of this.people) {
      if (!this.byId.has(p.home)) p.home = homes.length ? homes[Math.floor(this.rnd() * homes.length)].id : 0;
      if (this.byId.has(p.at)) continue;
      p.at = 0; if (p.mode === 'dentro') this.put(p, 0); p.mode = 'fica'; p.wait = 0.5; p.look = p.yaw;
    }
  }

  private put(p: Person, id: number) { const q = this.byId.get(id); if (q) { p.x = q.door.x; p.z = q.door.z; } }

  private add() {
    const T = this.town!, id = ++this.seq, kid = id % 4 === 0, homes = T.places.filter(p => p.type === 'casa' || p.type === 'camara'), home = homes.length ? homes[Math.floor(this.rnd() * homes.length)].id : 0;
    const p: Person = { id, woman: this.rnd() < 0.5, kid, tint: Math.floor(this.rnd() * this.clothes), phase: this.rnd() * 10, yaw: this.rnd() * 6.28, mode: 'dentro', was: 'dentro', wait: this.rnd() * 7, path: [], seg: 0, t: 0, speed: 1.15 + this.rnd() * 0.55, at: home, from: home, home, look: 0, rest: 4 + this.rnd() * 10, fear: 0, x: 0, z: 0 };
    this.put(p, home);
    if (kid) { const q = T.square(this.rnd(), this.rnd()); Object.assign(p, q, { mode: 'brinca', wait: 0, path: [{ ...q }, { ...q }], speed: 2.7 + this.rnd() * 0.8 }); }
    this.people.push(p);
  }

  /** Vai de onde está (à porta de `p.at`) até outro sítio. */
  private go(p: Person, to: number, aside = 0) {
    const a = this.byId.get(p.at), b = this.byId.get(to), T = this.town!;
    if (!b) return;
    const cells = streetsBetween(a?.way ?? [], b.way), end = { ...b.door };
    if (aside && cells.length) { const c = T.center(cells[cells.length - 1]), dx = b.door.x - c.x, dz = b.door.z - c.z, l = Math.hypot(dx, dz) || 1; end.x += (-dz / l) * aside; end.z += (dx / l) * aside; }
    const pts = [{ x: p.x, z: p.z }, ...cells.map(k => T.center(k)), end];
    p.path = pts.filter((q, i) => !i || Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) > 0.3);
    if (p.path.length < 2) p.path = [pts[0], end];
    p.seg = 0; p.t = 0; p.from = p.at; p.at = to; p.mode = 'anda';
  }

  /** Viu inimigos: volta para trás a correr, por onde veio. */
  private flee(p: Person) {
    p.path = [{ x: p.x, z: p.z }, ...(p.mode === 'anda' ? p.path.slice(0, p.seg + 1).reverse() : [this.byId.get(p.home)?.door ?? p])];
    p.seg = 0; p.t = 0; p.at = p.from; p.mode = 'anda'; p.with = undefined;
  }

  /** Escolhe o próximo recado. */
  private errand(p: Person, m: Mood) {
    const T = this.town!, late = m.late, dancing = this.people.filter(q => !q.kid && q !== p && (q.mode === 'danca' || (q.at === 0 && q.mode === 'anda'))).length;
    if (m.party && !p.kid && p.id % 6) { if (p.at !== 0) this.go(p, 0, (this.rnd() - 0.5) * 8); else if (T.fire && this.people.filter(q => q.mode === 'danca').length < DANCE.most) this.dance(p); else { p.mode = 'festeja'; p.was = 'fica'; p.wait = 2 + this.rnd() * 3; } return; }
    if (late) {
      if (T.fire && dancing < DANCE.most && p.id % 5 < 3) { if (p.at === 0) this.dance(p); else this.go(p, 0); return; }
      if (p.at !== p.home) this.go(p, p.home); else { p.mode = 'dentro'; p.wait = 3 + this.rnd() * 4; }
      return;
    }
    let sum = 0; const l = T.places.filter(q => q.id !== p.at).map(q => { const w = (PULL[q.type] ?? 1.3) * (q.id === p.home ? 3 : 1); sum += w; return [q.id, w] as const; });
    let r = this.rnd() * sum;
    for (const [id, w] of l) if ((r -= w) <= 0) { this.go(p, id, OUTSIDE.has(this.byId.get(id)!.type) ? (this.rnd() - 0.5) * 6 : 0); return; }
    p.mode = 'dentro'; p.wait = 5;
  }

  private dance(p: Person) { p.mode = 'danca'; p.wait = 14 + this.rnd() * 16; }

  private arrive(p: Person, m: Mood) {
    const q = this.byId.get(p.at);
    if (!q || (q.id === 0 && this.town!.fire && (m.late || m.party) && this.people.filter(o => o.mode === 'danca').length < DANCE.most)) { this.dance(p); return; }
    if (OUTSIDE.has(q.type)) { p.mode = 'fica'; p.wait = 5 + this.rnd() * 8; const a = p.path[p.path.length - 2] ?? p; p.look = Math.atan2(q.door.x - a.x, q.door.z - a.z); } else { p.mode = 'dentro'; p.wait = 3 + this.rnd() * 7; }
  }

  /** Dá um passo pelo caminho; diz se chegou ao fim. */
  private step(p: Person, d: number): boolean {
    while (d > 0) {
      const a = p.path[p.seg], b = p.path[p.seg + 1];
      if (!b) return true;
      const L = Math.max(0.05, Math.hypot(b.x - a.x, b.z - a.z)), left = (1 - p.t) * L;
      if (d < left) { p.t += d / L; d = 0; } else { d -= left; p.t = 0; p.seg++; if (p.seg >= p.path.length - 1) { p.x = b.x; p.z = b.z; return true; } }
      const c = p.path[p.seg], e = p.path[p.seg + 1];
      p.x = c.x + (e.x - c.x) * p.t; p.z = c.z + (e.z - c.z) * p.t; p.look = Math.atan2(e.x - c.x, e.z - c.z);
    }
    return false;
  }

  /** Tocaram nesta pessoa: para, vira-se para quem olha e acena. */
  greet(id: number, look: number, secs = 4) {
    const p = this.people.find(q => q.id === id);
    if (!p) return;
    if (p.mode !== 'acena') p.was = p.mode === 'fala' || p.mode === 'festeja' ? p.was : p.mode;
    p.mode = 'acena'; p.wait = secs; p.look = look;
  }
  /** Festa: quem está perto deste sítio para e dá vivas. */
  cheer(at: P, r: number) {
    for (const p of this.people) if (p.mode !== 'dentro' && p.mode !== 'danca' && p.mode !== 'acena' && Math.hypot(p.x - at.x, p.z - at.z) < r) {
      if (p.mode !== 'fala' && p.mode !== 'festeja') p.was = p.mode;
      p.mode = 'festeja'; p.wait = 2.4 + this.rnd() * 1.6; p.look = Math.atan2(at.x - p.x, at.z - p.z);
    }
  }
  /** Começa a festa: quem estava em casa ou longe do largo aparece já lá, uns na roda à volta de `at` e os outros a ver. */
  gather(at: P) {
    const T = this.town; if (!T || !this.byId.has(0)) return;
    const far = (p: Person) => (p.mode === 'dentro' ? 1e6 : Math.hypot(p.x - at.x, p.z - at.z)), l = this.people.filter(p => !p.kid && p.mode !== 'danca' && p.fear <= 0).sort((a, b) => far(b) - far(a));
    l.slice(0, DANCE.most + 12).forEach((p, i) => {
      const a = (i / DANCE.most) * Math.PI * 2 + this.turn, ring = i < DANCE.most, q = ring ? { x: at.x + Math.cos(a) * DANCE.r, z: at.z + Math.sin(a) * DANCE.r } : T.square(this.rnd(), this.rnd());
      if (!ring && Math.hypot(q.x - at.x, q.z - at.z) < DANCE.r + 1.6) { const d = Math.atan2(q.z - at.z, q.x - at.x); q.x = at.x + Math.cos(d) * (DANCE.r + 2.2); q.z = at.z + Math.sin(d) * (DANCE.r + 2.2); }
      Object.assign(p, q, { at: 0, from: 0, path: [{ ...q }], seg: 0, t: 0, with: undefined });
      if (ring) { this.dance(p); p.wait += 20; } else { p.mode = 'festeja'; p.was = 'fica'; p.wait = 3 + this.rnd() * 4; p.look = Math.atan2(at.x - p.x, at.z - p.z); }
    });
  }
  /** Esvazia as ruas (o povo recolhe): devolve onde estava cada um. */
  clear(): P[] { const l = this.people.filter(p => p.mode !== 'dentro').map(p => ({ x: p.x, z: p.z })); this.people = []; this.dogs = []; return l; }

  sync(dt: number, m: Mood) {
    if (!this.town || !this.town.places.length) return;
    while (this.people.length < m.people) this.add();
    if (this.people.length > m.people) this.people.length = m.people;
    // Ao cair da tarde ninguém se demora: acaba-se o que se está a fazer e vai-se para a festa ou para casa.
    if (m.late && !this.dusk) for (const p of this.people) if (p.mode === 'dentro' || p.mode === 'fica') p.wait = Math.min(p.wait, this.rnd() * 2.5);
    this.dusk = m.late;
    if (m.party && !this.feast) for (const p of this.people) if (p.mode === 'dentro' || p.mode === 'fica') p.wait = Math.min(p.wait, this.rnd() * 1.6);
    this.feast = !!m.party;
    const kids = this.people.filter(p => p.kid), T = this.town;
    const ring = this.people.filter(p => p.mode === 'danca');
    this.turn += dt * 0.42;
    for (const p of this.people) {
      p.say = undefined; p.rest -= dt; p.wait -= dt;
      const foe = m.foes.some(q => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < q.r * q.r), out = p.mode !== 'dentro';
      if (foe && out && p.fear <= 0) this.flee(p);
      p.fear = Math.max(0, Math.min(1, p.fear + (foe && out ? dt / 2.6 : -dt / 2)));
      if (p.fear >= 1) { p.mode = 'dentro'; p.at = p.home; p.wait = 3 + this.rnd() * 4; this.put(p, p.home); } // já se escondeu
      switch (p.mode) {
        case 'anda': if (this.step(p, p.speed * (p.fear > 0 ? 4 : m.late || m.party ? 2.3 : 1) * dt)) this.arrive(p, m); break;
        case 'dentro': if (p.wait <= 0) { if (foe) p.wait = 2; else if (p.kid && !m.late) { p.mode = 'brinca'; p.at = 0; this.run(p, kids); } else if (p.kid) p.wait = 3; else this.errand(p, m); } break;
        case 'fica': if (p.wait <= 0) this.errand(p, m); break;
        case 'brinca':
          if (m.late) { p.mode = 'dentro'; p.wait = 4 + this.rnd() * 8; break; } // a mãe chamou
          if (p.wait > 0) break;
          if (this.step(p, p.speed * dt)) { if (this.rnd() < 0.3) p.wait = 0.5 + this.rnd() * 1.6; this.run(p, kids); }
          break;
        case 'danca': {
          if (!T.fire || !(m.late || m.party)) { p.at = 0; this.errand(p, m); break; }
          const k = ring.indexOf(p), n = Math.max(6, ring.length), a = (k / n) * Math.PI * 2 + this.turn, x = T.fire.x + Math.cos(a) * DANCE.r, z = T.fire.z + Math.sin(a) * DANCE.r, d = Math.hypot(x - p.x, z - p.z), s = Math.min(1, (3.2 * dt) / Math.max(0.01, d));
          p.x += (x - p.x) * s; p.z += (z - p.z) * s; p.look = d > 1.2 ? Math.atan2(x - p.x, z - p.z) : Math.atan2(-Math.sin(a), Math.cos(a)) + 0.5;
          if (p.wait <= 0) { p.wait = 8 + this.rnd() * 12; p.say = 'nota'; }
          break;
        }
        case 'fala': case 'acena': case 'festeja':
          if (p.mode === 'fala' && p.wait < 2.2 && p.wait + dt >= 2.2 && p.id < (p.with ?? 0)) p.say = this.topic(m);
          if (p.wait <= 0) { p.mode = p.was === 'fala' || p.was === 'acena' || p.was === 'festeja' ? 'fica' : p.was; p.wait = 0; p.rest = 14 + this.rnd() * 20; p.with = undefined; }
          break;
      }
      let dy = p.look - p.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      p.yaw += dy * Math.min(1, dt * 7);
    }
    if ((this.meet -= dt) < 0) { this.meet = 0.25; this.chats(m); }
    this.follow(dt, kids);
  }

  private topic(m: Mood) { return m.topics[Math.floor(this.rnd() ** 1.6 * m.topics.length)] ?? 'coracao'; }

  /** Duas pessoas que se cruzam param, viram-se uma para a outra e dizem qualquer coisa. */
  private chats(m: Mood) {
    const l = this.people.filter(p => !p.kid && (p.mode === 'anda' || p.mode === 'fica') && p.rest <= 0 && p.fear <= 0);
    let on = this.people.filter(p => p.mode === 'fala').length;
    for (let i = 0; i < l.length && on < 12; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j];
      if (a.mode === 'fala' || b.mode === 'fala' || (a.x - b.x) ** 2 + (a.z - b.z) ** 2 > MEET * MEET) continue;
      const secs = 4.5 + this.rnd() * 3;
      for (const [p, q] of [[a, b], [b, a]]) { p.was = p.mode; p.mode = 'fala'; p.wait = secs; p.with = q.id; p.look = Math.atan2(q.x - p.x, q.z - p.z); }
      a.say = this.topic(m); on += 2;
      break;
    }
  }

  /** As crianças correm no largo, muitas vezes umas atrás das outras. */
  private run(p: Person, kids: Person[]) {
    const other = kids[Math.floor(this.rnd() * kids.length)], to = other && other !== p && other.mode === 'brinca' && this.rnd() < 0.5 ? { x: other.x, z: other.z } : this.town!.square(this.rnd(), this.rnd());
    p.path = [{ x: p.x, z: p.z }, to]; p.seg = 0; p.t = 0;
  }

  /** Os cães andam atrás das crianças (ou de quem houver). */
  private follow(dt: number, kids: Person[]) {
    const want = Math.min(3, Math.floor(this.people.length / 7));
    while (this.dogs.length < want) { const p = this.town!.square(this.rnd(), this.rnd()); this.dogs.push({ ...p, yaw: 0, phase: this.rnd() * 9, moving: false, lead: this.dogs.length, joy: 0 }); }
    this.dogs.length = Math.min(this.dogs.length, want);
    const out = this.people.filter(p => p.mode !== 'dentro' && !p.kid);
    this.dogs.forEach((d, i) => {
      const l = kids.filter(k => k.mode !== 'dentro'), p = i < 2 && l.length ? l[i % l.length] : out[(d.lead * 7) % Math.max(1, out.length)];
      d.joy = Math.max(0, d.joy - dt); d.moving = false;
      if (!p) return;
      const tx = p.x - Math.sin(p.yaw) * 1.7 + Math.cos(p.yaw) * 0.7, tz = p.z - Math.cos(p.yaw) * 1.7 - Math.sin(p.yaw) * 0.7, dx = tx - d.x, dz = tz - d.z, far = Math.hypot(dx, dz);
      if (far > 60) { d.x = tx; d.z = tz; return; }
      if (far < 0.5 || d.joy > 0) return;
      const s = Math.min(far, Math.min(4.4, 1.2 + far) * dt);
      d.x += (dx / far) * s; d.z += (dz / far) * s; d.moving = true;
      let dy = Math.atan2(dx, dz) - d.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      d.yaw += dy * Math.min(1, dt * 8);
    });
  }
}
