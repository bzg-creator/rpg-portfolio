import { useState } from 'react';
import { dealPairs, type Person } from './logic';
import type { GameProps } from './GameDialog';

function Card({ title, person }: { title: string; person: Person }) {
  return (
    <dl className="name-card">
      <dt className="name-card__from">{title}</dt>
      <dd className="name-card__name">{person.name}</dd>
      <div><dt>Родился</dt><dd>{person.born}</dd></div>
      <div><dt>Страна</dt><dd>{person.country}</dd></div>
    </dl>
  );
}

export default function Names({ onFinish }: GameProps) {
  const [pairs] = useState(() => dealPairs());
  const [round, setRound] = useState(0);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  const pair = pairs[round]!;

  function choose(same: boolean) {
    if (answer !== null) return;
    setAnswer(same);
    if (same === pair.same) setScore((s) => s + 1);
  }
  function next() {
    if (round === pairs.length - 1) return onFinish(score, `Верных ответов: ${score} из ${pairs.length}.`);
    setRound(round + 1);
    setAnswer(null);
  }

  return (
    <div data-testid="game-names" data-same={pair.same}>
      <p className="game__rule">Имя могут записать по-разному. Дата рождения у одного человека одна. Все люди вымышлены.</p>
      <p className="game__count">Пара {round + 1} из {pairs.length}. Верно: {score}</p>
      <div className="names">
        <Card title="Клиент" person={pair.client} />
        <Card title="Запись в списке" person={pair.listed} />
      </div>
      <p className="game__say" role="status">
        {answer !== null && <><strong>{answer === pair.same ? 'Верно.' : 'Ошибка.'}</strong> {pair.why}</>}
      </p>
      <div className="game__actions">
        {answer === null ? (
          <>
            <button type="button" className="btn btn--primary" onClick={() => choose(true)}>Один человек</button>
            <button type="button" className="btn btn--primary" onClick={() => choose(false)}>Разные люди</button>
          </>
        ) : (
          <button type="button" className="btn btn--primary" autoFocus onClick={next}>{round === pairs.length - 1 ? 'Итог' : 'Дальше'}</button>
        )}
      </div>
    </div>
  );
}
