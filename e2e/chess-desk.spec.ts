import { test, expect, noErrors, SHOTS } from './helpers';
import type { Page, Locator } from '@playwright/test';
import path from 'node:path';

// WebGL на CPU: 3D-сцена стола с шахматами (как в landing.spec.ts)
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

/** В разработке «Сыграть в шахматы» ведёт на локальный тренер (chess-trainer, npm run dev). */
const CHESS_DEV = 'http://localhost:5190/';
const shot = (name: string) => path.join(SHOTS, name);
const stage = (page: Page) => page.getByTestId('desk-stage');
/** Вызов на 3D-мире стола (window.__desk есть в dev-сборке). */
const desk = <T,>(page: Page, fn: (d: any) => T) => page.evaluate(`(${fn.toString()})(window.__desk)`) as Promise<T>;
/** Ошибки самого портфолио: консоль страницы тренера (его API в dev может отвечать 502) не считаем. */
const own = (errors: string[]) => errors.filter((e) => !e.includes('localhost:5190'));

let trainerUp = false;
test.beforeAll(async () => {
  trainerUp = await fetch(CHESS_DEV).then((r) => r.ok, () => false);
});

/**
 * Переход на тренер придерживаем, пока тест не проверит страницу в момент ухода (ход сыгран один раз).
 * Если тренер не запущен, вместо него отдаём заглушку с тем же заголовком.
 */
async function holdTrainer(page: Page) {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let requests = 0;
  await page.route(`${CHESS_DEV}**`, async (route) => {
    if (!route.request().isNavigationRequest()) return route.continue();
    requests++;
    await held;
    if (trainerUp) await route.continue();
    else await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>Шахматные дебюты</h1>' });
  });
  return { release, requests: () => requests };
}

/**
 * Пока страница ждёт перехода на тренер, evaluate в ней не выполняется. Поэтому в момент ухода
 * страница сама записывает в sessionStorage (у лендинга он переживает переход и «Назад»):
 * сколько раз сыграна пешка и сколько прошло от нажатия до ухода.
 */
async function recordLeave(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    sessionStorage.removeItem('chessLeave');
    let t0 = 0;
    const btn = document.querySelector('[data-testid="desk-chess"]')!;
    const mark = () => (t0 ||= performance.now());
    btn.addEventListener('pointerdown', mark, { capture: true });
    btn.addEventListener('click', mark, { capture: true });
    btn.addEventListener('keydown', mark, { capture: true });
    addEventListener('pagehide', () =>
      sessionStorage.setItem('chessLeave', JSON.stringify({ pawnMoves: w.__desk?.pawnMoves ?? null, ms: Math.round(performance.now() - t0) })),
    );
  });
}
const leave = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('chessLeave') ?? 'null')) as Promise<{ pawnMoves: number; ms: number } | null>;

