import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cssBezier, DOLLY_EASE, prefersReducedMotion } from './easing';
import { ChessPlay, chessVisible, openChessSite, placeBeside, playSize, revealStage, stageObstacles } from './ChessPlay';

export interface StageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Как посетитель входит в деревню:
 *  - freeze — камера подъехала, экран ноутбука закрыл окно; держим этот кадр, пока игра не готова;
 *  - grow — экран (или сцена) раскрывается до границ окна (телефон, облегчённый режим);
 *  - quick — кнопка «Войти в деревню», короткое затухание.
 */
export type EnterRequest =
  | { kind: 'freeze'; image: string }
  | { kind: 'grow'; from: StageRect }
  | { kind: 'quick' };

/** Ракурс стола в облегчённом режиме — те же значения, что у 3D-сцены. */
export type LiteView = 'back' | 'turning' | 'front' | 'returning' | 'entering' | 'chess';

// ------------------------------------------------------------------ выбор режима

const PREF_KEY = 'myroad:lite';

export function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    // проверка не должна занимать один из ~16 живых контекстов браузера
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/**
 * Почему по умолчанию облегчённый режим: нет WebGL (выбора нет), экономия трафика или слабое устройство.
 * ?lite / ?static — принудительно облегчённый, ?full — принудительно 3D (для служебных снимков).
 */
export function liteDefault(): { lite: boolean; forced: boolean } {
  const q = new URLSearchParams(location.search);
  if (!hasWebGL()) return { lite: true, forced: true };
  if (q.has('full')) return { lite: false, forced: false };
  if (q.has('lite') || q.has('static')) return { lite: true, forced: false };
  try {
    const saved = localStorage.getItem(PREF_KEY);
    if (saved === '1' || saved === '0') return { lite: saved === '1', forced: false };
  } catch {
    // хранилище закрыто — решаем по устройству
  }
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return { lite: true, forced: false };
  if ((nav.deviceMemory ?? 8) <= 2 || (nav.hardwareConcurrency ?? 8) <= 2) return { lite: true, forced: false };
  return { lite: false, forced: false };
}

export function saveLitePref(lite: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, lite ? '1' : '0');
  } catch {
    // не сохранится между визитами — не страшно
  }
}

// ------------------------------------------------------------------ кадры

const BASE = `${import.meta.env.BASE_URL}landing/lite/`;
const FRAMES = ['back', 'side', 'front'] as const;
type Frame = (typeof FRAMES)[number];
type SetName = 'wide' | 'narrow';
/** Сцена под текстом — та же граница, что в landing.css. */
const NARROW_QUERY = '(max-width: 860px)';

interface FrameMeta {
  screen: StageRect;
  hint: { x: number; y: number };
  /** Шахматы на столе (в старых снимках без шахмат поля нет). */
  chess?: StageRect;
}
type LiteMeta = Record<SetName, { w: number; h: number } & Record<Frame, FrameMeta>>;

/** Запасные доли кадра (как в lite.json), если файл не загрузился: кнопки на сцене остаются. */
const FALLBACK_FRAME: FrameMeta = { screen: { x: 0.33, y: 0.22, w: 0.36, h: 0.39 }, hint: { x: 0.68, y: 0.4 } };
const FALLBACK_META: LiteMeta = {
  wide: { w: 1600, h: 1000, back: FALLBACK_FRAME, side: FALLBACK_FRAME, front: FALLBACK_FRAME },
  narrow: { w: 780, h: 874, back: FALLBACK_FRAME, side: FALLBACK_FRAME, front: FALLBACK_FRAME },
};

let metaLoading: Promise<LiteMeta> | null = null;
function loadMeta(): Promise<LiteMeta> {
  metaLoading ??= fetch(`${BASE}lite.json`)
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<LiteMeta>;
    })
    .catch(() => {
      metaLoading = null; // следующая попытка загрузит заново
      return FALLBACK_META;
    });
  return metaLoading;
}

