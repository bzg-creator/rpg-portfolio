import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { hasWebGL } from '../landing/StaticDesk';
import type { Origin } from './origins';
import { inMaps, panorama, PLACES } from './places';
import './visit.css';

const FarmWalk = lazy(() => import('./FarmWalk'));

/** Поездка в страну: настоящая панорама Google и плантация, где можно собрать кофе. */
export default function Visit({ origin, onClose, onBrew }: { origin: Origin; onClose: () => void; onBrew: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'street' | 'farm'>('street');
  /** Плантация остаётся, пока открыто окно: корзина не пропадает при переключении. */
  const [farmSeen, setFarmSeen] = useState(false);
  const [webgl] = useState(hasWebGL);
  const place = PLACES[origin.id]!;

  useEffect(() => {
    const el = dialog.current!;
    if (!el.open) el.showModal();
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = before;
    };
  }, []);

  const toFarm = () => {
    setFarmSeen(true);
    setMode('farm');
  };
  return (
    <dialog
      ref={dialog}
      className="visit"
      aria-labelledby="visit-title"
      data-testid="visit"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className="visit__head">
        <h2 id="visit-title">{origin.name}</h2>
        {webgl && (
          <div className="visit__modes" role="group" aria-label="Что показать">
            <button type="button" aria-pressed={mode === 'street'} onClick={() => setMode('street')}>Осмотреться</button>
            <button type="button" aria-pressed={mode === 'farm'} onClick={toFarm}>Собрать кофе</button>
          </div>
        )}
        <button type="button" className="visit__close" onClick={onClose}>К глобусу</button>
      </header>
      <div className="visit__stage">
        <div className="visit__street" hidden={mode !== 'street'}>
          <p>Загружаем панораму Google…</p>
          <iframe src={panorama(place)} title={`Панорама Google: ${place.where}`} allow="accelerometer; gyroscope; fullscreen" />
        </div>
        {farmSeen && (
          <div className="visit__farm" hidden={mode !== 'farm'}>
            <Suspense fallback={<p>Идём на плантацию…</p>}>
              <FarmWalk look={place.look} active={mode === 'farm'} onBrew={onBrew} />
            </Suspense>
          </div>
        )}
      </div>
      <footer className="visit__foot">
        {mode === 'street' ? (
          <>
            <p><b>{place.where}.</b> {place.see} {place.road ? 'По стрелкам на дороге можно идти дальше.' : 'Тяните картинку, чтобы осмотреться.'}</p>
            <a href={inMaps(place)} target="_blank" rel="noreferrer">Открыть в Google Картах</a>
          </>
        ) : (
          <p>Плантация нарисована в 3D, это не съёмка фермы. Небо и почва: Poly Haven, CC0.</p>
        )}
      </footer>
    </dialog>
  );
}
