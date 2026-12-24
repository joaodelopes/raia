import { SEATS_MAX } from '../sim/seats';
import type { Msg } from '../sim/rivals';
import type { Channel, Data } from './channel';

/** O que se sabe de um jogador da sala. */
export interface Player {
  id: string; name: string; seat: number;
  /** Nome que deu à terra ('' = o do sítio). */
  land: string;
  here: boolean; playing: boolean;
  points: number; people: number; soldiers: number; defence: number; shield: number; fighting: boolean;
  /** O que tem de cada coisa que dá troféu, os troféus que são dela, e há quanto tempo está com os pontos da vitória (instante da partida, 0 = não está). */
  feats: number[]; held: number; top: number;
  town: string;
  /** Quando deu sinal pela última vez (relógio local, ms). */
  seen: number;
}
export interface Finish { id: string; name: string; seat: number; points: number; at: number; time: boolean }
/** O que a minha vila mostra aos outros. */
export interface Show { feats: number[]; held: number; points: number; people: number; soldiers: number; defence: number; shield: number; fighting: boolean; town: string }
/** O que fica gravado para se poder voltar à mesma partida depois de fechar a página. */
export interface Ticket {
  match: string; minutes: number; elapsed: number; at: number; seat: number; claim: number; seq: number;
  out: [number, string, Msg][]; acks: Record<string, number>; fin: Finish | null; top?: number;
}

interface Wire {
  id: string; b: number; n: string; l: string; s: number; c: number; ok: number; st: number; m: string; d: number; e: number;
  p: number; g: number; a: number; df: number; sh: number; u: number; t: string; r: number; k: number[]; tr: number; h: number;
  ak: Record<string, number>; o: [number, string, Msg][]; f: Finish | null;
}