/** Кадр занимает сцену по правилу object-fit: cover — переводим доли кадра в пиксели сцены. */
function coverMap(box: { w: number; h: number }, img: { w: number; h: number }) {
  const s = Math.max(box.w / img.w, box.h / img.h);
  const dw = img.w * s;
  const dh = img.h * s;
  const ox = (box.w - dw) / 2;
  const oy = (box.h - dh) / 2;
  return {
    point: (fx: number, fy: number) => ({ x: ox + fx * dw, y: oy + fy * dh }),
    rect: (r: StageRect): StageRect => ({ x: ox + r.x * dw, y: oy + r.y * dh, w: r.w * dw, h: r.h * dh }),
  };
}

/**
 * Облёт за ~3,2 с: каждый следующий ракурс входит через прозрачность и сдвиг на 3%
 * (камера идёт вправо — стол уходит влево). Сбоку кадр держится, чтобы бок ноутбука и край стола
 * было видно, потом проявляется передний. Кривая — ровная in-out (как у 3D-облёта), без резкого старта.
 */
const SIDE_IN_MS = 1200;
const FRONT_AT_MS = 1800;
const FRONT_IN_MS = 1200;
const SHIFT = '3%';
const LITE_EASE = cssBezier([0.37, 0, 0.63, 1]);
/** «Сыграть в шахматы»: короткий зум кадра к доске (та же кривая, что у подъезда к экрану в 3D), затем переход. */
const CHESS_ZOOM_MS = 650;

interface Props {
  /** Лендинг на экране (после возврата из деревни ракурс снова «спереди»). */
  visible: boolean;
  initialView: 'back' | 'front';
  onViewChange: (v: LiteView) => void;
  onEnter: (req: EnterRequest) => void;
  /** Растёт на каждый клик «Вид сзади»: кадры проходят в обратном порядке. */
  backSignal: number;
  /** Строка под сценой: туда уходит «Сыграть в шахматы», если рядом с доской нет места. */
  dock: HTMLElement | null;
}

/**
 * Облегчённый режим: без three.js, три снимка нашей же 3D-сцены (scripts/capture-previews.mjs).
 * Первый клик ведёт вокруг стола (сзади → сбоку → спереди), второй раскрывает дисплей в игру
 * тем же слоем Portal, что и на телефоне: кадр деревни в конце раскрытия совпадает с первым кадром игры.
 */
