/**
 * Сцена заваривания: весы, стекло, воронка, чайник. Обычный canvas 2D, поэтому работает и без WebGL.
 * Координаты: x = 0 — середина весов, y = 0 — стол, вверх отрицательные.
 * Сколько воды должно быть налито, решает время рецепта, а чайник, струя и уровни догоняют его сами:
 * сцена одинаково выглядит и в реальном времени, и в быстром показе.
 */
export type BrewKind = 'cone' | 'press' | 'cup';

export interface SceneInput {
  /** Секунды рецепта. */
  seconds: number;
  /** Идёт ли время рецепта; скорость нужна, чтобы чайник приходил заранее. */
  speed: number;
  started: boolean;
  water: number;
  dose: number;
}

const TAU = Math.PI * 2;
const ELL = 0.13;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };
const span = (v: number, a: number, b: number) => smooth((v - a) / (b - a));
type RGB = readonly [number, number, number];
const mix = (a: RGB, b: RGB, k: number): RGB => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** Силуэт сосуда: пары «высота, радиус», между ними гладкая кривая. */
type Profile = readonly (readonly [number, number])[];
const SERVER: Profile = [[0, 92], [9, 108], [60, 118], [118, 104], [166, 70], [190, 62], [212, 68]];
const CONE: Profile = [[0, 19], [138, 122]];
const PRESS: Profile = [[0, 90], [6, 96], [262, 96]];
const CUP: Profile = [[0, 78], [10, 92], [90, 112], [196, 120]];
const PLATE = 32;
const CONE_BASE = PLATE + 212;

