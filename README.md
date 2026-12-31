# Мой путь — RPG-портфолио

Портфолио Bekzhan Zaiyr, full-stack разработчика из Астаны. Начинается за 3D-столом с ноутбуком: камера подлетает к экрану, и вы входите в пиксельную деревню.
Стек: Vite, React, TypeScript, Phaser 3, three.js.

**Сайт:** https://bekzhan-portfolio.vercel.app  
**Шахматный тренер:** https://chess-trainer-1rns.onrender.com (кнопка «Сыграть в шахматы» на столе и шахматный клуб в деревне)  
**Кофейня:** https://bekzhan-portfolio.vercel.app/#coffee

<p>
  <img src="docs/globe.jpg" alt="Глобус с кофейными странами и маршрутом из Эфиопии в Казахстан" width="48%" />
  <img src="docs/coffee.gif" alt="Заваривание в воронке: чайник льёт по шагам, весы показывают время и граммы" width="48%" />
</p>

<p><img src="docs/farm.jpg" alt="Прогулка по кофейной плантации: ряды кустов, красные ягоды, корзина" width="97%" /></p>

## Что внутри

- **Стол.** 3D-сцена на three.js: ноутбук, шахматы и кружка ведут в разные разделы. Есть облегчённый режим без WebGL.
- **Деревня.** Игра на Phaser: в зданиях карточки проектов, в кофейне бариста, в шахматном клубе тренер, с жителями можно поговорить, на арене бой со слизнем. День сменяется ночью.
- **Шахматы.** Урок прямо на странице и ссылка на отдельный тренер дебютов.
- **Кофейня.** Глобус с 29 странами и островами, от Эфиопии до Гавайев и острова Святой Елены: ферма, вкус, цена и магазин в Казахстане или за рубежом. Рецепты для воронки, френч-пресса и стакана идут за таймером, под сценой список посуды с ценами.
- **Поездка на плантацию.** С глобуса можно попасть в каждую страну: открыть панораму Google Street View из кофейного района или пройтись по 3D-плантации и собрать спелые ягоды на чашку.

Стол, ноутбук и кружка смоделированы и освещены в Blender (`scripts/desk3d/`), свет запечён в текстуры, на сайте их рисует `src/landing/deskModel.ts`. Шахматы, лампа, блокнот, книги, растение и дерево: [Poly Haven](https://polyhaven.com) (CC0).

Сцена заваривания собрана из кадров, отрендеренных в Blender Cycles: модели и свет в `scripts/brew3d/`, показ в `src/coffee/brewScene.ts`.

Плантация: растения строит код (`src/coffee/farmPlants.ts`), прогулка в `src/coffee/farmScene.ts`, небо и почва с [Poly Haven](https://polyhaven.com) (CC0). Панорамы встроены окном Google, картинки не копируются.

## Запуск


```
npm install
npm run dev          # http://localhost:5180
npm run assets       # пересобрать public/assets из asset-packs/ (нужен Python + Pillow)
npm run typecheck
npm run build        # dist/
npm run test:e2e     # Playwright, артефакты в e2e-artifacts/
```

Отладка: `?time=day|dusk|night|dawn` закрепляет время суток (клавиша `T` или кнопка в HUD переключают фазы),
`?touch` — сенсорный интерфейс на десктопе, `?debug` — `window.__portfolio` в собранной версии, `?hitboxes` — физические тела.

## Структура ассетов

```
asset-packs/                 исходные наборы целиком, с лицензиями (в сборку не попадают)
  starter-village/           Starter Village 16x16 — TheTogi            LICENSE.txt
  top-down-monsters-lite/    Top-Down Monsters LITE v2 — Tiny Tileset    README.md (раздел License)
  kenney-tiny-town/          Tiny Town 1.1 — Kenney, CC0                 License.txt
  duck-hue-animated-pack/    Animated Asset Pack — Duck Hue              лицензии в папке нет
scripts/build_assets.py      копирует нужное из asset-packs/, дорисовывает недостающее,
                             пишет src/game/asset-manifest.json (ключ, путь, размер кадра)
public/assets/               только то, что загружает игра
  tiles/        ground, water (4 кадра течения)
  characters/   hero, banker, villager, elder (24×32), cat, chicken, butterflies
  monsters/     slime (32×32, ряд на каждую анимацию)
  buildings/    bank, bank-door, workshop, library, house-red, house-green, market-stall, well, arena-gate
  nature/       деревья, кусты, трава, камыш — листы по 4 кадра покачивания; камни, пень, кувшинки
  props/        бочки, ящики, скамейка, указатель, доска объявлений, забор, пугало, стойка, ковёр, сундук
  fx/           lamp-post, campfire, wall-torch (кадр 0 — погашен), chimney-smoke, glow
```

Игра загружает всё по манифесту: ключ текстуры совпадает с путём без расширения (`nature/tree-oak`).
Из наборов, где есть и общий лист, и десятки отдельных PNG, подключается только один лист.

## Что откуда

| В игре | Источник |
|---|---|
| Тайлы земли, брусчатки, песка, переходы, вода | StarterVillage `tilesets/ground_tileset`, `water_tileset_animated` |
| Герой (ожидание, ходьба, атака ×4), банкир (merchant), жители, кошка, куры, бабочки | StarterVillage `characters/*_sheet`, `animals/` |
| Дома, лавка, колодец, деревья, кусты, предметы, фонарь, костёр, дым из трубы, сундук | StarterVillage `buildings/`, `nature/`, `props/`, `animations/` |
| Слизень: ожидание, движение, атака, попадание, смерть ×4 | Top-Down Monsters LITE `spritesheets/slime.png` |
| Банк, шахматный клуб, кофейня с залом и глобусом, облачко разговора, дверь банка (4 кадра), ворота арены, стойка, ковёр, настенный факел, ореол | нарисованы `build_assets.py` в палитре StarterVillage |
| Костюмы баристы, гостьи и таксиста, кадры покачивания растений, погашенные фонарь и костёр | получены `build_assets.py` из спрайтов StarterVillage |
| Шрифт заголовков Press Start 2P | @fontsource/press-start-2p, SIL OFL 1.1 |

Kenney Tiny Town и Duck Hue в текущей версии не используются: Kenney — другой стиль контура, у Duck Hue нет файла лицензии.

**Лицензии.** StarterVillage и Top-Down Monsters разрешают использование в личных и коммерческих проектах и правку,
но запрещают перепродавать или распространять сами ассеты как набор. Поэтому `asset-packs/` хранится локально
для сборки, а публикуется только собранная игра. Указание авторов приветствуется: «Art by TheTogi», «Tiny Tileset».
