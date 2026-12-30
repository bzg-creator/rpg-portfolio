import { PROFILE, RESULTS } from './profile';

/**
 * Разговоры с жителями деревни. Каждый разговор: набор реплик и ответов посетителя.
 * Факты берём только из резюме (profile.ts) и карточек проектов (projects.ts).
 * Кто где стоит, задаёт карта: поле talk у жителя или триггер { type: 'talk' } в src/game/world/maps.ts.
 */
export type TalkAction =
  | { type: 'case'; projectId: string }
  | { type: 'coffee' }
  | { type: 'link'; href: string };

export interface TalkReply {
  label: string;
  /** Следующая реплика. Без to и do разговор заканчивается. */
  to?: string;
  do?: TalkAction;
}

export interface TalkLine {
  text: string;
  replies: TalkReply[];
}

export interface Talk {
  name: string;
  /** Спрайт для портрета: public/assets/characters/<portrait>.png. */
  portrait: string;
  /** Разговор начинается с реплики hi. */
  lines: { hi: TalkLine } & Record<string, TalkLine>;
}

const bye: TalkReply = { label: 'До встречи' };
const back = (label: string): TalkReply => ({ label, to: 'hi' });
const mail = PROFILE.contacts.find((c) => c.href.startsWith('mailto:'))!;
const ru = (n: number) => n.toLocaleString('ru-RU');