function radius(p: Profile, h: number): number {
  const last = p.length - 1;
  if (h <= p[0]![0]) return p[0]![1];
  if (h >= p[last]![0]) return p[last]![1];
  let i = 0;
  while (p[i + 1]![0] < h) i++;
  const [h0, r0] = p[i]!;
  const [h1, r1] = p[i + 1]!;
  const slope = (j: number) => {
    const a = p[Math.max(0, j - 1)]!;
    const b = p[Math.min(last, j + 1)]!;
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  const d = h1 - h0;
  const k = (h - h0) / d;
  const k2 = k * k;
  const k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * r0 + (k3 - 2 * k2 + k) * d * slope(i) + (3 * k2 - 2 * k3) * r1 + (k3 - k2) * d * slope(i + 1);
}

/** Когда и докуда льют воду: [начало, конец, граммы]. */
function pours(kind: BrewKind, water: number, dose: number): [number, number, number][] {
  if (kind === 'cone') return [[0, 12, Math.round(dose * 3)], [35, 68, Math.round(water * 0.6)], [85, 112, water]];
  return [[0, 22, water]];
}
export function pouredAt(kind: BrewKind, s: number, water: number, dose: number): number {
  let done = 0;
  for (const [a, b, g] of pours(kind, water, dose)) done = lerp(done, g, clamp((s - a) / (b - a)));
  return done;
}

export class BrewScene {
  private ctx: CanvasRenderingContext2D;
  private back = document.createElement('canvas');
  private puff = document.createElement('canvas');
  private w = 0;
  private h = 0;
  private k = 1;
  private ox = 0;
  private oy = 0;
  private dpr = 1;
  private t = 0;
  /** Секунды сборки: сосуд, фильтр, кофе. */
  private setup = 0;
  private kettle = 0;
  private stream = 0;
  private poured = 0;
  private out = 0;
  private drip = 0;
  private lid = 0;
  private spoon = 0;
  private finish = 0;
  private stirred = 0;

  constructor(private canvas: HTMLCanvasElement, private kind: BrewKind) {
    this.ctx = canvas.getContext('2d')!;
    this.puff.width = this.puff.height = 64;
    const c = this.puff.getContext('2d')!;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,236,212,.5)');
    g.addColorStop(0.5, 'rgba(255,236,212,.16)');
    g.addColorStop(1, 'rgba(255,236,212,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    this.canvas.width = this.back.width = Math.round(w * this.dpr);
    this.canvas.height = this.back.height = Math.round(h * this.dpr);
    this.k = Math.min(h / 780, w / 740);
    this.ox = w / 2 - 116 * this.k;
    // стол ближе к низу, свободное место остаётся наверху, под чайник
    this.oy = h - Math.max(112 * this.k, (h - 780 * this.k) * 0.4 + 112 * this.k);
    this.paintBack();
  }

  /** Собрать сцену заново: воронка снова опускается, кофе снова сыплется. */
  restart() {
    this.setup = this.kettle = this.stream = this.poured = this.out = this.lid = this.spoon = this.finish = this.stirred = 0;
  }

  /** Без анимации: сразу то состояние, которое соответствует секундам рецепта. */
  settle(input: SceneInput) {
    this.setup = 9;
    const s = input.seconds;
    this.poured = pouredAt(this.kind, s, input.water, input.dose);
    const pouring = input.started && pours(this.kind, input.water, input.dose).some(([a, b]) => s >= a && s < b);
    this.kettle = this.stream = pouring ? 1 : 0;
    this.out = this.outAt(s, input);
    const goal = this.goals(input);
    this.lid = goal.lid;
    this.spoon = goal.spoon;
    this.finish = goal.finish;
    this.stirred = goal.stirred;
    this.drip = 0;
    this.draw(input);
  }

  step(dt: number, input: SceneInput) {
    this.t += dt;
    this.setup += dt * (input.started && this.setup < 4 ? 2.4 : 1);
    const target = pouredAt(this.kind, input.seconds, input.water, input.dose);
    const soon = pouredAt(this.kind, input.seconds + input.speed * 0.9, input.water, input.dose);
    const ready = this.setup > 4;
    const want = ready && input.started && soon > this.poured + 0.4;
    this.kettle = clamp(this.kettle + (want ? dt : -dt) / 0.95);
    const flowing = this.kettle > 0.97 && target > this.poured + 0.05;
    this.stream = clamp(this.stream + (flowing ? dt : -dt) / 0.14);
    if (target < this.poured) this.poured = target;
    else if (this.stream > 0.4) this.poured += (target - this.poured) * (1 - Math.exp(-dt * 5));
    if (target - this.poured < 0.3 && this.stream === 0) this.poured = target;
    const outGoal = Math.min(this.outAt(input.seconds, input), Math.max(0, this.poured - input.dose * 2));
    const before = this.out;
    this.out = outGoal < this.out ? outGoal : this.out + (outGoal - this.out) * (1 - Math.exp(-dt * 4));
    const rate = (this.out - before) / Math.max(dt, 0.001);
    this.drip += (clamp(rate / 1.2) - this.drip) * (1 - Math.exp(-dt * 6));
    const goal = this.goals(input);
    const go = (v: number, to: number, sec: number) => (v < to ? Math.min(to, v + dt / sec) : Math.max(to, v - dt / sec));
    this.lid = go(this.lid, goal.lid, 0.9);
    this.spoon = go(this.spoon, goal.spoon, 0.5);
    this.stirred = go(this.stirred, goal.stirred, 1.4);
    // поршень идёт вниз, только когда крышка снова на месте
    if (!goal.finish || this.kind !== 'press' || this.lid === 1) this.finish = go(this.finish, goal.finish, this.kind === 'press' ? 2.8 : 1.4);
    this.draw(input);
  }

  private outAt(s: number, { water, dose }: SceneInput) {
    if (this.kind !== 'cone') return 0;
    // вода проходит через кофе с опозданием, последние капли — к концу рецепта
    const through = pouredAt('cone', s - 9, water, dose) * 0.72 + pouredAt('cone', s - 34, water, dose) * 0.28;
    return Math.max(0, through - dose * 2) * lerp(0.96, 1, clamp((s - 146) / 30));
  }

  private goals({ seconds: s, started }: SceneInput) {
    if (this.kind === 'cone') return { lid: 0, spoon: 0, stirred: 0, finish: s >= 180 ? 1 : 0 };
    if (this.kind === 'press') {
      return { lid: started && ((s > 30 && s < 210) || s >= 236) ? 1 : 0, spoon: s >= 212 && s < 232 ? 1 : 0, stirred: s >= 214 ? 1 : 0, finish: s >= 240 ? 1 : 0 };
    }
    return { lid: 0, spoon: s >= 240 && s < 275 ? 1 : 0, stirred: s >= 243 ? 1 : 0, finish: s >= 360 ? 1 : 0 };
  }

  /* ---------- рисование ---------- */

  private paintBack() {
    const c = this.back.getContext('2d')!;
    const { w, h, k, ox, oy } = this;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = '#15100d';
    c.fillRect(0, 0, w, h);
    const edge = oy - 92 * k;
    let g = c.createRadialGradient(ox - 40 * k, oy - 330 * k, 0, ox - 40 * k, oy - 330 * k, 520 * k);
    g.addColorStop(0, 'rgba(214,122,50,.42)');
    g.addColorStop(0.4, 'rgba(140,68,28,.22)');
    g.addColorStop(1, 'rgba(21,16,13,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, edge);
    g = c.createLinearGradient(0, edge, 0, h);
    g.addColorStop(0, '#2b170d');
    g.addColorStop(0.35, '#4a2715');
    g.addColorStop(1, '#1d110b');
    c.fillStyle = g;
    c.fillRect(0, edge, w, h - edge);
    // волокна дерева: длинные, почти прямые
    c.save();
    c.beginPath();
    c.rect(0, edge, w, h - edge);
    c.clip();
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 90; i++) {
      const y = edge + (h - edge) * Math.pow(rnd(), 1.4);
      const x = rnd() * w - w * 0.3;
      const len = w * (0.25 + rnd() * 0.7);
      c.strokeStyle = rnd() > 0.4 ? `rgba(18,8,3,${0.1 + rnd() * 0.22})` : `rgba(255,176,104,${0.03 + rnd() * 0.06})`;
      c.lineWidth = 0.6 + rnd() * 1.6;
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + len * 0.3, y + rnd() * 5 - 2, x + len * 0.6, y + rnd() * 5 - 3, x + len, y + rnd() * 4 - 2);
      c.stroke();
    }
    // пятно лампы на столе
    c.translate(ox + 20 * k, oy + 8 * k);
    c.scale(1, 0.26);
    g = c.createRadialGradient(0, 0, 0, 0, 0, 430 * k);
    g.addColorStop(0, 'rgba(255,170,88,.42)');
    g.addColorStop(1, 'rgba(255,170,88,0)');
    c.fillStyle = g;
    c.fillRect(-900 * k, -900 * k, 1800 * k, 1800 * k);
    c.restore();
    g = c.createLinearGradient(0, edge - 1, 0, edge + 10 * k);
    g.addColorStop(0, 'rgba(255,190,120,.28)');
    g.addColorStop(1, 'rgba(255,190,120,0)');
    c.fillStyle = g;
    c.fillRect(0, edge, w, 10 * k);
  }

  private side(p: Profile, base: number, h0: number, h1: number, grow = 0) {
    const c = this.ctx;
    const n = 26;
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      const h = lerp(h0, h1, i / n);
      c.lineTo(-radius(p, h) - grow, -base - h);
    }
    for (let i = n; i >= 0; i--) {
      const h = lerp(h0, h1, i / n);
      c.lineTo(radius(p, h) + grow, -base - h);
    }
    const r = radius(p, h0) + grow;
    c.ellipse(0, -base - h0, r, r * ELL, 0, 0, Math.PI);
    c.closePath();
  }

  private disc(y: number, r: number, fill: string | CanvasGradient) {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(0, y, Math.max(0, r), Math.max(0, r * ELL), 0, 0, TAU);
    c.fillStyle = fill;
    c.fill();
  }

  private ring(y: number, r: number, color: string, width: number, a = 0, b = TAU) {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(0, y, r, r * ELL, 0, a, b);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  /** Напиток: тёмный в середине, янтарный у стенок, где просвечивает лампа. strength — крепость. */
  private liquid(p: Profile, base: number, level: number, strength: number, ripple: number) {
    if (level < 1.5) return;
    const c = this.ctx;
    const r = Math.max(radius(p, level), radius(p, Math.min(level, 60)));
    const rim = mix([214, 150, 84], [128, 48, 14], strength);
    const deep = mix([190, 118, 58], [30, 11, 5], strength);
    this.side(p, base, 3, level, -4);
    const g = c.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, css(rim, 0.95));
    g.addColorStop(0.16, css(mix(rim, deep, 0.78), 0.97));
    g.addColorStop(0.55, css(deep, 0.97));
    g.addColorStop(0.88, css(mix(rim, deep, 0.75), 0.96));
    g.addColorStop(1, css(mix(rim, deep, 0.25), 0.95));
    c.fillStyle = g;
    c.fill();
    const glow = c.createRadialGradient(-r * 0.5, -base - level * 0.25, 0, -r * 0.5, -base - level * 0.25, r);
    glow.addColorStop(0, `rgba(255,140,52,${0.14 * strength + 0.08})`);
    glow.addColorStop(1, 'rgba(255,140,52,0)');
    c.fillStyle = glow;
    c.fill();
    const top = radius(p, level) - 4;
    const s = c.createLinearGradient(-top, 0, top, 0);
    s.addColorStop(0, css(mix([236, 184, 118], [132, 62, 24], strength)));
    s.addColorStop(0.45, css(mix([216, 156, 92], [52, 21, 8], strength)));
    s.addColorStop(1, css(mix([200, 140, 80], [88, 38, 15], strength)));
    this.disc(-base - level, top, s);
    this.ring(-base - level, top - 1, 'rgba(255,205,140,.5)', 1.2);
    if (ripple > 0.02) {
      for (let i = 0; i < 3; i++) {
        const q = (this.t * 1.1 + i / 3) % 1;
        this.ring(-base - level, top * (0.08 + q * 0.75), `rgba(255,220,170,${(1 - q) * 0.45 * ripple})`, 1.3);
      }
    }
  }

  /** Стекло: тонкие стенки, блики слева от лампы, ободок. */
  private glass(p: Profile, base: number, top: number) {
    const c = this.ctx;
    this.side(p, base, 0, top);
    const r = 118;
    const g = c.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, 'rgba(255,232,204,.26)');
    g.addColorStop(0.09, 'rgba(255,232,204,.05)');
    g.addColorStop(0.5, 'rgba(255,232,204,.015)');
    g.addColorStop(0.92, 'rgba(255,232,204,.05)');
    g.addColorStop(1, 'rgba(255,232,204,.2)');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = 'rgba(255,230,200,.4)';
    c.lineWidth = 1.6;
    c.stroke();
    const streak = (at: number, width: number, alpha: number, a: number, b: number) => {
      c.beginPath();
      for (let i = 0; i <= 16; i++) {
        const h = lerp(top * a, top * b, i / 16);
        c.lineTo(radius(p, h) * at, -base - h);
      }
      c.strokeStyle = `rgba(255,240,218,${alpha})`;
      c.lineWidth = width;
      c.lineCap = 'round';
      c.stroke();
    };
    streak(-0.8, 7, 0.26, 0.14, 0.86);
    streak(-0.67, 2.2, 0.2, 0.2, 0.7);
    streak(0.84, 3, 0.2, 0.12, 0.8);
    this.ring(-base, radius(p, 0) - 3, 'rgba(255,220,180,.3)', 2.4, 0.15, Math.PI - 0.15);
  }

  private rim(p: Profile, base: number, top: number) {
    const r = radius(p, top);
    this.ring(-base - top, r, 'rgba(255,238,214,.72)', 2.2);
    this.ring(-base - top, r - 4, 'rgba(255,238,214,.18)', 1);
  }

  private handle(x: number, y0: number, y1: number, out: number, color: string, width: number, light: string) {
    const c = this.ctx;
    const path = () => {
      c.beginPath();
      c.moveTo(x, y0);
      c.bezierCurveTo(x + out * 1.15, y0 - 6, x + out * 1.15, y1 + 4, x, y1);
    };
    c.lineCap = 'round';
    path();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
    c.save();
    c.translate(-width * 0.18, -width * 0.18);
    path();
    c.strokeStyle = light;
    c.lineWidth = width * 0.22;
    c.stroke();
    c.restore();
  }

  /** Молотый кофе: ровная масса с крупинками, зерно не дрожит между кадрами. */
  private specks(y: number, r: number, n: number, seed0: number, depth: number, wet: number) {
    const c = this.ctx;
    let seed = seed0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const q = Math.sqrt(rnd());
      const s = 1 + rnd() * 1.9;
      const light = rnd();
      c.fillStyle = light > 0.6 ? css(mix([172, 104, 58], [122, 66, 34], wet), 0.75) : css(mix([60, 30, 14], [26, 11, 5], wet), 0.8);
      c.fillRect(Math.cos(a) * q * r, y + Math.sin(a) * q * r * ELL + rnd() * depth, s, s * 0.8);
    }
  }

  private scale(input: SceneInput) {
    const c = this.ctx;
    const w = 152;
    c.save();
    c.translate(8, 12);
    c.scale(1, 0.16);
    const sh = c.createRadialGradient(0, 0, 60, 0, 0, 220);
    sh.addColorStop(0, 'rgba(8,3,1,.85)');
    sh.addColorStop(1, 'rgba(8,3,1,0)');
    c.fillStyle = sh;
    c.fillRect(-240, -240, 480, 480);
    c.restore();
    c.beginPath();
    c.moveTo(-w + 16, -PLATE - 9);
    c.lineTo(w - 16, -PLATE - 9);
    c.lineTo(w, -PLATE + 13);
    c.lineTo(-w, -PLATE + 13);
    c.closePath();
    let g = c.createLinearGradient(-w, 0, w, 0);
    g.addColorStop(0, '#5d463a');
    g.addColorStop(0.4, '#3d2e27');
    g.addColorStop(1, '#271d19');
    c.fillStyle = g;
    c.fill();
    c.beginPath();
    c.roundRect(-w, -PLATE + 12, w * 2, 28, [2, 2, 9, 9]);
    g = c.createLinearGradient(0, -PLATE + 12, 0, 8);
    g.addColorStop(0, '#2c211c');
    g.addColorStop(1, '#120c0a');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = 'rgba(255,214,168,.28)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-w + 1, -PLATE + 12.5);
    c.lineTo(w - 1, -PLATE + 12.5);
    c.stroke();
    const beans = this.setup < 3.75;
    const grams = beans ? input.dose * this.grounds() : this.poured;
    const text = `${grams.toLocaleString('ru-RU', { minimumFractionDigits: beans ? 1 : 0, maximumFractionDigits: beans ? 1 : 0 })} г`;
    c.font = '600 19px "Inter Variable", system-ui, sans-serif';
    c.textBaseline = 'middle';
    c.textAlign = 'right';
    c.fillStyle = '#ffc37d';
    c.fillText(text, w - 14, -5);
    c.textAlign = 'left';
    const s = Math.floor(input.seconds);
    c.fillStyle = 'rgba(255,195,125,.62)';
    c.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, -w + 14, -5);
  }

  private grounds() {
    return span(this.setup, 2.1, 3.4);
  }

  private steam(x: number, y: number, power: number, wide: number) {
    if (power <= 0.01) return;
    const c = this.ctx;
    c.save();
    c.globalCompositeOperation = 'screen';
    for (let i = 0; i < 13; i++) {
      const q = (this.t * 0.17 + i * 0.077) % 1;
      const sway = Math.sin(q * 5 + this.t * 0.55 + (i % 3) * 2.1) * (6 + q * 24);
      const size = 26 + q * 74;
      c.globalAlpha = Math.sin(q * Math.PI) * 0.34 * power;
      c.drawImage(this.puff, x + sway + ((i % 3) - 1) * wide - size / 2, y - q * 190 - size * 0.8, size, size * 1.6);
    }
    c.restore();
  }

  /** Струя: сужается к низу и чуть дрожит. */
  private flow(x0: number, y0: number, x1: number, y1: number, width: number, alpha: number, tone: RGB) {
    if (alpha <= 0.02 || y1 <= y0) return;
    const c = this.ctx;
    const at = (q: number) => lerp(x0, x1, Math.sqrt(q)) + Math.sin(q * 9 - this.t * 21) * 0.9 * q;
    const half = (q: number) => width * (1 - q * 0.42) * 0.5 * (1 + Math.sin(q * 17 - this.t * 26) * 0.08);
    c.beginPath();
    for (let i = 0; i <= 18; i++) c.lineTo(at(i / 18) - half(i / 18), lerp(y0, y1, i / 18));
    for (let i = 18; i >= 0; i--) c.lineTo(at(i / 18) + half(i / 18), lerp(y0, y1, i / 18));
    c.closePath();
    c.fillStyle = css(tone, 0.72 * alpha);
    c.fill();
    c.beginPath();
    for (let i = 0; i <= 18; i++) c.lineTo(at(i / 18) - half(i / 18) * 0.35, lerp(y0, y1, i / 18));
    c.strokeStyle = `rgba(255,250,240,${0.75 * alpha})`;
    c.lineWidth = width * 0.2;
    c.stroke();
  }

  private spout() {
    const top = this.kind === 'cone' ? 470 : this.kind === 'press' ? 374 : 304;
    const q = this.kettle;
    const up = smooth(q / 0.72);
    const over = smooth((q - 0.3) / 0.6);
    const circle = this.stream;
    return {
      x: lerp(158, 12, over) + Math.cos(this.t * 2.3) * 17 * circle,
      y: lerp(-150, -top, up) + Math.sin(this.t * 2.3) * 3 * circle,
      tilt: -0.44 * smooth((q - 0.68) / 0.32),
    };
  }

  private drawKettle() {
    const c = this.ctx;
    const { x, y, tilt } = this.spout();
    const resting = 1 - smooth(this.kettle / 0.3);
    if (resting > 0) {
      c.save();
      c.translate(332, 6);
      c.scale(1, 0.16);
      const sh = c.createRadialGradient(0, 0, 30, 0, 0, 125);
      sh.addColorStop(0, `rgba(8,3,1,${0.8 * resting})`);
      sh.addColorStop(1, 'rgba(8,3,1,0)');
      c.fillStyle = sh;
      c.fillRect(-130, -130, 260, 260);
      c.restore();
    }
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    const neck = () => {
      c.beginPath();
      c.moveTo(114, 122);
      c.bezierCurveTo(52, 122, 74, -20, 32, -22);
      c.bezierCurveTo(16, -22, 8, -12, 2, 1);
    };
    c.lineJoin = 'round';
    c.lineCap = 'butt';
    neck();
    c.strokeStyle = '#211815';
    c.lineWidth = 14;
    c.stroke();
    neck();
    c.strokeStyle = '#4d3b33';
    c.lineWidth = 7;
    c.stroke();
    c.save();
    c.translate(-3, -1);
    neck();
    c.strokeStyle = 'rgba(255,206,150,.62)';
    c.lineWidth = 1.8;
    c.stroke();
    c.restore();
    // ручка из бордовой керамики, как кружка на столе
    c.lineCap = 'round';
    const grip = () => {
      c.beginPath();
      c.moveTo(232, 14);
      c.bezierCurveTo(262, -12, 306, 0, 304, 44);
      c.bezierCurveTo(303, 78, 296, 96, 290, 118);
    };
    grip();
    c.strokeStyle = '#4b130f';
    c.lineWidth = 17;
    c.stroke();
    c.save();
    c.translate(-3, -3);
    grip();
    c.strokeStyle = '#a13a2a';
    c.lineWidth = 5;
    c.stroke();
    c.restore();
    c.beginPath();
    c.moveTo(126, 4);
    c.lineTo(226, 4);
    c.quadraticCurveTo(232, 5, 234, 14);
    c.lineTo(254, 138);
    c.quadraticCurveTo(255, 150, 243, 150);
    c.lineTo(109, 150);
    c.quadraticCurveTo(97, 150, 98, 138);
    c.lineTo(118, 14);
    c.quadraticCurveTo(120, 5, 126, 4);
    c.closePath();
    const g = c.createLinearGradient(98, 0, 254, 0);
    g.addColorStop(0, '#6f564a');
    g.addColorStop(0.13, '#a98872');
    g.addColorStop(0.24, '#4c3a32');
    g.addColorStop(0.6, '#2a1f1b');
    g.addColorStop(0.92, '#17100e');
    g.addColorStop(1, '#4e3629');
    c.fillStyle = g;
    c.fill();
    c.fillStyle = 'rgba(255,196,130,.2)';
    c.fillRect(102, 143, 150, 2);
    c.beginPath();
    c.ellipse(176, 4, 50, 7, 0, 0, TAU);
    c.fillStyle = '#3d2e27';
    c.fill();
    c.strokeStyle = 'rgba(255,214,168,.45)';
    c.lineWidth = 1.2;
    c.stroke();
    c.beginPath();
    c.roundRect(170, -10, 12, 13, 3);
    c.fillStyle = '#2a1f1b';
    c.fill();
    c.beginPath();
    c.ellipse(176, -16, 14, 9, 0, 0, TAU);
    c.fillStyle = '#7a2a1f';
    c.fill();
    c.beginPath();
    c.ellipse(171, -19, 5, 2.6, -0.3, 0, TAU);
    c.fillStyle = 'rgba(255,200,160,.5)';
    c.fill();
    c.restore();
    this.steam(x + 4, y - 6, 0.5 * (1 - this.stream), 3);
  }

  /** Совок с кофе и летящие крупинки. */
  private drawScoop(mouth: number, surface: number) {
    const u = this.setup;
    const show = span(u, 1.55, 2.05) * (1 - span(u, 3.45, 3.95));
    if (show <= 0) return;
    const c = this.ctx;
    const x = lerp(-250, -34, show);
    const y = -mouth - lerp(120, 66, show);
    const pour = span(u, 1.95, 2.25) * (1 - span(u, 3.3, 3.5));
    if (pour > 0) {
      for (let i = 0; i < 64; i++) {
        const q = (this.t * 1.9 + i * 0.618) % 1;
        const spread = ((i * 37) % 23) - 11;
        c.globalAlpha = pour;
        c.fillStyle = i % 3 ? '#5a2f18' : '#a4683c';
        c.fillRect(x + 32 + q * 10 + spread * (0.25 + q * 0.75), lerp(y + 8, -surface, q * q), 2.6, 3.4);
      }
      c.globalAlpha = 1;
    }
    c.save();
    c.globalAlpha = show;
    c.translate(x, y);
    c.rotate(lerp(-0.12, 0.42, pour));
    c.beginPath();
    c.roundRect(-196, -7, 150, 11, 5);
    c.fillStyle = '#7a2a1f';
    c.fill();
    c.fillStyle = 'rgba(255,190,150,.4)';
    c.fillRect(-190, -5, 138, 2);
    if (this.grounds() < 0.96) {
      c.beginPath();
      c.ellipse(-8, -14, 34, 9, 0, Math.PI, TAU);
      c.fillStyle = '#4a2713';
      c.fill();
    }
    c.beginPath();
    c.moveTo(-48, -15);
    c.lineTo(36, -15);
    c.quadraticCurveTo(26, 26, -6, 27);
    c.quadraticCurveTo(-42, 26, -48, -15);
    const g = c.createLinearGradient(-48, 0, 36, 0);
    g.addColorStop(0, '#e2c4a4');
    g.addColorStop(0.35, '#8d705c');
    g.addColorStop(1, '#453329');
    c.fillStyle = g;
    c.fill();
    c.restore();
  }

  private drawSpoon(surface: number, r: number) {
    if (this.spoon <= 0) return;
    const c = this.ctx;
    const e = smooth(this.spoon);
    const a = this.t * 3.4;
    c.save();
    c.globalAlpha = e;
    c.translate(Math.cos(a) * r * 0.42, -surface + 4 + Math.sin(a) * r * 0.05 - (1 - e) * 120);
    c.rotate(0.42 + Math.cos(a) * 0.05);
    const g = c.createLinearGradient(-6, 0, 6, 0);
    g.addColorStop(0, '#f3dcc0');
    g.addColorStop(0.5, '#a88a72');
    g.addColorStop(1, '#584236');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-3, 0);
    c.lineTo(-5, -196);
    c.quadraticCurveTo(0, -210, 5, -196);
    c.lineTo(3, 0);
    c.fill();
    c.restore();
  }

  private crust(y: number, r: number, thick: number, seed: number, alpha: number) {
    if (alpha <= 0.01 || thick <= 0.5) return;
    const c = this.ctx;
    c.save();
    c.globalAlpha = alpha;
    c.beginPath();
    c.ellipse(0, y, r, r * ELL, 0, Math.PI, TAU);
    c.lineTo(r, y + thick);
    c.ellipse(0, y + thick, r, r * ELL, 0, 0, Math.PI);
    c.closePath();
    const g = c.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, '#8a5230');
    g.addColorStop(0.3, '#4f2914');
    g.addColorStop(1, '#2e1609');
    c.fillStyle = g;
    c.fill();
    this.disc(y, r, '#6b3b1f');
    this.specks(y, r * 0.95, 150, seed, 0, 0.35);
    c.restore();
  }

  private drawCone(input: SceneInput) {
    const c = this.ctx;
    const u = this.setup;
    const cup = this.finalLevel(input.water, 132);
    const level = (this.out / Math.max(1, input.water - input.dose * 2)) * cup;
    this.handle(96, -PLATE - 152, -PLATE - 54, 62, 'rgba(255,232,204,.2)', 13, 'rgba(255,244,226,.65)');
    this.ring(-PLATE - 212, radius(SERVER, 212), 'rgba(255,238,214,.4)', 1.6, Math.PI, TAU);
    this.liquid(SERVER, PLATE, level, 0.55 + 0.45 * clamp(level / 60), this.drip);

    const fall = CONE_BASE - PLATE - level - 6;
    if (this.drip > 0.02) {
      const steady = clamp((this.drip - 0.35) / 0.4);
      this.flow(0, -CONE_BASE + 4, 0, -PLATE - level, 5, steady, [120, 52, 18]);
      for (let i = 0; i < 2; i++) {
        const q = (this.t * 1.7 + i * 0.5) % 1;
        c.beginPath();
        c.ellipse(i ? 3 : -2, -CONE_BASE + 6 + q * q * fall, 2.8, 4.6, 0, 0, TAU);
        c.fillStyle = `rgba(148,70,26,${(1 - steady) * clamp(this.drip * 5)})`;
        c.fill();
      }
    }
    this.glass(SERVER, PLATE, 212);
    this.rim(SERVER, PLATE, 212);

    // воронка: опускается в начале, уходит вверх в конце
    const drop = span(u, 0.1, 1);
    const away = smooth(this.finish);
    if (drop > 0 && away < 1) {
      c.save();
      c.globalAlpha = drop * (1 - away);
      c.translate(0, -(1 - drop) * 170 - away * 170);
      this.handle(58, -CONE_BASE - 92, -CONE_BASE - 16, 78, '#4b130f', 14, '#b04a36');
      const paper = span(u, 0.95, 1.7);
      if (paper > 0) {
        c.save();
        c.translate(0, -(1 - paper) * 120);
        c.globalAlpha *= paper;
        this.disc(-CONE_BASE - 152, 132, 'rgba(214,190,158,.55)');
        this.ring(-CONE_BASE - 152, 132, 'rgba(255,246,228,.9)', 1.8, Math.PI, TAU);
        c.restore();
      }
      const bed = this.grounds() * (44 + input.dose * 0.9);
      const wet = clamp(this.poured / (input.dose * 2));
      const held = Math.max(0, this.poured - this.out - input.dose * 2 * wet);
      const water = clamp(held / Math.max(60, input.water * 0.34)) * 56;
      const surface = bed + wet * 7 + water;
      if (bed > 1) {
        if (water > 1) {
          this.side(CONE, CONE_BASE, bed * 0.8, surface, -3);
          const g = c.createLinearGradient(0, -CONE_BASE - surface, 0, -CONE_BASE - bed * 0.8);
          g.addColorStop(0, '#9a5a2c');
          g.addColorStop(1, '#4a200c');
          c.fillStyle = g;
          c.fill();
        }
        this.side(CONE, CONE_BASE, 6, bed + wet * 7, -3);
        c.fillStyle = css(mix([92, 50, 26], [44, 19, 9], wet));
        c.fill();
        c.save();
        c.clip();
        let seed = 91;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 190; i++) {
          const h = rnd() * (bed + 7);
          c.fillStyle = rnd() > 0.55 ? css(mix([170, 104, 60], [104, 54, 28], wet), 0.6) : 'rgba(20,8,3,.5)';
          c.fillRect((rnd() * 2 - 1) * radius(CONE, h), -CONE_BASE - h, 2.2, 1.8);
        }
        c.restore();
        const r = radius(CONE, surface) - 3;
        this.disc(-CONE_BASE - surface, r, water > 1 ? '#a86a38' : css(mix([116, 66, 36], [62, 29, 14], wet)));
        this.specks(-CONE_BASE - surface, r * 0.94, water > 1 ? 60 : 120, 17, 0, wet);
        if (this.stream > 0) for (let i = 0; i < 3; i++) {
          const q = (this.t * 1.4 + i / 3) % 1;
          this.ring(-CONE_BASE - surface, r * (0.1 + q * 0.8), `rgba(255,228,184,${(1 - q) * 0.6 * this.stream})`, 1.6);
        }
      }
      const tip = this.spout();
      this.flow(tip.x, tip.y, tip.x - 8, -CONE_BASE - surface, 7, this.stream, [214, 226, 232]);
      if (paper > 0) {
        c.save();
        c.translate(0, -(1 - paper) * 120);
        c.globalAlpha *= paper;
        const soak = clamp(surface / 150);
        this.side([[0, 19], [152, 132]], CONE_BASE, 3, 152, -2);
        const g = c.createLinearGradient(-130, 0, 130, 0);
        g.addColorStop(0, 'rgba(255,222,180,.4)');
        g.addColorStop(0.3, 'rgba(230,180,130,.13)');
        g.addColorStop(1, 'rgba(170,120,80,.26)');
        c.fillStyle = g;
        c.fill();
        const up = c.createLinearGradient(0, -CONE_BASE - 152, 0, -CONE_BASE);
        up.addColorStop(0, 'rgba(255,240,216,.62)');
        up.addColorStop(clamp(1 - soak - 0.06, 0.01, 0.98), 'rgba(255,236,208,.5)');
        up.addColorStop(clamp(1 - soak, 0.02, 0.99), 'rgba(255,240,216,0)');
        up.addColorStop(1, 'rgba(255,240,216,0)');
        c.fillStyle = up;
        c.fill();
        this.ring(-CONE_BASE - 152, 132, 'rgba(255,248,232,.95)', 2, 0, Math.PI);
        c.beginPath();
        c.moveTo(86, -CONE_BASE - 141);
        c.lineTo(13, -CONE_BASE - 4);
        c.strokeStyle = 'rgba(150,112,78,.35)';
        c.lineWidth = 1.4;
        c.stroke();
        c.restore();
      }
      // спиральные рёбра на стекле
      c.lineWidth = 2;
      for (let i = -3; i <= 3; i++) {
        c.beginPath();
        for (let j = 0; j <= 14; j++) {
          const h = lerp(24, 128, j / 14);
          const a = i * 0.42 + (j / 14) * 0.5;
          c.lineTo(Math.sin(clamp(a, -1.5, 1.5)) * radius(CONE, h), -CONE_BASE - h + Math.cos(a) * radius(CONE, h) * ELL);
        }
        c.strokeStyle = 'rgba(255,244,224,.17)';
        c.stroke();
      }
      this.glass(CONE, CONE_BASE, 138);
      this.ring(-CONE_BASE - 138, 122, 'rgba(255,240,216,.6)', 2, 0, Math.PI);
      // бордовое основание
      c.beginPath();
      c.moveTo(-38, -CONE_BASE - 30);
      c.ellipse(0, -CONE_BASE - 30, 38, 5, 0, Math.PI, 0, true);
      c.lineTo(34, -CONE_BASE - 4);
      c.lineTo(86, -CONE_BASE + 1);
      c.quadraticCurveTo(88, -CONE_BASE + 11, 0, -CONE_BASE + 14);
      c.quadraticCurveTo(-88, -CONE_BASE + 11, -86, -CONE_BASE + 1);
      c.lineTo(-34, -CONE_BASE - 4);
      c.closePath();
      const g = c.createLinearGradient(-86, 0, 86, 0);
      g.addColorStop(0, '#c25a40');
      g.addColorStop(0.24, '#8d2f22');
      g.addColorStop(0.7, '#571812');
      g.addColorStop(1, '#360d0a');
      c.fillStyle = g;
      c.fill();
      c.beginPath();
      c.moveTo(-76, -CONE_BASE + 1);
      c.quadraticCurveTo(-30, -CONE_BASE - 1, -20, -CONE_BASE - 2);
      c.strokeStyle = 'rgba(255,206,170,.6)';
      c.lineWidth = 2;
      c.stroke();
      c.restore();
      this.drawScoop(CONE_BASE + 152, CONE_BASE + bed);
      this.steam(0, -CONE_BASE - 150, 0.9 * wet * (1 - away), 24);
    }
    this.steam(0, -PLATE - 206, away, 18);
  }

  private finalLevel(water: number, max: number) {
    return max * (0.42 + (0.58 * (water - 150)) / 350);
  }

  private drawPress(input: SceneInput) {
    const c = this.ctx;
    const drop = span(this.setup, 0.1, 1);
    c.save();
    c.globalAlpha = drop;
    c.translate(0, -(1 - drop) * 150);
    const full = this.finalLevel(input.water, 206);
    const wet = clamp(this.poured / input.water);
    const level = wet * full;
    const s = input.seconds;
    const strength = clamp(0.25 + s / 110) * clamp(wet * 3);
    const bed = this.grounds() * (12 + input.dose * 0.55);
    this.handle(94, -PLATE - 222, -PLATE - 48, 84, '#4b130f', 17, '#b04a36');
    this.ring(-PLATE - 262, 96, 'rgba(255,238,214,.4)', 1.6, Math.PI, TAU);
    this.liquid(PRESS, PLATE, level, strength, this.stream);
    const down = smooth(this.finish);
    const lid = smooth(this.lid);
    const mesh = PLATE + lerp(232, bed + 5, down);
    // гуща: сначала корочка сверху, после ложки оседает, поршень прижимает остаток ко дну
    const float = clamp(wet * 2.5);
    const top = PLATE + level;
    const y = lerp(PLATE + bed, Math.max(top, PLATE + bed), float);
    const sunk = this.stirred * 0.62;
    if (bed > 1) {
      const crustTop = Math.min(y, mesh - 4);
      this.crust(-crustTop, 90, (bed - 2) * (1 - sunk), 23, 1);
      if (sunk > 0) this.crust(-PLATE - bed * lerp(sunk, 1, down), 88, bed * lerp(sunk, 1, down) - 3, 57, 1);
      if (down > 0.02 && level > 0) {
        // над сеткой чистый кофе
        c.save();
        c.beginPath();
        c.rect(-120, -PLATE - 262, 240, 262 + PLATE - mesh);
        c.clip();
        this.liquid(PRESS, PLATE, level, 1, 0);
        c.restore();
      }
    }
    if (this.stream > 0) {
      const tip = this.spout();
      this.flow(tip.x, tip.y, tip.x - 8, -Math.max(top, PLATE + bed), 7, this.stream, [214, 226, 232]);
    }
    this.drawSpoon(top, 90);
    if (lid > 0) {
      c.save();
      c.globalAlpha *= lid;
      c.translate(0, -(1 - lid) * 150);
      const rod = PLATE + 262 + lerp(236, 236 - (232 - bed - 5), down);
      c.fillStyle = '#c9ab8e';
      c.fillRect(-3, -rod, 6, rod - mesh);
      c.fillStyle = 'rgba(60,34,20,.6)';
      c.fillRect(1, -rod, 2, rod - mesh);
      this.disc(-mesh + 7, 91, '#6d5344');
      this.disc(-mesh, 91, '#b89a80');
      this.ring(-mesh, 91, 'rgba(255,232,204,.8)', 1.6);
      this.ring(-mesh, 60, 'rgba(70,44,30,.5)', 1.2);
      this.ring(-mesh, 30, 'rgba(70,44,30,.5)', 1.2);
      c.beginPath();
      c.ellipse(0, -rod - 9, 19, 16, 0, 0, TAU);
      const kg = c.createRadialGradient(-7, -rod - 15, 1, 0, -rod - 9, 20);
      kg.addColorStop(0, '#d06a4e');
      kg.addColorStop(0.5, '#7a2a1f');
      kg.addColorStop(1, '#3f100c');
      c.fillStyle = kg;
      c.fill();
      c.restore();
    }
    this.glass(PRESS, PLATE, 262);
    this.rim(PRESS, PLATE, 262);
    // стальная рамка
    const steel = c.createLinearGradient(-100, 0, 100, 0);
    steel.addColorStop(0, '#e9cdb0');
    steel.addColorStop(0.2, '#8a6d5a');
    steel.addColorStop(0.7, '#40302a');
    steel.addColorStop(1, '#8a6a55');
    const band = (h: number, w: number) => {
      c.beginPath();
      c.ellipse(0, -PLATE - h, 98, 98 * ELL, 0, 0, Math.PI);
      c.ellipse(0, -PLATE - h - w, 98, 98 * ELL, 0, Math.PI, 0, true);
      c.closePath();
      c.fillStyle = steel;
      c.fill();
    };
    band(2, 15);
    band(222, 9);
    if (lid > 0) {
      c.save();
      c.globalAlpha *= lid;
      c.translate(0, -(1 - lid) * 150);
      c.beginPath();
      c.moveTo(-101, -PLATE - 256);
      c.ellipse(0, -PLATE - 256, 101, 101 * ELL, 0, Math.PI, 0, true);
      c.lineTo(101, -PLATE - 268);
      c.bezierCurveTo(92, -PLATE - 292, 44, -PLATE - 298, 12, -PLATE - 300);
      c.lineTo(-12, -PLATE - 300);
      c.bezierCurveTo(-44, -PLATE - 298, -92, -PLATE - 292, -101, -PLATE - 268);
      c.closePath();
      c.fillStyle = steel;
      c.fill();
      c.restore();
    }
    c.restore();
    this.drawScoop(PLATE + 262, PLATE + bed);
    this.steam(0, -PLATE - 262, 0.9 * clamp(wet * 1.6) * (1 - lid), 26);
    this.steam(74, -PLATE - 268, 0.4 * wet * lid, 4);
  }

  private drawCup(input: SceneInput) {
    const c = this.ctx;
    const drop = span(this.setup, 0.1, 1);
    c.save();
    c.globalAlpha = drop;
    c.translate(0, -(1 - drop) * 150);
    const wet = clamp(this.poured / input.water);
    const level = wet * this.finalLevel(input.water, 166);
    const bed = this.grounds() * (9 + input.dose * 0.45);
    const strength = clamp(0.25 + input.seconds / 140) * clamp(wet * 3);
    this.handle(106, -PLATE - 158, -PLATE - 48, 74, 'rgba(255,232,204,.2)', 15, 'rgba(255,244,226,.65)');
    this.ring(-PLATE - 196, 120, 'rgba(255,238,214,.4)', 1.6, Math.PI, TAU);
    this.liquid(CUP, PLATE, level, strength, this.stream);
    const y = lerp(bed, Math.max(bed, level), clamp(wet * 2.5));
    const calm = this.stirred;
    if (bed > 1) {
      this.crust(-PLATE - y, radius(CUP, y) - 5, (bed - 2) * (1 - calm * 0.9), 31, 1 - calm);
      if (calm > 0) {
        // крупинки опускаются на дно
        const settle = clamp((input.seconds - 243) / 70);
        this.crust(-PLATE - 5 - bed * 0.8 * settle, 78, bed * 0.8 * settle, 57, settle);
        let seed = 41;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 46; i++) {
          const q = clamp(settle * 1.7 - rnd() * 0.7);
          const h = lerp(level - 6, 8, q);
          c.fillStyle = `rgba(196,122,70,${0.6 * calm * (1 - q)})`;
          c.fillRect((rnd() * 2 - 1) * (radius(CUP, h) - 14) + Math.sin(this.t + i) * 2, -PLATE - h, 2.6, 2.2);
        }
      }
    }
    if (this.stream > 0) {
      const tip = this.spout();
      this.flow(tip.x, tip.y, tip.x - 8, -PLATE - Math.max(level, bed), 7, this.stream, [214, 226, 232]);
    }
    this.drawSpoon(PLATE + level, 104);
    this.glass(CUP, PLATE, 196);
    this.rim(CUP, PLATE, 196);
    c.restore();
    this.drawScoop(PLATE + 196, PLATE + bed);
    this.steam(0, -PLATE - 180, clamp(wet * 1.6), 28);
  }

  private draw(input: SceneInput) {
    if (!this.w) return;
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.drawImage(this.back, 0, 0);
    const z = this.k * this.dpr;
    c.setTransform(z, 0, 0, z, this.ox * this.dpr, this.oy * this.dpr);
    // свет лампы проходит через кофе и ложится на стол
    const amber = this.kind === 'cone' ? this.out / input.water : (this.poured / input.water) * clamp(input.seconds / 60);
    if (amber > 0.01) {
      c.save();
      c.translate(96, 34);
      c.scale(1, 0.2);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 190);
      g.addColorStop(0, `rgba(255,120,30,${0.5 * clamp(amber)})`);
      g.addColorStop(1, 'rgba(255,120,30,0)');
      c.fillStyle = g;
      c.fillRect(-200, -200, 400, 400);
      c.restore();
    }
    this.scale(input);
    if (this.kind === 'cone') this.drawCone(input);
    else if (this.kind === 'press') this.drawPress(input);
    else this.drawCup(input);
    this.drawKettle();
  }
}
