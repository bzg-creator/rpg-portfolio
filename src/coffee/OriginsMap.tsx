import { useCallback, useEffect, useRef, useState } from 'react';
import { liteDefault } from '../landing/StaticDesk';
import type { Globe, GlobeLabel } from './Globe';
import { CHECKED, distanceKm, inTenge, noteColor, ORIGINS, SHOPS, type Lot, type Origin } from './origins';
import { FARM_PHOTOS } from './photos';
import './origins.css';

const BASE = `${import.meta.env.BASE_URL}coffee/`;
const km = (value: number) => (Math.round(value / 100) * 100).toLocaleString('ru-RU');

/** Плоская карта без WebGL и в облегчённом режиме: окно в 215° долготы, выбранная страна ближе к середине. */
const FLAT = { north: 56, south: -40, wide: 215 };

function FlatMap({ selected, onPick }: { selected: string; onPick: (id: string) => void }) {
  const w = FLAT.wide;
  const lon = ORIGINS.find((o) => o.id === selected)!.lots[0]!.lon;
  const west = Math.max(-180, Math.min(180 - w, lon - w / 2));
  const h = FLAT.north - FLAT.south;
  return (
    <div className="flat-map" data-testid="coffee-flat" style={{ aspectRatio: `${w} / ${h}` }}>
      <img
        src={`${BASE}earth.webp`}
        alt=""
        style={{ width: `${(360 / w) * 100}%`, left: `${(-(west + 180) / w) * 100}%`, top: `${(-(90 - FLAT.north) / h) * 100}%` }}
      />
      {ORIGINS.map((o) => (
        <button
          key={o.id}
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className={o.id === selected ? `is-on${(o.lots[0]!.lon - west) / w > 0.55 ? ' is-east' : ''}` : undefined}
          style={{ left: `${((o.lots[0]!.lon - west) / w) * 100}%`, top: `${((FLAT.north - o.lots[0]!.lat) / h) * 100}%` }}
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
  const tenge = inTenge(lot.price);
  const far = distanceKm(lot, shop);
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
        {origin.fact && <p className="lot__fact">{origin.fact}</p>}
        <button type="button" className="lot__visit" onClick={onVisit}>Побывать там<span>Панорама Google и сбор кофе</span></button>
        {lot.notes.length > 0 && <div className="bouquet">
          <div className="bouquet__colors" aria-hidden="true">
            {lot.notes.map((n) => <i key={n} style={{ background: noteColor(n) }} />)}
          </div>
          <p>{lot.notes.join(', ')}</p>
        </div>}
        <dl>
          {lot.maker && <div><dt>{lot.maker.kind}</dt><dd>{lot.maker.name}</dd></div>}
          {lot.variety && <div><dt>Сорт</dt><dd>{lot.variety}</dd></div>}
          {lot.process && <div><dt>Обработка</dt><dd>{lot.process}</dd></div>}
          {lot.roast && <div><dt>Обжарка</dt><dd>{lot.roast}</dd></div>}
          {lot.harvest && <div><dt>Урожай</dt><dd>{lot.harvest}</dd></div>}
          {lot.score && <div><dt>Оценка</dt><dd>{lot.score} из 100</dd></div>}
        </dl>
        <div className="lot__shop">
          <p><b>{shop.name}</b>{shop.about} {shop.ships}{far > 300 && <> Путь зерна до города {shop.city}: {km(far)} км по прямой.</>}</p>
          <div>
            <strong>{lot.price}{tenge && <span>{tenge} без доставки</span>}</strong>
            <a className="lot__buy" href={lot.url} target="_blank" rel="noreferrer">Заказать<span className="sr-only"> на сайте {shop.name}, откроется новая вкладка</span></a>
          </div>
          <small>Цена на {CHECKED}. Наличие смотрите в магазине.</small>
        </div>
        {origin.lots.length > 1 && (
          <div className="lot__more">
            <p id="lot-more">Что ещё купить {origin.from}</p>
            <div role="group" aria-labelledby="lot-more">
              {origin.lots.map((l) => (
                <button key={l.url} type="button" aria-pressed={l === lot} onClick={() => onLot(l)}>
                  <span>{l.name}<small>{SHOPS[l.shop].name}</small></span>
                  <span>{l.price}</span>
                </button>
              ))}
            </div>
          </div>
        )}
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
  const list = useRef<HTMLDivElement>(null);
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
    const box = stage.current!.getBoundingClientRect();
    // на широком экране список стран лежит поверх шара: подписи под него не заходят
    const menu = list.current!.getBoundingClientRect();
    const under = (x: number, y: number) => x + box.left < menu.right + 8 && y + box.top > menu.top - 24 && y + box.top < menu.bottom;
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
      const fits = right + w < box.width - 4 || left < 4;
      // выбранная страна подписана всегда, остальные уступают ей место
      const on = p.id === current.current.origin.id;
      const x = fits && (on || clear(right)) ? right : left;
      const free = p.shown > 0.05 && (on || (clear(x) && !under(x, y)));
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
        const fit = () => (el.clientWidth > 1100 ? g.place(0.455, 0.545, 0.76) : g.place(0.5, 0.5, 0.78));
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
      <div className="origins__list" ref={list} role="group" aria-label="Страны">
        {([['Известные', false], ['Удивительные', true]] as const).map(([title, rare]) => (
          <div key={title}>
            <p>{title}</p>
            {ORIGINS.filter((o) => !!o.fact === rare).map((o) => (
              <button key={o.id} type="button" aria-pressed={o === origin} onClick={() => { if (o !== origin) pick(o.id); }}>{o.name}</button>
            ))}
          </div>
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
