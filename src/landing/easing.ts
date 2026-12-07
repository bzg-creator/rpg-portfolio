/**
 * Кривые движения. Значения — из навыка animate (Emil Kowalski), не подобраны на глаз:
 *  - EASE_IN_OUT — перемещение по экрану (облёт камеры, наезд на дисплей);
 *  - EASE_OUT — вход/раскрытие слоя.
 */
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
/**
 * Облёт камеры: короткий мягкий разгон, ровная скорость на всей средней части дуги, плавная остановка.
 * Любой cubic-bezier с мягкими краями даёт пик скорости посередине — как раз на боковом ракурсе,
 * и бок «проскакивает». Здесь профиль скорости — трапеция с косинусными скатами: пик всего ×1,3 от средней.
 */
export const ORBIT_ACCEL = 0.14;
export const ORBIT_DECEL = 0.24;
export const orbitEase = cruise(ORBIT_ACCEL, ORBIT_DECEL);

/**
 * Кривая «разгон → круиз → торможение». a и d — доли времени на разгон и торможение.
 * Скорость на скатах растёт и падает по (1 − cos)/2, поэтому ускорение на стыках без скачков.
 */
export function cruise(a: number, d: number): (t: number) => number {
  const area = 1 - (a + d) / 2; // путь при единичной круизной скорости
  const rampIn = (t: number) => t / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * t) / a);
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let s: number;
    if (t < a) s = rampIn(t);
    else if (t <= 1 - d) s = a / 2 + (t - a);
    else {
      const u = 1 - t; // симметрия: торможение — разгон, отсчитанный от конца
      s = area - (u / 2 - (d / (2 * Math.PI)) * Math.sin((Math.PI * u) / d));
    }
    return s / area;
  };
}
/** Наезд на экран: почти неподвижный старт, разгон, мягкая посадка (кривая — по логарифму расстояния). */
export const DOLLY_EASE = [0.5, 0, 0.2, 1] as const;
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const cssBezier = (b: readonly number[]) => `cubic-bezier(${b.join(', ')})`;

/** Решение cubic-bezier(x1, y1, x2, y2) для t ∈ [0, 1] (Ньютон + бисекция). */
export function bezier([x1, y1, x2, y2]: readonly number[]): (t: number) => number {
  const cx = 3 * x1!;
  const bx = 3 * (x2! - x1!) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1!;
  const by = 3 * (y2! - y1!) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sx(t) - x;
      const d = dx(t);
      if (Math.abs(err) < 1e-6) return sy(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 30; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
