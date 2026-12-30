import { G, hash, MapBuilder, TILE, type LightDef, type MapDef, type ObjDef } from './MapDef';
import { getBuilding } from '../../data/projects';

const WARM = 0xffc46a;
const FIRE = 0xff9a3c;

const px = (tiles: number) => tiles * TILE;

// ---------------------------------------------------------------- готовые объекты

type TreeKind = 'oak' | 'oak-large' | 'pine' | 'pine-large' | 'round-autumn' | 'round-blossom' | 'apple';

function tree(x: number, y: number, kind: TreeKind = 'oak', solid = true): ObjDef {
  const narrow = kind.startsWith('pine');
  const t: ObjDef = { key: `nature/tree-${kind}`, x, y, sway: true };
  return solid ? { ...t, body: { w: narrow ? 8 : 12, h: 6, dy: -2 } } : t;
}

function lamp(x: number, y: number): ObjDef {
  return {
    key: 'fx/lamp-post', x, y, frame: 0,
    lit: { off: 0, anim: 'lamp-lit' },
    body: { w: 4, h: 4 },
    light: { dx: 0, dy: -28, radius: 46, color: WARM, kind: 'lamp' },
  };
}

function campfire(x: number, y: number): ObjDef {
  return {
    key: 'fx/campfire', x, y, frame: 0,
    lit: { off: 0, anim: 'campfire-lit' },
    body: { w: 16, h: 8, dy: -2 },
    light: { dx: 0, dy: -10, radius: 60, color: FIRE, kind: 'fire' },
  };
}

function torch(x: number, y: number): ObjDef {
  return {
    key: 'fx/wall-torch', x, y, frame: 0,
    lit: { off: 0, anim: 'torch-lit' },
    light: { dx: 0, dy: -12, radius: 40, color: FIRE, kind: 'fire' },
    depthBias: -40,
  };
}

function prop(key: string, x: number, y: number, body?: { w: number; h: number }): ObjDef {
  return body ? { key: `props/${key}`, x, y, body } : { key: `props/${key}`, x, y };
}

function plant(key: string, x: number, y: number, solid = false): ObjDef {
  return solid ? { key: `nature/${key}`, x, y, sway: true, body: { w: 12, h: 5 } } : { key: `nature/${key}`, x, y, sway: true };
}

function smoke(x: number, y: number, buildingBase: number): ObjDef {
  return { key: 'fx/chimney-smoke', x, y, anim: 'chimney-smoke', depthBias: buildingBase - y + 1 };
}

function windowLight(dx: number, dy: number): LightDef {
  return { dx, dy, radius: 22, color: WARM, kind: 'window' };
}

/** Невидимый объект: только тело или только свет. */
function hidden(x: number, y: number, extra: Partial<ObjDef>): ObjDef {
  return { key: '', x, y, hidden: true, ...extra };
}

/** Дом StarterVillage: тело — нижняя часть стен, окна светятся ночью, из трубы идёт дым. */
function house(b: MapBuilder, key: string, cx: number, base: number, w: number, h: number, opts: {
  windows: Array<[number, number]>;
  chimney?: [number, number];
}): void {
  b.add({ key: `buildings/${key}`, x: cx, y: base, body: { w: w - 6, h: Math.round(h * 0.42), dy: -3 } });
  for (const [dx, dy] of opts.windows) b.add(hidden(cx, base, { light: windowLight(dx, dy) }));
  if (opts.chimney) b.add(smoke(cx + opts.chimney[0], base + opts.chimney[1], base));
}

/** Лес по краю карты: непроходимая кромка + деревья. */
function forest(b: MapBuilder, gap?: { x0: number; x1: number; side: 'top' | 'bottom' }): void {
  const W = b.width;
  const H = b.height;
  const inGap = (cx: number, side: 'top' | 'bottom') => !!gap && gap.side === side && cx >= gap.x0 - 1 && cx <= gap.x1 + 1;
  for (let x = 0; x < W; x++) {
    const open = gap && x >= gap.x0 && x <= gap.x1;
    if (!(open && gap!.side === 'top')) b.block(x, 0, x, 1);
    if (!(open && gap!.side === 'bottom')) b.block(x, H - 2, x, H - 1);
  }
  b.block(0, 0, 1, H - 1).block(W - 2, 0, W - 1, H - 1);
  const kinds: TreeKind[] = ['pine', 'oak', 'pine-large', 'oak', 'pine', 'round-autumn'];
  let i = 0;
  for (let x = 6; x < W * TILE; x += 20) {
    const cx = Math.floor(x / TILE);
    if (!inGap(cx, 'top')) b.add(tree(x + (hash(x, 1) - 0.5) * 6, 26 + hash(x, 2) * 6, kinds[i++ % kinds.length]!, false));
    if (!inGap(cx, 'bottom')) b.add(tree(x + (hash(x, 3) - 0.5) * 6, H * TILE - 4 - hash(x, 4) * 6, kinds[(i + 2) % kinds.length]!, false));
  }
  for (let y = 56; y < H * TILE - 20; y += 22) {
    b.add(tree(10 + hash(1, y) * 6, y, kinds[i++ % kinds.length]!, false));
    b.add(tree(W * TILE - 10 - hash(2, y) * 6, y + 8, kinds[(i + 3) % kinds.length]!, false));
  }
}

