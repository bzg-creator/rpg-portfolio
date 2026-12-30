import { test, expect, openGame, waitScene, tile, holdUntil, killSlime, noErrors, SHOTS } from './helpers';
import path from 'node:path';

const shot = (name: string) => path.join(SHOTS, name);
const sceneKey = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as any).__portfolio.scene.scene.key as string);
const promptText = '!!document.querySelector(".prompt")?.textContent?.includes';

test.describe('1. Площадь -> банк -> карточка -> площадь', () => {
  test('реальные клавиши: вход через дверь, карточка, блокировка ввода, выход', async ({ page, errors }) => {
    await openGame(page, '?time=day');
    await expect(page.locator('.game-canvas canvas')).toBeVisible();
    expect(await tile(page)).toMatchObject({ x: 20, y: 16 });
    await page.screenshot({ path: shot('desktop-village-day.png') });

    // вверх по брусчатке к двери банка: подсказка, затем дверь открывается и герой входит
    await holdUntil(page, 'ArrowUp', `${promptText}("Банк") || s.transitioning`);
    const prompt = page.locator('.prompt');
    // если клавиша отпустилась поздно, герой уже шагнул в проём — это тоже вход
    if (!(await page.evaluate(() => (window as any).__portfolio.scene.transitioning))) {
      await expect(prompt).toContainText('Войти');
      await page.keyboard.press('e');
    }
    await page.waitForFunction(() => {
      const s = (window as any).__portfolio.scene;
      return s.scene.key !== 'Village' || s.objectsById.get('bank-door')?.anims.currentAnim?.key === 'bank-door-open';
    });
    await waitScene(page, 'Bank');
    await expect(page.locator('.brand__place')).toContainText('Банк');

    // к стойке банкира
    await holdUntil(page, 'ArrowUp', `${promptText}("Банкир")`);
    await page.keyboard.press('e');
    // банкир здоровается, первый ответ уже выбран: «Показать проект»
    await expect(page.getByTestId('talk')).toContainText('Банкир');
    await page.keyboard.press('e');
    // банкир открывает общий кейс — тот же, что карточка на лендинге
    const dialog = page.locator('dialog.case-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'FinTech Expense Analyser', level: 2 })).toBeVisible();
    await expect(page).toHaveURL(/#\/play\/case\/fintech$/);
    // кейс заполнен из резюме: подпись и стек видны, заглушки нет
    await expect(dialog.getByText(/Сводка транзакций/)).toBeVisible();
    await expect(dialog.getByText(/scikit-learn/)).toBeVisible();
    await expect(dialog.locator('.project__soon')).toHaveCount(0);
    await expect(dialog.locator('.badge')).toHaveCount(0);
    await page.screenshot({ path: shot('desktop-bank-card.png') });

    // ввод заблокирован: стрелки не двигают героя
    const before = await tile(page);
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(400); // окно наблюдения: движения быть не должно
    await page.keyboard.up('ArrowLeft');
    const after = await tile(page);
    expect(after.px).toBeCloseTo(before.px, 0);
    expect(after.py).toBeCloseTo(before.py, 0);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#\/play$/);
    const idle = await tile(page);
    await holdUntil(page, 'ArrowLeft', `p.x < ${idle.px} - 6`);
    expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(false);

    // выход вниз через проём — герой появляется у двери банка, дверь закрывается
    await page.evaluate(() => (window as any).__portfolio.scene.player.setPosition(128, 166));
    await holdUntil(page, 'ArrowDown', "s.scene.key !== 'Bank' || s.transitioning");
    await waitScene(page, 'Village');
    const t = await tile(page);
    expect(Math.abs(t.x - 20)).toBeLessThanOrEqual(1);
    expect(Math.abs(t.y - 11)).toBeLessThanOrEqual(1);
    await page.waitForFunction(() => (window as any).__portfolio.scene.objectsById.get('bank-door')?.anims.currentAnim?.key === 'bank-door-close');
    await expect(page.locator('.brand__place')).toContainText('Деревня');
    noErrors(errors);
  });
});

test.describe('2. Арена', () => {
  test('бой до победы, повтор, возврат в деревню', async ({ page, errors }) => {
    await openGame(page, '?time=day');
    // по дороге на восток, затем на север через ворота
    await holdUntil(page, 'ArrowRight', 'p.x >= 33.6 * 16');
    // клавиша под нагрузкой отпускается с задержкой — выравниваем героя по оси дороги на север
    await page.evaluate(() => {
      const p = (window as any).__portfolio.scene.player;
      p.setPosition(34 * 16, p.y);
    });
    await holdUntil(page, 'ArrowUp', "s.scene.key === 'Arena' || s.transitioning");
    await waitScene(page, 'Arena');
    await expect(page.locator('.arena-hud')).toContainText('Герой');
    await expect(page.locator('.arena-hud')).toContainText('Слизень');
    await page.waitForFunction(() => (window as any).__portfolio.scene.slimeState !== 'waiting');
    await page.screenshot({ path: shot('desktop-arena.png') });

    await killSlime(page);
    const result = page.getByRole('alertdialog');
    await expect(result.getByRole('heading', { name: 'Победа!' })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__portfolio.scene.slime.anims.currentAnim.key)).toMatch(/^slime-death-/);
    await page.screenshot({ path: shot('desktop-arena-victory.png') });

    await result.getByRole('button', { name: 'Сразиться снова' }).click();
    await expect(result).toBeHidden();
    await page.waitForFunction(() => {
      const s = (window as any).__portfolio.scene;
      return s.scene.key === 'Arena' && s.slimeHp === 6 && s.playerHp === 5 && s.ended === false;
    });
    await expect(page.locator('.arena-hud .sr-only')).toContainText('Слизень: 6 из 6');

    await killSlime(page);
    await expect(result.getByRole('heading', { name: 'Победа!' })).toBeVisible();
    await result.getByRole('button', { name: 'Вернуться в деревню' }).click();
    await waitScene(page, 'Village');
    const t = await tile(page);
    expect(t.x).toBeGreaterThanOrEqual(33);
    expect(t.x).toBeLessThanOrEqual(35);
    expect(t.y).toBeGreaterThanOrEqual(8);
    expect(t.y).toBeLessThanOrEqual(10);
    noErrors(errors);
  });

  test('один взмах — один урон; подготовка атаки слизня заметна', async ({ page, errors }) => {
    await openGame(page);
    await page.evaluate(() => (window as any).__portfolio.scene.goTo('Arena', 'entry'));
    await waitScene(page, 'Arena');
    await page.waitForFunction(() => (window as any).__portfolio.scene.slimeState !== 'waiting');
    await page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      s.slime.setVelocity(0, 0);
      s.player.facing = 'up';
      s.player.setPosition(s.slime.x, s.slime.y + 15);
    });
    await page.keyboard.press('j');
    await page.waitForFunction(() => (window as any).__portfolio.scene.slimeHp === 5);
    await page.waitForTimeout(600); // анимация удара закончилась — второго урона нет
    expect(await page.evaluate(() => (window as any).__portfolio.scene.slimeHp)).toBe(5);

    // ждём подготовку атаки: «!» и состояние windup перед прыжком
    await page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      s.player.setPosition(s.slime.x, s.slime.y + 20);
    });
    await page.waitForFunction(() => (window as any).__portfolio.scene.slimeState === 'windup', null, { timeout: 8000 });
    // за одну атаку слизня — не больше одного урона
    const hp0 = await page.evaluate(() => (window as any).__portfolio.scene.playerHp);
    await page.waitForFunction(() => (window as any).__portfolio.scene.slimeState === 'recover' || (window as any).__portfolio.scene.slimeState === 'chasing', null, { timeout: 4000 });
    const hp1 = await page.evaluate(() => (window as any).__portfolio.scene.playerHp);
    expect(hp0 - hp1).toBeLessThanOrEqual(1);
    noErrors(errors);
  });

  test('поражение: стоять рядом со слизнем без атаки', async ({ page, errors }) => {
    await openGame(page);
    await page.evaluate(() => (window as any).__portfolio.scene.goTo('Arena', 'entry'));
    await waitScene(page, 'Arena');
    await page.waitForFunction(() => (window as any).__portfolio.scene.slimeState !== 'waiting');
    // каждый кадр подставляем героя под слизня, пока бой не закончится
    await page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      const stick = () => {
        if (s.ended || !s.scene.isActive()) return;
        if (!s.player.frozen) s.player.setPosition(s.slime.x, s.slime.y + 10);
        requestAnimationFrame(stick);
      };
      stick();
    });
    const result = page.getByRole('alertdialog');
    await expect(result.getByRole('heading', { name: 'Поражение' })).toBeVisible({ timeout: 40_000 });
    expect(await page.evaluate(() => (window as any).__portfolio.scene.playerHp)).toBe(0);
    await page.screenshot({ path: shot('desktop-arena-defeat.png') });
    await result.getByRole('button', { name: 'Вернуться в деревню' }).click();
    await waitScene(page, 'Village');
    const t = await tile(page);
    expect(t.x).toBeGreaterThanOrEqual(33);
    expect(t.y).toBeLessThanOrEqual(10);
    noErrors(errors);
  });
});

