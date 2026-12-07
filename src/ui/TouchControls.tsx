import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { EventBus, type Direction } from '../game/EventBus';

const DIRS: Direction[] = ['up', 'down', 'left', 'right'];
const DEAD_ZONE = 0.28;

interface Props {
  showAttack: boolean;
  actionLabel: string | null;
}

/** Сенсорный крестик (скольжение пальцем, диагонали) и кнопки действия/удара. */
export function TouchControls({ showAttack, actionLabel }: Props) {
  const padRef = useRef<HTMLDivElement>(null);
  const active = useRef<Set<Direction>>(new Set());
  const knobRef = useRef<HTMLSpanElement>(null);
  /** Крестовиной управляет один палец; остальные касания игнорируются. */
  const pointerId = useRef<number | null>(null);

  const setDirs = useCallback((next: Set<Direction>) => {
    for (const d of DIRS) {
      const was = active.current.has(d);
      const now = next.has(d);
      if (was !== now) EventBus.emit('input:direction', { direction: d, pressed: now });
    }
    active.current = next;
  }, []);

  // отпустить всё при размонтировании
  useEffect(() => () => setDirs(new Set()), [setDirs]);

  const update = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pad = padRef.current;
    if (!pad) return;
    const r = pad.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    const next = new Set<Direction>();
    if (nx < -DEAD_ZONE) next.add('left');
    if (nx > DEAD_ZONE) next.add('right');
    if (ny < -DEAD_ZONE) next.add('up');
    if (ny > DEAD_ZONE) next.add('down');
    setDirs(next);
    if (knobRef.current) {
      const cx = Math.max(-1, Math.min(1, nx)) * 28;
      const cy = Math.max(-1, Math.min(1, ny)) * 28;
      knobRef.current.style.transform = `translate(${cx}px, ${cy}px)`;
    }
  };

  const release = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== pointerId.current) return;
    pointerId.current = null;
    setDirs(new Set());
    if (knobRef.current) knobRef.current.style.transform = '';
  };

  return (
    <div className="touch">
      <div
        ref={padRef}
        className="touch__pad"
        data-testid="dpad"
        aria-hidden="true"
        onPointerDown={(e) => {
          if (pointerId.current !== null) return;
          pointerId.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          update(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerId === pointerId.current) update(e);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="touch__arrow touch__arrow--up" aria-hidden="true">▲</span>
        <span className="touch__arrow touch__arrow--down" aria-hidden="true">▼</span>
        <span className="touch__arrow touch__arrow--left" aria-hidden="true">◀</span>
        <span className="touch__arrow touch__arrow--right" aria-hidden="true">▶</span>
        <span ref={knobRef} className="touch__knob" aria-hidden="true" />
      </div>

      <div className="touch__buttons">
        {showAttack && (
          <button
            type="button"
            className="touch__btn touch__btn--attack"
            aria-label="Удар"
            onPointerDown={(e) => {
              e.preventDefault();
              EventBus.emit('input:action', { action: 'attack' });
            }}
            onClick={(e) => {
              // клавиатура/скринридер: click без pointerdown
              if (e.detail === 0) EventBus.emit('input:action', { action: 'attack' });
            }}
          >
            Удар
          </button>
        )}
        <button
          type="button"
          className="touch__btn touch__btn--action"
          aria-label={actionLabel ? `Действие: ${actionLabel}` : 'Действие'}
          disabled={!actionLabel}
          onPointerDown={(e) => {
            e.preventDefault();
            EventBus.emit('input:action', { action: 'interact' });
          }}
          onClick={(e) => {
            if (e.detail === 0) EventBus.emit('input:action', { action: 'interact' });
          }}
        >
          {actionLabel ?? 'Действие'}
        </button>
      </div>
    </div>
  );
}
