import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { arrive, bestRoute, CITIES, isStreet, parseCity, type TaxiState } from './logic';
import type { GameProps } from './GameDialog';

const KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
};
const PAD: Array<[string, string, string]> = [['ArrowUp', 'Вверх', 'M12 19V5m-6 6 6-6 6 6'], ['ArrowLeft', 'Влево', 'M19 12H5m6-6-6 6 6 6'], ['ArrowDown', 'Вниз', 'M12 5v14m-6-6 6 6 6-6'], ['ArrowRight', 'Вправо', 'M5 12h14m-6-6 6 6-6 6']];
const NAMES = ['1', '2'] as const;
const art = (key: string) => `url(${import.meta.env.BASE_URL}assets/${key}.png)`;
const HOUSES = ['buildings/house-red', 'buildings/library', 'buildings/workshop'];
const PEOPLE = ['characters/villager', 'characters/elder'];

export default function Taxi({ onFinish }: GameProps) {
  const [level, setLevel] = useState(0);
  const city = useMemo(() => parseCity(CITIES[level]!), [level]);
  const best = useMemo(() => bestRoute(city), [city]);
  const [state, setState] = useState<TaxiState>(() => arrive(city, city.taxi, [0, 0]));
  const [steps, setSteps] = useState(0);
  const [extra, setExtra] = useState(0);
  const [turn, setTurn] = useState(0);
  const cityRef = useRef<HTMLDivElement>(null);
  // клавиши работают сразу; кадр ждём, потому что окно при открытии само ставит фокус на крестик
  useEffect(() => {
    const id = requestAnimationFrame(() => cityRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [level]);
  const done = state.rides.every((r) => r === 2);

  function start(n: number) {
    const c = parseCity(CITIES[n]!);
    setLevel(n);
    setState(arrive(c, c.taxi, [0, 0]));
    setSteps(0);
    setTurn(0);
  }
  function go([dx, dy]: [number, number]) {
    const at = { x: state.at.x + dx, y: state.at.y + dy };
    if (done || !isStreet(city, at)) return;
    setState(arrive(city, at, state.rides));
    setSteps(steps + 1);
    setTurn(dx > 0 ? 0 : dx < 0 ? 180 : dy > 0 ? 90 : -90);
  }
  function onKeyDown(e: KeyboardEvent) {
    const d = KEYS[e.code];
    if (!d) return;
    e.preventDefault();
    go(d);
  }
  function next() {
    const total = extra + steps - best;
    if (level === CITIES.length - 1) return onFinish(total, total === 0 ? 'Все три смены по кратчайшему маршруту.' : `За три смены лишних клеток: ${total}.`);
    setExtra(total);
    start(level + 1);
  }

  const cell = (s: { x: number; y: number }) => ({ left: `${(s.x / city.w) * 100}%`, top: `${(s.y / city.h) * 100}%`, width: `${100 / city.w}%`, height: `${100 / city.h}%` });
  const riding = state.rides.indexOf(1);
  const say = done
    ? steps === best ? `Доехали за ${steps}. Короче нельзя.` : `Доехали за ${steps}. Можно было за ${best}.`
    : riding >= 0 ? `В машине пассажир ${NAMES[riding]}. Его адрес отмечен флажком ${NAMES[riding]}.` : 'Заберите пассажира.';

  return (
    <div data-testid="game-taxi" data-best={best}>
      <p className="game__rule">Стрелки, WASD или кнопки ниже. Подъехали к пассажиру, и он сел сам.</p>
      <p className="game__count">Смена {level + 1} из {CITIES.length}. Проехали клеток: {steps}</p>
      <div
        ref={cityRef}
        className="city"
        role="application"
        aria-label="Карта города. Стрелки ведут машину."
        tabIndex={0}
        style={{ aspectRatio: `${city.w} / ${city.h}` }}
        onKeyDown={onKeyDown}
      >
        {city.walls.map((wall, i) => wall && <span key={i} className="city__house" style={cell({ x: i % city.w, y: Math.floor(i / city.w) })}><i style={{ backgroundImage: art(HOUSES[i % 3]!) }} /></span>)}
        {city.to.map((s, i) => <span key={`t${i}`} className={`city__flag city__p${i}${state.rides[i] === 2 ? ' is-done' : ''}`} style={cell(s)}><b>{NAMES[i]}</b></span>)}
        {city.from.map((s, i) => state.rides[i] === 0 && <span key={`f${i}`} className={`city__person city__p${i}`} style={cell(s)}><i style={{ backgroundImage: art(PEOPLE[i]!) }} /><b>{NAMES[i]}</b></span>)}
        <span className="city__taxi" style={cell(state.at)}>
          <svg viewBox="0 0 32 32" style={{ transform: `rotate(${turn}deg)` }} aria-hidden="true">
            <rect x="3" y="8" width="26" height="16" rx="5" fill="#f2b632" stroke="#241a26" strokeWidth="2" />
            <path d="M20 10.5v11l3.5-2v-7zM11 10.5v11l-3-2v-7z" fill="#35506b" />
            <path d="M14 13h4v6h-4z" fill="#241a26" />
          </svg>
        </span>
      </div>
      <p className="game__say" role="status">{say}</p>
      <div className="game__actions">
        {done ? (
          <button type="button" className="btn btn--primary" autoFocus onClick={next}>{level === CITIES.length - 1 ? 'Итог' : 'Следующая смена'}</button>
        ) : (
          <>
            <div className="pad" onKeyDown={onKeyDown}>
              {PAD.map(([code, label, d]) => (
                <button key={code} type="button" className="icon-btn" aria-label={label} onClick={() => go(KEYS[code]!)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
                </button>
              ))}
            </div>
            <button type="button" className="btn" disabled={steps === 0} onClick={() => start(level)}>Смену заново</button>
          </>
        )}
      </div>
    </div>
  );
}