test.describe('3. Кнопка «Проекты»', () => {
  test('в деревне и на арене открывает карточку без захода в здания', async ({ page, errors }) => {
    await openGame(page);
    const dialog = page.locator('dialog.projects-dialog:not(.case-dialog)');
    await page.getByRole('button', { name: /Проекты/ }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Все проекты' })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'FinTech Expense Analyser' })).toBeVisible();
    expect(await sceneKey(page)).toBe('Village');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.evaluate(() => (window as any).__portfolio.scene.goTo('Arena', 'entry'));
    await waitScene(page, 'Arena');
    await page.getByRole('button', { name: /Проекты/ }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Все проекты' })).toBeVisible();
    expect(await sceneKey(page)).toBe('Arena');
    await dialog.getByRole('button', { name: 'Вернуться в игру' }).click();
    await expect(dialog).toBeHidden();
    noErrors(errors);
  });
});

test.describe('4. День и ночь', () => {
  test('принудительная ночь, огни, переключение в HUD и сохранение фазы между сценами', async ({ page, errors }) => {
    await openGame(page, '?time=night');
    const timeBtn = page.locator('.time-btn');
    await expect(timeBtn).toContainText('Ночь');
    await expect(timeBtn).toContainText('закреплено');
    expect(await page.evaluate(() => (window as any).__portfolio.darkness())).toBeGreaterThan(0.9);
    // фонари горят: анимация пламени запущена
    expect(
      await page.evaluate(() =>
        (window as any).__portfolio.scene.children.list.some((c: any) => c.anims?.currentAnim?.key === 'lamp-lit' && c.anims.isPlaying),
      ),
    ).toBe(true);
    await page.screenshot({ path: shot('desktop-village-night.png') });

    // ночная площадь проходима: герой доходит до двери банка
    await holdUntil(page, 'ArrowUp', `${promptText}("Банк") || s.transitioning`);

    // фаза сохраняется в банке
    await page.evaluate(() => (window as any).__portfolio.scene.goTo('Bank', 'entrance'));
    await waitScene(page, 'Bank');
    await expect(timeBtn).toContainText('Ночь');
    await page.screenshot({ path: shot('desktop-bank-night.png') });

    // кнопка в HUD и клавиша T: Ночь → Рассвет → Авто
    await timeBtn.click();
    await expect(timeBtn).toContainText('Рассвет');
    await page.keyboard.press('t');
    await expect(timeBtn).toContainText('авто');
    await page.keyboard.press('t');
    await expect(timeBtn).toContainText('День');
    await page.waitForFunction(() => (window as any).__portfolio.darkness() < 0.05);
    noErrors(errors);
  });
});

test.describe('5. Физика и глубина', () => {
  test('диагональ не ускоряет, ствол дерева твёрдый, герой проходит за кроной', async ({ page, errors }) => {
    await openGame(page, '?time=day');
    // диагональ: скорость равна прямой
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowDown');
    await page.waitForTimeout(150);
    const speed = await page.evaluate(() => {
      const v = (window as any).__portfolio.scene.player.body.velocity;
      return Math.hypot(v.x, v.y);
    });
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('ArrowDown');
    expect(speed).toBeGreaterThan(70);
    expect(speed).toBeLessThan(78);
    // при остановке взгляд сохраняется (по диагонали — горизонтальная ось после «вправо»)
    expect(await page.evaluate(() => (window as any).__portfolio.scene.player.anims.currentAnim.key)).toMatch(/^hero-idle-(right|down)$/);

    // дерево у мастерской (212, 112): упираемся в ствол снизу
    const treeDepth = await page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      const tree = s.children.list.find((c: any) => c.texture?.key === 'nature/tree-oak' && Math.abs(c.x - 212) < 1 && Math.abs(c.y - 112) < 1);
      s.player.setPosition(212, 136);
      return tree.depth as number;
    });
    await holdUntil(page, 'ArrowUp', 'p.body.velocity.y === 0 && p.y < 134').catch(() => {});
    await page.waitForTimeout(400);
    const blockedY = await page.evaluate(() => (window as any).__portfolio.scene.player.y);
    expect(blockedY).toBeGreaterThan(112);
    // перед деревом герой рисуется поверх, за деревом — под кроной
    expect(await page.evaluate(() => (window as any).__portfolio.scene.player.depth)).toBeGreaterThan(treeDepth);
    await page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      s.player.setPosition(212, 96);
      s.player.syncDepth();
    });
    expect(await page.evaluate(() => (window as any).__portfolio.scene.player.depth)).toBeLessThan(treeDepth);
    noErrors(errors);
  });
});

