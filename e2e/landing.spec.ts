import { test, expect, waitScene, noErrors, SHOTS, GL_ARGS } from './helpers';
import type { Page } from '@playwright/test';
import path from 'node:path';

// WebGL на CPU — только для 3D-сцены лендинга (игре в headless хватает Canvas, так быстрее)
test.use({ launchOptions: { args: GL_ARGS } });

const shot = (name: string) => path.join(SHOTS, name);
const stage = (page: Page) => page.getByTestId('desk-stage');

async function openLanding(page: Page, query = '') {
  await page.goto('/' + query);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(stage(page)).toBeVisible({ timeout: 30_000 });
}

/** Модель ноутбука загружена — кнопки на сцене появляются только после этого. */
async function waitDesk(page: Page) {
  await expect(stage(page)).toHaveClass(/stage--loaded/, { timeout: 60_000 });
}

/** Запоминаем, каким слоем шёл вход: удержание кадра (freeze) или раскрытие (grow). */
async function watchPortal(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    w.__portalKind = null;
    new MutationObserver(() => {
      if (w.__portalKind) return;
      if (document.querySelector('.portal__freeze')) w.__portalKind = 'freeze';
      else if (document.querySelector('.portal__canvas')) w.__portalKind = 'grow';
    }).observe(document.body, { childList: true, subtree: true });
  });
}

/** Передний ракурс: «Открыть сайт» видна и в фокусе. */
async function expectFrontFocused(page: Page) {
  await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 60_000 });
  const cta = page.getByRole('button', { name: /Открыть сайт/ });
  await expect(cta).toBeVisible({ timeout: 60_000 });
  await expect(cta).toBeFocused();
}

/** «Вид сзади» с клавиатуры: фокус + Enter, во время облёта кнопка выключена и скрыта, повторный клик ничего не меняет. */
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
  // программный клик посреди облёта (кнопка выключена) ничего не запускает
  await page.evaluate(() => (document.querySelector('.hero__back') as HTMLButtonElement).click());
  await expect(stage(page)).toHaveAttribute('data-view', 'returning', { timeout: 500 });
  await expect(stage(page)).toHaveAttribute('data-view', 'back', { timeout: 60_000 });
  const hint = page.getByRole('button', { name: 'Открыть ноутбук' });
  await expect(hint).toBeVisible();
  await expect(hint).toBeFocused();
}

/** Читает видимый текст карточки кейса — чтобы сравнить два пути к нему. */
const caseText = (page: Page) => page.locator('dialog.case-dialog .project').innerText();

