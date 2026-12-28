import meta from './brewFrames.json';

/**
 * Сцена заваривания из отрендеренных кадров (scripts/brew3d, Blender Cycles).
 * Каждое действие снято отдельной серией: воронка опускается, кофе сыплется, вода прибывает, сервер наполняется.
 * Сколько воды должно быть налито, решает время рецепта, а чайник, струя и уровни догоняют его сами:
 * сцена одинаково выглядит и в реальном времени, и в быстром показе.
 * Координаты — доли квадратного кадра, y вниз.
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

const DIR = '/coffee/brew/';
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };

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

type Series = keyof typeof meta.series;
type Region = keyof typeof meta.regions;
const SERIES = meta.series as Record<Series, { region: Region; count: number }>;
/** Порядок важен: сначала грузится то, что видно первым. */
const USED: Record<BrewKind, Series[]> = {
  cone: ['drop', 'filt', 'dose', 'wet', 'srv', 'ket', 'drip', 'lift'],
  press: ['pdose', 'pfill', 'psteep', 'ket', 'plid', 'pstir', 'plod', 'plunge'],
  cup: ['cdose', 'cfill', 'csteep', 'ket', 'cstir', 'csettle'],
};
const file = (series: string, i: number) => `${series}${String(i).padStart(2, '0')}`;
type P = readonly number[];
const at = (p: P) => ({ x: p[0]!, y: p[1]! });

/** Кадры одного способа. Пока серия не догрузилась, берётся ближайший готовый кадр. */
class Frames {
  private ready = new Map<string, ImageBitmap>();
  private dead = false;

  constructor(kind: BrewKind, private changed: () => void) {
    // при экономии трафика — каждый третий кадр серии
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const queue = [`plate-${kind}`, 'idle'];
    for (const step of saving ? [3] : [4, 2, 1]) {
      for (const name of USED[kind]) {
        const { count } = SERIES[name];
        for (let i = 0; i < count; i++) {
          const f = file(name, i);
          if ((i % step === 0 || i === count - 1) && !queue.includes(f)) queue.push(f);
        }
      }
    }
    const worker = async () => {
      for (let name = queue.shift(); name && !this.dead; name = queue.shift()) await this.load(name);
    };
    void Promise.all(Array.from({ length: 6 }, worker));
  }

  private async load(name: string) {
    try {
      const answer = await fetch(`${DIR}${name}.webp`);
      if (!answer.ok) return;
      const bitmap = await createImageBitmap(await answer.blob());
      if (this.dead) { bitmap.close(); return; }
      this.ready.set(name, bitmap);
      this.changed();
    } catch {
      // кадр не дошёл: вместо него останется соседний
    }
  }

  get(name: string) { return this.ready.get(name); }

  near(series: Series, i: number): ImageBitmap | undefined {
    const { count } = SERIES[series];
    for (let d = 0; d < count; d++) {
      const hit = this.ready.get(file(series, i - d)) ?? this.ready.get(file(series, i + d));
      if (hit) return hit;
    }
    return undefined;
  }

  dispose() {
    this.dead = true;
    for (const bitmap of this.ready.values()) bitmap.close();
    this.ready.clear();
  }
}

export class BrewScene {
  private ctx: CanvasRenderingContext2D;
  private puff = document.createElement('canvas');
  private frames: Frames;
  private last: SceneInput | null = null;
  /** Сторона кадра в пикселях холста и его левый верхний угол. */
  private size = 0;
  private ox = 0;
  private oy = 0;
  private t = 0;
  /** Секунды сборки: сосуд, фильтр, кофе. */
  private setup = 0;
  private kettle = 0;
  private stream = 0;
  private poured = 0;
  private out = 0;
  private drip = 0;
  private lid = 0;
  /** Ход ложки: 0 — не мешали, 1 — вынули. */
  private stir = 0;
  private finish = 0;

