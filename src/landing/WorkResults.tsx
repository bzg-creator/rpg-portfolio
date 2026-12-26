import { useEffect, useRef, useState, type RefObject } from 'react';
import { RESULTS } from '../data/profile';
import { prefersReducedMotion } from './easing';

/** Становится true один раз, когда блок хорошо виден. */
function useSeen<T extends HTMLElement>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current || seen) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setSeen(true), { threshold: 0.6 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen];
}

const seconds = (n: number) => `${n.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} с`;

/** Запрос до и после индекса идёт в реальном времени: новый успевает за 0,8 с, старый ещё полминуты в пути. */
function QueryRace() {
  const { before, after } = RESULTS.query;
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [still] = useState(prefersReducedMotion);
  const [run, setRun] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const started = seen || still;

  useEffect(() => {
    if (!started) return;
    if (still) return setElapsed(before);
    const t0 = performance.now();
    setElapsed(0);
    const id = window.setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      setElapsed(Math.min(t, before));
      if (t >= before) window.clearInterval(id);
    }, 100);
    return () => window.clearInterval(id);
  }, [started, still, run, before]);

  const lane = (label: string, total: number, fast: boolean) => (
    <div className={`race__lane${fast ? ' race__lane--fast' : ''}`}>
      <span>{label}</span>
      <span className="race__time" aria-hidden="true">{seconds(Math.min(elapsed, total))}</span>
      <span className="sr-only">{seconds(total)}</span>
      <div className="race__track">
        <i key={run} style={started ? { animationDuration: still ? '1ms' : `${total}s` } : { animation: 'none' }} />
      </div>
    </div>
  );

  return (
    <div className="race" ref={ref} data-testid="query-race">
      <h3 className="result__title">Один запрос к таблице в {RESULTS.query.rows}</h3>
      {lane('Поиск по индексу', after, true)}
      {lane('Полный проход таблицы', before, false)}
      <p className="result__note">
        Полосы идут в реальном времени.{' '}
        {!still && <button type="button" onClick={() => setRun((n) => n + 1)}>Запустить ещё раз</button>}
      </p>
    </div>
  );
}

/** Каждая точка — ложное срабатывание проверки по санкционным спискам; остаются те, что были после переделки. */
function FalseAlarms() {
  const { before, after } = RESULTS.alarms;
  const [ref, seen] = useSeen<HTMLDivElement>();
  // оставшиеся точки разбросаны равномерно, а не стоят рядом
  const kept = new Set(Array.from({ length: after }, (_, i) => Math.floor(((i + 0.5) * before) / after)));
  return (
    <div className={`alarms${seen ? ' is-seen' : ''}`} ref={ref}>
      <h3 className="result__title">Ложных срабатываний было {before}, стало {after}</h3>
      <div className="alarms__dots" aria-hidden="true">
        {Array.from({ length: before }, (_, i) => (
          <i key={i} className={kept.has(i) ? 'is-kept' : undefined} style={{ transitionDelay: `${300 + ((i * 53) % before) * 5}ms` }} />
        ))}
      </div>
      <p className="result__note">Проверка клиентов по санкционным спискам</p>
    </div>
  );
}

export function WorkResults() {
  return (
    <div className="results">
      <QueryRace />
      <FalseAlarms />
    </div>
  );
}
