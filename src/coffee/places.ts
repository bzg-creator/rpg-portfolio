import type { FarmLook } from './farmScene';

/**
 * Настоящие места в кофейных районах, Google Street View. Каждую точку смотрели вручную:
 * это район, где растят кофе, а не ферма конкретного лота.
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
  mexico: { lat: 15.09547, lon: -92.20456, heading: 300, where: 'Соконуско, штат Чьяпас', see: 'Влажные горы на границе с Гватемалой.', road: true, look: { ...SHADY, banana: 0.06 } },
};

export const panorama = (p: Place) => `https://maps.google.com/maps?layer=c&cbll=${p.lat},${p.lon}&cbp=12,${p.heading},0,0,0&hl=ru&output=svembed`;
export const inMaps = (p: Place) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lon}&heading=${p.heading}`;
