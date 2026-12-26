import { Chess, type Move, type Square } from 'chess.js';
import italian from './lessons/italian.json' with { type: 'json' };
import queensGambit from './lessons/queens-gambit.json' with { type: 'json' };
import sicilian from './lessons/sicilian.json' with { type: 'json' };

/** Уроки и пояснения скопированы из тренера (scripts/sync-chess.mjs), правила те же, что у него в тренировке. */
export type Side = 'w' | 'b';

interface LessonMove {
  san: string;
  note?: string;
  hint?: string;
}

interface Line {
  slug: string;
  name: string;
  idea: string;
  moves: LessonMove[];
}

export interface Lesson {
  slug: string;
  title: string;
  side: Side;
  summary: string;
  lines: Line[];
}

export const LESSONS = [queensGambit, italian, sicilian] as unknown as Lesson[];

/** Начальные ходы уже сделаны: посетитель сразу попадает к первому выбору урока. */
const OPENING: Record<string, string[]> = {
  'queens-gambit': ['d4', 'd5'],
  italian: ['e4', 'e5', 'Nf3', 'Nc6'],
  sicilian: ['e4'],
};

export function opening(lesson: Lesson): string[] {
  return OPENING[lesson.slug] ?? [];
}

/** Ветки урока, которые начинаются с этих ходов. */
export function matching(lesson: Lesson, history: readonly string[]): Line[] {
  return lesson.lines.filter((l) => l.moves.length >= history.length && history.every((san, i) => l.moves[i]?.san === san));
}

/** Следующие ходы урока без повторов. */
export function nextMoves(lesson: Lesson, history: readonly string[]): LessonMove[] {
  const out = new Map<string, LessonMove>();
  for (const line of matching(lesson, history)) {
    const m = line.moves[history.length];
    if (m && !out.has(m.san)) out.set(m.san, m);
  }
  return [...out.values()];
}

/** Ответ бота: случайная ветка, непройденные в приоритете, чтобы «ещё раз» показывало новое продолжение. */
export function reply(lesson: Lesson, history: readonly string[], seen: ReadonlySet<string>): string | null {
  const lines = matching(lesson, history).filter((l) => l.moves.length > history.length);
  const fresh = lines.filter((l) => !seen.has(l.slug));
  const pool = fresh.length ? fresh : lines;
  return pool[Math.floor(Math.random() * pool.length)]?.moves[history.length]?.san ?? null;
}

export interface Piece {
  /** Клетка, где фигура стояла в начале партии: по ней React узнаёт её и двигает, а не рисует заново. */
  id: string;
  code: string;
  square: string;
}

/** Фигуры на доске после ходов: каждая сохраняет id, поэтому ход и рокировка анимируются. */
export function replay(history: readonly string[]): { chess: Chess; pieces: Piece[]; last: Move | null } {
  const chess = new Chess();
  const at = new Map<string, Piece>();
  for (const p of chess.board().flat()) if (p) at.set(p.square, { id: p.square, code: `${p.color}${p.type.toUpperCase()}`, square: p.square });
  let last: Move | null = null;
  const shift = (from: string, to: string) => {
    const piece = at.get(from);
    if (!piece) return;
    at.delete(from);
    at.set(to, { ...piece, square: to });
  };
  for (const san of history) {
    last = chess.move(san);
    if (last.isEnPassant()) at.delete(`${last.to[0]}${last.from[1]}`);
    shift(last.from, last.to);
    const rank = last.from[1];
    if (last.isKingsideCastle()) shift(`h${rank}`, `f${rank}`);
    if (last.isQueensideCastle()) shift(`a${rank}`, `d${rank}`);
  }
  // порядок в разметке постоянный: иначе браузер пересоздаёт узлы и анимация пропадает
  return { chess, pieces: [...at.values()].sort((a, b) => a.id.localeCompare(b.id)), last };
}

export function targetsFrom(chess: Chess, square: string): string[] {
  return chess.moves({ square: square as Square, verbose: true }).map((m) => m.to);
}
