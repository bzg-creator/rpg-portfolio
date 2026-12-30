/** Схемы проектов. Факты из резюме, README тренера и кода этого сайта. */
export interface SchemeNode { id: string; name: string; tech?: string }
export interface SchemeStep { text: string; path: string[] }
export interface SchemeDef {
  id: string;
  title: string;
  /** Слои слева направо, на узком экране сверху вниз. */
  layers: SchemeNode[][];
  edges: Array<[string, string]>;
  /** Шаги: какой путь подсветить. */
  steps: SchemeStep[];
}

const n = (id: string, name: string, tech?: string): SchemeNode => ({ id, name, tech });

export const SCHEMES: SchemeDef[] = [
  {
    id: 'site',
    title: 'Этот сайт',
    layers: [
      [n('url', 'Адрес страницы', 'маршруты в хэше')],
      [n('react', 'Страница и окна', 'React')],
      [n('desk', 'Стол с ноутбуком', 'three.js'), n('data', 'Тексты и проекты', 'TypeScript'), n('bus', 'Шина событий')],
      [n('game', 'Деревня', 'Phaser')],
    ],
    edges: [['url', 'react'], ['react', 'desk'], ['react', 'data'], ['react', 'bus'], ['bus', 'game']],
    steps: [
      { text: 'Адрес решает, что открыть: стол, деревню, проект или кофейню.', path: ['url', 'react'] },
      { text: 'Стол рисует three.js. На слабом устройстве вместо сцены стоят снимки.', path: ['react', 'desk'] },
      { text: 'Банкир в деревне и страница проектов читают один файл с текстами.', path: ['react', 'data'] },
      { text: 'React и Phaser не знают друг о друге. Нажатия и открытие окон идут через шину.', path: ['react', 'bus', 'game'] },
    ],
  },
  {
    id: 'taxi',
    title: 'Такси',
    layers: [
      [n('client', 'Клиент'), n('driver', 'Водитель'), n('admin', 'Администратор')],
      [n('web', 'Сайт с картой', 'React, Leaflet'), n('bot', 'Telegram-бот', 'Aiogram 3')],
      [n('api', 'Сервер', 'FastAPI, JWT')],
      [n('db', 'База заказов', 'PostgreSQL')],
    ],
    edges: [['client', 'web'], ['client', 'bot'], ['driver', 'web'], ['admin', 'web'], ['web', 'api'], ['bot', 'api'], ['api', 'db']],
    steps: [
      { text: 'Клиент заказывает поездку на карте.', path: ['client', 'web', 'api', 'db'] },
      { text: 'Часть сценариев доступна через бота в Telegram.', path: ['client', 'bot', 'api'] },
      { text: 'Водитель принимает заказ.', path: ['driver', 'web', 'api', 'db'] },
      { text: 'Администратор управляет процессом. Роль сервер узнаёт из JWT.', path: ['admin', 'web', 'api'] },
    ],
  },
  {
    id: 'fintech',
    title: 'Расходы',
    layers: [
      [n('tx', 'Транзакции')],
      [n('api', 'Сервер', 'FastAPI'), n('db', 'База', 'PostgreSQL')],
      [n('arima', 'ARIMA'), n('lstm', 'LSTM'), n('prophet', 'Prophet')],
      [n('llm', 'Объяснение', 'LLM API')],
    ],
    edges: [['tx', 'api'], ['api', 'db'], ['api', 'arima'], ['api', 'lstm'], ['api', 'prophet'], ['arima', 'llm'], ['lstm', 'llm'], ['prophet', 'llm']],
    steps: [
      { text: 'Транзакции собираются в одну картину расходов.', path: ['tx', 'api', 'db'] },
      { text: 'Прогноз строят три модели: ARIMA, LSTM и Prophet.', path: ['api', 'lstm'] },
      { text: 'Языковая модель объясняет, куда уходят деньги и что изменилось.', path: ['lstm', 'llm'] },
    ],
  },
  {
    id: 'chess',
    title: 'Шахматный тренер',
    layers: [
      [n('board', 'Доска в браузере', 'React')],
      [n('rules', 'Правила ходов', 'chess.js'), n('engine', 'Движок', 'Stockfish, Web Worker'), n('api', 'Сервер', 'Express'), n('socket', 'Доставка сообщений', 'Socket.IO')],
      [n('db', 'Аккаунты и прогресс', 'SQLite'), n('lichess', 'Задача дня', 'Lichess')],
    ],
    edges: [['board', 'rules'], ['board', 'engine'], ['board', 'api'], ['board', 'socket'], ['api', 'db'], ['api', 'lichess']],
    steps: [
      { text: 'Каждый ход проверяет chess.js прямо в браузере.', path: ['board', 'rules'] },
      { text: 'Stockfish считает в отдельном потоке, поэтому доска не подвисает.', path: ['board', 'engine'] },
      { text: 'Прогресс и аккаунты хранит сервер.', path: ['board', 'api', 'db'] },
      { text: 'Задачу дня сервер берёт у Lichess и держит в кэше полчаса.', path: ['board', 'api', 'lichess'] },
      { text: 'Сообщение друга приходит сразу, без обновления страницы.', path: ['board', 'socket'] },
    ],
  },
  {
    id: 'coffee',
    title: 'Кофейный глобус',
    layers: [
      [n('globe', 'Глобус', 'three.js')],
      [n('card', 'Карточка страны', 'React')],
      [n('lots', 'Зёрна, цены, магазины', 'TypeScript'), n('pano', 'Панорама места', 'Google Street View'), n('farm', 'Плантация', 'three.js')],
    ],
    edges: [['globe', 'card'], ['card', 'lots'], ['card', 'pano'], ['card', 'farm']],
    steps: [
      { text: 'Нажатие на страну открывает её карточку. Без WebGL вместо глобуса стоит плоская карта.', path: ['globe', 'card'] },
      { text: 'Цены и ссылки на магазины лежат в одном файле вместе с датой проверки.', path: ['globe', 'card', 'lots'] },
      { text: '«Осмотреться» показывает место на панораме Google.', path: ['card', 'pano'] },
      { text: 'Плантация скачивается отдельно, только когда туда поехали.', path: ['card', 'farm'] },
    ],
  },
  {
    id: 'mail',
    title: 'Письма без потерь',
    layers: [
      [n('event', 'Событие в сервисе', 'Go')],
      [n('outbox', 'Очередь outbox', 'PostgreSQL')],
      [n('worker', 'Фоновый обработчик')],
      [n('rules', 'Правила приватности'), n('chain', 'Цепочка писем')],
      [n('mail', 'Письмо')],
    ],
    edges: [['event', 'outbox'], ['outbox', 'worker'], ['worker', 'rules'], ['worker', 'chain'], ['rules', 'mail'], ['chain', 'mail']],
    steps: [
      { text: 'Событие сначала записывается в очередь. Почта может не работать, задание останется.', path: ['event', 'outbox'] },
      { text: 'Обработчик забирает задания в фоне, и пользователь не ждёт отправки.', path: ['outbox', 'worker'] },
      { text: 'Правила решают, что можно показать в письме.', path: ['worker', 'rules', 'mail'] },
      { text: 'Связанные письма собираются в одну цепочку.', path: ['worker', 'chain', 'mail'] },
    ],
  },
];

export const schemeById = (id: string) => SCHEMES.find((s) => s.id === id);
