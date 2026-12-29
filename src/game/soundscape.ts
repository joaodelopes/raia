import { hour } from '../daylight';
import { cellOf } from '../sim/grid';
import type { Building, Game, GameEvent } from '../sim/game';
import type { Sound } from '../audio/sound';
import type { Caravans } from './caravans';
import type { Animals } from './animals';
import type { Fx } from './sparks';
import type { GameView } from './view';

const TOOL: Record<Fx, string> = { lascas: 'machado', cortica: 'cortica', pedra: 'pedra', faiscas: 'bigorna', terra: 'enxada', palha: 'seta' };
/** Segundos entre toques das horas na igreja. */
const HOUR = 170;
/** Que aves cantam em cada estação, a começar na primavera: o cuco só vem na primavera e o abelharuco vai-se embora no outono. */
const BIRDS = [['pardal', 'toutinegra', 'abelharuco', 'cuco'], ['pardal', 'pardal', 'toutinegra', 'abelharuco'], ['pardal', 'pardal', 'toutinegra'], ['pardal']];

/** Liga o que se passa no jogo aos sons: ferramentas, obras, bichos, sinos e batalha. */
export class Soundscape {
  private beast = 3; private mill = 1; private hammer = 0; private hour = 60; private rooster = 14; private stork = 8; private drum = 0; private alarmBell = 0; private bird = 0; private blows = 0; private owl = 3;
  private coins = 0; private bells = 1; private caravans: Caravans;

  constructor(private sound: Sound, private game: Game, view: GameView, private animals: Animals, private cam: { target: { x: number; z: number }; radius: number; alpha: number }) {
    this.coins = game.s.stock.moeda; this.caravans = view.caravans;
    view.onStrike = (fx, x, z) => sound.play(TOOL[fx], x, z);
    view.troops.onHit = (x, z, what) => {
      if (what === 'arrow') sound.play('seta', x, z);
      else if (what === 'fall') sound.play('queda', x, z);
      else for (let i = 0; i < 3; i++) sound.play(Math.random() < 0.5 ? 'espada' : 'espada2', x, z, 0.6 + Math.random() * 0.4, i * 0.13 + Math.random() * 0.1);
    };
    view.cannons.onShot = (x, z, what) => { if (what === 'bala') { sound.play('queda', x, z, 0.8); sound.play('pedra', x, z, 0.8, 0.03); } else sound.play(what, x, z, 0.75 + Math.random() * 0.25); };
    // Cada botão responde ao dedo.
    document.addEventListener('click', e => { if ((e.target as HTMLElement).closest?.('#gamehud button, .modal button')) sound.play('toque'); }, true);
  }