/** Muda sempre que o que se mostra deixa de se perceber nas versões antigas: quem tem outra não se vê. */
const VERSION = 3;
/** Um lugar fica guardado este tempo (ms) para quem saiu a meio. */
const KEEP = 10 * 60e3;
const num = (v: unknown, lo = 0, hi = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
/** Nome limpo: sem espaços a mais nem caracteres invisíveis. */
export const LAND_MAX = 24;
export const cleanName = (v: unknown, max = 16) => text(v, 60).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();

function finish(v: unknown): Finish | null {
  const f = v as Finish | null;
  return f && typeof f === 'object' && typeof f.id === 'string' ? { id: text(f.id, 24), name: cleanName(f.name) || '?', seat: num(f.seat, 0, SEATS_MAX - 1), points: num(f.points, 0, 999), at: num(f.at), time: !!f.time } : null;
}
/** O que vem dos outros não é de fiar: lê-se campo a campo, dentro de limites. */
function read(d: Readonly<Data>): Wire | null {
  if (d.v !== VERSION || typeof d.id !== 'string' || !/^[a-z0-9]{6,24}$/.test(d.id)) return null;
  const acks: Record<string, number> = {}, ak = d.ak && typeof d.ak === 'object' ? (d.ak as Data) : {};
  for (const k of Object.keys(ak).slice(0, 32)) acks[k] = num(ak[k]);
  return {
    id: d.id, b: num(d.b, 0, 1e14), n: cleanName(d.n) || '?', l: cleanName(d.l, LAND_MAX), s: Math.floor(num(d.s, -1, SEATS_MAX - 1)), c: num(d.c, 0, 1e14), ok: num(d.ok, 0, 1), st: num(d.st, 0, 1), m: text(d.m, 24), d: num(d.d, 5, 240), e: num(d.e, 0, 1e6),
    p: Math.floor(num(d.p, 0, 999)), g: Math.floor(num(d.g, 0, 9999)), a: Math.floor(num(d.a, 0, 9999)), df: Math.floor(num(d.df, 0, 9999)), sh: num(d.sh, 0, 3600), u: num(d.u, 0, 1), t: text(d.t, 4000), r: num(d.r, 0, 255),
    k: (Array.isArray(d.k) ? d.k : []).slice(0, 8).map(n => Math.floor(num(n, 0, 99999))), tr: num(d.tr, 0, 255), h: num(d.h, 0, 1e6),
    ak: acks, o: Array.isArray(d.o) ? (d.o.filter(q => Array.isArray(q) && typeof q[0] === 'number' && typeof q[1] === 'string' && q[2] && typeof q[2] === 'object').slice(0, 24) as Wire['o']) : [], f: finish(d.f)
  };
}

/**
 * A sala de rivais: uma só, até oito lugares. Não há servidor: cada jogador mostra aos outros o seu estado, e todos
 * chegam sozinhos às mesmas conclusões (quem fica com um lugar disputado, há quanto tempo dura a partida, quem ganhou).
 * Os recados ficam à vista de quem os manda até o destinatário mostrar que os leu.
 */
export class Session {
  readonly players = new Map<string, Player>();
  seat = -1;
  name: string;
  land: string;
  match = ''; minutes = 45;
  fin: Finish | null = null;
  /** Instante em que cheguei aos pontos da vitória (0 = não os tenho). */
  top = 0;
  /** Aberta noutro separador: esta fica parada. */
  replaced = false;
  /** Outra partida que já está a decorrer (vista da entrada). */
  running: { match: string; minutes: number; elapsed: number } | null = null;
  onMessage?: (from: string, m: Msg) => void;
  /** Começou (ou entrei n)a partida. */
  onStart?: () => void;
  onSeatLost?: () => void;
  show?: () => Show;
  private claim = 0; private sure = 0; private base = 0; private since = 0;
  private seq = 0; private out: [number, string, Msg][] = []; private acks: Record<string, number> = {};
  private last = new Map<string, string>();
  /** Quando se mandou cada recado, para não ficar para sempre à espera de quem não volta. */
  private posted = new Map<number, number>();
  private boot: number;
  private sent = 0;

  constructor(private ch: Channel, readonly id: string, name: string, private now: () => number = Date.now, land = '') {
    this.name = cleanName(name); this.land = cleanName(land, LAND_MAX);
    this.boot = now();
    this.publish(true);
  }

  get playing() { return !!this.match; }
  /** Segundos de partida. */
  get elapsed() { return this.playing ? this.base + (this.now() - this.since) / 1000 : 0; }
  get left() { return Math.max(0, this.minutes * 60 - this.elapsed); }
  get connected() { return this.ch.connected(); }

  // ---------- Entrada ----------

  /** Quem está em cada lugar (ou o tem guardado). */
  owner(seat: number): Player | undefined { return [...this.players.values()].find(p => p.seat === seat && (p.here || this.now() - p.seen < KEEP)); }
  free(seat: number) { return !this.owner(seat) && !(this.kept & (1 << seat)); }
  /** Lugares que os outros dizem estar guardados para quem saiu. */
  private kept = 0;

  /** Senta-se num lugar vago (−1 = levanta-se). */
  sit(seat: number): boolean {
    if (this.playing || (seat >= 0 && !this.free(seat))) return false;
    this.seat = seat; this.claim = this.now(); this.sure = 0;
    this.publish(true);
    return true;
  }
  /** Muda o meu nome e o da minha terra. */
  rename(name: string, land = this.land) { this.name = cleanName(name); this.land = cleanName(land, LAND_MAX); this.publish(true); }

  /** Começa uma partida nova. */
  start(minutes: number) {
    if (this.seat < 0 || this.playing || this.running) return;
    this.begin(Math.random().toString(36).slice(2, 12), minutes, 0);
  }
  /** Entra na partida que está a decorrer. */
  enter() { const r = this.running; if (r && this.seat >= 0 && !this.playing) this.begin(r.match, r.minutes, r.elapsed); }
  private begin(match: string, minutes: number, elapsed: number) {
    this.match = match; this.minutes = minutes; this.base = elapsed; this.since = this.now();
    this.seq = 0; this.out = []; this.acks = {}; this.fin = null; this.top = 0; this.running = null; this.sure = 1;
    for (const p of [...this.players.values()]) if (!p.here) this.players.delete(p.id);
    this.publish(true);
    this.onStart?.();
  }

  /** Bilhete para voltar a esta partida. */
  ticket(): Ticket { return { match: this.match, minutes: this.minutes, elapsed: this.elapsed, at: this.now(), seat: this.seat, claim: this.claim, seq: this.seq, out: this.out, acks: this.acks, fin: this.fin, top: this.top }; }
  /** Volta à partida gravada. O tempo que passou lá fora também conta. */
  resume(t: Ticket) {
    this.match = t.match; this.minutes = t.minutes; this.base = t.elapsed + Math.max(0, this.now() - t.at) / 1000; this.since = this.now();
    this.seat = t.seat; this.claim = t.claim; this.sure = 1; this.seq = t.seq; this.out = t.out; this.acks = t.acks; this.fin = t.fin; this.top = t.top ?? 0; this.running = null;
    this.publish(true);
    this.onStart?.();
  }

  // ---------- Partida ----------

  /** Manda um recado; fica à vista até ser lido. */
  send(to: string, m: Msg): boolean {
    if (!this.playing || this.out.length >= 16) return false;
    this.out.push([++this.seq, to, m]);
    this.posted.set(this.seq, this.now());
    this.publish(true);
    return true;
  }
  /** Tenho estes pontos: a partida é minha quando aguentar `hold` segundos com os `goal`. Quem os perde começa outra vez a contar. */
  reach(points: number, goal: number, hold: number) {
    if (this.fin) return;
    const top = points < goal ? 0 : this.top || Math.max(1, Math.floor(this.elapsed));
    if (top !== this.top) { this.top = top; this.publish(true); }
    if (top && this.elapsed - top >= hold) this.win(points);
  }
  /** Quem está mais perto de ganhar por já ter os pontos, e desde quando. */
  get leader(): { id: string; name: string; seat: number; top: number; me: boolean } | null {
    const l = [{ id: this.id, name: this.name, seat: this.seat, top: this.top, me: true }, ...[...this.players.values()].filter(p => p.playing && p.here && p.seat >= 0).map(p => ({ id: p.id, name: p.name, seat: p.seat, top: p.top, me: false }))].filter(p => p.top > 0);
    return l.length ? l.reduce((a, b) => (b.top < a.top ? b : a)) : null;
  }
  private win(points: number) { this.end({ id: this.id, name: this.name, seat: this.seat, points, at: Math.floor(this.elapsed), time: false }); }
  private end(f: Finish) {
    const a = this.fin;
    // Todos ficam com o mesmo vencedor: o que acabou primeiro e, no mesmo segundo, o que tem mais pontos.
    if (a && (a.at < f.at || (a.at === f.at && (a.points > f.points || (a.points === f.points && a.id <= f.id))))) return;
    this.fin = f;
    this.publish(true);
  }
  /** Classificação, comigo incluído. */
  ranking(): { id: string; name: string; land: string; seat: number; points: number; here: boolean; me: boolean }[] {
    const me = { id: this.id, name: this.name, land: this.land, seat: this.seat, points: this.show?.().points ?? 0, here: true, me: true };
    return [me, ...[...this.players.values()].filter(p => p.playing && p.seat >= 0).map(p => ({ id: p.id, name: p.name, land: p.land, seat: p.seat, points: p.points, here: p.here, me: false }))]
      .sort((a, b) => b.points - a.points || a.seat - b.seat);
  }

  /** Lê a sala e responde. Chama-se umas quatro vezes por segundo. */
  tick() {
    if (this.replaced) return;
    const now = this.now(), all = new Map<string, Wire>();
    for (const p of this.ch.peers()) {
      if (p.me) continue;
      const w = read(p.data);
      if (!w) continue;
      if (w.id === this.id) { if (w.b > this.boot) { this.replaced = true; this.ch.set({ v: 0, o: null, t: null }); return; } continue; }
      const same = all.get(w.id);
      if (!same || w.b > same.b) all.set(w.id, w);
    }
    // A partida: da entrada vê-se a que decorre; lá dentro, quem começou ao mesmo tempo junta-se à mesma.
    const live = [...all.values()].filter(w => w.st && w.m && w.e < w.d * 60 && !w.f).sort((a, b) => b.e - a.e || (a.m < b.m ? -1 : 1));
    if (!this.playing) {
      const was = this.running, r = live[0];
      this.running = r ? { match: r.m, minutes: r.d, elapsed: r.e } : null;
      if (r && !was && this.seat >= 0 && r.e < 20) this.enter(); // acabou de começar e já estou sentado
    } else {
      const rival = live.find(w => w.m !== this.match && (w.e > this.elapsed + 15 || (Math.abs(w.e - this.elapsed) <= 15 && w.m < this.match)));
      if (rival && this.elapsed < 30) { this.match = rival.m; this.minutes = rival.d; this.acks = {}; }
      for (const w of live) if (w.m === this.match && w.e > this.elapsed + 4) { this.base = w.e; this.since = now; }
    }
    let kept = 0;
    for (const [id, w] of all) {
      const done = !this.playing && !!w.f; // ainda está a ver o fim da partida anterior: o lugar já é livre
      const playing = !!w.st && !done && (!this.playing || w.m === this.match);
      if (!done) kept |= w.r;
      const old = this.players.get(id);
      const p: Player = { id, name: w.n, land: w.l, seat: done ? -1 : w.s, here: true, playing, points: w.p, people: w.g, soldiers: w.a, defence: w.df, shield: w.sh, fighting: !!w.u, feats: w.k, held: w.tr, top: w.h, town: w.t || (old?.town ?? ''), seen: now };
      if (old) Object.assign(old, p); else this.players.set(id, p);
      // Dois no mesmo lugar: fica quem já joga, depois quem já o tinha, depois quem chegou primeiro.
      if (this.seat >= 0 && w.s === this.seat && !done && !(this.playing && w.st && w.m !== this.match)) {
        const a = [this.playing ? 0 : 1, this.sure ? 0 : 1, this.claim], b = [w.st ? 0 : 1, w.ok ? 0 : 1, w.c], k = a.findIndex((v, n) => v !== b[n]);
        if (k < 0 ? w.id < this.id : b[k] < a[k]) { this.seat = -1; this.sure = 0; this.last.clear(); this.onSeatLost?.(); }
      }
      if (this.playing && w.m === this.match) {
        this.out = this.out.filter(([n, to]) => to !== id || n > (w.ak[this.id] ?? 0));
        for (const [n, to, m] of [...w.o].sort((x, y) => x[0] - y[0])) if (to === this.id && n > (this.acks[id] ?? 0)) { this.acks[id] = n; this.onMessage?.(id, m); }
        if (w.f) this.end(w.f);
      }
    }
    for (const p of this.players.values()) {
      if (all.has(p.id)) continue;
      p.here = false;
      if (!this.playing || !p.playing || now - p.seen > KEEP) this.players.delete(p.id);
    }
    this.out = this.out.filter(([n]) => { if (!this.posted.has(n)) this.posted.set(n, now); return now - this.posted.get(n)! < KEEP; });
    this.kept = kept & ~(this.seat >= 0 ? 1 << this.seat : 0);
    if (this.seat >= 0 && !this.sure && now - this.claim > 2500) this.sure = 1;
    if (this.playing && !this.fin && this.left <= 0) { const w = this.ranking()[0]; this.end({ id: w.id, name: w.name, seat: w.seat, points: w.points, at: this.minutes * 60, time: true }); }
    this.publish();
  }

  /** Mostra aos outros o que mudou (a planta e os números, no máximo uma vez por segundo). */
  private publish(now = false) {
    if (!now && this.now() - this.sent < 950) return;
    this.sent = this.now();
    const s = this.playing ? this.show?.() : undefined, away = [...this.players.values()].reduce((n, p) => n | (!p.here && p.playing && p.seat >= 0 ? 1 << p.seat : 0), 0);
    const w: Data = {
      v: VERSION, id: this.id, b: this.boot, n: this.name, l: this.land, s: this.seat, c: this.claim, ok: this.sure, st: this.playing ? 1 : 0, m: this.match, d: this.minutes, e: Math.floor(this.elapsed / 2) * 2,
      p: s?.points ?? 0, g: s?.people ?? 0, a: s?.soldiers ?? 0, df: s?.defence ?? 0, sh: Math.ceil((s?.shield ?? 0) / 5) * 5, u: s?.fighting ? 1 : 0, r: away, ak: this.acks, o: this.out, f: this.fin, t: s?.town ?? '', k: s?.feats ?? [], tr: s?.held ?? 0, h: this.top
    };
    // A sala leva 4 KB por jogador: se a planta não couber, os outros ficam com a última que viram.
    if (JSON.stringify(w).length > 3900) delete w.t;
    const patch: Data = {};
    for (const k of Object.keys(w)) { const j = JSON.stringify(w[k]); if (this.last.get(k) !== j) { this.last.set(k, j); patch[k] = w[k]; } }
    if (Object.keys(patch).length) this.ch.set(patch);
  }

  close() { this.ch.close(); }
}
