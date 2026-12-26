/**
 * Урок на лендинге берёт ходы и пояснения из шахматного тренера: копируем их, чтобы тексты не расходились.
 * Запуск после правок в chess-trainer/data/lessons: node scripts/sync-chess.mjs
 * Список уроков держим в пределах того, что уже опубликовано на сайте тренера: кнопка ведёт на этот же урок.
 */
import { copyFile, cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lessons = ['queens-gambit', 'italian', 'sicilian'];
await mkdir(path.join(root, 'src/chess/lessons'), { recursive: true });
for (const slug of lessons) {
  await copyFile(path.join(root, `chess-trainer/data/lessons/${slug}.json`), path.join(root, `src/chess/lessons/${slug}.json`));
}
await cp(path.join(root, 'chess-trainer/public/pieces'), path.join(root, 'public/chess'), { recursive: true });
console.log('готово:', lessons.join(', '));