/** Трава, цветы и кусты на свободных клетках травы. */
function scatter(b: MapBuilder, density = 1): void {
  const taken = (x: number, y: number) =>
    b.objects.some((o) => !o.hidden && Math.abs(o.x - x) < 22 && Math.abs(o.y - y) < 18) ||
    b.triggers.some((t) => x >= t.zone.x - 8 && x <= t.zone.x + t.zone.w + 8 && y >= t.zone.y - 8 && y <= t.zone.y + t.zone.h + 8) ||
    Object.values(b.spawns).some((s) => Math.abs(s.x - x) < 24 && Math.abs(s.y - y) < 24);
  for (let y = 2; y < b.height - 2; y++) {
    for (let x = 2; x < b.width - 2; x++) {
      if (!b.isGrassCell(x, y) || b.blocked[y]![x]) continue;
      const n = hash(x * 3 + 11, y * 7 + 5) / density;
      const cx = x * TILE + 8;
      const cy = y * TILE + 14;
      if (n > 0.11 || taken(cx, cy)) continue;
      if (n < 0.04) b.add(plant(n < 0.02 ? 'tall-grass-a' : 'tall-grass-b', cx, cy));
      else if (n < 0.07) b.add(plant(n < 0.055 ? 'flowers-mixed' : 'flowers-blue', cx, cy));
      else if (n < 0.09) b.add(plant(['bush-green', 'bush-flowers-pink', 'bush-flowers-yellow', 'bush-berries'][Math.floor(n * 1000) % 4]!, cx, cy, true));
    }
  }
}

// ---------------------------------------------------------------- деревня

/** Дверь шахматного клуба на площади (основание фасада): сюда же герой выходит из клуба. */
export const CLUB_DOOR = { x: 472, y: 176 };

/** Дверь кофейни (основание фасада). */
export const CAFE_DOOR = { x: 408, y: 178 };

