// Замер облёта стола после клика «Открыть ноутбук»: когда камера тронулась, где она через 3 с, когда встала,
// когда появилась «Открыть сайт», и второй клик (подъезд к экрану). Загрузка модели в замер не входит:
// отсчёт идёт от клика по уже загруженной сцене.
// Запуск при работающем `npm run dev`:
//   node scripts/measure-orbit.mjs [--mobile] [--lite] [--video] [--headed]
import { chromium } from '@playwright/test';

const mobile = process.argv.includes('--mobile');
const lite = process.argv.includes('--lite');
const video = process.argv.includes('--video');
const headed = process.argv.includes('--headed');
const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5180/';
const url = base + (lite ? '?lite' : '?full');
const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const tag = `${mobile ? 'mobile' : 'desktop'}-${lite ? 'lite' : '3d'}`;

const browser = await chromium.launch({ headless: !headed, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const context = await browser.newContext({
  viewport,
  reducedMotion: 'no-preference',
  ...(mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
  ...(video ? { recordVideo: { dir: `e2e-artifacts/video/orbit-${tag}`, size: viewport } } : {}),
});
const page = await context.newPage();
const pageT0 = Date.now();
await page.goto(url);
const loadStart = Date.now();
if (lite) await page.waitForSelector('[data-mode="lite"] button.stage__hint:not([hidden])', { timeout: 30000 });
else await page.waitForSelector('.stage--loaded', { timeout: 60000 });
const loadMs = Date.now() - loadStart;
await page.waitForTimeout(800);

const hint = page.locator('button.stage__hint');
await hint.scrollIntoViewIfNeeded();

// журнал кадров: положение камеры (3D) или прозрачность кадров (облегчённый режим), ракурс и кнопка
await page.evaluate((lite) => {
  const w = window;
  w.__orbitLog = [];
  w.__orbitT0 = 0;
  const stage = document.querySelector('[data-testid="desk-stage"]');
  const cta = () => document.querySelector('.stage__cta');
  const sample = () => {
    const t = performance.now();
    const e = { t, view: stage?.getAttribute('data-view'), cta: !!cta() && !cta().hidden };
    if (lite) {
      const imgs = [...document.querySelectorAll('.stage__still')];
      e.op = imgs.map((i) => +getComputedStyle(i).opacity.slice(0, 5));
    } else {
      const c = w.__desk?.camera ?? w.__desk?.['camera'];
      if (c) e.p = [c.position.x, c.position.y, c.position.z];
    }
    w.__orbitLog.push(e);
    w.__orbitRaf = requestAnimationFrame(sample);
  };
  w.__orbitRaf = requestAnimationFrame(sample);
  document.querySelector('button.stage__hint')?.addEventListener('click', () => (w.__orbitT0 = performance.now()), { capture: true, once: true });
}, lite);

const clickAtMs = Date.now() - pageT0;
if (mobile) await hint.tap();
else await hint.click();
await page.waitForTimeout(3000);
const at3 = await page.evaluate(() => document.querySelector('[data-testid="desk-stage"]')?.getAttribute('data-view'));
await page.waitForTimeout(lite ? 2000 : 4500);

const turn = await page.evaluate((lite) => {
  const w = window;
  const log = w.__orbitLog.filter((e) => e.t >= w.__orbitT0);
  const t0 = w.__orbitT0;
  const sig = (e) => (lite ? e.op.join(',') : e.p?.map((v) => v.toFixed(5)).join(','));
  let start = null;
  let end = null;
  for (let i = 1; i < log.length; i++) {
    if (sig(log[i]) !== sig(log[i - 1])) {
      start ??= log[i].t - t0;
      end = log[i].t - t0;
    }
  }
  const front = log.find((e) => e.view === 'front');
  const ctaOn = log.find((e) => e.cta);
  const r = {
    firstFrameAfterClickMs: log[1] ? Math.round(log[1].t - t0) : null,
    motionStartMs: start && Math.round(start),
    motionStopMs: end && Math.round(end),
    viewFrontAtMs: front && Math.round(front.t - t0),
    ctaVisibleAtMs: ctaOn && Math.round(ctaOn.t - t0),
  };
  if (!lite) {
    // угловая скорость облёта вокруг экрана ноутбука, z = −0.163 (°/с) по полусекундам: путь за интервал / время интервала
    const pts = log.filter((e) => e.p).map((e) => ({ t: e.t - t0, a: (Math.atan2(e.p[0], e.p[2] + 0.16265) * 180) / Math.PI }));
    const angAt = (ms) => {
      const i = pts.findIndex((x) => x.t >= ms);
      if (i <= 0) return i === 0 ? pts[0].a : pts[pts.length - 1].a;
      const p0 = pts[i - 1];
      const p1 = pts[i];
      return p0.a + ((p1.a - p0.a) * (ms - p0.t)) / (p1.t - p0.t);
    };
    const bins = [];
    for (let s = 0; s < 7; s += 0.5) bins.push(+Math.abs((angAt((s + 0.5) * 1000) - angAt(s * 1000)) / 0.5).toFixed(1));
    r.degPerSecByHalfSecond = bins;
    r.totalDeg = +Math.abs(angAt(7000) - angAt(0)).toFixed(1);
    r.progressAt3s = +(Math.abs(angAt(3000) - angAt(0)) / r.totalDeg).toFixed(2);
    const mid = bins.slice(2, 9);
    r.midSpeedMaxOverMin = +(Math.max(...mid) / Math.min(...mid)).toFixed(2);
    const dts = log.slice(1).map((e, i) => e.t - log[i].t).filter((_, i) => log[i].t - t0 < 6200);
    r.frameP95 = +[...dts].sort((a, b) => a - b)[Math.floor(dts.length * 0.95)].toFixed(1);
    r.frameMax = +Math.max(...dts).toFixed(1);
  } else {
    r.opacityAt = [500, 1500, 2500, 3300, 4200].map((ms) => {
      const e = log.find((x) => x.t - t0 >= ms);
      return { ms, back_side_front: e?.op };
    });
  }
  cancelAnimationFrame(w.__orbitRaf);
  return r;
}, lite);

// второй клик: подъезд к экрану и вход в деревню
const cta = page.locator('.stage__cta');
const t1 = Date.now();
if (mobile) await cta.tap();
else await cta.click();
await page.waitForFunction(() => document.querySelector('[data-testid="desk-stage"]')?.getAttribute('data-view') === 'entering', null, { timeout: 5000 });
const enteringMs = Date.now() - t1;
await page.waitForFunction(() => location.hash.includes('play') || !!document.querySelector('.portal'), null, { timeout: 15000 });
const portalMs = Date.now() - t1;
await page.waitForTimeout(lite ? 1500 : 2500);

console.log(JSON.stringify({ tag, url, viewport, loadMs, clickAtMs, viewAt3s: at3, turn, secondClick: { enteringMs, portalOrGameMs: portalMs } }, null, 1));
await context.close();
if (video) console.error('video:', await page.video()?.path());
await browser.close();
