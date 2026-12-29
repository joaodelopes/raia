import { Matrix, Mesh, Scene, Vector3, type ArcRotateCamera } from '@babylonjs/core';
import type { Sound } from '../audio/sound';
import { hour } from '../daylight';
import { t, tk } from '../i18n';
import type { Look } from '../look';
import { kitRef } from '../models';
import type { Roads } from '../roads';
import { BUILDINGS, type Resource } from '../sim/data';
import type { Game } from '../sim/game';
import { HUB, PLAZA, SIDES, cellOf, keyOf } from '../sim/grid';
import { Feast } from './feast';
import { Folk, type P, type Person, type Place, type Town } from './folk';
import { Lights, type Light } from './lights';
import { idleMatrix, walkMatrix } from './motion';
import type { IconName } from './pops';
import { load, nameOf, phrase, topics } from './talk';
import { CLOTHES, type Foe } from './townlife';
import type { GameView } from './view';

type Kind = 'colono' | 'mulher' | 'crianca' | 'cao';
/** Quanta gente da vila se desenha, no máximo. */
const MOST = 60;
/** Dentro de casa há quem apareça e desapareça à porta: segundos que leva. */
const FADE = 0.35;

/** Quem fala num balão: de onde sai e o que diz. */
interface Speech { at: () => { x: number; y: number; z: number } | null; left: number }

/**
 * A vila viva: desenha o povo (folk.ts), acende os candeeiros e a fogueira do largo ao fim do dia, e responde a quem
 * lhes toca. Só para se ver e para brincar: não muda nada no jogo.
 */
export class Village {
  readonly folk = new Folk(77, CLOTHES.length);
  private kinds = new Map<Kind, { mesh: Mesh; buf: Float32Array; tint: Float32Array; n: number }>();
  private shown = new Map<number, number>();
  private lights: Lights; private town: Town | null = null; private pit: { x: number; y: number; z: number } | null = null;
  private wood?: Mesh; private burn = 0; private key = ''; private wait = 0; private time = 0; private scale = 1;
  private topics: string[] = []; private greens = -1;
  private bubble = document.createElement('div'); private box = document.createElement('p'); private who = document.createElement('b'); private words = document.createElement('span');
  private feast: Feast; private feasting = 0;
  private speech: Speech | null = null; private talks = 0;

