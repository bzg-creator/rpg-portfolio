import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { CHESS_URL } from '../data/projects';
import { LESSONS, matching, nextMoves, opening, replay, reply, targetsFrom, type Lesson } from './lesson';
import './chess-lesson.css';

const FILES = 'abcdefgh';
const NAMES: Record<string, string> = { P: 'пешка', N: 'конь', B: 'слон', R: 'ладья', Q: 'ферзь', K: 'король' };
const BOT_DELAY_MS = 520;

interface Drag {
  from: string;
  /** Сдвиг от своей клетки, px. */
  dx: number;
  dy: number;
  x0: number;
  y0: number;
  pointer: number;
}

/** Урок из шахматного тренера, который можно сыграть прямо на лендинге: те же ветки, ответы бота и пояснения. */
export default function ChessLesson() {
  const [lesson, setLesson] = useState<Lesson>(LESSONS[0]!);
  const [history, setHistory] = useState<string[]>(() => opening(LESSONS[0]!));
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [miss, setMiss] = useState<string | null>(null);
  const [hinted, setHinted] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [cursor, setCursor] = useState('c2');
  const [drag, setDrag] = useState<Drag | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const { chess, pieces, last } = useMemo(() => replay(history), [history]);
  const options = nextMoves(lesson, history);
  const fresh = history.length === opening(lesson).length;
  const done = options.length === 0;
  const mine = chess.turn() === lesson.side && !done;
  const flipped = lesson.side === 'b';
  const line = matching(lesson, history)[0];
  const active = drag?.from ?? selected;
  const targets = active ? targetsFrom(chess, active) : [];

  // ответ бота; первый ход белых в уроке за чёрных тоже делает он
  useEffect(() => {
    if (mine || done) return;
    const id = window.setTimeout(() => {
      const san = reply(lesson, history, seen);
      if (san) setHistory([...history, san]);
    }, BOT_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [lesson, history, mine, done, seen]);

  useEffect(() => {
    if (done && line) setSeen((s) => (s.has(line.slug) ? s : new Set(s).add(line.slug)));
  }, [done, line]);

  const place = (square: string) => {
    const col = FILES.indexOf(square[0]!);
    const row = 8 - Number(square[1]);
    return flipped ? { col: 7 - col, row: 7 - row } : { col, row };
  };

  function reset(next = lesson) {
    if (next !== lesson) setSeen(new Set());
    setLesson(next);
    setHistory(opening(next));
    setMiss(null);
    setHinted(false);
    setSelected(null);
    setDrag(null);
    setCursor(next.side === 'w' ? 'c2' : 'c7');
  }

  function tryMove(from: string, to: string): boolean {
    const move = chess.moves({ verbose: true }).find((m) => m.from === from && m.to === to);
    if (!mine || !move) return false;
    setSelected(null);
    if (options.some((o) => o.san === move.san)) {
      setHistory([...history, move.san]);
      setMiss(null);
      setHinted(false);
    } else {
      setMiss(move.san);
    }
    return true;
  }

  const isMine = (square: string) => mine && pieces.some((p) => p.square === square && p.code[0] === lesson.side);

  function squareAt(x: number, y: number): string | null {
    const r = boardRef.current!.getBoundingClientRect();
    let col = Math.floor(((x - r.left) / r.width) * 8);
    let row = Math.floor(((y - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    if (flipped) [col, row] = [7 - col, 7 - row];
    return `${FILES[col]}${8 - row}`;
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const square = squareAt(e.clientX, e.clientY);
    if (!square) return;
    setCursor(square);
    if (selected && square !== selected && tryMove(selected, square)) return;
    if (!isMine(square)) return setSelected(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelected(square);
    setDrag({ from: square, dx: 0, dy: 0, x0: e.clientX, y0: e.clientY, pointer: e.pointerId });
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (drag?.pointer !== e.pointerId) return;
    setDrag({ ...drag, dx: e.clientX - drag.x0, dy: e.clientY - drag.y0 });
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (drag?.pointer !== e.pointerId) return;
    setDrag(null);
    const to = squareAt(e.clientX, e.clientY);
    // отпустили на той же клетке: фигура остаётся выбранной, второе нажатие сделает ход
    if (to !== drag.from && !(to && tryMove(drag.from, to))) setSelected(null);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (step) {
      e.preventDefault();
      const dir = flipped ? -1 : 1;
      const file = Math.min(7, Math.max(0, FILES.indexOf(cursor[0]!) + step[0]! * dir));
      const rank = Math.min(8, Math.max(1, Number(cursor[1]) + step[1]! * dir));
      setCursor(`${FILES[file]}${rank}`);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (selected && selected !== cursor && tryMove(selected, cursor)) return;
      setSelected(isMine(cursor) && selected !== cursor ? cursor : null);
    } else if (e.key === 'Escape' && selected) {
      e.stopPropagation();
      setSelected(null);
    }
  }

  const hint = options.find((o) => o.hint)?.hint;
  const lastNote = history.length ? nextMoves(lesson, history.slice(0, -1)).find((o) => o.san === history.at(-1))?.note : undefined;
  const status = done
    ? `Ветка пройдена: ${line?.name}`
    : mine
      ? `Ваш ход, вы играете ${flipped ? 'чёрными' : 'белыми'}`
      : 'Бот отвечает';
  const text = done
    ? line?.idea
    : miss
      ? `${miss} возможен, но в этом уроке другой ход. ${hint ?? 'Попробуйте ещё раз.'}`
      : hinted && hint
        ? hint
        : fresh
          ? lesson.summary
          : lastNote ?? line?.idea;
  const cursorPiece = pieces.find((p) => p.square === cursor);
  const cell = boardRef.current ? boardRef.current.clientWidth / 8 : 0;

  return (
    <div className="lesson" data-testid="chess-lesson" data-history={history.join(' ')}>
      <div className="lesson__board-frame">
        <div
          ref={boardRef}
          className={`lesson__board${mine ? ' is-live' : ''}${drag ? ' is-dragging' : ''}`}
          role="application"
          aria-roledescription="шахматная доска"
          aria-label={`${lesson.title}. Стрелки выбирают клетку, Enter берёт и ставит фигуру.`}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setDrag(null)}
          onKeyDown={onKeyDown}
        >
          {last && [last.from, last.to].map((s) => <Mark key={s} kind="last" {...place(s)} />)}
          {active && <Mark kind="selected" {...place(active)} />}
          <Mark kind="cursor" {...place(cursor)} />
          {pieces.map((p) => {
            const { col, row } = place(p.square);
            const held = drag?.from === p.square;
            return (
              <img
                key={p.id}
                className={`lesson__piece${held ? ' is-held' : ''}${isMine(p.square) ? ' is-mine' : ''}`}
                src={`${import.meta.env.BASE_URL}chess/${p.code}.svg`}
                alt=""
                draggable={false}
                data-square={p.square}
                style={{ transform: `translate(${col * 100 + (held && cell ? (drag.dx / cell) * 100 : 0)}%, ${row * 100 + (held && cell ? (drag.dy / cell) * 100 : 0)}%)` }}
              />
            );
          })}
          {targets.map((s) => <Mark key={`t${s}`} kind={pieces.some((p) => p.square === s) ? 'capture' : 'target'} {...place(s)} />)}
        </div>
        <span className="sr-only" aria-live="polite">
          {`${cursor}, ${cursorPiece ? `${cursorPiece.code[0] === 'w' ? 'бел.' : 'чёрн.'} ${NAMES[cursorPiece.code[1]!]}` : 'пусто'}`}
        </span>
      </div>

      <div className="lesson__side">
        <div className="lesson__pick" role="group" aria-label="Дебют">
          {LESSONS.map((l) => (
            <button key={l.slug} type="button" aria-pressed={l === lesson} onClick={() => reset(l)}>{l.title}</button>
          ))}
        </div>
        <div className="lesson__talk" role="status">
          <p className="lesson__status">{status}</p>
          <p className="lesson__text">{text}</p>
        </div>
        <ol className="lesson__moves" aria-label="Ходы">
          {Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => (
            <li key={i}>
              <span>{i + 1}</span>
              <b>{history[i * 2]}</b>
              <b>{history[i * 2 + 1] ?? ''}</b>
            </li>
          ))}
        </ol>
        <div className="lesson__actions">
          {done ? (
            <button type="button" className="l-btn l-btn--primary" onClick={() => reset()}>Сыграть ещё раз</button>
          ) : (
            <button type="button" className="l-btn l-btn--ghost" disabled={!mine || !hint} onClick={() => { setMiss(null); setHinted(true); }}>Подсказка</button>
          )}
          {!done && !fresh && <button type="button" className="lesson__reset" onClick={() => reset()}>Сначала</button>}
          {CHESS_URL && (
            <a className="lesson__full" href={new URL(`learn/${lesson.slug}?tab=training`, CHESS_URL).href} target="_blank" rel="noopener noreferrer">
              Этот урок в тренере <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function Mark({ kind, col, row }: { kind: string; col: number; row: number }) {
  return <span className={`lesson__mark lesson__mark--${kind}`} style={{ transform: `translate(${col * 100}%, ${row * 100}%)` }} />;
}