/** Кнопка лежит в сцене, не на доске и не на других кнопках и тексте. */
async function expectBesideBoard(page: Page, play: Locator, others: Locator[]) {
  const b = (await play.boundingBox())!;
  const s = (await stage(page).boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(s.x);
  expect(b.x + b.width).toBeLessThanOrEqual(s.x + s.width);
  const board = await desk(page, (d) => d.chessRect());
  const rel = { x: b.x - s.x, y: b.y - s.y, w: b.width, h: b.height };
  const hit = (a: typeof rel, o: { x: number; y: number; w: number; h: number }) =>
    a.x < o.x + o.w && a.x + a.w > o.x && a.y < o.y + o.h && a.y + a.h > o.y;
  expect(hit(rel, board)).toBe(false);
  for (const o of others) {
    if (!(await o.isVisible())) continue;
    const r = (await o.boundingBox())!;
    expect(hit(rel, { x: r.x - s.x, y: r.y - s.y, w: r.width, h: r.height })).toBe(false);
  }
}

test.describe('«Сыграть в шахматы» на столе', () => {
  test('3D: кнопка видна сзади; подлёт, один ход пешки, тренер в этой вкладке; «Назад» и повтор', async ({ page, errors }) => {
    test.setTimeout(240_000);
    await page.goto('/');
    await expect(stage(page)).toHaveClass(/stage--loaded/, { timeout: 60_000 });
    const play = page.getByTestId('desk-chess');
    // видна сразу, в заднем ракурсе, рядом с доской; это ссылка на тренер в этой же вкладке
    await expect(play).toBeVisible();
    await expect(play).toHaveAccessibleName('Сыграть в шахматы');
    await expect(play).toHaveAttribute('href', CHESS_DEV);
    expect(await play.getAttribute('target')).toBeNull();
    await expect(play).not.toHaveClass(/stage__play--docked/);
    await expectBesideBoard(page, play, [
      page.getByRole('button', { name: 'Открыть ноутбук' }),
      page.getByRole('link', { name: 'Смотреть проекты' }),
      page.getByRole('button', { name: 'Войти в деревню' }),
      page.getByRole('heading', { level: 1 }),
      page.locator('.hero__lede'),
    ]);
    await page.screenshot({ path: shot('desk-chess-back.png') });

    // доска стоит на столе и не задевает ноутбук
    const fit = await desk(page, (d) => {
      let laptop: any = null;
      d.scene.traverse((o: any) => {
        if (o.name === 'Base' && !laptop) {
          laptop = o;
          while (laptop.parent && laptop.parent !== d.scene) laptop = laptop.parent;
        }
      });
      const set = d.scene.children.find((o: any) => o.children?.some((c: any) => c.isInstancedMesh));
      const g = set.children.find((c: any) => c.geometry).geometry;
      g.computeBoundingBox();
      const Box3 = g.boundingBox.constructor;
      const frame = set.children
        .filter((c: any) => c.isMesh && !c.isInstancedMesh && c.geometry.parameters?.depth > 0)
        .sort((a: any, b: any) => b.geometry.parameters.width - a.geometry.parameters.width)[0];
      const lb = new Box3().setFromObject(laptop);
      const cb = new Box3().setFromObject(frame);
      return { apart: cb.min.x > lb.max.x || cb.max.z < lb.min.z, bottom: cb.min.y, width: cb.max.x - cb.min.x };
    });
    expect(fit.apart).toBe(true);
    expect(fit.bottom).toBeCloseTo(0.75, 3);

    const trainer = await holdTrainer(page);
    expect(await desk(page, (d) => d.pawnMoves)).toBe(0);
    await recordLeave(page);
    await play.click();
    await expect(stage(page)).toHaveAttribute('data-view', 'chess');
    // повторное нажатие во время подлёта ничего не запускает
    await play.click({ force: true, noWaitAfter: true });
    await page.keyboard.press('Enter');
    // камера у доски, пешка сделала ровно один ход, переход на тренер — один
    await expect.poll(() => trainer.requests(), { timeout: 60_000 }).toBe(1);
    await page.waitForTimeout(500);
    expect(trainer.requests()).toBe(1);
    trainer.release();
    await page.waitForURL(CHESS_DEV);
    await expect(page.getByRole('heading', { name: 'Шахматные дебюты' })).toBeVisible({ timeout: 30_000 });

    // «Назад» — снова рабочий стол, пешка на e2, ход можно сыграть ещё раз
    await page.unroute(`${CHESS_DEV}**`);
    await page.goBack();
    await expect(stage(page)).toHaveAttribute('data-view', 'back', { timeout: 60_000 });
    expect((await leave(page))?.pawnMoves).toBe(1);
    await expect(play).toBeVisible({ timeout: 60_000 });
    const again = await holdTrainer(page);
    const before = await desk(page, (d) => d.pawnMoves);
    await recordLeave(page);
    await play.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => again.requests(), { timeout: 60_000 }).toBe(1);
    again.release();
    await page.waitForURL(CHESS_DEV);
    await page.goBack();
    await expect(stage(page)).toBeVisible({ timeout: 60_000 });
    expect((await leave(page))?.pawnMoves).toBe(before + 1);
    noErrors(own(errors));
  });

  test('3D: после облёта кнопка рядом с доской, Tab и Enter открывают тренер', async ({ page, errors }) => {
    test.setTimeout(240_000);
    await page.goto('/');
    await expect(stage(page)).toHaveClass(/stage--loaded/, { timeout: 60_000 });
    await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
    await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 60_000 });
    const play = page.getByTestId('desk-chess');
    await expect(play).toBeVisible();
    const cta = page.getByRole('button', { name: /Открыть сайт/ });
    await expectBesideBoard(page, play, [cta, page.getByRole('button', { name: 'Вид сзади' }), page.locator('.hero__note')]);
    // экран ноутбука кнопка тоже не закрывает
    const screen = await desk(page, (d) => d.screenRect());
    const b = (await play.boundingBox())!;
    const s = (await stage(page).boundingBox())!;
    expect(b.x - s.x >= screen.x + screen.w || b.y - s.y >= screen.y + screen.h).toBe(true);
    await page.screenshot({ path: shot('desk-chess-front.png') });

    const trainer = await holdTrainer(page);
    await recordLeave(page);
    await expect(cta).toBeFocused();
    // по порядку Tab кнопка шахмат идёт после «Открыть сайт»
    for (let i = 0; i < 6 && !(await play.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await expect(play).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(stage(page)).toHaveAttribute('data-view', 'chess');
    await expect.poll(() => trainer.requests(), { timeout: 60_000 }).toBe(1);
    trainer.release();
    await page.waitForURL(CHESS_DEV);
    await page.goBack();
    await expect(stage(page)).toBeVisible({ timeout: 60_000 });
    expect((await leave(page))?.pawnMoves).toBe(1);
    noErrors(own(errors));
  });

  test('reduced motion: без подлёта, тренер открывается сразу', async ({ page, errors }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(stage(page)).toHaveClass(/stage--loaded/, { timeout: 60_000 });
    const play = page.getByTestId('desk-chess');
    await expect(play).toBeVisible();
    (await holdTrainer(page)).release();
    await recordLeave(page);
    await play.click();
    await page.waitForURL(CHESS_DEV, { waitUntil: 'commit', timeout: 30_000 });
    await page.goBack();
    await expect(stage(page)).toBeVisible({ timeout: 60_000 });
    // без подлёта (1,2 с) и хода пешки: страница ушла почти сразу после нажатия
    const left = (await leave(page))!;
    expect(left.pawnMoves).toBe(0);
    expect(left.ms).toBeLessThan(800);
    noErrors(own(errors));
  });

  test.describe('узкий экран 320×560', () => {
    test.use({ viewport: { width: 320, height: 560 }, isMobile: true, hasTouch: true });
    test('кнопка доступна: рядом с доской или в строке под сценой, касание открывает тренер', async ({ page, errors }) => {
      test.setTimeout(240_000);
      await page.goto('/');
      await expect(stage(page)).toHaveClass(/stage--loaded/, { timeout: 60_000 });
      const play = page.getByTestId('desk-chess');
      // кнопка может переехать под сцену после первого кадра (элемент пересоздаётся): ждём её на месте
      await stage(page).scrollIntoViewIfNeeded();
      await expect(play).toBeVisible();
      await page.waitForTimeout(500);
      await play.scrollIntoViewIfNeeded();
      const b = (await play.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(320);
      expect(b.height).toBeGreaterThanOrEqual(44);
      const sw = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(sw[0]).toBeLessThanOrEqual(sw[1]!);
      if (await play.evaluate((el) => el.classList.contains('stage__play--docked'))) {
        const s = (await stage(page).boundingBox())!;
        expect(b.y).toBeGreaterThanOrEqual(s.y + s.height);
      }
      await page.screenshot({ path: shot('desk-chess-narrow.png') });
      const trainer = await holdTrainer(page);
      await play.tap();
      await expect.poll(() => trainer.requests(), { timeout: 60_000 }).toBe(1);
      trainer.release();
      await page.waitForURL(CHESS_DEV);
      noErrors(own(errors));
    });
  });
});
