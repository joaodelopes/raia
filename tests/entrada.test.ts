import { describe, expect, it } from 'vitest';
import { resumes } from '../src/game/going';

describe('o botão Jogar', () => {
  it('sem nada a meio, começa uma partida nova', () => { expect(resumes([], null)).toBeNull(); expect(resumes([], 'mesa')).toBeNull(); });
  it('continua a última partida em que se jogou', () => { expect(resumes(['solo', 'mesa', 'cap:elvas'], 'cap:elvas')).toBe('cap:elvas'); });
  it('se essa já acabou, continua outra que tenha ficado a meio', () => { expect(resumes(['mesa'], 'solo')).toBe('mesa'); expect(resumes(['solo', 'mesa'], null)).toBe('solo'); });
  it('uma sala com gente à espera passa à frente', () => { expect(resumes(['sala', 'solo'], 'solo')).toBe('sala'); });
});
