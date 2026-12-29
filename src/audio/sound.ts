import { store } from '../store';
import { RATE, SAMPLES, echo } from './samples';
import { CUES, PIECES, PLAYLIST, type Note, type Piece } from './music';
import { hour } from '../daylight';

const KEY = 'raia.som';
/** Uma amostra de voz de instrumento a cada quatro notas (cinco na trompa). */
const BASES: Record<string, number[]> = {};
for (const k of Object.keys(SAMPLES)) { const m = /^([a-z]+?)(\d+)$/.exec(k); if (m && +m[2] > 9) (BASES[m[1]] ??= []).push(+m[2]); }

/** Som no mapa: volume, distância a que se ouve bem (m), segundos no mínimo entre dois iguais e quanto o tom varia. */
interface Def { vol: number; reach: number; gap: number; wander?: number }
const DEFS: Record<string, Def> = {
  machado: { vol: 0.5, reach: 45, gap: 0.12, wander: 0.06 }, cortica: { vol: 0.42, reach: 45, gap: 0.12, wander: 0.08 }, martelo: { vol: 0.34, reach: 40, gap: 0.1, wander: 0.05 },
  pedra: { vol: 0.36, reach: 45, gap: 0.08, wander: 0.12 }, bigorna: { vol: 0.17, reach: 60, gap: 0.12, wander: 0.03 }, enxada: { vol: 0.46, reach: 35, gap: 0.15, wander: 0.1 }, ranger: { vol: 0.18, reach: 45, gap: 1.2, wander: 0.08 },
  ovelha: { vol: 0.15, reach: 60, gap: 0.8, wander: 0.14 }, chocalho: { vol: 0.16, reach: 60, gap: 0.8, wander: 0.12 }, porco: { vol: 0.2, reach: 50, gap: 0.9, wander: 0.12 }, galinha: { vol: 0.12, reach: 40, gap: 0.8, wander: 0.08 }, galo: { vol: 0.08, reach: 110, gap: 12, wander: 0.04 },
  cao: { vol: 0.15, reach: 70, gap: 0.5, wander: 0.07 }, cegonha: { vol: 0.22, reach: 90, gap: 6, wander: 0.06 }, sino: { vol: 0.32, reach: 260, gap: 0.3 }, sineta: { vol: 0.34, reach: 400, gap: 0.1 },
  pardal: { vol: 0.05, reach: 110, gap: 0.5, wander: 0.1 }, toutinegra: { vol: 0.036, reach: 110, gap: 0.5, wander: 0.1 }, abelharuco: { vol: 0.05, reach: 110, gap: 0.5, wander: 0.1 }, cuco: { vol: 0.065, reach: 110, gap: 25, wander: 0.02 },
  mocho: { vol: 0.08, reach: 130, gap: 2, wander: 0.02 }, grilo: { vol: 0.035, reach: 110, gap: 0.4, wander: 0.05 },
  espada: { vol: 0.2, reach: 75, gap: 0.09, wander: 0.12 }, espada2: { vol: 0.22, reach: 75, gap: 0.09, wander: 0.12 }, seta: { vol: 0.2, reach: 70, gap: 0.07, wander: 0.14 }, queda: { vol: 0.5, reach: 60, gap: 0.08, wander: 0.1 }, viva: { vol: 0.36, reach: 130, gap: 2 }, grito: { vol: 0.36, reach: 130, gap: 3 }, desabar: { vol: 0.5, reach: 120, gap: 0.5 },
  canhao: { vol: 0.62, reach: 220, gap: 0.1, wander: 0.07 }, mosquete: { vol: 0.32, reach: 90, gap: 0.06, wander: 0.12 },
  pousar: { vol: 0.42, reach: 120, gap: 0.05, wander: 0.05 }, toque: { vol: 0.42, reach: 0, gap: 0.03 }, moeda: { vol: 0.15, reach: 60, gap: 1, wander: 0.04 }
};
/** Pancadas que se ouvem muitas vezes seguidas: cada uma sai de uma amostra diferente, para não parecer uma máquina. */
const TAKES: Record<string, string[]> = { machado: ['machado', 'machado2', 'machado3'], martelo: ['martelo', 'martelo2', 'martelo3'], bigorna: ['bigorna', 'bigorna2'] };
/** Avisos: passam sempre, mesmo no meio de uma luta cheia de sons, e a música baixa para os deixar ouvir. */
const HERALDS = new Set(['sineta', 'viva', 'grito', 'desabar']);
/** Acerto do volume de cada peça, para nenhuma saltar aos ouvidos ao começar (medido em LUFS). */
const LEVEL: Record<string, number> = { morning: 0.63, dusk: 0.83, fair: 0.6, song: 0.8, battle: 0.86 };

