import { test as base, expect, type Page } from '@playwright/test';
import path from 'node:path';

export const SHOTS = path.resolve(import.meta.dirname, '..', 'e2e-artifacts', 'screenshots');

/** Фикстура: собирает ошибки консоли и необработанные исключения страницы. */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console.error: ${m.text()} @ ${m.location().url}`);
      });
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      // отмена загрузки при закрытии страницы — не ошибка приложения
      page.on('requestfailed', (r) => {
        if (!/ERR_ABORTED|aborted/i.test(r.failure()?.errorText ?? '')) errors.push(`requestfailed: ${r.url()}`);
      });
      await use(errors);
    },
    { auto: true },
  ],
});
export { expect };

/** Деревня теперь живёт по адресу #/play (на корне — лендинг со столом). */
export async function openGame(page: Page, query = '') {
  await page.goto('/' + query + '#/play');
  await waitScene(page, 'Village');
}

/** Ждёт, пока активна сцена key, герой создан и сцена не в переходе. */
export async function waitScene(page: Page, key: 'Village' | 'Bank' | 'Club' | 'Arena') {
  await page.waitForFunction((k) => {
    const s = (window as any).__portfolio?.scene;
    return !!s && s.scene.key === k && s.scene.isActive() && !!s.player && s.transitioning === false;
  }, key);
}

export async function tile(page: Page) {
  return page.evaluate(() => {
    const p = (window as any).__portfolio.scene.player;
    return { x: Math.floor(p.x / 16), y: Math.floor(p.y / 16), px: p.x as number, py: p.y as number };
  });
}

/** Зажать клавишу, пока условие по сцене (s) и герою (p) не выполнится, затем отпустить. */
export async function holdUntil(page: Page, key: string, cond: string) {
  await page.keyboard.down(key);
  try {
    await page.waitForFunction(
      `(() => { const s = window.__portfolio.scene; const p = s.player; return ${cond}; })()`,
      undefined,
      { timeout: 10_000 },
    );
  } finally {
    await page.keyboard.up(key);
  }
}

/** Бить слизня, подставляя героя рядом, пока не появится диалог результата. */
export async function killSlime(page: Page) {
  await page.waitForFunction(() => (window as any).__portfolio.scene.slimeState !== 'waiting');
  for (let i = 0; i < 40; i++) {
    if (await page.getByRole('alertdialog').isVisible()) return;
    const hp = await page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      if (s.slimeHp > 0 && !s.ended && !s.player.attacking) {
        s.player.facing = 'up';
        s.player.setPosition(s.slime.x, s.slime.y + 15);
        s.player.setVelocity(0, 0);
      }
      return s.slimeHp as number;
    });
    if (hp <= 0) break;
    await page.keyboard.press('j');
    await page
      .waitForFunction(
        (b) => {
          const s = (window as any).__portfolio.scene;
          return s.slimeHp < b || s.ended;
        },
        hp,
        { timeout: 700 },
      )
      .catch(() => {});
  }
  await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 8_000 });
}

export function noErrors(errors: string[]) {
  expect(errors, errors.join('\n')).toEqual([]);
}

/** Аргументы браузера для 3D: SwiftShader по умолчанию, видеокарта с E2E_GPU=1. */
export const GL_ARGS = process.env.E2E_GPU
  ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
