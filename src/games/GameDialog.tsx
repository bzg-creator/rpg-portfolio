import { lazy, Suspense, useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { gameById, GAMES, readRecords, saveRecord, type GameId } from './games';
import './games.css';

export interface GameProps {
  /** Итог партии: число для рекорда и фраза для экрана итога. */
  onFinish: (result: number, summary: string) => void;
}

const VIEWS: Record<GameId, ComponentType<GameProps>> = {
  names: lazy(() => import('./Names')),
  index: lazy(() => import('./Index')),
  taxi: lazy(() => import('./Taxi')),
  mate: lazy(() => import('./Mate')),
};

interface Props {
  /** id игры из маршрута, 'all' для списка, undefined: окно закрыто. */
  gameId?: string;
  onClose: () => void;
  onPick: (id: string) => void;
}

/** Окно с игрой: одно и то же в деревне и на лендинге. Маршрут #/game/<id> или #/play/game/<id>. */
export function GameDialog({ gameId, onClose, onPick }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const open = gameId !== undefined;
  const game = gameById(gameId);
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<{ text: string; best: boolean } | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    setResult(null);
  }, [open, gameId]);

  const View = game ? VIEWS[game.id] : null;
  const records = open ? readRecords() : {};

  return (
    <dialog
      ref={ref}
      className="projects-dialog game-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {open && (
        <div className="panel">
          <header className="panel__header">
            <h2 id={titleId} className="pixel-title">{game ? game.title : 'Игры'}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть игру">
              <span aria-hidden="true">✕</span>
            </button>
          </header>
          <div className="panel__body">
            {game && View && !result && (
              <Suspense fallback={<p>Достаём игру…</p>}>
                <View
                  key={`${game.id}${run}`}
                  onFinish={(n, text) => setResult({ text, best: saveRecord(game.id, n, game.record.better) })}
                />
              </Suspense>
            )}
            {game && result && (
              <div className="game__result" role="status">
                <p>{result.text}</p>
                <p>{result.best ? 'Это ваш лучший результат.' : `Лучший результат: ${game.record.label(records[game.id] ?? 0)}.`}</p>
                <div className="game__actions">
                  <button type="button" className="btn btn--primary" autoFocus onClick={() => { setResult(null); setRun(run + 1); }}>Сыграть ещё раз</button>
                  <button type="button" className="btn" onClick={() => onPick('all')}>Другие игры</button>
                </div>
              </div>
            )}
            {!game && (
              <ul className="game-list">
                {GAMES.map((g) => (
                  <li key={g.id}>
                    <button type="button" onClick={() => onPick(g.id)}>
                      <strong>{g.title}</strong>
                      <span>{g.text}</span>
                      <small>{records[g.id] === undefined ? g.place : `${g.place}. Рекорд: ${g.record.label(records[g.id]!)}`}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
