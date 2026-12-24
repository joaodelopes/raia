import type { Game } from '../src/sim/game';
import { BUILDINGS, type BuildingType, type Resource } from '../src/sim/data';
import { taskProgress } from '../src/sim/goals';
import { RAIA, type RaiaSites } from '../src/sim/castile';
import { advise } from '../src/sim/advice';
import type { Cell } from '../src/sim/grid';

/** As vilas e atalaias de um mapa à volta de uma Câmara no ponto (0, 0). */
export const around = (r: RaiaSites, hall: { x: number; z: number }): RaiaSites => {
  const move = <T extends { x: number; z: number }>(l: T[]) => l.map(p => ({ ...p, x: p.x - hall.x, z: p.z - hall.z }));
  return { ...r, posts: move(r.posts), villages: move(r.villages) };
};
export type PathId = 'guerra' | 'comercio' | 'diplomacia';

/**
 * Alguém que só segue os objetivos: joga até ganhar, ou até ao `limit` (segundos). Devolve quando chegou a cada objetivo
 * e o que aconteceu pelo caminho.
 */
export function playthrough(g: Game, path: PathId, limit: number): { log: string[]; seen: string[] } {
  const T = g.trade, C = g.castile!, posts = C.sites.posts, log: string[] = [], seen: string[] = [];
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 0.25) g.step(0.25); };
  /** Muralha em retângulo, com quatro arrastos; num relevo a sério, tenta com mais folga até caber. */
  const box = (I: number[], J: number[]) => {
    for (let m = 5; m < 16; m++) {
      const i0 = Math.min(...I) - m, i1 = Math.max(...I) + m, j0 = Math.min(...J) - m, j1 = Math.max(...J) + m, c: Cell[] = [[i0, j0], [i1, j0], [i1, j1], [i0, j1]], p = c.map((a, k) => g.walls.plan(a, c[(k + 1) % 4]));
      if (p.every(q => q.ok)) { for (const q of p) g.walls.add(q.cells); return; }
    }
    throw new Error('não há onde fechar a muralha');
  };
  /** Mais lugares para soldados: um edifício de cada tipo de tropa, e depois outra vez o quartel. */
  const camp = () => put((['quartel', 'tiro', 'cavalos'] as const).find(t => !g.count(t, false)) ?? 'quartel');
  const put = (type: BuildingType) => {
    if (g.canPlace(type, 0, 0) === null && BUILDINGS[type].stages) return !!g.place(type, 0, 0);
    const p = g.findSpot(type, g.hall.x + 60, g.hall.z, 500);
    return !!p && typeof g.build(p) !== 'string';
  };
  let last = -1;
  while (!g.s.won && g.s.time < limit) {
    run(5);
    // Quem bate à porta tem resposta: a primeira escolha que se possa pagar.
    const ask = g.happenings.now;
    const due = g.charters.due;
    if (due !== undefined) g.charters.choose(g.charters.options(due).find(c => c.path === path)!.id);
    if (ask) g.happenings.choose(ask.choices.findIndex(c => !g.happenings.error(c)));
    for (const e of g.drainEvents()) if (/^(raid(Inc|Rep|Won)|loot|killed|hurt|siege|storm|sortie|post|town|breach|gunLost|era|hunger|starv)/.test(e.kind)) seen.push(`${(g.s.time / 60).toFixed(0)}:${e.kind}${'strength' in e ? e.strength : ''}${'post' in e ? '=' + e.post + e.men : ''}`);
    if (g.s.goal !== last) { last = g.s.goal; log.push(`${g.goals[last]?.id ?? 'fim'} ${(g.s.time / 60).toFixed(0)}min`); }
    const goal = g.goals[g.s.goal];
    if (!goal) break;
    const tasks = [...goal.tasks, ...(goal.paths?.find(p => p.id === path)?.tasks ?? [])], open = (k: string) => tasks.some(t => t.kind === k && taskProgress(t, g) < t.n);
    const drill = open('soldiers') || open('corps');
    const wants = (res: Resource) => tasks.some(t => t.kind === 'stock' && t.res === res && taskProgress(t, g) < t.n);
    if (open('trips') || open('helped') || (goal.paths && path !== 'guerra')) T.send(T.s.trips.some(q => q.deal === 'cortica') ? 'pao' : 'cortica');
    if (path === 'diplomacia' || open('helped')) T.help();
    if ((path === 'diplomacia' && goal.paths || open('friend')) && g.s.stock.pao > 25) T.gift();
    if (path !== 'guerra' && !drill) for (const b of g.s.buildings) if (BUILDINGS[b.type].trains) b.paused = g.s.soldiers >= 8;
    if (path !== 'guerra' && goal.paths && g.s.stock.moeda > 120) T.makeTruce();
    if (open('era')) g.advance();
    // As novidades: merenda para as oficinas, uma benfeitoria sempre que o prestígio a traz, e um capitão.
    if (open('fed')) for (const b of g.s.buildings.filter(q => q.working && g.meals.serves(q)).slice(0, 3)) g.meals.set(b.id, 'pao');
    if (g.pride.due) g.pride.choose(g.pride.options[0].id);
    if (open('captains')) g.bands.hire(g.bands.free[0].id);
    // Sem moeda não há soldados: quem fica sem ela tira cortiça e põe um mercado a vendê-la.
    if (drill && g.s.stock.moeda < (open('corps') ? 5 : 2)) for (const type of ['corticeiro', 'mercado'] as const) if (!g.count(type, false)) put(type);
    // Uma vila de Castela: primeiro a atalaia de fora desse caminho, depois a tropa com os canhões.
    if (open('villages')) {
      const far = posts.filter(p => p.far).sort((a, b) => Number(C.post(b.id).side === 'nossa') - Number(C.post(a.id).side === 'nossa') || C.post(a.id).men - C.post(b.id).men)[0], v = C.sites.villages.find(q => q.lane === far.lane)!.id;
      if (C.post(far.id).side !== 'nossa') { const men = C.post(far.id).side === 'livre' ? 2 : Math.ceil((C.defence(C.post(far.id)) * 1.3) / C.force(1)); if (g.s.soldiers >= men + 2) C.send(far.id, men); }
      else if (g.s.stock.canhao >= 2 && C.odds(g.s.soldiers - 2, v) >= 0.9) C.send(v, g.s.soldiers - 2);
      if (g.s.soldiers >= g.garrison - 1 && g.s.buildings.filter(b => BUILDINGS[b.type].trains).length < 4 && g.count('fundicao', false)) camp();
    }
    // Atalaias: ocupa as que os objetivos pedem, com homens que cheguem para as tomar.
    const named = tasks.find(t => t.kind === 'post' && taskProgress(t, g) < t.n);
    if (open('posts') || named) {
      const id = named?.kind === 'post' ? named.id : posts.map(p => p.id).filter(i => C.post(i).side !== 'nossa').sort((a, b) => C.post(a).men - C.post(b).men)[0];
      const men = C.post(id).side === 'livre' ? 2 : Math.ceil((C.defence(C.post(id)) * 1.3) / RAIA.force);
      if (g.s.soldiers >= men + 1) C.send(id, men);
      else if (g.s.soldiers >= g.garrison && !g.s.buildings.some(b => b.built < 1)) camp();
    }
    if (g.war.camp && g.war.sortieOdds > 0.8) g.war.sortie();
    // Faz o que os avisos mandam: toca o sino se vai perder, corre atrás do saque se o pode apanhar, e arranja o que ardeu.
    for (const a of advise(g)) for (const f of [a.fix]) {
      if (f?.kind === 'bell' && a.id === 'bell') g.havoc.ring(true);
      if (f?.kind === 'chase' && a.why === 'chase') g.war.order('attack');
      if (f?.kind === 'mend') g.havoc.mendAll();
    }
    if (g.s.buildings.some(b => b.built < 1)) continue;
    const need = tasks.find(t => t.kind === 'build' && taskProgress(t, g) < t.n);
    if (need?.kind === 'build') {
      const cost = BUILDINGS[need.type].cost, lack = (Object.keys(cost) as Resource[]).find(r => g.s.stock[r] < cost[r]!);
      if (!lack) put(need.type);
      else if (lack === 'pedra' && g.count('pedreira') < 3 && g.idle > 0) put('pedreira');
      else if (lack === 'madeira' && g.count('lenhador') < 2 && g.idle > 0) put('lenhador');
      else if (lack === 'moeda' && !g.count('mercado')) put(g.count('corticeiro') ? 'mercado' : 'corticeiro');
    } else if (open('boons') && !g.pride.due) { const type = (['fonte', 'pelourinho', 'cruzeiro', 'jardim'] as const).find(q => g.pride.next(q) > 1 && g.affordable(BUILDINGS[q].cost)); if (type) put(type); else if (!g.count('mercado')) put(g.count('corticeiro') ? 'mercado' : 'corticeiro');
    } else if ((open('guns') || open('villages')) && !g.count('fundicao', false)) { if (!put('fundicao') && g.s.stock.madeira < 6 && g.count('lenhador') < 3) put('lenhador'); } else if (open('walled')) {
      if (g.walls.at.size) continue;
      const l = g.s.buildings.filter(b => b.lot).map(b => b.lot!), I = l.map(q => q[0]), J = l.map(q => q[1]);
      box(I, J);
    } else if (path === 'comercio' && (goal.paths || open('trips')) && g.idle > 1 && g.count('mercado') < 2) put(g.count('corticeiro') < 2 ? 'corticeiro' : 'mercado');
    else if (g.s.settlers + g.s.soldiers >= g.housing) put('casa');
    else if (drill && g.s.soldiers >= g.garrison) camp();
    else if (g.idle > 1 && drill && g.s.stock.armas < 1 && g.count('armeiro') < 2) put('armeiro');
    else if (g.idle > 1 && (wants('pao') || g.s.stock.pao < 8) && g.count('padaria') < 3) put(g.count('quinta') <= g.count('padaria') ? 'quinta' : 'padaria');
    else if (g.idle > 1 && wants('polvora') && g.count('polvorista') < 2) put('polvorista');
  }
  return { log, seen };
}
/** Como estava tudo no fim, para ler quando um teste falha. */
export const summary = (g: Game) => `${g.s.settlers} colonos, ${g.s.soldiers} soldados, amizade ${Math.round(g.s.trade.friend)}, récuas ${g.s.trade.done}, incursões ${g.s.raidsSurvived}/${g.s.raidCount}, vilas ${g.s.castile!.villages.map(v => v.size).join('/')}, ${g.s.castile!.posts.map(p => `${p.id}:${p.side}${p.men}`).join(' ')}, cercos ${g.s.castile!.sieges}`;
