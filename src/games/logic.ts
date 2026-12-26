import { Chess } from 'chess.js';

export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

// ---------------------------------------------------------------- двойники

export interface Person { name: string; born: string; country: string }
export interface Pair { client: Person; listed: Person; same: boolean; why: string }

const p = (name: string, born: string, country: string): Person => ({ name, born, country });

/** Люди вымышлены. Правило одно на все пары: имя может быть записано иначе, дата рождения обязана совпасть. */
export const PAIRS: Pair[] = [
  { client: p('Мухамеджан Сериков', '14.03.1981', 'Казахстан'), listed: p('SERIKOV Mukhamedzhan', '14.03.1981', 'Казахстан'), same: true, why: 'То же имя латиницей, фамилия стоит первой. Дата совпала.' },
  { client: p('Мухамеджан Сериков', '02.11.1994', 'Казахстан'), listed: p('SERIKOV Mukhamedzhan', '14.03.1981', 'Казахстан'), same: false, why: 'Полный тёзка. Даты рождения разные.' },
  { client: p('Айгуль Нурланова', '27.06.1988', 'Казахстан'), listed: p('NURLANOVA Aigerim', '27.06.1988', 'Казахстан'), same: false, why: 'Айгуль и Айгерим это разные имена, хотя дата совпала.' },
  { client: p('Юсуф Ахмедов', '09.09.1976', 'Узбекистан'), listed: p('AKHMEDOV Yusuf', '09.09.1976', 'Узбекистан'), same: true, why: 'Ю передали как Yu, порядок слов другой. Человек один.' },
  { client: p('Александр Ким', '30.01.1990', 'Казахстан'), listed: p('KIM Alexandra', '30.01.1990', 'Казахстан'), same: false, why: 'Александр и Александра. Одна буква меняет человека.' },
  { client: p('Жанна Ермекова', '18.12.1985', 'Казахстан'), listed: p('YERMEKOVA Zhanna', '18.12.1985', 'Казахстан'), same: true, why: 'Е в начале фамилии часто пишут как Ye.' },
  { client: p('Дмитрий Орлов', '05.05.1979', 'Россия'), listed: p('ORLOV Dmitry', '05.06.1979', 'Россия'), same: false, why: 'Месяц рождения другой: май и июнь.' },
  { client: p('Хасан Аль-Масри', '21.08.1972', 'Египет'), listed: p('ALMASRI Hassan', '21.08.1972', 'Египет'), same: true, why: 'Приставку «аль» пишут слитно, раздельно и через дефис.' },
  { client: p('Ержан Касымов', '11.04.1983', 'Казахстан'), listed: p('KASSYMOV Yerzhan', '11.04.1983', 'Казахстан'), same: true, why: 'Двойная S и Ye появились при переводе в латиницу.' },
  { client: p('Ержан Касымов', '11.04.1983', 'Казахстан'), listed: p('KASSENOV Yerzhan', '11.04.1983', 'Казахстан'), same: false, why: 'Касымов и Касенов это разные фамилии.' },
  { client: p('Мария Иванова', '16.10.1991', 'Россия'), listed: p('IVANOVA Mariya', '16.10.1961', 'Россия'), same: false, why: 'Между датами тридцать лет.' },
  { client: p('Чингиз Омаров', '03.02.1987', 'Казахстан'), listed: p('OMAROV Shyngys', '03.02.1987', 'Казахстан'), same: true, why: 'Чингиз и Шыңғыс это одно имя на разных языках.' },
  { client: p('Ли Вэй', '25.07.1980', 'Китай'), listed: p('WEI Li', '19.02.1968', 'Китай'), same: false, why: 'Имя частое, а дата рождения другая.' },
  { client: p('Наталья Цой', '08.03.1984', 'Казахстан'), listed: p('TSOY Natalya', '08.03.1984', 'Казахстан'), same: true, why: 'Обычная запись фамилии Цой латиницей.' },
];

/** Десять пар: поровну совпадений и разных людей. */
export function dealPairs(random = Math.random): Pair[] {
  const pick = (same: boolean) => shuffle(PAIRS.filter((x) => x.same === same), random).slice(0, 5);
  return shuffle([...pick(true), ...pick(false)], random);
}

// ---------------------------------------------------------------- картотека

export const CARDS = 100;
/** Больше открывать не придётся, если каждый раз делить остаток пополам. */
export const HALVING_LIMIT = Math.floor(Math.log2(CARDS)) + 1;

export function dealCards(random = Math.random): { cards: number[]; target: number } {
  const cards: number[] = [];
  let n = 0;
  for (let i = 0; i < CARDS; i++) cards.push((n += 1 + Math.floor(random() * 17)));
  return { cards, target: cards[Math.floor(random() * CARDS)]! };
}

