import { ArcRotateCamera, Scene, Vector3 } from '@babylonjs/core';
import { Terrain } from './terrain';

interface Finger { x: number; y: number; x0: number; y0: number; button: number; mouse: boolean }

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Diferença entre dois ângulos, pelo lado mais curto. */
const turn = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
/** Está a escrever num campo? */
const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);

/**
 * Câmara de estratégia com controlos próprios (os do Babylon rodavam a câmara com o botão esquerdo):
 * - arrastar com o botão esquerdo ou um dedo agarra o chão e puxa o mapa, com um pouco de balanço ao largar;
 * - botão direito ou do meio (ou Ctrl + esquerdo) roda e inclina; a roda aproxima do ponto debaixo do rato;
 * - dois dedos movem, aproximam e rodam ao mesmo tempo; WASD/setas movem, Q/E rodam, +/− aproximam;
 * - com um edifício, uma estrada ou uma muralha na mão, o botão direito também puxa o mapa (o do meio continua a rodar),
 *   e encostar o rato à borda do ecrã anda para esse lado.
 * A câmara nunca sai do mapa nem entra no chão.
 */
export class RtsCamera {
  readonly cam: ArcRotateCamera;
  private fingers = new Map<number, Finger>();
  private mode: 'pan' | 'rotate' | 'pinch' | null = null;
  /** Ponto do chão agarrado. */
  private grab: Vector3 | null = null;
  private pinch = { d: 1, a: 0 };
  private vel = { x: 0, z: 0 };
  private zoom: { r: number; x: number; y: number } | null = null;
  private keys = new Set<string>();
  private fly: { a: Vector3; b: Vector3; r0: number; r1: number; al0: number; al1: number; t: number; dur: number } | null = null;
  private lastR: number;
  private cursor = 'grab';
  /** A desenhar no chão (estradas): o botão esquerdo ou um dedo deixam de puxar o mapa. */
  drawing = false;
  /** Com alguma coisa na mão para pôr no mapa. */
  holding = false;
  /** O último toque ou clique acabou por mexer o mapa? (nesse caso não é um clique) */
  dragged = false;
  /** Rato por cima do mapa, e há quanto tempo está encostado à borda. */
  private mouse: { x: number; y: number; map: boolean } | null = null;
  private atEdge = 0;
  /** Está agora alguém a puxar ou a rodar o mapa? */
  get dragging() { return !!this.mode; }
  /** Há dois dedos no ecrã a mexer o mapa? */
  get pinching() { return this.fingers.size > 1; }