test.describe('6. Мобильный экран 375x812', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test('крестовина, карточка, отсутствие горизонтальной прокрутки', async ({ page, errors }) => {
    test.setTimeout(120_000);
    await openGame(page, '?time=day');
    await expect(page.locator('.game-canvas canvas')).toBeVisible();
    const box = await page.locator('.game-canvas canvas').boundingBox();
    expect(box!.width).toBeGreaterThan(300);
    expect(box!.height).toBeGreaterThan(300);

    const pad = page.getByTestId('dpad');
    await expect(pad).toBeVisible();
    await page.screenshot({ path: shot('mobile-village-day.png') });

    // удержание крестовины вверх через CDP-касание: герой идёт и смотрит вверх
    const pb = (await pad.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const startY = (await tile(page)).py;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: pb.x + pb.width / 2, y: pb.y + pb.height * 0.1, id: 1 }],
    });
    await page.waitForFunction((y) => (window as any).__portfolio.scene.player.y < y - 12, startY);
    expect(await page.evaluate(() => (window as any).__portfolio.scene.player.anims.currentAnim.key)).toBe('hero-walk-up');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(() => (window as any).__portfolio.scene.player.anims.currentAnim.key === 'hero-idle-up');

    const noScroll = async () => {
      const m = await page.evaluate(() => {
        const d = document.querySelector('dialog.projects-dialog:not(.case-dialog)') as HTMLElement | null;
        return {
          de: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
          body: [document.body.scrollWidth, document.body.clientWidth],
          dlg: d && d.open ? [d.scrollWidth, d.clientWidth] : null,
        };
      });
      expect(m.de[0]).toBeLessThanOrEqual(m.de[1]);
      expect(m.body[0]).toBeLessThanOrEqual(m.body[1]);
      if (m.dlg) expect(m.dlg[0]).toBeLessThanOrEqual(m.dlg[1]);
    };
    await noScroll();

    const dialog = page.locator('dialog.projects-dialog:not(.case-dialog)');
    await page.getByRole('button', { name: /Проекты/ }).tap();
    await expect(dialog).toBeVisible();
    await noScroll();
    await page.screenshot({ path: shot('mobile-card.png') });
    const close = dialog.getByRole('button', { name: 'Закрыть карточку проектов' });
    const cb = (await close.boundingBox())!;
    expect(cb.width).toBeGreaterThanOrEqual(44);
    expect(cb.height).toBeGreaterThanOrEqual(44);
    await close.tap();
    await expect(dialog).toBeHidden();

    await page.evaluate(() => (window as any).__portfolio.setTime('night'));
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot('mobile-village-night.png') });

    await page.evaluate(() => (window as any).__portfolio.scene.goTo('Arena', 'entry'));
    await waitScene(page, 'Arena');
    await expect(page.getByRole('button', { name: 'Удар' })).toBeVisible();
    await expect(page.locator('.arena-hud')).toBeVisible();
    await noScroll();
    await page.screenshot({ path: shot('mobile-arena.png') });

    // сенсорный удар запускает анимацию атаки
    await page.evaluate(() => {
      const w = window as any;
      w.__anims = [];
      w.__portfolio.scene.player.on('animationstart', (a: { key: string }) => w.__anims.push(a.key));
    });
    await page.getByRole('button', { name: 'Удар' }).tap();
    await page.waitForFunction(() => (window as any).__anims.some((k: string) => k.startsWith('hero-attack-')));
    noErrors(errors);
  });
});

test('7. ?touch: сенсорный интерфейс на десктопе и проход по всем сценам без ошибок', async ({ page, errors }) => {
  await openGame(page, '?touch');
  await expect(page.getByTestId('dpad')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Действие/ })).toBeVisible();
  await page.evaluate(() => (window as any).__portfolio.scene.goTo('Bank', 'entrance'));
  await waitScene(page, 'Bank');
  await page.evaluate(() => (window as any).__portfolio.scene.goTo('Arena', 'entry'));
  await waitScene(page, 'Arena');
  await expect(page.getByRole('button', { name: 'Удар' })).toBeVisible();
  noErrors(errors);
});
