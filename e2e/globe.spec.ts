import { test, expect, noErrors, GL_ARGS } from './helpers';
import { ORIGINS, distanceKm, SHOPS } from '../src/coffee/origins';

test.use({ launchOptions: { args: GL_ARGS } });

test.describe('Кофейный глобус', () => {
  test('каждая страна и каждый лот: карточка, фото, ссылка на магазин', async ({ page, errors }) => {
    test.setTimeout(120_000);
    await page.goto('/?lite#coffee');
    const card = page.getByTestId('coffee-lot');
    const countries = page.getByRole('group', { name: 'Страны' });
    for (const origin of ORIGINS) {
      await countries.getByRole('button', { name: origin.name, exact: true }).click();
      const tabs = card.getByRole('group').getByRole('button');
      expect(await tabs.count()).toBe(origin.lots.length > 1 ? origin.lots.length : 0);
      for (const [i, lot] of origin.lots.entries()) {
        if (origin.lots.length > 1) await tabs.nth(i).click();
        await expect(card.getByRole('heading', { name: lot.name, exact: true })).toBeVisible();
        await expect(card).toContainText(lot.price);
        await expect(card.getByRole('link', { name: /Заказать/ })).toHaveAttribute('href', lot.url);
        expect(new URL(lot.url).hostname).toBe(lot.shop === 'serikov' ? 'serikovcoffee.kz' : 'almaty.coffee');
      }
      const photo = card.locator('img');
      if (await photo.count()) await expect.poll(() => photo.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(840);
    }
    expect(Math.round(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 90 }))).toBe(10008);
    expect(distanceKm(ORIGINS[0]!.lots[0]!, SHOPS.serikov)).toBeGreaterThan(5000);
    noErrors(errors);
  });

  test('3D: нажатие на метку выбирает страну, глобус крутится мышью, рецепт под рукой', async ({ page, errors }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?full#coffee');
    await expect(page.getByTestId('coffee-globe')).toHaveClass(/is-ready/, { timeout: 60_000 });
    const label = (name: string) => page.locator('.origins__labels span', { hasText: name });
    const settle = async (name: string) => {
      let last = '';
      await expect.poll(async () => {
        const now = (await label(name).getAttribute('style')) ?? '';
        const same = now === last && now.includes('opacity: 1');
        last = now;
        return same;
      }, { intervals: [400], timeout: 40_000 }).toBe(true);
    };
    await settle('Эфиопия');
    // метка стоит слева или справа от подписи: Кения подписана справа от точки
    const box = (await label('Кения').boundingBox())!;
    await page.mouse.click(box.x - 14, box.y + 13);
    await expect(page.getByTestId('coffee-lot')).toContainText('Кения');
    await settle('Кения');
    const before = (await label('Кения').boundingBox())!;
    await page.mouse.move(600, 640);
    await page.mouse.down();
    await page.mouse.move(700, 640, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await label('Кения').boundingBox())!.x - before.x).toBeGreaterThan(50);
    await expect(page.getByTestId('coffee-lot')).toContainText('Кения');
    await page.getByRole('button', { name: 'Как сварить' }).click();
    await expect(page.getByRole('heading', { name: 'Кофе дома' })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Кофе дома' })).toBeInViewport();
    noErrors(errors);
  });

  for (const [width, height] of [[390, 844], [320, 560], [1024, 768]] as const) {
    test(`экран ${width}×${height}: ничего не шире окна, карта и список работают`, async ({ page, errors }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/?lite#coffee');
      await expect(page.getByTestId('coffee-flat')).toBeVisible();
      await page.getByRole('group', { name: 'Страны' }).getByRole('button', { name: 'Мексика' }).click();
      await expect(page.getByTestId('coffee-lot')).toContainText('Чьяпас');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      noErrors(errors);
    });
  }
});
