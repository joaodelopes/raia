import { describe, expect, it } from 'vitest';
import { lightSteps, Pacer } from '../src/pace';

/** Um aparelho a fingir: quantas imagens faz em cada degrau. */
const play = (fps: (level: number) => number, n = 40) => { const p = new Pacer(4), seen: number[] = []; for (let k = 0; k < n; k++) { p.feed(fps(p.level)); seen.push(p.level); } return { p, seen }; };

describe('nitidez automática', () => {
  it('não mexe no que anda bem', () => expect(play(() => 60).seen.every(l => l === 0)).toBe(true));
  it('desce até a imagem andar bem e fica aí', () => {
    const { p, seen } = play(l => [25, 33, 45, 60][l], 60);
    expect(p.level).toBe(2);
    expect(p.slow).toBe(0);
    expect(seen.slice(-20).every(l => l === 2)).toBe(true);
  });
  it('se tirar píxeis não ajuda, devolve a nitidez', () => {
    const { p } = play(() => 30);
    expect(p.level).toBe(0);
    expect(p.slow).toBe(0); // 30 certinhas é poupança de bateria, não é aflição
  });
  it('volta a subir quando sobra folga, uma vez por degrau', () => {
    let busy = true;
    const p = new Pacer(4), fps = () => (busy ? [30, 44][Math.min(1, p.level)] : 60);
    for (let k = 0; k < 6; k++) p.feed(fps());
    expect(p.level).toBe(1);
    busy = false; for (let k = 0; k < 12; k++) p.feed(fps());
    expect(p.level).toBe(0);
    busy = true; for (let k = 0; k < 6; k++) p.feed(fps());
    busy = false; for (let k = 0; k < 40; k++) p.feed(fps());
    expect(p.level).toBe(1);
  });
  it('num telemóvel começa a meio e fica no mais nítido que ele aguenta', () => {
    const { steps, start } = lightSteps(2.6, true), run = (fps: (l: number) => number) => { const p = new Pacer(steps.length, start), seen: number[] = []; for (let k = 0; k < 60; k++) { p.feed(fps(p.level)); seen.push(p.level); } return { p, seen }; };
    expect(steps[start]).toBe(1);
    expect(steps[run(() => 60).p.level]).toBe(0.6);
    const mid = run(l => (l < 1 ? 44 : 60)); // o mais nítido de todos já se sente
    expect(steps[mid.p.level]).toBe(0.75); expect(mid.seen.slice(8).every(l => l === mid.p.level)).toBe(true);
    expect(steps[run(l => [20, 24, 30, 45, 60, 60][l]).p.level]).toBe(1.25); // um telemóvel fraco fica como estava
  });
  it('poupança de bateria a 30 imagens: fica onde começou', () => { const { steps, start } = lightSteps(3, true), p = new Pacer(steps.length, start); for (let k = 0; k < 40; k++) p.feed(30); expect(p.level).toBe(start); });
  it('não pede mais pontos do que o ecrã tem', () => { expect(lightSteps(1, false)).toEqual({ steps: [1, 1.25, 1.6, 2], start: 1 }); expect(lightSteps(1.5, true).steps[0]).toBe(0.75); });
  it('avisa quando nem assim', () => expect(play(l => [9, 12, 14, 16][l]).p.slow).toBeGreaterThan(3));
});
