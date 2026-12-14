# Мой путь — RPG-портфолио

Пиксельная RPG с видом сверху: деревня, банк с карточкой проекта и тренировочная арена со слизнем.
Стек — Vite, React, TypeScript, Phaser 3.

**Сайт:** https://bekzhan-portfolio.vercel.app  
**Шахматный тренер:** https://chess-trainer-1rns.onrender.com (кнопка «Сыграть в шахматы» на столе и шахматный клуб в деревне)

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
| Банк, дверь банка (4 кадра), ворота арены, стойка, ковёр, настенный факел, ореол | нарисованы `build_assets.py` в палитре StarterVillage |
| Кадры покачивания растений, погашенные фонарь и костёр | получены `build_assets.py` из спрайтов StarterVillage |
| Шрифт заголовков Press Start 2P | @fontsource/press-start-2p, SIL OFL 1.1 |

Kenney Tiny Town и Duck Hue в текущей версии не используются: Kenney — другой стиль контура, у Duck Hue нет файла лицензии.

**Лицензии.** StarterVillage и Top-Down Monsters разрешают использование в личных и коммерческих проектах и правку,
но запрещают перепродавать или распространять сами ассеты как набор. Поэтому `asset-packs/` хранится локально
для сборки, а публикуется только собранная игра. Указание авторов приветствуется: «Art by TheTogi», «Tiny Tileset».