export function buildVillage(): MapDef {
  const b = new MapBuilder(40, 30);

  // Дорожки из брусчатки: от банка к площади, на восток и на север к арене
  b.paint('path', 19, 10, 20, 12); // от крыльца банка
  b.paint('path', 14, 13, 25, 18); // площадь
  b.paint('path', 26, 15, 33, 16); // дорога на восток
  b.paint('path', 28, 11, 30, 14); // к шахматному клубу
  b.paint('path', 24, 11, 26, 12); // к кофейне
  b.paint('path', 33, 0, 34, 14); // к воротам арены и дальше в лес
  b.paint('path', 8, 15, 13, 16).paint('path', 8, 12, 9, 14); // к мастерской
  b.paint('path', 12, 19, 13, 22).paint('path', 6, 21, 11, 22); // к библиотеке
  b.paint('dirt', 27, 21, 33, 25); // огород
  b.paint('water', 16, 21, 20, 25).paint('water', 17, 20, 19, 20).paint('water', 21, 22, 21, 24); // пруд

  b.spawns.start = { x: 320, y: 264 };

  // Лес и проход на арену в верхней кромке
  forest(b, { x0: 33, x1: 34, side: 'top' });

  // ---- Банк: крупный силуэт с колоннами, монетой и крыльцом
  const bank = getBuilding('bank');
  const BX = 320;
  const BY = 168;
  b.add(
    { key: 'buildings/bank', x: BX, y: BY, id: 'bank' },
    // стены слева и справа от двери, перемычка над дверью
    hidden(BX, BY, { body: { w: 37, h: 34, dx: -27.5, dy: -22 } }),
    hidden(BX, BY, { body: { w: 37, h: 34, dx: 27.5, dy: -22 } }),
    hidden(BX, BY, { body: { w: 20, h: 24, dy: -32 } }),
    { key: 'buildings/bank-door', x: BX, y: BY - 22, id: 'bank-door', frame: 0, depthBias: 22.5 },
    hidden(BX, BY, { light: windowLight(-22, -37) }),
    hidden(BX, BY, { light: windowLight(22, -37) }),
    hidden(BX, BY, { light: { dx: -16, dy: -40, radius: 16, color: WARM, kind: 'lamp' } }),
    hidden(BX, BY, { light: { dx: 15, dy: -40, radius: 16, color: WARM, kind: 'lamp' } }),
  );
  b.labels.push({ text: 'БАНК', x: BX, y: BY - 96, tone: 'gold' });
  b.add(lamp(BX - 40, BY + 4), lamp(BX + 40, BY + 4));
  b.add(plant('bush-flowers-yellow', BX - 58, BY - 2, true), plant('bush-flowers-pink', BX + 58, BY - 2, true));
  b.add(tree(BX - 78, BY - 26, 'round-blossom'));
  b.triggers.push({
    id: 'bank-door',
    zone: { x: BX - 24, y: BY - 32, w: 48, h: 44 },
    enter: { x: BX - 8, y: BY - 32, w: 16, h: 10 },
    prompt: `${bank?.name ?? 'Банк'}: ${bank?.blurb ?? 'проекты'}`,
    actionLabel: 'Войти',
    action: { type: 'door', target: 'Bank', spawn: 'entrance', door: 'bank-door' },
  });
  b.spawns.bank = { x: BX, y: BY + 8 };

  // ---- Площадь: колодец, доска проектов, лавка, скамейка, фонари
  b.add({ key: 'buildings/well', x: 256, y: 244, body: { w: 28, h: 12 } });
  b.add(prop('notice-board', 372, 232, { w: 28, h: 6 }));
  b.triggers.push({
    id: 'board',
    zone: { x: 352, y: 226, w: 40, h: 28 },
    prompt: 'Доска проектов',
    actionLabel: 'Читать',
    action: { type: 'projects' },
  });
  b.add({ key: 'buildings/market-stall', x: 392, y: 300, body: { w: 44, h: 12 } });
  b.add(prop('barrel-apples', 362, 300, { w: 12, h: 6 }), prop('crate', 422, 300, { w: 14, h: 6 }));
  b.add(prop('bench', 288, 300, { w: 28, h: 6 }));
  b.add(lamp(226, 214), lamp(226, 302), lamp(432, 236));

  // ---- Мастерская (запад) — место для следующего проекта
  house(b, 'workshop', 136, 192, 52, 62, { windows: [[17, -18]], chimney: [16, -58] });
  b.labels.push({ text: 'МАСТЕРСКАЯ', x: 136, y: 118, tone: 'wood' });
  b.triggers.push({
    id: 'workshop-door',
    zone: { x: 122, y: 184, w: 32, h: 28 },
    prompt: `Мастерская: ${getBuilding('workshop')?.blurb ?? 'проект'}`,
    actionLabel: 'Открыть',
    action: { type: 'projects', buildingId: 'workshop' },
  });
  b.add(prop('woodpile', 90, 198, { w: 26, h: 6 }), prop('sack-grain', 178, 194, { w: 12, h: 5 }));

  // ---- Библиотека (юго-запад)
  house(b, 'library', 112, 352, 68, 66, { windows: [[-20, -19], [-6, -19], [25, -19]], chimney: [24, -62] });
  b.labels.push({ text: 'БИБЛИОТЕКА', x: 112, y: 274, tone: 'wood' });
  b.triggers.push({
    id: 'library-door',
    zone: { x: 104, y: 344, w: 32, h: 28 },
    prompt: 'Библиотека. Скоро здесь появится следующий проект',
    actionLabel: 'Постучать',
    action: { type: 'info', message: 'Библиотека пока закрыта. Следующий проект появится здесь.' },
  });
  b.add(prop('flower-pot-red', 154, 356, { w: 8, h: 4 }));

  // ---- Кофейня: между банком и шахматным клубом, видна с площади
  const FX = CAFE_DOOR.x;
  const FY = CAFE_DOOR.y;
  const cafe = getBuilding('cafe');
  b.add(
    { key: 'buildings/cafe', x: FX, y: FY, id: 'cafe' },
    // стены по бокам двери и над ней; ступени и проём проходимы
    hidden(FX, FY, { body: { w: 19, h: 28, dx: -20, dy: -7 } }),
    hidden(FX, FY, { body: { w: 19, h: 28, dx: 20, dy: -7 } }),
    hidden(FX, FY, { body: { w: 21, h: 14, dy: -28 } }),
    { key: 'buildings/bank-door', x: FX, y: FY - 9, id: 'cafe-door', frame: 0, depthBias: 9.5 },
    hidden(FX, FY, { light: windowLight(-19, -25) }),
    hidden(FX, FY, { light: windowLight(20, -25) }),
    hidden(FX, FY, { light: { dx: 0, dy: -34, radius: 30, color: WARM, kind: 'lamp' } }),
    smoke(FX + 20, FY - 72, FY),
  );
  b.labels.push({ text: 'КОФЕЙНЯ', x: FX, y: FY - 78, tone: 'gold' });
  b.add(prop('cafe-board', FX - 26, FY + 12, { w: 12, h: 5 }), prop('flower-pot-red', FX + 24, FY + 8, { w: 8, h: 4 }));
  b.triggers.push({
    id: 'cafe-door',
    zone: { x: FX - 20, y: FY - 24, w: 40, h: 40 },
    enter: { x: FX - 8, y: FY - 24, w: 16, h: 10 },
    prompt: `${cafe?.name ?? 'Кофейня'}: ${cafe?.blurb ?? 'проект'}`,
    actionLabel: 'Войти',
    action: { type: 'door', target: 'Cafe', spawn: 'entrance', door: 'cafe-door' },
  });
  b.spawns.cafe = { x: FX, y: FY + 8 };

  // ---- Шахматный клуб (северо-восток): дорожка от восточной дороги прямо к двери
  const CX = CLUB_DOOR.x;
  const CY = CLUB_DOOR.y;
  const club = getBuilding('chess-club');
  b.add(
    { key: 'buildings/chess-club', x: CX, y: CY, id: 'chess-club' },
    // стены по бокам двери и над ней; ступени и проём проходимы
    hidden(CX, CY, { body: { w: 21, h: 30, dx: -21, dy: -8 } }),
    hidden(CX, CY, { body: { w: 21, h: 30, dx: 21, dy: -8 } }),
    hidden(CX, CY, { body: { w: 22, h: 14, dy: -30 } }),
    { key: 'buildings/bank-door', x: CX, y: CY - 18, id: 'club-door', frame: 0, depthBias: 22.5 },
    hidden(CX, CY, { light: windowLight(-20, -40) }),
    hidden(CX, CY, { light: windowLight(20, -40) }),
    hidden(CX, CY, { light: { dx: -12, dy: -36, radius: 16, color: WARM, kind: 'lamp' } }),
    hidden(CX, CY, { light: { dx: 12, dy: -36, radius: 16, color: WARM, kind: 'lamp' } }),
  );
  b.labels.push({ text: 'ШАХМАТЫ', x: CX, y: CY - 94, tone: 'wood' });
  b.add(lamp(CX - 30, CY + 12), lamp(CX + 30, CY + 12));
  b.triggers.push({
    id: 'club-door',
    zone: { x: CX - 24, y: CY - 28, w: 48, h: 44 },
    enter: { x: CX - 8, y: CY - 28, w: 16, h: 10 },
    prompt: `${club?.name ?? 'Шахматный клуб'}: ${club?.blurb ?? 'проект'}`,
    actionLabel: 'Войти',
    action: { type: 'door', target: 'Club', spawn: 'entrance', door: 'club-door' },
  });
  b.spawns.club = { x: CX, y: CY + 8 };

  // ---- Дорога на арену: указатель, фонари и ворота с вымпелами
  const GX = 544;
  const GY = 128;
  b.add(
    { key: 'buildings/arena-gate', x: GX, y: GY },
    hidden(GX, GY, { body: { w: 8, h: 6, dx: -21 } }),
    hidden(GX, GY, { body: { w: 8, h: 6, dx: 21 } }),
  );
  b.labels.push({ text: 'АРЕНА', x: GX, y: GY - 62, tone: 'stone' });
  b.add(lamp(GX - 36, GY + 4), lamp(GX + 36, GY + 4));
  b.add(prop('signpost', 504, 238, { w: 6, h: 5 }));
  b.triggers.push({
    id: 'arena-sign',
    zone: { x: 488, y: 228, w: 32, h: 24 },
    prompt: 'Указатель: «Арена ↑». Бой по желанию',
    actionLabel: 'Читать',
    action: { type: 'info', message: 'Дорога ведёт на север к тренировочной арене. Бой не обязателен для просмотра проектов.' },
  });
  b.add(prop('scarecrow', 594, 118, { w: 8, h: 6 }), prop('hay-bale', 590, 150, { w: 20, h: 6 }));
  b.triggers.push({
    id: 'arena-gate',
    zone: { x: GX - 22, y: 64, w: 44, h: 80 },
    enter: { x: GX - 16, y: 30, w: 32, h: 66 },
    prompt: 'Арена. Тренировочный бой по желанию',
    actionLabel: 'Войти',
    action: { type: 'door', target: 'Arena', spawn: 'entry' },
  });
  b.spawns.arena = { x: GX, y: GY + 22 };

  // ---- Пруд, костёр и скамейка (юг)
  b.add(
    { key: 'nature/lily-pad', x: 284, y: 368, flat: true },
    { key: 'nature/lily-pad-flower', x: 304, y: 392, flat: true },
    { key: 'nature/lily-pad', x: 278, y: 404, flat: true },
    plant('reeds', 262, 346), plant('reeds', 334, 378), plant('reeds', 344, 406),
    { key: 'nature/rock-mossy', x: 356, y: 344, body: { w: 16, h: 6 } },
  );
  b.add(campfire(392, 376), prop('bench', 392, 352, { w: 28, h: 6 }), { key: 'nature/log-pile', x: 426, y: 384, body: { w: 24, h: 6 } });

  // ---- Огород с курами и пугалом (юго-восток)
  for (let x = 432; x <= 544; x += 16) {
    b.add({ key: 'props/fence-h', x: x + 8, y: 338, body: { w: 16, h: 4 } });
    if (x !== 480) b.add({ key: 'props/fence-h', x: x + 8, y: 424, body: { w: 16, h: 4 } });
  }
  b.add(prop('scarecrow', 496, 388, { w: 8, h: 6 }), prop('cart', 588, 372, { w: 32, h: 8 }), prop('hay-bale', 584, 406, { w: 20, h: 6 }));
  for (const [x, y] of [[456, 370], [472, 370], [520, 370], [536, 370], [456, 404], [536, 404]] as const) {
    b.add({ key: 'nature/tall-grass-b', x, y, sway: true });
  }
  b.add(tree(604, 330, 'apple'), tree(80, 250, 'oak-large'), tree(56, 320, 'oak'), tree(212, 112, 'oak'), tree(452, 96, 'pine'),
    tree(236, 432, 'round-autumn'), tree(462, 276, 'oak'), tree(176, 270, 'pine'), tree(388, 72, 'oak'), tree(612, 222, 'pine-large'));
  b.add({ key: 'nature/rock-large', x: 600, y: 276, body: { w: 18, h: 6 } }, { key: 'nature/stump', x: 64, y: 404, body: { w: 14, h: 5 } });


  // ---- Жители и животные
  b.npcs.push(
    { kind: 'farmer', x: 446, y: 318, facing: 'down', talk: 'farmer' },
    { kind: 'elder', x: 344, y: 240, facing: 'down', talk: 'elder' },
    { kind: 'villager', x: 248, y: 282, path: [{ x: 248, y: 282 }, { x: 352, y: 282 }], talk: 'villager' },
    { kind: 'driver', x: 168, y: 214, facing: 'down', talk: 'driver' },
    { kind: 'cat', x: 284, y: 256, wander: 24 },
    { kind: 'chicken', x: 470, y: 384, wander: 26 },
    { kind: 'chicken', x: 520, y: 392, wander: 26 },
    { kind: 'chicken', x: 500, y: 362, wander: 20 },
    { kind: 'butterfly', x: 300, y: 336, variant: 'blue' },
    { kind: 'butterfly', x: 188, y: 226, variant: 'pink' },
  );

  scatter(b);
  return b.build('Village', 'Деревня · площадь');
}

