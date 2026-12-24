import { Mesh, Scene } from '@babylonjs/core';
import type { Look } from '../look';
import type { Roads } from '../roads';
import type { Settlement } from '../settlement';
import { kitRef } from '../models';
import { idleMatrix, walkMatrix } from './motion';

/**
 * Gente nas ruas das vilas: homens e mulheres a ir e vir pelas ruas e becos, com paragens
 * à conversa. Puramente decorativo. Cada pessoa tem a sua cor de roupa.
 */
const CLOTHES: [number, number, number][] = [
  [0.85, 0.2, 0.14], [0.18, 0.4, 0.85], [0.26, 0.62, 0.24], [0.97, 0.72, 0.18], [0.16, 0.15, 0.2],
  [0.58, 0.3, 0.62], [0.14, 0.58, 0.62], [1, 1, 1], [0.75, 0.16, 0.36], [0.9, 0.48, 0.16]
];
const MAX = 520;

interface Walker { line: { x: number; z: number }[]; seg: number; t: number; dir: number; speed: number; wait: number; woman: boolean; tint: number; phase: number; yaw: number; /** Susto (0..1): foge e, no fim, esconde-se. */ fear?: number; x?: number; z?: number }

/**
 * O que é preciso saber para o povo fugir: se o sino toca, de que portas sai gente e por onde se vai para a Câmara. `foes`: onde
 * andam inimigos, e a que distância metem medo; `inside`: com a vila cercada, só se passeia do lado de dentro da muralha.
 */
export interface Shelter { on: boolean; foes: { x: number; z: number; r: number }[]; inside?: (p: { x: number; z: number }) => boolean; doors(): { x: number; z: number }[]; way(p: { x: number; z: number }): { x: number; z: number }[] }

export class TownLife {
  private kinds: { mesh: Mesh; buf: Float32Array; tint: Float32Array; n: number }[] = [];
  private walkers: Walker[] = [];
  private time = 0;
  private st = 99;

  constructor(scene: Scene, private roads: Roads, look: Look, towns: Settlement[]) {
    const edif = kitRef.edif;
    if (!edif) return;
    for (const name of ['colono', 'mulher']) {
      const k = edif.index(name);
      if (k < 0) return;
      const mesh = edif.single(k, [1, 1, 1], scene, `vila_${name}`);
      mesh.isPickable = false;
      mesh.alwaysSelectAsActiveMesh = true;
      const buf = new Float32Array(16 * MAX), tint = new Float32Array(3 * MAX);
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
      mesh.thinInstanceSetBuffer('tint', tint, 3, false);
      mesh.thinInstanceCount = 0;
      look.addCaster(mesh);
      this.kinds.push({ mesh, buf, tint, n: 0 });
    }
    for (const tw of towns) for (const line of tw.streets) this.people(line, 18, 16);
    // Viandantes nas estradas, mais perto das vilas (para o caminho todo seria gente a mais).
    for (const line of roads.trunks) for (const part of [line.slice(0, 260), line.slice(-260)]) this.people(part, 45, 24);
  }

  /** Põe gente a andar numa linha: uma pessoa a cada `every` metros, até `max`. */
  private people(line: { x: number; z: number }[], every: number, max: number) {
    let len = 0;
    for (let i = 1; i < line.length; i++) len += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
    const n = Math.min(max, Math.round(len / every));
    for (let k = 0; k < n && this.walkers.length < MAX; k++) {
      this.walkers.push(this.walker(line));
    }
  }

  private walker(line: { x: number; z: number }[]): Walker {
    return {
      line, seg: Math.floor(this.rnd() * (line.length - 1)), t: this.rnd(), dir: this.rnd() < 0.5 ? 1 : -1,
      speed: 1.1 + this.rnd() * 0.6, wait: this.rnd() * 6, woman: this.rnd() < 0.5,
      tint: Math.floor(this.rnd() * CLOTHES.length), phase: this.rnd() * 10, yaw: 0
    };
  }

  /** Gente da vila do jogador, pelas ruas que ele vai abrindo: refaz-se quando as ruas ou a população mudam. */
  private local: Walker[] = [];
  private localKey = '';
  private syncLocal(people: number, inside?: Shelter['inside']) {
    const key = `${this.roads.version},${people},${!!inside}`;
    if (key === this.localKey) return;
    this.localKey = key;
    const lines = this.roads.lines().filter(l => l.length > 3 && (!inside || l.every(inside))), alive = new Set(lines);
    this.local = this.local.filter(w => alive.has(w.line)).slice(0, people);
    const len = lines.map(l => l.length), sum = len.reduce((a, b) => a + b, 0);
    while (lines.length && this.local.length < people) {
      let r = this.rnd() * sum, k = 0;
      while (k < lines.length - 1 && (r -= len[k]) > 0) k++;
      this.local.push(this.walker(lines[k]));
    }
  }

