import type { FarmLook } from './farmScene';

/**
 * Настоящие места в кофейных районах, Google Street View. Каждую точку смотрели вручную.
 * Если это сама ферма, она названа в where. Иначе это район, а не ферма конкретного лота.
 */
export interface Place {
  lat: number;
  lon: number;
  heading: number;
  /** Где мы: дорога, район. */
  where: string;
  /** Что видно вокруг. */
  see: string;
  /** Есть соседние панорамы: по стрелкам можно идти дальше. */
  road: boolean;
  look: FarmLook;
}

const SHADY: FarmLook = { sky: 'hills', ground: 'litter', shade: 0.05, banana: 0.03 };
const AFRICA: FarmLook = { sky: 'savanna', ground: 'soil', shade: 0.03, banana: 0 };

const ISLAND: FarmLook = { sky: 'coast', ground: 'soil', shade: 0.02, banana: 0.04 };

export const PLACES: Record<string, Place> = {
  ethiopia: { lat: 7.21602, lon: 36.11194, heading: 0, where: 'Холмы Каффы, юго-запад Эфиопии', see: 'Отсюда родом арабика.', road: false, look: { ...AFRICA, ground: 'litter', shade: 0.07 } },
  kenya: { lat: -0.4391, lon: 37.08105, heading: 153, where: 'Дорога D451, округ Ньери', see: 'Красная земля и поля у горы Кения.', road: true, look: AFRICA },
  rwanda: { lat: -2.42718, lon: 29.06263, heading: 352, where: 'Дорога NR11, Западная провинция', see: 'Кофе растёт прямо на склоне над дорогой.', road: true, look: { ...SHADY, ground: 'soil', shade: 0.02, banana: 0.06 } },
  brazil: { lat: -22.09547, lon: -45.13783, heading: 90, where: 'Дорога BR-460, штат Минас-Жерайс', see: 'За обочиной ровные ряды кофе.', road: true, look: { sky: 'plain', ground: 'soil', shade: 0, banana: 0 } },
  colombia: { lat: 4.36272, lon: -75.73041, heading: 90, where: 'Киндио, кофейный край Колумбии', see: 'Кофейные деревья у самой тропы.', road: true, look: { ...SHADY, banana: 0.06 } },
  peru: { lat: -5.47369, lon: -78.9223, heading: 329, where: 'Дорога PE-2B, Кахамарка', see: 'Зелёные склоны на севере Перу.', road: true, look: SHADY },
  guatemala: { lat: 14.6465, lon: -91.15359, heading: 180, where: 'Дорога у озера Атитлан, Солола', see: 'Кофе прячется в тени высоких деревьев.', road: true, look: { ...SHADY, shade: 0.09 } },
  salvador: { lat: 13.85423, lon: -89.7755, heading: 37, where: 'Дорога в горах Апанека-Иламатепек', see: 'Густая зелень у обочины.', road: true, look: { ...SHADY, shade: 0.08 } },
  honduras: { lat: 14.13525, lon: -87.99743, heading: 0, where: 'Горы у Маркалы', see: 'Вы стоите среди кофейных деревьев. Найдите красные ягоды.', road: false, look: SHADY },
  nicaragua: { lat: 12.97668, lon: -85.84674, heading: 20, where: 'Дорога у Матагальпы', see: 'Кофе под высокими деревьями у дороги.', road: false, look: { ...SHADY, shade: 0.08 } },
  'costa-rica': { lat: 10.09941, lon: -84.19176, heading: 85, where: 'Дорога 712, Алахуэла', see: 'Впереди холм, засаженный рядами.', road: true, look: SHADY },
  panama: { lat: 8.81463, lon: -82.48403, heading: 60, where: 'Ферма Finca Lérida, Бокете', see: 'Вы на кофейной ферме: ряды идут прямо по склону.', road: false, look: SHADY },
  jamaica: { lat: 18.05308, lon: -76.72077, heading: 60, where: 'Ферма Craighton Estate, Голубые горы', see: 'Кофе растёт на крутом склоне вокруг вас.', road: false, look: { ...SHADY, banana: 0.06 } },
  hawaii: { lat: 19.51111, lon: -155.92191, heading: 60, where: 'Ферма Greenwell Farms, Кона', see: 'Та самая ферма, чей кофе в карточке.', road: false, look: { ...ISLAND, banana: 0.06 } },
  galapagos: { lat: -0.70596, lon: -90.32193, heading: 300, where: 'Нагорье острова Санта-Крус', see: 'Снимок с высоты: вокруг зелёное нагорье острова.', road: false, look: ISLAND },
  'st-helena': { lat: -15.9656, lon: -5.70494, heading: 120, where: 'Дорога в горах острова Святой Елены', see: 'Зелёные холмы рядом с долиной Санди-Бей.', road: false, look: { ...ISLAND, banana: 0.02 } },
  canary: { lat: 28.08396, lon: -15.67466, heading: 0, where: 'Долина Агаэте, Гран-Канария', see: 'Ещё одна кофейная долина архипелага, снимок с высоты.', road: false, look: { ...ISLAND, sky: 'savanna', shade: 0 } },
  yemen: { lat: 15.08736, lon: 43.77, heading: 60, where: 'Горы Хараз, запад Йемена', see: 'Сухие склоны, где кофе растят на террасах.', road: false, look: { ...AFRICA, shade: 0 } },
  'south-africa': { lat: -27.97703, lon: 32.22571, heading: 0, where: 'Дорога N2 у Хлухлуве, Квазулу-Натал', see: 'Жаркая саванна с акациями.', road: true, look: { ...AFRICA, shade: 0.02 } },
  burundi: { lat: -2.91537, lon: 29.81763, heading: 0, where: 'Окрестности Нгози, север Бурунди', see: 'Красная земля и поле за деревней.', road: false, look: { ...AFRICA, banana: 0.05 } },
  tanzania: { lat: -3.26865, lon: 36.82232, heading: 0, where: 'Склоны горы Меру у Аруши', see: 'Влажный лес на вулкане. Кофе растёт ниже по склону.', road: false, look: { ...AFRICA, banana: 0.05 } },
  reunion: { lat: -21.29713, lon: 55.63016, heading: 180, where: 'Деревня Гран-Куд, горы Реюньона', see: 'Тропа в чайном лабиринте. Рядом дом, посвящённый Бурбону Пуэнтю.', road: false, look: ISLAND },
  india: { lat: 13.38044, lon: 75.75983, heading: 240, where: 'Чикмагалур, штат Карнатака', see: 'Кофе под высокими деревьями по обе стороны тропы.', road: true, look: { ...SHADY, shade: 0.09 } },
  nepal: { lat: 27.92547, lon: 85.25501, heading: 240, where: 'Горная дорога в провинции Багмати', see: 'Предгорья Гималаев недалеко от Нувакота.', road: true, look: { ...SHADY, banana: 0 } },
  vietnam: { lat: 11.89664, lon: 108.30674, heading: 60, where: 'Намбан у Далата, провинция Ламдонг', see: 'Молодые ряды у просёлочной дороги.', road: true, look: { sky: 'hills', ground: 'soil', shade: 0.02, banana: 0.02 } },
  indonesia: { lat: -8.22112, lon: 115.27691, heading: 300, where: 'Кинтамани, остров Бали', see: 'Сад у дороги в кофейном районе Бали.', road: true, look: { ...SHADY, banana: 0.07 } },
  papua: { lat: -5.84853, lon: 144.58027, heading: 0, where: 'Просёлок в западном нагорье', see: 'Густая зелень и бананы у дороги.', road: false, look: { ...SHADY, banana: 0.08 } },
  australia: { lat: -17.00997, lon: 145.33717, heading: 60, where: 'Веранда Skybury, Мариба', see: 'Та самая плантация, чей кофе в карточке.', road: true, look: { sky: 'plain', ground: 'soil', shade: 0, banana: 0.02 } },
  mexico: { lat: 15.09547, lon: -92.20456, heading: 300, where: 'Соконуско, штат Чьяпас', see: 'Влажные горы на границе с Гватемалой.', road: true, look: { ...SHADY, banana: 0.06 } },
};

export const panorama = (p: Place) => `https://maps.google.com/maps?layer=c&cbll=${p.lat},${p.lon}&cbp=12,${p.heading},0,0,0&hl=ru&output=svembed`;
export const inMaps = (p: Place) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lon}&heading=${p.heading}`;