  event(e: GameEvent) {
    const { sound, game } = this, h = game.hall, r = game.war.foes[0] ?? game.s.raids[0] ?? h;
    switch (e.kind) {
      case 'raidIncoming': case 'siegeIncoming': sound.alarm(h.x, h.z); sound.cue('alarm'); break;
      case 'postAttack': for (const k of [0, 1, 2, 3]) sound.play('sineta', h.x, h.z, 0.8, k * 0.27); break;
      case 'storm': sound.play('grito', r.x, r.z); sound.cue('alarm'); break;
      case 'march': sound.alarm(h.x, h.z); sound.cue('alarm'); break;
      case 'held': sound.play('viva', this.cam.target.x, this.cam.target.z); sound.cue('goal'); break;
      case 'sacked': sound.play('desabar', this.cam.target.x, this.cam.target.z); sound.cue('lost'); break;
      case 'duel': sound.cue(e.result === 1 ? 'goal' : e.result ? 'built' : 'lost'); break;
      case 'peaceOn': case 'swapOn': sound.cue('built'); break;
      case 'peaceAsk': case 'swapAsk': for (const k of [0, 1]) sound.play('sineta', h.x, h.z, 0.5, k * 0.7); break;
      case 'raidFight': sound.play('grito', r.x, r.z); break;
      case 'raidRepelled': sound.play('viva', this.cam.target.x, this.cam.target.z); sound.cue('goal'); break;
      case 'fieldLost': case 'sortieLost': case 'postFail': case 'postLost': case 'postTheirs': case 'hunger': sound.cue('lost'); break;
      case 'plundered': case 'lootGone': sound.play('moeda', h.x, h.z); break;
      case 'lootBack': for (const k of [0, 1, 2]) sound.play('moeda', h.x, h.z, 0.9, k * 0.18); break;
      case 'mended': sound.play('martelo', h.x, h.z, 0.8); sound.cue('built'); break;
      case 'allClear': for (const k of [0, 1]) sound.play('sino', h.x, h.z, 0.5, k * 1.6); break;
      case 'raidWon': sound.play('desabar', this.cam.target.x, this.cam.target.z); sound.cue('lost'); break;
      case 'built': case 'postWon': case 'postHeld': case 'trip': case 'upgraded': sound.cue('built'); break;
      case 'friend': sound.cue('goal'); break;
      case 'ask': for (const k of [0, 1]) sound.play('sineta', h.x, h.z, 0.5, k * 0.7); break;
      case 'happening': for (const k of [0, 1, 2]) sound.play('sineta', h.x, h.z, 0.8, k * 0.45); break;
      case 'chosen': if (!e.auto) sound.cue(e.luck === false ? 'lost' : e.luck ? 'goal' : 'built'); break;
      case 'season': for (const k of [0, 1]) sound.play('sino', h.x, h.z, 0.45, k * 1.2); break;
      case 'era': sound.cue('victory'); break;
      case 'mounted': sound.play('pousar', this.cam.target.x, this.cam.target.z); sound.cue('built'); break;
      case 'breach': sound.play('desabar', this.cam.target.x, this.cam.target.z); sound.cue('alarm'); break;
      case 'reliefComing': for (let i = 0; i < 5; i++) sound.play('sino', h.x, h.z, 0.7, i * 1.1); sound.cue('goal'); break;
      case 'reliefFight': { const R = game.war.camp?.siege?.relief ?? r; for (let i = 0; i < 3; i++) sound.play('grito', R.x, R.z, 1, i * 0.5); break; }
      case 'siegeOver': case 'sortieWon': case 'fieldWon': sound.play('viva', this.cam.target.x, this.cam.target.z); sound.cue('goal'); break;
      case 'gunLost': sound.play('desabar', r.x, r.z, 0.7); break;
      case 'townWon': sound.play('viva', this.cam.target.x, this.cam.target.z); sound.cue('goal'); break;
      case 'conquest': sound.cue('victory'); break;
      case 'goal': case 'walled': sound.cue('goal'); break;
      case 'victory': sound.cue('victory'); break;
    }
  }

  /** Sinos a repique e vivas, onde se está a olhar. */
  feast() {
    const at = this.cam.target;
    for (let i = 0; i < 7; i++) this.sound.play('sino', at.x, at.z, i % 2 ? 0.5 : 0.8, 0.25 + i * 0.82);
    for (const k of [0.6, 2.6]) this.sound.play('viva', at.x, at.z, 0.9, k);
  }

