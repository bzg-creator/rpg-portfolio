import { useCallback, useEffect, useRef, useState } from 'react';
import { liteDefault } from '../landing/StaticDesk';
import type { Globe, GlobeLabel } from './Globe';
import { CHECKED, distanceKm, noteColor, ORIGINS, SHOPS, type Lot, type Origin } from './origins';
import { FARM_PHOTOS } from './photos';
import './origins.css';

const BASE = `${import.meta.env.BASE_URL}coffee/`;
const km = (value: number) => (Math.round(value / 100) * 100).toLocaleString('ru-RU');

/** Плоская карта без WebGL и в облегчённом режиме: снимок между 40° ю. ш. и 56° с. ш. */
const FLAT = { north: 56, south: -40, west: -125, east: 90 };

function FlatMap({ selected, onPick }: { selected: string; onPick: (id: string) => void }) {
  const w = FLAT.east - FLAT.west;
  const h = FLAT.north - FLAT.south;
  return (
    <div className="flat-map" data-testid="coffee-flat" style={{ aspectRatio: `${w} / ${h}` }}>
      <img
        src={`${BASE}earth.webp`}
        alt=""
        style={{ width: `${(360 / w) * 100}%`, left: `${(-(FLAT.west + 180) / w) * 100}%`, top: `${(-(90 - FLAT.north) / h) * 100}%` }}
      />
      {ORIGINS.map((o) => (
        <button
          key={o.id}
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className={o.id === selected ? 'is-on' : undefined}
          style={{ left: `${((o.lots[0]!.lon - FLAT.west) / w) * 100}%`, top: `${((FLAT.north - o.lots[0]!.lat) / h) * 100}%` }}
          onClick={() => onPick(o.id)}
        >
          <span>{o.name}{o.id === selected && ': побывать там'}</span>
        </button>
      ))}
    </div>
  );
}

function LotCard({ origin, lot, onLot, onBrew, onVisit }: { origin: Origin; lot: Lot; onLot: (lot: Lot) => void; onBrew: () => void; onVisit: () => void }) {
  const shop = SHOPS[lot.shop];
  const photo = FARM_PHOTOS[origin.id];
  return (
    <article className="lot" aria-label={`Кофе ${origin.from}`} data-testid="coffee-lot">
      {photo && (
        <figure key={origin.id}>
          <img src={`${BASE}farms/${origin.id}.webp`} alt={photo.alt} width={840} height={304} />
        </figure>
      )}
      <div className="lot__body">
        <p className="lot__place">{origin.name}, {lot.region}</p>
        <h2>{lot.name}</h2>
        {origin.lots.length > 1 && (
          <div className="lot__tabs" role="group" aria-label={`Другой кофе ${origin.from}`}>
            {origin.lots.map((l) => (
              <button key={l.url} type="button" aria-pressed={l === lot} onClick={() => onLot(l)}>{l.name.split(',')[l.name.includes('анаэробная') ? 1 : 0]!.trim().replace(/^./, (c) => c.toUpperCase())}</button>
            ))}
          </div>
        )}
        <button type="button" className="lot__visit" onClick={onVisit}>Побывать там<span>Панорама Google и сбор кофе</span></button>
        <div className="bouquet">
          <div className="bouquet__colors" aria-hidden="true">
            {lot.notes.map((n) => <i key={n} style={{ background: noteColor(n) }} />)}
          </div>
          <p>{lot.notes.join(', ')}</p>
        </div>
        <dl>
          {lot.maker && <div><dt>{lot.maker.kind}</dt><dd>{lot.maker.name}</dd></div>}
          {lot.variety && <div><dt>Сорт</dt><dd>{lot.variety}</dd></div>}
          <div><dt>Обработка</dt><dd>{lot.process}</dd></div>
          <div><dt>Обжарка</dt><dd>{lot.roast}</dd></div>
          {lot.harvest && <div><dt>Урожай</dt><dd>{lot.harvest}</dd></div>}
          <div><dt>Оценка</dt><dd>{lot.score} из 100</dd></div>
        </dl>
        <div className="lot__shop">
          <p><b>{shop.name}</b>{shop.about} От района до города {shop.city} {km(distanceKm(lot, shop))} км по прямой.</p>
          <div>
            <strong>{lot.price}</strong>
            <a className="lot__buy" href={lot.url} target="_blank" rel="noreferrer">Заказать<span className="sr-only"> на сайте {shop.name}, откроется новая вкладка</span></a>
          </div>
          <small>Цена на {CHECKED}. Наличие смотрите в магазине.</small>
        </div>
        <button type="button" className="lot__brew" onClick={onBrew}>Как сварить</button>
      </div>
    </article>
  );
}

export interface Choice { origin: Origin; lot: Lot }

/** Нырок глобуса к ферме перед поездкой. */
const DIVE_MS = 900;

