import { useCallback, useEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import { PhaserGame } from '../game/PhaserGame';
import { EventBus, type EventsMap, type SceneKey } from '../game/EventBus';
import { projectsForBuilding } from '../data/projects';
import { TALKS, type TalkAction } from '../data/talks';
import { ProjectsDialog } from '../ui/ProjectsDialog';
import { TouchControls } from '../ui/TouchControls';
import { ArenaHud, ArenaResult } from '../ui/Arena';
import { TalkBox } from '../ui/TalkBox';
import { navigate } from './router';

const TOUCH_QUERY = '(pointer: coarse)';
/** ?shot — снимок деревни для экрана ноутбука: без HUD. */
const SHOT = new URLSearchParams(window.location.search).has('shot');

/** Сенсорный режим — по грубому указателю; ?touch в адресе включает его для отладки. */
function detectTouch(): boolean {
  if (new URLSearchParams(window.location.search).has('touch')) return true;
  return window.matchMedia(TOUCH_QUERY).matches;
}

/** Снять фокус после действия мышью, чтобы пробел в игре не «нажимал» кнопку повторно. */
function releaseFocus(): void {
  requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur());
}

interface Props {
  /** Игра на экране и принимает ввод. Иначе — спрятана под лендингом и спит. */
  active: boolean;
  /** Открыт общий кейс поверх игры (ввод блокируется). */
  caseOpen: boolean;
  onExit: () => void;
  onOpenCase: (projectId: string) => void;
}

/**
 * Один экземпляр Phaser на всё время жизни страницы: лендинг лишь прячет его,
 * усыпляет игровой цикл и снимает ввод, а при возвращении будит.
 */
