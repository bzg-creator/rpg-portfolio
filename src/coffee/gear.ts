import type { BrewKind } from './brewScene';

/**
 * Посуда и техника в кадре. Модели, цены и наличие — со страниц магазинов, сверено 28 декабря 2026.
 * Картинки — свои 3D-модели этих вещей (scripts/brew3d), а не фото магазинов.
 */
export interface Gear {
  id: string;
  /** Что это: «Чайник», «Весы». */
  role: string;
  brand: string;
  model: string;
  why: string;
  price: string;
  shop: string;
  url: string;
}

export const GEAR_CHECKED = '28 декабря 2026';

const KASPI = 'https://kaspi.kz/shop/p';

const kettle: Gear = {
  id: 'kettle', role: 'Чайник', brand: 'Hario', model: 'V60 Buono, 1 л',
  why: 'Тонкий носик даёт ровную струю, поэтому воду легко лить по кругу.',
  price: '29 999 ₸', shop: 'Kaspi Магазин', url: `${KASPI}/kofeinik-buono-hario-1000-ml-106866290/`,
};
const scale: Gear = {
  id: 'scale', role: 'Весы', brand: 'Timemore', model: 'Black Mirror Basic 2',
  why: 'Шаг 0,1 г и встроенный таймер: видно и воду, и время.',
  price: '23 000 ₸', shop: 'Kaspi Магазин', url: `${KASPI}/timemore-black-mirror-basic-2-chernyi-118128358/`,
};

export const GEAR: Record<BrewKind, Gear[]> = {
  cone: [
    {
      id: 'dripper', role: 'Воронка', brand: 'Hario', model: 'V60 VDR-02-T',
      why: 'Прозрачный пластик со спиральными рёбрами. Видно, как проходит вода.',
      price: '4 999 ₸', shop: 'Kaspi Магазин', url: `${KASPI}/hario-purover-vdr-02-t-109061350/`,
    },
    {
      id: 'filter', role: 'Фильтры', brand: 'Hario', model: 'VCF-02-100W, 100 шт.',
      why: 'Белая бумага под размер 02, как у воронки.',
      price: '4 899 ₸', shop: 'Kaspi Магазин', url: `${KASPI}/fil-tr-dlja-kofevarki-vcf-02-100w-hario-117524235/`,
    },
    {
      id: 'server', role: 'Кофейник', brand: 'Hario', model: 'Range Server, 600 мл',
      why: 'Жаропрочное стекло. Воронка встаёт прямо на горлышко.',
      price: '8 899 ₸', shop: 'Kaspi Магазин', url: `${KASPI}/kofeinik-hario-xgsr-60-tb-600-ml-zharoprochnoe-steklo-109674695/`,
    },
    kettle,
    scale,
  ],
  press: [
    {
      id: 'press', role: 'Френч-пресс', brand: 'Rondell', model: 'RDS-1296, 600 мл',
      why: 'Стеклянная колба в коричневой раме, стальная крышка и сито.',
      price: '5 490 ₸', shop: 'Kaspi Магазин', url: `${KASPI}/french-press-rondell-rds-1296-600-ml-nerzhavejuschaja-stal-plastik-zharoprochnoe-steklo-108491164/`,
    },
    kettle,
    scale,
  ],
  cup: [
    {
      id: 'cup', role: 'Стаканы', brand: 'BAHE', model: 'Двойные стенки, 350 мл, 2 шт.',
      why: 'Кофе дольше остаётся горячим, а стакан не обжигает руки.',
      price: '2 996 ₸', shop: 'Kaspi Магазин', url: `${KASPI}/bahe-komplekt-iz-2-stakanov-s-dvoinymi-stenkami-350-ml-104177000/`,
    },
    kettle,
    scale,
  ],
};
