# Личное RPG-портфолио

- Рабочая папка проекта — `My_road`. Все правки и артефакты проекта храни внутри неё.
- Портфолио — пиксельная RPG с видом сверху. Посетитель исследует деревню, заходит в здания, чтобы посмотреть проекты, и может пройти тренировочный бой на арене.
- React и TypeScript отвечают за интерфейс и карточки проектов. Phaser отвечает за игровой мир, движение, переходы и бой.
- В игре есть площадь, банк с карточкой финтех-проекта, кофейня с баристой (карточка «Кофейный глобус»), шахматный клуб с тренером (карточка «Шахматный тренер»), тренировочная арена со слизнем, закрытая библиотека и общий цикл дня и ночи.
- Перед работой прочитай `PROGRESS.md`. Обновляй его по мере завершения задач.

## Запуск

- `npm install`, затем `npm run dev` → http://localhost:5180 (порт строгий). Сборка: `npm run build`, просмотр сборки: `npm run preview` → http://localhost:4173.
- Проверки: `npm run typecheck`, `npm run build`, `npm run test:e2e`. Быстрый прогон на видеокарте: переменная `E2E_GPU=1` (без неё SwiftShader). Тесты схем: `e2e/schemes.spec.ts`, поездки на плантацию: `e2e/visit.spec.ts`. Тесты лендинга отдельно: `npx playwright test e2e/landing.spec.ts e2e/landing-lite.spec.ts e2e/landing-nogl.spec.ts` (около 10 мин, 3D там на программном WebGL).
- Деплой: `npm run deploy` (`scripts/deploy.mjs`): сборка здесь, проверка ссылок, отправка готовой `dist` на Vercel через Build Output API (`--prebuilt`). Из GitHub Vercel не собирает (`vercel.json`: `git.deploymentEnabled: false`), потому что ассетов StarterVillage в публичном репозитории нет. Адрес сайта: https://bekzhan-portfolio.vercel.app (проект Vercel `my-road`). Первый раз: `npx vercel login`, `npx vercel link`. Адрес тренера (Render, https://chess-trainer-1rns.onrender.com) лежит в `.env.production`.
- `vite.config.ts` ищет зависимости только от `index.html` (`optimizeDeps.entries`): HTML-файлы в `work/` не трогают сборку.

## Лендинг «стол → дисплей → деревня»

Первый экран: слева заголовок «Bekzhan’s Portfolio» и кнопки «Смотреть проекты» / «Войти в деревню», справа ноутбук на столе. Клик «Открыть ноутбук» — камера обходит стол сзади к экрану, клик «Открыть сайт» — подъезд к дисплею и вход в игру. Подробная история — в `PROGRESS.md` (разделы v3–v3.4, новый стол: v3.15).

- Навигация: в игре «К рабочему столу» (`src/site/GameApp.tsx`, класс `desk-btn`) возвращает на лендинг к переднему виду, фокус на «Открыть сайт». За столом вторичная кнопка «Вид сзади» (`Landing.tsx`, `.hero__back`) — та же дуга обратно (`DeskWorld.turnToBack()`, `StaticDesk.turnBack()`, вид `returning`), затем фокус на «Открыть ноутбук». Логотип «Мой путь» тоже возвращает в начало: прокрутка наверх и вид сзади. Связь лендинга со сценой — счётчик `backSignal`.
- Проверка круга на реальном GPU: `node scripts/desk-loop.mjs [--mobile] [--lite]` (снимки в `e2e-artifacts/screenshots/loop-*`).

