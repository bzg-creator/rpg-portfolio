import { test, expect, waitScene, noErrors } from './helpers';

// Браузер без WebGL: вместо 3D облегчённый режим (три снимка стола), проекты и игра всё равно доступны.
test.use({ launchOptions: { args: ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] } });

const stage = (page: import('@playwright/test').Page) => page.getByTestId('desk-stage');

test('облегчённый режим без WebGL: обход стола снимками, проекты и вход в игру', async ({ page, errors }) => {
  await page.goto('/');
  await expect(stage(page)).toHaveAttribute('data-mode', 'lite');
  await expect(stage(page)).toHaveAttribute('data-view', 'back');
  await expect(page.getByRole('img', { name: /Рабочий стол вечером/ })).toBeVisible();
  // без WebGL выбирать нечего: переключателя режима нет
  await expect(page.getByRole('button', { name: 'Облегчённый режим' })).toHaveCount(0);
  await page.getByRole('link', { name: /FinTech Expense Analyser/ }).first().click();
  await expect(page.locator('dialog.case-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
  await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 5_000 });
  await page.getByRole('button', { name: /Открыть сайт/ }).click();
  await expect(page).toHaveURL(/#\/play$/, { timeout: 10_000 });
  await waitScene(page, 'Village');
  // Phaser сам переходит на Canvas-рендер — ошибки WebGL в консоли здесь ожидаемы
  noErrors(errors.filter((e) => !/webgl|WebGL|GL_|context/i.test(e)));
});
