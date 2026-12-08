import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DeskWorld, type DeskView } from './DeskWorld';
import { StaticDesk, type EnterRequest } from './StaticDesk';
import { loadScreenAssets } from './screen';
import { prefersReducedMotion } from './easing';
import { ChessPlay, chessVisible, openChessSite, placeBeside, playSize, revealStage, stageObstacles, type Rect } from './ChessPlay';

interface Props {
  /** Лендинг на экране (иначе цикл рендера стоит). */
  visible: boolean;
  /** Ракурс при монтировании (после возврата из деревни — спереди). */
  initialView: 'back' | 'front';
  onViewChange: (v: DeskView) => void;
  /** Посетитель нажал «Открыть сайт» — камера подъехала к экрану. */
  onEnter: (req: EnterRequest) => void;
  /** 3D не поднялось (WebGL, модель) — лендинг переключается в облегчённый режим. */
  onFallback?: () => void;
  /** Растёт на каждый клик «Вид сзади»: камера идёт той же дугой обратно к крышке. */
  backSignal: number;
  /** Строка под сценой: туда уходит «Сыграть в шахматы», если рядом с доской нет места. */
  dock: HTMLElement | null;
}

/** Интерактивная 3D-сцена стола (грузится отдельным чанком вместе с three.js). */
export default function DeskStage({ visible, initialView, onViewChange, onEnter, onFallback, backSignal, dock }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  /** Хост для canvas: у каждого 3D-мира свой canvas (StrictMode создаёт мир дважды). */
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hintRef = useRef<HTMLButtonElement>(null);
  const ctaRef = useRef<HTMLButtonElement>(null);
  const chessRef = useRef<HTMLAnchorElement>(null);
  /** Расстановка кнопок поверх сцены (задаётся при создании мира). */
  const placeRef = useRef<() => void>(() => undefined);
  /** Рядом с доской нет места (узкий экран, доска у края): «Сыграть в шахматы» под сценой. */
  const [docked, setDocked] = useState(false);
  const worldRef = useRef<DeskWorld | null>(null);
  /** Размер сцены в CSS-пикселях: обновляется при изменении размера, а не читается каждый кадр. */
  const boxRef = useRef({ w: 1, h: 1 });
  const [view, setView] = useState<DeskView>(initialView);
  const [failed, setFailed] = useState(false);
  /** Модель ноутбука загружена — до этого сцена не показывается. */
  const [loaded, setLoaded] = useState(false);
  const reduced = useRef(prefersReducedMotion());
  const onFallbackRef = useRef(onFallback);
  onFallbackRef.current = onFallback;
  useEffect(() => {
    if (failed) onFallbackRef.current?.();
  }, [failed]);
  const onViewRef = useRef(onViewChange);
  onViewRef.current = onViewChange;
  /** Лендинг уже прятался под игрой: при возвращении садимся перед экраном. */
  const wasHidden = useRef(false);
  /** После обратного облёта фокус переходит на «Открыть ноутбук». */
  const focusHint = useRef(false);

  useEffect(() => {
    const host = hostRef.current;
    const wrap = wrapRef.current;
    if (!host || !wrap) return;
    // новый canvas на каждый мир: старый уходит вместе с потерянным контекстом WebGL
    const canvas = document.createElement('canvas');
    canvas.className = 'stage__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    canvasRef.current = canvas;
    let world: DeskWorld;
    try {
      world = new DeskWorld(canvas, {
        initialView,
        reducedMotion: reduced.current,
        onView: (v) => {
          setView(v);
          onViewRef.current(v);
        },
        onFrame: () => placeOverlays(),
      });
    } catch (e) {
      console.warn('3D-сцена недоступна, показываем статичный кадр:', e);
      canvas.remove();
      setFailed(true);
      return;
    }
    worldRef.current = world;
    const dbg = window as unknown as { __desk?: DeskWorld };
    if (import.meta.env.DEV) dbg.__desk = world;

    // препятствия для кнопки шахмат: пересчёт при смене ракурса и размера, а в покое — не чаще раза в 0,6 с
    let obstacles: { key: string; t: number; list: Rect[] } = { key: '', t: 0, list: [] };
    let side: Parameters<typeof placeBeside>[4];
    let size: { w: number; h: number } | null = null;
    const placePlay = () => {
      const k = chessRef.current;
      const v = world.currentView;
      if (v !== 'back' && v !== 'front') return; // во время подлёта кнопка стоит на месте и гаснет
      const box = boxRef.current;
      const now = performance.now();
      const key = `${v},${box.w},${box.h}`;
      if (obstacles.key !== key || now - obstacles.t > 600) {
        obstacles = { key, t: now, list: stageObstacles(wrap, [hintRef.current, ctaRef.current], v === 'front' ? world.screenRect() : null) };
      }
      if (!size && k && k.offsetWidth > 0) size = playSize(k);
      const board = world.chessRect();
      const spot = chessVisible(board, box) ? placeBeside(board, size ?? playSize(null), box, obstacles.list, side) : null;
      setDocked(!spot);
      if (!spot || !k || k.classList.contains('stage__play--docked')) return;
      side = spot.side;
      k.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
      k.dataset.placed = '';
    };

    // HTML-кнопки следуют за ноутбуком в кадре
    const placeOverlays = () => {
      const h = hintRef.current;
      if (h) {
        const p = world.hintPoint();
        h.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
      }
      const c = ctaRef.current;
      if (c) {
        const r = world.screenRect();
        c.style.transform = `translate(${Math.round(r.x + r.w / 2)}px, ${Math.round(r.y + r.h * 0.86)}px) translate(-50%, -100%)`;
      }
      placePlay();
    };

    placeRef.current = placeOverlays;
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      boxRef.current = { w: wrap.clientWidth, h: wrap.clientHeight };
      world.setSize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
      // экран показывает кадр игры для окна такого размера
      world.setViewport(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', resize);
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    void loadScreenAssets().then((a) => world.setAssets(a)).catch(() => undefined);
    world.ready
      .then(() => {
        if (worldRef.current === world) setLoaded(true);
      })
      .catch((e: unknown) => {
        if (worldRef.current !== world) return; // мир уже заменён (StrictMode) — не ошибка
        console.warn('Модель ноутбука не загрузилась, показываем статичный кадр:', e);
        setFailed(true);
      });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize);
      world.dispose();
      canvas.remove();
      if (canvasRef.current === canvas) canvasRef.current = null;
      worldRef.current = null;
      if (dbg.__desk === world) delete dbg.__desk;
    };
    // мир создаётся один раз; ракурс дальше меняется только методами
  }, []);

  // кнопка шахмат переехала (под сцену или обратно) или сменился ракурс: место выбираем сразу, не дожидаясь кадра
  useLayoutEffect(() => {
    placeRef.current();
  }, [docked, view, loaded]);

  // «Назад» из тренера: браузер мог вернуть страницу из кэша такой, какой она ушла, — у доски с сыгранным ходом.
  // Возвращаем ракурс, с которого начинали, и пешку на e2: ход можно сыграть снова.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      worldRef.current?.resetChess();
      chessRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  const playChess = async () => {
    const world = worldRef.current;
    if (!world) return;
    const v = world.currentView;
    if (v !== 'back' && v !== 'front') return;
    revealStage(wrapRef.current);
    // подлёт и ход; при reduced motion — сразу (короткое затухание текста даёт CSS)
    const done = await world.playChess();
    if (done && worldRef.current === world) openChessSite();
  };

  // цикл рендера — только когда сцена видна
  useEffect(() => {
    const world = worldRef.current;
    const wrap = wrapRef.current;
    if (!world || !wrap) return;
    if (!visible) {
      world.stop();
      wasHidden.current = true;
      return;
    }
    // вернулись из деревни («К рабочему столу», «Назад») — сидим перед экраном, даже если входили с вида сзади
    if (wasHidden.current && world.currentView !== 'front') {
      focusHint.current = false;
      world.snap('front');
    }
    const io = new IntersectionObserver(([e]) => (e?.isIntersecting ? world.start() : world.stop()), { threshold: 0.01 });
    io.observe(wrap);
    return () => io.disconnect();
  }, [visible]);

  // облёт показываем всем, в том числе при prefers-reduced-motion (решение владельца сайта)
  const turn = () => void worldRef.current?.turnToFront();

  // «Вид сзади»: срабатывает только на новый клик, не на значение, с которым сцена смонтировалась
  const seenBack = useRef(backSignal);
  useEffect(() => {
    if (backSignal === seenBack.current) return;
    seenBack.current = backSignal;
    const world = worldRef.current;
    if (!world || world.currentView !== 'front') return;
    focusHint.current = true;
    void world.turnToBack();
  }, [backSignal]);

  // кнопки на сцене появляются, когда модель загружена: фокус переводим только тогда
  useEffect(() => {
    if (!loaded || !visible) return;
    // фокус свободен (после облёта или возврата из деревни) — ставим на «Открыть сайт»;
    // у переключателя «Облегчённый режим» и других кнопок его не забираем
    const a = document.activeElement;
    const free = !a?.closest('.site') || !!wrapRef.current?.contains(a);
    if (view === 'front' && free) ctaRef.current?.focus({ preventScroll: true });
    // обошли стол обратно — фокус на «Открыть ноутбук», чтобы клавиатурой можно было сразу вернуться
    if (view === 'back' && focusHint.current) {
      focusHint.current = false;
      hintRef.current?.focus({ preventScroll: true });
    }
  }, [view, loaded, visible]);

  const enter = async () => {
    const world = worldRef.current;
    const wrap = wrapRef.current;
    if (!world || !wrap || world.currentView !== 'front') return;
    // на десктопе сцена — весь первый экран: возвращаемся к нему, чтобы экран закрыл именно окно
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    const arrived = await world.dollyToScreen();
    // подъезд прервали (возврат, размонтирование) — входа нет
    if (!arrived || worldRef.current !== world) return;
    const box = wrap.getBoundingClientRect();
    // окно без полосы прокрутки: в Chrome на Windows она занимает ~15 px, и сравнение с innerWidth
    // никогда не срабатывало — вместо точного стыка (freeze) шло запасное раскрытие
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const fillsWindow = Math.abs(box.left) < 2 && Math.abs(box.top) < 2 && Math.abs(box.width - vw) < 3 && Math.abs(box.height - vh) < 6;
    if (fillsWindow) onEnter({ kind: 'freeze', image: world.captureFrame() });
    else onEnter({ kind: 'grow', from: { x: box.left, y: box.top, w: box.width, h: box.height } });
  };

  if (failed) return <StaticDesk visible={visible} initialView={initialView} onViewChange={onViewChange} onEnter={onEnter} backSignal={backSignal} dock={dock} />;


  return (
    <div
      ref={wrapRef}
      className={`stage stage--${view}${loaded ? ' stage--loaded' : ''}`}
      data-view={view}
      data-testid="desk-stage"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        worldRef.current?.setPointer(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
      }}
      onPointerLeave={() => worldRef.current?.setPointer(0, 0)}
    >
      <div ref={hostRef} className="stage__host" />
      <button
        ref={hintRef}
        type="button"
        className="stage__hint"
        hidden={view !== 'back' || !loaded}
        onClick={turn}
      >
        <span className="stage__hint-dot" aria-hidden="true" />
        Открыть ноутбук
      </button>
      <button
        ref={ctaRef}
        type="button"
        className="stage__cta"
        hidden={view !== 'front' || !loaded}
        onClick={() => void enter()}
      >
        Открыть сайт <span aria-hidden="true">→</span>
      </button>
      <ChessPlay
        ref={chessRef}
        hidden={(view !== 'back' && view !== 'front' && view !== 'chess') || !loaded}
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
