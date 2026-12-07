/**
 * Данные проектов и зданий хранятся отдельно от игры.
 * Чтобы привязать новый проект к зданию: добавьте здание в BUILDINGS,
 * проект — в PROJECTS с тем же buildingId, а дверь — в карту деревни (src/game/world/village.ts).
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
  { id: 'library', name: 'Библиотека', blurb: 'здесь появится следующий проект' },
];

export const PROJECTS: Project[] = [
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