- 3D-сцена (three.js): `src/landing/DeskWorld.ts` (камера, окна, экран), React-обёртка `DeskStage.tsx`, кривые `easing.ts`. Предметы и стол с готовым светом: `deskModel.ts` (загрузка и шейдеры), `deskAssets.ts` (список файлов, ранняя загрузка).
  - Модели и свет считает Blender, на сайте живых ламп и теней нет. Файлы `public/landing/desk/` руками не правь. Порядок: `python scripts/desk3d/fetch.py` (Poly Haven, CC0) → `python scripts/desk3d/textures.py` → `work/blender/Scripts/python -u scripts/desk3d/bake.py --spp 256` (около 5,5 мин, на видеокарте; имена `laptop keys mug chess room props desk` пересчитывают только их, `--none` только модель) → `python -u scripts/desk3d/pack.py [имена]`. Сцена: `scene.py`, быстрый рендер одного ракурса: `preview.py mug|back|front|side|chess…`. Исходники и промежуточные файлы лежат в `work/desk3d/`.
  - Цвет: кривая AgX в шейдере (`TONE`), яркость `EXPOSURE` в `deskModel.ts`, поправка для ракурса `Pose.light` в `DeskWorld.ts`. Отражения металла берутся из запечённых панорам `env.webp`.
  - Места предметов заданы дважды и должны совпадать: `scene.py` и константы `MUG_POSITION`, `CHESS_POS`, `CHESS_YAW`, `SCREEN_W` в `DeskWorld.ts`.
  - Облёт: `ORBIT_MS = 3100`, кривая `orbitEase = cruise(0.14, 0.24)` — мягкий разгон, ровная скорость в середине, плавная остановка. Дуга считается вокруг экрана ноутбука (`orbitPose`), поэтому вращение на глаз ровное. Темп меняй только через `ORBIT_MS` и доли разгона/торможения. Часы облёта идут с клика (`anim.last`), долгий кадр срезается до `MAX_STEP_MS`: на медленном устройстве камера не прыгает вперёд.
  - Подъезд к экрану: `DOLLY_MS = 1500`, только по второму клику. «Открыть сайт» появляется после остановки облёта (`data-view="front"`).
- Облегчённый режим (без three.js): `src/landing/StaticDesk.tsx`, три снимка `public/landing/lite/{wide,narrow}-{back,side,front}.webp` + `lite.json` (`wide-front.jpg` нужен для картинки ссылки, `og:image`), пересъёмка — `node scripts/capture-previews.mjs`. Переход ≈3,2 с (`SIDE_IN_MS`, `FRONT_AT_MS`, `FRONT_IN_MS`). Включается без WebGL, при Save-Data, на слабом устройстве, переключателем «Облегчённый режим» или `?lite`; `?full` — принудительно 3D. Снимки пересняты 2026-12-30 (новый стол). Есть ли WebGL на самом деле, лендинг узнаёт, только если 3D не создалась (`onFallback`): пробный контекст в начале задерживал первый кадр.
- Облёт (в обе стороны) показывается всем, и при `prefers-reduced-motion: reduce` тоже: так решил владелец сайта (2026-12-07). Reduced motion по-прежнему убирает подъезд к экрану и сокращает затухания текста. В Windows reduce включается, когда выключены «Эффекты анимации»; проверка в консоли: `matchMedia('(prefers-reduced-motion: reduce)').matches`.
- Замер облёта на реальном GPU (при запущенном `npm run dev`): `node scripts/measure-orbit.mjs [--mobile] [--lite] [--video]` — время от клика до старта и остановки, скорость по полусекундам, второй клик. Видео — в `e2e-artifacts/video/`. Не запускай замер параллельно с e2e: загрузка машины даёт долгие кадры и искажает темп.
- Контент — из резюме владельца (Bekzhan Zaiyr, Full-Stack Developer): `src/data/profile.ts` (роль, о себе, опыт, навыки, образование, курсы, контакты) и `src/data/projects.ts` (FinTech Expense Analyser — банк, Taxi Booking Platform — мастерская, дверь мастерской открывает кейс). Тексты сайта — по-русски, без длинных тире. Телефон из резюме на сайт не выводится. Ссылка «GitHub» у такси ведёт на профиль: точного репозитория в резюме нет.
- Шрифты: заголовки — Playfair Display (`@fontsource-variable/playfair-display`, OFL, латиница и кириллица), текст и кнопки — Inter, игровые таблички — Press Start 2P. Coves не подключён (сайт автора закрыт CAPTCHA, лицензию не проверить).

