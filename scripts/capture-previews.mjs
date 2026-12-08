/**
 * Снимки для лендинга (нужен запущенный dev-сервер: npm run dev):
 *  - public/landing/village-dusk.png — вся деревня в сумерках, 1 px = 1 px мира (640×480),
 *    из неё рисуется экран ноутбука и слой входа;
 *  - public/landing/lite/{wide,narrow}-{back,side,front}.jpg + lite.json — облегчённый режим
 *    (без WebGL, Save-Data или по выбору посетителя): три ракурса стола, где на них дисплей и шахматы.
 * Запуск: node scripts/capture-previews.mjs [http://localhost:5180]
 */
import { chromium } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:5180';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'landing');
await mkdir(path.join(out, 'lite'), { recursive: true });

const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });

// 1. Деревня в сумерках
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  await page.goto(`${base}/?time=dusk&shot#/play`);
  await page.waitForFunction(() => window.__portfolio?.scene?.scene?.key === 'Village', null, { timeout: 30000 });
  await page.waitForTimeout(1800);
  const shot = await page.screenshot({ type: 'png' });
  const b64 = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, 640, 480);
    return c.toDataURL('image/png').split(',')[1];
  }, `data:image/png;base64,${shot.toString('base64')}`);
  await writeFile(path.join(out, 'village-dusk.png'), Buffer.from(b64, 'base64'));
  await page.close();
}

// 2. Облегчённый режим: три ракурса из той же 3D-сцены (сзади, сбоку, спереди) в двух наборах —
//    wide (компьютер, сцена на весь первый экран) и narrow (телефон, сцена под текстом).
//    Кроме картинок пишем lite.json: доли кадра, где дисплей (для раскрытия в игру) и кнопка на крышке.
{
  const sets = [
    { name: 'wide', viewport: { width: 1600, height: 1000 }, dpr: 1, quality: 78 },
    { name: 'narrow', viewport: { width: 390, height: 844 }, dpr: 2, quality: 74, mobile: true },
  ];
  const frames = [
    ['back', 0],
    ['side', 0.42],
    ['front', 1],
  ];
  const meta = {};
  for (const set of sets) {
    const ctx = await browser.newContext({ viewport: set.viewport, deviceScaleFactor: set.dpr, isMobile: !!set.mobile, hasTouch: !!set.mobile });
    const page = await ctx.newPage();
    await page.goto(`${base}/?full`);
    await page.waitForFunction(() => !!window.__desk, null, { timeout: 60000 });
    await page.evaluate(() => window.__desk.ready);
    await page.addStyleTag({
      content:
        '.hero__stage::after{display:none!important}.stage__hint,.stage__cta,.stage__chess,.lite-toggle{visibility:hidden!important}' +
        '.hero__copy,.hero__front,.site-nav{visibility:hidden!important}',
    });
    const stage = page.getByTestId('desk-stage');
    const box = await stage.boundingBox();
    meta[set.name] = { w: Math.round(box.width * set.dpr), h: Math.round(box.height * set.dpr) };
    for (const [name, e] of frames) {
      const r = await page.evaluate((e) => window.__desk.previewOrbit(e), e);
      await page.waitForTimeout(600);
      const jpg = await stage.screenshot({ type: 'jpeg', quality: set.quality });
      await writeFile(path.join(out, 'lite', `${set.name}-${name}.jpg`), jpg);
      const f = (v) => Math.round(v * 10000) / 10000;
      meta[set.name][name] = {
        screen: { x: f(r.screen.x / box.width), y: f(r.screen.y / box.height), w: f(r.screen.w / box.width), h: f(r.screen.h / box.height) },
        hint: { x: f(r.hint.x / box.width), y: f(r.hint.y / box.height) },
        // шахматы на столе: поверх них в облегчённом режиме та же ссылка «Открыть шахматы»
        chess: { x: f(r.chess.x / box.width), y: f(r.chess.y / box.height), w: f(r.chess.w / box.width), h: f(r.chess.h / box.height) },
      };
    }
    await ctx.close();
  }
  await writeFile(path.join(out, 'lite', 'lite.json'), `${JSON.stringify(meta, null, 2)}\n`);
}

await browser.close();
console.log('saved to', out);
