import { describe, it, expect } from 'vitest';
import { RATE, SAMPLES } from '../src/audio/samples';
import { CUES, PIECES, midi } from '../src/audio/music';

/** Tom medido por autocorrelação, à volta do esperado. */
function pitch(x: Float32Array, f: number) {
  const from = Math.floor(0.3 * RATE), n = 6000; let best = 0, at = 0;
  for (let k = Math.floor((RATE / f) * 0.94) * 4; k <= Math.ceil((RATE / f) * 1.06) * 4; k++) { let s = 0; for (let i = 0; i < n; i++) s += x[from + i] * x[from + i + k]; if (s > best) { best = s; at = k; } }
  return (4 * RATE) / at;
}

describe('som', () => {
  it('todas as amostras são limpas: sem estalos, sem cortes e com volume', () => {
    for (const [name, make] of Object.entries(SAMPLES)) {
      const x = make(); let peak = 0;
      for (const v of x) { if (!Number.isFinite(v)) throw new Error(name); peak = Math.max(peak, Math.abs(v)); }
      expect(peak, name).toBeGreaterThan(0.3);
      expect(peak, name).toBeLessThanOrEqual(0.96);
      if (name !== 'vento') { expect(Math.abs(x[0]), name).toBeLessThan(0.02); expect(Math.abs(x[x.length - 1]), name).toBeLessThan(0.02); }
      else expect(Math.abs(x[0] - x[x.length - 1]), 'o vento fecha sobre si mesmo').toBeLessThan(0.12);
    }
  });
  it('os instrumentos estão afinados', () => {
    for (const [name, make] of Object.entries(SAMPLES)) {
      const m = /^(viola|flauta|trompa|coro)(\d+)$/.exec(name);
      if (!m) continue;
      const f = 440 * 2 ** ((+m[2] - 69) / 12), cents = 1200 * Math.log2(pitch(make(), f) / f);
      expect(Math.abs(cents), `${name} ${cents.toFixed(0)} cents`).toBeLessThan(22);
    }
  });
  it('as peças têm compassos certos e notas ao alcance dos instrumentos', () => {
    const reach: Record<string, [number, number]> = { viola: [40, 88], flauta: [59, 91], coro: [40, 70], trompa: [40, 65] };
    for (const [name, make] of [...Object.entries(PIECES), ...Object.entries(CUES)]) {
      const p = make();
      expect(p.notes.length, name).toBeGreaterThan(2);
      for (const n of p.notes) {
        expect(n.at, name).toBeLessThan(p.length);
        if (reach[n.by]) { expect(n.midi, `${name} ${n.by}`).toBeGreaterThanOrEqual(reach[n.by][0]); expect(n.midi, `${name} ${n.by}`).toBeLessThanOrEqual(reach[n.by][1]); }
      }
      console.log(name, p.length.toFixed(0) + 's', p.notes.length + ' notas');
    }
    expect(midi('A4')).toBe(69);
  });
});

describe('som no altifalante de um telemóvel', () => {
  // Um telemóvel quase não toca abaixo de 450 Hz: os tambores e as pancadas têm de levar também com que se ouça aí.
  it.each(['bombo', 'adufe', 'queda', 'pousar', 'canhao'] as const)('%s não se perde', name => {
    const x = SAMPLES[name](), a = Math.exp((-2 * Math.PI * 450) / RATE); let all = 0, high = 0;
    let y = x;
    for (let k = 0; k < 2; k++) { const o = new Float32Array(y.length); let p = 0, q = 0; for (let i = 0; i < y.length; i++) { p = a * (p + y[i] - q); q = y[i]; o[i] = p; } y = o; }
    for (let i = 0; i < x.length; i++) { all += x[i] ** 2; high += y[i] ** 2; }
    expect(10 * Math.log10(high / all)).toBeGreaterThan(-17);
  });
});