- Окна со снегом и Астаной — `src/landing/nightWindow.ts` (фото Астаны `public/landing/astana-night.webp`, исходник `scripts/desk3d/src/astana-night.jpg`, CC BY-SA 4.0, автор указан в подвале; снег и иней в шейдере). После любой правки сцены пересними облегчённый режим: `node scripts/capture-previews.mjs --desk-only`.
- Мини-игр на сайте нет: владелец попросил убрать их и больше не добавлять (2026-12-29). Деревня, арена и урок шахмат остаются.
- Поездка с кофейного глобуса: `#coffee/<страна>`, окно `src/coffee/Visit.tsx`. «Осмотреться» показывает Google Street View в iframe без ключа (`places.ts`: точки смотрели вручную, после замены проверь глазами; подпись Google не закрывай), «Собрать кофе» открывает 3D-плантацию (`FarmWalk.tsx`, `farmScene.ts`, `farmPlants.ts`, картинки `public/coffee/walk/`, Poly Haven CC0). Вход: кнопка «Побывать там», подпись выбранной страны или второе нажатие на неё. Без WebGL остаётся только панорама. Управление: захват мыши по нажатию (`onLook`), WASD и Shift, на телефоне стик (`setStick`). Во время e2e не правь `src/`: перезагрузка страницы роняет тесты.
- Разговоры с жителями: тексты и ответы в `src/data/talks.ts` (факты только из резюме и карточек проектов), окно `src/ui/TalkBox.tsx`. Кто говорит, задаёт карта: поле `talk` у жителя или триггер `{ type: 'talk' }` в `src/game/world/maps.ts`. Первый ответ выбран сразу: E, E открывает проект. Тест: `e2e/talk.spec.ts`.
- Карточка проекта: `ProjectCard` (`src/ui/ProjectsDialog.tsx`) и картинка `ProjectPicture.tsx`. У финтеха и такси снимков экрана нет, там рисунок с подписью «Иллюстрация, данные условные»: появится снимок, впиши его в `screenshot` в `projects.ts`. На главной окно кейса тёмное (`panel--night`), в деревне пергаментное.
- После правок карты деревни пересними снимок: `node scripts/capture-previews.mjs`, места домов на карте лендинга в `SPOTS` (`VillageMap.tsx`).
- Схемы проектов: данные `src/schemes/data.ts`, отрисовка `Scheme.tsx`. Пиши в них только подтверждённые факты.
- На столе есть кружка: «Открыть кофейню» ведёт на `#coffee` (`src/site/Coffee.tsx`): глобус и карточки зёрен из `src/coffee/` (`origins.ts` — лоты, цены и дата сверки `CHECKED`, обновляй их вместе по страницам магазинов, курс `RATES` тоже; `ships` пишет, везут ли в Казахстан; место с `fact` попадает в список «Удивительные»; `Globe.ts` — three.js; `photos.ts` — авторы фото), ниже рецепты с завариванием из отрендеренных кадров (`brewScene.ts` накладывает серии `public/coffee/brew/` по времени рецепта; `BrewCanvas.tsx`; тест `e2e/brew.spec.ts`). Кадры не правь вручную: модели и свет в `scripts/brew3d/`, пересъёмка `bash scripts/brew3d/render.sh [группа…]` (Blender в `work/blender`, готовые кадры в `work/brew3d/out/` пропускаются, для пересъёмки удали их). «Что в кадре»: `src/coffee/gear.ts`, цены и `GEAR_CHECKED` обновляй вместе по страницам магазинов, фото магазинов не копируй. Времена налива в `pours()` держи в согласии с шагами рецептов в `Coffee.tsx`. Кадр глобуса для главной: `node scripts/capture-globe.mjs`. Тест: `e2e/globe.spec.ts`. Кнопки шахмат и кофе расставляет `DeskLinks.tsx`.
- Phaser грузится отдельно (`loadGame` в `src/site/preload.ts`): не импортируй `phaser` и файлы сцен из кода лендинга, иначе +330 КБ к первой загрузке. `EventBus.ts` поэтому без Phaser.
- Разделы лендинга: урок (`src/chess/`), карта деревни (`VillageMap.tsx`), результаты работы (`WorkResults.tsx`, цифры в `RESULTS` из `profile.ts`).

## Шахматный тренер (`chess-trainer/`)

- Урок на лендинге (`src/chess/ChessLesson.tsx`) берёт ходы из тренера: после правок в `chess-trainer/data/lessons` запусти `node scripts/sync-chess.mjs`. Добавляй только уроки, которые уже опубликованы на сайте тренера. Тест: `e2e/lesson.spec.ts`.

