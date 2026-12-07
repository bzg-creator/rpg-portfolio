import { useEffect, useLayoutEffect, useRef } from 'react';
import { drawScreen, loadScreenAssets, type ScreenAssets } from '../landing/screen';
import { cssBezier, EASE_OUT, prefersReducedMotion } from '../landing/easing';
import type { StageRect } from '../landing/StaticDesk';

interface Props {
  /** Прямоугольник дисплея в окне; null — быстрый вход кнопкой (без раскрытия). */
  from: StageRect | null;
  /** Последний кадр 3D-сцены, где экран уже закрыл окно: показываем его сразу и держим. */
  freeze?: string;
  /** Слой закрыл всё окно — можно показывать игру под ним. */
  onCovered: () => void;
  /** Игра готова — слой растворяется и снимается. */
  reveal: boolean;
  onDone: () => void;
}

const GROW_MS = 520;
/** Стык с живой игрой: оба кадра одинаковы, растворение лишь сглаживает мелкие различия. */
const FADE_MS = 320;
/** Снимок 3D-кадра уступает живой деревне на холсте. */
const HANDOFF_MS = 240;

/**
 * Вход через экран: HTML-слой с той же страницей «Мой путь», что на дисплее,
 * стартует ровно в прямоугольнике экрана и раскрывается до границ окна.
 * Анимируются только transform и clip-path.
 */
export function Portal({ from, freeze, onCovered, reveal, onDone }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const freezeRef = useRef<HTMLImageElement>(null);
  const covered = useRef(false);
  const onCoveredRef = useRef(onCovered);
  onCoveredRef.current = onCovered;

  // Живая отрисовка кадра деревни во весь экран. При удержании (freeze) она идёт под снимком 3D-кадра:
  // пока игра запускается (до 1,5–2 с), снимок плавно уступает живой деревне в той же раскладке,
  // и экран не выглядит замершим.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let assets: ScreenAssets | null = null;
    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const draw = (t: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScreen(ctx, w, h, t, assets, { w, h });
      raf = requestAnimationFrame(draw);
    };
    let handoff: Animation | null = null;
    void loadScreenAssets()
      .then((a) => {
        assets = a;
        const img = freezeRef.current;
        if (!img || prefersReducedMotion()) return;
        // два кадра холста с деревней — и снимок уходит
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            handoff = img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: HANDOFF_MS, easing: cssBezier(EASE_OUT), fill: 'forwards' });
          }),
        );
      })
      .catch(() => undefined);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      handoff?.cancel();
    };
  }, [freeze]);

  // раскрытие от экрана ноутбука до границ окна — до первой отрисовки, без кадра-вспышки
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (freeze) {
      // экран уже закрыл окно в 3D — слой просто встаёт на его место
      covered.current = true;
      onCoveredRef.current();
      return;
    }
    let anim: Animation;
    if (from && !prefersReducedMotion()) {
      const s = Math.max(from.w / vw, from.h / vh);
      const tx = from.x + from.w / 2 - vw / 2;
      const ty = from.y + from.h / 2 - vh / 2;
      const insetX = Math.max(0, (vw - from.w / s) / 2);
      const insetY = Math.max(0, (vh - from.h / s) / 2);
      anim = el.animate(
        [
          { transform: `translate(${tx}px, ${ty}px) scale(${s})`, clipPath: `inset(${insetY}px ${insetX}px round ${6 / s}px)` },
          { transform: 'translate(0, 0) scale(1)', clipPath: 'inset(0px 0px round 0px)' },
        ],
        { duration: GROW_MS, easing: cssBezier(EASE_OUT), fill: 'forwards' },
      );
    } else {
      anim = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: cssBezier(EASE_OUT), fill: 'forwards' });
    }
    void anim.finished.then(() => {
      covered.current = true;
      onCoveredRef.current();
    }).catch(() => undefined);
    return () => anim.cancel();
  }, [from, freeze]);

  // игра готова — растворяем слой
  useEffect(() => {
    const el = ref.current;
    if (!reveal || !el) return;
    const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: cssBezier(EASE_OUT), fill: 'forwards' });
    void fade.finished.then(onDone).catch(() => undefined);
    return () => fade.cancel();
  }, [reveal, onDone]);

  return (
    <div ref={ref} className="portal" data-testid="portal" aria-hidden="true">
      <canvas ref={canvasRef} className="portal__canvas" />
      {freeze && <img ref={freezeRef} className="portal__freeze" src={freeze} alt="" />}
    </div>
  );
}
