import { expect, test, type Page } from '@playwright/test';
import { LESSONS, nextMoves, replay } from '../src/chess/lesson';

/** Урок на лендинге: настоящие нажатия по доске, ответы бота, ошибка, подсказка, конец ветки. */
const lesson = (page: Page) => page.getByTestId('chess-lesson');

async function open(page: Page) {
  await page.goto('/?lite');
  await page.locator('#projects').scrollIntoViewIfNeeded();
  await lesson(page).waitFor();
  await page.getByRole('application').scrollIntoViewIfNeeded();
}

async function tap(page: Page, square: string, flipped = false) {
  const board = page.getByRole('application');
  const box = (await board.boundingBox())!;
  let col = 'abcdefgh'.indexOf(square[0]!);
  let row = 8 - Number(square[1]);
  if (flipped) [col, row] = [7 - col, 7 - row];
  await board.click({ position: { x: ((col + 0.5) * box.width) / 8, y: ((row + 0.5) * box.height) / 8 } });
}

const history = async (page: Page) => ((await lesson(page).getAttribute('data-history')) ?? '').split(' ').filter(Boolean);

/** Доигрывает ветку: каждый ход берёт из урока, бот отвечает сам. */
async function finish(page: Page, index: number) {
  const data = LESSONS[index]!;
  const flipped = data.side === 'b';
  for (let guard = 0; guard < 14; guard++) {
    await expect(page.locator('.lesson__status')).toHaveText(/Ваш ход|Ветка пройдена/);
    const moves = await history(page);
    const next = nextMoves(data, moves)[0];
    if (!next) return moves;
    const move = replay([...moves, next.san]).last!;
    await tap(page, move.from, flipped);
    await tap(page, move.to, flipped);
    await expect.poll(async () => (await history(page)).length).toBeGreaterThan(moves.length);
  }
  throw new Error('ветка не закончилась');
}

test('ферзевый гамбит: ошибка, подсказка, вся ветка и новая партия', async ({ page }) => {
  await open(page);
  await expect(page.locator('.lesson__status')).toHaveText('Ваш ход, вы играете белыми');
  await tap(page, 'e2');
  await tap(page, 'e4');
  await expect(page.locator('.lesson__text')).toContainText('e4 возможен, но в этом уроке другой ход');
  expect(await history(page)).toEqual(['d4', 'd5']);
  await page.getByRole('button', { name: 'Подсказка' }).click();
  await finish(page, 0);
  await expect(page.locator('.lesson__status')).toContainText('Ветка пройдена');
  await page.getByRole('button', { name: 'Сыграть ещё раз' }).click();
  expect(await history(page)).toEqual(['d4', 'd5']);
});

test('сицилианская: доска перевёрнута, посетитель играет чёрными', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Сицилианская защита' }).click();
  await expect(page.locator('.lesson__status')).toHaveText('Ваш ход, вы играете чёрными');
  await finish(page, 2);
  await expect(page.getByRole('link', { name: 'Этот урок в тренере' })).toHaveAttribute('href', /learn\/sicilian\?tab=training$/);
});

test('клавиатура и перетаскивание', async ({ page }) => {
  await open(page);
  const board = page.getByRole('application');
  await board.focus();
  for (const key of ['Enter', 'ArrowUp', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
  await expect.poll(async () => (await history(page)).slice(0, 3)).toEqual(['d4', 'd5', 'c4']);
  await page.getByRole('button', { name: 'Итальянская партия' }).click();
  await board.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await board.boundingBox())!;
  const at = (c: number, r: number) => [box.x + ((c + 0.5) * box.width) / 8, box.y + ((r + 0.5) * box.height) / 8] as const;
  await page.mouse.move(...at(5, 7));
  await page.mouse.down();
  await page.mouse.move(...at(2, 4), { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await history(page))[4]).toBe('Bc4');
});

test('телефон: урок целиком в ширину, ход касанием', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await open(page);
  const box = (await page.getByRole('application').boundingBox())!;
  const cell = box.width / 8;
  await page.touchscreen.tap(box.x + cell * 2.5, box.y + cell * 6.5);
  await page.touchscreen.tap(box.x + cell * 2.5, box.y + cell * 4.5);
  await expect.poll(async () => (await history(page))[2]).toBe('c4');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await ctx.close();
});