  constructor(private canvas: HTMLCanvasElement, private kind: BrewKind) {
    this.ctx = canvas.getContext('2d')!;
    this.frames = new Frames(kind, () => { if (this.last) this.draw(this.last); });
    this.puff.width = this.puff.height = 64;
    const c = this.puff.getContext('2d')!;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,236,212,.5)');
    g.addColorStop(0.5, 'rgba(255,236,212,.16)');
    g.addColorStop(1, 'rgba(255,236,212,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  }

  dispose() { this.last = null; this.frames.dispose(); }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    const { x0, x1, y0, y1 } = meta.safe;
    // кадр закрывает холст, но важная часть (весы, пакет, чайник) остаётся целой
    this.size = Math.min(Math.max(this.canvas.width, this.canvas.height), this.canvas.width / (x1 - x0), this.canvas.height / (y1 - y0));
    const place = (free: number, a: number, b: number) => (free >= 0 ? free / 2 : clamp(free / 2 + (0.5 - (a + b) / 2) * this.size, free, 0));
    this.ox = Math.round(place(this.canvas.width - this.size, x0, x1));
    this.oy = Math.round(place(this.canvas.height - this.size, y0, y1));
  }

  /** Собрать сцену заново: воронка снова опускается, кофе снова сыплется. */
  restart() {
    this.setup = this.kettle = this.stream = this.poured = this.out = this.lid = this.stir = this.finish = 0;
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
    this.stir = goal.stir;
    this.finish = goal.finish;
    this.drip = 0;
    this.draw(input);
  }

  step(dt: number, input: SceneInput) {
    this.t += dt;
    this.setup += dt * (input.started && this.setup < 4 ? 2.4 : 1);
    const target = pouredAt(this.kind, input.seconds, input.water, input.dose);
    const soon = pouredAt(this.kind, input.seconds + input.speed * 0.9, input.water, input.dose);
    const want = this.setup > 4 && input.started && soon > this.poured + 0.4;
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
    // мешаем, когда крышка снята; закрываем, когда ложка вынута
    const stirring = goal.stir > 0 && this.stir < 1;
    this.lid = go(this.lid, stirring || this.kettle > 0.3 ? 0 : goal.lid, input.speed > 1 ? 0.45 : 0.9);
    if (goal.stir === 0) this.stir = 0;
    else if (this.lid === 0) this.stir = go(this.stir, 1, input.speed > 1 ? 1.3 : 4.5);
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
    if (this.kind === 'cone') return { lid: 0, stir: 0, finish: s >= 180 ? 1 : 0 };
    if (this.kind === 'press') return { lid: started && ((s > 30 && s < 210) || s >= 225) ? 1 : 0, stir: s >= 210 ? 1 : 0, finish: s >= 240 ? 1 : 0 };
    return { lid: 0, stir: s >= 240 ? 1 : 0, finish: s >= 360 ? 1 : 0 };
  }

  /* ---------- кадры ---------- */

  private blit(image: ImageBitmap | undefined, region: Region | null, alpha = 1, dx = 0, dy = 0) {
    if (!image || alpha <= 0) return;
    const [x0, y0, x1, y1] = region ? (meta.regions[region] as [number, number, number, number]) : [0, 0, 1, 1];
    this.ctx.globalAlpha = Math.min(1, alpha);
    this.ctx.drawImage(image, x0 + dx, y0 + dy, x1 - x0, y1 - y0);
    this.ctx.globalAlpha = 1;
  }

  /** Участок пустой пластины поверх серии. */
  private cut(region: Region, alpha: number) {
    const plate = this.frames.get(`plate-${this.kind}`);
    if (!plate || alpha <= 0) return;
    const [x0, y0, x1, y1] = meta.regions[region] as [number, number, number, number];
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(plate, x0 * plate.width, y0 * plate.height, (x1 - x0) * plate.width, (y1 - y0) * plate.height, x0, y0, x1 - x0, y1 - y0);
    this.ctx.globalAlpha = 1;
  }

