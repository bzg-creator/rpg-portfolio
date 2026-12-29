/**
 * Кофе на глобусе. Лоты, фермы, оценки и цены: с карточек магазинов, сверено в день CHECKED.
 * Координаты: центр района, а не точка фермы.
 */
export interface Shop {
  name: string;
  about: string;
  /** Как заказать в Казахстан. */
  ships: string;
  /** Откуда едет обжаренный кофе: конец дуги на глобусе. */
  city: string;
  lat: number;
  lon: number;
}

export const SHOPS = {
  serikov: {
    name: 'Serikov Coffee',
    about: 'Обжаривают в Караганде.',
    ships: 'Самовывоз в Караганде, Алматы и Астане, есть доставка.',
    city: 'Караганда',
    lat: 49.8,
    lon: 73.1,
  },
  almaty: {
    name: 'Almaty.coffee',
    about: 'Локальная обжарка из Алматы.',
    ships: 'Доставка по городу и самовывоз.',
    city: 'Алматы',
    lat: 43.24,
    lon: 76.9,
  },
  logia: {
    name: 'Coffeelogia',
    about: 'Обжаривают в Алматы.',
    ships: 'Доставка по Алматы и другим городам.',
    city: 'Алматы',
    lat: 43.24,
    lon: 76.9,
  },
  craft: {
    name: 'Craft Coffee',
    about: 'Обжаривают в Алматы с 2017 года.',
    ships: 'Доставка по Алматы, в регионы по согласованию.',
    city: 'Алматы',
    lat: 43.24,
    lon: 76.9,
  },
  seventy: {
    name: 'Seventy Coffee',
    about: 'Обжарка из Алматы.',
    ships: 'Доставка по Алматы и Казахстану.',
    city: 'Алматы',
    lat: 43.24,
    lon: 76.9,
  },
  barista: {
    name: 'Barista Shop',
    about: 'Обжаривают в Алматы.',
    ships: 'Доставка по Казахстану.',
    city: 'Алматы',
    lat: 43.24,
    lon: 76.9,
  },
  island: {
    name: 'Sea Island Coffee',
    about: 'Редкий кофе с островов, Лондон.',
    ships: 'Отправляют почти в любую страну, Казахстан есть в списке. Доставку и пошлины считают при заказе.',
    city: 'Лондон',
    lat: 51.5,
    lon: -0.12,
  },
  volcanica: {
    name: 'Volcanica Coffee',
    about: 'Обжаривают в США, штат Джорджия.',
    ships: 'Отправляют в другие страны, цену доставки покажут при заказе. Пошлина на получателе.',
    city: 'Атланта',
    lat: 33.75,
    lon: -84.39,
  },
  greenwell: {
    name: 'Greenwell Farms',
    about: 'Магазин самой фермы на Гавайях.',
    ships: 'Доставку в Казахстан уточните у фермы.',
    city: 'Кона',
    lat: 19.51,
    lon: -155.92,
  },
  skybury: {
    name: 'Skybury',
    about: 'Магазин самой плантации.',
    ships: 'Доставку в Казахстан уточните у фермы.',
    city: 'Мариба',
    lat: -17.0,
    lon: 145.42,
  },
  grain: {
    name: 'Grain d’Excellence',
    about: 'Магазин из Франции.',
    ships: 'Отправляют только во Францию, в Казахстан не везут.',
    city: 'Париж',
    lat: 48.86,
    lon: 2.35,
  },
} satisfies Record<string, Shop>;

export interface Lot {
  name: string;
  region: string;
  /** Кто вырастил или обработал: ферма либо станция. */
  maker?: { kind: 'Ферма' | 'Станция'; name: string };
  variety?: string;
  process?: string;
  /** Для чего обжарен. */
  roast?: string;
  harvest?: number;
  score?: string;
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
  /** Чем место удивляет. Факт со страницы магазина или фермы. */
  fact?: string;
  lots: Lot[];
}

const S = 'https://serikovcoffee.kz/catalog/coffee';
const L = 'https://coffeelogia.kz';
const I = 'https://seaislandcoffee.com/products';
const FILTER = 'под фильтр';
const MEDIUM = 'средняя';

