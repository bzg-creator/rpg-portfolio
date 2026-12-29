import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { FarmLook, FarmScene } from './farmScene';
import { liteDefault } from '../landing/StaticDesk';

/** Около 60 ягод уходит на 15 г зёрен: в каждой два зерна. */
const CUP = 60;

/** Радиус хода стика, px. */
const STICK = 44;

/** Стик под большой палец: ведёт в любую сторону, чем дальше от центра, тем быстрее. */
function Stick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - box.left - box.width / 2) / STICK;
    let y = (e.clientY - box.top - box.height / 2) / STICK;
    const len = Math.hypot(x, y);
    if (len > 1) [x, y] = [x / len, y / len];
    setAt({ x, y });
    // мёртвая зона в центре: палец не обязан стоять точно
    onMove(len < 0.14 ? 0 : x, len < 0.14 ? 0 : -y);
  };
  const stop = () => {
    setAt(null);
    onMove(0, 0);
  };
  return (
    <div
      className="farm__stick"
      data-testid="farm-stick"
      aria-hidden="true"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => { if (at) move(e); }}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      <i className={at ? 'is-held' : undefined} style={{ transform: `translate(${(at?.x ?? 0) * STICK}px, ${(at?.y ?? 0) * STICK}px)` }} />
    </div>
  );
}

/** Плантация: ходить между рядами и собирать спелые ягоды в корзину. */
export default function FarmWalk({ look, active, onBrew }: { look: FarmLook; active: boolean; onBrew: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const farm = useRef<FarmScene | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [total, setTotal] = useState(0);
  const [walked, setWalked] = useState(false);
  const [looking, setLooking] = useState(false);
  const [say, setSay] = useState<{ id: number; text: string } | null>(null);
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);
  const on = useRef(active);
  on.current = active;

  useEffect(() => {
    const el = canvas.current!;
    let dead = false;
    let clean = () => {};
    import('./farmScene')
      .then(async ({ FarmScene }) => {
        if (dead) return;
        const scene = new FarmScene(el, {
          look,
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          light: matchMedia('(pointer: coarse)').matches || liteDefault().lite,
          onPick: (n) => {
            setTotal(n);
            setSay(null);
          },
          onGreen: () => setSay({ id: Date.now(), text: 'Эти ещё зелёные, пусть дозреют.' }),
          onWalk: () => setWalked(true),
          onLook: setLooking,
        });
        farm.current = scene;
        const size = new ResizeObserver(() => scene.resize());
        size.observe(el);
        clean = () => {
          size.disconnect();
          scene.dispose();
          farm.current = null;
        };
        await scene.load();
        if (dead) return;
        scene.setActive(on.current);
        setState('ready');
        if (on.current) el.focus({ preventScroll: true });
      })
      .catch(() => {
        if (!dead) setState('failed');
      });
    return () => {
      dead = true;
      clean();
    };
  }, [look]);

  useEffect(() => {
    farm.current?.setActive(active);
  }, [active]);

  useEffect(() => {
    if (!say) return;
    const t = window.setTimeout(() => setSay(null), 2600);
    return () => window.clearTimeout(t);
  }, [say]);

  const full = total >= CUP;
  const hint = touch
    ? 'Стик слева ведёт вперёд, палец по экрану поворачивает голову. Коснитесь красных ягод, чтобы сорвать.'
    : looking
      ? 'Идите клавишами WASD или держите кнопку мыши. Shift ускоряет шаг. Кольцо отмечает ягоды: нажмите, чтобы сорвать.'
      : 'Нажмите на картинку, чтобы осматриваться мышью. Идите клавишами WASD или стрелками.';
  return (
    <div className={`farm is-${state}${touch ? ' is-touch' : ''}${looking ? ' is-looking' : ''}`} data-testid="farm" data-picked={total}>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="application"
        aria-label="Кофейная плантация. Стрелки или WASD ходят, Shift ускоряет, пробел срывает ближайшие спелые ягоды."
      />
      {state === 'loading' && <p className="farm__note">Идём на плантацию…</p>}
      {state === 'failed' && <p className="farm__note">Плантация не открылась: браузеру нужен WebGL. Панорама Google работает и без него.</p>}
      {state === 'ready' && (
        <>
          {!full && !say && !(walked && total > 0) && <p className="farm__hint">{hint}</p>}
          {looking && <i className="farm__dot" aria-hidden="true" />}
          {touch && <Stick onMove={(x, y) => farm.current?.setStick(x, y)} />}
          <div className="farm__hud">
            <p role="status">
              {say ? say.text : full ? (looking ? 'На чашку хватит. Esc вернёт курсор.' : 'На чашку хватит. Можно собирать дальше.') : total > 0 ? `${total} из ${CUP} ягод на одну чашку${looking ? '. Esc вернёт курсор' : ''}` : `На одну чашку нужно около ${CUP} ягод`}
            </p>
            {full ? (
              <button type="button" className="farm__go" onClick={onBrew}>Как сварить</button>
            ) : (
              <button type="button" className="farm__go" onClick={() => {
                if (!farm.current?.pickNearest()) setSay({ id: Date.now(), text: 'Рядом спелых нет. Повернитесь к кустам или пройдите дальше.' });
              }}>Сорвать</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
