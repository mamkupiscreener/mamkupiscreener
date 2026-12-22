// Сборка сайта: src/index.html + части из src/ → index.html (его и отдаёт GitHub Pages).
// node build.mjs          — собрать
// node build.mjs --check  — проверить, что index.html собран из текущих src/ (код 1, если правили не там)
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.dirname(fileURLToPath(import.meta.url)), src = path.join(root, 'src'), out = path.join(root, 'index.html');
const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8').replace(/^@@include (.+)\n/gm, (_, f) => fs.readFileSync(path.join(src, f.trim()), 'utf8'));
if (process.argv.includes('--check')) {
  if (fs.readFileSync(out, 'utf8') !== html) { console.error('index.html не совпадает со сборкой. Правьте файлы в src/ и запустите: node build.mjs'); process.exit(1); }
  console.log('index.html собран из src/');
} else { fs.writeFileSync(out, html); console.log('index.html: ' + Math.round(Buffer.byteLength(html) / 1024) + ' КБ'); }
