/**
 * Кофе на глобусе. Лоты, фермы, оценки и цены — с карточек магазинов, сверено 28 декабря 2026.
 * Координаты — центр района, а не точка фермы.
 */
export interface Shop {
  name: string;
  about: string;
  /** Откуда едет обжаренный кофе: конец дуги на глобусе. */
  city: string;
  lat: number;
  lon: number;
}

export const SHOPS = {
  serikov: {
    name: 'Serikov Coffee',
    about: 'Обжаривают в Караганде. Самовывоз в Караганде, Алматы и Астане, есть доставка.',
    city: 'Караганда',
    lat: 49.8,
    lon: 73.1,
  },
  almaty: {
    name: 'Almaty.coffee',
    about: 'Локальная обжарка из Алматы. Доставка по городу и самовывоз.',
    city: 'Алматы',
    lat: 43.24,
    lon: 76.9,
  },
} satisfies Record<string, Shop>;

export interface Lot {
  name: string;
  region: string;
  /** Кто вырастил или обработал: ферма либо станция. */
  maker?: { kind: 'Ферма' | 'Станция'; name: string };
  variety?: string;
  process: string;
  /** Для чего обжарен. */
  roast: string;
  harvest?: number;
  score: string;
  notes: string[];
  price: string;
  shop: keyof typeof SHOPS;
  url: string;
  lat: number;
  lon: number;
}

export interface Origin {
  id: string;
  name: string;
  /** В какой стране / откуда: для подписей. */
  from: string;
  lots: Lot[];
}

const S = 'https://serikovcoffee.kz/catalog/coffee';
const FILTER = 'под фильтр';
const MEDIUM = 'средняя';

