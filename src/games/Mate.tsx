import { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { isMate, MATES } from './logic';
import type { GameProps } from './GameDialog';

const NAMES: Record<string, string> = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };

export default function Mate({ onFinish }: GameProps) {
  const [n, setN] = useState(0);
  const [from, setFrom] = useState<string | null>(null);
  const [solved, setSolved] = useState<{ fen: string; san: string } | null>(null);
  const [miss, setMiss] = useState<string | null>(null);
  const [errors, setErrors] = useState(0);
  const task = MATES[n]!;
  const start = useMemo(() => new Chess(task.fen), [task]);
  const chess = useMemo(() => (solved ? new Chess(solved.fen) : start), [solved, start]);
  const side = start.turn();
  const targets = from ? start.moves({ square: from as Square, verbose: true }).map((m) => m.to as string) : [];
  // доска повёрнута к тому, кто ходит
  const files = side === 'w' ? 'abcdefgh' : 'hgfedcba';
  const ranks = side === 'w' ? '87654321' : '12345678';

  function click(square: string) {
    if (solved) return;
    if (from && from !== square) {
      const r = isMate(task.fen, from, square);
      if (r.legal) {
        setFrom(null);
        if (r.mate) {
          const c = new Chess(task.fen);
          c.move(r.san);
          setSolved({ fen: c.fen(), san: r.san });
          setMiss(null);
        } else {
          setErrors(errors + 1);
          setMiss(`${r.san} не мат. Король уйдёт или защитится.`);
        }
        return;
      }
    }
    setFrom(start.get(square as Square)?.color === side && from !== square ? square : null);
  }
  function next() {
    if (n === MATES.length - 1) return onFinish(errors, errors === 0 ? 'Восемь матов без единой ошибки.' : `Все восемь матов найдены. Ошибок: ${errors}.`);
    setN(n + 1);
    setSolved(null);
    setMiss(null);
  }

  return (
    <div data-testid="game-mate" data-fen={task.fen}>
      <p className="game__count">Позиция {n + 1} из {MATES.length}. Ход {side === 'w' ? 'белых' : 'чёрных'}. Ошибок: {errors}</p>
      <div className="mate-board">
        {[...ranks].flatMap((r) => [...files].map((f) => {
          const sq = `${f}${r}`;
          const piece = chess.get(sq as Square);
          const dark = ('abcdefgh'.indexOf(f) + Number(r)) % 2 === 1;
          return (
            <button
              key={sq}
              type="button"
              data-square={sq}
              className={`${dark ? 'is-dark' : ''}${from === sq ? ' is-from' : ''}${targets.includes(sq) ? ' is-target' : ''}`}
              aria-label={`${sq}${piece ? `, ${piece.color === 'w' ? 'белая' : 'чёрная'} фигура: ${NAMES[piece.type]}` : ''}`}
              aria-pressed={from === sq}
              onClick={() => click(sq)}
            >
              {piece && <img src={`${import.meta.env.BASE_URL}chess/${piece.color}${piece.type.toUpperCase()}.svg`} alt="" draggable={false} />}
            </button>
          );
        }))}
      </div>
      <p className="game__say" role="status">
        {solved ? <><strong>{solved.san}</strong> {task.name}.</> : miss ?? 'Нажмите на фигуру, потом на клетку.'}
      </p>
      {solved && (
        <div className="game__actions">
          <button type="button" className="btn btn--primary" autoFocus onClick={next}>{n === MATES.length - 1 ? 'Итог' : 'Следующая позиция'}</button>
        </div>
      )}
    </div>
  );
}
