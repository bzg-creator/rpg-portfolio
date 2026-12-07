import { test, expect, waitScene, noErrors, SHOTS } from './helpers';
import { chromium, type Page } from '@playwright/test';
import path from 'node:path';

const shot = (name: string) => path.join(SHOTS, name);
const stage = (page: Page) => page.getByTestId('desk-stage');
const toggle = (page: Page) => page.getByRole('button', { name: 'Облегчённый режим' });

async function openLite(page: Page, url = '/?lite') {
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(stage(page)).toHaveAttribute('data-mode', 'lite');
  await expect(stage(page)).toHaveAttribute('data-view', 'back');
}

async function expectFrontFocused(page: Page) {
  await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 10_000 });
  const cta = page.getByRole('button', { name: /Открыть сайт/ });
  await expect(cta).toBeVisible();
  await expect(cta).toBeFocused();
}

/** «Вид сзади» с клавиатуры (focus + Enter): во время облёта кнопка выключена и скрыта, повторный клик ничего не меняет. */
async function goBackView(page: Page) {
  const back = page.locator('.hero__back');
  await expect(back).toBeVisible();
  await expect(back).toBeEnabled();
  await back.focus();
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-view', 'returning');
  await expect(back).toBeDisabled();
  await expect(back).toBeHidden();
  await page.evaluate(() => (document.querySelector('.hero__back') as HTMLButtonElement).click());
  await expect(stage(page)).toHaveAttribute('data-view', 'returning', { timeout: 500 });
  await expect(stage(page)).toHaveAttribute('data-view', 'back', { timeout: 8_000 });
  const hint = page.getByRole('button', { name: 'Открыть ноутбук' });
  await expect(hint).toBeVisible();
  await expect(hint).toBeFocused();
}

async function expectSpawn(page: Page) {
  const hero = await page.evaluate(() => {
    const p = (window as any).__portfolio.scene.player;
    return { x: p.x as number, y: p.y as number };
  });
  expect(Math.abs(hero.x - 320)).toBeLessThan(2);
  expect(Math.abs(hero.y - 264)).toBeLessThan(2);
}

