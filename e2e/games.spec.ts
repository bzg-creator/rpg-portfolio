import { Chess } from 'chess.js';
import { arrive, bestRoute, CITIES, isStreet, parseCity, type City } from '../src/games/logic';
import { expect, holdUntil, noErrors, openGame, test, waitScene } from './helpers';

const KEY: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

/** Клавиши кратчайшего маршрута: обход в ширину теми же правилами, что в игре. */
function route(c: City): string[] {
  let wave = [{ s: arrive(c, c.taxi, [0, 0]), keys: [] as string[] }];
  const seen = new Set<string>();
  while (wave.length) {
    const next: typeof wave = [];
    for (const { s, keys } of wave) {
      if (s.rides.every((r) => r === 2)) return keys;
      for (const [k, [dx, dy]] of Object.entries(KEY)) {
        const at = { x: s.at.x + dx, y: s.at.y + dy };
        if (!isStreet(c, at)) continue;
        const n = arrive(c, at, s.rides);
        const id = JSON.stringify(n);
        if (!seen.has(id)) {
          seen.add(id);
          next.push({ s: n, keys: [...keys, k] });
        }
      }
    }
    wave = next;
  }
  throw new Error('маршрута нет');
}

test.describe('Мини-игры', () => {
  test('двойники: десять верных ответов, рекорд виден в списке', async ({ page, errors }) => {
    await page.goto('/?lite');
    await page.locator('#games').getByRole('link', { name: /Двойники/ }).click();
    await expect(page).toHaveURL(/#\/game\/names$/);
    const game = page.getByTestId('game-names');
    for (let i = 0; i < 10; i++) {
      const same = (await game.getAttribute('data-same')) === 'true';
      await game.getByRole('button', { name: same ? 'Один человек' : 'Разные люди' }).click();
      await expect(game.getByRole('status')).toContainText('Верно.');
      await game.getByRole('button', { name: i === 9 ? 'Итог' : 'Дальше' }).click();
    }
    const dialog = page.locator('.game-dialog');
    await expect(dialog).toContainText('Верных ответов: 10 из 10');
    await dialog.getByRole('button', { name: 'Другие игры' }).click();
    await expect(dialog.getByRole('button', { name: /Двойники/ })).toContainText('Рекорд: 10 из 10');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).not.toHaveURL(/game/);
    noErrors(errors);
  });

  test('картотека: деление пополам находит номер не больше чем за семь карточек', async ({ page, errors }) => {
    await page.goto('/?lite#/game/index');
    const game = page.getByTestId('game-index');
    await expect(game).toBeVisible();
    let opened = 0;
    while (!(await game.locator('.is-found').count())) {
      const free = await game.locator('.card-slot:enabled').evaluateAll((els) => els.map((e) => [...e.parentElement!.children].indexOf(e)));
      await game.locator('.card-slot').nth(free[Math.floor(free.length / 2)]!).click();
      opened++;
      expect(opened).toBeLessThanOrEqual(7);
    }
    await game.getByRole('button', { name: 'Итог' }).click();
    await expect(page.locator('.game-dialog')).toContainText(`Открыто карточек: ${opened}`);
    noErrors(errors);
  });

  test('два пассажира: клавиши работают сразу, кратчайший маршрут даёт ноль лишних клеток', async ({ page, errors }) => {
    await page.goto('/?lite#/game/taxi');
    const game = page.getByTestId('game-taxi');
    for (const [i, rows] of CITIES.entries()) {
      const city = parseCity(rows);
      const keys = route(city);
      expect(keys.length).toBe(bestRoute(city));
      await expect(game).toHaveAttribute('data-best', String(keys.length));
      await expect(game.locator('.city')).toBeFocused();
      for (const k of keys) await page.keyboard.press(k);
      await expect(game.getByRole('status')).toContainText('Короче нельзя');
      await game.getByRole('button', { name: i === CITIES.length - 1 ? 'Итог' : 'Следующая смена' }).click();
    }
    await expect(page.locator('.game-dialog')).toContainText('Все три смены по кратчайшему маршруту');
    noErrors(errors);
  });

  test('мат в один ход: неверный ход считается, все позиции решаются', async ({ page, errors }) => {
    await page.goto('/?lite#/game/mate');
    const game = page.getByTestId('game-mate');
    const at = (s: string) => game.locator(`[data-square="${s}"]`);
    await at('a1').click();
    await at('a2').click();
    await expect(game).toContainText('Ошибок: 1');
    for (let i = 0; i < 8; i++) {
      const fen = (await game.getAttribute('data-fen'))!;
      const chess = new Chess(fen);
      const mates = chess.moves({ verbose: true }).filter((m) => m.san.endsWith('#'));
      expect(mates).toHaveLength(1);
      await at(mates[0]!.from).click();
      await at(mates[0]!.to).click();
      await expect(game.getByRole('status')).toContainText(mates[0]!.san);
      await game.getByRole('button', { name: i === 7 ? 'Итог' : 'Следующая позиция' }).click();
    }
    await expect(page.locator('.game-dialog')).toContainText('Ошибок: 1');
    noErrors(errors);
  });

  test('деревня: игры стоят в своих местах, после закрытия герой снова ходит', async ({ page, errors }) => {
    test.setTimeout(90_000);
    await openGame(page);
    const spots: Array<[string, string, number, number, string]> = [
      ['Village', 'start', 120, 362, 'Игры'],
      ['Village', 'start', 588, 382, 'Два пассажира'],
      ['Bank', 'entrance', 220, 92, 'Двойники'],
      ['Club', 'entrance', 204, 138, 'Мат в один ход'],
    ];
    for (const [scene, spawn, x, y, title] of spots) {
      if ((await page.evaluate(() => (window as any).__portfolio.scene.scene.key)) !== scene) {
        await page.evaluate(([s, p]) => (window as any).__portfolio.scene.goTo(s, p), [scene, spawn]);
        await waitScene(page, scene as 'Bank');
      }
      await page.evaluate(([px, py]) => (window as any).__portfolio.scene.player.setPosition(px, py), [x, y]);
      await expect(page.locator('.prompt'), title).toBeVisible();
      await page.waitForTimeout(700);
      await page.locator('.prompt__btn').click();
      const dialog = page.locator('.game-dialog');
      await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(title);
      await expect(page).toHaveURL(/#\/play\/game\//);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(/#\/play$/);
    }
    const x0 = await page.evaluate(() => (window as any).__portfolio.scene.player.y);
    await holdUntil(page, 's', `p.y > ${x0} + 6`);
    noErrors(errors);
  });

  test('куры: до каждой можно дойти, сбор всех семи засчитывается', async ({ page, errors }) => {
    await openGame(page);
    await page.evaluate(() => (window as any).__portfolio.scene.player.setPosition(446, 330));
    await expect(page.locator('.prompt')).toContainText('Фермер');
    // обход в ширину по шагу 4 px с телом героя: стены карты и тела объектов
    const cut = await page.evaluate(() => {
      const s = (window as any).__portfolio.scene;
      s.onHens();
      const solids = s.solids.getChildren().map((z: any) => z.body);
      const free = (x: number, y: number) =>
        ![[-5, -3], [5, -3], [-5, 3], [5, 3]].some(([dx, dy]) => {
          const t = s.collisionLayer.getTileAtWorldXY(x + dx!, y + dy!);
          return !!t && t.index === 0;
        }) && !solids.some((b: any) => x + 5 > b.x && x - 5 < b.right && y + 3 > b.y && y - 3 < b.bottom);
      const start = [Math.round(s.player.feet.x / 4), Math.round(s.player.feet.y / 4)];
      const seen = new Set([start.join()]);
      const queue = [start];
      while (queue.length) {
        const [x, y] = queue.pop()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = [x! + dx!, y! + dy!];
          if (seen.has(n.join()) || n[0]! < 0 || n[1]! < 0 || n[0]! > 160 || n[1]! > 120 || !free(n[0]! * 4, n[1]! * 4)) continue;
          seen.add(n.join());
          queue.push(n);
        }
      }
      return s.hens.map((h: any) => h.home).filter(([x, y]: number[]) => !seen.has([Math.round(x! / 4), Math.round((y! - 3) / 4)].join()));
    });
    expect(cut).toEqual([]);
    const hud = page.getByTestId('hens-hud');
    await expect(hud).toContainText('0 из 7');
    for (let left = 7; left > 0; left--) {
      await page.evaluate(() => {
        const s = (window as any).__portfolio.scene;
        s.player.setPosition(s.hens[0].sprite.x, s.hens[0].sprite.y);
      });
      await page.waitForFunction((n) => (window as any).__portfolio.scene.hens.length < n, left);
    }
    await expect(page.locator('.toast')).toContainText('Все куры дома');
    await expect(hud).toBeHidden();
    noErrors(errors);
  });
});