// ---------------------------------------------------------------- банк

export function buildBank(): MapDef {
  const W = 16;
  const H = 12;
  const b = new MapBuilder(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const wall = y <= 2 || x === 0 || x === W - 1 || (y === H - 1 && x !== 7 && x !== 8);
      if (wall) b.tile(x, y, x === 0 ? G.WALL_L : x === W - 1 ? G.WALL_R : (x + y) % 3 ? G.WALL : G.WALL_ALT, true);
      else b.tile(x, y, G.PLANKS);
    }
  }
  b.tile(7, H - 1, G.DIRT[0]).tile(8, H - 1, G.DIRT[1]);
  b.labels.push({ text: 'БАНК · ФИНТЕХ', x: 128, y: 14, tone: 'gold' });

  // стойка, банкир и хранилище
  b.add({ key: 'props/rug', x: 128, y: 184, flat: true });
  b.add({ key: 'props/counter', x: 128, y: 108, body: { w: 80, h: 10 } });
  b.add({ key: 'props/chest-open', x: 128, y: 62, id: 'vault', frame: 0, body: { w: 16, h: 6 } });
  b.npcs.push({ kind: 'banker', x: 128, y: 94, facing: 'down', talk: 'banker' });
  b.add(torch(48, 44), torch(208, 44), torch(96, 190), torch(160, 190));
  b.add(prop('barrel', 26, 72, { w: 12, h: 6 }), prop('crate', 230, 72, { w: 14, h: 6 }), prop('sack-grain', 26, 150, { w: 12, h: 5 }),
    prop('barrel-apples', 230, 150, { w: 12, h: 6 }), prop('flower-pot-red', 60, 64, { w: 8, h: 4 }), prop('flower-pot-red', 196, 64, { w: 8, h: 4 }));

  b.triggers.push({
    id: 'counter',
    zone: { x: 80, y: 106, w: 96, h: 36 },
    prompt: 'Банкир: финтех-проект',
    actionLabel: 'Поговорить',
    action: { type: 'talk', talkId: 'banker' },
  });
  b.triggers.push({
    id: 'bank-exit',
    zone: { x: 96, y: 152, w: 64, h: 40 },
    enter: { x: 112, y: 182, w: 32, h: 12 },
    prompt: 'Выход на площадь',
    actionLabel: 'Выйти',
    action: { type: 'door', target: 'Village', spawn: 'bank', arriveDoor: 'bank-door' },
  });
  b.spawns.entrance = { x: 128, y: 166 };
  return b.build('Bank', 'Банк · финтех', 0.45);
}

