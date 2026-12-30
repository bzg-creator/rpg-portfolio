/**
 * Всё личное — в одном месте (по резюме CV_Eng_New.pdf). Пока значение null, сайт показывает нейтральный текст.
 * Тексты на сайте — по-русски, короткими фразами, без длинных тире.
 */
export interface Contact {
  label: string;
  href: string;
}

export interface JobPoint {
  /** Короткий заголовок: по нему видно, о чём задача. */
  title?: string;
  text: string;
}

export interface Job {
  role: string;
  company: string;
  place: string;
  period: string;
  points: JobPoint[];
}

export interface SkillGroup {
  label: string;
  items: string[];
}

export interface Study {
  title: string;
  detail: string;
  period: string;
}

export interface Profile {
  /** Крупный заголовок первого экрана. */
  name: string | null;
  /** Полное имя: в разделе «Обо мне» и в подписи. */
  fullName: string | null;
  /** Специализация, строка над заголовком. */
  role: string | null;
  /** Одна фраза для первого экрана. */
  intro: string | null;
  /** Пара предложений о себе. */
  about: string | null;
  experience: Job[];
  skills: SkillGroup[];
  education: Study[];
  courses: string[];
  languages: string | null;
  contacts: Contact[];
}

export const PROFILE: Profile = {
  name: 'Bekzhan’s Portfolio',
  fullName: 'Bekzhan Zaiyr',
  role: 'Full-Stack Developer · Астана',
  intro: 'Пишу сервисы на Go и Python, интерфейсы на React. Мои проекты можно открыть прямо со стола или найти в пиксельной деревне.',
  about:
    'Делаю продакшн-платформу для AML и комплаенса на Go, PostgreSQL, React и TypeScript. ' +
    'Работаю с REST API, производительностью SQL на больших таблицах, интеграциями с государственными данными ' +
    'и бэкендами на Python с FastAPI. Довожу задачу целиком: модель данных, API, интерфейс, тесты и проверка на продакшн-данных.',
  experience: [
    {
      role: 'Full-Stack Developer',
      company: 'AML Academy (AML Space)',
      place: 'Астана',
      period: 'Октябрь 2026, по сей день',
      points: [
        { title: 'Панель аналитики', text: 'Собрал 11 экранов для комплаенс-платформы ARM SFM (Go, PostgreSQL, React и TypeScript): работа инструментов, совпадения с санкционными списками, факторы риска, отчёты ФМ-1, проверки контрагентов, подписки и ИИ. Доступ по ролям.' },
        { title: 'Быстрый SQL', text: 'Разобрал продакшн-запрос через EXPLAIN ANALYZE на таблице в 143 млн строк и заменил полный проход поиском по индексу: 33,5 с → 0,8 с. Добавил кэш с объединением одинаковых запросов.' },
        { title: 'Проверка по спискам', text: 'Новое сравнение имён сократило ложные срабатывания со 194 до 17, а отчёт с 30 до 2–4 страниц. Обновил массовую загрузку: проверка данных, группы клиентов, выгрузка в Excel.' },
        { title: 'Письма и интеграции', text: 'Сделал email-уведомления: очередь outbox, фоновый обработчик, правила приватности, цепочки писем. Исправил налоговые данные и бенефициаров контрагентов, убрал учётные данные из ошибок интеграций.' },
        { title: 'Учебный портал', text: 'Починил вход, проверку профиля, регистрацию, прогресс и сертификаты. Изменения шли через merge request с тестами на Go и Vitest.' },
      ],
    },
    {
      role: 'Data Analyst',
      company: 'Bolashak JSC',
      place: 'Астана',
      period: '2025–2026',
      points: [
        { text: 'Анализировал продакшн-данные в Microsoft SQL Server: проверял, чистил и нормализовал записи для надёжной отчётности.' },
        { text: 'Писал SQL-запросы для отчётов и автоматизировал выгрузку и обработку данных в Excel на Python.' },
      ],
    },
    {
      role: 'Telegram Bot Developer',
      company: 'Straton AI',
      place: 'Астана',
      period: '2023–2024',
      points: [{ text: 'Делал Telegram-ботов на Python (Aiogram 3) с функциями ИИ, внешними API и оплатой билетов и штрафов.' }],
    },
  ],
  skills: [
    { label: 'Языки', items: ['Go', 'Python', 'TypeScript', 'JavaScript', 'SQL'] },
    { label: 'Бэкенд', items: ['REST API', 'FastAPI', 'SQLAlchemy', 'Alembic', 'Aiogram 3', 'JWT'] },
    { label: 'Фронтенд', items: ['React', 'Vite', 'HTML', 'CSS/SCSS', 'Tailwind CSS'] },
    { label: 'Базы данных', items: ['PostgreSQL (планы запросов, индексы)', 'MS SQL Server'] },
    { label: 'Тесты и инструменты', items: ['Go testing', 'sqlmock', 'Vitest', 'Git', 'GitLab CI/CD', 'Docker'] },
  ],
  education: [
    { title: 'Astana IT University', detail: 'Бакалавр Computer Science, GPA 3,28 из 4', period: '2023–2026' },
    { title: 'Казахско-турецкий лицей', detail: 'Среднее образование', period: '2018–2023' },
  ],
  courses: [
    'Cloud Computing at Scale (Duke University)',
    'Machine Learning (IBM, Coursera)',
    'Back-End with Node.js & Express (IBM)',
    'Deep Learning & Reinforcement Learning (Coursera)',
  ],
  languages: 'Казахский, русский, английский',
  contacts: [
    { label: 'zaiyr0812@gmail.com', href: 'mailto:zaiyr0812@gmail.com' },
    { label: 'GitHub', href: 'https://github.com/bzg-creator' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/bzg1' },
  ],
};

/** Измеренные результаты из резюме (AML Academy): из них нарисованы сравнения в разделе «Опыт». */
export const RESULTS = {
  query: { rows: '143\u00a0млн\u00a0строк', before: 33.5, after: 0.8 },
  alarms: { before: 194, after: 17 },
} as const;

/** Тексты по умолчанию, пока поля профиля не заполнены. */
export const FALLBACK = {
  name: 'Портфолио разработчика',
  about: 'Скоро здесь будет пара слов обо мне: чем занимаюсь и как работаю.',
  contacts: 'Контакты скоро появятся.',
} as const;

export const displayName = PROFILE.name ?? FALLBACK.name;
/** Специализация показывается строкой над именем, только когда заполнена. */
export const displayRole = PROFILE.role;
