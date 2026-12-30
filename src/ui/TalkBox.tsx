import { useEffect, useRef, useState } from 'react';
import { TALKS, type TalkAction, type TalkReply } from '../data/talks';
import './talk.css';

/** Знаков в секунду: быстрее чтения, чтобы текст не заставлял ждать. */
const CPS = 70;
const base = import.meta.env.BASE_URL;

interface Props {
  talkId: string;
  onAction: (action: TalkAction) => void;
  onClose: () => void;
}

/**
 * Разговор с жителем. Внизу экрана портрет, реплика и ответы.
 * Клавиши: стрелки или W/S выбирают ответ, E и Enter подтверждают, 1–4 отвечают сразу, Esc прощается.
 */
export function TalkBox({ talkId, onAction, onClose }: Props) {
  const talk = TALKS[talkId]!;
  const [line, setLine] = useState('hi');
  const { text, replies } = talk.lines[line]!;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [shown, setShown] = useState(still ? text.length : 0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (still) return setShown(text.length);
    setShown(0);
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const n = Math.floor(((performance.now() - t0) / 1000) * CPS);
      setShown(Math.min(n, text.length));
      if (n >= text.length) window.clearInterval(id);
    }, 30);
    return () => window.clearInterval(id);
  }, [text, still]);

  const buttons = () => [...(listRef.current?.querySelectorAll('button') ?? [])];
  useEffect(() => buttons()[0]?.focus({ preventScroll: true }), [line]);

  const pick = (r: TalkReply) => {
    if (r.do) onAction(r.do);
    else if (r.to) setLine(r.to);
    else onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const list = buttons();
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      const step = e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : e.code === 'ArrowUp' || e.code === 'KeyW' ? -1 : 0;
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (step) list[(at + step + list.length) % list.length]?.focus();
      else if (e.code === 'KeyE') (list[at] ?? list[0])?.click();
      else if (digit) list[Number(digit[1]) - 1]?.click();
      else if (e.code === 'Escape') onClose();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="talk" role="dialog" aria-label={`Разговор: ${talk.name}`} data-testid="talk">
      <div className="talk__face" aria-hidden="true">
        <i style={{ backgroundImage: `url(${base}assets/characters/${talk.portrait}.png)` }} />
      </div>
      <div className="talk__body">
        <p className="talk__name">{talk.name}</p>
        {/* текст целиком для скринридера, видимая часть печатается поверх зарезервированного места */}
        <p className="talk__text" onClick={() => setShown(text.length)}>
          <span className="sr-only" role="status">{text}</span>
          <span aria-hidden="true">{text.slice(0, shown)}<span className="talk__rest">{text.slice(shown)}</span></span>
        </p>
        <ul className="talk__replies" ref={listRef}>
          {replies.map((r) => (
            <li key={r.label}>
              <button type="button" onClick={() => pick(r)}>{r.label}</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