  /** Кадр серии с дробным номером: соседние кадры переходят друг в друга. */
  private play(name: Series, position: number, alpha = 1) {
    const { region, count } = SERIES[name];
    const p = clamp(position, 0, count - 1);
    const i = Math.floor(p);
    const a = this.frames.near(name, i);
    this.blit(a, region, alpha);
    const b = p > i ? this.frames.near(name, i + 1) : undefined;
    if (b !== a) this.blit(b, region, alpha * (p - i));
  }

  /** Движение, разложенное на серию: k от 0 до 1. Соседние кадры не смешиваются, иначе предмет двоится. */
  private move(name: Series, k: number) {
    if (k > 0) this.play(name, Math.round(k * (SERIES[name].count - 1)), clamp(k * 12));
  }

  private drawCone(input: SceneInput) {
    const s = this.setup;
    const placed = clamp((s - 1) / 0.2);
    if (placed > 0) {
      const i = clamp(this.out / 20, 0, SERIES.srv.count - 1);
      this.play('srv', i, placed);
      if (this.drip > 0.02 && !this.finish) this.play('drip', i, this.drip);
    }
    if (this.finish > 0) {
      this.play('wet', SERIES.wet.count - 1);
      this.move('lift', this.finish);
      // воронку уносят из кадра: под ней пустая пластина
      this.cut('top', smooth((this.finish - 0.62) / 0.38));
      return;
    }
    if (this.poured <= 0) {
      if (s < 1.25) this.move('drop', clamp((s - 0.1) / 0.9));
      else if (s < 2.3) { this.play('drop', 99); this.move('filt', clamp((s - 1.25) / 0.9)); }
      else { this.play('filt', 99); this.move('dose', clamp((s - 2.3) / 1.6)); }
      if (s > 3.9) this.play('wet', 0, clamp((s - 3.9) / 0.3));
      return;
    }
    // 0–5 — кофе намокает и вспухает, 6–14 — вода прибывает, 15 — вода ушла
    const bloom = clamp(this.poured / (input.dose * 2));
    const standing = clamp((this.poured - this.out - input.dose * 2) / (input.water * 0.42));
    this.play('wet', bloom * 5 + Math.sqrt(standing) * 9);
    const dry = clamp((input.seconds - 140) / 30) * clamp(1 - standing * 12);
    if (dry > 0) this.play('wet', SERIES.wet.count - 1, dry);
  }

  private drawPress(input: SceneInput) {
    if (this.setup < 4 && this.poured <= 0) { this.move('pdose', clamp((this.setup - 0.6) / 2.4)); return; }
    const wet = clamp(this.poured / input.water);
    if (wet < 1) {
      this.play('pdose', 99);
      this.move('pfill', wet);
      return;
    }
    if (this.finish > 0) { this.play('plod', 99); this.move('plunge', this.finish); return; }
    if (this.stir > 0) {
      this.play('pstir', Math.round(this.stir * (SERIES.pstir.count - 1)));
      if (this.stir === 1) this.move('plod', this.lid);
      return;
    }
    // настой темнеет
    const dark = clamp((input.seconds - 22) / 150) * 3;
    this.play('pfill', 99);
    if (dark > 0) this.play('psteep', dark - 1, clamp(dark));
    if (this.lid > 0) this.play('plid', Math.round(this.lid * (SERIES.plid.count - 1)), clamp(this.lid * 12) * clamp(dark * 2));
  }

  private drawCup(input: SceneInput) {
    if (this.setup < 4 && this.poured <= 0) { this.move('cdose', clamp((this.setup - 0.6) / 2.4)); return; }
    const wet = clamp(this.poured / input.water);
    if (wet < 1) {
      this.play('cdose', 99);
      this.move('cfill', wet);
      return;
    }
    if (this.stir > 0) {
      this.play('cstir', Math.round(this.stir * (SERIES.cstir.count - 1)));
      if (this.stir === 1) this.move('csettle', clamp((input.seconds - 262) / 80));
      return;
    }
    const dark = clamp((input.seconds - 22) / 180) * 3;
    this.play('cfill', 99);
    if (dark > 0) this.play('csteep', dark - 1, clamp(dark));
  }

