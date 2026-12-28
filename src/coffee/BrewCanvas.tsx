import { useEffect, useRef } from 'react';
import { BrewScene, type BrewKind, type SceneInput } from './brewScene';

interface Props {
  kind: BrewKind;
  name: string;
  water: number;
  dose: number;
  running: boolean;
  started: boolean;
  speed: number;
  getSeconds: () => number;
}

/** Холст заваривания. Рисует, только пока его видно; при reduced motion — неподвижный кадр на каждую секунду. */
export function BrewCanvas(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;
  const scene = useRef<BrewScene | null>(null);
  const still = useRef(false);

  const input = (): SceneInput => {
    const p = live.current;
    return { seconds: p.getSeconds(), speed: p.running ? p.speed : 0, started: p.started, water: p.water, dose: p.dose };
  };

  useEffect(() => {
    const el = canvas.current!;
    const s = new BrewScene(el, live.current.kind);
    scene.current = s;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = 0;
    let visible = false;
    const loop = (now: number) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      s.step(dt, input());
      frame = requestAnimationFrame(loop);
    };
    const refresh = () => {
      cancelAnimationFrame(frame);
      last = 0;
      still.current = reduced.matches;
      if (reduced.matches) s.settle(input());
      else if (visible) frame = requestAnimationFrame(loop);
    };
    const size = new ResizeObserver(() => { s.resize(); if (still.current) s.settle(input()); else s.step(0, input()); });
    const seen = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; refresh(); }, { threshold: 0.25 });
    size.observe(el);
    seen.observe(el);
    reduced.addEventListener('change', refresh);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
      reduced.removeEventListener('change', refresh);
      s.dispose();
    };
  }, []);

  // сброс и новый старт собирают сцену заново
  const seconds = Math.floor(props.getSeconds());
  const before = useRef(seconds);
  useEffect(() => {
    if (seconds < before.current) scene.current?.restart();
    before.current = seconds;
    if (still.current) scene.current?.settle(input());
  }, [seconds, props.water, props.started]);

  return (
    <figure className="brew-scene">
      <canvas ref={canvas} role="img" aria-label={`${props.name}: заваривание на весах`} data-testid="brew-scene" />
    </figure>
  );
}