// ---------------------------------------------------------------- шахматный клуб

/**
 * Игроки за левым столиком: сидят на табуретах лицом друг к другу. Их рисует и оживляет ClubScene
 * (наклон к доске, ход фигурой, смена позы), здесь только места и тела для коллизий.
 */
export const CLUB_TABLE = { x: 52, y: 124 };
export const CLUB_PLAYERS: Array<{ kind: 'farmer' | 'child'; x: number; y: number; facing: 'left' | 'right' }> = [
  { kind: 'farmer', x: CLUB_TABLE.x - 21, y: CLUB_TABLE.y + 2, facing: 'right' },
  { kind: 'child', x: CLUB_TABLE.x + 21, y: CLUB_TABLE.y + 2, facing: 'left' },
];

export function buildClub(): MapDef {
  const W = 16;
  const H = 12;
  const b = new MapBuilder(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const wall = y <= 2 || x === 0 || x === W - 1 || (y === H - 1 && x !== 7 && x !== 8);
      if (wall) b.tile(x, y, x === 0 ? G.WALL_L : x === W - 1 ? G.WALL_R : (x + y) % 3 ? G.WALL : G.WALL_ALT, true);
      else b.tile(x, y, G.PLANKS);
    }
  }
  b.tile(7, H - 1, G.DIRT[0]).tile(8, H - 1, G.DIRT[1]);
  b.labels.push({ text: 'ШАХМАТНЫЙ КЛУБ', x: 128, y: 8, tone: 'wood' });

  // тренер у демонстрационной доски; к нему от входа ведёт шахматная дорожка
  b.add({ key: 'props/wall-board', x: 128, y: 48 });
  b.add({ key: 'props/checker-rug', x: 128, y: 178, flat: true });
  b.npcs.push({ kind: 'coach', x: 128, y: 84, facing: 'down', talk: 'coach' });

  // два игровых столика: за левым сидят двое, правый ждёт гостей
  const tables = [CLUB_TABLE, { x: 204, y: 124 }];
  for (const t of tables) {
    b.add({ key: 'props/chess-table', x: t.x, y: t.y, body: { w: 28, h: 8, dy: -2 } });
    b.add({ key: 'props/stool', x: t.x - 21, y: t.y + 4, body: { w: 10, h: 5 } }, { key: 'props/stool', x: t.x + 21, y: t.y + 4, body: { w: 10, h: 5 } });
  }
  b.add(torch(48, 44), torch(208, 44), torch(96, 190), torch(160, 190));
  b.add(prop('bench', 50, 64, { w: 28, h: 6 }), prop('bench', 206, 64, { w: 28, h: 6 }));
  b.add(prop('flower-pot-red', 22, 64, { w: 8, h: 4 }), prop('flower-pot-red', 234, 64, { w: 8, h: 4 }),
    prop('crate', 230, 166, { w: 14, h: 6 }), prop('sack-grain', 26, 166, { w: 12, h: 5 }));

  b.triggers.push({
    id: 'coach',
    zone: { x: 100, y: 84, w: 56, h: 36 },
    prompt: 'Тренер: шахматный проект',
    actionLabel: 'Поговорить',
    action: { type: 'talk', talkId: 'coach' },
  });
  b.triggers.push({
    id: 'players',
    zone: { x: CLUB_TABLE.x - 34, y: CLUB_TABLE.y - 4, w: 68, h: 28 },
    prompt: 'Игроки за доской',
    actionLabel: 'Спросить',
    action: { type: 'talk', talkId: 'players' },
  });
  b.triggers.push({
    id: 'club-exit',
    zone: { x: 96, y: 152, w: 64, h: 40 },
    enter: { x: 112, y: 182, w: 32, h: 12 },
    prompt: 'Выход на площадь',
    actionLabel: 'Выйти',
    action: { type: 'door', target: 'Village', spawn: 'club', arriveDoor: 'club-door' },
  });
  b.spawns.entrance = { x: 128, y: 166 };
  return b.build('Club', 'Шахматный клуб', 0.45);
}

