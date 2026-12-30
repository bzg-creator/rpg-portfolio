import { test, expect, openGame, waitScene, tile, holdUntil, noErrors, SHOTS } from './helpers';
import type { Page } from '@playwright/test';
import path from 'node:path';

/**
 * Шахматный тренер в портфолио: шахматы на столе (3D и облегчённый режим) и шахматный клуб в деревне.
 * В разработке ссылка ведёт на локальный тренер (chess-trainer, npm run dev → http://localhost:5190).
 * Если тренер не запущен, проверяется адрес новой вкладки, без содержимого страницы.
 */
const CHESS_DEV = 'http://localhost:5190/';
const shot = (name: string) => path.join(SHOTS, name);
const stage = (page: Page) => page.getByTestId('desk-stage');
const promptHas = (t: string) => `!!document.querySelector(".prompt")?.textContent?.includes(${JSON.stringify(t)})`;

let trainerUp = false;
test.beforeAll(async () => {
  trainerUp = await fetch(CHESS_DEV).then((r) => r.ok, () => false);
});

/** Ссылка открыла тренер в новой вкладке (и, если он запущен, страница настоящая). */
async function expectTrainerPopup(popup: Page) {
  await popup.waitForLoadState('domcontentloaded');
  expect(popup.url()).toBe(CHESS_DEV);
  if (trainerUp) await expect(popup.getByRole('heading', { name: 'Шахматные дебюты' })).toBeVisible({ timeout: 30_000 });
  await popup.close();
}