  /** Com o sino a tocar, toda a gente corre pelas ruas até à Câmara e some-se lá dentro; quando ele se cala, voltam a sair. */
  private runners: Walker[] = []; private hiding = false;
  private run(line: { x: number; z: number }[], back: boolean) {
    if (line.length < 2) return;
    const w = this.walker(line);
    Object.assign(w, { seg: back ? line.length - 2 : 0, t: back ? 1 : 0, dir: back ? -1 : 1, speed: 5.2 + this.rnd() * 2, wait: this.rnd() * (back ? 5 : 1.6) });
    this.runners.push(w);
  }
  private alarm(shelter: Shelter) {
    if (shelter.on === this.hiding) return;
    this.hiding = shelter.on;
    if (shelter.on) for (const w of this.local) { const a = w.line[w.seg], b = w.line[w.seg + 1]; this.run(shelter.way({ x: a.x + (b.x - a.x) * w.t, z: a.z + (b.z - a.z) * w.t }), false); }
    for (const p of shelter.doors()) this.run(shelter.way(p), !shelter.on);
    this.local = []; this.localKey = '';
  }

  /** Há gente a correr para dentro ao pé deste sítio? */
  running(p: { x: number; z: number }, d: number) { return this.runners.some(w => w.dir > 0 && w.x !== undefined && Math.hypot(w.x - p.x, w.z! - p.z) < d); }

  private rnd() { this.st = (Math.imul(this.st, 1664525) + 1013904223) >>> 0; return this.st / 4294967296; }

  sync(dt: number, scale: number, people: number, shelter?: Shelter) {
    if (!this.kinds.length) return;
    if (shelter) this.alarm(shelter);
    this.syncLocal(this.hiding || this.runners.length ? 0 : Math.min(60, people), shelter?.inside);
    const foes = shelter?.foes ?? [];
    this.time += dt;
    for (const k of this.kinds) k.n = 0;
    this.runners = this.runners.filter(w => (w.dir > 0 ? w.seg < w.line.length - 2 || w.t < 0.98 : w.seg > 0 || w.t > 0.02));
    const hurry = new Set(this.runners);
    for (const w of [...this.walkers, ...this.local, ...this.runners]) {
      let moving = false;
      const flee = (w.fear ?? 0) > 0 && !hurry.has(w);
      if (flee) w.wait = 0;
      if (w.wait > 0) w.wait -= dt;
      else {
        const a = w.line[w.seg], b = w.line[w.seg + 1];
        const L = Math.max(0.1, Math.hypot(b.x - a.x, b.z - a.z));
        w.t += (w.dir * w.speed * (flee ? 4.2 : 1) * dt) / L;
        moving = true;
        if (w.t > 1 || w.t < 0) {
          w.seg += w.dir;
          if (hurry.has(w) && (w.seg < 0 || w.seg >= w.line.length - 1)) { w.seg = Math.max(0, Math.min(w.line.length - 2, w.seg)); w.t = w.dir > 0 ? 1 : 0; continue; }
          if (w.seg < 0 || w.seg >= w.line.length - 1) { w.dir = -w.dir; w.seg = Math.max(0, Math.min(w.line.length - 2, w.seg)); }
          w.t = w.dir > 0 ? 0 : 1;
          if (!hurry.has(w) && this.rnd() < 0.18) w.wait = 2 + this.rnd() * 8; // para à conversa / à porta
        }
      }
      const a = w.line[w.seg], b = w.line[w.seg + 1];
      const x = a.x + (b.x - a.x) * w.t, z = a.z + (b.z - a.z) * w.t;
      w.x = x; w.z = z;
      // Quem vê inimigos corre para o lado contrário; ao fim de uns segundos já se escondeu, e só volta quando eles se forem.
      if (foes.length || flee) {
        const f = hurry.has(w) ? undefined : foes.find(q => (q.x - x) ** 2 + (q.z - z) ** 2 < q.r * q.r);
        if (f && !flee && Math.sign((b.x - a.x) * (f.x - x) + (b.z - a.z) * (f.z - z)) === w.dir) w.dir = -w.dir;
        w.fear = Math.max(0, Math.min(1, (w.fear ?? 0) + (f ? dt / 3 : -dt / 2)));
        if (w.fear >= 1) continue;
      }
      const want = Math.atan2((b.x - a.x) * w.dir, (b.z - a.z) * w.dir), size = scale * Math.min(1, (1 - (w.fear ?? 0)) * 6);
      let dy = want - w.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      w.yaw += dy * Math.min(1, dt * 6);
      const y = this.roads.heightAt(x, z) + 0.24;
      const k = this.kinds[w.woman ? 1 : 0];
      if (k.n >= MAX) continue;
      if (moving) walkMatrix(k.buf, k.n, x, y, z, w.yaw, size, this.time * (hurry.has(w) || flee ? 15 : 8) + w.phase, hurry.has(w) || flee ? 0.24 : 0.13);
      else idleMatrix(k.buf, k.n, x, y, z, w.yaw + Math.sin(this.time * 0.6 + w.phase) * 0.3, size, this.time * 2.4 + w.phase);
      k.tint.set(CLOTHES[w.tint], k.n * 3);
      k.n++;
    }
    for (const k of this.kinds) {
      k.mesh.thinInstanceCount = k.n;
      k.mesh.thinInstanceBufferUpdated('matrix');
      k.mesh.thinInstanceBufferUpdated('tint');
    }
  }
}