export const ORIGINS: Origin[] = [
  {
    id: 'ethiopia', name: 'Эфиопия', from: 'из Эфиопии',
    lots: [
      { name: 'Бомбе', region: 'Сидама', maker: { kind: 'Станция', name: 'Шантавене' }, variety: '74110, 74158', process: 'мытая', roast: FILTER, harvest: 2025, score: '87', notes: ['зелёный чай', 'цветы', 'малина', 'лимон', 'карамель'], price: '6 000 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1226/`, lat: 6.5, lon: 38.7 },
      { name: 'Оромо Ситро', region: 'Йергачеффе', variety: 'местные сорта', process: 'мытая', roast: MEDIUM, harvest: 2025, score: '85', notes: ['зелёный чай', 'жасмин', 'бергамот', 'апельсин', 'карамель'], price: '4 300 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1424/`, lat: 6.16, lon: 38.2 },
      { name: 'Абиссиния', region: 'Гуджи', variety: 'местные сорта', process: 'натуральная', roast: MEDIUM, harvest: 2025, score: '86', notes: ['тёмная ягода', 'карамель', 'яблоко', 'сухофрукты', 'эрл грей'], price: '4 300 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/2918/`, lat: 5.6, lon: 39.0 },
    ],
  },
  {
    id: 'kenya', name: 'Кения', from: 'из Кении',
    lots: [
      { name: 'Ндуруту', region: 'Ниери', maker: { kind: 'Станция', name: 'Ндуруту' }, variety: 'SL28, SL34, Руиру 11', process: 'натуральная', roast: FILTER, harvest: 2025, score: '87,25', notes: ['ежевика', 'шоколад', 'красное яблоко', 'макадамия', 'чёрный чай'], price: '6 200 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1354/`, lat: -0.42, lon: 36.95 },
      { name: 'Чепсангор Хиллс', region: 'Нанди Хиллс', maker: { kind: 'Станция', name: 'Чепсангор Хиллс' }, variety: 'Батиан, Руиру 11', process: 'мытая', roast: FILTER, harvest: 2025, score: '87,5', notes: ['малина', 'красная смородина', 'шиповник', 'чёрный чай', 'карамель'], price: '5 600 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1350/`, lat: 0.1, lon: 35.18 },
    ],
  },
  {
    id: 'rwanda', name: 'Руанда', from: 'из Руанды',
    lots: [
      { name: 'Фуджи', region: 'Ньяругуру', maker: { kind: 'Станция', name: 'Фуджи' }, variety: 'Бурбон', process: 'анаэробная, с банановым пивом', roast: FILTER, harvest: 2025, score: '87,5', notes: ['тропические фрукты', 'банановый пирог', 'шоколад', 'сухофрукты'], price: '13 000 ₸ за 200 г', shop: 'serikov', url: `${S}/unikalnyy-kofe/1407/`, lat: -2.7, lon: 29.55 },
      { name: 'Икивигуто', region: 'Кизи-Рифт', variety: 'Бурбон', process: 'натуральная', roast: MEDIUM, harvest: 2025, score: '86', notes: ['тёмные ягоды', 'красные ягоды', 'красное яблоко', 'тёмный шоколад'], price: '4 400 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/939/`, lat: -2.45, lon: 29.4 },
    ],
  },
  {
    id: 'brazil', name: 'Бразилия', from: 'из Бразилии',
    lots: [
      { name: 'Барбоза Качоейра', region: 'Серрадо Минейро', maker: { kind: 'Ферма', name: 'Качоейра' }, variety: 'жёлтый катуаи', process: 'натуральная', roast: FILTER, harvest: 2025, score: '87', notes: ['тёмные ягоды', 'специи', 'грильяж в шоколаде', 'жёлтые фрукты', 'красные ягоды'], price: '4 600 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1305/`, lat: -18.6, lon: -46.8 },
      { name: 'Нуньес Арамоса', region: 'Патросинью, Минас-Жерайс', maker: { kind: 'Ферма', name: 'Бом Жардим' }, process: 'анаэробная, 90 часов в мешках', roast: FILTER, harvest: 2026, score: '88', notes: ['клубника', 'малиновый джем', 'мандарин', 'кешью', 'карамель'], price: '6 800 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/5801/`, lat: -18.94, lon: -46.99 },
      { name: 'Трес Понтас', region: 'Минас-Жерайс', variety: 'мундо ново', process: 'натуральная', roast: MEDIUM, harvest: 2025, score: '83', notes: ['шоколад', 'фундук', 'сухофрукты', 'карамель'], price: '3 600 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1358/`, lat: -21.37, lon: -45.51 },
    ],
  },
  {
    id: 'colombia', name: 'Колумбия', from: 'из Колумбии',
    lots: [
      { name: 'Райп Уила', region: 'Уила', variety: 'катурра, колумбия, тамбо', process: 'мытая', roast: MEDIUM, harvest: 2025, score: '86,5', notes: ['шоколад', 'яблочный джем', 'сухофрукты', 'апельсин'], price: '4 200 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1320/`, lat: 2.2, lon: -75.8 },
    ],
  },
  {
    id: 'peru', name: 'Перу', from: 'из Перу',
    lots: [
      { name: 'Куэрофинка', region: 'Кахамарка', maker: { kind: 'Ферма', name: 'Куэрофинка' }, variety: 'Типика', process: 'анаэробная, мытая', roast: FILTER, harvest: 2026, score: '87', notes: ['цветы', 'мандарин', 'красное яблоко', 'карамель'], price: '5 400 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1439/`, lat: -5.7, lon: -78.8 },
      { name: 'Ла Чиримоя, гейша', region: 'Кахамарка', maker: { kind: 'Ферма', name: 'Ла Чиримоя' }, variety: 'Гейша', process: 'натуральная', roast: FILTER, harvest: 2025, score: '89', notes: ['жасмин', 'малина', 'персик', 'лимонная карамель'], price: '11 000 ₸ за 200 г', shop: 'serikov', url: `${S}/unikalnyy-kofe/1451/`, lat: -5.5, lon: -78.9 },
    ],
  },
  {
    id: 'guatemala', name: 'Гватемала', from: 'из Гватемалы',
    lots: [
      { name: 'Пампохила', region: 'Атитлан', maker: { kind: 'Ферма', name: 'Пампохила' }, variety: 'Катурра', process: 'анаэробная', roast: FILTER, harvest: 2026, score: '87,25', notes: ['ягодный ликёр', 'вино', 'красное яблоко', 'апельсин', 'карамель'], price: '5 600 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/5320/`, lat: 14.65, lon: -91.2 },
      { name: 'Лос Андес, гейша', region: 'Атитлан', maker: { kind: 'Ферма', name: 'Лос Андес' }, variety: 'Гейша', process: 'натуральная', roast: FILTER, harvest: 2025, score: '88,5', notes: ['белые цветы', 'абрикос', 'манго', 'малина', 'мёд'], price: '7 800 ₸ за 200 г', shop: 'serikov', url: `${S}/unikalnyy-kofe/1387/`, lat: 14.54, lon: -91.18 },
    ],
  },
  {
    id: 'salvador', name: 'Сальвадор', from: 'из Сальвадора',
    lots: [
      { name: 'Андрес Салаверрия', region: 'Апанека-Иламатепек', maker: { kind: 'Ферма', name: 'Сан-Франциско' }, variety: 'Бурбон', process: 'анаэробная', roast: FILTER, harvest: 2025, score: '87,5', notes: ['ягодный ликёр', 'красные специи', 'мёд', 'красное вино', 'папайя'], price: '5 000 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1345/`, lat: 13.86, lon: -89.8 },
      { name: 'Братья Мена, гейша', region: 'Апанека-Иламатепек', maker: { kind: 'Ферма', name: 'Вилла Эспанья' }, variety: 'Гейша', process: 'мытая', roast: FILTER, harvest: 2025, score: '87,75', notes: ['цветы', 'гвоздика', 'бергамот', 'абрикос', 'мёд'], price: '7 600 ₸ за 200 г', shop: 'serikov', url: `${S}/unikalnyy-kofe/1094/`, lat: 13.9, lon: -89.72 },
    ],
  },
  {
    id: 'honduras', name: 'Гондурас', from: 'из Гондураса',
    lots: [
      { name: 'Гондурас SHG', region: 'высокогорье', process: 'мытая', roast: 'средняя, 3 из 5', score: '82–84', notes: ['молочный шоколад', 'карамель', 'орехи', 'сухофрукты'], price: 'от 4 125 ₸', shop: 'almaty', url: 'https://almaty.coffee/shop/Honduras-shg', lat: 14.6, lon: -88.2 },
    ],
  },
  {
    id: 'nicaragua', name: 'Никарагуа', from: 'из Никарагуа',
    lots: [
      { name: 'Макукан', region: 'Нуэва-Сеговия', variety: 'катимор, катурра, катуаи', process: 'натуральная', roast: MEDIUM, harvest: 2025, score: '84,5', notes: ['орех', 'курага', 'шоколад', 'тёмные ягоды'], price: '4 400 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1356/`, lat: 13.75, lon: -86.4 },
    ],
  },
  {
    id: 'costa-rica', name: 'Коста-Рика', from: 'из Коста-Рики',
    lots: [
      { name: 'Монте Альто', region: 'Тарразу', maker: { kind: 'Ферма', name: 'Монте Альто' }, variety: 'венесия', process: 'мытая, с преферментацией', roast: FILTER, harvest: 2026, score: '87', notes: ['тропические фрукты', 'голубика', 'апельсин', 'орех', 'мёд'], price: '5 600 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/5324/`, lat: 9.66, lon: -84.02 },
      { name: 'Монте Альто, анаэробная', region: 'Тарразу', maker: { kind: 'Ферма', name: 'Монте Альто' }, variety: 'сан-исидро 48', process: 'анаэробная', roast: FILTER, harvest: 2026, score: '88,5', notes: ['фруктовый ликёр', 'манго', 'вишня', 'жёлтое яблоко', 'шоколад'], price: '7 200 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/5327/`, lat: 9.66, lon: -84.02 },
    ],
  },
  {
    id: 'mexico', name: 'Мексика', from: 'из Мексики',
    lots: [
      { name: 'Чабела, без кофеина', region: 'Чьяпас', variety: 'катимор, Бурбон, Типика', process: 'мытая', roast: MEDIUM, harvest: 2025, score: '84', notes: ['выпечка', 'изюм', 'специи', 'сухофрукты', 'шоколад'], price: '4 800 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1360/`, lat: 16.4, lon: -92.4 },
    ],
  },
];

export const CHECKED = '28 декабря 2026';

/** Цвет ноты: по нему складывается «букет» в карточке. */
const NOTE_COLORS: [RegExp, string][] = [
  [/чай|эрл/, '#8a9a4b'],
  [/цвет|жасмин|роза/, '#e6c6d6'],
  [/малин|клубник|вишн|смородин|шиповник|красн.*(ягод|яблок)/, '#c8364a'],
  [/ежевик|голубик|т[её]мн.*ягод/, '#5b3566'],
  [/вин|лик[её]р/, '#7d1f38'],
  [/лимон|бергамот|жёлт/, '#e9c63f'],
  [/апельсин|мандарин|абрикос|персик|манго|папай|тропич|курага/, '#ee9038'],
  [/карамел|м[её]д|выпечк|пирог/, '#d08a35'],
  [/шоколад|грильяж/, '#5a3020'],
  [/орех|фундук|кешью|макадам/, '#b08a5e'],
  [/изюм|сухофрукт/, '#8a4a2c'],
  [/специ|гвоздик/, '#a5512a'],
  [/яблок|яблоч/, '#a8b84a'],
];
export const noteColor = (note: string) => NOTE_COLORS.find(([re]) => re.test(note))?.[1] ?? '#a8855f';

/** Расстояние по поверхности Земли, км. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