test.describe('Схемы', () => {
  for (const [name, viewport] of [['компьютер', { width: 1280, height: 800 }], ['телефон', { width: 375, height: 760 }]] as const) {
    test(`${name}: каждая схема и каждый шаг, узлы не накладываются`, async ({ page, errors }) => {
      await page.setViewportSize(viewport);
      await page.goto('/?lite');
      const section = page.locator('#schemes');
      await section.scrollIntoViewIfNeeded();
      for (const tab of await section.getByRole('group', { name: 'Схема' }).getByRole('button').all()) {
        await tab.click();
        for (const step of await section.locator('.scheme__steps button').all()) {
          await step.click();
          await expect(step).toHaveAttribute('aria-pressed', 'true');
          expect(await section.locator('path.is-lit').count()).toBeGreaterThan(0);
        }
        const bad = await section.locator('.scheme__node').evaluateAll((els) => {
          const r = els.map((e) => e.getBoundingClientRect());
          const over = r.some((a, i) => r.some((b, j) => j > i && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
          return over || els.some((e) => [...e.children].some((c) => (c as HTMLElement).offsetWidth > e.clientWidth || c.scrollWidth > c.clientWidth + 1) || e.scrollHeight > e.clientHeight + 1);
        });
        expect(bad, await tab.innerText()).toBe(false);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      noErrors(errors);
    });
  }
});