  /** `dt` = 0 com o jogo em pausa: calam-se as obras e os bichos, ficam o vento e a música. */
  sync(real: number, dt: number) {
    const { sound, game, cam } = this, s = game.s;
    const fight = s.raids.some(r => r.fight), close = game.war.arrives, danger = fight || (close !== null && close < 40);
    // Com a câmara a rodar à volta do alvo, a direita do ecrã é perpendicular a ela.
    sound.sync(real, { x: cam.target.x, z: cam.target.z, radius: cam.radius, rx: -Math.sin(cam.alpha), rz: Math.cos(cam.alpha) }, danger);
    if (!dt || !sound.ready) return;
    if (!danger && cam.radius < 420) this.wild(real);
    // Os bombos de Castela, ao passo da coluna que vem a caminho.
    const march = game.war.foes.find(r => !r.from && !r.fight && !r.siege?.on);
    if (march && (this.drum -= dt) < 0) { this.drum = 2; for (const [at, what, v] of [[0, 'bombo', 1], [0.5, 'adufe', 0.7], [0.75, 'adufe', 0.7], [1, 'bombo', 1], [1.5, 'adufe', 0.6]] as const) sound.play(what, march.x, march.z, v, at); }
    const near = (b: { x: number; z: number }) => Math.hypot(b.x - cam.target.x, b.z - cam.target.z) < 160, any = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)] as T | undefined;
    const done = (type: Building['type']) => s.buildings.filter(b => b.type === type && b.built >= 1 && near(b));
    if (cam.radius < 260) {
      if ((this.beast -= dt) < 0) {
        this.beast = (3 + Math.random() * 5) * (hour.night > 0.5 ? 3 : 1); // de noite os bichos dormem
        const a = this.animals.near(cam.target.x, cam.target.z, 110);
        if (a) sound.play(a.kind === 'ovelha' && Math.random() < 0.45 ? 'chocalho' : a.kind, a.x, a.z, 0.6 + Math.random() * 0.4);
      }
      if ((this.hammer -= dt) < 0) {
        // Quatro ou cinco marteladas certas, e uma pausa para ir buscar outro prego.
        if (--this.blows < 0) this.blows = 3 + Math.floor(Math.random() * 3);
        this.hammer = this.blows ? 0.32 + Math.random() * 0.06 : 1.6 + Math.random() * 2.2;
        const b = any(s.buildings.filter(q => q.built < 1 && q.built > 0 && near(q)));
        if (b) sound.play('martelo', b.x, b.z, 0.5 + Math.random() * 0.4);
        else if (s.wallQueue.length && !game.walls.waiting) { const c = game.grid.center(...cellOf(s.wallQueue[0])); sound.play('pedra', c.x, c.z, 0.8); }
      }
      if ((this.mill -= dt) < 0) { this.mill = 2.4 + Math.random() * 1.6; const b = any(done('moinho').filter(q => q.working)); if (b) sound.play('ranger', b.x, b.z, 0.6 + Math.random() * 0.4); }
      if ((this.bells -= dt) < 0) {
        this.bells = 1.3 + Math.random();
        const q = any(s.trade.trips); if (q) { const p = this.caravans.lead(q.t); sound.play('chocalho', p.x, p.z, q.ready ? 0.9 : 0.3); }
      }
      if ((this.rooster -= dt) < 0) { this.rooster = 35 + Math.random() * 50; const b = hour.night < 0.5 && any(done('quinta')); if (b) sound.play('galo', b.x, b.z); }
      if ((this.stork -= dt) < 0) { this.stork = 25 + Math.random() * 40; const b = hour.night < 0.5 && any([...done('igreja'), ...done('camara')]); if (b) sound.play('cegonha', b.x, b.z); }
    }
    if (s.stock.moeda > this.coins + 0.9) { const b = any(done('mercado')); if (b) sound.play('moeda', b.x, b.z); }
    this.coins = s.stock.moeda;
    // O toque a rebate, enquanto o povo foge.
    if (s.bell !== undefined && game.havoc.safe < 1 && (this.alarmBell -= dt) < 0) { this.alarmBell = 0.62; const b = s.buildings.find(q => q.type === 'igreja' && q.built >= 1) ?? game.hall; sound.play('sino', b.x, b.z, game.s.bell! < 4 ? 1 : 0.6); }
    // As horas: três badaladas na igreja.
    if (!danger && (this.hour -= dt) < 0) { this.hour = HOUR; const b = s.buildings.find(q => q.type === 'igreja' && q.built >= 1); if (b) for (let i = 0; i < 3; i++) sound.play('sino', b.x, b.z, 0.5, i * 2.1); }
  }

  /** O campo à volta: aves de dia, conforme a estação; de noite, o mocho e os grilos (que no inverno se calam). */
  private wild(dt: number) {
    const { sound, cam } = this, warm = this.game.season.index < 2, a = Math.random() * 6.283, r = 25 + Math.random() * 70, x = cam.target.x + Math.cos(a) * r, z = cam.target.z + Math.sin(a) * r;
    if (hour.night > 0.5) {
      if (warm && (this.bird -= dt) < 0) { this.bird = 1.6 + Math.random() * 2.4; sound.play('grilo', x, z, 0.6 + Math.random() * 0.4); }
      // O mocho chama sempre do mesmo sítio, de três em três segundos.
      if ((this.owl -= dt) < 0) { this.owl = 14 + Math.random() * 10; for (let i = 0; i < 3; i++) sound.play('mocho', x, z, 1, i * 2.9); }
    } else if ((this.bird -= dt) < 0) {
      this.bird = (warm ? 3.5 : 6) + Math.random() * 8;
      const l = BIRDS[this.game.season.index]; sound.play(l[Math.floor(Math.random() * l.length)], x, z, 0.6 + Math.random() * 0.4);
    }
  }
}
