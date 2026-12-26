/** Список игр. Одни и те же игры открываются в деревне (#/play/game/<id>) и на лендинге (#/game/<id>). */
export type GameId = 'names' | 'index' | 'taxi' | 'mate';

export interface GameInfo {
  id: GameId;
  title: string;
  /** Где игра стоит в деревне. */
  place: string;
  text: string;
  /** Как показать рекорд. Меньше лучше или больше лучше. */
  record: { better: 'less' | 'more'; label: (n: number) => string };
}

export const plural = (n: number, one: string, few: string, many: string) => {
  const d = n % 10;
  const h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
};

export const GAMES: GameInfo[] = [
  {
    id: 'names',
    title: 'Двойники',
    place: 'Банк',
    text: 'Клиент похож на запись из списка. Решите, один это человек или разные.',
    record: { better: 'more', label: (n) => `${n} из 10` },
  },
  {
    id: 'index',
    title: 'Картотека',
    place: 'Библиотека',
    text: 'Сто карточек стоят по порядку. Найдите нужную, открыв как можно меньше.',
    record: { better: 'less', label: (n) => plural(n, 'карточка', 'карточки', 'карточек') },
  },
  {
    id: 'taxi',
    title: 'Два пассажира',
    place: 'Повозка у огорода',
    text: 'Развезите двоих по адресам. В машине одно место, поэтому важен порядок.',
    record: { better: 'less', label: (n) => (n === 0 ? 'без лишних клеток' : `лишних клеток: ${n}`) },
  },
  {
    id: 'mate',
    title: 'Мат в один ход',
    place: 'Шахматный клуб',
    text: 'Восемь позиций. В каждой есть ровно один ход, который сразу ставит мат.',
    record: { better: 'less', label: (n) => (n === 0 ? 'без ошибок' : plural(n, 'ошибка', 'ошибки', 'ошибок')) },
  },
];

export const gameById = (id: string | undefined) => GAMES.find((g) => g.id === id);

const KEY = 'myroad:records';
export type RecordKey = GameId | 'hens';

export function readRecords(): Partial<Record<RecordKey, number>> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!raw || typeof raw !== 'object') return {};
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)));
  } catch {
    return {};
  }
}

/** Сохраняет результат, если он лучше прежнего. Возвращает true для нового рекорда. */
export function saveRecord(id: RecordKey, value: number, better: 'less' | 'more'): boolean {
  const all = readRecords();
  const old = all[id];
  if (old !== undefined && (better === 'less' ? value >= old : value <= old)) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...all, [id]: value }));
  } catch {
    // хранилище закрыто: играть можно, рекорд просто не запомнится
  }
  return true;
}