  /** Чайник едет по снятой серии, а круги во время налива делает весь слой целиком. */
  private drawKettle() {
    const k = this.kettle;
    this.blit(this.frames.get('idle'), 'idle', 1 - clamp(k * 20));
    if (k <= 0) return;
    const e = smooth(k);
    const low = meta.unit * { cone: 0, press: 1.5, cup: 6.5 }[this.kind] * smooth((k - 0.5) * 2);
    const round = this.stream * meta.unit * { cone: 1.7, press: 1.3, cup: 1 }[this.kind];
    const dx = Math.cos(this.t * 2.6) * round;
    const dy = Math.sin(this.t * 2.6) * round * 0.34;
    if (this.stream > 0) this.drawStream(dx, dy, low);
    // без перекрёстного перехода: два силуэта чайника сразу выглядели бы призраком
    this.blit(this.frames.near('ket', Math.round(e * (SERIES.ket.count - 1))), 'ket', clamp(k * 20), dx, dy + low);
  }

  private drawStream(dx: number, dy: number, low: number) {
    const c = this.ctx;
    const wet = clamp(this.poured / 60);
    const land = this.kind === 'cone' ? meta.slurry[1]! + dy : lerp(meta[this.kind][0]![1]!, meta[this.kind][1]![1]!, wet === 0 ? 0 : clamp(this.poured / (this.last?.water ?? 1))) + dy;
    c.save();
    c.beginPath();
    c.rect(0, 0, 1, land);
    c.clip();
    if (this.kind !== 'cup') {
      // передняя кромка фильтра и рама френч-пресса закрывают струю
      const [mid, side, front] = this.kind === 'cone' ? meta.rim : meta.pressBand;
      c.beginPath();
      c.rect(0, 0, 1, mid![1]!);
      c.ellipse(mid![0]!, mid![1]!, side![0]! - mid![0]!, front![1]! - mid![1]!, 0, 0, Math.PI);
      if (this.kind === 'press') c.rect(0, meta.pressBandEnd, 1, 1);
      c.clip();
    }
    // вода: тело почти прозрачное, светлые кромки и бегущий блик
    const u = meta.unit;
    const [x0, y0] = [meta.tip[0]! + dx, meta.tip[1]! + dy + low];
    const width = (y: number) => u * lerp(0.2, 0.12, clamp((y - y0) / (u * 12)));
    const mid = (y: number) => x0 - u * 0.75 * Math.sqrt(clamp((y - y0) / (u * 20))) + Math.sin(y / u * 1.7 - this.t * 26) * u * 0.018 * clamp((y - y0) / (u * 8));
    const line = (shift: number, thick: number, color: string) => {
      c.beginPath();
      for (let y = y0; y <= land + u; y += u * 0.35) c.lineTo(mid(y) + shift * width(y), y);
      c.lineWidth = u * thick;
      c.strokeStyle = color;
      c.stroke();
    };
    c.lineCap = 'round';
    c.globalAlpha = this.stream;
    line(0, 0.36, 'rgba(196,176,158,.34)');
    line(-0.8, 0.09, 'rgba(255,244,230,.72)');
    line(0.8, 0.07, 'rgba(255,226,196,.5)');
    c.setLineDash([u * 1.1, u * 0.8]);
    c.lineDashOffset = -this.t * u * 60;
    line(0.1, 0.07, 'rgba(255,250,242,.6)');
    c.restore();
  }

