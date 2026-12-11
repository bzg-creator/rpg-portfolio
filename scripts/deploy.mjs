// Выкладка портфолио на Vercel готовой сборкой.
//
// Картинки игры (StarterVillage, Tiny Tileset) нельзя класть в публичный репозиторий, поэтому
// Vercel не собирает сайт из GitHub (vercel.json: git.deploymentEnabled = false). Сайт собирается
// здесь, а на Vercel уходит только готовая папка dist в формате Build Output API:
//   .vercel/output/static/  — файлы сайта
//   .vercel/output/config.json
//
// Первый раз:  npx vercel login   и   npx vercel link   (привязать папку к проекту Vercel)
// Дальше:      npm run deploy            — на основной адрес
//              npm run deploy -- --preview — на временный адрес для проверки
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// fs.cpSync на Windows (Node 24, путь с кириллицей в OneDrive) молча завершает процесс с кодом 127,
// поэтому копируем папку сами, файл за файлом.
function copyDir(from, to) {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from, { withFileTypes: true })) {
    const a = join(from, e.name);
    const b = join(to, e.name);
    if (e.isDirectory()) copyDir(a, b);
    else copyFileSync(a, b);
  }
}

const preview = process.argv.includes('--preview');
const run = (cmd, env = {}) => execSync(cmd, { stdio: 'inherit', env: { ...process.env, ...env } });

if (!existsSync('.vercel/project.json')) {
  console.error('Папка не привязана к проекту Vercel. Выполните: npx vercel login, затем npx vercel link');
  process.exit(1);
}

// Адрес тренера из .env.production: его же видит Vite, и по нему проверяем сборку.
const env = Object.fromEntries(
  readFileSync('.env.production', 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^\s*VITE_[A-Z_]+=/.test(l))
    .map((l) => l.split('=').map((s) => s.trim())),
);
if (!env.VITE_CHESS_PROJECT_URL) console.warn('В .env.production нет VITE_CHESS_PROJECT_URL: кнопка шахмат поведет на карточку проекта.');

console.log('\n1/3 Сборка');
run('npm run build', env);
console.log('\n2/3 Проверка ссылок в сборке');
run('npm run check:links', env);

console.log('\n3/3 Отправка на Vercel');
rmSync('.vercel/output', { recursive: true, force: true });
mkdirSync('.vercel/output', { recursive: true });
copyDir('dist', '.vercel/output/static');
writeFileSync('.vercel/output/config.json', JSON.stringify({ version: 3 }, null, 2));
if (!existsSync('.vercel/output/static/index.html')) {
  console.error('Сборка не скопировалась в .vercel/output/static: деплой отменен.');
  process.exit(1);
}
run(`npx --yes vercel@69 deploy --prebuilt${preview ? '' : ' --prod'}`);
