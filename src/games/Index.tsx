import { useState } from 'react';
import { dealCards, HALVING_LIMIT, rangeLeft } from './logic';
import { plural } from './games';
import type { GameProps } from './GameDialog';

export default function Index({ onFinish }: GameProps) {
  const [{ cards, target }] = useState(() => dealCards());
  const [opened, setOpened] = useState<number[]>([]);
  const found = opened.some((i) => cards[i] === target);
  const [lo, hi] = rangeLeft(cards, target, opened);
  const last = opened.at(-1);
  const count = plural(opened.length, 'карточка', 'карточки', 'карточек');

  return (
    <div data-testid="game-index" data-target={target}>
      <p className="game__rule">Номера идут по возрастанию. Каждая открытая карточка отсекает часть ряда, так же ищет индекс в базе данных.</p>
      <p className="game__count">Найдите номер <strong>{target}</strong>. Открыто: {opened.length}</p>
      <div className="cards">
        {cards.map((n, i) => {
          const open = opened.includes(i);
          const out = !open && (i < lo || i > hi);
          return (
            <button
              key={i}
              type="button"
              className={`card-slot${open ? ' is-open' : ''}${open && n === target ? ' is-found' : ''}`}
              disabled={open || out || found}
              aria-label={open ? `Карточка ${i + 1}: номер ${n}` : `Карточка ${i + 1}`}
              onClick={() => setOpened([...opened, i])}
            >
              {open ? n : ''}
            </button>
          );
        })}
      </div>
      <p className="game__say" role="status">
        {found
          ? `Нашли: ${count}.`
          : last !== undefined
            ? `${cards[last]} ${cards[last]! < target ? 'меньше' : 'больше'}, чем ${target}. Осталось мест: ${hi - lo + 1}.`
            : ''}
      </p>
      {found && (
        <div className="game__actions">
          <button
            type="button"
            className="btn btn--primary"
            autoFocus
            onClick={() => onFinish(opened.length, `Открыто карточек: ${opened.length}. Если делить остаток пополам, хватает ${HALVING_LIMIT}, а перебор по одной открыл бы ${cards.indexOf(target) + 1}.`)}
          >
            Итог
          </button>
        </div>
      )}
    </div>
  );
}