/** Тренер в этой же вкладке: без запущенного тренера отдаём заглушку с тем же заголовком. */
async function stubTrainer(page: Page) {
  if (trainerUp) return;
  await page.route(`${CHESS_DEV}**`, (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>Шахматные дебюты</h1>' }),
  );
}
const own = (errors: string[]) => errors.filter((e) => !e.includes('localhost:5190'));

test.describe('«Сыграть в шахматы»: облегчённый режим', () => {
  test('?lite: кнопка сзади и спереди, зум к доске и тренер в этой вкладке, «Назад» возвращает стол', async ({ page, errors }) => {
    await stubTrainer(page);
    await page.goto('/?lite');
    const play = page.getByTestId('desk-chess');
    await expect(play).toBeVisible();
    await expect(play).toHaveAttribute('href', CHESS_DEV);
    await expect(play).toHaveAccessibleName('Сыграть в шахматы');
    await page.screenshot({ path: shot('lite-desk-chess-back.png') });
    // спереди: та же кнопка, клавиатурой после «Открыть сайт»
    await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
    await expect(stage(page)).toHaveAttribute('data-view', 'front', { timeout: 30_000 });
    await expect(play).toBeVisible();
    await expect(page.getByRole('button', { name: /Открыть сайт/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(play).toBeFocused();
    await page.screenshot({ path: shot('lite-desk-chess.png') });
    // Enter: кадр приближается к доске, затем тренер в этой же вкладке (одна навигация, без новой вкладки)
    let popups = 0;
    page.on('popup', () => popups++);
    await page.keyboard.press('Enter');
    await expect(stage(page)).toHaveAttribute('data-view', 'chess');
    await expect
      .poll(() => page.locator('.stage__still.is-shown').evaluate((el) => getComputedStyle(el).transform), { timeout: 2_000 })
      .not.toBe('none');
    await page.keyboard.press('Enter');
    await page.waitForURL(CHESS_DEV);
    await expect(page.getByRole('heading', { name: 'Шахматные дебюты' })).toBeVisible({ timeout: 30_000 });
    expect(popups).toBe(0);
    await page.goBack();
    await expect(stage(page)).toHaveAttribute('data-view', /back|front/, { timeout: 30_000 });
    await expect(play).toBeVisible();
    noErrors(own(errors));
  });

  test.describe('телефон', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('?lite: кнопка в экране, не на тексте, касание открывает тренер', async ({ page, errors }) => {
      await stubTrainer(page);
      await page.goto('/?lite');
      const play = page.getByTestId('desk-chess');
      await play.scrollIntoViewIfNeeded();
      await expect(play).toBeVisible();
      const b = (await play.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(390);
      // не на «Открыть ноутбук»
      const hint = (await page.getByRole('button', { name: 'Открыть ноутбук' }).boundingBox())!;
      expect(b.y >= hint.y + hint.height || b.y + b.height <= hint.y).toBe(true);
      const sw = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      expect(sw[0]).toBeLessThanOrEqual(sw[1]!);
      await page.screenshot({ path: shot('mobile-lite-desk-chess.png') });
      await play.tap();
      await page.waitForURL(CHESS_DEV);
      noErrors(own(errors));
    });
  });
});

test.describe('Шахматный клуб в деревне', () => {
  test('реальные клавиши: площадь → клуб → тренер → карточка → тренер → площадь → снова в клуб', async ({ page, errors }) => {
    test.setTimeout(120_000);
    await openGame(page, '?time=night');
    // по восточной дороге до дорожки к клубу, затем вверх к двери
    // (в headless игра медленная: начинаем на дороге у банка, дальше настоящие клавиши)
    await page.evaluate(() => {
      (window as any).__portfolio.scene.player.setPosition(436, 258);
    });
    await holdUntil(page, 'ArrowRight', 'p.x >= 471');
    await page.evaluate(() => {
      const p = (window as any).__portfolio.scene.player;
      p.setPosition(472, p.y);
    });
    await page.screenshot({ path: shot('club-entrance-night.png') });
    await holdUntil(page, 'ArrowUp', `${promptHas('Шахматный клуб')} || s.transitioning`);
    // клавиша могла отпуститься поздно: герой уже шагнул в проём, это тоже вход
    const still = await page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      return s.scene.key === 'Village' && !s.transitioning;
    });
    if (still) {
      await expect(page.locator('.prompt')).toContainText('Войти');
      await expect(page.locator('.prompt')).toContainText('Шахматный клуб: шахматный тренер');
      await page.keyboard.press('e');
    }
    await page.waitForFunction(() => {
      const s = (window as any).__portfolio.scene;
      return s.scene.key !== 'Village' || s.objectsById.get('club-door')?.anims.currentAnim?.key === 'bank-door-open';
    });
    await waitScene(page, 'Club');
    await expect(page.locator('.brand__place')).toContainText('Шахматный клуб');

    // игроки за столиком делают ходы
    await page.waitForFunction(() => (window as any).__portfolio.scene.movesPlayed >= 1, null, { timeout: 8_000 });
    await page.screenshot({ path: shot('club-interior.png') });

    // по шахматной дорожке к тренеру
    await holdUntil(page, 'ArrowUp', promptHas('Тренер'));
    await expect(page.locator('.prompt')).toContainText('Поговорить');
    await page.keyboard.press('e');
    await page.getByTestId('talk').getByRole('button', { name: 'Показать проект' }).click();
    const dialog = page.locator('dialog.case-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Шахматный тренер', level: 2 })).toBeVisible();
    await expect(page).toHaveURL(/#\/play\/case\/chess$/);
    await expect(dialog.getByText(/дебюты, гамбиты и защиты/)).toBeVisible();
    await expect(dialog.getByText(/бот отвечает по-разному/)).toBeVisible();
    await expect(dialog.getByText(/доиграйте позицию с ботом/)).toBeVisible();
    const img = dialog.locator('.project__shot img');
    await expect(img).toHaveAttribute('alt', /Шахматный тренер/);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({ path: shot('club-coach-card.png') });
    const open = dialog.getByRole('link', { name: /Открыть шахматный тренер/ });
    await expect(open).toHaveAttribute('href', CHESS_DEV);
    const [popup] = await Promise.all([page.waitForEvent('popup'), open.click()]);
    await expectTrainerPopup(popup);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#\/play$/);

    // выход вниз через проём: герой у двери клуба на площади, дверь закрывается
    await page.evaluate(() => {
      (window as any).__portfolio.scene.player.setPosition(128, 166);
    });
    await holdUntil(page, 'ArrowDown', "s.scene.key !== 'Club' || s.transitioning");
    await waitScene(page, 'Village');
    const t = await tile(page);
    expect(Math.abs(t.x - 29)).toBeLessThanOrEqual(1);
    expect(Math.abs(t.y - 11)).toBeLessThanOrEqual(1);
    await page.waitForFunction(() => (window as any).__portfolio.scene.objectsById.get('club-door')?.anims.currentAnim?.key === 'bank-door-close');
    await expect(page.locator('.brand__place')).toContainText('Деревня');

    // повторный вход: через 0,6 с дверь снова пускает
    await page.waitForTimeout(700);
    await holdUntil(page, 'ArrowUp', "s.scene.key === 'Club' || s.transitioning");
    await waitScene(page, 'Club');
    noErrors(errors);
  });

  test('коллизии: стены клуба снаружи, столики и тренер внутри; проход к тренеру и выходу свободен', async ({ page, errors }) => {
    await openGame(page, '?time=day');
    // без возврата значения: сериализация спрайта Phaser занимает секунды
    const setPos = (x: number, y: number) =>
      page.evaluate(([x, y]) => {
        (window as any).__portfolio.scene.player.setPosition(x, y);
      }, [x, y]);
    const py = () => page.evaluate(() => (window as any).__portfolio.scene.player.y as number);
    const hold = async (key: string, ms = 700) => {
      await page.keyboard.down(key);
      await page.waitForTimeout(ms);
      await page.keyboard.up(key);
    };
    // стена левее двери: вверх не пройти
    await setPos(446, 196);
    await hold('ArrowUp');
    expect(await py()).toBeGreaterThan(166);

    await page.evaluate(() => {
      (window as any).__portfolio.scene.goTo('Club', 'entrance');
    });
    await waitScene(page, 'Club');
    // столик с игроками
    await setPos(52, 150);
    await hold('ArrowUp');
    expect(await py()).toBeGreaterThan(124);
    // тренер твёрдый: герой останавливается перед ним
    await setPos(128, 140);
    await hold('ArrowUp', 1500);
    expect(await py()).toBeGreaterThan(86);
    // от входа к тренеру и обратно без препятствий: середина зала свободна
    await setPos(128, 166);
    await holdUntil(page, 'ArrowUp', promptHas('Тренер'));
    noErrors(errors);
  });

  test('карточка на лендинге и у тренера: одна запись и одна ссылка', async ({ page, errors }) => {
    await page.goto('/?lite');
    await page.getByRole('link', { name: 'Шахматный тренер' }).first().click();
    await expect(page).toHaveURL(/#\/case\/chess$/);
    const dialog = page.locator('dialog.case-dialog');
    await expect(dialog).toBeVisible();
    const fromLanding = await dialog.locator('.project').innerText();
    const href = await dialog.getByRole('link', { name: /Открыть шахматный тренер/ }).getAttribute('href');
    expect(href).toBe(CHESS_DEV);
    // та же ссылка у шахмат на столе
    await page.goBack();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
    await expect(page.getByTestId('desk-chess')).toHaveAttribute('href', href!);

    await page.goto('/?lite#/play');
    await waitScene(page, 'Village');
    await page.evaluate(() => {
      (window as any).__portfolio.scene.goTo('Club', 'entrance');
    });
    await waitScene(page, 'Club');
    await page.evaluate(() => {
      (window as any).__portfolio.scene.player.setPosition(128, 108);
    });
    await expect(page.locator('.prompt')).toContainText('Тренер');
    await page.keyboard.down('e');
    await page.waitForTimeout(150);
    await page.keyboard.up('e');
    await page.getByTestId('talk').getByRole('button', { name: 'Показать проект' }).click();
    await expect(page).toHaveURL(/#\/play\/case\/chess$/);
    expect(await dialog.locator('.project').innerText()).toBe(fromLanding);
    noErrors(errors);
  });

  test('адрес публикации: без переменной ссылки нет, localhost в сборку не попадает', async ({ page }) => {
    await page.goto('/');
    const r = await page.evaluate(async () => {
      // модуль из исходников: тест работает только с dev-сервером (npm run dev)
      const m = await import('/src/data/projects.ts' as string);
      return {
        unset: m.resolveChessUrl(undefined, false),
        empty: m.resolveChessUrl('  ', false),
        local: m.resolveChessUrl('http://localhost:5190', false),
        loopback: m.resolveChessUrl('http://127.0.0.1:5191/', false),
        bad: m.resolveChessUrl('not a url', false),
        dot: m.resolveChessUrl('http://localhost.:5190', false),
        loop2: m.resolveChessUrl('http://127.0.0.2/', false),
        mapped: m.resolveChessUrl('http://[::ffff:127.0.0.1]/', false),
        lan: m.resolveChessUrl('http://192.168.1.5:5190/', false),
        creds: m.resolveChessUrl('https://user:pass@chess.example.com/', false),
        ftp: m.resolveChessUrl('ftp://chess.example.com/', false),
        pub: m.resolveChessUrl('https://chess.example.com', false),
        dev: m.resolveChessUrl(undefined, true),
      };
    });
    expect(r).toEqual({
      unset: null,
      empty: null,
      local: null,
      loopback: null,
      bad: null,
      dot: null,
      loop2: null,
      mapped: null,
      lan: null,
      creds: null,
      ftp: null,
      pub: 'https://chess.example.com/',
      dev: CHESS_DEV,
    });
  });

  test.describe('телефон', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('касание: клуб, тренер, карточка без горизонтальной прокрутки', async ({ page, errors }) => {
      await openGame(page, '?time=night');
      await page.evaluate(() => {
      (window as any).__portfolio.scene.player.setPosition(472, 204);
    });
      await page.waitForTimeout(400);
      await page.screenshot({ path: shot('mobile-club-entrance.png') });
      await page.evaluate(() => {
      (window as any).__portfolio.scene.goTo('Club', 'entrance');
    });
      await waitScene(page, 'Club');
      await page.evaluate(() => {
      (window as any).__portfolio.scene.player.setPosition(128, 108);
    });
      const act = page.getByRole('button', { name: 'Действие: Поговорить' });
      await expect(act).toBeVisible();
      await page.screenshot({ path: shot('mobile-club-interior.png') });
      await act.tap();
      await page.getByTestId('talk').getByRole('button', { name: 'Показать проект' }).tap();
      const dialog = page.locator('dialog.case-dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('link', { name: /Открыть шахматный тренер/ })).toBeAttached();
      const m = await page.evaluate(() => {
        const d = document.querySelector('dialog.case-dialog') as HTMLElement;
        return [document.documentElement.scrollWidth, document.documentElement.clientWidth, d.scrollWidth, d.clientWidth];
      });
      expect(m[0]).toBeLessThanOrEqual(m[1]!);
      expect(m[2]).toBeLessThanOrEqual(m[3]!);
      await page.screenshot({ path: shot('mobile-club-card.png') });
      noErrors(errors);
    });
  });
});
