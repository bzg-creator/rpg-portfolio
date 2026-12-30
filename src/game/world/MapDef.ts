import type { SceneKey } from '../EventBus';

export const TILE = 16;

/** Типы местности задаются в вершинах сетки — так StarterVillage подбирает переходные тайлы. */
export type Terrain = 'grass' | 'path' | 'dirt' | 'sand' | 'water';

/** Индексы тайлов ground_tileset (см. asset-packs/starter-village/tile_names.json). */
export const G = {
  GRASS: [0, 1, 2, 3],
  DIRT: [4, 5, 6, 7],
  COBBLE: [8, 9, 10],
  SAND: 11,
  /** База переходов «трава ↔ X»: индекс = база + 15 − маска углов. */
  WANG: { dirt: 16, path: 32, sand: 48 } as Record<'dirt' | 'path' | 'sand', number>,
  WALL: 74,
  WALL_ALT: 76,
  WALL_L: 73,
  WALL_R: 75,
  PLANKS: 81,
  PLANKS_H: 78,
} as const;

export interface Rect { x: number; y: number; w: number; h: number }

export interface LightDef {
  /** Смещение центра света от точки основания объекта. */
  dx: number;
  dy: number;
  radius: number;
  color: number;
  /** Окна светятся слабее и без мерцания. */
  kind: 'lamp' | 'fire' | 'window';
}

export interface ObjDef {
  id?: string;
  key: string;
  /** Точка основания (низ по центру) в пикселях — по ней сортируется глубина. */
  x: number;
  y: number;
  frame?: number;
  /** Зацикленная анимация (дым, флажки). */
  anim?: string;
  /** Покачивание растения (лист из 4 кадров). */
  sway?: boolean;
  /** Огонь, который горит только в темноте: кадр-погашен и анимация. */
  lit?: { off: number; anim: string };
  /** Тело для коллизий: прямоугольник у основания (центр по X + dx, низ = y + dy). */
  body?: { w: number; h: number; dx?: number; dy?: number };
  light?: LightDef;
  flipX?: boolean;
  /** Плоский объект на земле — всегда под персонажами. */
  flat?: boolean;
  /** Сдвиг глубины относительно основания. */
  depthBias?: number;
  /** Без спрайта: только тело для коллизий и/или источник света. */
  hidden?: boolean;
}

export type TriggerAction =
  | { type: 'door'; target: SceneKey; spawn: string; door?: string; arriveDoor?: string }
  | { type: 'projects'; buildingId?: string }
  /** Разговор: id из src/data/talks.ts. Если житель с таким talk есть на карте, он повернётся к герою. */
  | { type: 'talk'; talkId: string }
  | { type: 'info'; message: string };

export interface Trigger {
  id: string;
  /** Зона (в пикселях), где видна подсказка и работает «действие». */
  zone: Rect;
  /** Порог двери: если ноги героя заходят сюда — переход срабатывает сам. */
  enter?: Rect;
  prompt: string;
  actionLabel: string;
  action: TriggerAction;
}

export interface Label { text: string; x: number; y: number; tone: 'gold' | 'stone' | 'wood' }

export type NpcKind = 'villager' | 'elder' | 'banker' | 'coach' | 'farmer' | 'child' | 'barista' | 'guest' | 'driver' | 'cat' | 'chicken' | 'butterfly';

export interface NpcDef {
  kind: NpcKind;
  x: number;
  y: number;
  facing?: 'down' | 'up' | 'left' | 'right';
  /** Прогулка между точками (для жителей). */
  path?: Array<{ x: number; y: number }>;
  /** Случайное блуждание в радиусе (для животных). */
  wander?: number;
  variant?: 'blue' | 'pink';
  /** С жителем можно поговорить: id разговора. */
  talk?: string;
}

export interface MapDef {
  key: SceneKey;
  title: string;
  width: number;
  height: number;
  ground: number[][];
  /** Слой воды: базовый индекс тайла (кадр 0) или −1. */
  water: number[][];
  blocked: boolean[][];
  objects: ObjDef[];
  npcs: NpcDef[];
  labels: Label[];
  triggers: Trigger[];
  spawns: Record<string, { x: number; y: number }>;
  /** Доля ночного затемнения в помещении (1 — как на улице). */
  outdoor: number;
}