export function OriginsMap({ choice: { origin, lot }, onChoice, onBack, onBrew, visiting, onVisit }: { choice: Choice; onChoice: (next: Choice) => void; onBack: () => void; onBrew: () => void; visiting: boolean; onVisit: () => void }) {
  const [flat, setFlat] = useState(() => liteDefault().lite);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const labels = useRef(new Map<string, HTMLSpanElement>());
  const globe = useRef<Globe | null>(null);
  const current = useRef({ origin, lot });
  const hovered = useRef<string | null>(null);
  current.current = { origin, lot };

  const [diving, setDiving] = useState(false);
  const visitRef = useRef(onVisit);
  visitRef.current = onVisit;

  const visit = useCallback(() => {
    const g = globe.current;
    if (!g || matchMedia('(prefers-reduced-motion: reduce)').matches) return visitRef.current();
    setDiving(true);
    g.dive(current.current.lot, DIVE_MS);
  }, []);
  useEffect(() => {
    if (!diving) return;
    const t = window.setTimeout(() => {
      setDiving(false);
      visitRef.current();
    }, DIVE_MS - 120);
    return () => window.clearTimeout(t);
  }, [diving]);

  const pick = useCallback((id: string) => {
    // второе нажатие на ту же страну: едем туда
    if (id === current.current.origin.id) return visit();
    const next = ORIGINS.find((o) => o.id === id);
    if (!next) return;
    onChoice({ origin: next, lot: next.lots[0]! });
  }, [onChoice, visit]);

  /** Подписи поверх шара: выбранная и под курсором важнее, пересекающиеся скрываем. */
  const place = useCallback((points: GlobeLabel[]) => {
    const rank = (id: string) => (id === current.current.origin.id ? 0 : id === hovered.current ? 1 : 2);
    const taken: { x: number; y: number; w: number }[] = [];
    const pins = points.filter((p) => p.shown > 0.05);
    for (const p of [...points].sort((a, b) => rank(a.id) - rank(b.id))) {
      const el = labels.current.get(p.id);
      if (!el) continue;
      const w = el.offsetWidth;
      const y = p.y - 13;
      // подпись не ложится ни на другую подпись, ни на чужую метку
      const clear = (x: number) =>
        !taken.some((t) => x < t.x + t.w + 6 && t.x < x + w + 6 && Math.abs(t.y - y) < 25) &&
        !pins.some((o) => o !== p && o.x > x - 7 && o.x < x + w + 7 && Math.abs(o.y - p.y) < 19);
      const right = p.x + 14;
      const left = p.x - 14 - w;
      const x = clear(right) ? right : left;
      const free = p.shown > 0.05 && clear(x);
      if (free) taken.push({ x, y, w });
      el.style.opacity = free ? String(p.shown) : '0';
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }, []);

  useEffect(() => {
    if (flat) return;
    const el = canvas.current!;
    let dead = false;
    let clean = () => {};
    import('./Globe')
      .then(async ({ Globe }) => {
        if (dead) return;
        const g = new Globe(el, {
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
          onPick: pick,
          onHover: (id) => {
            hovered.current = id;
            el.style.cursor = id ? 'pointer' : '';
          },
          onLabels: place,
        });
        globe.current = g;
        const fit = () => (el.clientWidth > 900 ? g.place(0.435, 0.545, 0.76) : g.place(0.5, 0.5, 0.78));
        fit();
        const size = new ResizeObserver(fit);
        size.observe(el);
        const seen = new IntersectionObserver(([e]) => g.setVisible(e!.isIntersecting));
        seen.observe(el);
        clean = () => {
          size.disconnect();
          seen.disconnect();
          g.dispose();
          globe.current = null;
        };
        await g.load();
        if (dead) return;
        g.select(current.current.origin.id, current.current.lot);
        setReady(true);
      })
      .catch(() => {
        if (!dead) setFlat(true);
      });
    return () => {
      dead = true;
      clean();
    };
  }, [flat, pick, place]);

  useEffect(() => {
    if (ready && !visiting) globe.current?.select(origin.id, lot);
  }, [origin, lot, ready, visiting]);
  // под окном поездки глобус не рисуем
  useEffect(() => {
    if (ready) globe.current?.setVisible(!visiting);
  }, [ready, visiting]);

  const photo = FARM_PHOTOS[origin.id];
  return (
    <section className={`origins${flat ? ' origins--flat' : ''}${diving ? ' is-diving' : ''}`} aria-labelledby="origins-title">
      <header>
        <button type="button" onClick={onBack}>← К рабочему столу</button>
        <button type="button" onClick={onBrew}>Рецепты</button>
      </header>
      <div className="origins__intro">
        <h1 id="origins-title">Откуда кофе</h1>
        <p>Выберите страну. Покажу зерно, где его купить, и отвезу туда, где оно растёт.</p>
      </div>
      <div className={`origins__stage${ready ? ' is-ready' : ''}`} ref={stage} data-testid="coffee-globe">
        {flat ? (
          <FlatMap selected={origin.id} onPick={pick} />
        ) : (
          <>
            <canvas ref={canvas} aria-hidden="true" />
            <div className="origins__labels" aria-hidden="true">
              {ORIGINS.map((o) => (
                <span key={o.id} className={o === origin ? 'is-on' : undefined} onClick={o === origin ? visit : undefined} ref={(el) => { if (el) labels.current.set(o.id, el); }}>{o.name}{o === origin && ': побывать там'}</span>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="origins__list" role="group" aria-label="Страны">
        {ORIGINS.map((o) => (
          <button key={o.id} type="button" aria-pressed={o === origin} onClick={() => { if (o !== origin) pick(o.id); }}>{o.name}</button>
        ))}
      </div>
      <LotCard origin={origin} lot={lot} onLot={(next) => onChoice({ origin, lot: next })} onBrew={onBrew} onVisit={visit} />
      <p className="sr-only" role="status">{origin.name}: {lot.name}</p>
      <p className="origins__credit">
        Снимок Земли: NASA. Границы: Natural Earth.{photo && <> Фото: <a href={photo.url} target="_blank" rel="noreferrer">{photo.author}</a>, {photo.license}.</>}
      </p>
    </section>
  );
}