/** Границы, в которых ещё может стоять карточка, по уже открытым. */
export function rangeLeft(cards: readonly number[], target: number, opened: Iterable<number>): [number, number] {
  let lo = 0;
  let hi = cards.length - 1;
  for (const i of opened) {
    if (cards[i]! < target) lo = Math.max(lo, i + 1);
    else if (cards[i]! > target) hi = Math.min(hi, i - 1);
    else return [i, i];
  }
  return [lo, hi];
}

// ---------------------------------------------------------------- такси

/** # дом, . улица, T машина, A и B пассажиры, a и b их адреса. */
export const CITIES: string[][] = [
  ['T...A..', '.#.#.#.', '..b....', '.#.#.#.', '...B..a'],
  ['A..#...', '.#...#b', '...T...', '.#.#.#.', 'B..#..a'],
  ['b.#A...', '....#.#', '.##....', '.B#.#.#', '....T.a'],
];

export interface Spot { x: number; y: number }
export interface City { w: number; h: number; walls: boolean[]; taxi: Spot; from: [Spot, Spot]; to: [Spot, Spot] }
/** 0 ждёт, 1 в машине, 2 приехал. */
export type Ride = 0 | 1 | 2;
export interface TaxiState { at: Spot; rides: [Ride, Ride] }

export function parseCity(rows: string[]): City {
  const find = (c: string): Spot => {
    const y = rows.findIndex((r) => r.includes(c));
    return { x: rows[y]!.indexOf(c), y };
  };
  return {
    w: rows[0]!.length,
    h: rows.length,
    walls: rows.flatMap((r) => [...r].map((c) => c === '#')),
    taxi: find('T'),
    from: [find('A'), find('B')],
    to: [find('a'), find('b')],
  };
}

const eq = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y;
export const isStreet = (c: City, s: Spot) => s.x >= 0 && s.y >= 0 && s.x < c.w && s.y < c.h && !c.walls[s.y * c.w + s.x];

/** Машина приехала на клетку: высадить того, кто доехал, затем посадить, если место свободно. */
export function arrive(c: City, at: Spot, before: [Ride, Ride]): TaxiState {
  const rides: [Ride, Ride] = [...before];
  for (const i of [0, 1] as const) if (rides[i] === 1 && eq(at, c.to[i])) rides[i] = 2;
  for (const i of [0, 1] as const) if (rides[i] === 0 && !rides.includes(1) && eq(at, c.from[i])) rides[i] = 1;
  return { at, rides };
}

const STEPS: Spot[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];

/** Кратчайший маршрут на обоих пассажиров, в клетках. */
export function bestRoute(c: City): number {
  const key = (s: TaxiState) => `${s.at.x},${s.at.y},${s.rides}`;
  let wave = [arrive(c, c.taxi, [0, 0])];
  const seen = new Set(wave.map(key));
  for (let steps = 0; wave.length; steps++) {
    if (wave.some((s) => s.rides[0] === 2 && s.rides[1] === 2)) return steps;
    const next: TaxiState[] = [];
    for (const s of wave) {
      for (const d of STEPS) {
        const at = { x: s.at.x + d.x, y: s.at.y + d.y };
        if (!isStreet(c, at)) continue;
        const n = arrive(c, at, s.rides);
        if (seen.has(key(n))) continue;
        seen.add(key(n));
        next.push(n);
      }
    }
    wave = next;
  }
  return Infinity;
}

// ---------------------------------------------------------------- мат в один ход

export const MATES: Array<{ fen: string; name: string }> = [
  { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', name: 'Мат на последней горизонтали: пешки не дают королю уйти' },
  { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', name: 'Детский мат: ферзя защищает слон' },
  { fen: '7k/R7/8/8/8/8/8/1R4K1 w - - 0 1', name: 'Линейный мат двумя ладьями' },
  { fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', name: 'Дурацкий мат: самый быстрый в шахматах' },
  { fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', name: 'Ферзь вплотную под защитой короля' },
  { fen: 'k7/8/1K6/8/5B2/8/8/5B2 w - - 0 1', name: 'Мат двумя слонами в углу' },
  { fen: '7k/R7/5N2/8/8/8/8/6K1 w - - 0 1', name: 'Арабский мат: ладью защищает конь' },
  { fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', name: 'Спёртый мат: королю мешают свои фигуры' },
];

export function isMate(fen: string, from: string, to: string): { legal: boolean; mate: boolean; san: string } {
  const chess = new Chess(fen);
  const move = chess.moves({ verbose: true }).find((m) => m.from === from && m.to === to);
  if (!move) return { legal: false, mate: false, san: '' };
  chess.move(move);
  return { legal: true, mate: chess.isCheckmate(), san: move.san };
}