export const ORIGINS: Origin[] = [
  {
    id: 'ethiopia', name: 'Эфиопия', from: 'из Эфиопии',
    lots: [
      { name: 'Бомбе', region: 'Сидама', maker: { kind: 'Станция', name: 'Шантавене' }, variety: '74110, 74158', process: 'мытая', roast: FILTER, harvest: 2025, score: '87', notes: ['зелёный чай', 'цветы', 'малина', 'лимон', 'карамель'], price: '6 000 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1226/`, lat: 6.5, lon: 38.7 },
      { name: 'Оромо Ситро', region: 'Йергачеффе', variety: 'местные сорта', process: 'мытая', roast: MEDIUM, harvest: 2025, score: '85', notes: ['зелёный чай', 'жасмин', 'бергамот', 'апельсин', 'карамель'], price: '4 300 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1424/`, lat: 6.16, lon: 38.2 },
      { name: 'Абиссиния', region: 'Гуджи', variety: 'местные сорта', process: 'натуральная', roast: MEDIUM, harvest: 2025, score: '86', notes: ['тёмная ягода', 'карамель', 'яблоко', 'сухофрукты', 'эрл грей'], price: '4 300 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/2918/`, lat: 5.6, lon: 39.0 },
      { name: 'Ададо', region: 'Йергачеффе', process: 'натуральная', roast: MEDIUM, score: '88', notes: ['красный апельсин', 'гранат', 'манго', 'цветы', 'мёд'], price: '5 870 ₸ за 250 г', shop: 'logia', url: `${L}/ethiopia-adado`, lat: 6.1, lon: 38.3 },
      { name: 'Лалеса', region: 'Йергачеффе', process: 'мытая', score: '86–88', notes: ['цветы', 'цитрус', 'чай'], price: '6 000 ₸ за 150 г', shop: 'seventy', url: 'https://seventycoffee.kz/tproduct/5055279803-971941302804-ethiopia-lalesa', lat: 6.2, lon: 38.25 },
    ],
  },
  {
    id: 'kenya', name: 'Кения', from: 'из Кении',
    lots: [
      { name: 'Ндуруту', region: 'Ниери', maker: { kind: 'Станция', name: 'Ндуруту' }, variety: 'SL28, SL34, Руиру 11', process: 'натуральная', roast: FILTER, harvest: 2025, score: '87,25', notes: ['ежевика', 'шоколад', 'красное яблоко', 'макадамия', 'чёрный чай'], price: '6 200 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1354/`, lat: -0.42, lon: 36.95 },
      { name: 'Чепсангор Хиллс', region: 'Нанди Хиллс', maker: { kind: 'Станция', name: 'Чепсангор Хиллс' }, variety: 'Батиан, Руиру 11', process: 'мытая', roast: FILTER, harvest: 2025, score: '87,5', notes: ['малина', 'красная смородина', 'шиповник', 'чёрный чай', 'карамель'], price: '5 600 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1350/`, lat: 0.1, lon: 35.18 },
      { name: 'Кения AA', region: 'Кения', variety: 'Бурбон, Кент', process: 'мытая', roast: MEDIUM, score: '85', notes: ['ежевика', 'вишня', 'шоколад', 'цитрус', 'смородина'], price: '6 350 ₸ за 250 г', shop: 'logia', url: `${L}/kenya-bluemountain`, lat: -0.5, lon: 37.1 },
    ],
  },
  {
    id: 'rwanda', name: 'Руанда', from: 'из Руанды',
    lots: [
      { name: 'Фуджи', region: 'Ньяругуру', maker: { kind: 'Станция', name: 'Фуджи' }, variety: 'Бурбон', process: 'анаэробная, с банановым пивом', roast: FILTER, harvest: 2025, score: '87,5', notes: ['тропические фрукты', 'банановый пирог', 'шоколад', 'сухофрукты'], price: '13 000 ₸ за 200 г', shop: 'serikov', url: `${S}/unikalnyy-kofe/1407/`, lat: -2.7, lon: 29.55 },
      { name: 'Икивигуто', region: 'Кизи-Рифт', variety: 'Бурбон', process: 'натуральная', roast: MEDIUM, harvest: 2025, score: '86', notes: ['тёмные ягоды', 'красные ягоды', 'красное яблоко', 'тёмный шоколад'], price: '4 400 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/939/`, lat: -2.45, lon: 29.4 },
      { name: 'Кинини', region: 'Руанда', process: 'натуральная', roast: MEDIUM, score: '86', notes: ['вишня', 'чай', 'фруктовая карамель', 'марципан'], price: '6 950 ₸ за 250 г', shop: 'logia', url: `${L}/rwandakinininatural`, lat: -1.75, lon: 29.95 },
      { name: 'Хумуре', region: 'Руанда', maker: { kind: 'Станция', name: 'Хумуре' }, notes: ['чёрный чай', 'ягоды', 'персик', 'цитрус', 'жасмин'], price: 'от 4 625 ₸ за 250 г', shop: 'almaty', url: 'https://almaty.coffee/shop/Rwanda-Humure-Abishyizehamwe', lat: -1.9, lon: 30.3 },
    ],
  },
  {
    id: 'brazil', name: 'Бразилия', from: 'из Бразилии',
    lots: [
      { name: 'Барбоза Качоейра', region: 'Серрадо Минейро', maker: { kind: 'Ферма', name: 'Качоейра' }, variety: 'жёлтый катуаи', process: 'натуральная', roast: FILTER, harvest: 2025, score: '87', notes: ['тёмные ягоды', 'специи', 'грильяж в шоколаде', 'жёлтые фрукты', 'красные ягоды'], price: '4 600 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1305/`, lat: -18.6, lon: -46.8 },
      { name: 'Нуньес Арамоса', region: 'Патросинью, Минас-Жерайс', maker: { kind: 'Ферма', name: 'Бом Жардим' }, process: 'анаэробная, 90 часов в мешках', roast: FILTER, harvest: 2026, score: '88', notes: ['клубника', 'малиновый джем', 'мандарин', 'кешью', 'карамель'], price: '6 800 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/5801/`, lat: -18.94, lon: -46.99 },
      { name: 'Трес Понтас', region: 'Минас-Жерайс', variety: 'мундо ново', process: 'натуральная', roast: MEDIUM, harvest: 2025, score: '83', notes: ['шоколад', 'фундук', 'сухофрукты', 'карамель'], price: '3 600 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1358/`, lat: -21.37, lon: -45.51 },
      { name: 'Сантос', region: 'Сан-Паулу', process: 'натуральная', roast: MEDIUM, score: '82', notes: ['какао', 'карамель', 'молочный шоколад', 'жареные орехи'], price: '4 550 ₸ за 250 г', shop: 'logia', url: `${L}/brazil-santos`, lat: -22.4, lon: -47.0 },
      { name: 'Серрадо', region: 'Серрадо', process: 'натуральная', score: '82–84', notes: ['шоколад', 'орех', 'карамель'], price: '4 000 ₸ за 250 г', shop: 'seventy', url: 'https://seventycoffee.kz/brazil', lat: -19.0, lon: -46.6 },
      { name: 'Птица жаку', region: 'Эспириту-Санту', maker: { kind: 'Ферма', name: 'Камосин' }, process: 'через птицу жаку, потом сушка до трёх месяцев', notes: ['мягкий сладкий вкус без горечи'], price: '£140 за 125 г', shop: 'island', url: `${I}/jacu-bird`, lat: -20.4, lon: -41.0 },
    ],
  },
  {
    id: 'colombia', name: 'Колумбия', from: 'из Колумбии',
    lots: [
      { name: 'Райп Уила', region: 'Уила', variety: 'катурра, колумбия, тамбо', process: 'мытая', roast: MEDIUM, harvest: 2025, score: '86,5', notes: ['шоколад', 'яблочный джем', 'сухофрукты', 'апельсин'], price: '4 200 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1320/`, lat: 2.2, lon: -75.8 },
      { name: 'Ла Албания', region: 'Колумбия', variety: 'кастильо, катурра, Типика', process: 'мытая', roast: MEDIUM, score: '84', notes: ['тёмная карамель', 'малина', 'яблоко', 'шоколад', 'вишня'], price: '5 600 ₸ за 250 г', shop: 'logia', url: `${L}/colombia-la-albania`, lat: 4.6, lon: -75.6 },
      { name: 'Супремо', region: 'восточный Кальдас', process: 'мытая', roast: MEDIUM, score: '83–84', notes: ['какао', 'карамель', 'ваниль', 'цитрус'], price: '4 900 ₸ за 250 г', shop: 'logia', url: `${L}/colombia-supremo`, lat: 5.25, lon: -75.1 },
      { name: 'Супремо, катурра', region: 'Колумбия', variety: 'катурра', process: 'мытая', roast: FILTER, score: '82,8', notes: ['красное яблоко', 'орехи', 'шоколад'], price: '4 750 ₸ за 250 г', shop: 'seventy', url: 'https://seventycoffee.kz/colombia_filter', lat: 4.8, lon: -75.7 },
    ],
  },
  {
    id: 'peru', name: 'Перу', from: 'из Перу',
    lots: [
      { name: 'Куэрофинка', region: 'Кахамарка', maker: { kind: 'Ферма', name: 'Куэрофинка' }, variety: 'Типика', process: 'анаэробная, мытая', roast: FILTER, harvest: 2026, score: '87', notes: ['цветы', 'мандарин', 'красное яблоко', 'карамель'], price: '5 400 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/1439/`, lat: -5.7, lon: -78.8 },
      { name: 'Ла Чиримоя, гейша', region: 'Кахамарка', maker: { kind: 'Ферма', name: 'Ла Чиримоя' }, variety: 'Гейша', process: 'натуральная', roast: FILTER, harvest: 2025, score: '89', notes: ['жасмин', 'малина', 'персик', 'лимонная карамель'], price: '11 000 ₸ за 200 г', shop: 'serikov', url: `${S}/unikalnyy-kofe/1451/`, lat: -5.5, lon: -78.9 },
      { name: 'Монте Верде', region: 'Амасонас', process: 'натуральная', roast: MEDIUM, score: '86', notes: ['апельсин', 'мускатный виноград', 'белый ром', 'мармелад'], price: '7 650 ₸ за 250 г', shop: 'logia', url: `${L}/peru-monteverde`, lat: -6.2, lon: -77.9 },
    ],
  },
  {
    id: 'guatemala', name: 'Гватемала', from: 'из Гватемалы',
    lots: [
      { name: 'Пампохила', region: 'Атитлан', maker: { kind: 'Ферма', name: 'Пампохила' }, variety: 'Катурра', process: 'анаэробная', roast: FILTER, harvest: 2026, score: '87,25', notes: ['ягодный ликёр', 'вино', 'красное яблоко', 'апельсин', 'карамель'], price: '5 600 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/5320/`, lat: 14.65, lon: -91.2 },
      { name: 'Лос Андес, гейша', region: 'Атитлан', maker: { kind: 'Ферма', name: 'Лос Андес' }, variety: 'Гейша', process: 'натуральная', roast: FILTER, harvest: 2025, score: '88,5', notes: ['белые цветы', 'абрикос', 'манго', 'малина', 'мёд'], price: '7 800 ₸ за 200 г', shop: 'serikov', url: `${S}/unikalnyy-kofe/1387/`, lat: 14.54, lon: -91.18 },
      { name: 'Антигуа', region: 'Антигуа', process: 'мытая', roast: MEDIUM, score: '84–85', notes: ['чёрный чай', 'апельсин', 'ягоды'], price: '5 400 ₸ за 250 г', shop: 'logia', url: `${L}/guatemala-antigua`, lat: 14.55, lon: -90.75 },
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
      { name: 'Капукас', region: 'Лас-Капукас, Копан', roast: 'светлая', notes: [], price: 'от 5 000 ₸ за 250 г', shop: 'barista', url: 'https://baristashop.kz/tovaryi/coffee/honduras-hg', lat: 14.7, lon: -88.85 },
    ],
  },
  {
    id: 'nicaragua', name: 'Никарагуа', from: 'из Никарагуа',
    lots: [
      { name: 'Макукан', region: 'Нуэва-Сеговия', variety: 'катимор, катурра, катуаи', process: 'натуральная', roast: MEDIUM, harvest: 2025, score: '84,5', notes: ['орех', 'курага', 'шоколад', 'тёмные ягоды'], price: '4 400 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1356/`, lat: 13.75, lon: -86.4 },
      { name: 'Дон Виктор', region: 'центральные нагорья', variety: 'ява', process: 'мытая', roast: MEDIUM, score: '83', notes: ['лесной орех', 'абрикос', 'груша', 'карамель'], price: '5 020 ₸ за 250 г', shop: 'logia', url: `${L}/nicaragua-donvictor`, lat: 13.1, lon: -85.9 },
    ],
  },
  {
    id: 'costa-rica', name: 'Коста-Рика', from: 'из Коста-Рики',
    lots: [
      { name: 'Монте Альто', region: 'Тарразу', maker: { kind: 'Ферма', name: 'Монте Альто' }, variety: 'венесия', process: 'мытая, с преферментацией', roast: FILTER, harvest: 2026, score: '87', notes: ['тропические фрукты', 'голубика', 'апельсин', 'орех', 'мёд'], price: '5 600 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/5324/`, lat: 9.66, lon: -84.02 },
      { name: 'Монте Альто, анаэробная', region: 'Тарразу', maker: { kind: 'Ферма', name: 'Монте Альто' }, variety: 'сан-исидро 48', process: 'анаэробная', roast: FILTER, harvest: 2026, score: '88,5', notes: ['фруктовый ликёр', 'манго', 'вишня', 'жёлтое яблоко', 'шоколад'], price: '7 200 ₸ за 200 г', shop: 'serikov', url: `${S}/svetlaya/5327/`, lat: 9.66, lon: -84.02 },
      { name: 'Коффеа Диверса, гейша', region: 'у парка Ла-Амистад', maker: { kind: 'Ферма', name: 'Коффеа Диверса' }, variety: 'Гейша', process: 'хани', notes: [], price: '£20 за 125 г', shop: 'island', url: `${I}/costa-rica-geisha`, lat: 8.95, lon: -82.9 },
    ],
  },
  {
    id: 'mexico', name: 'Мексика', from: 'из Мексики',
    lots: [
      { name: 'Чабела, без кофеина', region: 'Чьяпас', variety: 'катимор, Бурбон, Типика', process: 'мытая', roast: MEDIUM, harvest: 2025, score: '84', notes: ['выпечка', 'изюм', 'специи', 'сухофрукты', 'шоколад'], price: '4 800 ₸ за 200 г', shop: 'serikov', url: `${S}/tyemnaya/1360/`, lat: 16.4, lon: -92.4 },
    ],
  },
  {
    id: 'panama', name: 'Панама', from: 'из Панамы',
    fact: 'Гейша с фермы в Бокете не раз ставила рекорды цены на аукционах.',
    lots: [
      { name: 'Бокете', region: 'Бокете', variety: 'Типика, катурра, Бурбон, катуаи', process: 'мытая', roast: MEDIUM, score: '82,5', notes: ['яблоко', 'вишня', 'молочный шоколад', 'изюм', 'киви'], price: '4 970 ₸ за 250 г', shop: 'logia', url: `${L}/panama-boquete`, lat: 8.78, lon: -82.44 },
      { name: 'Хартманн, гейша', region: 'Санта-Клара', maker: { kind: 'Ферма', name: 'Хартманн' }, variety: 'Гейша', notes: [], price: '£45 за 125 г', shop: 'island', url: `${I}/panama-hartmann-geisha`, lat: 8.85, lon: -82.75 },
    ],
  },
  {
    id: 'jamaica', name: 'Ямайка', from: 'с Ямайки',
    fact: 'Блю Маунтин растёт в почти постоянном тумане. Ферма Клифтон Маунт стоит на высоте 1300 м.',
    lots: [
      { name: 'Блю Маунтин', region: 'Голубые горы', maker: { kind: 'Ферма', name: 'Клифтон Маунт' }, notes: ['сливки', 'шоколад', 'цветы'], price: '£39 за 125 г', shop: 'island', url: `${I}/jamaica-blue-mountain-clifton`, lat: 18.09, lon: -76.7 },
      { name: 'Блю Маунтин, фунт', region: 'Голубые горы', maker: { kind: 'Ферма', name: 'Клифтон Маунт' }, notes: [], price: '$119,99 за 454 г', shop: 'volcanica', url: 'https://volcanicacoffee.com/products/jamaica-blue-mountain-coffee-clifton-mount-estate-100-certified-with-premium-blue-velvet-bag', lat: 18.09, lon: -76.7 },
    ],
  },
  {
    id: 'hawaii', name: 'Гавайи', from: 'с Гавайев',
    fact: 'Кофе растёт на вулканической земле. Семья Гринвелл живёт здесь с 1850 года.',
    lots: [
      { name: 'Кона', region: 'Кона, Большой остров', maker: { kind: 'Ферма', name: 'Гринвелл' }, roast: MEDIUM, notes: ['цитрус', 'карамель'], price: '$28 за 227 г', shop: 'greenwell', url: 'https://greenwellfarms.com/products/medium-roast', lat: 19.51, lon: -155.92 },
      { name: 'Кона Экстра Фэнси', region: 'Кона, Большой остров', maker: { kind: 'Ферма', name: 'Гринвелл' }, notes: ['шоколад', 'специи'], price: '£66 за 125 г', shop: 'island', url: `${I}/hawaii-kona-greenwell`, lat: 19.51, lon: -155.92 },
    ],
  },
  {
    id: 'galapagos', name: 'Галапагосы', from: 'с Галапагосов',
    fact: 'Острова-заповедник: химию фермерам ограничивают, чтобы беречь природу.',
    lots: [
      { name: 'Санта-Крус', region: 'остров Санта-Крус', variety: 'Бурбон', notes: ['шоколад', 'карамель'], price: '£28 за 125 г', shop: 'island', url: `${I}/galapagos-islands`, lat: -0.69, lon: -90.32 },
    ],
  },
  {
    id: 'st-helena', name: 'Остров Святой Елены', from: 'с острова Святой Елены',
    fact: 'Остров посреди Атлантики, место ссылки Наполеона. Зёрна привезли из Йемена в 1733 году.',
    lots: [
      { name: 'Бамбу Хедж', region: 'Санди-Бей', maker: { kind: 'Ферма', name: 'Бамбу Хедж' }, variety: 'Бурбон с зелёными кончиками', process: 'мытая родниковой водой', notes: ['мягкий сбалансированный вкус'], price: '£72 за 125 г', shop: 'island', url: `${I}/st-helena-bamboo-hedge`, lat: -15.972, lon: -5.71 },
      { name: 'Рэнгемс', region: 'над Санди-Бей', maker: { kind: 'Ферма', name: 'Рэнгемс' }, variety: 'Бурбон с зелёными кончиками', process: 'мытая', notes: [], price: '£77 за 125 г', shop: 'island', url: `${I}/st-helena-wranghams`, lat: -15.97, lon: -5.712 },
    ],
  },
  {
    id: 'canary', name: 'Канарские острова', from: 'с Канарских островов',
    fact: 'Кофе из Европы: ферма у подножия вулкана Тейде. Её основал профессор ботаники.',
    lots: [
      { name: 'Финка Сан-Суси', region: 'Тенерифе', maker: { kind: 'Ферма', name: 'Сан-Суси' }, notes: [], price: '£40 за 125 г', shop: 'island', url: `${I}/canary-islands-sanssouci`, lat: 28.38, lon: -16.55 },
    ],
  },
  {
    id: 'yemen', name: 'Йемен', from: 'из Йемена',
    fact: 'Отсюда кофе ушёл по миру через порт Мокко. Его сушат на горных террасах.',
    lots: [
      { name: 'Матари', region: 'Бани-Матар', variety: 'старые местные сорта', process: 'натуральная', notes: ['насыщенный десертный вкус'], price: '£28 за 125 г', shop: 'island', url: `${I}/yemen-matari`, lat: 15.25, lon: 43.95 },
    ],
  },
  {
    id: 'south-africa', name: 'ЮАР', from: 'из ЮАР',
    fact: 'Это не арабика, а другой вид: расемоза. Зерно с чечевицу, кофеина вдвое меньше.',
    lots: [
      { name: 'Расемоза', region: 'Квазулу-Натал', maker: { kind: 'Ферма', name: 'Элефант-Кост' }, variety: 'Coffea racemosa', notes: [], price: '£176 за 125 г', shop: 'island', url: `${I}/south-africa-racemosa`, lat: -28.02, lon: 32.27 },
    ],
  },
  {
    id: 'burundi', name: 'Бурунди', from: 'из Бурунди',
    lots: [
      { name: 'Ярама', region: 'Муйинга', process: 'мытая', roast: MEDIUM, score: '83', notes: ['вишня', 'карамель', 'чёрная смородина', 'чернослив'], price: '5 500 ₸ за 250 г', shop: 'logia', url: `${L}/burundi-yarama`, lat: -2.85, lon: 30.34 },
      { name: 'Ньягашия', region: 'Мураго, Румонге', process: 'мытая', roast: MEDIUM, score: '85', notes: ['лесные ягоды', 'зелёное яблоко', 'черешня', 'чай', 'грейпфрут'], price: '5 900 ₸ за 250 г', shop: 'logia', url: `${L}/burundinyagashiya`, lat: -3.95, lon: 29.5 },
    ],
  },
  {
    id: 'tanzania', name: 'Танзания', from: 'из Танзании',
    lots: [
      { name: 'Килиманджаро АА', region: 'Килиманджаро и Аруша', process: 'мытая', roast: MEDIUM, score: '84–85', notes: ['сладкие фрукты', 'шоколад', 'карамель', 'специи'], price: '4 850 ₸ за 250 г', shop: 'logia', url: `${L}/tanzania-north`, lat: -3.25, lon: 37.3 },
      { name: 'Грин Игл', region: 'Сонгве и Рувума', roast: 'средняя', notes: [], price: '4 500 ₸ за 250 г', shop: 'craft', url: 'https://craftcoffee.kz/', lat: -9.1, lon: 33.0 },
    ],
  },
  {
    id: 'reunion', name: 'Реюньон', from: 'с Реюньона',
    fact: 'Редкий Бурбон Пуэнтю: кофеина в нём мало от природы.',
    lots: [
      { name: 'Бурбон Пуэнтю', region: 'остров Реюньон', variety: 'Бурбон Пуэнтю', score: '91', notes: ['фрукты', 'цветы'], price: '139,90 € за 250 г', shop: 'grain', url: 'https://graindexcellence.com/products/cafe-grains-grand-cru-bourbon-pointu', lat: -21.28, lon: 55.45 },
    ],
  },
  {
    id: 'india', name: 'Индия', from: 'из Индии',
    fact: 'Муссонный Малабар: зерно меняет цвет и вкус на влажном ветре с моря.',
    lots: [
      { name: 'Муссонный Малабар', region: 'Малабарский берег', process: 'муссонная', roast: MEDIUM, notes: ['специи', 'дерево', 'табак', 'дым'], price: '$29,99 за 454 г', shop: 'volcanica', url: 'https://volcanicacoffee.com/products/indian-monsoon-coffee-monsoon-malabar-aa', lat: 13.35, lon: 75.75 },
    ],
  },
  {
    id: 'nepal', name: 'Непал', from: 'из Непала',
    fact: 'Одна из самых северных плантаций мира, в предгорьях Гималаев. Туда вернулись леопарды.',
    lots: [
      { name: 'Маунт Эверест', region: 'Нувакот', maker: { kind: 'Ферма', name: 'Маунт Эверест' }, notes: ['мягкий', 'похож на чай'], price: '£17 за 125 г', shop: 'island', url: `${I}/nepal`, lat: 27.92, lon: 85.16 },
    ],
  },
  {
    id: 'vietnam', name: 'Вьетнам', from: 'из Вьетнама',
    lots: [
      { name: 'Далат', region: 'Ламдонг', process: 'мытая', roast: MEDIUM, score: '83', notes: ['выпечка', 'карамель', 'красные ягоды', 'цитрус'], price: '5 150 ₸ за 250 г', shop: 'logia', url: `${L}/vietnam-dalat`, lat: 11.94, lon: 108.44 },
    ],
  },
  {
    id: 'indonesia', name: 'Индонезия', from: 'из Индонезии',
    lots: [
      { name: 'Сулавеси Калосси', region: 'остров Сулавеси', variety: 'джембер, катимор, сигарар утанг', process: 'влажное обрушивание', roast: MEDIUM, score: '82,5', notes: ['горький шоколад', 'миндаль', 'гранат', 'вишня'], price: '5 550 ₸ за 250 г', shop: 'logia', url: `${L}/indonesia-sulawesi`, lat: -3.4, lon: 119.85 },
      { name: 'Манделинг', region: 'Мандхелинг', process: 'мытая', score: '83,5', notes: ['мускатный орех', 'шоколад', 'чернослив', 'гвоздика', 'яблоко'], price: '4 750 ₸ за 250 г', shop: 'logia', url: `${L}/indonesia-mandheling`, lat: 2.0, lon: 99.2 },
      { name: 'Натурал', region: 'Индонезия', process: 'натуральная', roast: MEDIUM, score: '86', notes: ['абрикос', 'специи', 'чёрный чай', 'ром'], price: '6 500 ₸ за 250 г', shop: 'logia', url: `${L}/indonesiag1natural`, lat: -7.2, lon: 107.6 },
    ],
  },
  {
    id: 'papua', name: 'Папуа — Новая Гвинея', from: 'из Папуа — Новой Гвинеи',
    fact: 'Первые саженцы в 1927 году привезли с Ямайки, это родня Блю Маунтин.',
    lots: [
      { name: 'Папуа', region: 'нагорья', process: 'мытая', roast: MEDIUM, notes: ['меласса', 'тропические фрукты', 'цитрус'], price: '$24,99 за 454 г', shop: 'volcanica', url: 'https://volcanicacoffee.com/products/papua-new-guinea-coffee', lat: -6.05, lon: 145.35 },
    ],
  },
  {
    id: 'australia', name: 'Австралия', from: 'из Австралии',
    fact: 'Старейшая кофейная плантация страны, север Квинсленда.',
    lots: [
      { name: 'Скайбери', region: 'Мариба, Квинсленд', maker: { kind: 'Ферма', name: 'Скайбери' }, process: 'мытая', roast: MEDIUM, notes: ['шоколад', 'лайм'], price: '21 A$ за 250 г', shop: 'skybury', url: 'https://skybury.com.au/products/roast-skybury-coffee-250g-medium', lat: -17.0, lon: 145.34 },
    ],
  },
];

export const CHECKED = '29 декабря 2026';

/** Курс Нацбанка Казахстана на день сверки: переводим зарубежные цены в тенге. */
const RATES: [RegExp, number][] = [[/£/, 582.39], [/A\$/, 296.26], [/\$/, 456.13], [/€/, 487.28]];
/** Зарубежная цена в тенге, округлённая до сотни. Для цен в тенге null. */
export function inTenge(price: string): string | null {
  const rate = RATES.find(([re]) => re.test(price))?.[1];
  const sum = Number(/\d+(,\d+)?/.exec(price)?.[0].replace(',', '.'));
  return rate && sum ? `около ${(Math.round((sum * rate) / 100) * 100).toLocaleString('ru-RU')} ₸` : null;
}

/** Цвет ноты: по нему складывается «букет» в карточке. */
const NOTE_COLORS: [RegExp, string][] = [
  [/чай|эрл/, '#8a9a4b'],
  [/цвет|жасмин|роза/, '#e6c6d6'],
  [/малин|клубник|вишн|смородин|шиповник|гранат|черешн|красн.*(ягод|яблок)/, '#c8364a'],
  [/ежевик|голубик|т[её]мн.*ягод/, '#5b3566'],
  [/вин|лик[её]р|ром$/, '#7d1f38'],
  [/лимон|бергамот|жёлт|цитрус|лайм|грейпфрут/, '#e9c63f'],
  [/апельсин|мандарин|абрикос|персик|манго|папай|тропич|курага|мармелад|фрукт/, '#ee9038'],
  [/карамел|м[её]д|выпечк|пирог/, '#d08a35'],
  [/шоколад|грильяж|какао|дым/, '#5a3020'],
  [/орех|фундук|кешью|макадам/, '#b08a5e'],
  [/изюм|сухофрукт|чернослив|меласс|табак/, '#8a4a2c'],
  [/специ|гвоздик|дерев/, '#a5512a'],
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
