/**
 * Проверка собранного сайта (после npm run build): ни одной ссылки на локальный адрес.
 * Заодно печатает, куда ведёт шахматный тренер: публичный адрес из VITE_CHESS_PROJECT_URL
 * (если переменная задана, адрес обязан быть в сборке) или пометка «ссылка появится после публикации».
 * Запуск: npm run build && npm run check:links
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const LOCAL = /\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?=[:/"'`]|$)/g;
const files = [];
async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else if (/\.(js|css|html|json|webmanifest|txt|map)$/.test(e.name)) files.push(p);
  }
}
await walk(dist);
let bad = 0;
let status = false;
const want = (process.env.VITE_CHESS_PROJECT_URL ?? '').trim();
let found = false;
for (const f of files) {
  const text = await readFile(f, 'utf8');
  for (const m of text.matchAll(LOCAL)) {
    bad++;
    console.error(`локальный адрес в ${path.relative(dist, f)}: …${text.slice(Math.max(0, m.index - 40), m.index + 40)}…`);
  }
  if (text.includes('Ссылка на сайт появится после публикации тренера')) status = true;
  if (want && text.includes(want)) found = true;
}
console.log(`файлов: ${files.length}, локальных адресов: ${bad}`);
if (want) console.log(found ? `шахматный тренер: ${want}` : `шахматный тренер: адрес ${want} в сборку не попал (локальный или не URL?)`);
else console.log(status ? 'шахматный тренер: адрес не задан, в карточке пометка о публикации' : 'шахматный тренер: пометка не найдена');
process.exit(bad || (want && !found) ? 1 : 0);
