import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { MARVAO } from '../src/sim/castile';
import { around, playthrough, summary } from './bot';

const newGame = () => new Game({ x: 0, z: 0 }, { x: 3000, z: 0 }, { slope: () => 0, inBounds: () => true, eras: { from: 0, to: 2 }, happenings: true, land: 'marvao', raia: around(MARVAO, { x: 2741, z: -513 }) });

describe('partidas inteiras', () => {
  // Três maneiras de ganhar, cada uma jogada do princípio ao fim por quem só segue os objetivos.
  it.each(['guerra', 'comercio', 'diplomacia'] as const)('uma partida pelo caminho: %s', path => {
    const g = newGame(), { log, seen } = playthrough(g, path, 2 * 3600);
    console.log(path, log.join(' · '), '|', summary(g));
    if (process.env.VER) console.log(seen.join(' '));
    expect(g.s.won).toBe(true);
    expect(g.s.path).toBe(path);
    expect(g.s.era).toBe(2);
    expect(g.s.time).toBeLessThan((path === 'guerra' ? 80 : 60) * 60); // tomar três vilas é o caminho mais comprido
    expect(g.s.time).toBeGreaterThan(25 * 60);
  }, 30000);
});
