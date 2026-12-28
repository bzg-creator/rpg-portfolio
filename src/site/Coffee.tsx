import { useCallback, useEffect, useRef, useState } from 'react';
import { OriginsMap } from '../coffee/OriginsMap';
import { BrewCanvas } from '../coffee/BrewCanvas';
import type { BrewKind } from '../coffee/brewScene';
import { backOr } from './router';
import './coffee.css';

interface Brew {
  kind: BrewKind;
  name: string;
  grind: string;
  temperature: number;
  ratio: number;
  tip: string;
  steps: (water: number, dose: number) => { at: number; text: string }[];
}

const brews: Brew[] = [
  {
    kind: 'cone', name: 'Воронка', grind: 'Средний', temperature: 94, ratio: 16,
    tip: 'Промойте бумажный фильтр горячей водой, слейте её и засыпьте кофе. Слегка встряхните воронку, чтобы разровнять слой.',
    steps: (water, dose) => [
      { at: 0, text: `Смочите весь кофе. На весах должно быть ${Math.round(dose * 3)} г воды.` },
      { at: 35, text: `Лейте тонкой струёй от центра к краям до отметки ${Math.round(water * 0.6)} г.` },
      { at: 85, text: `Долейте воду до ${water} г. Слегка покачайте воронку и дайте воде стечь.` },
      { at: 180, text: 'Снимите воронку, перемешайте напиток и дайте ему немного остыть.' },
    ],
  },
  {
    kind: 'press', name: 'Френч-пресс', grind: 'Крупный', temperature: 95, ratio: 15,
    tip: 'Прогрейте колбу и засыпьте кофе. Поршень оставьте в верхнем положении до конца заваривания.',
    steps: (water) => [
      { at: 0, text: `Залейте ${water} г воды, мягко перемешайте и накройте крышкой.` },
      { at: 210, text: 'Снимите крышку, ложкой разбейте корочку и уберите пенку.' },
      { at: 240, text: 'Медленно опустите поршень и сразу перелейте весь кофе в чашку.' },
    ],
  },
  {
    kind: 'cup', name: 'В чашке', grind: 'Средний', temperature: 93, ratio: 17,
    tip: 'Возьмите чашку с запасом объёма, насыпьте молотый кофе и поставьте на весы. Обнулите их перед стартом.',
    steps: (water) => [
      { at: 0, text: `Залейте кофе круговым движением. Остановитесь на ${water} г воды.` },
      { at: 240, text: 'Размешайте корочку ложкой. Снимите пенку и дайте гуще осесть.' },
      { at: 360, text: 'Кофе готов. Пейте небольшими глотками, оставив осадок на дне.' },
    ],
  },
];

function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Быстрый показ укладывает весь рецепт в это время. */
const PREVIEW_S = 20;

/** Часы рецепта: base — накоплено до паузы, since — когда пустили в последний раз. */
interface Clock { base: number; since: number | null; speed: number }
const read = (c: Clock) => (c.base + (c.since === null ? 0 : Math.max(0, Date.now() - c.since) * c.speed)) / 1000;
const IDLE: Clock = { base: 0, since: null, speed: 1 };

export default function Coffee() {
  const [method, setMethod] = useState(brews[0]!);
  const [water, setWater] = useState(250);
  const [clock, setClock] = useState<Clock>(IDLE);
  const [, tick] = useState(0);
  const recipe = useRef<HTMLHeadingElement>(null);
  const dose = Math.round(water * 10 / method.ratio) / 10;
  const steps = method.steps(water, dose);
  const duration = steps[steps.length - 1]!.at;
  const seconds = Math.min(duration, Math.floor(read(clock)));
  const done = seconds >= duration;
  const running = clock.since !== null && !done;
  const touched = clock.since !== null || clock.base > 0;
  const preview = clock.speed > 1;
  const current = steps.reduce((index, step, i) => seconds >= step.at ? i : index, 0);
  const getSeconds = useCallback(() => Math.min(duration, read(clock)), [clock, duration]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => tick((n) => n + 1), preview ? 80 : 250);
    return () => window.clearInterval(timer);
  }, [running, preview]);

  const start = (speed: number) => setClock({ base: 0, since: Date.now(), speed });
  const back = () => backOr({ view: 'landing' });
  const toRecipe = () => {
    recipe.current?.focus({ preventScroll: true });
    recipe.current?.closest('section')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  useEffect(() => {
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') back();
    }
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, []);

  function primary() {
    if (done || !touched) start(1);
    else if (running) setClock({ ...clock, base: read(clock) * 1000, since: null });
    else setClock({ ...clock, since: Date.now() });
  }
  const label = !touched || (done && preview) ? 'Начать заваривание' : done ? 'Ещё чашку' : running ? 'Пауза' : 'Продолжить';

  return (
    <main className="coffee">
      <OriginsMap onBack={back} onBrew={toRecipe} />
      <section className="brew" aria-label="Рецепт заваривания">
        <header className="brew-head">
          <h2 ref={recipe} tabIndex={-1}>Кофе дома</h2>
          <div role="group" aria-label="Способ заваривания" className="brew-methods">
            {brews.map((brew) => (
              <button key={brew.name} type="button" aria-pressed={method === brew} onClick={() => { setMethod(brew); setClock(IDLE); }}>{brew.name}</button>
            ))}
          </div>
        </header>
        <BrewCanvas key={method.kind} kind={method.kind} name={method.name} water={water} dose={dose} running={running} started={touched} speed={clock.speed} getSeconds={getSeconds} />
        <div className="brew-recipe">
          <div className="brew-timer">
            <span role="timer" aria-label="Осталось времени">{time(duration - seconds)}</span>
            <button type="button" className="brew-start" onClick={primary}>{label}</button>
            {running || (touched && !done)
              ? <button type="button" className="brew-second" onClick={() => setClock(IDLE)}>Сбросить</button>
              : <button type="button" className="brew-second" onClick={() => start(duration / PREVIEW_S)}>Показать за {PREVIEW_S} секунд</button>}
          </div>
          <progress value={seconds} max={duration} aria-label="Время заваривания" />
          <p className="sr-only" role="status">{steps[current]!.text}</p>
          <ol>
            {steps.map(({ at, text }, i) => (
              <li key={at} aria-current={current === i ? 'step' : undefined} data-past={i < current || undefined}><b>{time(at)}</b>{text}</li>
            ))}
          </ol>
          <label className="brew-water">Вода <strong>{water} мл</strong>
            <input type="range" min={150} max={500} step={25} value={water} aria-label="Вода в миллилитрах" onChange={e => setWater(e.currentTarget.valueAsNumber)} style={{ '--fill': `${((water - 150) / 350) * 100}%` } as React.CSSProperties} />
          </label>
          <dl>
            <div><dt>Кофе</dt><dd>{dose.toLocaleString('ru-RU')} г</dd></div>
            <div><dt>Температура</dt><dd>{method.temperature} °C</dd></div>
            <div><dt>Помол</dt><dd>{method.grind}</dd></div>
          </dl>
          <p>{method.tip}</p>
        </div>
      </section>
    </main>
  );
}