- Отдельный проект в `chess-trainer/` (свой README, запуск `npm --prefix chess-trainer run dev` → http://localhost:5190). В портфолио он виден дважды: шахматы на столе лендинга (меши `Chess` и `Pawn` в `desk.glb`, кнопки `DeskLinks.tsx`) и шахматный клуб в деревне (`buildClub` в `maps.ts`, `scenes/ClubScene.ts`).
- «Сыграть в шахматы» на столе видна и сзади, и спереди, рядом с доской (`placeBeside`: не на фигурах, тексте и кнопках), без места — в строке под сценой (`.hero__dock`). Клик: подлёт камеры к доске `CHESS_MS = 1200` (`DeskWorld.playChess`, вид `chess`), ход пешки e2–e3 `PAWN_MS = 400`, затем тренер в этой же вкладке. Облегчённый режим: зум кадра 650 мс. Reduced motion: сразу на сайт. «Назад» из кэша браузера: `pageshow` → `resetChess()`. Замер: `node scripts/measure-chess.mjs [--mobile] [--lite] [--front] [--reduced] [--timing]` (нужны оба dev-сервера).
- Одна запись и одна ссылка: `chess` в `src/data/projects.ts`. Публичный адрес задаёт `VITE_CHESS_PROJECT_URL` при сборке (образец `.env.example`). Без неё в сборке карточка показывает пометку, локальные адреса не принимаются. Проверка: `npm run build && npm run check:links`.
- Тесты: `e2e/chess.spec.ts`, `e2e/chess-desk.spec.ts` (3D на программном WebGL). Подробности — `PROGRESS.md`, раздел v3.5.

## Агенты Claude Code

Используй определения из `.claude/agents/`. Запускай проверки по командам приложения и ограничивай их область файлами портфолио. `ecc/` и `work/ecc/` содержат исходники стороннего инструмента. Для браузерных тестов используй локальный экземпляр приложения и сохраняй артефакты в `My_road`.

- `planner` — план реализации игровых сцен и связки Phaser с React.
- `typescript-reviewer` — ревью TypeScript-кода и проверки типов.
- `react-reviewer` — ревью React-компонентов, хуков и доступности карточек.
- `build-error-resolver` — исправление ошибок типов и сборки.
- `e2e-runner` — проверка пользовательских сценариев в браузере.

## Референсы

- [StackOverlord: Developer Quest](https://github.com/AlexHervas/stackoverlord-developer-quest) — пример пиксельного портфолио с Phaser, React-карточками и отдельной ареной. Смотри `GameCanvas.tsx`, `PortfolioModal.tsx` и `HubScene.ts`.
- [RPG Field](https://github.com/challanger/rpg-topdown) — пример организации дверей, точек входа и выхода в Tiled. Изучи устройство карт и реализуй свою логику переходов.
- [Mehmet’s Village](https://github.com/xenitV1/mehmet-3d-portfolio) — визуальный референс для навигации по портфолио через здания.
- [Legend of the Wispguard](https://github.com/devshareacademy/phaser-zelda-like-tutorial) — пример движения, ближнего боя и реакции на попадание в Phaser 3.
- [Официальный шаблон React и Phaser](https://github.com/phaserjs/template-react-ts) — пример моста событий между React и Phaser. В `main` указан Phaser 4. Для Phaser 3 используй схему интеграции и проверяй совместимость API.
- [free-for-dev](https://github.com/ripienaar/free-for-dev#web-hosting) — каталог для подбора хостинга статической сборки Vite. Условия бесплатного тарифа сверяй в документации провайдера перед выбором.

## Ассеты

Проверяй лицензию кода и ассетов отдельно. Для портфолио используй свою карту и собственный интерфейс.

- Основной стиль — StarterVillage (TheTogi), тайлы 16 px, целочисленный зум. Слизень — Top-Down Monsters LITE (Tiny Tileset). Новые спрайты дорисовывай в палитре StarterVillage.
- Исходные наборы с лицензиями лежат в `asset-packs/`: `starter-village/` (`LICENSE.txt`, `tile_names.json`, `metadata.json`), `top-down-monsters-lite/` (лицензия в `README.md`), `kenney-tiny-town/` (CC0, `License.txt`, `Tilesheet.txt`), `duck-hue-animated-pack/` (лицензии нет — не использовать без её проверки). Kenney в игре не используется: другой стиль контура.
- `public/assets/` содержит только то, что загружает игра. Не правь его вручную: добавляй ассеты в `scripts/build_assets.py` и запускай `npm run assets` — скрипт пересоберёт папку и `src/game/asset-manifest.json`. Структура и происхождение ассетов описаны в `README.md`.
- Лицензии StarterVillage и Tiny Tileset запрещают распространять сами ассеты: публикуй только собранную игру, `asset-packs/` не выкладывай в открытый репозиторий.
