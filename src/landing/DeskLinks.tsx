import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { CHESS_LINK } from '../data/projects';
import { navigate } from '../site/router';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** На узком экране предмет иногда уходит за край. В этом случае ссылка доступна под сценой. */
export function objectVisible(r: Rect, box: { w: number; h: number }): boolean {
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
function placeBeside(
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
    ...document.querySelectorAll<HTMLElement>('.hero__copy > *, .hero__front > *, .lite-toggle, .site-nav:not(.site-nav--solid)'),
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
function playSize(el: HTMLElement | null): { w: number; h: number } {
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

export type DeskTarget = 'chess' | 'coffee';
const targets: DeskTarget[] = ['chess', 'coffee'];
let returnToMug = false;

export function openCoffeeSite() {
  returnToMug = true;
  navigate({ view: 'coffee' });
}

/** Обе сцены используют одинаковые границы предметов и правила для клавиатуры. */
export function useDeskLinks() {
  const buttons = useRef<Record<DeskTarget, HTMLAnchorElement | null>>({ chess: null, coffee: null });
  const mug = useRef<HTMLAnchorElement>(null);
  const sides = useRef<Partial<Record<DeskTarget, Side>>>({ coffee: 'below' });
  const sizes = useRef<Partial<Record<DeskTarget, { w: number; h: number }>>>({});
  const [docked, setDocked] = useState({ chess: false, coffee: false });
  const lastDocked = useRef(docked);
  const position = (
    objects: Record<DeskTarget, Rect | null>,
    box: { w: number; h: number },
    obstacles: Rect[],
    measure: boolean,
  ) => {
    const next = { chess: false, coffee: false };
    for (const target of targets) if (measure || !sizes.current[target]) sizes.current[target] = playSize(buttons.current[target]);
    const solve = (order: DeskTarget[]) => {
      const taken = [...obstacles];
      const spots: Partial<Record<DeskTarget, ReturnType<typeof placeBeside>>> = {};
      for (const target of order) {
        const r = objects[target];
        const size = sizes.current[target]!;
        const spot = r && objectVisible(r, box) ? placeBeside(r, size, box, taken, sides.current[target]) : null;
        spots[target] = spot;
        if (spot) taken.push({ ...spot, ...size });
      }
      return spots;
    };
    let spots = solve(targets);
    // на узком экране шахматная кнопка может занять место кофейной: пробуем обратный порядок
    if (!spots.chess || !spots.coffee) {
      const other = solve([...targets].reverse());
      if (other.chess && other.coffee) spots = other;
    }
    for (const target of targets) {
      const el = buttons.current[target];
      const r = objects[target];
      const visible = !!r && objectVisible(r, box);
      const spot = spots[target] ?? null;
      next[target] = !spot;
      if (target === 'coffee' && mug.current) {
        mug.current.hidden = !visible;
        if (visible) {
          const style = mug.current.style;
          style.transform = `translate(${Math.round(r.x + r.w * 0.1)}px, ${Math.round(r.y)}px)`;
          style.width = `${Math.round(r.w * 0.8)}px`;
          style.height = `${Math.round(r.h)}px`;
        }
      }
      if (!spot) continue;
      sides.current[target] = spot.side;
      if (el && !el.classList.contains('stage__play--docked')) {
        el.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
        el.dataset.placed = '';
      }
    }
    if (lastDocked.current.chess !== next.chess || lastDocked.current.coffee !== next.coffee) {
      lastDocked.current = next;
      setDocked(next);
    }
  };
  return { position, buttons, docked, mug };
}

interface Props {
  layout: ReturnType<typeof useDeskLinks>;
  loaded: boolean;
  view: string;
  dock: HTMLElement | null;
  onOpen: (target: DeskTarget) => void;
}

export function DeskLinks({ layout, loaded, view, dock, onOpen }: Props) {
  const { buttons, docked, mug } = layout;
  const idle = view === 'front' || view === 'back';
  useLayoutEffect(() => {
    if (!returnToMug || !loaded || !idle) return;
    const frame = requestAnimationFrame(() => {
      buttons.current.coffee?.focus({ preventScroll: true });
      returnToMug = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [buttons, loaded, idle, docked]);

  function open(e: MouseEvent, target: DeskTarget) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (target === 'chess' && !CHESS_LINK.site) return;
    e.preventDefault();
    if (idle) onOpen(target);
  }

  return (
    <>
      {loaded && idle && (
        <a
          ref={mug}
          href="#coffee"
          aria-hidden="true"
          tabIndex={-1}
          data-testid="desk-mug"
          style={{ position: 'absolute', top: 0, left: 0, borderRadius: '20%' }}
          onClick={(e) => open(e, 'coffee')}
        />
      )}
      {targets.map((target) => {
        const link = (
          <a
            key={target}
            ref={(el) => { buttons.current[target] = el; }}
            className={`stage__hint stage__play${docked[target] ? ' stage__play--docked' : ''}`}
            href={target === 'chess' ? CHESS_LINK.href : '#coffee'}
            hidden={!loaded || (!idle && view !== target)}
            aria-disabled={view === target || undefined}
            data-testid={`desk-${target}`}
            onClick={(e) => open(e, target)}
          >
            <span className="stage__hint-dot" aria-hidden="true" />
            {target === 'chess' ? 'Сыграть в шахматы' : 'Открыть кофейню'}
          </a>
        );
        return docked[target] && dock ? createPortal(link, dock, target) : link;
      })}
    </>
  );
}
