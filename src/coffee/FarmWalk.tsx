import { useEffect, useRef, useState } from 'react';
import type { FarmLook, FarmScene } from './farmScene';
import { liteDefault } from '../landing/StaticDesk';

/** Около 60 ягод уходит на 15 г зёрен: в каждой два зерна. */
const CUP = 60;

/** Плантация: ходить между рядами и собирать спелые ягоды в корзину. */
export default function FarmWalk({ look, active, onBrew }: { look: FarmLook; active: boolean; onBrew: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const farm = useRef<FarmScene | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [total, setTotal] = useState(0);
  const [walked, setWalked] = useState(false);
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
    ? 'Ведите пальцем, чтобы осмотреться. Коснитесь земли, чтобы идти, и красных ягод, чтобы сорвать.'
    : 'Тяните мышью, чтобы осмотреться. Идите клавишами WASD или нажатием на землю. Красные ягоды срывайте нажатием.';
  return (
    <div className={`farm is-${state}`} data-testid="farm" data-picked={total}>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="application"
        aria-label="Кофейная плантация. Стрелки или WASD ходят, пробел срывает ближайшие спелые ягоды."
      />
      {state === 'loading' && <p className="farm__note">Идём на плантацию…</p>}
      {state === 'failed' && <p className="farm__note">Плантация не открылась: браузеру нужен WebGL. Панорама Google работает и без него.</p>}
      {state === 'ready' && (
        <>
          {!full && !say && !(walked && total > 0) && <p className="farm__hint">{hint}</p>}
          <div className="farm__hud">
            <p role="status">
              {say ? say.text : full ? 'На чашку хватит. Можно собирать дальше.' : total > 0 ? `${total} из ${CUP} ягод на одну чашку` : `На одну чашку нужно около ${CUP} ягод`}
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
