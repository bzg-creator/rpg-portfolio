// «Сыграть в шахматы» на реальном GPU: где стоит кнопка, сколько идут подлёт к доске и ход пешки,
// когда открывается сайт тренера, и что «Назад» возвращает стол с пешкой на e2 (ход можно повторить).
// Запуск при работающих `npm run dev` (:5180) и тренере (`npm --prefix chess-trainer run dev`, :5190):
//   node scripts/measure-chess.mjs [--mobile] [--lite] [--reduced] [--front] [url]
// Снимки — e2e-artifacts/screenshots/chess-<режим>-*.png.
import { chromium } from '@playwright/test';

const mobile = process.argv.includes('--mobile');
const lite = process.argv.includes('--lite');
const reduced = process.argv.includes('--reduced');
const front = process.argv.includes('--front');
// --timing: без снимка крупного плана посреди перехода (снимок на GPU сам тормозит кадры и растягивает замер)
const timing = process.argv.includes('--timing');
const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5180/';
const tag = `${mobile ? 'mobile' : 'desktop'}-${lite ? 'lite' : '3d'}${reduced ? '-reduced' : ''}${front ? '-front' : ''}`;
const shot = (n) => `e2e-artifacts/screenshots/chess-${tag}-${n}.png`;

const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const context = await browser.newContext({
  viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  reducedMotion: reduced ? 'reduce' : 'no-preference',
  ...(mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const stage = page.getByTestId('desk-stage');
const play = page.getByTestId('desk-chess');
const press = (loc) => (mobile ? loc.tap() : loc.click());
const out = {};

await page.goto(base + (lite ? '?lite' : '?full'));
if (lite) await page.waitForSelector('[data-mode="lite"] button.stage__hint:not([hidden])', { timeout: 30000 });
else await page.waitForSelector('.stage--loaded', { timeout: 60000 });
await page.waitForTimeout(800);

if (!lite) {
  // зазор между набором и ноутбуком в плане (м) и стоит ли доска на столе
  out.clearance = await page.evaluate(() => {
    const scene = window.__desk.scene;
    let laptop = null;
    let chess = null;
    scene.traverse((o) => {
      if (o.name === 'Base' && !laptop) {
        let r = o;
        while (r.parent && r.parent !== scene) r = r.parent;
        laptop = r;
      }
      if (o.isInstancedMesh && !chess) chess = o.parent;
    });
    const anyGeo = chess.children.find((c) => c.geometry).geometry;
    anyGeo.computeBoundingBox();
    const Box3 = anyGeo.boundingBox.constructor;
    // габариты корпуса и крышки: без меша экрана и мелочей, они внутри
    const lb = new Box3().setFromObject(laptop);
        // рамка — самый широкий короб набора
    const board = chess.children.filter((c) => c.isMesh && !c.isInstancedMesh && c.geometry.parameters?.depth > 0).sort((a, b) => b.geometry.parameters.width - a.geometry.parameters.width)[0];
    const cb = new Box3().setFromObject(board);
    const dx = Math.max(cb.min.x - lb.max.x, lb.min.x - cb.max.x);
    const dz = Math.max(cb.min.z - lb.max.z, lb.min.z - cb.max.z);
    return { gapX: +dx.toFixed(3), gapZ: +dz.toFixed(3), separate: dx > 0 || dz > 0, boardBottom: +cb.min.y.toFixed(4), deskTop: 0.75 };
  });
}

if (front) {
  await press(page.getByRole('button', { name: 'Открыть ноутбук' }));
  await page.waitForFunction(() => document.querySelector('[data-testid="desk-stage"]')?.getAttribute('data-view') === 'front', null, { timeout: 30000 });
  await page.waitForTimeout(500);
}

await play.waitFor({ state: 'visible' });
await play.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
out.button = await play.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), docked: el.classList.contains('stage__play--docked') };
});
await page.screenshot({ path: shot('1-button') });

