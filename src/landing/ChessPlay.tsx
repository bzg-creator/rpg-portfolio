import { forwardRef, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { CHESS_LINK } from '../data/projects';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Кнопка в фокусе пропадает (смена ракурса, размера окна): фокус переходит на запасную кнопку, а не теряется. */
export function keepFocus(el: HTMLElement | null, fallback: HTMLElement | null): void {
  if (el && document.activeElement === el) fallback?.focus({ preventScroll: true });
}

/** Набор хотя бы наполовину в кадре: иначе кнопку рядом с доской не ставим (узкий экран, край кадра). */
export function chessVisible(r: Rect, box: { w: number; h: number }): boolean {
  if (r.w <= 0 || r.h <= 0) return false;
  const vw = Math.max(0, Math.min(r.x + r.w, box.w) - Math.max(r.x, 0));
  const vh = Math.max(0, Math.min(r.y + r.h, box.h) - Math.max(r.y, 0));
  return (vw * vh) / (r.w * r.h) >= 0.5;
}

type Side = 'right' | 'left' | 'below' | 'above';
const SIDES: Side[] = ['right', 'left', 'below', 'above'];
const GAP = 12;
const PAD = 10;
/** Запас вокруг текста и кнопок: кнопка не встаёт к ним вплотную. */
const MARGIN = 8;

const overlaps = (a: Rect, b: Rect, m = 0) =>
  a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;

/**
 * Место кнопки рядом с доской (в пикселях сцены): справа, слева, под или над набором. Подходит место,
 * которое целиком внутри сцены, не лежит на доске с фигурами и не задевает текст и другие кнопки.
 * prefer — сторона прошлого кадра: пока она подходит, кнопка не прыгает между сторонами от параллакса.
 * null — места нет (узкий экран, доска у края): кнопка уходит под сцену.
 */
export function placeBeside(
  board: Rect,
  size: { w: number; h: number },
  box: { w: number; h: number },
  obstacles: Rect[],
  prefer?: Side,
): { x: number; y: number; side: Side } | null {
  const { w, h } = size;
  const cx = board.x + board.w / 2;
  const clampX = (x: number) => Math.max(PAD, Math.min(x, box.w - PAD - w));
  // по высоте — на уровне клеток (нижние 55% рамки), а не верхушек фигур
  const midY = Math.max(PAD, Math.min(board.y + board.h * 0.6 - h / 2, box.h - PAD - h));
  const at: Record<Side, { x: number; y: number }> = {
    right: { x: board.x + board.w + GAP, y: midY },
    left: { x: board.x - GAP - w, y: midY },
    below: { x: clampX(cx - w / 2), y: board.y + board.h + GAP },
    above: { x: clampX(cx - w / 2), y: board.y - GAP - h },
  };
  const order = prefer ? [prefer, ...SIDES.filter((s) => s !== prefer)] : SIDES;
  for (const side of order) {
    const r = { ...at[side], w, h };
    const inside = r.x >= PAD && r.y >= PAD && r.x + w <= box.w - PAD && r.y + h <= box.h - PAD;
    if (!inside || overlaps(r, board) || obstacles.some((o) => overlaps(r, o, MARGIN))) continue;
    return { x: r.x, y: r.y, side };
  }
  return null;
}

/**
 * Что кнопка не должна закрывать, в пикселях сцены: видимый текст первого экрана, кнопки на сцене
 * и (в переднем ракурсе) экран ноутбука. Скрытые и прозрачные элементы не считаются.
 */
export function stageObstacles(wrap: HTMLElement, own: Array<HTMLElement | null>, screen: Rect | null): Rect[] {
  const base = wrap.getBoundingClientRect();
  const els = [
    ...own,
    ...document.querySelectorAll<HTMLElement>('.hero__copy > *, .hero__front > *, .lite-toggle, .site-nav'),
  ];
  const out: Rect[] = screen ? [screen] : [];
  for (const el of els) {
    if (!el || el.hidden) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    out.push({ x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height });
  }
  return out;
}

/** Размер кнопки: меряем, когда она на странице; до этого — оценка по подписи. */
export function playSize(el: HTMLElement | null): { w: number; h: number } {
  if (el && el.offsetWidth > 0) return { w: el.offsetWidth, h: el.offsetHeight };
  return { w: 196, h: 44 };
}

/**
 * Сцена целиком в окне на время подлёта: на компьютере это первый экран (прокрутка наверх),
 * на телефоне сцена под текстом — подводим её к центру окна.
 */
export function revealStage(wrap: HTMLElement | null): void {
  if (!wrap) return;
  const r = wrap.getBoundingClientRect();
  if (r.top >= 0 && r.bottom <= window.innerHeight) return;
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  wrap.scrollIntoView({ block: r.height <= window.innerHeight ? 'center' : 'start', behavior: smooth ? 'smooth' : 'auto' });
}

/**
 * Сайт тренера в этой же вкладке. Без опубликованного адреса (сборка без VITE_CHESS_PROJECT_URL)
 * кнопка ведёт на карточку проекта — обычной ссылкой, без подлёта.
 */
export function openChessSite(): void {
  window.location.assign(CHESS_LINK.href);
}

interface Props {
  hidden: boolean;
  /** Идёт подлёт или зум: повторные нажатия ничего не запускают. */
  busy: boolean;
  /** Места рядом с доской нет — кнопка в строке под сценой (Landing: .hero__dock). */
  docked: boolean;
  dock: HTMLElement | null;
  /** Обычный клик (без Ctrl/Cmd/Shift и не средней кнопкой): подлёт, ход и переход на сайт. */
  onPlay: () => void;
}

const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * «Сыграть в шахматы»: ссылка на сайт тренера в оформлении кнопки «Открыть ноутбук». Это обычная ссылка:
 * клавиатура (Enter), касание, открытие в новой вкладке по Ctrl/Cmd-клику. Простой клик сначала
 * показывает подлёт к доске и ход пешки, затем открывает сайт в этой же вкладке.
 */
export const ChessPlay = forwardRef<HTMLAnchorElement, Props>(function ChessPlay({ hidden, busy, docked, dock, onPlay }, ref) {
  const link = (
    <a
      ref={ref}
      className={`stage__hint stage__play${docked ? ' stage__play--docked' : ''}`}
      href={CHESS_LINK.href}
      hidden={hidden}
      aria-disabled={busy || undefined}
      data-testid="desk-chess"
      onClick={(e) => {
        if (!CHESS_LINK.site || !plainClick(e)) return;
        e.preventDefault();
        if (!busy) onPlay();
      }}
    >
      <span className="stage__hint-dot" aria-hidden="true" />
      Сыграть в шахматы
    </a>
  );
  return docked && dock ? createPortal(link, dock) : link;
});
