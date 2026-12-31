/**
 * Содержимое дисплея ноутбука — кадр деревни, точно такой же, какой покажет Phaser
 * в окне того же размера: тот же целочисленный зум, та же точка появления героя,
 * то же время суток (сумерки). Поэтому, когда камера подъезжает и экран закрывает окно,
 * 3D-кадр и живая игра совпадают, и их можно растворить друг в друге без шва.
 *
 * Фон — настоящий снимок сцены Phaser без жителей (public/landing/village-dusk.webp,
 * scripts/capture-previews.mjs); поверх рисуются спрайты героя и жителей из public/assets
 * с их анимациями и мерцание огней.
 */
const BASE = import.meta.env.BASE_URL;

export interface ScreenAssets {
  village: HTMLImageElement;
  hero: HTMLImageElement;
  villager: HTMLImageElement;
  elder: HTMLImageElement;
  cat: HTMLImageElement;
}

let loading: Promise<ScreenAssets> | null = null;

function img(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.decoding = 'async';
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error(`Не загрузилось: ${src}`));
    i.src = src;
  });
}

export function loadScreenAssets(): Promise<ScreenAssets> {
  loading ??= Promise.all([
    img(`${BASE}landing/village-dusk.webp`),
    img(`${BASE}assets/characters/hero.png`),
    img(`${BASE}assets/characters/villager.png`),
    img(`${BASE}assets/characters/elder.png`),
    img(`${BASE}assets/characters/cat.png`),
  ])
    .then(([village, hero, villager, elder, cat]) => ({ village, hero, villager, elder, cat }))
    .catch((e: unknown) => {
      loading = null; // следующая попытка загрузит заново
      console.warn(e);
      throw e;
    });
  return loading;
}

// ---------------------------------------------------------------- кадр игры

/** Размер карты деревни и точка появления героя — те же, что в src/game/world/maps.ts. */
const MAP_W = 640;
const MAP_H = 480;
const SPAWN = { x: 320, y: 264 };
/** WorldScene: cam.setFollowOffset(0, 28) — герой чуть ниже центра. */
const FOLLOW_OFFSET_Y = 28;
/** Фон камеры Phaser за краем карты. */
const CAMERA_BG = '#18101a';

export interface GameFrame {
  zoom: number;
  /** Левый верхний угол видимой области в мировых пикселях. */
  x0: number;
  y0: number;
  viewW: number;
  viewH: number;
}

/**
 * Что покажет камера Phaser в окне vw×vh сразу после появления на площади.
 * Повторяет WorldScene.applyZoom() и ограничение камеры границами карты.
 */
export function gameFrame(vw: number, vh: number): GameFrame {
  const base = Math.floor(Math.min(vw / 400, vh / 260));
  const fit = Math.floor(Math.min(vw / MAP_W, vh / MAP_H));
  const zoom = Math.max(2, Math.min(6, Math.max(base, fit)));
  const viewW = vw / zoom;
  const viewH = vh / zoom;
  const clampC = (c: number, view: number, size: number) => (size <= view ? size / 2 : Math.min(size - view / 2, Math.max(view / 2, c)));
  const cx = clampC(SPAWN.x, viewW, MAP_W);
  const cy = clampC(SPAWN.y - FOLLOW_OFFSET_Y, viewH, MAP_H);
  // камера Phaser с roundPixels округляет прокрутку до целого пикселя экрана
  const round = (v: number) => Math.round(v * zoom) / zoom;
  return { zoom, x0: round(cx - viewW / 2), y0: round(cy - viewH / 2), viewW, viewH };
}

/**
 * Как окно браузера ложится на экран ноутбука, когда камера подъехала вплотную («cover»):
 * доли ширины и высоты экрана, которые видны в окне (одна из них = 1).
 */
export function coverFractions(screenAspect: number, viewportAspect: number): { fw: number; fh: number } {
  return viewportAspect < screenAspect
    ? { fw: viewportAspect / screenAspect, fh: 1 }
    : { fw: 1, fh: screenAspect / viewportAspect };
}

