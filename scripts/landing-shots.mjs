// Скриншоты первого экрана лендинга: компьютер, телефон, облегчённый режим.
// Запуск при работающем `npm run dev`: node scripts/landing-shots.mjs <префикс> [url]
// Снимки — в e2e-artifacts/screenshots/<префикс>-*.png
import { chromium } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const prefix = process.argv[2] ?? 'shot';
const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5180/';
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'e2e-artifacts', 'screenshots');
const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });

async function shoot(name, viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: opts.dpr ?? 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage();
  await page.goto(base + (opts.query ?? ''));
  await page.waitForSelector('[data-testid="desk-stage"]', { timeout: 60000 });
  await page.waitForSelector('.stage--loaded, .stage--static, .stage--lite', { timeout: 60000 }).catch(() => undefined);
  await page.waitForTimeout(1500);
  if (opts.action) await opts.action(page);
  await page.screenshot({ path: path.join(dir, `${prefix}-${name}.png`), fullPage: !!opts.full });
  await ctx.close();
}

await shoot('desktop', { width: 1440, height: 900 });
await shoot('mobile', { width: 390, height: 844 }, { mobile: true, dpr: 2 });
await shoot('mobile-full', { width: 390, height: 844 }, { mobile: true, dpr: 1, full: true });
if (process.argv.includes('--lite')) {
  await shoot('lite-desktop', { width: 1440, height: 900 }, { query: '?lite' });
  await shoot('lite-front', { width: 1440, height: 900 }, {
    query: '?lite',
    action: async (page) => {
      await page.getByRole('button', { name: 'Открыть ноутбук' }).click();
      await page.waitForSelector('[data-view="front"]', { timeout: 15000 });
      await page.waitForTimeout(700);
    },
  });
  await shoot('lite-mobile', { width: 390, height: 844 }, { mobile: true, dpr: 2, query: '?lite' });
}
await browser.close();
console.log('saved', prefix);
