import manifest from '../game/asset-manifest.json';

let started = false;

/** Код игры и Phaser. */
export const loadGame = () => import('./GameApp');

/**
 * Заранее скачивает код и картинки игры, не запуская её.
 * Запуск игры — долгая задача главного потока (0,5–0,8 с): если сделать его, пока посетитель
 * сидит перед экраном, нажатие «Открыть сайт» ждало бы его. Игра стартует, когда экран уже закрыл окно.
 */
export function preloadGame(): void {
  if (started) return;
  started = true;
  const base = import.meta.env.BASE_URL;
  const urls = Object.values(manifest as Record<string, { url: string }>).map((e) => `${base}${e.url}`);
  const run = () => {
    void loadGame().catch(() => undefined);
    urls.forEach((u) => void fetch(u, { priority: 'low' } as RequestInit).catch(() => undefined));
  };
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  // пиксельный шрифт табличек: Phaser ждёт его перед первой сценой
  void document.fonts.load('8px "Press Start 2P"', 'БАНК ABC').catch(() => undefined);
  if (idle) idle(run, { timeout: 1500 });
  else window.setTimeout(run, 200);
}