export const TALKS: Record<string, Talk> = {
  elder: {
    name: 'Старейшина',
    portrait: 'elder',
    lines: {
      hi: {
        text: 'Добро пожаловать! Эту деревню построил Bekzhan. За каждой дверью здесь один из его проектов.',
        replies: [{ label: 'Куда зайти сначала?', to: 'where' }, { label: 'Кто такой Bekzhan?', to: 'who' }, { label: 'Как с ним связаться?', to: 'contact' }, bye],
      },
      where: {
        text: 'Прямо на север стоит банк, там финтех. Правее кофейня с глобусом и шахматный клуб. В мастерской на западе покажут такси.',
        replies: [back('Спросить о другом'), bye],
      },
      who: {
        text: 'Full-Stack Developer из Астаны. Сервисы пишет на Go и Python, интерфейсы на React. Сейчас работает в AML Academy.',
        replies: [{ label: 'Как с ним связаться?', to: 'contact' }, back('Спросить о другом'), bye],
      },
      contact: {
        text: `Проще всего написать на почту: ${mail.label}.`,
        replies: [{ label: 'Написать письмо', do: { type: 'link', href: mail.href } }, back('Спросить о другом'), bye],
      },
    },
  },
  villager: {
    name: 'Соседка',
    portrait: 'villager',
    lines: {
      hi: {
        text: 'Гуляю и пересказываю новости. Рассказать, чем Bekzhan занят на работе?',
        replies: [{ label: 'Про быстрый запрос', to: 'query' }, { label: 'Про ложные тревоги', to: 'alarms' }, bye],
      },
      query: {
        text: `Один запрос шёл по таблице в ${RESULTS.query.rows} целых ${ru(RESULTS.query.before)} секунды. Теперь он ищет по индексу и отвечает за ${ru(RESULTS.query.after)}.`,
        replies: [{ label: 'А ложные тревоги?', to: 'alarms' }, bye],
      },
      alarms: {
        text: `Проверка клиентов по санкционным спискам ошибалась ${RESULTS.alarms.before} раза. После нового сравнения имён осталось ${RESULTS.alarms.after}.`,
        replies: [{ label: 'А быстрый запрос?', to: 'query' }, bye],
      },
    },
  },
  farmer: {
    name: 'Садовод',
    portrait: 'farmer',
    lines: {
      hi: {
        text: 'На этих грядках всё как в хорошем проекте: сначала корни, потом листья.',
        replies: [{ label: 'Что в корнях?', to: 'roots' }, { label: 'А листья?', to: 'leaves' }, { label: 'Где он учился?', to: 'study' }, bye],
      },
      roots: {
        text: 'Go и Python с FastAPI, база PostgreSQL. Планы запросов и индексы он тоже разбирает сам.',
        replies: [{ label: 'А листья?', to: 'leaves' }, back('Спросить о другом'), bye],
      },
      leaves: {
        text: 'React и TypeScript. А эта деревня нарисована на Phaser, стол с ноутбуком на three.js.',
        replies: [{ label: 'Что в корнях?', to: 'roots' }, back('Спросить о другом'), bye],
      },
      study: {
        text: 'В Astana IT University, Computer Science. Говорит на казахском, русском и английском.',
        replies: [back('Спросить о другом'), bye],
      },
    },
  },
  driver: {
    name: 'Таксист',
    portrait: 'driver',
    lines: {
      hi: {
        text: 'Нужна машина? Мои заказы приходят с платформы, которую сделали в этой мастерской.',
        replies: [{ label: 'Показать проект', do: { type: 'case', projectId: 'taxi' } }, { label: 'Как это работает?', to: 'how' }, bye],
      },
      how: {
        text: 'Клиент ставит точки на карте, я принимаю заказ, администратор видит всё сразу. Часть действий есть и в Telegram-боте.',
        replies: [{ label: 'Показать проект', do: { type: 'case', projectId: 'taxi' } }, bye],
      },
    },
  },
  banker: {
    name: 'Банкир',
    portrait: 'banker',
    lines: {
      hi: {
        text: 'Здравствуйте. В этом банке считают не только деньги, но и привычки. Показать анализ расходов?',
        replies: [{ label: 'Показать проект', do: { type: 'case', projectId: 'fintech' } }, { label: 'Как строится прогноз?', to: 'models' }, bye],
      },
      models: {
        text: 'Тремя моделями сразу: ARIMA, LSTM и Prophet. А языковая модель объясняет словами, куда ушли деньги.',
        replies: [{ label: 'Показать проект', do: { type: 'case', projectId: 'fintech' } }, bye],
      },
    },
  },
  coach: {
    name: 'Тренер',
    portrait: 'coach',
    lines: {
      hi: {
        text: 'Садитесь к доске. У меня дебюты за оба цвета, и бот каждый раз отвечает по-разному.',
        replies: [{ label: 'Показать проект', do: { type: 'case', projectId: 'chess' } }, { label: 'Кто проверяет ходы?', to: 'engine' }, bye],
      },
      engine: {
        text: 'Правила проверяет chess.js, а сильный ход подсказывает Stockfish. Он считает прямо в браузере, поэтому доска не подвисает.',
        replies: [{ label: 'Показать проект', do: { type: 'case', projectId: 'chess' } }, bye],
      },
    },
  },
  players: {
    name: 'Игрок',
    portrait: 'farmer',
    lines: {
      hi: {
        text: 'Тише, думаю над ходом. Хотите так же? На главной странице есть урок, его можно сыграть без входа.',
        replies: [{ label: 'Показать проект', do: { type: 'case', projectId: 'chess' } }, bye],
      },
    },
  },
  barista: {
    name: 'Бариста',
    portrait: 'barista',
    lines: {
      hi: {
        text: 'Добро пожаловать в кофейню! Откуда сегодня зерно, можно увидеть на глобусе.',
        replies: [{ label: 'Показать проект', do: { type: 'case', projectId: 'coffee' } }, { label: 'Открыть глобус', do: { type: 'coffee' } }, { label: 'Что там есть?', to: 'what' }, bye],
      },
      what: {
        text: '29 стран и островов. У каждого зерна видны ферма, обработка, вкус, цена и магазин. Рядом рецепты с таймером.',
        replies: [{ label: 'Открыть глобус', do: { type: 'coffee' } }, { label: 'Показать проект', do: { type: 'case', projectId: 'coffee' } }, bye],
      },
    },
  },
  guest: {
    name: 'Гостья',
    portrait: 'guest',
    lines: {
      hi: {
        text: 'Я только что гуляла по плантации. Нажмите на страну на глобусе, и попадёте туда же.',
        replies: [{ label: 'Открыть глобус', do: { type: 'coffee' } }, { label: 'И что там делать?', to: 'walk' }, bye],
      },
      walk: {
        text: 'Осмотреться на панораме Google или пройтись между кустами в 3D и собрать ягоды на чашку.',
        replies: [{ label: 'Открыть глобус', do: { type: 'coffee' } }, bye],
      },
    },
  },
};

/** Имена для подсказки «Поговорить». */
export const TALK_NAMES: Record<string, string> = Object.fromEntries(Object.entries(TALKS).map(([id, t]) => [id, t.name]));
