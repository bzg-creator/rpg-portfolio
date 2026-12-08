/**
 * Снимок шахматного тренера для карточки проекта: public/projects/chess-trainer.jpg.
 * Нужен запущенный тренер (cd chess-trainer && npm run dev → http://localhost:5190).
 * Запуск: node scripts/capture-chess.mjs [http://localhost:5190]
 */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base = (process.argv[2] ?? 'http://localhost:5190').replace(/\/$/, '');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public', 'projects');
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
// теория ферзевого гамбита: доска, ветки и пояснение к ходу
await page.goto(`${base}/learn/queens-gambit?tab=theory`);
await page.locator('.board').waitFor();
for (let i = 0; i < 3; i++) await page.getByTestId('theory-next').click();
await page.getByTestId('theory-note').waitFor();
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(out, 'chess-trainer.jpg'), type: 'jpeg', quality: 82 });
await browser.close();
console.log('saved', path.join(out, 'chess-trainer.jpg'));
