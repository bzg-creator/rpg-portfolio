import path from 'node:path';
import { test, expect, openGame, waitScene, holdUntil, noErrors, SHOTS } from './helpers';
import type { Page } from '@playwright/test';

const shot = (name: string) => path.join(SHOTS, name);
const promptHas = (text: string) => `!!document.querySelector(".prompt")?.textContent?.includes(${JSON.stringify(text)})`;
const place = (page: Page, x: number, y: number) =>
  page.evaluate(([px, py]) => (window as any).__portfolio.scene.player.setPosition(px, py), [x, y]);
const goTo = async (page: Page, key: string, spawn: string) => {
  await page.evaluate(([k, s]) => (window as any).__portfolio.scene.goTo(k, s), [key, spawn]);
  await waitScene(page, key);
};

test.describe('Кофейня и разговоры', () => {
  test('дверь кофейни, бариста, карточка проекта и выход на площадь', async ({ page, errors }) => {
    await openGame(page, '?time=day');
    await place(page, 408, 212);
    await holdUntil(page, 'ArrowUp', `${promptHas('Кофейня')} || s.transitioning`);
    if (!(await page.evaluate(() => (window as any).__portfolio.scene.transitioning))) await page.keyboard.press('e');
    await waitScene(page, 'Cafe');
    await expect(page.locator('.brand__place')).toContainText('Кофейня');

    await holdUntil(page, 'ArrowUp', promptHas('Бариста'));
    await page.keyboard.press('e');
    const talk = page.getByTestId('talk');
    await expect(talk).toBeVisible();
    await expect(talk.locator('.talk__name')).toHaveText('Бариста');
    await expect(talk.getByRole('button', { name: 'Показать проект' })).toBeFocused();
    await page.waitForTimeout(1700); // текст допечатался
    await page.screenshot({ path: shot('cafe-barista.png') });

    // разговор держит героя на месте
    const y = await page.evaluate(() => (window as any).__portfolio.scene.player.y);
    await page.keyboard.press('3');
    await expect(talk).toContainText('29 стран и островов');
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(300);
    await page.keyboard.up('ArrowDown');
    expect(await page.evaluate(() => (window as any).__portfolio.scene.player.y)).toBeCloseTo(y, 0);

    await talk.getByRole('button', { name: 'Показать проект' }).click();
    const dialog = page.locator('dialog.case-dialog');
    await expect(dialog.getByRole('heading', { name: 'Кофейный глобус', level: 2 })).toBeVisible();
    await expect(page).toHaveURL(/#\/play\/case\/coffee$/);
    await expect(dialog.getByRole('link', { name: 'Открыть кофейню' })).toHaveAttribute('href', '#coffee');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await place(page, 128, 166);
    await holdUntil(page, 'ArrowDown', "s.scene.key !== 'Cafe' || s.transitioning");
    await waitScene(page, 'Village');
    expect(await page.evaluate(() => Math.abs((window as any).__portfolio.scene.player.x - 408))).toBeLessThan(12);
    noErrors(errors);
  });

  test('бариста отводит к глобусу, «Назад» возвращает в деревню', async ({ page, errors }) => {
    await openGame(page, '?time=day');
    await goTo(page, 'Cafe', 'entrance');
    await place(page, 128, 118);
    await expect(page.locator('.prompt')).toContainText('Бариста');
    await page.keyboard.press('e');
    await page.getByTestId('talk').getByRole('button', { name: 'Открыть глобус' }).click();
    await expect(page).toHaveURL(/#coffee$/);
    await expect(page.locator('.coffee-page, .origins').first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/#\/play$/);
    await expect(page.getByTestId('game-shell')).toBeVisible();
    await expect(page.getByTestId('talk')).toHaveCount(0);
    noErrors(errors);
  });

  test('клавиатура: стрелки, Enter, Esc; после прощания разговор сам не открывается', async ({ page, errors }) => {
    await openGame(page, '?time=day');
    await place(page, 344, 256);
    await expect(page.locator('.prompt')).toContainText('Старейшина');
    await page.keyboard.press('e');
    const talk = page.getByTestId('talk');
    await expect(talk.getByRole('button', { name: 'Куда зайти сначала?' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(talk).toContainText('AML Academy');
    await page.keyboard.press('ArrowUp'); // по кругу: «До встречи»
    await expect(talk.getByRole('button', { name: 'До встречи' })).toBeFocused();
    await page.keyboard.press('e');
    await expect(talk).toBeHidden();
    await page.waitForTimeout(500);
    await expect(talk).toBeHidden();
    await expect(page.locator('.prompt')).toContainText('Старейшина');
    await page.keyboard.press('e');
    await expect(talk).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(talk).toBeHidden();
    noErrors(errors);
  });

  test('соседка останавливается, поворачивается и идёт дальше', async ({ page, errors }) => {
    await openGame(page, '?time=day');
    const at = () => page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      const w = s.npcs.walkers.find((n: any) => n.def.kind === 'villager');
      return { x: w.sprite.x, y: w.sprite.y, anim: w.sprite.anims.currentAnim.key as string };
    });
    const w = await at();
    await place(page, w.x, w.y + 16);
    await expect(page.locator('.prompt')).toContainText('Соседка');
    await page.keyboard.press('e');
    const talk = page.getByTestId('talk');
    await expect(talk).toBeVisible();
    const still = await at();
    expect(still.anim).toMatch(/^villager-idle-/);
    await page.waitForTimeout(500);
    expect((await at()).x).toBeCloseTo(still.x, 1);
    await page.keyboard.press('Escape');
    await place(page, 320, 200);
    await expect.poll(async () => Math.abs((await at()).x - still.x), { timeout: 8_000 }).toBeGreaterThan(4);
    noErrors(errors);
  });

  test('у каждого жителя есть свой разговор, все ответы куда-то ведут', async ({ page }) => {
    await page.goto('/?lite');
    const broken = await page.evaluate(async () => {
      const { TALKS } = await import(/* @vite-ignore */ '/src/data/talks.ts' as string);
      const { PROJECTS } = await import(/* @vite-ignore */ '/src/data/projects.ts' as string);
      const maps = await import(/* @vite-ignore */ '/src/game/world/maps.ts' as string);
      const bad: string[] = [];
      for (const [id, talk] of Object.entries<any>(TALKS))
        for (const line of Object.values<any>(talk.lines))
          for (const r of line.replies) {
            if (r.to && !talk.lines[r.to]) bad.push(`${id}: ${r.to}`);
            if (r.do?.type === 'case' && !PROJECTS.some((p: any) => p.id === r.do.projectId)) bad.push(`${id}: ${r.do.projectId}`);
          }
      for (const build of ['buildVillage', 'buildBank', 'buildClub', 'buildCafe']) {
        const def = maps[build]();
        const ids = [...def.npcs.map((n: any) => n.talk), ...def.triggers.map((t: any) => t.action.talkId)].filter(Boolean);
        for (const id of ids) if (!(id in TALKS)) bad.push(`${build}: ${id}`);
      }
      return bad;
    });
    expect(broken).toEqual([]);
  });

  test.describe('телефон', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('касание: разговор целиком в экране, ответы не меньше 44 px', async ({ page, errors }) => {
      await openGame(page, '?time=night');
      await goTo(page, 'Cafe', 'entrance');
      await place(page, 40, 140);
      await expect(page.locator('.prompt')).toContainText('Гостья');
      await page.getByRole('button', { name: 'Действие: Поговорить' }).tap();
      const talk = page.getByTestId('talk');
      await expect(talk).toBeVisible();
      await page.waitForTimeout(1600);
      const box = (await talk.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.y + box.height).toBeLessThanOrEqual(844);
      for (const b of await talk.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: shot('mobile-cafe-talk.png') });
      await talk.getByRole('button', { name: 'До встречи' }).tap();
      await expect(talk).toBeHidden();
      noErrors(errors);
    });
  });
});
