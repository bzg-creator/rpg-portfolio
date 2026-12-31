/**
 * Снимки для лендинга (нужен запущенный dev-сервер: npm run dev):
 *  - public/landing/village-dusk.webp — вся деревня в сумерках, 1 px = 1 px мира (640×480),
 *    из неё рисуется экран ноутбука и слой входа;
 *  - public/landing/lite/{wide,narrow}-{back,side,front}.webp + lite.json — облегчённый режим
 *    (без WebGL, Save-Data или по выбору посетителя): три ракурса стола, где на них дисплей и шахматы.
 * Запуск: node scripts/capture-previews.mjs [http://localhost:5180] [--desk-only] [--software]
 */
import { chromium } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? 'http://localhost:5180';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'landing');
await mkdir(path.join(out, 'lite'), { recursive: true });

const args = process.argv.includes('--software')
  ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'];
const browser = await chromium.launch({ args });

// 1. Деревня в сумерках
if (!process.argv.includes('--desk-only')) {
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
    return c.toDataURL('image/webp', 1).split(',')[1]; // качество 1 — без потерь
  }, `data:image/png;base64,${shot.toString('base64')}`);
  await writeFile(path.join(out, 'village-dusk.webp'), Buffer.from(b64, 'base64'));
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
  const captures = [];
  for (const set of sets) {
    const ctx = await browser.newContext({ viewport: set.viewport, deviceScaleFactor: set.dpr, isMobile: !!set.mobile, hasTouch: !!set.mobile });
    const page = await ctx.newPage();
    await page.goto(`${base}/?full`);
    await page.waitForFunction(() => !!window.__desk, null, { timeout: 60000 });
    await page.evaluate(async (dpr) => {
      await window.__desk.ready;
      await document.fonts.ready;
      window.__desk.stop();
      window.__desk.renderer.setPixelRatio(dpr);
    }, set.dpr);
    const stage = page.getByTestId('desk-stage');
    const box = await stage.boundingBox();
    meta[set.name] = { w: Math.round(box.width * set.dpr), h: Math.round(box.height * set.dpr) };
    for (const [name, e] of frames) {
      // Читаем канвас сразу после отрисовки, до очистки буфера WebGL. HTML-кнопки в кадр не попадают.
      const { r, webp, jpeg } = await page.evaluate(({ e, quality }) => {
        const r = window.__desk.previewOrbit(e);
        const canvas = window.__desk.renderer.domElement;
        const image = (type) => canvas.toDataURL(type, quality / 100).split(',')[1];
        return { r, webp: image('image/webp'), jpeg: image('image/jpeg') };
      }, { e, quality: set.quality });
      captures.push({ file: `${set.name}-${name}.webp`, image: webp });
      // этот же кадр — картинка ссылки в мессенджерах (og:image в index.html), там нужен JPEG
      if (set.name === 'wide' && name === 'front') captures.push({ file: 'wide-front.jpg', image: jpeg });
      const f = (v) => Math.round(v * 10000) / 10000;
      meta[set.name][name] = {
        screen: { x: f(r.screen.x / box.width), y: f(r.screen.y / box.height), w: f(r.screen.w / box.width), h: f(r.screen.h / box.height) },
        hint: { x: f(r.hint.x / box.width), y: f(r.hint.y / box.height) },
        chess: { x: f(r.chess.x / box.width), y: f(r.chess.y / box.height), w: f(r.chess.w / box.width), h: f(r.chess.h / box.height) },
        coffee: { x: f(r.coffee.x / box.width), y: f(r.coffee.y / box.height), w: f(r.coffee.w / box.width), h: f(r.coffee.h / box.height) },
      };
    }
    await ctx.close();
  }
  // Запись в public может вызвать перезагрузку Vite. Дождёмся всех ракурсов перед сохранением.
  for (const { file, image } of captures) {
    await writeFile(path.join(out, 'lite', file), Buffer.from(image, 'base64'));
  }
  await writeFile(path.join(out, 'lite', 'lite.json'), `${JSON.stringify(meta, null, 2)}\n`);
}

await browser.close();
console.log('saved to', out);
