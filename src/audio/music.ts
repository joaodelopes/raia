/**
 * A música, composta para o jogo ao jeito da raia: viola dedilhada, flauta de cana, adufe e coro em terceiras.
 * As peças estão escritas em notas; quem as toca é o `Sound`, com os instrumentos de samples.ts.
 */
export type Instrument = 'viola' | 'flauta' | 'coro' | 'trompa' | 'bombo' | 'adufe' | 'estalo' | 'soalhas' | 'sineta';
/** Nota a tocar: segundos desde o começo da peça, duração, nota MIDI (0 na percussão) e volume. */
export interface Note { at: number; dur: number; by: Instrument; midi: number; vol: number }
export interface Piece { notes: Note[]; length: number }

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(name: string) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) throw new Error('nota desconhecida: ' + name);
  return 12 * (+m[3] + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
type Beat = [midi: number, len: number][];
/** “D5:2 r:1 | E5:3”: nota e duração; r é pausa e | separa compassos, que têm de ter todos `bar` tempos. */
export function line(text: string, bar: number): Beat {
  return text.split('|').flatMap((b, i) => {
    const l = b.trim().split(/\s+/).map(n => { const [p, d] = n.split(':'); return [p === 'r' ? 0 : midi(p), +d] as [number, number]; });
    const sum = l.reduce((n, q) => n + q[1], 0);
    if (Math.abs(sum - bar) > 1e-6) throw new Error(`compasso ${i + 1} com ${sum} tempos em vez de ${bar}: ${b}`);
    return l;
  });
}

/** Escreve uma peça: junta vozes, acordes e batidas numa lista de notas. */
class Score {
  notes: Note[] = [];
  constructor(private beat: number, private bar: number) {}
  /** `at` em compassos; `third`: a mesma melodia uma terceira abaixo, dentro da escala. */
  sing(by: Instrument, at: number, l: Beat, vol: number, move = 0) {
    let t = at * this.bar;
    for (const [m, d] of l) { if (m) this.notes.push({ at: t * this.beat, dur: d * this.beat, by, midi: m + move, vol }); t += d; }
    return this;
  }
  /** Acordes dedilhados: para cada compasso, um acorde e a ordem das cordas (posição no acorde; -1 = nada). */
  strum(at: number, chords: string, order: number[], vol: number) {
    chords.trim().split(/\s+/).forEach((c, k) => {
      const n = CHORDS[c];
      if (!n) throw new Error('acorde desconhecido: ' + c);
      order.forEach((q, i) => { if (q >= 0) { const len = this.bar / order.length; this.notes.push({ at: ((at + k) * this.bar + i * len) * this.beat, dur: len * 2.4 * this.beat, by: 'viola', midi: n[q % n.length] + 12 * Math.floor(q / n.length), vol: vol * (i ? 0.72 + 0.1 * ((i * 5) % 3) : 1) }); } });
    });
    return this;
  }
  /** Percussão: uma letra por parte do compasso (D bombo, d adufe, k estalo, s soalhas, . nada). */
  drum(at: number, bars: number, pattern: string, vol: number) {
    const by: Record<string, Instrument> = { D: 'bombo', d: 'adufe', k: 'estalo', s: 'soalhas' }, len = this.bar / pattern.length;
    for (let b = 0; b < bars; b++) [...pattern].forEach((c, i) => { if (by[c]) this.notes.push({ at: ((at + b) * this.bar + i * len) * this.beat, dur: 0.3, by: by[c], midi: 0, vol: vol * (i ? 0.8 : 1) }); });
    return this;
  }
  end(bars: number): Piece { return { notes: this.notes.sort((a, b) => a.at - b.at), length: bars * this.bar * this.beat }; }
}
const N = (s: string) => s.split(' ').map(midi);
const CHORDS: Record<string, number[]> = {
  Dm: N('D3 A3 D4 F4 A4'), C: N('C3 G3 C4 E4 G4'), Am: N('A2 E3 A3 C4 E4'), F: N('F2 C3 F3 A3 C4'), G: N('G2 D3 G3 B3 D4'), A: N('A2 E3 A3 C#4 E4'),
  D: N('D3 A3 D4 F#4 A4'), Em: N('E3 B3 E4 G4 B4'), Gm: N('G2 D3 G3 Bb3 D4'), Eb: N('Eb3 Bb3 Eb4 G4 Bb4')
};
/** Uma terceira abaixo dentro da escala (lista de notas de uma oitava). */
const below = (l: Beat, scale: number[]): Beat => l.map(([m, d]) => {
  if (!m) return [0, d];
  const s = [...scale].sort((a, b) => a - b), all = Array.from({ length: 10 }, (_, o) => s.map(q => q + 12 * o)).flat(), i = all.findIndex(q => q >= m);
  return [all[Math.max(0, i - 2)], d];
});
const DORIAN = [0, 2, 4, 5, 7, 9, 11], GMAJOR = [0, 2, 4, 6, 7, 9, 11];

/** Manhã no Sever: calma, em ré dórico, 6/8. */
function morning(): Piece {
  const s = new Score(0.37, 6), A = line('D5:3 F5:2 E5:1 | E5:3 C5:3 | D5:2 E5:1 F5:2 G5:1 | A5:4 r:2 | A5:2 G5:1 F5:2 E5:1 | G5:2 F5:1 E5:2 C5:1 | D5:3 B4:2 C5:1 | D5:5 r:1', 6);
  const B = line('C6:3 A5:2 C6:1 | B5:2 A5:1 G5:3 | A5:2 F5:1 D5:2 F5:1 | E5:4 C5:2 | D5:2 G5:1 B5:2 A5:1 | G5:2 E5:1 C5:2 E5:1 | F5:2 E5:1 D5:2 C5:1 | D5:5 r:1', 6);
  const ca = 'Dm C Dm Am F C G Dm', cb = 'F G Dm Am G C Am Dm', arp = [0, 2, 3, 4, 3, 2];
  s.strum(0, 'Dm Am Dm Am', arp, 0.5);
  s.strum(4, `${ca} ${cb}`, arp, 0.5).sing('flauta', 4, A, 0.42).sing('flauta', 12, B, 0.42);
  s.strum(20, ca, [0, 1, 2, 3, 2, 1], 0.45).sing('viola', 20, A, 0.75);
  s.strum(28, `${cb} ${ca}`, arp, 0.5).sing('flauta', 28, B, 0.42).sing('flauta', 28, below(B, DORIAN), 0.26).sing('flauta', 36, A, 0.42).sing('flauta', 36, below(A, DORIAN), 0.26);
  s.strum(44, 'Dm C Dm', arp, 0.4).sing('viola', 47, line('D3:6', 6), 0.6).sing('viola', 47, line('D4:6', 6), 0.5);
  return s.end(49);
}
/** Feira de Marvão: viva, em sol, 6/8 com adufe. */
function fair(): Piece {
  const s = new Score(0.205, 6), A = line('G5:2 B5:1 D6:2 B5:1 | C6:2 A5:1 F5:2 A5:1 | G5:1 A5:1 B5:1 D6:2 B5:1 | A5:3 D5:3 | G5:2 B5:1 D6:2 E6:1 | F6:2 D6:1 C6:2 A5:1 | C6:1 B5:1 A5:1 G5:1 F5:1 A5:1 | G5:5 r:1', 6);
  const B = line('E6:2 D6:1 C6:2 E6:1 | D6:3 B5:3 | C6:2 B5:1 A5:2 C6:1 | B5:3 G5:3 | E6:2 D6:1 C6:2 E6:1 | D6:2 B5:1 G5:2 B5:1 | A5:2 F5:1 D5:2 F5:1 | G5:5 r:1', 6);
  const ca = 'G F G Dm G F C G', cb = 'C G Am G C G Dm G', oom = [0, -1, 3, 2, -1, 4];
  s.drum(0, 4, 'd.kd.k', 0.55).strum(2, 'G G', oom, 0.55);
  let at = 4;
  for (let pass = 0; pass < 3; pass++) {
    s.strum(at, `${ca} ${ca} ${cb} ${cb}`, oom, 0.55).drum(at, 32, pass ? 'dskdsk' : 'd.kd.k', 0.5);
    if (pass !== 1) { s.sing('viola', at, A, 0.8, -12).sing('viola', at + 8, A, 0.8, -12).sing('viola', at + 8, below(A, DORIAN), 0.5, -12); s.sing('flauta', at + 16, B, 0.34).sing('flauta', at + 24, B, 0.34).sing('viola', at + 24, B, 0.6, -12); }
    else { s.sing('flauta', at, A, 0.34).sing('flauta', at + 8, A, 0.34).sing('viola', at + 8, below(A, DORIAN), 0.6, -12); s.sing('viola', at + 16, B, 0.8, -12).sing('flauta', at + 24, B, 0.34).sing('flauta', at + 24, below(B, DORIAN), 0.2); }
    at += 32;
  }
  s.drum(at, 1, 'd.kD..', 0.7).strum(at, 'G', [0, 1, 2, 3, 4, 7], 0.6);
  return s.end(at + 2);
}
/** Cante ao serão: um homem começa sozinho, outro junta a terceira por cima e entra o coro. */
function song(): Piece {
  const s = new Score(0.92, 4), A = line('D4:2 E4:1 D4:1 | B3:3 r:1 | C4:1 D4:1 C4:1 B3:1 | A3:3 r:1 | A3:1 B3:1 C4:1 A3:1 | B3:2 G3:2 | A3:1.5 G3:0.5 F#3:1 A3:1 | G3:3.5 r:0.5', 4);
  const low = below(A, GMAJOR), ch = 'G G Am D Am G D G', soft = [0, -1, 2, -1, 3, -1, 2, -1];
  s.strum(0, 'G D', soft, 0.35);
  s.sing('coro', 2, A, 0.42);
  s.strum(10, ch, soft, 0.32).sing('coro', 10, A, 0.42).sing('coro', 10, low, 0.34);
  s.strum(18, ch, soft, 0.36).sing('coro', 18, A, 0.42).sing('coro', 18, low, 0.36).sing('coro', 18, A, 0.26, -12).sing('flauta', 18, A, 0.14, 12);
  s.strum(26, 'G', [0, 1, 2, 3, 4, -1, -1, -1], 0.4);
  return s.end(28);
}
/** Serra ao fim da tarde: viola sozinha, em lá. */
function dusk(): Piece {
  const s = new Score(0.46, 3), A = line('E5:2 D5:1 | C5:2 B4:1 | A4:2 C5:1 | E5:3 | F5:2 E5:1 | D5:2 C5:1 | B4:2 G4:1 | A4:3', 3), B = line('A5:2 G5:1 | F5:2 E5:1 | D5:2 F5:1 | E5:3 | D5:1 E5:1 F5:1 | E5:2 C5:1 | B4:1 C5:1 B4:1 | A4:3', 3);
  const ca = 'Am C Am C F Dm G Am', cb = 'F F Dm C Dm C G Am', w = [0, 2, 3];
  s.strum(0, 'Am G Am G', w, 0.42);
  s.strum(4, `${ca} ${cb} ${ca} ${cb} ${ca}`, w, 0.42);
  s.sing('viola', 4, A, 0.8).sing('viola', 12, B, 0.8).sing('flauta', 20, A, 0.32).sing('flauta', 28, B, 0.34).sing('viola', 28, below(B, DORIAN), 0.5).sing('viola', 36, A, 0.7);
  s.strum(44, 'Am Am', [0, 2, 4], 0.4);
  return s.end(47);
}
/** Rebate: tambores e trompas enquanto há castelhanos à porta. Repete-se até acabar. */
function battle(): Piece {
  const s = new Score(0.36, 4), T = line('D4:0.5 D4:0.5 D4:1 Eb4:1 D4:1 | F#4:1 Eb4:1 D4:2 | D4:0.5 D4:0.5 F#4:1 G4:1 A4:1 | Bb4:1 A4:1 F#4:2 | G4:1 F#4:0.5 Eb4:0.5 D4:1 C4:1 | D4:0.5 Eb4:0.5 F#4:1 Eb4:2 | C4:1 Eb4:1 D4:1 C4:1 | D4:3 r:1', 4);
  s.drum(0, 20, 'D.kkD.k.', 0.8).drum(4, 16, '..d.d.dd', 0.55);
  s.strum(4, 'D D D D Eb D Eb D D D D D Eb D Eb D', [0, 0, 2, 0, 1, 0, 3, 2], 0.5);
  s.sing('viola', 4, T, 0.85).sing('viola', 12, T, 0.8).sing('trompa', 12, T, 0.3, -12);
  for (const b of [0, 2]) s.sing('trompa', b, line('D3:3 A3:1 | D3:4', 4), 0.34);
  return s.end(20);
}
export const PIECES = { morning, dusk, fair, song, battle };
/** Ordem por que tocam em paz: de dia, e do fim da tarde até de manhã. */
export const PLAYLIST = { day: ['morning', 'fair', 'dusk'], evening: ['song', 'dusk'] } as const;

/** Toques curtos: obra pronta, objetivo cumprido, vitória, derrota, trompa de aviso. */
export const CUES = {
  built: () => new Score(0.11, 8).sing('viola', 0, line('G4:1 B4:1 D5:1 G5:5', 8), 0.7).end(1),
  goal: () => new Score(0.13, 12).sing('viola', 0, line('D4:1 G4:1 B4:1 D5:1 G5:2 F#5:1 G5:5', 12), 0.8).sing('flauta', 0, line('r:4 B5:2 A5:1 B5:5', 12), 0.4).sing('viola', 0, line('G3:4 D3:3 G2:5', 12), 0.7).drum(0, 1, 'd..kd.dk....', 0.5).end(1),
  victory: () => { const s = new Score(0.16, 8); s.sing('flauta', 0, line('D5:1 G5:1 B5:1 D6:3 B5:1 D6:1 | E6:2 D6:1 C6:1 B5:1 A5:1 G5:2 | A5:2 B5:1 C6:1 D6:2 F#5:2 | G5:7 r:1', 8), 0.42); s.sing('trompa', 0, line('G3:4 D4:4 | C4:4 G3:4 | D4:4 D4:4 | G3:7 r:1', 8), 0.34); s.strum(0, 'G C D G', [0, 2, 3, 4, 2, 3, 4, 2], 0.6).drum(0, 4, 'D.kkd.dk', 0.7); return s.end(5); },
  lost: () => new Score(0.3, 6).sing('trompa', 0, line('D4:1.5 C4:1.5 Bb3:3', 6), 0.4).drum(0, 1, 'D..D..', 0.7).end(1),
  alarm: () => new Score(0.24, 8).sing('trompa', 0, line('A3:1.5 A3:0.5 D4:3 A3:3', 8), 0.42).drum(0, 1, 'D...D.DD', 0.8).end(1)
};
