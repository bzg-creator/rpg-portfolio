// Замер плавности камеры лендинга на настоящем GPU: время кадров и скорость камеры во время облёта и подъезда.
// Запуск при работающем `npm run dev`: node scripts/measure-camera.mjs [--headed]
import { chromium } from '@playwright/test';

const headed = process.argv.includes('--headed');
const url = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5180/';
const browser = await chromium.launch({ headless: !headed, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const video = process.argv.includes('--video');
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...(video ? { recordVideo: { dir: 'e2e-artifacts/video/camera', size: { width: 1440, height: 900 } } } : {}) });
const page = await context.newPage();
await page.goto(url);
await page.waitForSelector('.stage--loaded', { timeout: 60000 });
await page.waitForTimeout(1200);

const gpu = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const e = gl?.getExtension('WEBGL_debug_renderer_info');
  return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown';
});

async function record(action, ms) {
  return page.evaluate(async ({ action, ms }) => {
    const d = window.__desk;
    const R = d.renderer;
    const log = [];
    const orig = R.render;
    R.render = function (s, c) {
      const t = performance.now();
      orig.call(R, s, c);
      log.push({ t, x: c.position.x, y: c.position.y, z: c.position.z, r: performance.now() - t, s: d.lastScreenDraw, f: c.getWorldDirection(new c.position.constructor()).toArray() });
    };
    // долгие задачи главного потока
    const longs = [];
    const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => longs.push(Math.round(e.duration))));
    try { po.observe({ type: 'long-animation-frame', buffered: false }); } catch { po.observe({ type: 'longtask' }); }
    document.querySelector(action).click();
    await new Promise((r) => setTimeout(r, ms));
    R.render = orig;
    po.disconnect();
    const dts = log.slice(1).map((v, i) => v.t - log[i].t);
    const sp = log.slice(1).map((v, i) => Math.hypot(v.x - log[i].x, v.y - log[i].y, v.z - log[i].z) / (v.t - log[i].t) * 1000);
    // угловая скорость направления взгляда, °/с
    const ang = log.slice(1).map((v, i) => {
      const a = v.f, b = log[i].f;
      const dot = Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
      return (Math.acos(dot) * 180) / Math.PI / (v.t - log[i].t) * 1000;
    });
    // «рывок»: скачок скорости между соседними кадрами относительно пика
    const peak = Math.max(...sp);
    const jumps = sp.slice(1).map((v, i) => Math.abs(v - sp[i]) / (peak || 1));
    const moving = sp.filter((v) => v > 0.001).length;
    const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
    return {
      frames: log.length,
      dtAvg: +(dts.reduce((a, b) => a + b, 0) / dts.length).toFixed(1),
      dtP95: +pct(dts, 0.95).toFixed(1),
      dtMax: +Math.max(...dts).toFixed(1),
      over25: dts.filter((x) => x > 25).length,
      renderMax: +Math.max(...log.map((v) => v.r)).toFixed(1),
      speedPeak: +peak.toFixed(2),
      angPeak: +Math.max(...ang).toFixed(0),
      angStepMaxDeg: +Math.max(...log.slice(1).map((v, i) => (Math.acos(Math.min(1, v.f[0] * log[i].f[0] + v.f[1] * log[i].f[1] + v.f[2] * log[i].f[2])) * 180) / Math.PI)).toFixed(2),
      minDt: +Math.min(...dts).toFixed(2),
      maxJump: +Math.max(...jumps).toFixed(3),
      movingFrames: moving,
      speedCurve: sp.filter((_, i) => i % 4 === 0).map((v) => +v.toFixed(2)),
      angCurve: ang.filter((_, i) => i % 4 === 0).map((v) => Math.round(v)),
      longFrames: longs,
      stalls: dts.map((v, i) => [i, Math.round(v), Math.round(log[i].t - log[0].t), log[i + 1].s !== log[i].s ? 'screen' : '']).filter((s) => s[1] > 30),
      dtSeq: dts.slice(0, 40).map((v) => Math.round(v)),
    };
  }, { action, ms });
}

const turn = await record('button.stage__hint', 3200);
await page.waitForTimeout(4000); // посетитель читает экран — за это время прогревается игра
const dolly = await record('.stage__cta', 2200);
console.log(JSON.stringify({ gpu, turn, dolly }, null, 1));
await context.close();
if (video) console.error('видео:', await page.video()?.path());
await browser.close();
