import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { EventBus } from './game/EventBus';
import { syncClockTo } from './game/DayNight';
import { Landing } from './landing/Landing';
import type { EnterRequest } from './landing/StaticDesk';
import { CaseDialog } from './site/CaseDialog';
import { GameApp } from './site/GameApp';
import { Portal } from './site/Portal';
import { preloadGameImages } from './site/preload';
import { backOr, navigate, useRoute } from './site/router';

const GameDialog = lazy(() => import('./games/GameDialog').then((m) => ({ default: m.GameDialog })));
const Coffee = lazy(() => import('./site/Coffee'));

/**
 * Корень сайта: лендинг со столом и одна игра поверх него.
 * Маршрут — в хэше (#/, #/play, #/case/<id>, #/play/case/<id>), поэтому «Назад» и прямые ссылки работают.
 */
export function App() {
  const route = useRoute();
  const playing = route.view === 'play';
  const coffee = route.view === 'coffee';
  /** Окно игр грузится при первом открытии и дальше остаётся: закрывается само, без размонтирования. */
  const gameSeenRef = useRef(false);
  if (route.gameId) gameSeenRef.current = true;
  const gameSeen = gameSeenRef.current;
  // игру монтируем один раз — при первом входе или заранее, пока посетитель у экрана
  const [gameMountedState, setGameMounted] = useState(playing);
  const gameMounted = gameMountedState || playing;
  const [gameReady, setGameReady] = useState(false);
  const [portal, setPortal] = useState<{ req: EnterRequest; covered: boolean } | null>(null);
  /** Вход через ноутбук: игра вернула героя на площадь и отрисовала кадр, совпадающий с экраном. */
  const [plazaReady, setPlazaReady] = useState(false);
  const gameReadyRef = useRef(false);
  /** Отложенный «игра на площади» для игры, запущенной уже во время входа. */
  const plazaTimer = useRef<number | undefined>(undefined);
  const portalRef = useRef(portal);
  portalRef.current = portal;
  /** Игра не ответила за 10 с — всё равно снимаем слой, чтобы не перекрыть страницу. */
  const [readyTimeout, setReadyTimeout] = useState(false);

  useEffect(() => {
    const offs = [
      EventBus.on('game:scene', () => {
        // игра только загрузилась, а вход через ноутбук уже идёт — она сразу на площади
        if (!gameReadyRef.current && portalRef.current && portalRef.current.req.kind !== 'quick') {
          plazaTimer.current = window.setTimeout(() => setPlazaReady(true), 320);
        }
        gameReadyRef.current = true;
        setGameReady(true);
      }),
      EventBus.on('game:plaza-ready', () => setPlazaReady(true)),
    ];
    return () => {
      offs.forEach((off) => off());
      window.clearTimeout(plazaTimer.current);
    };
  }, []);

  // на лендинге страница прокручивается, в игре — нет; заголовок вкладки — по экрану
  useEffect(() => {
    document.documentElement.classList.toggle('is-playing', playing);
    document.title = coffee ? 'Откуда кофе и как его сварить' : route.gameId
      ? 'Мой путь. Игры'
      : route.caseId
      ? 'Мой путь. Кейс'
      : playing
        ? 'Мой путь. Деревня'
        : 'Мой путь. Портфолио разработчика';
    if (coffee) window.scrollTo(0, 0);
  }, [playing, coffee, route.caseId, route.gameId]);

  // ушли из деревни, пока слой ещё раскрывался или ждал игру, — снимаем его
  useEffect(() => {
    if (!playing && portalRef.current?.covered) setPortal(null);
  }, [playing]);

  useEffect(() => {
    if (!portal?.covered) return;
    setReadyTimeout(false);
    const id = window.setTimeout(() => setReadyTimeout(true), 10_000);
    return () => window.clearTimeout(id);
  }, [portal?.covered]);

  const enterGame = useCallback((req: EnterRequest) => {
    if (portalRef.current) return; // уже входим
    // Через экран игра стартует, когда слой закрыл окно (navigate в onCovered монтирует её):
    // запуск Phaser — долгая задача, и посреди подъезда или раскрытия она дала бы рывок.
    window.clearTimeout(plazaTimer.current);
    if (req.kind === 'quick') setGameMounted(true);
    else {
      // через экран ноутбука — в ту же сумеречную деревню и на ту же площадь, что были на дисплее
      syncClockTo('dusk');
      setPlazaReady(false);
      EventBus.emit('game:enter-plaza');
    }
    const next = { req, covered: false };
    portalRef.current = next;
    setPortal(next);
  }, []);

  const onCovered = useCallback(() => {
    if (!portalRef.current) return; // вход отменили
    // слой закрыл окно: запускаем игру и дальше держим её (лендинг лишь усыпляет её при возврате)
    setGameMounted(true);
    setPortal((p) => (p ? { ...p, covered: true } : p));
    navigate({ view: 'play' });
  }, []);

  const onPortalDone = useCallback(() => setPortal(null), []);

  return (
    <>
      {coffee ? (
        <Suspense fallback={<p className="stage stage--loading">Открываем кофейню…</p>}>
          <Coffee />
        </Suspense>
      ) : <Landing
        visible={!playing}
        onEnter={enterGame}
        onOpenCase={(id) => navigate({ view: 'landing', caseId: id })}
        onOpenGame={(id) => navigate({ view: 'landing', gameId: id })}
        onPrewarm={() => setGameMounted(true)}
        onPreload={preloadGameImages}
      />}
      {gameMounted && (
        <GameApp
          active={playing}
          caseOpen={playing && (route.caseId !== undefined || route.gameId !== undefined)}
          onExit={() => backOr({ view: 'landing' })}
          onOpenCase={(id) => navigate({ view: 'play', caseId: id })}
          onOpenGame={(id) => navigate({ view: 'play', gameId: id })}
        />
      )}
      {portal && (
        <Portal
          from={portal.req.kind === 'grow' ? portal.req.from : null}
          freeze={portal.req.kind === 'freeze' ? portal.req.image : undefined}
          onCovered={onCovered}
          reveal={portal.covered && playing && ((portal.req.kind === 'quick' ? gameReady : plazaReady) || readyTimeout)}
          onDone={onPortalDone}
        />
      )}
      <CaseDialog projectId={route.caseId} onClose={() => backOr({ view: route.view })} />
      {gameSeen && (
        <Suspense fallback={null}>
          <GameDialog
            gameId={route.gameId}
            onClose={() => backOr({ view: route.view })}
            onPick={(id) => navigate({ view: route.view, gameId: id }, { replace: true })}
          />
        </Suspense>
      )}
    </>
  );
}