export interface Listener { x: number; z: number; /** Distância da câmara ao chão. */ radius: number; /** Lado direito do ecrã. */ rx: number; rz: number }

/**
 * Todo o som do jogo, com Web Audio e sem ficheiros: as amostras nascem em código (samples.ts), por isso funciona sem rede.
 * O browser só deixa tocar depois do primeiro toque do jogador; até lá os pedidos perdem-se sem erro.
 */
export class Sound {
  private ctx?: AudioContext;
  private fx!: GainNode; private tune!: GainNode; private air!: GainNode; private wet!: GainNode; private windGain!: GainNode;
  /** O eco da música segue o volume dela. */
  private echoed!: GainNode; private cues!: GainNode; private duck!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private last = new Map<string, number>();
  private live = 0;
  /** Todas as amostras prontas. */
  private whole = false;
  private ear: Listener = { x: 0, z: 0, radius: 150, rx: 1, rz: 0 };
  /** Volumes de 0 a 1, escolhidos nas definições. */
  readonly volume = { fx: 0.8, music: 0.55 };
  private playing?: { piece: Piece; name: string; start: number; next: number; out: GainNode };
  private rest = 0; private war = false; private calm = 0;
  private tuned = '';
  /** Quantas vezes tocou cada som (para os testes). */
  readonly count: Record<string, number> = {};

  constructor() {
    try { const v = JSON.parse(store.get(KEY) ?? 'null'); if (v) Object.assign(this.volume, { fx: clamp(v.fx), music: clamp(v.music) }); } catch { /* definição estragada */ }
    if (typeof AudioBuffer !== 'undefined') this.bake();
    // Fica sempre à escuta: uma chamada ou outra aplicação podem calar o jogo, e o toque seguinte acorda-o.
    const wake = () => this.start();
    for (const e of WAKE) addEventListener(e, wake, true);
    // Quem carregou em Jogar já tocou na página: a música pode começar com a vila, sem esperar por outro toque.
    if (navigator.userActivation?.hasBeenActive && !document.hidden) this.start();
    addEventListener('visibilitychange', () => { if (document.hidden) void this.ctx?.suspend(); else void this.ctx?.resume(); });
  }

  get ready() { return this.ctx?.state === 'running'; }