export function StaticDesk({ visible, initialView, onViewChange, onEnter, backSignal, dock }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const imgs = useRef<Partial<Record<Frame, HTMLImageElement | null>>>({});
  const anims = useRef<Animation[]>([]);
  const [view, setViewState] = useState<LiteView>(initialView);
  const [meta, setMeta] = useState<LiteMeta | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);
  const ctaRef = useRef<HTMLButtonElement>(null);
  const onViewRef = useRef(onViewChange);
  onViewRef.current = onViewChange;
  /** Компонент на странице: облёт, прерванный сменой режима или уходом, ничего не меняет. */
  const alive = useRef(true);
  /** Фокус на «Открыть сайт» переводим только после облёта по клику, не при монтировании. */
  // смонтировались перед экраном, а фокус не на лендинге (вернулись из деревни) — он перейдёт на «Открыть сайт»
  const focusCta = useRef(initialView === 'front' && !document.activeElement?.closest('.site'));
  /** После обратного прохода фокус переходит на «Открыть ноутбук». */
  const focusHint = useRef(false);
  const hintRef = useRef<HTMLButtonElement>(null);
  /** Лендинг уже прятался под игрой: при возвращении садимся перед экраном. */
  const wasHidden = useRef(false);
  /** Номер текущего облёта: облёт, который пережил уход в деревню или вход, после await ничего не меняет. */
  const runId = useRef(0);
  /** Кадр, с которого начался зум к доске: на нём зум и идёт, к нему возвращаемся по «Назад» из тренера. */
  const chessFrom = useRef<'back' | 'front'>('back');

  const setView = (v: LiteView) => {
    if (!alive.current) return;
    setViewState(v);
    onViewRef.current(v);
  };

  useEffect(() => {
    alive.current = true;
    void loadMeta().then((m) => alive.current && setMeta(m));
    const mq = window.matchMedia(NARROW_QUERY);
    const onMq = () => setNarrow(mq.matches);
    mq.addEventListener('change', onMq);
    return () => {
      alive.current = false;
      mq.removeEventListener('change', onMq);
      anims.current.forEach((a) => a.cancel());
    };
  }, []);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);



  const set: SetName = narrow ? 'narrow' : 'wide';
  const m = meta?.[set];
  const map = m && box.w > 0 ? coverMap(box, m) : null;
  // во время облёта виден исходный кадр, остальные проявляются или уходят поверх (их видимость держат анимации)
  const shown: Frame = view === 'chess' ? chessFrom.current : view === 'back' || view === 'turning' ? 'back' : 'front';
  const hint = map && m ? map.point(m.back.hint.x, m.back.hint.y) : null;
  const screen = map && m ? map.rect(m.front.screen) : null;
  /** Доска на кадре, который сейчас на экране (сзади и спереди она в разных местах). */
  const chessMeta = m ? (shown === 'back' ? m.back.chess : m.front.chess) : undefined;
  const chess = map && chessMeta ? map.rect(chessMeta) : null;
  const chessRef = useRef<HTMLAnchorElement>(null);
  /** Рядом с доской нет места (узкий экран, доска у края): кнопка под сценой. */
  const [docked, setDocked] = useState(false);
  const chessSide = useRef<Parameters<typeof placeBeside>[4]>(undefined);
  // без списка зависимостей: chess, screen и box — новые объекты на каждый рендер; рендеры здесь редкие
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || (view !== 'back' && view !== 'front')) return;
    const k = chessRef.current;
    const obstacles = stageObstacles(el, [hintRef.current, ctaRef.current], view === 'front' ? screen : null);
    const spot = chess && chessVisible(chess, box) ? placeBeside(chess, playSize(k), box, obstacles, chessSide.current) : null;
    setDocked(!spot);
    if (!spot || !k || k.classList.contains('stage__play--docked')) return;
    chessSide.current = spot.side;
    k.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
    k.dataset.placed = '';
  });

  /** Ждём окончания анимаций облёта; false — облёт прерван (смена режима, уход со страницы). */
  const settle = async (): Promise<boolean> => {
    try {
      await Promise.all(anims.current.map((a) => a.finished));
    } catch {
      return false;
    }
    return alive.current;
  };

  // Облёт показываем всем, в том числе при prefers-reduced-motion (решение владельца сайта).
  const turn = async () => {
    if (view !== 'back') return;
    const side = imgs.current.side;
    const front = imgs.current.front;
    if (!side || !front) return;
    const run = ++runId.current;
    setView('turning');
    // кадры уже грузятся вместе с первым; ждём их декодирования, чтобы смена не мигнула
    await Promise.all([side.decode().catch(() => undefined), front.decode().catch(() => undefined)]);
    if (!alive.current || run !== runId.current) return;
    const enter = (el: HTMLElement, delay: number, duration: number) =>
      el.animate(
        [
          { opacity: 0, transform: `translateX(${SHIFT})` },
          { opacity: 1, transform: 'translateX(0)' },
        ],
        { duration, delay, easing: LITE_EASE, fill: 'both' },
      );
    // сбоку — промежуточный кадр: входит, держится, передний проявляется поверх, затем боковой убираем
    anims.current = [
      enter(side, 0, SIDE_IN_MS),
      enter(front, FRONT_AT_MS, FRONT_IN_MS),
      side.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: FRONT_AT_MS + FRONT_IN_MS, fill: 'forwards' }),
    ];
    if (!(await settle()) || run !== runId.current) return;
    // анимации снимаем после того, как передний кадр получил класс is-shown (useLayoutEffect ниже)
    focusCta.current = true;
    setView('front');
  };

  /**
   * «Вид сзади»: те же кадры в обратном порядке и в том же темпе. Передний уходит (сдвиг обратно),
   * открывая боковой, боковой держится и уходит, открывая задний.
   */
  const turnBack = async () => {
    if (view !== 'front') return;
    const back = imgs.current.back;
    const side = imgs.current.side;
    const front = imgs.current.front;
    if (!back || !side || !front) return;
    const run = ++runId.current;
    setView('returning');
    await Promise.all([back.decode().catch(() => undefined), side.decode().catch(() => undefined)]);
    if (!alive.current || run !== runId.current) return;
    const leave = (el: HTMLElement, delay: number, duration: number) =>
      el.animate(
        [
          { opacity: 1, transform: 'translateX(0)' },
          { opacity: 0, transform: `translateX(${SHIFT})` },
        ],
        { duration, delay, easing: LITE_EASE, fill: 'both' },
      );
    const total = FRONT_AT_MS + SIDE_IN_MS;
    anims.current = [
      back.animate([{ opacity: 1 }, { opacity: 1 }], { duration: total, fill: 'both' }),
      leave(side, FRONT_AT_MS, SIDE_IN_MS),
      leave(front, 0, FRONT_IN_MS),
    ];
    if (!(await settle()) || run !== runId.current) return;
    focusHint.current = true;
    setView('back');
  };

  // «Вид сзади»: срабатывает только на новый клик, не на значение, с которым сцена смонтировалась
  const seenBack = useRef(backSignal);
  useEffect(() => {
    if (backSignal === seenBack.current) return;
    seenBack.current = backSignal;
    void turnBack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backSignal]);

  // облёт закончился: анимации снимаем, когда нужный кадр уже получил класс is-shown
  useLayoutEffect(() => {
    if ((view !== 'front' && view !== 'back') || !anims.current.length) return;
    anims.current.forEach((a) => a.cancel());
    anims.current = [];
  }, [view]);

  // посетитель обошёл стол — фокус на «Открыть сайт» (кнопка появляется, когда известен прямоугольник экрана)
  useEffect(() => {
    if (view !== 'front' || !screen || !focusCta.current) return;
    focusCta.current = false;
    ctaRef.current?.focus({ preventScroll: true });
  }, [view, !!screen]);

  // обошли стол обратно — фокус на «Открыть ноутбук»
  useEffect(() => {
    if (view !== 'back' || !hint || !focusHint.current) return;
    focusHint.current = false;
    hintRef.current?.focus({ preventScroll: true });
  }, [view, !!hint]);

  // Вернулись из деревни («К рабочему столу», «Назад») — сидим перед экраном, даже если входили с вида сзади.
  // Смотрим только на смену visible: view и setView читаются из текущего рендера.
  useEffect(() => {
    if (!visible) {
      wasHidden.current = true;
      return;
    }
    if (wasHidden.current && view !== 'front') {
      runId.current++; // облёт, начатый до ухода, больше ничего не меняет
      focusHint.current = false;
      anims.current.forEach((a) => a.cancel());
      anims.current = [];
      focusCta.current = true;
      setView('front');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  /** «Сыграть в шахматы»: кадр приближается к доске, затем сайт тренера в этой же вкладке. Повторный клик ничего не делает. */
  const playChess = async () => {
    if (view !== 'back' && view !== 'front') return;
    const from = view;
    const img = imgs.current[from];
    const run = ++runId.current;
    chessFrom.current = from;
    setView('chess');
    revealStage(wrapRef.current);
    if (img && chess && !prefersReducedMotion()) {
      // центр доски идёт к центру сцены, кадр растёт, пока доска не займёт около 70% сцены;
      // сдвиг ограничен так, чтобы увеличенный кадр закрывал всю сцену (без пустых полос у края)
      const s = Math.max(1.3, Math.min(2.2, (box.w * 0.7) / chess.w, (box.h * 0.7) / chess.h));
      const cx = Math.max(0, Math.min(box.w, chess.x + chess.w / 2));
      const cy = Math.max(0, Math.min(box.h, chess.y + chess.h / 2));
      const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
      const dx = clamp(box.w / 2 - cx, (1 - s) * (box.w - cx), (s - 1) * cx);
      const dy = clamp(box.h / 2 - cy, (1 - s) * (box.h - cy), (s - 1) * cy);
      img.style.transformOrigin = `${Math.round(cx)}px ${Math.round(cy)}px`;
      const zoom = img.animate(
        [{ transform: 'translate(0, 0) scale(1)' }, { transform: `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(${s.toFixed(3)})` }],
        { duration: CHESS_ZOOM_MS, easing: cssBezier(DOLLY_EASE), fill: 'forwards' },
      );
      anims.current = [zoom];
      if (!(await settle()) || run !== runId.current) return;
    }
    if (alive.current && run === runId.current) openChessSite();
  };

  // «Назад» из тренера: страница могла вернуться из кэша приближенной к доске — возвращаем исходный кадр
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      runId.current++;
      anims.current.forEach((a) => a.cancel());
      anims.current = [];
      setView(chessFrom.current);
      chessRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enter = () => {
    const el = wrapRef.current;
    if (view !== 'front' || !el || !screen) return;
    setView('entering');
    // прокрутку не сбрасываем: раскрытие стартует из прямоугольника экрана там, где он сейчас в окне
    const b = el.getBoundingClientRect();
    onEnter({ kind: 'grow', from: { x: b.left + screen.x, y: b.top + screen.y, w: screen.w, h: screen.h } });
  };

  const src = (f: Frame, s: SetName) => `${BASE}${s}-${f}.jpg`;

  return (
    <div ref={wrapRef} className={`stage stage--lite stage--${view}`} data-view={view} data-mode="lite" data-testid="desk-stage">
      {FRAMES.map((f) => (
        <picture key={f}>
          <source media={NARROW_QUERY} srcSet={src(f, 'narrow')} />
          <img
            ref={(el) => {
              imgs.current[f] = el;
            }}
            className={`stage__still stage__still--${f}${f === shown ? ' is-shown' : ''}`}
            src={src(f, 'wide')}
            alt={f === shown ? (f === 'back' ? 'Рабочий стол вечером, ноутбук стоит крышкой к вам' : 'Рабочий стол вечером: на экране ноутбука пиксельная деревня, рядом шахматы') : ''}
            aria-hidden={f === shown ? undefined : true}
            decoding="async"
            fetchPriority={f === initialView ? 'high' : 'low'}
            draggable={false}
          />
        </picture>
      ))}
      <button
        ref={hintRef}
        type="button"
        className="stage__hint"
        hidden={view !== 'back' || !hint}
        style={hint ? { transform: `translate(${Math.round(hint.x)}px, ${Math.round(hint.y)}px) translate(-50%, -50%)` } : undefined}
        onClick={() => void turn()}
      >
        <span className="stage__hint-dot" aria-hidden="true" />
        Открыть ноутбук
      </button>
      <button
        ref={ctaRef}
        type="button"
        className="stage__cta"
        hidden={view !== 'front' || !screen}
        style={screen ? { transform: `translate(${Math.round(screen.x + screen.w / 2)}px, ${Math.round(screen.y + screen.h * 0.86)}px) translate(-50%, -100%)` } : undefined}
        onClick={enter}
      >
        Открыть сайт <span aria-hidden="true">→</span>
      </button>
      <ChessPlay
        ref={chessRef}
        hidden={(view !== 'back' && view !== 'front' && view !== 'chess') || !map}
        busy={view === 'chess'}
        docked={docked}
        dock={dock}
        onPlay={() => void playChess()}
      />
      <p className="sr-only" aria-live="polite">
        {view === 'turning'
          ? 'Обходим стол.'
          : view === 'returning'
            ? 'Возвращаемся к крышке ноутбука.'
            : view === 'front'
              ? 'Вы за столом. На экране деревня.'
              : view === 'chess'
                ? 'Подходим к шахматам. Сейчас откроется шахматный тренер.'
                : ''}
      </p>
    </div>
  );
}
