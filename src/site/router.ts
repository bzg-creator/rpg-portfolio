import { useCallback, useEffect, useState } from 'react';

/**
 * Маршруты на хэше — работают на любом статическом хостинге без настройки сервера:
 *   #/                 лендинг со столом
 *   #/play             деревня (игра)
 *   #/case/<id>        лендинг + открытый кейс
 *   #/play/case/<id>   игра + открытый кейс
 *   #/game/<id>        лендинг + мини-игра, #/play/game/<id> то же в деревне; id «all» — список игр
 */
export interface Route {
  view: 'landing' | 'play' | 'coffee';
  caseId?: string;
  gameId?: string;
}

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'coffee') return { view: 'coffee' };
  const view: Route['view'] = parts[0] === 'play' ? 'play' : 'landing';
  const rest = view === 'play' ? parts.slice(1) : parts;
  if (rest[0] === 'case' && rest[1]) return { view, caseId: decodeURIComponent(rest[1]) };
  if (rest[0] === 'game') return { view, gameId: rest[1] ? decodeURIComponent(rest[1]) : 'all' };
  return { view };
}

export function hashFor(r: Route): string {
  if (r.view === 'coffee') return '#coffee';
  const base = r.view === 'play' ? '#/play' : '#/';
  if (r.gameId) return `${r.view === 'play' ? '#/play' : '#'}/game/${encodeURIComponent(r.gameId)}`;
  if (!r.caseId) return base;
  return `${r.view === 'play' ? '#/play' : '#'}/case/${encodeURIComponent(r.caseId)}`;
}

/** Глубина в нашей истории: > 0 — значит «Назад» вернёт на наш же экран. */
function depth(): number {
  const d = (history.state as { depth?: number } | null)?.depth;
  return typeof d === 'number' ? d : 0;
}

const ROUTE_EVENT = 'myroad:route';

export function navigate(r: Route, opts: { replace?: boolean } = {}): void {
  const url = `${location.pathname}${location.search}${hashFor(r)}`;
  if (!opts.replace && hashFor(parseHash(location.hash)) === hashFor(r)) return;
  if (opts.replace) history.replaceState({ depth: depth() }, '', url);
  else history.pushState({ depth: depth() + 1 }, '', url);
  window.dispatchEvent(new Event(ROUTE_EVENT));
}

/**
 * Закрыть экран так, как ожидает посетитель: если он пришёл сюда внутри сайта — шаг назад
 * по истории, если по прямой ссылке — заменить адрес на родительский экран.
 */
export function backOr(fallback: Route): void {
  if (depth() > 0) history.back();
  else navigate(fallback, { replace: true });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  const sync = useCallback(() => setRoute(parseHash(location.hash)), []);
  useEffect(() => {
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    window.addEventListener(ROUTE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
      window.removeEventListener(ROUTE_EVENT, sync);
    };
  }, [sync]);
  return route;
}
