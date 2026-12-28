import { useEffect, useRef, useState } from 'react';
import { OriginsMap } from '../coffee/OriginsMap';
import { backOr } from './router';
import './coffee.css';

interface Brew {
  name: string;
  grind: string;
  temperature: number;
  ratio: number;
  tip: string;
  steps: (water: number, dose: number) => { at: number; text: string }[];
}

const brews: Brew[] = [
  {
    name: 'Воронка', grind: 'Средний', temperature: 94, ratio: 16,
    tip: 'Промойте бумажный фильтр горячей водой, слейте её и засыпьте кофе. Слегка встряхните воронку, чтобы разровнять слой.',
    steps: (water, dose) => [
      { at: 0, text: `Смочите весь кофе. На весах должно быть ${Math.round(dose * 3)} г воды.` },
      { at: 35, text: `Лейте тонкой струёй от центра к краям до отметки ${Math.round(water * 0.6)} г.` },
      { at: 85, text: `Долейте воду до ${water} г. Слегка покачайте воронку и дайте воде стечь.` },
      { at: 180, text: 'Снимите воронку, перемешайте напиток и дайте ему немного остыть.' },
    ],
  },
  {
    name: 'Френч-пресс', grind: 'Крупный', temperature: 95, ratio: 15,
    tip: 'Прогрейте колбу и засыпьте кофе. Поршень оставьте в верхнем положении до конца заваривания.',
    steps: (water) => [
      { at: 0, text: `Залейте ${water} г воды, мягко перемешайте и накройте крышкой.` },
      { at: 210, text: 'Снимите крышку, ложкой разбейте корочку и уберите пенку.' },
      { at: 240, text: 'Медленно опустите поршень и сразу перелейте весь кофе в чашку.' },
    ],
  },
  {
    name: 'В чашке', grind: 'Средний', temperature: 93, ratio: 17,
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

function Timer({ steps }: { steps: ReturnType<Brew['steps']> }) {
  const duration = steps[steps.length - 1]!.at;
  const [started, setStarted] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const seconds = Math.floor(elapsed / 1000);
  const done = seconds >= duration;
  const current = steps.reduce((index, step, i) => seconds >= step.at ? i : index, 0);

  useEffect(() => {
    if (started === null || done) return;
    const timer = window.setInterval(() => setElapsed(Math.max(0, Date.now() - started)), 250);
    return () => window.clearInterval(timer);
  }, [started, done]);

  function reset() {
    setStarted(null);
    setElapsed(0);
  }

  return (
    <div className="brew-guide">
      <div className="brew-timer">
        <span role="timer" aria-label="Осталось времени">{time(Math.max(0, duration - seconds))}</span>
        <button type="button" className="brew-start" onClick={() => {
          if (done) reset();
          else if (started !== null) {
            setElapsed(Date.now() - started);
            setStarted(null);
          } else setStarted(Date.now() - elapsed);
        }}>
          {done ? 'Ещё чашку' : started !== null ? 'Пауза' : elapsed > 0 ? 'Продолжить' : 'Начать заваривание'}
        </button>
        {!done && (started !== null || elapsed > 0) && <button className="brew-reset" onClick={reset}>Сбросить</button>}
      </div>
      <progress value={Math.min(seconds, duration)} max={duration} aria-label="Время заваривания" />
      <p className="sr-only" role="status">{steps[current]!.text}</p>
      <ol>
        {steps.map(({ at, text }, i) => (
          <li key={at} aria-current={current === i ? 'step' : undefined}><b>{time(at)}</b>{text}</li>
        ))}
      </ol>
    </div>
  );
}

export default function Coffee() {
  const [method, setMethod] = useState(brews[0]!);
  const [water, setWater] = useState(250);
  const recipe = useRef<HTMLHeadingElement>(null);
  const dose = Math.round(water * 10 / method.ratio) / 10;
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
  return (
    <main className="coffee">
      <OriginsMap onBack={back} onBrew={toRecipe} />
      <section className="brew" aria-label="Рецепт заваривания">
        <div className="brew-layout">
          <figure>
            <img src={`${import.meta.env.BASE_URL}projects/coffee.webp`} alt="Кофе в бордовой керамической кружке на утреннем солнце" loading="lazy" />
          </figure>
          <div className="brew-recipe">
            <h2 ref={recipe} tabIndex={-1}>Кофе дома</h2>
            <div role="group" aria-label="Способ заваривания" className="brew-methods">
              {brews.map((brew) => <button key={brew.name} aria-pressed={method === brew} onClick={() => setMethod(brew)}>{brew.name}</button>)}
            </div>
            <label className="brew-water">Вода <strong>{water} мл</strong>
              <input type="range" min={150} max={500} step={25} value={water} aria-label="Вода в миллилитрах" onChange={e => setWater(e.currentTarget.valueAsNumber)} />
            </label>
            <dl>
              <div><dt>Кофе</dt><dd>{dose.toLocaleString('ru-RU')} г</dd></div>
              <div><dt>Температура</dt><dd>{method.temperature}°</dd></div>
              <div><dt>Помол</dt><dd>{method.grind}</dd></div>
            </dl>
            <p>{method.tip}</p>
            <Timer key={method.name} steps={method.steps(water, dose)} />
          </div>
        </div>
      </section>
    </main>
  );
}