/** Детерминированный шум для разброса травы и цветов. */
export function hash(x: number, y: number): number {
  let n = x * 374761393 + y * 668265263;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function grid<V>(w: number, h: number, value: V): V[][] {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => value));
}

/** Сборка карты: местность в вершинах, объекты, триггеры. */
export class MapBuilder {
  readonly vertices: Terrain[][];
  readonly override: number[][];
  readonly blocked: boolean[][];
  readonly objects: ObjDef[] = [];
  readonly npcs: NpcDef[] = [];
  readonly labels: Label[] = [];
  readonly triggers: Trigger[] = [];
  readonly spawns: Record<string, { x: number; y: number }> = {};

  constructor(readonly width: number, readonly height: number) {
    this.vertices = grid(width + 1, height + 1, 'grass' as Terrain);
    this.override = grid(width, height, -1);
    this.blocked = grid(width, height, false);
  }

  /** Залить клетки [x0..x1]×[y0..y1] местностью (края получат переходные тайлы). */
  paint(t: Terrain, x0: number, y0: number, x1: number, y1: number): this {
    for (let y = y0; y <= y1 + 1; y++) {
      for (let x = x0; x <= x1 + 1; x++) {
        if (y >= 0 && x >= 0 && y <= this.height && x <= this.width) this.vertices[y]![x] = t;
      }
    }
    return this;
  }

  /** Явный тайл земли (для интерьеров). */
  tile(x: number, y: number, index: number, solid = false): this {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return this;
    this.override[y]![x] = index;
    if (solid) this.blocked[y]![x] = true;
    return this;
  }

  block(x0: number, y0: number, x1 = x0, y1 = y0, value = true): this {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.blocked[y]![x] = value;
      }
    }
    return this;
  }

  add(...objs: ObjDef[]): this {
    this.objects.push(...objs);
    return this;
  }

  isGrassCell(x: number, y: number): boolean {
    const v = this.vertices;
    return (
      this.override[y]![x] === -1 &&
      v[y]![x] === 'grass' && v[y]![x + 1] === 'grass' && v[y + 1]![x] === 'grass' && v[y + 1]![x + 1] === 'grass'
    );
  }

  build(key: SceneKey, title: string, outdoor = 1): MapDef {
    const ground = grid(this.width, this.height, 0);
    const water = grid(this.width, this.height, -1);
    const blocked = this.blocked.map((row) => [...row]);
    const v = this.vertices;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const n = hash(x, y);
        if (this.override[y]![x]! >= 0) {
          ground[y]![x] = this.override[y]![x]!;
          continue;
        }
        const c = [v[y]![x]!, v[y]![x + 1]!, v[y + 1]![x]!, v[y + 1]![x + 1]!]; // NW NE SW SE
        const bits = [8, 4, 2, 1];
        // вода — отдельный слой поверх травы
        if (c.includes('water')) {
          let land = 0;
          c.forEach((t, i) => (land |= t !== 'water' ? bits[i]! : 0));
          water[y]![x] = land === 0 ? 0 : 16 - land;
          if (c.filter((t) => t === 'water').length >= 2) blocked[y]![x] = true;
        }
        const special = c.filter((t) => t !== 'grass' && t !== 'water') as Array<'path' | 'dirt' | 'sand'>;
        if (special.length === 0) {
          ground[y]![x] = n < 0.03 ? G.GRASS[2] : n < 0.05 ? G.GRASS[3] : n < 0.35 ? G.GRASS[1] : G.GRASS[0];
          continue;
        }
        // преобладающий тип в клетке
        const kind = (['path', 'dirt', 'sand'] as const).reduce((best, k) =>
          special.filter((s) => s === k).length > special.filter((s) => s === best).length ? k : best,
        );
        let mask = 0;
        c.forEach((t, i) => (mask |= t === kind ? bits[i]! : 0));
        if (mask === 15) {
          ground[y]![x] =
            kind === 'path' ? G.COBBLE[Math.floor(n * 3)]! : kind === 'dirt' ? G.DIRT[Math.floor(n * 4)]! : G.SAND;
        } else {
          ground[y]![x] = G.WANG[kind] + 15 - mask;
        }
      }
    }
    return {
      key,
      title,
      width: this.width,
      height: this.height,
      ground,
      water,
      blocked,
      objects: this.objects,
      npcs: this.npcs,
      labels: this.labels,
      triggers: this.triggers,
      spawns: this.spawns,
      outdoor,
    };
  }
}
