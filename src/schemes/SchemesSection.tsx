import { useState } from 'react';
import { Scheme } from './Scheme';
import { SCHEMES } from './data';

/** Раздел лендинга: все схемы, переключаются по названию. */
export function Schemes() {
  const [id, setId] = useState(SCHEMES[0]!.id);
  const def = SCHEMES.find((s) => s.id === id)!;
  return (
    <>
      <div className="scheme-pick" role="group" aria-label="Схема">
        {SCHEMES.map((s) => (
          <button key={s.id} type="button" aria-pressed={s.id === id} onClick={() => setId(s.id)}>{s.title}</button>
        ))}
      </div>
      <Scheme def={def} />
    </>
  );
}
