/**
 * Файлы сцены стола (public/landing/desk, собирает scripts/desk3d/pack.py). Модуль без three.js: загрузка начинается
 * одновременно с кодом сцены, а не после него. Скачанное хранится до конца визита, повторный показ сцены сеть не трогает.
 */
const DIR = `${import.meta.env.BASE_URL}landing/desk/`;
export const DESK_FILES = [
  'desk.json', 'desk.glb', 'env.webp', 'wood.webp', 'wood-surface.webp', 'desk.webp',
  'laptop.webp', 'keys.webp', 'mug.webp', 'chess.webp', 'room.webp', 'props.webp',
] as const;
export type DeskFile = (typeof DESK_FILES)[number];

const loading = new Map<DeskFile, Promise<Blob>>();

export function deskFile(name: DeskFile): Promise<Blob> {
  let file = loading.get(name);
  if (!file) {
    file = fetch(DIR + name).then((r) => {
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return r.blob();
    });
    // следующая попытка загрузит заново
    file.catch(() => loading.delete(name));
    loading.set(name, file);
  }
  return file;
}

export function preloadDesk(): void {
  for (const name of DESK_FILES) void deskFile(name).catch(() => undefined);
}