export function GameApp({ active, caseOpen, onExit, onOpenCase }: Props) {
  const [scene, setScene] = useState<{ key: SceneKey; title: string } | null>(null);
  const [prompt, setPrompt] = useState<EventsMap['game:prompt']>(null);
  const [dialog, setDialog] = useState<{ open: boolean; buildingId?: string }>({ open: false });
  /** С кем идёт разговор (src/data/talks.ts). */
  const [talk, setTalk] = useState<string | null>(null);
  const [hud, setHud] = useState<EventsMap['arena:hud'] | null>(null);
  const [result, setResult] = useState<EventsMap['arena:result'] | null>(null);
  const [touch, setTouch] = useState(detectTouch);
  const [time, setTime] = useState<EventsMap['game:time'] | null>(null);
  /** Табличка с названием локации при входе — меняем key, чтобы анимация проигралась снова. */
  const [banner, setBanner] = useState<{ title: string; n: number } | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const shellRef = useRef<HTMLElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  /** Первая сцена создана — до этого цикл нельзя усыплять, иначе загрузка встанет. */
  const bootedRef = useRef(false);
  const onOpenCaseRef = useRef(onOpenCase);
  onOpenCaseRef.current = onOpenCase;

  useEffect(() => {
    const mq = window.matchMedia(TOUCH_QUERY);
    const onChange = () => setTouch(detectTouch());
    mq.addEventListener('change', onChange);
    const offs = [
      EventBus.on('game:scene', (s) => {
        if (!bootedRef.current) {
          bootedRef.current = true;
          // игру загрузили заранее, пока посетитель у стола, — пусть спит до входа
          if (!activeRef.current) gameRef.current?.loop.sleep();
        }
        setScene(s);
        setBanner((b) => ({ title: s.title.split(' · ')[0] ?? s.title, n: (b?.n ?? 0) + 1 }));
        if (s.key !== 'Arena') setHud(null);
        setResult(null);
        setTalk(null);
      }),
      EventBus.on('ui:talk', ({ talkId }) => talkId in TALKS && setTalk(talkId)),
      EventBus.on('game:prompt', setPrompt),
      EventBus.on('game:time', setTime),
      EventBus.on('arena:hud', setHud),
      EventBus.on('arena:result', setResult),
      EventBus.on('ui:open-projects', ({ buildingId }) => {
        returnFocus.current = null; // открыто из игры — фокус вернётся в игру
        // здание с одним проектом открывает тот же кейс, что и карточка на лендинге
        const own = buildingId ? projectsForBuilding(buildingId) : [];
        if (own.length === 1) onOpenCaseRef.current(own[0]!.id);
        else setDialog(buildingId ? { open: true, buildingId } : { open: true });
      }),
    ];
    return () => {
      mq.removeEventListener('change', onChange);
      offs.forEach((off) => off());
    };
  }, []);

  // Видимость игры: будим или усыпляем цикл, разрешаем или снимаем ввод.
  useEffect(() => {
    EventBus.emit('game:active', { active });
    const game = gameRef.current;
    if (game) {
      if (game.input.keyboard) game.input.keyboard.enabled = active;
      if (bootedRef.current) {
        if (active) {
          game.loop.resetDelta(); // без скачка времени после сна
          game.loop.wake();
        } else game.loop.sleep();
      }
    }
    if (!active) {
      setDialog({ open: false });
      setTalk(null);
    }
    document.documentElement.classList.toggle('game-open', active);
    // фокус переходит в игру — клавиатурному посетителю не нужно искать её с начала страницы
    if (active) shellRef.current?.focus({ preventScroll: true });
    return () => document.documentElement.classList.remove('game-open');
  }, [active]);

  const onGame = useCallback((game: Phaser.Game | null) => {
    gameRef.current = game;
    bootedRef.current = false;
    if (!game) return;
    // ввод подключается к шине вместе с игрой — сразу сообщаем ей текущее состояние,
    // иначе предзагруженная скрытая игра слушала бы клавиши лендинга
    if (game.input.keyboard) game.input.keyboard.enabled = activeRef.current;
    EventBus.emit('game:active', { active: activeRef.current });
    EventBus.emit('ui:dialog', { open: modalRef.current });
  }, []);

  // Табличка локации исчезает по таймеру, а не только по CSS-анимации (важно при reduced-motion).
  useEffect(() => {
    if (!banner) return;
    const id = window.setTimeout(() => setBanner(null), 1900);
    return () => window.clearTimeout(id);
  }, [banner]);

  // Пока открыт модальный слой, игра не принимает ввод.
  const modalOpen = dialog.open || talk !== null || result !== null || caseOpen;
  const modalRef = useRef(modalOpen);
  modalRef.current = modalOpen;
  useEffect(() => {
    EventBus.emit('ui:dialog', { open: modalOpen });
  }, [modalOpen]);

  const openProjects = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    returnFocus.current = e.detail === 0 ? e.currentTarget : null;
    setDialog({ open: true });
  }, []);

  const closeProjects = useCallback(() => {
    setDialog({ open: false });
    const target = returnFocus.current;
    requestAnimationFrame(() => {
      if (target) target.focus();
      else (document.activeElement as HTMLElement | null)?.blur();
    });
  }, []);

  const talking = talk !== null;
  useEffect(() => {
    if (talking) return () => EventBus.emit('ui:talk-end');
  }, [talking]);

  const onTalkAction = useCallback((action: TalkAction) => {
    if (action.type === 'link') {
      window.location.href = action.href;
      return;
    }
    setTalk(null);
    if (action.type === 'case') onOpenCaseRef.current(action.projectId);
    else navigate({ view: 'coffee' });
  }, []);

  const inArena = scene?.key === 'Arena';

  return (
    <main
      ref={shellRef}
      tabIndex={-1}
      className={`app${touch ? ' app--touch' : ''} app--${time?.phase ?? 'day'}${active ? '' : ' app--hidden'}${SHOT ? ' app--shot' : ''}`}
      aria-hidden={!active}
      inert={!active}
      data-testid="game-shell"
    >
      <PhaserGame onGame={onGame} />

      <header className="hud-top">
        <div className="hud-left">
          <div className="brand">
            <h1 className="brand__title">Мой путь</h1>
            <p className="brand__place">{scene?.title ?? 'Загрузка деревни…'}</p>
          </div>
          {inArena && hud && <ArenaHud {...hud} />}
        </div>
        <div className="hud-right">
          <button type="button" className="desk-btn exit-btn" onClick={onExit}>
            <svg className="desk-btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
            К рабочему столу
          </button>
          {time && (
            <button
              type="button"
              className={`time-btn time-btn--${time.phase}`}
              onClick={(e) => {
                EventBus.emit('ui:cycle-time');
                if (e.detail > 0) e.currentTarget.blur();
              }}
              aria-label={`Время суток: ${time.label}, ${time.forced ? 'закреплено' : 'авто'}`}
              aria-keyshortcuts="T"
              title="Сменить время суток (клавиша T)"
            >
              <span className="time-btn__icon" aria-hidden="true" />
              <span className="time-btn__label">{time.label}</span>
              <span className="time-btn__mode">{time.forced ? 'закреплено' : 'авто'}</span>
            </button>
          )}
          <button type="button" className="btn btn--primary btn--projects" onClick={openProjects} aria-haspopup="dialog">
            <span aria-hidden="true" className="btn__icon">▤</span> Проекты
          </button>
        </div>
      </header>

      {banner && active && (
        <div key={banner.n} className="location-banner" aria-hidden="true">
          {banner.title}
        </div>
      )}

      {/* постоянная живая область: скринридер озвучит смену локации и подсказки */}
      <p className="sr-only" role="status">
        {active ? scene?.title : ''}
        {active && time ? `. Время суток: ${time.label}` : ''}
        {active && prompt && !modalOpen ? `. ${prompt.action}: ${prompt.text}` : ''}
      </p>

      {prompt && !modalOpen && (
        <div className="prompt">
          <button
            type="button"
            className="prompt__btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => EventBus.emit('input:action', { action: 'interact' })}
          >
            {!touch && <kbd>E</kbd>}
            <span className="prompt__action">{prompt.action}</span>
            <span className="prompt__text">{prompt.text}</span>
          </button>
        </div>
      )}

      {!touch && !modalOpen && (
        <p className="keys-hint">
          <kbd>WASD</kbd>/<kbd>←↑↓→</kbd> идти · <kbd>E</kbd> действие{inArena ? <> · <kbd>Пробел</kbd> удар</> : null} · <kbd>T</kbd> время
        </p>
      )}

      {touch && !modalOpen && active && <TouchControls showAttack={inArena} actionLabel={prompt?.action ?? null} />}

      {talk && active && (
        <TalkBox
          key={talk}
          talkId={talk}
          onAction={onTalkAction}
          onClose={() => {
            setTalk(null);
            releaseFocus();
          }}
        />
      )}

      {result && active && (
        <ArenaResult
          won={result.won}
          onRetry={() => {
            setResult(null);
            releaseFocus();
            EventBus.emit('arena:retry');
          }}
          onLeave={() => {
            setResult(null);
            releaseFocus();
            EventBus.emit('arena:leave');
          }}
        />
      )}

      <ProjectsDialog open={dialog.open && active} buildingId={dialog.buildingId} onClose={closeProjects} onOpenCase={(id) => {
        setDialog({ open: false });
        onOpenCase(id);
      }} />
    </main>
  );
}