const LAMPS: Array<[number, number]> = [
  [280, 144], [360, 144], [226, 186], [414, 186], [226, 274], [414, 228], [508, 104], [580, 104],
];
const WINDOWS: Array<[number, number]> = [[298, 131], [342, 131], [395, 154], [425, 154], [457, 154], [487, 154]];
const WALK = { y: 282, x0: 248, x1: 352 };

/**
 * Рисует экран ноутбука размером w×h. viewport — размер окна, в котором потом откроется игра:
 * центральная часть экрана (по coverFractions) показывает ровно её первый кадр.
 */
export function drawScreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  a: ScreenAssets | null,
  viewport: { w: number; h: number },
): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = CAMERA_BG;
  ctx.fillRect(0, 0, w, h);
  if (!a) {
    ctx.restore();
    return;
  }
  const f = gameFrame(viewport.w, viewport.h);
  const { fw, fh } = coverFractions(w / h, viewport.w / viewport.h);
  // мир, который помещается на весь экран ноутбука (видимая в окне часть — в центре)
  const worldW = f.viewW / fw;
  const worldH = f.viewH / fh;
  const wx0 = f.x0 - (worldW - f.viewW) / 2;
  const wy0 = f.y0 - (worldH - f.viewH) / 2;
  const s = w / worldW; // текселей экрана на мировой пиксель
  const toX = (x: number) => (x - wx0) * s;
  const toY = (y: number) => (y - wy0) * s;

  // фон: снимок деревни (за краем карты — цвет фона камеры)
  const sx = Math.max(0, wx0);
  const sy = Math.max(0, wy0);
  const sw = Math.min(MAP_W, wx0 + worldW) - sx;
  const sh = Math.min(MAP_H, wy0 + worldH) - sy;
  if (sw > 0 && sh > 0) ctx.drawImage(a.village, sx, sy, sw, sh, toX(sx), toY(sy), sw * s, sh * s);

  // жители и герой: кадры 24×32, ноги на строке 30 (как в Phaser)
  const sprite = (im: HTMLImageElement, frame: number, row: number, x: number, y: number, fwPx = 24, fhPx = 32, foot = 30, flip = false) => {
    const dx = toX(x) - (fwPx / 2) * s;
    const dy = toY(y) - foot * s;
    if (flip) {
      ctx.save();
      ctx.translate(dx + fwPx * s, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(im, frame * fwPx, row * fhPx, fwPx, fhPx, 0, 0, fwPx * s, fhPx * s);
      ctx.restore();
    } else ctx.drawImage(im, frame * fwPx, row * fhPx, fwPx, fhPx, dx, dy, fwPx * s, fhPx * s);
  };
  const idle = Math.floor(t / 166) % 4;
  // старейшина у доски проектов, кошка у колодца
  sprite(a.elder, idle, 0, 344, 240);
  sprite(a.cat, Math.floor(t / 250) % 4, 1, 284, 256, 20, 16, 15);
  // жительница гуляет по площади
  const period = 9000;
  const ph = (t % period) / period;
  const k = ph < 0.5 ? ph * 2 : 2 - ph * 2;
  const wxPos = WALK.x0 + (WALK.x1 - WALK.x0) * k;
  sprite(a.villager, Math.floor(t / 100) % 6, ph < 0.5 ? 7 : 5, wxPos, WALK.y);
  // герой ждёт на площади — ровно там, где появится в игре
  sprite(a.hero, idle, 0, SPAWN.x, SPAWN.y);

  // мерцание фонарей и окон
  ctx.globalCompositeOperation = 'lighter';
  const glow = (x: number, y: number, rad: number, alpha: number) => {
    const g = ctx.createRadialGradient(toX(x), toY(y), 0, toX(x), toY(y), rad * s);
    g.addColorStop(0, `rgba(255, 196, 106, ${alpha})`);
    g.addColorStop(1, 'rgba(255, 196, 106, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(toX(x) - rad * s, toY(y) - rad * s, rad * 2 * s, rad * 2 * s);
  };
  LAMPS.forEach(([x, y], i) => glow(x, y, 16, 0.05 + 0.035 * Math.sin(t / 260 + i * 1.7)));
  WINDOWS.forEach(([x, y], i) => glow(x, y, 9, 0.04 + 0.025 * Math.sin(t / 700 + i)));
  ctx.restore();
}