  constructor(private scene: Scene, look: Look, private game: Game, private view: GameView, private roads: Roads, private cam: ArcRotateCamera, private sound: Sound) {
    this.feast = new Feast(scene, look, (x, z) => view.ground(x, z), !look.shadows);
    this.lights = new Lights(scene, look, (x, z) => roads.heightAt(x, z));
    this.bubble.className = 'speech'; this.bubble.hidden = true; this.bubble.setAttribute('role', 'status'); this.box.append(this.who, this.words); this.bubble.append(this.box); document.body.append(this.bubble);
    const kit = kitRef.edif;
    for (const [kind, name, cap] of [['colono', 'colono', MOST], ['mulher', 'mulher', MOST], ['crianca', 'crianca', 24], ['cao', 'cao', 4]] as const) {
      const k = kit?.index(name) ?? -1;
      if (!kit || k < 0) continue;
      const mesh = kit.single(k, [1, 1, 1], scene, `povo_${name}`), buf = new Float32Array(16 * cap), tint = new Float32Array(3 * cap).fill(1);
      mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true;
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false); mesh.thinInstanceSetBuffer('tint', tint, 3, false); mesh.thinInstanceCount = 0;
      look.addCaster(mesh);
      this.kinds.set(kind, { mesh, buf, tint, n: 0 });
    }
    const f = kit?.index('fogueira') ?? -1;
    if (kit && f >= 0) { this.wood = kit.single(f, [1, 1, 1], scene, 'fogueira_largo'); this.wood.isPickable = false; this.wood.setEnabled(false); look.addCaster(this.wood); }
  }

  /** Fim do dia: já se acende a fogueira. De madrugada, com o céu a clarear, não. */
  private get late() { return hour.night > 0.3 || (hour.gold > 0.7 && hour.swing > 0.2); }

  /** Lê a vila outra vez: onde são as portas e por que ruas se lá chega. */
  private survey(inside?: (p: P) => boolean) {
    const g = this.game, c = (k: number) => g.grid.center(...cellOf(k)), ok = (way: number[]) => !inside || way.every(k => inside(c(k))), places: Place[] = [];
    if (ok([HUB])) places.push({ id: 0, type: 'largo', door: c(HUB), way: [HUB] });
    for (const b of g.s.buildings) {
      if (b.built < 1 || !b.lot || BUILDINGS[b.type].stages || BUILDINGS[b.type].guns) continue;
      const way = b.type === 'camara' ? [HUB] : g.way(b.id);
      if (way.length && ok(way)) places.push({ id: b.id, type: b.type, door: this.view.doorOf(b), way });
    }
    // A fogueira faz-se no canto do largo onde passa menos gente.
    const busy = (k: number) => { const [i, j] = cellOf(k); return SIDES.filter(([a, b]) => g.streets.has(keyOf(i + a, j + b)) && !PLAZA.includes(keyOf(i + a, j + b))).length + (i ? 0 : 3); };
    const corner = PLAZA.filter(k => k !== HUB).sort((a, b) => busy(a) - busy(b))[0], q = c(corner);
    this.pit = { x: q.x, y: this.view.ground(q.x, q.z), z: q.z };
    const a = g.grid.center(-1, -3), b = g.grid.center(1, -3), d = g.grid.center(-1, -2);
    this.town = { places, center: c, fire: null, square: (u, v) => ({ x: a.x + (b.x - a.x) * u + (d.x - a.x) * v, z: a.z + (b.z - a.z) * u + (d.z - a.z) * v }) };
    this.folk.setTown(this.town);
    this.feast.string([-0.2, 0.5, 1.2].map(u => this.town!.square(u, -0.42)), [-0.2, 0.5, 1.2].map(u => this.town!.square(u, 1.36)));
    this.lamp();
  }

  /** As luzes da noite: candeeiros, um clarão à porta de cada casa e a fogueira. */
  private lamp() {
    this.greens = this.view.greens.version;
    const l: Light[] = this.view.greens.lamps.map(p => ({ ...p, reach: 6.5, halo: 2.2 }));
    for (const p of this.town?.places ?? []) if (p.id) l.push({ x: p.door.x, y: 0, z: p.door.z, reach: 4.2, halo: 0 });
    if (this.pit) l.push({ x: this.pit.x, y: this.pit.y + 1.4, z: this.pit.z, reach: 15, halo: 6, fire: true });
    this.lights.set(l);
  }

  /** `dt` = 0 com o jogo em pausa. `people`: quanta gente anda na rua (0 com o povo recolhido). */
  sync(real: number, dt: number, scale: number, people: number, foes: Foe[], inside?: (p: P) => boolean) {
    this.time += dt; this.scale = scale;
    const g = this.game;
    if ((this.wait -= real) < 0) {
      this.wait = 0.5;
      const key = `${g.version},${g.s.buildings.filter(b => b.built >= 1).length},${!!inside}`;
      if (key !== this.key) { this.key = key; this.survey(inside); } else if (this.greens !== this.view.greens.version) this.lamp();
      this.topics = topics(g);
    }
    const h = g.hall;
    this.feasting = foes.some(f => Math.hypot(f.x - h.x, f.z - h.z) < f.r + 70) ? 0 : Math.max(0, this.feasting - dt);
    const late = this.late, pit = this.pit, party = this.feasting > 0;
    if (this.town && pit) this.town.fire = late || party ? pit : null;
    this.feast.sync(dt, party);
    this.fire(dt, late);
    if (dt) this.folk.sync(dt, { people: Math.min(MOST, people), late, party, foes, topics: this.topics });
    this.draw(dt);
    this.lights.sync(real, this.cam);
    this.follow(real);
  }

  /** A lenha salta para o largo ao cair da tarde e arde até de madrugada. */
  private fire(dt: number, late: boolean) {
    const w = this.wood, p = this.pit;
    if (!w || !p) return;
    this.burn = Math.max(0, Math.min(1, this.burn + (late ? dt / 1.4 : -dt / 2.5)));
    const k = this.burn, s = k < 1 && late ? 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2 : k;
    w.setEnabled(k > 0);
    if (k > 0) { w.position.set(p.x, p.y, p.z); w.scaling.setAll(Math.max(0.01, s) * 1.6); }
    this.view.plumes.set('largo', k > 0.6 && late ? { x: p.x, y: p.y + 0.4, z: p.z, kind: 'chama', rate: 22, spread: 0.55 } : null);
  }

  private draw(dt: number) {
    for (const k of this.kinds.values()) k.n = 0;
    const { time, scale } = this, on = new Set<number>(), near = this.cam.radius < 260;
    for (const p of this.folk.people) {
      const was = this.shown.get(p.id) ?? 0, see = p.mode === 'dentro' ? Math.max(0, was - dt / FADE) : Math.min(1, was + dt / FADE);
      this.shown.set(p.id, see); on.add(p.id);
      if (p.say && near) this.view.pops.pop(p.say as IconName, p.x, this.y(p) + 1.9 * scale, p.z);
      if (see <= 0) continue;
      const kind: Kind = p.kid ? 'crianca' : p.woman ? 'mulher' : 'colono', k = this.kinds.get(kind);
      if (!k || k.n * 16 >= k.buf.length) continue;
      const s = scale * see * (0.96 + (p.id % 5) * 0.025), y = this.y(p), ph = time + p.phase, i = k.n++;
      const step = (rate: number, hop: number, roll: number, yaw = p.yaw) => walkMatrix(k.buf, i, p.x, y, p.z, yaw, s, ph * rate, hop, roll);
      switch (p.mode) {
        case 'anda': if (p.fear > 0) step(15, 0.24, 0.13); else step(8, 0.13, 0.13); break;
        case 'brinca': if (p.wait > 0) step(9, 0.22, 0.05); else step(14, 0.26, 0.14); break;
        case 'danca': step(6.2, 0.34, 0.24, p.yaw + Math.sin(ph * 3.1) * 0.5); break;
        case 'acena': step(9, 0.42, 0.16); break;
        case 'festeja': step(10, 0.55, 0.1); break;
        // À conversa, um fala (a gingar) e o outro ouve; depois trocam.
        case 'fala': if (Math.floor(time / 1.3 + (p.id < (p.with ?? 0) ? 0 : 1)) % 2) step(7, 0.07, 0.07, p.yaw + Math.sin(ph * 2) * 0.14); else idleMatrix(k.buf, i, p.x, y, p.z, p.yaw, s, ph * 2.4); break;
        default: idleMatrix(k.buf, i, p.x, y, p.z, p.yaw + Math.sin(time * 0.6 + p.phase) * 0.3, s, ph * 2.4);
      }
      k.tint.set(CLOTHES[p.tint % CLOTHES.length], i * 3);
    }
    if (this.shown.size > on.size) for (const id of [...this.shown.keys()]) if (!on.has(id)) this.shown.delete(id);
    const d = this.kinds.get('cao');
    if (d) for (const q of this.folk.dogs) {
      const y = this.view.ground(q.x, q.z) + 0.1, ph = time + q.phase, i = d.n++;
      if (q.joy > 0) walkMatrix(d.buf, i, q.x, y, q.z, q.yaw + Math.sin(ph * 14) * 0.25, scale, ph * 13, 0.5, 0.06);
      else if (q.moving) walkMatrix(d.buf, i, q.x, y, q.z, q.yaw, scale, ph * 13, 0.14, 0.05);
      else idleMatrix(d.buf, i, q.x, y, q.z, q.yaw + Math.sin(ph * 9) * 0.05, scale, ph * 5);
    }
    for (const k of this.kinds.values()) { k.mesh.thinInstanceCount = k.n; k.mesh.thinInstanceBufferUpdated('matrix'); k.mesh.thinInstanceBufferUpdated('tint'); }
  }
  private y(p: P) { return this.roads.heightAt(p.x, p.z) + 0.24; }

  /** Ponto do mapa no ecrã (px da página), ou null se ficar atrás da câmara. */
  private screen(x: number, y: number, z: number) {
    const e = this.scene.getEngine(), r = e.getRenderingCanvas()!.getBoundingClientRect(), v = Vector3.Project(new Vector3(x, y, z), Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), this.cam.viewport.toGlobal(e.getRenderWidth(), e.getRenderHeight()));
    return v.z > 0 && v.z < 1 ? { x: r.left + (v.x * r.width) / e.getRenderWidth(), y: r.top + (v.y * r.height) / e.getRenderHeight() } : null;
  }

  /** Quem está debaixo deste ponto do ecrã, até `reach` px: gente, carregadores, cães ou bichos. */
  private under(sx: number, sy: number, reach: number) {
    if (this.cam.radius > 230) return null; // tão longe nem se veem
    const s = this.scale; let best: { d: number; act: () => void } | null = null;
    const test = (x: number, y: number, z: number, tall: number, act: () => void) => {
      const c = this.screen(x, y + tall / 2, z), top = c && this.screen(x, y + tall, z);
      if (!c || !top) return;
      const d = Math.hypot(c.x - sx, c.y - sy) / Math.max(reach, Math.abs(c.y - top.y) * 1.15);
      if (d < 1 && (!best || d < best.d)) best = { d, act };
    };
    for (const p of this.folk.people) if (p.mode !== 'dentro') test(p.x, this.y(p), p.z, 1.8 * s, () => this.hail(p));
    for (const c of this.view.porters()) test(c.x, this.roads.heightAt(c.x, c.z), c.z, 1.8 * s, () => this.porter(c.id, c.cargo));
    for (const d of this.folk.dogs) test(d.x, this.view.ground(d.x, d.z), d.z, 0.9 * s, () => {
      d.joy = 1.6; this.sound.play('cao', d.x, d.z, 1); this.say('', 'cao', () => ({ x: d.x, y: this.view.ground(d.x, d.z) + this.scale, z: d.z }), 1.8);
    });
    for (const a of this.view.animals.all()) test(a.x, this.view.ground(a.x, a.z), a.z, (a.kind === 'galinha' ? 0.7 : 1.1) * s, () => {
      this.view.animals.startle(a.x, a.z, 7); this.sound.play(a.kind, a.x, a.z, 1); this.say('', a.kind, () => ({ x: a.x, y: this.view.ground(a.x, a.z) + 1.3 * this.scale, z: a.z }), 1.8);
    });
    return best as { d: number; act: () => void } | null;
  }
  /** Tocou-se aqui. Em cima de um edifício só conta quem estiver mesmo debaixo do dedo. */
  tap(sx: number, sy: number, mouse: boolean, onBuilding: boolean) {
    const hit = this.under(sx, sy, (mouse ? 13 : 22) * (onBuilding ? 0.6 : 1));
    if (!hit) return false;
    this.talks++; hit.act();
    return true;
  }
  hover(sx: number, sy: number, onBuilding: boolean) { return !!this.under(sx, sy, onBuilding ? 8 : 13); }

  private hail(p: Person) {
    const to = this.town?.places.find(q => q.id === p.at)?.type, why = phrase(this.game, p, to, this.late, this.talks);
    this.folk.greet(p.id, Math.atan2(this.cam.position.x - p.x, this.cam.position.z - p.z));
    this.sound.play('toque', p.x, p.z);
    this.say(nameOf(p.id, p.woman), why, () => (p.mode === 'dentro' || !this.folk.people.includes(p) ? null : { x: p.x, y: this.y(p) + 2 * this.scale, z: p.z }));
  }
  private porter(id: number, cargo?: Resource) {
    this.sound.play('toque');
    this.say(nameOf(id, false), load(cargo), () => { const c = this.view.porters().find(q => q.id === id); return c ? { x: c.x, y: this.roads.heightAt(c.x, c.z) + 2 * this.scale, z: c.z } : null; }, 4.5, cargo && { r: t(`r_${cargo}`).toLowerCase() });
  }

  /** Abre um balão por cima de alguém, que o segue enquanto anda. */
  private say(name: string, why: string, at: Speech['at'], secs = 4.5, vars?: Record<string, string>) {
    this.who.textContent = name; this.who.hidden = !name;
    this.words.textContent = vars ? t(`tk_${why}` as Parameters<typeof t>[0], vars) : tk(`tk_${why}`);
    this.speech = { at, left: secs }; this.bubble.hidden = false;
    this.box.classList.remove('in'); void this.box.offsetWidth; this.box.classList.add('in');
    this.follow(0);
  }
  hush() { this.speech = null; this.bubble.hidden = true; }
  private follow(real: number) {
    const q = this.speech;
    if (!q) return;
    const p = (q.left -= real) > 0 ? q.at() : null, s = p && this.screen(p.x, p.y, p.z);
    if (!s) { this.hush(); return; }
    // Nunca sai do ecrã: encosta à beira, e o bico continua a apontar para quem fala.
    const w = this.box.offsetWidth / 2 + 8, x = Math.max(w, Math.min(innerWidth - w, s.x)), y = Math.max(this.box.offsetHeight + 20, Math.min(innerHeight - 6, s.y));
    this.bubble.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    this.box.style.setProperty('--tip', `${Math.max(30 - w, Math.min(w - 30, s.x - x)).toFixed(1)}px`);
  }

  /** Acabou uma obra: quem anda ali perto para e dá vivas. */
  /** Festa rija no largo: bandeirinhas, dança e vivas. `at`: onde caem os papelinhos (o largo, se não se disser). */
  party(seconds: number, at?: P, r = 14) {
    this.feasting = Math.max(this.feasting, seconds);
    const p = at ?? this.town?.square(0.5, 0.5); if (p) this.feast.confetti(p.x, p.z, r, 5, at ? 26 : 15);
    if (this.town && this.pit) { this.town.fire = this.pit; this.folk.gather(this.pit); }
    this.folk.cheer(this.town?.square(0.5, 0.5) ?? this.game.hall, 160);
  }
  cheer(at: P) {
    this.folk.cheer(at, 32);
    const n = this.folk.people.filter(p => p.mode === 'festeja').length;
    if (n > 2) this.sound.play('viva', at.x, at.z, 0.35);
  }
}