// подлёт и ход: журнал кадров внутри страницы; сайт тренера придерживаем на 1,5 с, чтобы снять крупный план
let release;
const held = new Promise((r) => (release = r));
await page.route('http://localhost:5190/**', async (route) => {
  if (route.request().isNavigationRequest()) await Promise.race([held, new Promise((r) => setTimeout(r, 1500))]);
  await route.continue();
});
await page.evaluate(() => {
  const w = window;
  w.__chessLog = { t0: 0, chess: 0, arrived: 0, moved: 0, unload: 0 };
  const el = document.querySelector('[data-testid="desk-stage"]');
  const btn = document.querySelector('[data-testid="desk-chess"]');
  btn.addEventListener('pointerdown', () => (w.__chessLog.t0 ||= performance.now()), { capture: true });
  btn.addEventListener('click', () => (w.__chessLog.t0 ||= performance.now()), { capture: true });
  new MutationObserver(() => {
    if (el.getAttribute('data-view') === 'chess' && !w.__chessLog.chess) w.__chessLog.chess = performance.now();
  }).observe(el, { attributes: true, attributeFilter: ['data-view'] });
  let last = null;
  let moving = false;
  const tick = () => {
    const d = w.__desk;
    if (d) {
      const c = d.camera.position;
      const key = `${c.x.toFixed(4)},${c.y.toFixed(4)},${c.z.toFixed(4)}`;
      // остановка — первый неподвижный кадр после того, как камера в виде chess тронулась
      if (w.__chessLog.chess && last && key !== last) moving = true;
      if (moving && key === last && !w.__chessLog.arrived) w.__chessLog.arrived = performance.now();
      last = key;
      if (d.pawnMoves > 0 && !w.__chessLog.moved) w.__chessLog.moved = performance.now();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.addEventListener('beforeunload', () => {
    w.__chessLog.unload = performance.now();
    sessionStorage.setItem('chessLog', JSON.stringify(w.__chessLog));
  });
});
const nav = page.waitForURL('http://localhost:5190/**', { timeout: 20000, waitUntil: 'commit' });
await press(play);
const tPress = Date.now();
// повторное нажатие во время подлёта ничего не запускает
await page.waitForTimeout(250);
await play.click({ force: true, noWaitAfter: true, timeout: 1000 }).catch(() => undefined);
// крупный план: камера стоит, пешка уже на e3 (3D, ≈1,65 с) или кадр приближен (облегчённый, ≈0,6 с);
// переход начинается сразу после этого, поэтому снимок — до него
await page.waitForTimeout(Math.max(0, (lite ? 600 : 1650) - (Date.now() - tPress)));
if (!timing) await page.screenshot({ path: shot('2-closeup') });
release();
await nav;
await page.waitForLoadState('domcontentloaded');
const trainerTitle = await page.getByRole('heading', { name: 'Шахматные дебюты' }).isVisible({ timeout: 20000 }).catch(() => false);
await page.screenshot({ path: shot('3-trainer') });
out.trainer = { url: page.url(), heading: trainerTitle };

// «Назад»: стол снова на месте, пешка на e2, ход можно сыграть ещё раз
await page.unroute('http://localhost:5190/**');
await page.goBack();
await stage.waitFor();
await page.waitForFunction(() => ['back', 'front'].includes(document.querySelector('[data-testid="desk-stage"]')?.getAttribute('data-view') ?? ''), null, { timeout: 60000 });
const log = await page.evaluate(() => JSON.parse(sessionStorage.getItem('chessLog') ?? 'null'));
const fromCache = await page.evaluate(() => !!window.__chessLog);
out.back = {
  view: await stage.getAttribute('data-view'),
  restoredFromCache: fromCache,
  pawnMoves: lite ? null : await page.evaluate(() => window.__desk?.pawnMoves ?? null),
};
if (log && log.t0) {
  const r = (v) => (v ? Math.round(v - log.t0) : null);
  out.timeline = { chessView: r(log.chess), cameraStopped: r(log.arrived), pawnMoved: r(log.moved), leavePage: r(log.unload) };
}
await page.waitForTimeout(600);
await page.screenshot({ path: shot('4-back') });

// второй раз: снова подлёт и ход, снова тренер
const nav2 = page.waitForURL('http://localhost:5190/**', { timeout: 20000, waitUntil: 'commit' });
await play.waitFor({ state: 'visible', timeout: 30000 });
await press(play);
await nav2;
out.second = { url: page.url() };
out.errors = errors;
console.log(JSON.stringify(out, null, 2));
await browser.close();
