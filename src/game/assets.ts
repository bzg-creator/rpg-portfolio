import Phaser from 'phaser';
import manifest from './asset-manifest.json';

/** Ключ текстуры = путь в public/assets без расширения, например 'nature/tree-oak'. */
export type TextureKey = keyof typeof manifest;

interface Entry {
  url: string;
  fw?: number;
  fh?: number;
}

/** Загружает все текстуры из манифеста (его пишет scripts/build_assets.py). */
export function preloadAll(scene: Phaser.Scene): void {
  for (const [key, e] of Object.entries(manifest as Record<string, Entry>)) {
    if (e.fw && e.fh) scene.load.spritesheet(key, e.url, { frameWidth: e.fw, frameHeight: e.fh });
    else scene.load.image(key, e.url);
  }
}

export type Dir = 'down' | 'up' | 'left' | 'right';
export const DIRS: Dir[] = ['down', 'up', 'left', 'right'];

/** Персонажи StarterVillage: 6 колонок по 24×32, ряды по направлениям. */
const CHAR_COLS = 6;

function range(start: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => start + i);
}

function addAnim(scene: Phaser.Scene, key: string, texture: string, frames: number[], frameRate: number, repeat = -1): void {
  if (scene.anims.exists(key)) return;
  scene.anims.create({ key, frames: scene.anims.generateFrameNumbers(texture, { frames }), frameRate, repeat });
}

export function createAnimations(scene: Phaser.Scene): void {
  // Герой: на направление 3 ряда — ожидание (4), ходьба (6), атака (4)
  DIRS.forEach((d, i) => {
    const row = i * 3;
    addAnim(scene, `hero-idle-${d}`, 'characters/hero', range(row * CHAR_COLS, 4), 6);
    addAnim(scene, `hero-walk-${d}`, 'characters/hero', range((row + 1) * CHAR_COLS, 6), 10);
    addAnim(scene, `hero-attack-${d}`, 'characters/hero', range((row + 2) * CHAR_COLS, 4), 14, 0);
  });
  // Жители: 2 ряда на направление — ожидание (4), ходьба (6)
  for (const who of ['banker', 'villager', 'elder', 'coach', 'farmer', 'child', 'barista', 'guest', 'driver']) {
    DIRS.forEach((d, i) => {
      addAnim(scene, `${who}-idle-${d}`, `characters/${who}`, range(i * 2 * CHAR_COLS, 4), 5);
      addAnim(scene, `${who}-walk-${d}`, `characters/${who}`, range((i * 2 + 1) * CHAR_COLS, 6), 9);
    });
  }
  // Кошка (5 кадров) и курица (4 кадра): ряды idle-left, idle-right, walk-left, walk-right
  for (const [who, n] of [['cat', 5], ['chicken', 4]] as const) {
    ['idle-left', 'idle-right', 'walk-left', 'walk-right'].forEach((name, row) => {
      addAnim(scene, `${who}-${name}`, `characters/${who}`, range(row * n, n), name.startsWith('idle') ? 4 : 8);
    });
  }
  addAnim(scene, 'butterfly-blue', 'characters/butterflies', [0, 1], 8);
  addAnim(scene, 'butterfly-pink', 'characters/butterflies', [2, 3], 8);

  // Слизень (Tiny Tileset): 8 колонок, один ряд на тег из slime.json
  const SLIME_COLS = 8;
  const slimeTags: Array<[string, number]> = [['idle', 4], ['move', 6], ['attack', 6], ['attack2', 6], ['hurt', 3], ['death', 8]];
  const slimeDirs: Dir[] = ['down', 'up', 'right', 'left'];
  slimeTags.forEach(([tag, n], ti) => {
    slimeDirs.forEach((d, di) => {
      const row = ti * 4 + di;
      const fps = tag === 'idle' ? 6 : tag === 'attack' ? 10 : tag === 'death' ? 10 : 12;
      addAnim(scene, `slime-${tag}-${d}`, 'monsters/slime', range(row * SLIME_COLS, n), fps, tag === 'idle' || tag === 'move' ? -1 : 0);
    });
  });

  // Окружение
  addAnim(scene, 'lamp-lit', 'fx/lamp-post', [1, 2, 3, 4], 6);
  addAnim(scene, 'campfire-lit', 'fx/campfire', [1, 2, 3, 4, 5, 6], 10);
  addAnim(scene, 'torch-lit', 'fx/wall-torch', [1, 2, 3], 8);
  addAnim(scene, 'chimney-smoke', 'fx/chimney-smoke', range(0, 8), 8);
  addAnim(scene, 'steam', 'fx/steam', range(0, 4), 5);
  addAnim(scene, 'talk', 'fx/talk', range(0, 3), 4);
  addAnim(scene, 'globe-spin', 'props/globe', range(0, 16), 5);
  addAnim(scene, 'bank-door-open', 'buildings/bank-door', [0, 1, 2, 3], 16, 0);
  addAnim(scene, 'bank-door-close', 'buildings/bank-door', [3, 2, 1, 0], 14, 0);
  addAnim(scene, 'chest-open', 'props/chest-open', [0, 1, 2, 3], 10, 0);
  for (const [key, e] of Object.entries(manifest as Record<string, Entry>)) {
    if (key.startsWith('nature/') && e.fw) addAnim(scene, `${key}-sway`, key, [0, 1, 2, 3], key.includes('tree') ? 2 : 3);
  }
}
