import { test, expect, noErrors, GL_ARGS } from './helpers';
import { ORIGINS } from '../src/coffee/origins';
import { PLACES, panorama } from '../src/coffee/places';

test.use({ launchOptions: { args: GL_ARGS } });

test.describe('Поездка на плантацию', () => {
  // панорамы живут у Google: в тестах отвечаем за него пустой страницей
  test.beforeEach(async ({ page }) => {
    await page.route('https://maps.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>panorama</p>' }));
  });

  test('у каждой страны есть место, панорама открывается с карточки, Escape и «Назад» возвращают к глобусу', async ({ page, errors }) => {
    test.setTimeout(120_000);
    expect(Object.keys(PLACES).sort()).toEqual(ORIGINS.map((o) => o.id).sort());
    await page.goto('/?lite#coffee');
    await expect(page.locator('iframe')).toHaveCount(0);
    const countries = page.getByRole('group', { name: 'Страны' });
    const visit = page.getByTestId('visit');
    for (const origin of ORIGINS) {
      await countries.getByRole('button', { name: origin.name, exact: true }).click();
      await page.getByRole('button', { name: /Побывать там/ }).click();
      await expect(visit.getByRole('heading', { name: origin.name })).toBeVisible();
      await expect(visit.locator('iframe')).toHaveAttribute('src', panorama(PLACES[origin.id]!));
      await expect(visit).toContainText(PLACES[origin.id]!.where);
      expect(page.url()).toContain(`#coffee/${origin.id}`);
      if (origin.id === 'kenya') await page.goBack();
      else if (origin.id === 'rwanda') await page.keyboard.press('Escape');
      else await visit.getByRole('button', { name: 'К глобусу' }).click();
      await expect(visit).toHaveCount(0);
      expect(page.url()).toMatch(/#coffee$/);
      await expect(page.getByTestId('coffee-lot')).toContainText(origin.name);
    }
    noErrors(errors);
  });

  for (const [name, width, height] of [['компьютер', 1280, 720], ['телефон', 390, 760]] as const) {
    test(`${name}: по прямой ссылке ходим, собираем на чашку и приходим к рецепту`, async ({ page, errors }) => {
      test.setTimeout(240_000);
      await page.setViewportSize({ width, height });
      await page.goto('/?lite#coffee/colombia');
      const visit = page.getByTestId('visit');
      await expect(visit.getByRole('heading', { name: 'Колумбия' })).toBeVisible();
      await visit.getByRole('button', { name: 'Собрать кофе' }).click();
      const farm = page.getByTestId('farm');
      await expect(farm).toHaveClass(/is-ready/, { timeout: 90_000 });
      const picked = async () => Number(await farm.getAttribute('data-picked'));
      const canvas = farm.locator('canvas');
      await canvas.focus();
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1500);
      await page.keyboard.up('KeyW');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      // переключение на панораму и обратно не трогает корзину
      const pick = farm.getByRole('button', { name: 'Сорвать' });
      await expect.poll(async () => { await pick.click(); return picked(); }, { timeout: 60_000, intervals: [900] }).toBeGreaterThan(0);
      const before = await picked();
      await visit.getByRole('button', { name: 'Осмотреться' }).click();
      await expect(farm).toBeHidden();
      await visit.getByRole('button', { name: 'Собрать кофе' }).click();
      expect(await picked()).toBeGreaterThanOrEqual(before);
      const cook = farm.getByRole('button', { name: 'Как сварить' });
      await expect.poll(async () => {
        if (await cook.isVisible()) return true;
        await pick.click({ timeout: 2000 }).catch(() => undefined);
        return false;
      }, { timeout: 150_000, intervals: [500] }).toBe(true);
      await cook.click();
      await expect(visit).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Кофе дома' })).toBeFocused();
      await expect(page.getByRole('heading', { name: 'Кофе дома' })).toBeInViewport();
      await expect(page.getByTestId('coffee-lot')).toContainText('Колумбия');
      noErrors(errors);
    });
  }

  test('телефон с сенсором: стик ведёт, «Сорвать» собирает, ничего не перекрыто', async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto('/?lite#coffee/hawaii');
    await page.getByRole('button', { name: 'Собрать кофе' }).tap();
    const farm = page.getByTestId('farm');
    await expect(farm).toHaveClass(/is-ready/, { timeout: 90_000 });
    const stick = (await page.getByTestId('farm-stick').boundingBox())!;
    const pick = farm.getByRole('button', { name: 'Сорвать' });
    const button = (await pick.boundingBox())!;
    const field = (await farm.boundingBox())!;
    expect(button.x).toBeGreaterThan(stick.x + stick.width);
    expect(button.y).toBeGreaterThan(field.y + field.height / 2);
    expect(stick.y + stick.height).toBeLessThanOrEqual(field.y + field.height);
    const cdp = await context.newCDPSession(page);
    const [x, y] = [stick.x + stick.width / 2, stick.y + stick.height / 2];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 40 }] });
    await expect(page.locator('.farm__stick i')).toHaveClass(/is-held/);
    await page.waitForTimeout(1500);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.farm__stick i')).not.toHaveClass(/is-held/);
    await expect.poll(async () => { await pick.tap(); return Number(await farm.getAttribute('data-picked')); }, { timeout: 60_000, intervals: [900] }).toBeGreaterThan(0);
    await context.close();
  });
});
