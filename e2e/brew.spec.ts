import { test, expect, noErrors } from './helpers';

/** Отпечаток кадра: по нему видно, что сцена движется или стоит. */
const frame = (el: HTMLCanvasElement) => {
  const d = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
  let h = 0;
  for (let i = 0; i < d.length; i += 404) h = (h * 31 + d[i]!) | 0;
  return h;
};

test.describe('Кофе дома: сцена заваривания', () => {
  for (const [method, last] of [['Воронка', /Снимите воронку/], ['Френч-пресс', /опустите поршень/], ['В чашке', /Кофе готов/]] as const) {
    test(`${method}: быстрый показ проходит все шаги и заканчивается`, async ({ page, errors }) => {
      test.setTimeout(90_000);
      await page.goto('/?lite#coffee');
      await page.getByRole('button', { name: method, exact: true }).click();
      const canvas = page.getByTestId('brew-scene');
      await canvas.scrollIntoViewIfNeeded();
      const first = await canvas.evaluate(frame);
      await expect.poll(() => canvas.evaluate(frame)).not.toBe(first);
      const steps = page.locator('.brew ol li');
      await page.getByRole('button', { name: 'Показать за 20 секунд' }).click();
      for (let i = 0; i < (await steps.count()); i++) await expect(steps.nth(i)).toHaveAttribute('aria-current', 'step', { timeout: 25_000 });
      await expect(steps.last()).toHaveText(last);
      await expect(page.getByRole('timer')).toHaveText('0:00');
      await expect(page.getByRole('button', { name: 'Начать заваривание' })).toBeVisible();
      noErrors(errors);
    });
  }

  test('настоящий таймер: старт, пауза, продолжение, сброс, вода', async ({ page, errors }) => {
    await page.goto('/?lite#coffee');
    const timer = page.getByRole('timer');
    await expect(timer).toHaveText('3:00');
    await page.getByLabel('Вода в миллилитрах').fill('400');
    await expect(page.locator('.brew dl')).toContainText('25 г');
    await expect(page.locator('.brew ol')).toContainText('Долейте воду до 400 г');
    await page.getByRole('button', { name: 'Начать заваривание' }).click();
    await expect(timer).toHaveText('2:57', { timeout: 6000 });
    await page.getByRole('button', { name: 'Пауза' }).click();
    const held = await timer.innerText();
    await page.waitForTimeout(1500);
    await expect(timer).toHaveText(held);
    await page.getByRole('button', { name: 'Продолжить' }).click();
    await expect(timer).not.toHaveText(held);
    await page.getByRole('button', { name: 'Сбросить' }).click();
    await expect(timer).toHaveText('3:00');
    noErrors(errors);
  });

  test('что в кадре: у каждой вещи есть марка, цена и ссылка на магазин', async ({ page, errors }) => {
    await page.goto('/?lite#coffee');
    const gear = page.getByRole('region', { name: 'Что в кадре' });
    for (const [method, names] of [
      ['Воронка', ['Hario V60 VDR-02-T', 'Hario V60 Buono, 1 л', 'Timemore Black Mirror Basic 2']],
      ['Френч-пресс', ['Rondell RDS-1296, 600 мл']],
      ['В чашке', ['BAHE Двойные стенки, 350 мл, 2 шт.']],
    ] as const) {
      await page.getByRole('button', { name: method, exact: true }).click();
      for (const name of names) await expect(gear.getByRole('heading', { name })).toBeVisible();
      const cards = gear.getByRole('listitem');
      for (let i = 0; i < (await cards.count()); i++) {
        const card = cards.nth(i);
        await card.scrollIntoViewIfNeeded();
        await expect(card.locator('.gear-price')).toHaveText(/\d.*₸/);
        expect(await card.getByRole('link').getAttribute('href')).toMatch(/^https:\/\/(kaspi\.kz\/shop\/p|serikovcoffee\.kz|almaty\.coffee)\//);
        await expect.poll(() => card.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
      }
    }
    noErrors(errors);
  });

  test('зерно в карточке то же, что выбрано на глобусе', async ({ page, errors }) => {
    await page.goto('/?lite#coffee');
    const bean = page.locator('.gear-beans h3');
    const before = await bean.innerText();
    await page.getByRole('group', { name: 'Страны' }).getByRole('button').nth(2).click();
    await expect(bean).not.toHaveText(before);
    noErrors(errors);
  });

  test('в стакан 350 мл нельзя налить больше 300 мл', async ({ page }) => {
    await page.goto('/?lite#coffee');
    const water = page.getByLabel('Вода в миллилитрах');
    await water.fill('500');
    await page.getByRole('button', { name: 'В чашке', exact: true }).click();
    await expect(water).toHaveValue('300');
    await page.getByRole('button', { name: 'Воронка', exact: true }).click();
    await expect(water).toHaveValue('500');
  });

  test('reduced motion: сцена стоит, пока таймер не идёт', async ({ page, errors }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?lite#coffee');
    const canvas = page.getByTestId('brew-scene');
    await canvas.scrollIntoViewIfNeeded();
    // пока кадры догружаются, картинка уточняется
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    const first = await canvas.evaluate(frame);
    await page.waitForTimeout(800);
    expect(await canvas.evaluate(frame)).toBe(first);
    noErrors(errors);
  });

  for (const [width, height] of [[390, 844], [320, 568], [844, 390]] as const) {
    test(`экран ${width}×${height}: ничего не шире окна, сцена видна у таймера`, async ({ page, errors }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/?lite#coffee');
      await page.getByRole('button', { name: 'Начать заваривание' }).scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: 'Начать заваривание' })).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('brew-scene')).toBeInViewport({ ratio: 0.3 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      noErrors(errors);
    });
  }
});
