/**
 * Данные проектов и зданий хранятся отдельно от игры.
 * Чтобы привязать новый проект к зданию: добавьте здание в BUILDINGS,
 * проект — в PROJECTS с тем же buildingId, а дверь — в карту деревни (src/game/world/maps.ts).
 *
 * Поле со значением null показывается в карточке как «черновик».
 */
export interface ProjectLink {
  label: string;
  href: string;
}

export interface Project {
  id: string;
  buildingId: string;
  title: string;
  /** Короткая подпись под заголовком. */
  tagline: string | null;
  description: string | null;
  role: string | null;
  stack: string[] | null;
  screenshot: { src: string; alt: string } | null;
  code: ProjectLink | null;
  demo: ProjectLink | null;
  /** Почему ссылки нет (например, адрес публикации не задан). Показывается вместо кнопки. */
  linkStatus?: string;
}

export interface Building {
  id: string;
  name: string;
  /** Короткое описание для подсказки у двери. */
  blurb: string;
}

export const BUILDINGS: Building[] = [
  { id: 'bank', name: 'Банк', blurb: 'финтех-проект' },
  { id: 'workshop', name: 'Мастерская', blurb: 'платформа заказа такси' },
  { id: 'chess-club', name: 'Шахматный клуб', blurb: 'шахматный тренер' },
  { id: 'cafe', name: 'Кофейня', blurb: 'кофейный глобус' },
  { id: 'library', name: 'Библиотека', blurb: 'здесь появится следующий проект' },
];

/**
 * Адрес шахматного тренера. Один на весь сайт: кнопка в карточке (клуб в деревне, лендинг)
 * и шахматы на столе берут его отсюда.
 *  - публикация: переменная VITE_CHESS_PROJECT_URL при сборке (`.env.production` или окружение CI);
 *  - разработка: если переменной нет, локальный тренер из chess-trainer/README.md (npm run dev, порт 5190).
 * В собранном сайте адрес на localhost не принимается: посетитель увидит статус вместо ссылки.
 */
export const CHESS_DEV_URL = 'http://localhost:5190/';

/** Адрес, который откроется только на этом компьютере или в локальной сети. */
function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '0.0.0.0') return true;
  if (h === '::1' || h === '::' || h.startsWith('::ffff:') || h.startsWith('fe80:') || /^f[cd][0-9a-f]{2}:/.test(h)) return true;
  const ip = h.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!ip) return false;
  const a = Number(ip[1]);
  const b = Number(ip[2]);
  return a === 127 || a === 10 || a === 0 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

export function resolveChessUrl(raw: string | undefined, dev: boolean): string | null {
  const v = (raw ?? '').trim();
  if (v) {
    try {
      const u = new URL(v);
      const ok = (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password;
      if (ok && (dev || !isLocalHost(u.hostname))) return u.href;
    } catch {
      // не адрес: считаем, что не задан
    }
  }
  return dev ? CHESS_DEV_URL : null;
}

export const CHESS_URL: string | null = resolveChessUrl(
  import.meta.env.VITE_CHESS_PROJECT_URL,
  import.meta.env.DEV,
);

/**
 * Куда ведёт «Сыграть в шахматы» на столе: на сайт тренера в этой же вкладке (site), а если адрес не задан,
 * на карточку проекта (там видно, что ссылка появится после публикации).
 */
export const CHESS_LINK: { href: string; site: boolean } = CHESS_URL
  ? { href: CHESS_URL, site: true }
  : { href: '#/case/chess', site: false };

const chess: Project = {
  id: 'chess',
  buildingId: 'chess-club',
  title: 'Шахматный тренер',
  tagline: 'Дебюты за оба цвета, тренировки с разными ответами и разбор ходов со Stockfish.',
  description:
    'Здесь можно изучать дебюты, гамбиты и защиты. В тренировке бот отвечает по-разному, ' +
    'и вы учитесь встречать каждое продолжение. Сравните свой ход с выбором движка на доске или доиграйте позицию с ботом. ' +
    'В аккаунте хранится личный прогресс, можно добавить друзей и переписываться с ними. Каждый день открывается новая задача Lichess.',
  role: null,
  stack: ['React', 'TypeScript', 'three.js', 'chess.js', 'Stockfish', 'Express', 'Socket.IO', 'SQLite'],
  screenshot: {
    src: `${import.meta.env.BASE_URL}projects/chess-trainer.jpg`,
    alt: 'Шахматный тренер: урок «Ферзевый гамбит», доска, история ходов и подсказка',
  },
  code: null,
  demo: CHESS_URL ? { label: 'Открыть шахматный тренер', href: CHESS_URL } : null,
  linkStatus: CHESS_URL ? undefined : 'Ссылка на сайт появится после публикации тренера.',
};

export const PROJECTS: Project[] = [
  chess,
  {
    id: 'coffee',
    buildingId: 'cafe',
    title: 'Кофейный глобус',
    tagline: '29 стран и островов: от Эфиопии до Гавайев и острова Святой Елены. Где растёт зерно, сколько стоит и где заказать. Рядом рецепты с таймером.',
    description: 'Трёхмерный глобус со странами, где растёт кофе. У каждого зерна видны район, ферма, обработка, вкус и магазин. В каждую страну можно съездить: открыть панораму Google или пройтись по плантации в 3D и собрать ягоды на чашку. Ниже рецепты для воронки, френч-пресса и обычной чашки с таймером.',
    role: null,
    stack: ['React', 'TypeScript', 'three.js'],
    screenshot: { src: `${import.meta.env.BASE_URL}coffee/globe.webp`, alt: 'Глобус с отмеченными кофейными странами' },
    code: null,
    demo: { label: 'Открыть кофейню', href: '#coffee' },
  },
  {
    id: 'fintech',
    buildingId: 'bank',
    title: 'FinTech Expense Analyser',
    tagline: 'Сводка транзакций и аналитика расходов с прогнозом и подсказками от LLM.',
    description:
      'Собирает транзакции в одну картину расходов и строит прогноз тремя моделями: ARIMA, LSTM и Prophet. ' +
      'Языковая модель объясняет, куда уходят деньги и что изменилось.',
    role: null,
    stack: ['Python', 'FastAPI', 'PostgreSQL', 'scikit-learn', 'LLM API'],
    screenshot: null,
    code: null,
    demo: null,
  },
  {
    id: 'taxi',
    buildingId: 'workshop',
    title: 'Taxi Booking Platform',
    tagline: 'Заказ такси и перевозок: роли клиента, водителя и администратора, карта и Telegram-бот.',
    description:
      'Клиент заказывает поездку, водитель принимает её, администратор управляет всем процессом. ' +
      'Заказы видны на карте, часть сценариев доступна через Telegram-бота. Доступ по ролям через JWT.',
    role: null,
    stack: ['Python', 'FastAPI', 'PostgreSQL', 'SQLAlchemy', 'Alembic', 'Aiogram 3', 'React', 'Leaflet'],
    screenshot: null,
    code: { label: 'GitHub', href: 'https://github.com/bzg-creator' },
    demo: null,
  },
];


export function getBuilding(id: string): Building | undefined {
  return BUILDINGS.find((b) => b.id === id);
}

export function projectsForBuilding(buildingId: string): Project[] {
  return PROJECTS.filter((p) => p.buildingId === buildingId);
}

/** Есть ли у проекта незаполненные поля. */
export function isDraft(p: Project): boolean {
  return [p.tagline, p.description, p.role, p.stack, p.screenshot].some((v) => v === null);
}
