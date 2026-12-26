/**
 * Кадры для раздела «Игры»: public/games/*.webp, 600×450. Нужен npm run dev.
 * Запуск: node scripts/capture-games.mjs [http://localhost:5180]
 */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:5180';
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'games');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 960, height: 1000 }, deviceScaleFactor: 2 });

/** Область целиком, по центру кадра 600×450 на ровном фоне. */
async function save(name, clip, bg = '#4a2f1c', pad = 24) {
  const png = (await page.screenshot({ clip })).toString('base64');
  const b64 = await page.evaluate(async ([src, bg, pad]) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 600, height: 450 });
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 600, 450);
    const k = Math.min((600 - pad * 2) / img.width, (450 - pad * 2) / img.height);
    ctx.drawImage(img, (600 - img.width * k) / 2, (450 - img.height * k) / 2, img.width * k, img.height * k);
    return c.toDataURL('image/webp', 0.86).split(',')[1];
  }, [`data:image/png;base64,${png}`, bg, pad]);
  await writeFile(path.join(out, `${name}.webp`), Buffer.from(b64, 'base64'));
}
const open = async (id) => {
  await page.goto('about:blank');
  await page.goto(`${base}/?lite#/game/${id}`);
  await page.getByTestId(`game-${id}`).waitFor();
  await page.waitForTimeout(500);
};

await open('names');
await page.addStyleTag({ content: '.names { width: 430px } .name-card { padding: 36px 16px !important }' });
await page.waitForTimeout(100);
await save('names', await page.locator('.names').boundingBox(), '#fbf1dc');

// нужен расклад, где номер ещё не найден после нескольких карточек
for (let tries = 0; tries < 30; tries++) {
  await open('index');
  for (const i of [49, 24, 74, 37, 62]) {
    const slot = page.locator('.card-slot').nth(i);
    if (await slot.isEnabled()) await slot.click();
  }
  if ((await page.locator('.is-open').count()) >= 3 && !(await page.locator('.is-found').count())) break;
}
await save('index', await page.locator('.cards').boundingBox(), '#fbf1dc');

await open('taxi');
await page.locator('.city').press('ArrowRight');
await page.waitForTimeout(300);
await save('taxi', await page.locator('.city').boundingBox(), '#8b8177', 0);

await open('mate');
await page.locator('.mate-board [data-square="a1"]').click();
await page.locator('.mate-board [data-square="a8"]').click();
await page.getByRole('button', { name: 'Следующая позиция' }).click();
await page.locator('.mate-board [data-square="h5"]').click();
await save('mate', await page.locator('.mate-board').boundingBox(), '#35231a', 16);

const village = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const world = async (name, setup, zoomOut) => {
  await village.goto('about:blank');
  await village.goto(`${base}/?time=dusk#/play`);
  await village.waitForFunction(() => window.__portfolio?.scene?.player);
  await village.addStyleTag({ content: '.app > :not(.game-canvas) { display: none !important }' });
  await village.evaluate(setup);
  await village.waitForTimeout(1500);
  if (zoomOut) await village.evaluate(zoomOut);
  await village.waitForTimeout(300);
  const png = (await village.screenshot()).toString('base64');
  const b64 = await village.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 600, height: 450 });
    c.getContext('2d').drawImage(img, 0, 0, 600, 450);
    return c.toDataURL('image/webp', 0.88).split(',')[1];
  }, `data:image/png;base64,${png}`);
  await writeFile(path.join(out, `${name}.webp`), Buffer.from(b64, 'base64'));
};
await world('hens', () => {
  const s = window.__portfolio.scene;
  s.player.setPosition(462, 330);
  s.onHens();
});
await world('arena', () => window.__portfolio.scene.goTo('Arena', 'entry'));
await browser.close();
