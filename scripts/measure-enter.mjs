// Вход через ноутбук в полном режиме на настоящем GPU: отклик на «Открыть сайт», кадры подъезда,
// сколько держится кадр-заглушка до живой игры.
// Запуск: node scripts/measure-enter.mjs [url] [--wait=мс] (url по умолчанию — dev-сервер; сборка: http://localhost:4173/)
import { chromium } from '@playwright/test';

const url = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5180/';
const wait = Number(process.argv.find((a) => a.startsWith('--wait='))?.slice(7) ?? 0);
const b = await chromium.launch({ headless: false, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(`${url}?full`);
await p.waitForSelector('.stage--loaded', { timeout: 60000 });
await p.waitForTimeout(800);
await p.getByRole('button', { name: 'Открыть ноутбук' }).click();
await p.waitForSelector('[data-view=front]', { timeout: 15000 });
await p.waitForTimeout(wait);
const r = await p.evaluate(async () => {
  const cta = document.querySelector('.stage__cta');
  const canvasesBeforeClick = document.querySelectorAll('.game-canvas canvas').length;
  const t0 = performance.now();
  cta.click();
  const dts = [];
  let last = t0;
  await new Promise((res) => {
    const f = (t) => {
      dts.push(t - last);
      last = t;
      if (performance.now() - t0 < 1500) requestAnimationFrame(f);
      else res();
    };
    requestAnimationFrame(f);
  });
  return { canvasesBeforeClick, firstFrameMs: Math.round(dts[0]), maxFrameDuringDolly: Math.round(Math.max(...dts.slice(1))), over30: dts.slice(1).filter((d) => d > 30).length };
});
await p.waitForURL(/#\/play$/, { timeout: 15000 });
const t1 = Date.now();
await p.waitForSelector('[data-testid=portal]', { state: 'detached', timeout: 15000 });
console.log(JSON.stringify({ url, wait, ...r, holdAfterArrivalMs: Date.now() - t1 }));
await b.close();
