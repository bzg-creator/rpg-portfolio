// Полный круг навигации на реальном GPU: деревня → «К рабочему столу» → «Вид сзади» → «Открыть ноутбук» →
// снова в деревню. Снимки кнопок в контексте — e2e-artifacts/screenshots/loop-<режим>-*.png.
// Запуск при работающем `npm run dev`: node scripts/desk-loop.mjs [--mobile] [--lite] [--reduced]
import { chromium } from '@playwright/test';

const mobile = process.argv.includes('--mobile');
const lite = process.argv.includes('--lite');
const reduced = process.argv.includes('--reduced');
const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5180/';
const tag = `${mobile ? 'mobile' : 'desktop'}-${lite ? 'lite' : '3d'}${reduced ? '-reduced' : ''}`;
const shot = (n) => `e2e-artifacts/screenshots/loop-${tag}-${n}.png`;

const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const context = await browser.newContext({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  reducedMotion: reduced ? 'reduce' : 'no-preference',
  ...(mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const view = () => page.getByTestId('desk-stage').getAttribute('data-view');
const press = (loc) => (mobile ? loc.tap() : loc.click());
const t = Date.now();
const log = (m) => console.log(`${((Date.now() - t) / 1000).toFixed(1)}s ${m}`);

// 1. прямо в деревню
await page.goto(base + (lite ? '?lite' : '?full') + '#/play');
await page.waitForFunction(() => !!window.__portfolio, null, { timeout: 60000 });
await page.waitForTimeout(1500);
const exit = page.getByRole('button', { name: 'К рабочему столу' });
await exit.waitFor();
await page.screenshot({ path: shot('1-game') });
log('в деревне, кнопка видна');

// 2. «К рабочему столу» → передний вид
await press(exit);
await page.waitForFunction(() => location.hash === '' || location.hash === '#/', null, { timeout: 5000 });
await page.getByTestId('desk-stage').waitFor();
await page.waitForFunction(() => document.querySelector('[data-testid="desk-stage"]')?.getAttribute('data-view') === 'front', null, { timeout: 60000 });
const backBtn = page.getByRole('button', { name: 'Вид сзади' });
await backBtn.waitFor({ state: 'visible' });
await page.getByRole('button', { name: /Открыть сайт/ }).waitFor({ state: 'visible' });
await page.waitForTimeout(900);
await page.screenshot({ path: shot('2-front') });
log(`за столом: view=${await view()}, «Вид сзади» и «Открыть сайт» видны, фокус: ${await page.evaluate(() => (document.activeElement?.textContent ?? '').trim().slice(0, 30))}`);

// 3. «Вид сзади» → обратный облёт; повторное нажатие во время перехода ничего не ломает
const t0 = Date.now();
await press(backBtn);
await page.waitForTimeout(400);
// во время перехода кнопка выключена и скрыта: повторный клик (в обход проверок Playwright) ничего не делает
const again = await page.evaluate(() => {
  const b = document.querySelector('.hero__back');
  b?.click();
  return { disabled: b?.disabled, hidden: getComputedStyle(b.parentElement).visibility };
});
log(`после клика: view=${await view()}, повторный клик: ${JSON.stringify(again)}, view=${await view()}`);
await page.waitForTimeout(1200);
await page.screenshot({ path: shot('3-returning') });
await page.waitForFunction(() => document.querySelector('[data-testid="desk-stage"]')?.getAttribute('data-view') === 'back', null, { timeout: 15000 });
log(`вид сзади через ${Date.now() - t0} мс; фокус: ${await page.evaluate(() => (document.activeElement?.textContent ?? '').trim().slice(0, 30))}`);
const hint = page.getByRole('button', { name: 'Открыть ноутбук' });
await hint.waitFor({ state: 'visible' });
await page.waitForTimeout(600);
await page.screenshot({ path: shot('4-back') });

// 4. «Открыть ноутбук» → снова к экрану → «Открыть сайт» → деревня
await press(hint);
await page.waitForFunction(() => document.querySelector('[data-testid="desk-stage"]')?.getAttribute('data-view') === 'front', null, { timeout: 15000 });
log('снова за столом');
await press(page.getByRole('button', { name: /Открыть сайт/ }));
await page.waitForFunction(() => location.hash.startsWith('#/play'), null, { timeout: 15000 });
await page.waitForFunction(() => !document.querySelector('[data-testid="portal"]'), null, { timeout: 20000 });
log('снова в деревне');
await page.screenshot({ path: shot('5-game-again') });

console.log(errors.length ? `ошибки: ${errors.join(' | ')}` : 'ошибок на странице нет');
await browser.close();