  setVolume(what: 'fx' | 'music', v: number) {
    this.volume[what] = clamp(v);
    store.set(KEY, JSON.stringify(this.volume));
    this.levels();
    if (what === 'fx') this.play('toque'); // para se ouvir a quanto fica
  }
  private levels() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.fx.gain.setTargetAtTime(this.volume.fx ** 1.6, t, 0.05); this.air.gain.setTargetAtTime(this.volume.fx ** 1.6, t, 0.05);
    for (const g of [this.tune, this.echoed]) g.gain.setTargetAtTime(this.volume.music ** 1.6, t, 0.05);
  }

  private start() {
    if (this.ctx) { if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume(); return; }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    const ctx = this.ctx = new C({ latencyHint: 'interactive' });
    void ctx.resume();
    // Saída em dois passos: um travão que só segura os momentos cheios, e um limite curvo que nunca deixa distorcer.
    const top = ctx.createWaveShaper(); top.curve = ceiling(); top.connect(ctx.destination);
    const out = ctx.createDynamicsCompressor(); out.threshold.value = -9; out.knee.value = 6; out.ratio.value = 12; out.attack.value = 0.002; out.release.value = 0.16;
    // O travão do browser sobe tudo por conta própria; aqui desconta-se.
    const trim = ctx.createGain(); trim.gain.value = 0.68; out.connect(trim); trim.connect(top);
    const mix = ctx.createGain(); mix.gain.value = 2.6; mix.connect(out);
    const bus = (to: AudioNode) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(to); return g; };
    this.duck = ctx.createGain(); this.duck.connect(mix);
    this.fx = bus(mix); this.tune = bus(this.duck); this.air = bus(mix);
    const room = ctx.createConvolver(), ir = echo(), k = RATE / ctx.sampleRate, b = ctx.createBuffer(2, Math.floor(ir[0].length / k) - 2, ctx.sampleRate); // (a sala tem de estar ao ritmo do aparelho)
    ir.forEach((c, i) => { const o = b.getChannelData(i); for (let n = 0; n < o.length; n++) { const p = n * k, m = Math.floor(p); o[n] = c[m] + (c[m + 1] - c[m]) * (p - m); } });
    room.buffer = b;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.5; this.wet.connect(room); room.connect(mix);
    this.echoed = bus(this.wet);
    // Os toques curtos dão notícias: seguem o volume dos sons, e ouvem-se com a música desligada.
    this.cues = ctx.createGain(); this.cues.gain.value = 0.42; this.cues.connect(this.fx); const cw = ctx.createGain(); cw.gain.value = 0.2; this.cues.connect(cw); cw.connect(this.wet);
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0; this.windGain.connect(this.air);
    this.levels();
    this.rest = 1.5;
    if (this.whole) this.wind();
  }

  /** Canal de música, com um pouco de eco. */
  private channel(): GainNode {
    const g = this.ctx!.createGain(), w = this.ctx!.createGain();
    w.gain.value = 0.28; g.connect(this.tune); g.connect(w); w.connect(this.echoed);
    return g;
  }

  /** As amostras fazem-se aos poucos logo ao abrir, para não prender o jogo: primeiro os sons, depois os instrumentos. */
  private bake() {
    const names = Object.entries(SAMPLES);
    const some = () => {
      const t = performance.now();
      while (names.length && performance.now() - t < 9) {
        const [name, make] = names.shift()!, x = make(), b = new AudioBuffer({ length: x.length, numberOfChannels: 1, sampleRate: RATE });
        b.getChannelData(0).set(x); this.buffers.set(name, b);
      }
      if (names.length) { setTimeout(some, 16); return; }
      this.whole = true;
      if (this.ctx) this.wind();
    };
    setTimeout(some, 300);
  }
  private wind() {
    const s = this.ctx!.createBufferSource(); s.buffer = this.buffers.get('vento')!; s.loop = true; s.connect(this.windGain); s.start();
  }

  /** Toca um som; com x e z, vem desse sítio do mapa e perde-se com a distância. `late`: segundos de espera. */
  play(name: string, x?: number, z?: number, vol = 1, late = 0, tone = 1) {
    const d = DEFS[name] ?? { vol: 0.3, reach: 80, gap: 0.05 }, ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.volume.fx <= 0 || !this.buffers.has(name) || this.live > (HERALDS.has(name) ? 60 : 26)) return;
    const now = ctx.currentTime + late;
    if (now - (this.last.get(name) ?? -9) < d.gap && !late) return;
    let g = d.vol * vol, pan = 0, dull = 0;
    if (x !== undefined && z !== undefined && d.reach) {
      const e = this.ear, dx = x - e.x, dz = z - e.z, far = Math.hypot(dx, dz, e.radius * 0.55) / d.reach;
      dull = far;
      g *= Math.min(1, 1.25 / (1 + far * far));
      if (g < 0.012) return; // longe demais para se ouvir
      pan = Math.max(-0.8, Math.min(0.8, (dx * e.rx + dz * e.rz) / Math.max(40, e.radius * 0.6)));
    }
    this.last.set(name, now);
    this.count[name] = (this.count[name] ?? 0) + 1;
    const s = ctx.createBufferSource(), v = ctx.createGain();
    const takes = TAKES[name]; s.buffer = this.buffers.get(takes ? takes[Math.floor(Math.random() * takes.length)] : name) ?? this.buffers.get(name)!; s.playbackRate.value = tone * (1 + (Math.random() - 0.5) * 2 * (d.wander ?? 0));
    v.gain.value = g; s.connect(v);
    let end: AudioNode = v;
    // O ar come os agudos: ao longe tudo soa mais macio.
    if (dull > 0.7) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = Math.max(1400, 9000 / (dull + 0.3)); end.connect(f); end = f; }
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; end.connect(p); end = p; }
    end.connect(this.fx);
    if (HERALDS.has(name)) this.hush(now, 1.2);
    if (name === 'sino' || name === 'sineta' || name === 'viva' || name === 'grito' || name === 'mocho') { const w = ctx.createGain(); w.gain.value = 0.35 * this.volume.fx; end.connect(w); w.connect(this.wet); }
    this.live++; s.onended = () => { this.live--; };
    s.start(now);
  }

  /** A música baixa por uns segundos, para se ouvir uma notícia, e volta devagar. */
  private hush(at: number, sec: number) {
    const g = this.duck.gain;
    if (this.war) return; // na luta já são os tambores que contam
    this.hushed = Math.max(this.hushed, at + sec);
    g.cancelScheduledValues(at); g.setTargetAtTime(0.4, at, 0.06); g.setTargetAtTime(1, this.hushed, 0.6);
  }
  private hushed = 0;

  /** Sino a rebate: aviso de incursão, na torre da Câmara. */
  alarm(x: number, z: number) { for (let i = 0; i < 9; i++) this.play('sineta', x, z, i % 2 ? 0.75 : 1, i * 0.27, i % 2 ? 0.94 : 1); }

  /** Toque curto por cima da música. */
  cue(name: keyof typeof CUES) { if (this.ready && this.volume.fx > 0) { const p = CUES[name](), t = this.ctx!.currentTime; if (t - (this.last.get('cue_' + name) ?? -9) < 1.5) return; this.last.set('cue_' + name, t); this.hush(t, p.length); this.count['cue_' + name] = (this.count['cue_' + name] ?? 0) + 1; for (const n of p.notes) this.note(n, this.ctx!.currentTime + 0.03 + n.at, this.cues, 1.15); } }

  private note(n: Note, at: number, out: AudioNode, gain = 1) {
    const ctx = this.ctx!, list = BASES[n.by];
    let b: AudioBuffer | undefined, rate = 1;
    if (n.midi && list) { const base = list.reduce((a, q) => (Math.abs(q - n.midi) < Math.abs(a - n.midi) ? q : a)); b = this.buffers.get(n.by + base); rate = 2 ** ((n.midi - base) / 12); } else b = this.buffers.get(n.by);
    if (!b) return;
    const s = ctx.createBufferSource(), v = ctx.createGain(), long = n.by !== 'viola' && n.midi > 0, dur = long ? Math.min(n.dur, b.duration / rate - 0.05) : b.duration / rate;
    s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 0.0015);
    v.gain.setValueAtTime(n.vol * 0.5 * gain * (0.93 + Math.random() * 0.14), at);
    if (long) { v.gain.setValueAtTime(v.gain.value, at + Math.max(0.02, dur - 0.06)); v.gain.setTargetAtTime(0, at + Math.max(0.02, dur - 0.06), 0.05); }
    s.connect(v); v.connect(out);
    s.start(at + (Math.random() - 0.5) * 0.008); s.stop(at + dur + 0.4);
  }
  /** De dia tocam as peças vivas; ao cair da tarde e de noite, a viola sozinha e o cante. Nunca a mesma duas vezes seguidas. */
  private choose(): keyof typeof PIECES {
    const l = PLAYLIST[hour.night > 0.3 || (hour.gold > 0.4 && hour.swing > 0) ? 'evening' : 'day'];
    const next = l[(l.findIndex(n => n === this.tuned) + 1) % l.length];
    return (this.tuned = next);
  }
  private begin(name: keyof typeof PIECES) {
    const out = this.channel(); out.gain.value = LEVEL[name];
    this.count['tune_' + name] = (this.count['tune_' + name] ?? 0) + 1;
    this.playing = { piece: PIECES[name](), name, start: this.ctx!.currentTime + 0.15, next: 0, out };
  }
  private stop(fade: number) {
    if (!this.playing) return;
    const { out } = this.playing, t = this.ctx!.currentTime;
    out.gain.setTargetAtTime(0, t, fade / 3); setTimeout(() => out.disconnect(), fade * 1000 + 1500);
    this.playing = undefined;
  }

  /** Uma vez por imagem: ouvinte, vento, pássaros e a música que faz sentido agora. `danger`: há castelhanos à porta. */
  sync(dt: number, ear: Listener, danger: boolean) {
    this.ear = ear;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // De perto ouve-se a vila; de longe, só o vento.
    this.windGain.gain.setTargetAtTime(Math.min(0.14, 0.04 + ear.radius / 3500), ctx.currentTime, 0.4);
    this.calm = danger ? 0 : this.calm + dt;
    if (danger && !this.war) { this.war = true; this.stop(1); this.rest = 1.6; } else if (this.war && this.calm > 5) { this.war = false; this.stop(3); this.rest = 9; }
    if (this.volume.music <= 0) { this.stop(0.3); return; }
    const p = this.playing;
    if (!p) { if ((this.rest -= dt) < 0 && this.whole) this.begin(this.war ? 'battle' : this.choose()); return; }
    const until = ctx.currentTime - p.start + 0.6;
    while (p.next < p.piece.notes.length && p.piece.notes[p.next].at < until) { const n = p.piece.notes[p.next++]; const at = p.start + n.at; if (at > ctx.currentTime - 0.05) this.note(n, Math.max(at, ctx.currentTime), p.out); }
    if (ctx.currentTime > p.start + p.piece.length) {
      // Entre peças fica um bocado só com os sons da serra; o rebate não para enquanto houver perigo.
      const again = this.war && p.name === 'battle';
      this.stop(2.5); this.rest = again ? 0 : 22 + Math.random() * 25;
    }
  }
}
const WAKE = ['pointerdown', 'pointerup', 'keydown', 'touchend'];
const clamp = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.6);
/** Curva do limite: até 0,75 não mexe em nada; daí para cima dobra devagar e nunca passa de 0,96. */
function ceiling() { const n = 4097, c = new Float32Array(n), k = 0.75, r = 0.21; for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a < k ? a : k + r * Math.tanh((a - k) / r)); } return c; }
