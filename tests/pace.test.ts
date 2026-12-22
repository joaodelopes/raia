import { describe, expect, it } from 'vitest';
import { Pacer } from '../src/pace';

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
  it('avisa quando nem assim', () => expect(play(l => [9, 12, 14, 16][l]).p.slow).toBeGreaterThan(3));
});
