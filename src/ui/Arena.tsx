import { useEffect, useId, useRef, useState } from 'react';
import type { EventsMap } from '../game/EventBus';

export function ArenaHud({ playerHp, playerMaxHp, slimeHp, slimeMaxHp }: EventsMap['arena:hud']) {
  const slimePct = slimeMaxHp > 0 ? (slimeHp / slimeMaxHp) * 100 : 0;
  // короткая реакция HUD: сердца вздрагивают, полоса слизня вспыхивает
  const [hurt, setHurt] = useState(0);
  const [hit, setHit] = useState(0);
  const prev = useRef({ playerHp, slimeHp });
  useEffect(() => {
    if (playerHp < prev.current.playerHp) setHurt((n) => n + 1);
    if (slimeHp < prev.current.slimeHp) setHit((n) => n + 1);
    prev.current = { playerHp, slimeHp };
  }, [playerHp, slimeHp]);
  return (
    <div className="arena-hud">
      <div className="arena-hud__row" aria-hidden="true">
        <span className="arena-hud__label">Герой</span>
        <span key={`h${hurt}`} className={hurt ? 'hearts hearts--hurt' : 'hearts'}>
          {Array.from({ length: playerMaxHp }, (_, i) => (
            <span key={i} className={i < playerHp ? 'heart' : 'heart heart--empty'} />
          ))}
        </span>
      </div>
      <div className="arena-hud__row" aria-hidden="true">
        <span className="arena-hud__label">Слизень</span>
        <span key={`s${hit}`} className={hit ? 'bar bar--hit' : 'bar'}>
          <span className="bar__fill" style={{ width: `${slimePct}%` }} />
        </span>
      </div>
      <p className="sr-only" aria-live="polite">
        Герой: {playerHp} из {playerMaxHp}. Слизень: {slimeHp} из {slimeMaxHp}.
      </p>
    </div>
  );
}

interface ResultProps {
  won: boolean;
  onRetry: () => void;
  onLeave: () => void;
}

/** Итог боя в нативном модальном <dialog>: фон неактивен, Esc — вернуться в деревню. */
export function ArenaResult({ won, onRetry, onLeave }: ResultProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const textId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    retryRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="result-dialog"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      onCancel={(e) => {
        e.preventDefault();
        onLeave();
      }}
    >
      <section className="panel result">
        <h2 id={titleId} className="pixel-title">
          {won ? 'Победа!' : 'Поражение'}
        </h2>
        <p id={textId}>{won ? 'Слизень повержен. Тренировка пройдена.' : 'Слизень оказался сильнее. Попробуете ещё раз?'}</p>
        <div className="result__actions">
          <button ref={retryRef} type="button" className="btn btn--primary" onClick={onRetry}>
            Сразиться снова
          </button>
          <button type="button" className="btn" onClick={onLeave}>
            Вернуться в деревню
          </button>
        </div>
      </section>
    </dialog>
  );
}