test.describe('Облегчённый режим лендинга', () => {
  test('?lite на десктопе: без three.js, back → front → игра, «Назад» к front', async ({ page, errors }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1440, height: 900 });
    const heavy: string[] = [];
    page.on('request', (r) => {
      if (/DeskStage|three/i.test(r.url())) heavy.push(r.url());
    });
    await openLite(page);
    await expect(page.getByRole('link', { name: 'Смотреть проекты' })).toBeVisible();
    await page.screenshot({ path: shot('lite-desktop.png') });

    await page.getByRole('link', { name: 'Смотреть проекты' }).click();
    await expect(page.locator('#projects')).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));

    await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
    const tClick = Date.now();
    await expect(stage(page)).toHaveAttribute('data-view', 'turning');
    // плавная смена длится ~4 с: через 2 с всё ещё идёт, кнопки входа нет
    await page.waitForTimeout(Math.max(0, 2_000 - (Date.now() - tClick)));
    await expect(stage(page)).toHaveAttribute('data-view', 'turning', { timeout: 500 });
    await expect(page.getByRole('button', { name: /Открыть сайт/ })).toBeHidden();
    await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 6_000 });
    expect(Date.now() - tClick).toBeLessThan(6_000 + 500);
    const cta = page.getByRole('button', { name: /Открыть сайт/ });
    await expect(cta).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot('lite-front.png') });

    await cta.click();
    await expect(page).toHaveURL(/#\/play$/, { timeout: 10_000 });
    await waitScene(page, 'Village');
    await expect(page.getByTestId('portal')).toHaveCount(0, { timeout: 15_000 });
    await expectSpawn(page);

    await page.goBack();
    await expect(stage(page)).toHaveAttribute('data-view', 'front');

    // полный круг: «Вид сзади» с клавиатуры → «Открыть ноутбук» → «Открыть сайт» → «К рабочему столу»
    await goBackView(page);
    await page.keyboard.press('Enter');
    await expect(stage(page)).toHaveAttribute('data-view', 'turning');
    await expectFrontFocused(page);
    await page.getByRole('button', { name: /Открыть сайт/ }).click();
    await expect(page).toHaveURL(/#\/play$/, { timeout: 10_000 });
    await waitScene(page, 'Village');
    await page.getByRole('button', { name: 'К рабочему столу' }).click();
    await expect(page).not.toHaveURL(/#\/play/);
    await expectFrontFocused(page);

    // быстрый вход с первого экрана
    await page.goto('/?lite');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Войти в деревню' }).click();
    await expect(page).toHaveURL(/#\/play$/, { timeout: 30_000 });
    await waitScene(page, 'Village');
    // вход был с вида сзади: «К рабочему столу» всё равно ведёт к переднему ракурсу
    await page.getByRole('button', { name: 'К рабочему столу' }).click();
    await expectFrontFocused(page);

    // прямая ссылка на игру
    await page.goto('about:blank'); // иначе это переход по #hash без перезагрузки
    await page.goto('/?lite#/play');
    await waitScene(page, 'Village');
    await page.getByRole('button', { name: 'К рабочему столу' }).click();
    await expect(page).not.toHaveURL(/#\/play/);
    await expectFrontFocused(page);

    // логотип «Мой путь» возвращает в начало: первый экран и вид сзади
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.getByRole('link', { name: 'Мой путь, в начало' }).click();
    await expect(stage(page)).toHaveAttribute('data-view', 'returning');
    await expect(stage(page)).toHaveAttribute('data-view', 'back', { timeout: 8_000 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bekzhan’s Portfolio');

    expect(heavy, heavy.join('\n')).toEqual([]);
    noErrors(errors);
  });

  test('Save-Data: облегчённый режим по умолчанию, переключатель нажат', async ({ page, errors }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(stage(page)).toHaveAttribute('data-mode', 'lite');
    await expect(toggle(page)).toBeVisible();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    noErrors(errors);
  });

  // launchOptions в describe запрещены Playwright (новый воркер) — запускаем отдельный браузер с WebGL на CPU
  test('переключатель: включить, пережить перезагрузку, выключить (WebGL на CPU)', async ({ baseURL }) => {
    test.setTimeout(120_000);
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors: string[] = [];
    try {
      const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console.error: ${m.text()} @ ${m.location().url}`);
      });
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(stage(page)).toBeVisible({ timeout: 30_000 });
      await expect(toggle(page)).toBeVisible();
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');

      await toggle(page).click();
      await expect(stage(page)).toHaveAttribute('data-mode', 'lite');
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => localStorage.getItem('myroad:lite'))).toBe('1');

      await page.reload();
      await expect(stage(page)).toHaveAttribute('data-mode', 'lite');
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');

      await toggle(page).click();
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
      await expect(stage(page)).toBeVisible({ timeout: 30_000 });
      await expect(stage(page)).not.toHaveAttribute('data-mode', /.*/);
      expect(await page.evaluate(() => localStorage.getItem('myroad:lite'))).toBe('0');
      await context.close();
    } finally {
      await browser.close();
    }
    noErrors(errors);
  });

  test('reduced motion + ?lite: облёт играет и здесь, вход в игру', async ({ page, errors }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openLite(page);
    await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
    await expect(stage(page)).toHaveAttribute('data-view', 'turning');
    await page.waitForTimeout(1_500);
    await expect(stage(page)).toHaveAttribute('data-view', 'turning', { timeout: 500 });
    await expectFrontFocused(page);
    await page.getByRole('button', { name: /Открыть сайт/ }).click();
    await expect(page).toHaveURL(/#\/play$/, { timeout: 10_000 });
    await waitScene(page, 'Village');
    await expect(page.getByTestId('portal')).toHaveCount(0, { timeout: 15_000 });
    noErrors(errors);
  });

  test.describe('телефон 390×844', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('?lite: всё в экране, без горизонтальной прокрутки, вход касанием', async ({ page, errors }) => {
      test.setTimeout(90_000);
      await openLite(page);
      await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
      await expect(page.getByRole('link', { name: 'Смотреть проекты' })).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Войти в деревню' })).toBeInViewport();
      const copy = (await page.locator('.hero__copy').boundingBox())!;
      const st = (await stage(page).boundingBox())!;
      expect(copy.y + copy.height).toBeLessThanOrEqual(st.y + 1);
      const sw = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(sw[0]).toBeLessThanOrEqual(sw[1]);
      await page.screenshot({ path: shot('lite-mobile.png') });

      await stage(page).scrollIntoViewIfNeeded();
      await page.getByRole('button', { name: 'Открыть ноутбук' }).tap();
      await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 8_000 });
      await page.locator('.hero__back').tap();
      await expect(stage(page)).toHaveAttribute('data-view', 'returning');
      await expect(stage(page)).toHaveAttribute('data-view', 'back', { timeout: 8_000 });
      await page.getByRole('button', { name: 'Открыть ноутбук' }).tap();
      await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 8_000 });
      await page.getByRole('button', { name: /Открыть сайт/ }).tap();
      await expect(page).toHaveURL(/#\/play$/, { timeout: 30_000 });
      await waitScene(page, 'Village');
      await page.getByRole('button', { name: 'К рабочему столу' }).tap();
      await expect(page).not.toHaveURL(/#\/play/);
      await expectFrontFocused(page);
      noErrors(errors);
    });
  });

  for (const [label, url] of [
    ['по умолчанию', '/#/case/fintech'],
    ['с ?lite', '/?lite#/case/fintech'],
  ] as const) {
    test(`прямая ссылка на кейс открывает диалог сразу (${label})`, async ({ page, errors }) => {
      await page.goto(url);
      const dialog = page.locator('dialog.case-dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('heading', { name: 'FinTech Expense Analyser', level: 2 })).toBeVisible();
      noErrors(errors);
    });
  }
});
