/**
 * Кадр глобуса для блока кофе на лендинге: public/coffee/globe.webp.
 * Нужен запущенный dev-сервер. Запуск: node scripts/capture-globe.mjs [http://localhost:5180]
 */
import { chromium } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const base = process.argv[2] ?? 'http://localhost:5180';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const png = path.join(root, 'e2e-artifacts', 'globe.png');
const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1480, height: 900 }, deviceScaleFactor: 1.3 });
await page.goto(`${base}/?full#coffee`);
await page.addStyleTag({
  content:
    '.origins > :not(.origins__stage), .origins__stage::after { visibility: hidden !important; } .origins__stage { left: 24% !important; right: -24% !important; }',
});
await page.waitForSelector('.origins__stage.is-ready', { timeout: 30000 });
await page.waitForTimeout(3600);
await page.screenshot({ path: png, clip: { x: 0, y: 110, width: 1480, height: 600 } });
await browser.close();
execFileSync('python', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], quality=80, method=6)', png, path.join(root, 'public', 'coffee', 'globe.webp')]);
