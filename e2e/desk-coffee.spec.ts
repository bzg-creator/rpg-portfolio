import { test, expect, noErrors, GL_ARGS } from './helpers';

test.use({ launchOptions: { args: GL_ARGS } });

test('Кружка в 3D открывает кофе, возврат восстанавливает фокус и ракурс', async ({ page, errors }) => {
  test.setTimeout(180_000);
  await page.goto('/?full');
  const desk = page.getByTestId('desk-stage');
  const mug = page.getByTestId('desk-mug');
  const link = page.getByTestId('desk-coffee');
  await expect(desk).toHaveClass(/stage--loaded/, { timeout: 60_000 });
  await expect(link).toHaveAccessibleName('Открыть кофейню');
  await expect(mug).toBeVisible();
  await desk.evaluate((el) => {
    const camera = new MutationObserver(() => {
      if (el.getAttribute('data-view') === 'coffee') {
        sessionStorage.setItem('coffeeTransition', 'yes');
        camera.disconnect();
      }
    });
    camera.observe(el, { attributes: true, attributeFilter: ['data-view'] });
  });
  await mug.click({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Кофе дома' })).toBeVisible({ timeout: 60_000 });
  expect(await page.evaluate(() => sessionStorage.getItem('coffeeTransition'))).toBe('yes');
  await page.goBack();
  await expect(desk).toHaveAttribute('data-view', 'back');
  await expect(link).toBeFocused({ timeout: 60_000 });
  await expect(page.getByTestId('desk-chess')).toBeVisible();
  noErrors(errors);
});

test.describe('Мобильная сцена', () => {
  test.use({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

  test('Облегчённый режим открывает кофе с клавиатуры и касанием', async ({ page, errors }) => {
    await page.goto('/?lite');
    const link = page.getByTestId('desk-coffee');
    await expect(link).toBeVisible();
    await link.tap();
    await expect(page).toHaveURL(/#coffee$/);
    await page.getByRole('button', { name: /К рабочему столу/ }).click();
    await expect(link).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Кофе дома' })).toBeVisible();
    noErrors(errors);
  });
});