  constructor(private scene: Scene, private canvas: HTMLCanvasElement, private terrain: Terrain, target: Vector3, radius = 170, alpha = -Math.PI / 2 + 0.5) {
    const cam = new ArcRotateCamera('cam', alpha, this.tiltFor(radius), radius, target.clone(), scene);
    cam.inputs.clear();
    cam.lowerRadiusLimit = 35;
    cam.upperRadiusLimit = 2600;
    cam.lowerBetaLimit = 0.35;
    cam.upperBetaLimit = 1.25;
    cam.minZ = 2;
    cam.maxZ = 9000;
    this.cam = cam;
    this.lastR = radius;
    canvas.style.cursor = this.cursor;
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => this.down(e));
    window.addEventListener('pointermove', e => { this.mouse = e.pointerType === 'mouse' ? { ...this.pos(e), map: e.target === canvas } : null; this.move(e); });
    document.documentElement.addEventListener('pointerleave', () => { this.mouse = null; });
    window.addEventListener('pointerup', e => this.up(e));
    window.addEventListener('pointercancel', e => this.up(e));
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    window.addEventListener('keydown', e => { if (!typing(e) && !e.ctrlKey && !e.metaKey && !e.altKey) this.keys.add(e.code); });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.fingers.clear(); this.mode = this.grab = this.mouse = null; });
    scene.onBeforeRenderObservable.add(() => this.step(Math.min(0.1, scene.getEngine().getDeltaTime() / 1000)));
  }

  /** Voa até um ponto do mapa (opcionalmente a outra distância e rumo). */
  flyTo(target: Vector3, radius = this.cam.radius, alpha = this.cam.alpha, dur = 1.2) {
    const c = this.cam;
    this.halt();
    this.fly = { a: c.target.clone(), b: target.clone(), r0: c.radius, r1: radius, al0: c.alpha, al1: c.alpha + turn(alpha - c.alpha), t: 0, dur };
  }

  /**
   * Escolhe sítio e distância para que estes pontos caibam todos no bocado livre do ecrã (em píxeis), e voa para lá.
   * `least`/`most`: a distância fica entre estas duas; se não couberem, ficam ao meio.
   */
  frame(pts: { x: number; z: number; r: number }[], free: { x0: number; x1: number; y0: number; y1: number }, least: number, most: number, dur = 1.2) {
    if (!pts.length) return;
    const c = this.cam, T = this.terrain, W = this.canvas.clientWidth || 1, H = this.canvas.clientHeight || 1, al = c.alpha, h = Math.tan(c.fov / 2), w = (h * W) / H;
    // O retângulo livre, em coordenadas de -1 a 1 (y para cima), com uma pequena margem.
    const box = { x0: (free.x0 / W) * 2 - 1 + 0.04, x1: (free.x1 / W) * 2 - 1 - 0.04, y0: 1 - (free.y1 / H) * 2 + 0.04, y1: 1 - (free.y0 / H) * 2 - 0.04 };
    const at = new Vector3(pts.reduce((n, p) => n + p.x, 0) / pts.length, 0, pts.reduce((n, p) => n + p.z, 0) / pts.length);
    const all = pts.flatMap(p => { const y = T.heightAt(p.x, p.z); return [[-p.r, 0, 0], [p.r, 0, 0], [0, 0, -p.r], [0, 0, p.r], [0, 9, 0]].map(([dx, dy, dz]) => new Vector3(p.x + dx, y + dy, p.z + dz)); });
    let r = clamp((least + most) / 2, least, most);
    for (let k = 0; k < 24; k++) {
      const be = this.tiltFor(r), sb = Math.sin(be), cb = Math.cos(be), f = new Vector3(-Math.cos(al) * sb, -cb, -Math.sin(al) * sb), right = new Vector3(f.z / sb, 0, -f.x / sb), up = Vector3.Cross(f, right);
      at.y = T.heightAt(at.x, at.z);
      const eye = at.subtract(f.scale(r));
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of all) {
        const d = p.subtract(eye), z = Math.max(1, Vector3.Dot(d, f)), x = Vector3.Dot(d, right) / (z * w), y = Vector3.Dot(d, up) / (z * h);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      const dx = ((x0 + x1 - box.x0 - box.x1) / 2) * r * w, dy = (((y0 + y1 - box.y0 - box.y1) / 2) * r * h) / Math.max(0.3, cb), k2 = 0.7;
      at.x += (right.x * dx + (f.x / sb) * dy) * k2; at.z += (right.z * dx + (f.z / sb) * dy) * k2;
      r = clamp(r * Math.max((x1 - x0) / (box.x1 - box.x0), (y1 - y0) / (box.y1 - box.y0)) ** 0.7, least, most);
    }
    at.y = T.heightAt(at.x, at.z);
    if (dur) { this.flyTo(at, r, al, dur); return; }
    this.halt();
    c.target.copyFrom(at); c.radius = this.lastR = r; c.beta = this.tiltFor(r);
  }

  /** Ponteiro quando não se está a arrastar (mira ao construir, dedo em cima de um edifício). */
  setCursor(c: 'grab' | 'crosshair' | 'pointer') { this.cursor = c; if (!this.mode) this.canvas.style.cursor = c; }

  private halt() { this.vel.x = this.vel.z = 0; this.zoom = this.fly = null; }

  // Inclinação que acompanha o zoom, como nos jogos de construção de reinos: de perto vê-se a vila
  // quase de lado (casas, gente, horizonte), de longe o mapa fica mais de cima para se ler.
  private tiltFor(r: number) { return 0.58 + 0.5 * (1 - smooth(clamp((r - 60) / 840, 0, 1))); }

  // ---------- Rato e dedos ----------

  private pos(e: MouseEvent) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  private down(e: PointerEvent) {
    const p = this.pos(e), mouse = e.pointerType === 'mouse';
    if (mouse) this.fingers.clear(); // um botão de cada vez
    this.fingers.set(e.pointerId, { ...p, x0: p.x, y0: p.y, button: mouse && e.button === 0 && (e.ctrlKey || e.metaKey) ? 2 : e.button, mouse });
    this.vel.x = this.vel.z = 0;
    this.mode = this.grab = null;
    this.dragged = false;
    if (this.fingers.size === 2) this.startPinch();
  }

  private move(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    if (f.mouse && !e.buttons) { this.up(e); return; } // o botão foi largado fora da janela
    const p = this.pos(e), cam = this.cam;
    if (this.mode === 'rotate') {
      cam.alpha -= (p.x - f.x) * 0.0055;
      cam.beta = clamp(cam.beta - (p.y - f.y) * 0.004, cam.lowerBetaLimit!, cam.upperBetaLimit!);
    }
    f.x = p.x; f.y = p.y;
    // Só começa a mexer depois de uns pixéis, para um clique ser um clique.
    if (this.drawing && f.button === 0) return;
    if (!this.mode && this.fingers.size === 1 && Math.hypot(p.x - f.x0, p.y - f.y0) > (f.mouse ? 4 : 9)) {
      this.halt();
      this.mode = f.button === 0 || (this.holding && f.mouse && f.button === 2 && !e.ctrlKey && !e.metaKey) ? 'pan' : 'rotate';
      this.dragged = true;
      if (this.mode === 'pan') this.grab = this.groundAt(p.x, p.y);
      this.canvas.style.cursor = 'grabbing';
    }
  }

  private up(e: PointerEvent) {
    if (!this.fingers.delete(e.pointerId)) return;
    this.mode = this.grab = null;
    this.canvas.style.cursor = this.cursor;
    // Ficou um dedo: continua a arrastar a partir de onde está.
    const [f] = this.fingers.values();
    if (f) { this.mode = 'pan'; this.grab = this.groundAt(f.x, f.y); this.vel.x = this.vel.z = 0; }
  }

  private startPinch() {
    const [a, b] = [...this.fingers.values()];
    this.halt();
    this.mode = 'pinch';
    this.dragged = true;
    this.pinch = { d: Math.max(20, Math.hypot(b.x - a.x, b.y - a.y)), a: Math.atan2(b.y - a.y, b.x - a.x) };
    this.grab = this.groundAt((a.x + b.x) / 2, (a.y + b.y) / 2);
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const d = e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 300 : 1), p = this.pos(e);
    this.zoomAt(Math.exp(clamp(d, -240, 240) * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y);
  }

  private zoomAt(f: number, x: number, y: number) {
    const r = (this.zoom?.r ?? this.cam.radius) * f;
    this.fly = null;
    this.zoom = { r: clamp(r, this.cam.lowerRadiusLimit!, this.cam.upperRadiusLimit!), x, y };
  }

  // ---------- Chão ----------

  private groundAt(x: number, y: number): Vector3 | null {
    const r = this.scene.createPickingRay(x, y, null, this.cam), p = this.terrain.raycast(r.origin, r.direction);
    return p ? new Vector3(p.x, this.terrain.heightAt(p.x, p.z), p.z) : null;
  }

  /** Puxa o mapa para que o ponto g volte a ficar debaixo do ponto (x, y) do ecrã. */
  private pull(g: Vector3, x: number, y: number): { x: number; z: number } {
    const r = this.scene.createPickingRay(x, y, null, this.cam), t = (g.y - r.origin.y) / r.direction.y;
    if (r.direction.y > -0.04 || t <= 0) return { x: 0, z: 0 }; // a apontar para o céu
    let dx = g.x - r.origin.x - r.direction.x * t, dz = g.z - r.origin.z - r.direction.z * t;
    const k = Math.min(1, (this.cam.radius * 0.6) / Math.max(0.001, Math.hypot(dx, dz)));
    dx *= k; dz *= k;
    this.cam.target.x += dx; this.cam.target.z += dz;
    return { x: dx, z: dz };
  }

  // ---------- Cada frame ----------

  private step(dt: number) {
    const cam = this.cam, tg = cam.target, T = this.terrain, v = this.vel;
    if (this.fly) {
      const f = this.fly, k = smooth(f.t = Math.min(1, f.t + dt / f.dur));
      Vector3.LerpToRef(f.a, f.b, k, tg);
      cam.radius = f.r0 + (f.r1 - f.r0) * k;
      cam.alpha = f.al0 + (f.al1 - f.al0) * k;
      if (f.t >= 1) this.fly = null;
    }
    if (this.mode === 'pan' && this.grab) {
      const [f] = this.fingers.values(), d = this.pull(this.grab, f.x, f.y), k = Math.min(1, dt * 14), s = Math.max(dt, 0.004);
      v.x += (d.x / s - v.x) * k;
      v.z += (d.z / s - v.z) * k;
    } else if (this.mode === 'pinch' && this.fingers.size >= 2) {
      const [a, b] = [...this.fingers.values()];
      const d = Math.max(20, Math.hypot(b.x - a.x, b.y - a.y)), an = Math.atan2(b.y - a.y, b.x - a.x);
      cam.radius = clamp((cam.radius * this.pinch.d) / d, cam.lowerRadiusLimit!, cam.upperRadiusLimit!);
      cam.alpha += turn(an - this.pinch.a);
      this.pinch = { d, a: an };
      if (this.grab) this.pull(this.grab, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (Math.hypot(v.x, v.z) > cam.radius * 0.01) {
      // Balanço ao largar o mapa.
      tg.x += v.x * dt; tg.z += v.z * dt;
      const k = Math.exp(-dt * 5.5);
      v.x *= k; v.z *= k;
    }
    if (this.zoom) {
      const z = this.zoom, g = this.groundAt(z.x, z.y);
      cam.radius += (z.r - cam.radius) * (1 - Math.exp(-dt * 11));
      if (g) this.pull(g, z.x, z.y); // o ponto debaixo do rato fica no sítio
      if (Math.abs(z.r - cam.radius) < z.r * 0.002) this.zoom = null;
    }
    this.stepKeys(dt);
    this.stepEdge(dt);

    if (Math.abs(cam.radius - this.lastR) > this.lastR * 0.0005) cam.beta += (this.tiltFor(cam.radius) - cam.beta) * Math.min(1, dt * 7);
    this.lastR = cam.radius;
    tg.x = clamp(tg.x, T.xMin + 200, T.xMax - 200);
    tg.z = clamp(tg.z, T.zMin + 200, T.zMax - 200);
    tg.y += (T.heightAt(tg.x, tg.z) - tg.y) * Math.min(1, dt * 9);
    // Evita atravessar montes entre a câmara e o alvo.
    const p = cam.position;
    if (p.y < T.heightAt(p.x, p.z) + Math.min(25, 6 + cam.radius * 0.1)) cam.beta = Math.max(cam.lowerBetaLimit!, cam.beta - dt * 1.2);
  }

  /** Anda para o lado da borda a que o rato está encostado, mais depressa quanto mais perto dela. */
  private stepEdge(dt: number) {
    const m = this.mouse, W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const push = (at: number, size: number) => { const w = m!.map ? 34 : 8, k = at < w ? at / w - 1 : at > size - w ? 1 - (size - at) / w : 0; return clamp(k, -1, 1); };
    const right = this.holding && m && !this.mode && !this.fingers.size ? push(m.x, W) : 0, down = this.holding && m && !this.mode && !this.fingers.size ? push(m.y, H) : 0;
    if (!right && !down) { this.atEdge = 0; return; }
    if ((this.atEdge += dt) < 0.15) return; // passar pela borda não chega
    this.fly = null;
    this.slide(right, -down, this.cam.radius * 0.7 * dt);
  }

  /** Anda `v` metros: em frente = da câmara para o alvo; direita = perpendicular. */
  private slide(right: number, fwd: number, v: number) {
    const cam = this.cam, fx = -Math.cos(cam.alpha), fz = -Math.sin(cam.alpha);
    cam.target.x += (fx * fwd + fz * right) * v;
    cam.target.z += (fz * fwd - fx * right) * v;
  }

  private stepKeys(dt: number) {
    if (!this.keys.size) return;
    const on = (...c: string[]) => (c.some(q => this.keys.has(q)) ? 1 : 0);
    const right = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), fwd = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    const spin = on('KeyE') - on('KeyQ'), zoom = on('Minus', 'NumpadSubtract', 'PageDown') - on('Equal', 'NumpadAdd', 'PageUp');
    if (!right && !fwd && !spin && !zoom) return;
    this.halt();
    const cam = this.cam, v = cam.radius * 0.85 * dt * (right && fwd ? Math.SQRT1_2 : 1);
    this.slide(right, fwd, v);
    cam.alpha += spin * dt * 1.5;
    if (zoom) cam.radius = clamp(cam.radius * Math.exp(zoom * dt * 1.4), cam.lowerRadiusLimit!, cam.upperRadiusLimit!);
  }
}
