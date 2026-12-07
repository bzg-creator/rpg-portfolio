/**
 * Общие игровые часы «день → закат → ночь → рассвет».
 * Состояние живёт на уровне модуля, поэтому фаза сохраняется при смене сцен.
 * Принудительная фаза: ?time=day|dusk|night|dawn в адресе, клавиша T или кнопка в HUD.
 */
export type Phase = 'day' | 'dusk' | 'night' | 'dawn';

export const PHASE_LABEL: Record<Phase, string> = {
  day: 'День',
  dusk: 'Закат',
  night: 'Ночь',
  dawn: 'Рассвет',
};

/** Полный цикл — 4 минуты. */
export const CYCLE_MS = 240_000;

/** Опорные точки цикла (t ∈ [0, 1)): цвет «умножения» и сила огней. */
const KEYS: Array<{ t: number; color: [number, number, number]; dark: number }> = [
  { t: 0.0, color: [255, 255, 255], dark: 0 },
  { t: 0.38, color: [255, 255, 255], dark: 0 },
  { t: 0.45, color: [255, 196, 156], dark: 0.35 },
  { t: 0.52, color: [112, 122, 186], dark: 1 },
  { t: 0.86, color: [112, 122, 186], dark: 1 },
  { t: 0.93, color: [226, 190, 214], dark: 0.35 },
  { t: 1.0, color: [255, 255, 255], dark: 0 },
];

/** Середина каждой фазы — для принудительного режима. */
const PHASE_T: Record<Phase, number> = { day: 0.2, dusk: 0.45, night: 0.68, dawn: 0.93 };
const ORDER: Phase[] = ['day', 'dusk', 'night', 'dawn'];

let origin = now();
let forced: Phase | null = readUrlPhase();

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function readUrlPhase(): Phase | null {
  if (typeof window === 'undefined') return null;
  const v = new URLSearchParams(window.location.search).get('time');
  return v && (ORDER as string[]).includes(v) ? (v as Phase) : null;
}

/** Время суток t ∈ [0, 1). Игра стартует днём. */
export function timeOfDay(at = now()): number {
  if (forced) return PHASE_T[forced];
  return (((at - origin) / CYCLE_MS + PHASE_T.day) % 1 + 1) % 1;
}

export function phaseOf(t: number): Phase {
  if (t < 0.4) return 'day';
  if (t < 0.5) return 'dusk';
  if (t < 0.9) return 'night';
  return 'dawn';
}

export interface Lighting {
  /** Цвет для слоя MULTIPLY (0xRRGGBB). */
  tint: number;
  /** 0 — светло, 1 — глубокая ночь: от этого зависят огни. */
  dark: number;
  phase: Phase;
}

export function lightingAt(t: number): Lighting {
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1]!.t) i++;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const k = b.t === a.t ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  const s = k * k * (3 - 2 * k); // smoothstep — без рывков
  const c = a.color.map((v, j) => Math.round(v + (b.color[j]! - v) * s));
  return { tint: (c[0]! << 16) | (c[1]! << 8) | c[2]!, dark: a.dark + (b.dark - a.dark) * s, phase: phaseOf(t) };
}

export function forcedPhase(): Phase | null {
  return forced;
}

/** Закрепить фазу или вернуть авто-цикл (null) — время продолжится с текущей точки. */
export function setForcedPhase(phase: Phase | null): void {
  if (phase === null && forced) {
    const t = PHASE_T[forced];
    origin = now() - (t - PHASE_T.day) * CYCLE_MS;
  }
  forced = phase;
}

/**
 * Перевести авто-часы на нужную фазу, не закрепляя её (цикл идёт дальше).
 * Вход через ноутбук начинает деревню в сумерках — как на экране ноутбука.
 */
export function syncClockTo(phase: Phase): void {
  if (forced) return;
  origin = now() - (PHASE_T[phase] - PHASE_T.day) * CYCLE_MS;
}

/** Авто → День → Закат → Ночь → Рассвет → Авто. */
export function cycleForcedPhase(): Phase | null {
  const next = forced === null ? 'day' : forced === 'dawn' ? null : ORDER[ORDER.indexOf(forced) + 1]!;
  setForcedPhase(next);
  return next;
}