// ---------------------------------------------------------------- кофейня

/** Гостья за левым столиком: сидит, её рисует CafeScene. */
export const CAFE_GUEST = { x: 35, y: 132 };

export function buildCafe(): MapDef {
  const W = 16;
  const H = 12;
  const b = new MapBuilder(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const wall = y <= 2 || x === 0 || x === W - 1 || (y === H - 1 && x !== 7 && x !== 8);
      if (wall) b.tile(x, y, x === 0 ? G.WALL_L : x === W - 1 ? G.WALL_R : G.WALL, true);
      else b.tile(x, y, G.PLANKS);
    }
  }
  b.tile(7, H - 1, G.DIRT[0]).tile(8, H - 1, G.DIRT[1]);

  // стена с окнами, меню и банками зерна
  b.add({ key: 'props/cafe-wall', x: 128, y: 48, flat: true });
  for (const [key, x, y] of [['cafe-window', 38, 30], ['cafe-menu', 92, 30], ['cafe-shelf', 148, 29], ['cafe-window', 206, 30]] as const) {
    b.add({ key: `props/${key}`, x, y, depthBias: -20 });
  }
  b.labels.push({ text: 'КОФЕЙНЯ', x: 128, y: 40, tone: 'gold' });

  // стойка: бариста за ней, машина парит
  b.add({ key: 'props/cafe-counter', x: 128, y: 102, body: { w: 110, h: 16, dy: -2 } });
  b.add({ key: 'fx/steam', x: 92, y: 74, anim: 'steam', depthBias: 40 });
  b.npcs.push({ kind: 'barista', x: 128, y: 78, facing: 'down', talk: 'barista' });

  // глобус, где показаны все кофейные места
  b.add({ key: 'props/globe', x: 214, y: 82, anim: 'globe-spin', id: 'globe', body: { w: 14, h: 6 }, light: { dx: 0, dy: -18, radius: 30, color: WARM, kind: 'window' } });

  // столики
  b.add({ key: 'props/cafe-rug', x: 128, y: 162, flat: true });
  for (const x of [56, 202]) {
    b.add({ key: 'props/cafe-table', x, y: 130, body: { w: 22, h: 8, dy: -2 } });
    b.add({ key: 'props/stool', x: x - 21, y: 130, body: { w: 10, h: 5 } }, { key: 'props/stool', x: x + 21, y: 130, body: { w: 10, h: 5 } });
    b.add({ key: 'fx/steam', x: x - 6, y: 113, anim: 'steam', depthBias: 30 });
  }
  b.add(prop('sack-grain', 28, 66, { w: 12, h: 5 }), prop('sack-grain', 42, 63, { w: 12, h: 5 }), prop('barrel', 234, 170, { w: 12, h: 6 }),
    prop('flower-pot-red', 24, 170, { w: 8, h: 4 }), prop('flower-pot-red', 236, 68, { w: 8, h: 4 }), prop('crate', 40, 172, { w: 14, h: 6 }));
  for (const x of [48, 128, 208]) b.add(hidden(x, 60, { light: { dx: 0, dy: -4, radius: 52, color: WARM, kind: 'lamp' } }));
  b.npcs.push({ kind: 'cat', x: 160, y: 156, wander: 18 });

  b.triggers.push({
    id: 'barista',
    zone: { x: 76, y: 102, w: 104, h: 26 },
    prompt: 'Бариста: проект о кофе',
    actionLabel: 'Поговорить',
    action: { type: 'talk', talkId: 'barista' },
  });
  b.triggers.push({
    id: 'globe',
    zone: { x: 192, y: 76, w: 44, h: 32 },
    prompt: 'Кофейный глобус',
    actionLabel: 'Смотреть',
    action: { type: 'projects', buildingId: 'cafe' },
  });
  b.triggers.push({
    id: 'cafe-guest',
    zone: { x: 18, y: 122, w: 64, h: 28 },
    prompt: 'Гостья за столиком',
    actionLabel: 'Поговорить',
    action: { type: 'talk', talkId: 'guest' },
  });
  b.triggers.push({
    id: 'cafe-exit',
    zone: { x: 96, y: 152, w: 64, h: 40 },
    enter: { x: 112, y: 182, w: 32, h: 12 },
    prompt: 'Выход на площадь',
    actionLabel: 'Выйти',
    action: { type: 'door', target: 'Village', spawn: 'cafe', arriveDoor: 'cafe-door' },
  });
  b.spawns.entrance = { x: 128, y: 166 };
  return b.build('Cafe', 'Кофейня', 0.45);
}

