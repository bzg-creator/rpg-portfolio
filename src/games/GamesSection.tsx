import type { MouseEvent } from 'react';
import { hashFor } from '../site/router';
import { GAMES } from './games';

interface Props {
  onOpenGame: (id: string) => void;
  onEnter: () => void;
}

const shot = (id: string) => `${import.meta.env.BASE_URL}games/${id}.webp`;

/** Раздел «Игры»: четыре открываются здесь же, две живут в деревне. */
export function GamesSection({ onOpenGame, onEnter }: Props) {
  const open = (id: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpenGame(id);
  };
  return (
    <ul className="games">
        {GAMES.map((g) => (
          <li key={g.id}>
            <a href={hashFor({ view: 'landing', gameId: g.id })} onClick={open(g.id)}>
              <img src={shot(g.id)} alt="" loading="lazy" width={600} height={450} />
              <h3>{g.title}</h3>
              <p>{g.text}</p>
            </a>
          </li>
        ))}
        <li>
          <button type="button" onClick={onEnter}>
            <img src={shot('hens')} alt="" loading="lazy" width={600} height={450} />
            <h3>Куры разбежались</h3>
            <p>В деревне подойдите к фермеру у огорода. На поиски семи кур есть минута.</p>
          </button>
        </li>
        <li>
          <button type="button" onClick={onEnter}>
            <img src={shot('arena')} alt="" loading="lazy" width={600} height={450} />
            <h3>Бой со слизнем</h3>
            <p>Арена к северу от площади. Подгадайте момент после его прыжка.</p>
          </button>
        </li>
    </ul>
  );
}
