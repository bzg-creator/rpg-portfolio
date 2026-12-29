import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { OriginsMap, type Choice } from '../coffee/OriginsMap';
import { ORIGINS, SHOPS } from '../coffee/origins';
import { GEAR, GEAR_CHECKED } from '../coffee/gear';
import { BrewCanvas } from '../coffee/BrewCanvas';
import type { BrewKind } from '../coffee/brewScene';
import { backOr, navigate, parseHash, useRoute } from './router';
import './coffee.css';

const Visit = lazy(() => import('../coffee/Visit'));

interface Brew {
  kind: BrewKind;
  name: string;
  grind: string;
  temperature: number;
  ratio: number;
  /** Сколько воды влезает в посуду из кадра. */
  most: number;
  tip: string;
  steps: (water: number, dose: number) => { at: number; text: string }[];
}

const brews: Brew[] = [
  {
    kind: 'cone', name: 'Воронка', grind: 'Средний', temperature: 94, ratio: 16, most: 500,
    tip: 'Промойте бумажный фильтр горячей водой, слейте её и засыпьте кофе. Слегка встряхните воронку, чтобы разровнять слой.',
    steps: (water, dose) => [
      { at: 0, text: `Смочите весь кофе. На весах должно быть ${Math.round(dose * 3)} г воды.` },
      { at: 35, text: `Лейте тонкой струёй от центра к краям до отметки ${Math.round(water * 0.6)} г.` },
      { at: 85, text: `Долейте воду до ${water} г. Слегка покачайте воронку и дайте воде стечь.` },
      { at: 180, text: 'Снимите воронку, перемешайте напиток и дайте ему немного остыть.' },
    ],
  },
  {
    kind: 'press', name: 'Френч-пресс', grind: 'Крупный', temperature: 95, ratio: 15, most: 500,
    tip: 'Прогрейте колбу и засыпьте кофе. Поршень оставьте в верхнем положении до конца заваривания.',
    steps: (water) => [
      { at: 0, text: `Залейте ${water} г воды, мягко перемешайте и накройте крышкой.` },
      { at: 210, text: 'Снимите крышку, ложкой разбейте корочку и уберите пенку.' },
      { at: 240, text: 'Медленно опустите поршень и сразу перелейте весь кофе в чашку.' },
    ],
  },
  {
    kind: 'cup', name: 'В чашке', grind: 'Средний', temperature: 93, ratio: 17, most: 300,
    tip: 'Насыпьте молотый кофе в стакан и поставьте на весы. Обнулите их перед стартом.',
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

/** Что стоит в кадре: марка, модель, цена и магазин. Зерно — то, что выбрано на глобусе. */
function GearList({ method, choice: { origin, lot }, onBeans }: { method: Brew; choice: Choice; onBeans: () => void }) {
  return (
    <section className="gear" aria-labelledby="gear-title">
      <header>
        <h2 id="gear-title">Что в кадре</h2>
        <p>Настоящие вещи для способа «{method.name}». Их можно купить в Казахстане.</p>
      </header>
      <ul>
        <li className="gear-beans">
          <img src="/coffee/gear/beans.webp" alt="" width={640} height={640} loading="lazy" />
          <div>
            <p className="gear-role">Зерно</p>
            <button type="button" onClick={onBeans}>Другое зерно</button>
            <h3>{lot.name}</h3>
            <p>{origin.name}: {lot.notes.join(', ')}.</p>
            <p className="gear-price">{lot.price}</p>
            <a href={lot.url} target="_blank" rel="noreferrer">{SHOPS[lot.shop].name}<span className="sr-only">: {lot.name}, откроется в новой вкладке</span></a>
          </div>
        </li>
        {GEAR[method.kind].map((item) => (
          <li key={item.id}>
            <img src={`/coffee/gear/${item.id}.webp`} alt="" width={640} height={640} loading="lazy" />
            <div>
              <p className="gear-role">{item.role}</p>
              <h3>{item.brand} {item.model}</h3>
              <p>{item.why}</p>
              <p className="gear-price">{item.price}</p>
              <a href={item.url} target="_blank" rel="noreferrer">{item.shop}<span className="sr-only">: {item.brand} {item.model}, откроется в новой вкладке</span></a>
            </div>
          </li>
        ))}
      </ul>
      <p className="gear-note">Цены сверены {GEAR_CHECKED}, в магазине могут измениться. Сцена и картинки: мои 3D-модели по реальным вещам. Текстуры: Poly Haven, CC0.</p>
    </section>
  );
}

export default function Coffee() {
  const [method, setMethod] = useState(brews[0]!);
  const { placeId } = useRoute();
  const visited = ORIGINS.find((o) => o.id === placeId);
  const [choice, setChoice] = useState<Choice>(() => {
    const origin = visited ?? ORIGINS[0]!;
    return { origin, lot: origin.lots[0]! };
  });
  const [wanted, setWater] = useState(250);
  const water = Math.min(wanted, method.most);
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
  const toGlobe = () => document.getElementById('origins-title')?.closest('section')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const toRecipe = () => {
    recipe.current?.focus({ preventScroll: true });
    recipe.current?.closest('section')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  // поездка по прямой ссылке или кнопкой «Вперёд»: глобус показывает ту же страну
  useEffect(() => {
    if (visited) setChoice((c) => (c.origin === visited ? c : { origin: visited, lot: visited.lots[0]! }));
  }, [visited]);
  /** Собрали на чашку: закрываем поездку и ведём к рецепту. */
  const brewAfter = useRef(false);
  useEffect(() => {
    if (visited || !brewAfter.current) return;
    brewAfter.current = false;
    toRecipe();
  }, [visited]);
  const leave = () => backOr({ view: 'coffee' });
  useEffect(() => {
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !parseHash(location.hash).placeId) back();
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
      <OriginsMap choice={choice} onChoice={setChoice} onBack={back} onBrew={toRecipe} visiting={!!visited} onVisit={() => navigate({ view: 'coffee', placeId: choice.origin.id })} />
      {visited && (
        <Suspense fallback={null}>
          <Visit key={visited.id} origin={visited} onClose={leave} onBrew={() => { brewAfter.current = true; leave(); }} />
        </Suspense>
      )}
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
            <input type="range" min={150} max={method.most} step={25} value={water} aria-label="Вода в миллилитрах" onChange={e => setWater(e.currentTarget.valueAsNumber)} style={{ '--fill': `${((water - 150) / (method.most - 150)) * 100}%` } as React.CSSProperties} />
          </label>
          <dl>
            <div><dt>Кофе</dt><dd>{dose.toLocaleString('ru-RU')} г</dd></div>
            <div><dt>Температура</dt><dd>{method.temperature} °C</dd></div>
            <div><dt>Помол</dt><dd>{method.grind}</dd></div>
          </dl>
          <p>{method.tip}</p>
        </div>
      </section>
      <GearList method={method} choice={choice} onBeans={toGlobe} />
    </main>
  );
}