  /** Табло на стекле весов: время и граммы, лежит в плоскости платформы. */
  private drawDisplay(input: SceneInput) {
    const [a, b, d] = meta.display.map(at) as [ReturnType<typeof at>, ReturnType<typeof at>, ReturnType<typeof at>];
    const c = this.ctx;
    const W = 132;
    const H = 15;
    c.save();
    c.transform((b.x - a.x) / W, (b.y - a.y) / W, (a.x - d.x) / H, (a.y - d.y) / H, d.x, d.y);
    // экран темнее стекла: блик лампы не съедает цифры
    c.fillStyle = 'rgba(12,10,9,.82)';
    c.beginPath();
    c.roundRect(0, 0, W, H, 3);
    c.fill();
    c.font = '600 13px Inter, system-ui, sans-serif';
    c.textBaseline = 'middle';
    c.fillStyle = 'rgba(255,240,222,.9)';
    c.shadowColor = 'rgba(255,214,168,.55)';
    c.shadowBlur = 6;
    const s = Math.floor(input.seconds);
    c.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 4, H / 2);
    c.textAlign = 'right';
    c.fillText(`${this.poured.toFixed(1).replace('.', ',')} г`, W - 5, H / 2);
    c.restore();
  }

  private steam(p: P, power: number, wide: number) {
    if (power <= 0.02) return;
    const c = this.ctx;
    const u = meta.unit;
    c.globalCompositeOperation = 'screen';
    for (let i = 0; i < 9; i++) {
      const k = (this.t * 0.16 + i / 9) % 1;
      const r = u * lerp(1.4, 5.5, k);
      const x = p[0]! + Math.sin(i * 2.4 + this.t * 0.5 + k * 3) * u * lerp(0.3, wide, k) - r;
      c.globalAlpha = power * 0.2 * Math.sin(k * Math.PI);
      c.drawImage(this.puff, x, p[1]! - k * u * 14 - r, r * 2, r * 2);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  private draw(input: SceneInput) {
    this.last = input;
    if (!this.size) return;
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#15100d';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const plate = this.frames.get(`plate-${this.kind}`);
    if (!plate) return;
    c.setTransform(this.size, 0, 0, this.size, this.ox, this.oy);
    c.imageSmoothingQuality = 'high';
    this.blit(plate, null);
    const wet = clamp(this.poured / 80);
    if (this.kind === 'cone') this.drawCone(input);
    else if (this.kind === 'press') this.drawPress(input);
    else this.drawCup(input);
    this.drawDisplay(input);
    this.drawKettle();
    if (this.kind === 'cone') {
      this.steam(meta.coneTop, wet * (1 - this.finish), 2.6);
      this.steam(meta.srvTop, clamp(this.out / 80) * this.finish, 1.8);
    } else this.steam(this.kind === 'press' ? meta.pressTop : meta.cupTop, wet * (1 - this.lid), 2.2);
    // стол темнеет к нижнему краю
    const g = c.createLinearGradient(0, 0.84, 0, 1);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(21,16,13,${smooth(i / 8)})`);
    c.fillStyle = g;
    c.fillRect(-1, 0.84, 3, 1);
    // края кадра уходят в фон страницы
    if (this.size < Math.max(this.canvas.width, this.canvas.height)) this.fade();
  }

  private fade() {
    const c = this.ctx;
    const side = (x0: number, y0: number, x1: number, y1: number, x: number, y: number, w: number, h: number) => {
      const g = c.createLinearGradient(x0, y0, x1, y1);
      // плавная кривая: у линейного перехода на стене видна граница
      for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(21,16,13,${1 - smooth(i / 8)})`);
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
    };
    const e = 0.1;
    if (this.ox > 0) { side(0, 0, e, 0, -0.01, -1, e, 3); side(1, 0, 1 - e, 0, 1 - e, -1, e + 0.01, 3); }
    if (this.oy > 0) { side(0, 0, 0, e * 1.8, -1, -0.01, 3, e * 1.8); side(0, 1, 0, 1 - e, -1, 1 - e, 3, e + 0.01); }
  }
}
