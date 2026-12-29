import type { Game } from './game';
import type { BuildingType } from './data';
import { stuck, type Fix } from './advice';
import { taskProgress, type Goal, type Task } from './goals';

/**
 * O que falta fazer numa tarefa, dito como uma ação: `say` escolhe o texto (nx_<say>) e `fix` é o que um toque faz.
 * `busy`: já está mandado fazer, é só esperar.
 */
export interface Step { task: Task; say: 'build' | 'building' | 'coming' | 'training' | 'wall' | 'wallClose' | 'walling' | 'trip' | 'away' | 'aging' | 'take' | 'befriend' | 'help' | 'task'; type?: BuildingType; /** Quanto já está feito, em percentagem. */ done?: number; fix?: Fix; busy?: boolean }

/** O passo seguinte de uma tarefa (null: está cumprida). */
export function stepOf(g: Game, task: Task): Step | null {
  if (taskProgress(task, g) >= task.n) return null;
  const build = (type: BuildingType): Step => ({ task, say: 'build', type, fix: { kind: 'build', type } });
  /** A obra deste tipo que ainda não acabou. */
  const site = (type: BuildingType): Step | null => { const b = g.s.buildings.find(q => q.type === type && q.built < 1); return b ? { task, say: 'building', type, busy: true, fix: { kind: 'look', id: b.id } } : null; };
  switch (task.kind) {
    case 'build': return g.count(task.type, false) < task.n ? build(task.type) : site(task.type) ?? { task, say: 'task' };
    case 'settlers': return g.s.settlers + g.ranks < g.housing ? { task, say: 'coming', busy: true } : site('casa') ?? build('casa');
    case 'soldiers': {
      const camps = g.camps(), work = site('quartel') ?? site('tiro') ?? site('cavalos');
      if (!camps.length) return work ?? build('quartel');
      const on = camps.map(b => [b, stuck(g, b)] as const), going = on.find(([, c]) => !c);
      if (going) return { task, say: 'training', busy: true, fix: { kind: 'look', id: going[0].id } };
      const fix = on.find(([, c]) => c?.fix)?.[1]?.fix;
      if (work) return work;
      return fix?.kind === 'build' ? site(fix.type) ?? build(fix.type) : { task, say: 'task', fix: { kind: 'look', id: camps[0].id } };
    }
    case 'walled': {
      const { walls } = g;
      if (g.s.wallQueue.length) return { task, say: 'walling', done: Math.round((100 * walls.built.size) / Math.max(1, walls.at.size)), busy: true };
      if (walls.inner.size) return { task, say: 'task', fix: { kind: 'wall' } };
      return { task, say: walls.at.size ? 'wallClose' : 'wall', fix: { kind: 'wall' } };
    }
    case 'era': return g.s.advance === undefined ? { task, say: 'task', fix: { kind: 'era' }, busy: g.advanceError() === 'need' } : { task, say: 'aging', done: Math.floor(g.s.advance * 100), busy: true };
    case 'trips':
      if (!g.count('mercado')) return site('mercado') ?? build('mercado');
      return g.trade.s.trips.length ? { task, say: 'away', busy: true, fix: { kind: 'trade' } } : { task, say: 'trip', busy: g.war.besieged, fix: { kind: 'trade', get: 'moeda' } };
    case 'villages': return { task, say: 'take' };
    case 'friend': return { task, say: 'befriend' };
    case 'helped': return { task, say: 'help', busy: !g.trade.s.ask };
  }
  return { task, say: 'task' };
}

/** O que há para fazer agora num objetivo: a primeira coisa que depende do jogador ou, se não houver, aquilo por que se espera. */
export function nextStep(g: Game, goal: Pick<Goal, 'tasks'>): Step | null {
  const all = goal.tasks.map(q => stepOf(g, q)).filter(q => q !== null);
  return all.find(q => !q.busy) ?? all[0] ?? null;
}