test.describe('Лендинг: стол → дисплей → деревня', () => {
  test('облёт камеры, вход через экран, ввод в Phaser, возврат к столу и «Назад»', async ({ page, errors }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openLanding(page);
    await waitDesk(page);
    await expect(stage(page)).toHaveAttribute('data-view', 'back');
    const hint = page.getByRole('button', { name: 'Открыть ноутбук' });
    await expect(hint).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: shot('landing-back.png') });

    // подсказка доступна с клавиатуры
    await hint.focus();
    // время облёта меряем внутри страницы: от нажатия до смены ракурса на «front» (без задержек самого теста)
    await page.evaluate(() => {
      const w = window as any;
      const el = document.querySelector('[data-testid="desk-stage"]')!;
      w.__orbit = { start: 0, front: 0 };
      document.addEventListener('keydown', () => (w.__orbit.start = performance.now()), { capture: true, once: true });
      new MutationObserver(() => {
        if (!w.__orbit.front && el.getAttribute('data-view') === 'front') w.__orbit.front = performance.now();
      }).observe(el, { attributes: true, attributeFilter: ['data-view'] });
    });
    await page.keyboard.press('Enter');
    const tClick = Date.now();
    await expect(stage(page)).toHaveAttribute('data-view', 'turning');
    // облёт длится 3,1 с: через 2 с всё ещё в движении и кнопки входа нет.
    // Проверка до скриншота: снимок WebGL на программном рендере сам идёт секунды.
    await page.waitForTimeout(Math.max(0, 2_000 - (Date.now() - tClick)));
    await expect(stage(page)).toHaveAttribute('data-view', 'turning', { timeout: 500 });
    await expect(page.getByRole('button', { name: /Открыть сайт/ })).toBeHidden();
    await page.screenshot({ path: shot('landing-orbit-mid.png'), timeout: 90_000 });
    await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 30_000 });
    // облёт не короче ~3,1 с (быстрый «телепорт» не вернётся). Сверху граница мягкая: на программном WebGL
    // долгие кадры (и снимки экрана) замедляют камеру. Точное время — scripts/measure-orbit.mjs на GPU.
    const orbitMs = await page.evaluate(() => (window as any).__orbit.front - (window as any).__orbit.start);
    expect(orbitMs).toBeGreaterThan(2_800);
    expect(orbitMs).toBeLessThan(25_000);
    const cta = page.getByRole('button', { name: /Открыть сайт/ });
    await expect(cta).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot('landing-front.png') });

    // камера подъезжает: экран закрывает окно, кадр держится, пока игра не встанет на площадь
    await watchPortal(page);
    await cta.click();
    await expect(page).toHaveURL(/#\/play$/, { timeout: 30_000 });
    await waitScene(page, 'Village');
    await expect(page.getByTestId('portal')).toHaveCount(0, { timeout: 15_000 });
    expect(await page.evaluate(() => (window as any).__portalKind)).toBe('freeze');
    // игра стоит ровно там, что было на экране ноутбука
    const hero = await page.evaluate(() => {
      const p = (window as any).__portfolio.scene.player;
      return { x: p.x, y: p.y };
    });
    expect(Math.hypot(hero.x - 320, hero.y - 264)).toBeLessThan(2);
    await expect(page.getByTestId('game-shell')).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: shot('landing-entered-village.png') });

    // ввод передан Phaser: стрелка двигает героя
    const y0 = await page.evaluate(() => (window as any).__portfolio.scene.player.y);
    await page.keyboard.down('ArrowDown');
    await page.waitForFunction((y) => (window as any).__portfolio.scene.player.y > y + 6, y0);
    await page.keyboard.up('ArrowDown');

    // «Назад» в браузере — к столу, перед экраном; «Вперёд» — снова в деревню
    await page.goBack();
    await expect(page.getByTestId('landing')).not.toHaveAttribute('aria-hidden', 'true');
    await expect(stage(page)).toHaveAttribute('data-view', 'front');
    // на лендинге стрелки больше не двигают героя
    const yHidden = await page.evaluate(() => (window as any).__portfolio.scene.player.y);
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(300);
    await page.keyboard.up('ArrowDown');
    expect(await page.evaluate(() => (window as any).__portfolio.scene.player.y)).toBeCloseTo(yHidden, 0);
    await page.goForward();
    await expect(page).toHaveURL(/#\/play$/);
    await expect(page.getByTestId('game-shell')).toBeVisible();

    // кнопка «К рабочему столу» в HUD возвращает на лендинг
    await page.getByRole('button', { name: 'К рабочему столу' }).click();
    await expect(stage(page)).toBeVisible();
    await expect(page).not.toHaveURL(/#\/play/);
    await expectFrontFocused(page);
    // экземпляр игры один и тот же
    expect(await page.locator('.game-canvas canvas').count()).toBe(1);
    noErrors(errors);
  });

  test('«Войти в деревню» — быстрый вход; «Смотреть проекты» — прокрутка к карточкам', async ({ page, errors }) => {
    await openLanding(page);
    await page.getByRole('link', { name: 'Смотреть проекты' }).click();
    await expect(page.locator('#projects')).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Войти в деревню' }).click();
    await expect(page).toHaveURL(/#\/play$/);
    await waitScene(page, 'Village');
    await expect(page.getByTestId('game-shell')).toBeVisible();
    // меню «Обо мне» и «Контакты»
    await page.goBack();
    await page.getByRole('navigation', { name: 'Разделы' }).getByRole('link', { name: 'Контакты' }).click();
    await expect(page.locator('#contacts')).toBeInViewport();
    noErrors(errors);
  });

  test('полный круг: «Вид сзади» с клавиатуры, «Открыть ноутбук», «Открыть сайт», «К рабочему столу»', async ({ page, errors }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openLanding(page);
    await waitDesk(page);
    await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
    await expectFrontFocused(page);
    await goBackView(page);
    await page.keyboard.press('Enter');
    await expect(stage(page)).toHaveAttribute('data-view', 'turning');
    await expectFrontFocused(page);
    await page.getByRole('button', { name: /Открыть сайт/ }).click();
    await expect(page).toHaveURL(/#\/play$/, { timeout: 30_000 });
    await waitScene(page, 'Village');
    await page.getByRole('button', { name: 'К рабочему столу' }).click();
    await expect(page).not.toHaveURL(/#\/play/);
    await expectFrontFocused(page);
    noErrors(errors);
  });

  test('«К рабочему столу» после «Войти в деревню» с вида сзади и после прямой ссылки /#/play', async ({ page, errors }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openLanding(page);
    await waitDesk(page);
    await expect(stage(page)).toHaveAttribute('data-view', 'back');
    await page.getByRole('button', { name: 'Войти в деревню' }).click();
    await expect(page).toHaveURL(/#\/play$/, { timeout: 30_000 });
    await waitScene(page, 'Village');
    await page.getByRole('button', { name: 'К рабочему столу' }).click();
    await expect(page).not.toHaveURL(/#\/play/);
    await expectFrontFocused(page);

    await page.goto('/#/play');
    await page.reload();
    await waitScene(page, 'Village');
    await page.getByRole('button', { name: 'К рабочему столу' }).click();
    await expect(page).not.toHaveURL(/#\/play/);
    await expectFrontFocused(page);
    noErrors(errors);
  });
});

test.describe('Кейс: два пути и прямая ссылка', () => {
  test('карточка на лендинге и банкир в игре показывают одно и то же; «Назад» закрывает кейс', async ({ page, errors }) => {
    await openLanding(page);
    await page.getByRole('link', { name: /FinTech Expense Analyser/ }).first().click();
    await expect(page).toHaveURL(/#\/case\/fintech$/);
    const dialog = page.locator('dialog.case-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'FinTech Expense Analyser', level: 2 })).toBeVisible();
    const fromLanding = await caseText(page);
    await page.screenshot({ path: shot('landing-case.png') });
    await page.goBack();
    await expect(dialog).toBeHidden();
    await expect(page).not.toHaveURL(/case/);

    // тот же кейс у банкира
    await page.getByRole('button', { name: 'Войти в деревню' }).click();
    // прогретая игра может уже стоять на площади, но ещё спать — ждём, пока она станет активной
    await expect(page).toHaveURL(/#\/play$/);
    await expect(page.getByTestId('game-shell')).toBeVisible();
    await waitScene(page, 'Village');
    await page.evaluate(() => (window as any).__portfolio.scene.goTo('Bank', 'entrance'));
    await waitScene(page, 'Bank');
    await page.evaluate(() => (window as any).__portfolio.scene.player.setPosition(128, 124));
    await expect(page.locator('.prompt')).toContainText('Банкир');
    await page.keyboard.down('e');
    await page.waitForTimeout(150);
    await page.keyboard.up('e');
    await page.getByTestId('talk').getByRole('button', { name: 'Показать проект' }).click();
    await expect(page).toHaveURL(/#\/play\/case\/fintech$/);
    await expect(dialog).toBeVisible();
    expect(await caseText(page)).toBe(fromLanding);
    await page.goBack();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#\/play$/);
    await expect(page.getByTestId('game-shell')).toBeVisible();
    noErrors(errors);
  });

  test('прямая ссылка открывает кейс сразу при первом заходе', async ({ page, errors }) => {
    await page.goto('/#/case/fintech');
    const dialog = page.locator('dialog.case-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'FinTech Expense Analyser', level: 2 })).toBeVisible();
    // закрытие ведёт на главную (истории внутри сайта ещё нет)
    await dialog.getByRole('button', { name: 'Закрыть кейс' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // прямая ссылка на кейс внутри деревни
    await page.goto('/#/play/case/fintech');
    await expect(dialog).toBeVisible();
    await waitScene(page, 'Village');
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/#\/play$/);
    noErrors(errors);
  });
});

test.describe('Доступность и запасные варианты', () => {
  test('reduced motion: облёт играет и здесь, тексты появляются без движения', async ({ page, errors }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openLanding(page);
    await waitDesk(page);
    await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
    await expect(stage(page)).toHaveAttribute('data-view', 'turning');
    // облёт ~3,1 с: через 1,5 с всё ещё в движении, кнопки входа нет
    await page.waitForTimeout(1_500);
    await expect(stage(page)).toHaveAttribute('data-view', 'turning', { timeout: 500 });
    await expect(page.getByRole('button', { name: /Открыть сайт/ })).toBeHidden();
    await expectFrontFocused(page);
    await goBackView(page);
    await page.keyboard.press('Enter');
    await expectFrontFocused(page);
    await page.getByRole('button', { name: /Открыть сайт/ }).click();
    await expect(page).toHaveURL(/#\/play$/, { timeout: 30_000 });
    await waitScene(page, 'Village');
    noErrors(errors);
  });

  test.describe('мобильный экран 390×844', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('имя и кнопки над сценой, без горизонтальной прокрутки, вход касанием', async ({ page, errors }) => {
      test.setTimeout(240_000);
      await openLanding(page);
      await waitDesk(page);
      const copy = (await page.locator('.hero__copy').boundingBox())!;
      const st = (await stage(page).boundingBox())!;
      expect(copy.y + copy.height).toBeLessThanOrEqual(st.y + 1);
      await expect(page.getByRole('link', { name: 'Смотреть проекты' })).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Войти в деревню' })).toBeInViewport();
      const sw = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(sw[0]).toBeLessThanOrEqual(sw[1]);
      await page.screenshot({ path: shot('mobile-landing.png') });
      await stage(page).scrollIntoViewIfNeeded();
      await page.getByRole('button', { name: 'Открыть ноутбук' }).tap();
      await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 60_000 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: shot('mobile-landing-front.png') });
      // «Вид сзади» касанием и обратно
      await page.locator('.hero__back').tap();
      await expect(stage(page)).toHaveAttribute('data-view', 'returning');
      await expect(stage(page)).toHaveAttribute('data-view', 'back', { timeout: 60_000 });
      await expect(page.getByRole('button', { name: 'Открыть ноутбук' })).toBeVisible();
      await page.getByRole('button', { name: 'Открыть ноутбук' }).tap();
      await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 60_000 });
      await page.getByRole('button', { name: /Открыть сайт/ }).tap();
      await expect(page).toHaveURL(/#\/play$/, { timeout: 30_000 });
      await waitScene(page, 'Village');
      await expect(page.getByTestId('dpad')).toBeVisible();
      await page.getByRole('button', { name: 'К рабочему столу' }).tap();
      await expect(page).not.toHaveURL(/#\/play/);
      await expectFrontFocused(page);
      noErrors(errors);
    });
  });
});