// ---------------------------------------------------------------- арена

export function buildArena(): MapDef {
  const W = 26;
  const H = 20;
  const b = new MapBuilder(W, H);
  b.paint('sand', 4, 4, 21, 16);
  b.paint('path', 12, 18, 13, 19);
  b.spawns.entry = { x: px(13), y: px(13) };
  b.spawns.slime = { x: px(13), y: px(8) };
  forest(b, { x0: 12, x1: 13, side: 'bottom' });

  // ограда ринга с проходом снизу
  for (let x = 3; x <= 22; x++) {
    b.add({ key: 'props/fence-h', x: px(x) + 8, y: px(4) - 2, body: { w: 16, h: 4 } });
    if (x !== 12 && x !== 13) b.add({ key: 'props/fence-h', x: px(x) + 8, y: px(17) + 2, body: { w: 16, h: 4 } });
  }
  for (let y = 4; y <= 16; y++) {
    b.add({ key: 'props/fence-v', x: px(3) + 8, y: px(y) + 16, body: { w: 4, h: 16 } });
    b.add({ key: 'props/fence-v', x: px(22) + 8, y: px(y) + 16, body: { w: 4, h: 16 } });
  }
  b.add({ key: 'buildings/arena-gate', x: px(13), y: px(17) + 12 },
    hidden(px(13), px(17) + 12, { body: { w: 8, h: 6, dx: -21 } }),
    hidden(px(13), px(17) + 12, { body: { w: 8, h: 6, dx: 21 } }));

  // манекены-пугала, огни и мелочи вокруг
  b.add(prop('scarecrow', px(6), px(6) + 8, { w: 8, h: 6 }), prop('scarecrow', px(20), px(6) + 8, { w: 8, h: 6 }));
  b.add(lamp(px(2) + 8, px(4)), lamp(px(23) + 8, px(4)), lamp(px(2) + 8, px(17)), lamp(px(23) + 8, px(17)));
  b.add(campfire(px(9), px(18) + 10), campfire(px(17), px(18) + 10));
  b.add(prop('barrel', px(5), px(18) + 4, { w: 12, h: 6 }), prop('crate', px(21), px(18) + 4, { w: 14, h: 6 }), prop('hay-bale', px(24), px(10), { w: 20, h: 6 }));
  b.labels.push({ text: 'ТРЕНИРОВОЧНАЯ АРЕНА', x: px(13), y: 30, tone: 'stone' });

  b.triggers.push({
    id: 'arena-exit',
    zone: { x: px(11), y: px(17) + 4, w: px(4), h: px(3) - 4 },
    enter: { x: px(12), y: px(19) + 2, w: px(2), h: 14 },
    prompt: 'Тропа в деревню',
    actionLabel: 'Уйти',
    action: { type: 'door', target: 'Village', spawn: 'arena' },
  });
  scatter(b, 0.8);
  return b.build('Arena', 'Арена · тренировка');
}
