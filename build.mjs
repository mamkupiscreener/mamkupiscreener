// Сборка сайта: src/index.html + части из src/ → index.html (его и отдаёт GitHub Pages).
// node build.mjs          — собрать
// node build.mjs --check  — проверить, что index.html собран из текущих src/ (код 1, если правили не там)
import fs from 'fs'; import crypto from 'crypto'; import path from 'path'; import { fileURLToPath } from 'url'; import os from 'os'; import { spawnSync } from 'child_process';
const root = path.dirname(fileURLToPath(import.meta.url)), src = path.join(root, 'src'), out = path.join(root, 'index.html');
// Защита от чужого кода (CSP): браузер выполнит только наши скрипты — их отпечатки посчитаны при сборке. Даже если вредный текст
// (имя монеты, ник, название листинга) попадёт в страницу как разметка, выполниться он не сможет, и ключи с входом не украсть
const csp = (h, rules) => {
  const hs = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  const tag = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; object-src 'none'; form-action 'none'; script-src ${hs.join(' ')} ${rules}">`;
  h = h.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''); return h.replace(/<meta charset="utf-8">/i, (m) => m + tag);
};
const GF = 'https://fonts.googleapis.com', CSP = {
  'index.html': `https://telegram.org/js/; worker-src blob:; style-src 'unsafe-inline' ${GF}; font-src https://fonts.gstatic.com data:; img-src 'self' https: data: blob:; media-src 'self' https: data: blob:; connect-src 'self' https: wss: data: blob: ws://127.0.0.1:* ws://localhost:*; frame-src 'self' https://oauth.telegram.org https://*.instagram.com https://*.facebook.com https://*.tiktok.com`,
  'app.html': `https://telegram.org/js/; style-src 'unsafe-inline' ${GF}; font-src https://fonts.gstatic.com data:; img-src 'self' https: data: blob:; connect-src https:`,
  'game.html': `; style-src 'unsafe-inline' https://cdn.jsdelivr.net; font-src https://cdn.jsdelivr.net data:; img-src 'self' https: data: blob:; media-src 'self' data: blob:; connect-src https:`,
};
let html = fs.readFileSync(path.join(src, 'index.html'), 'utf8').replace(/^@@include (.+)\n/gm, (_, f) => fs.readFileSync(path.join(src, f.trim()), 'utf8'));
// Все части — один общий скрипт. Две функции с одинаковым именем браузер молча схлопнет в последнюю, и чужая вкладка сломается —
// разбираем скрипт строго, как модуль: там повтор имени (как и любая опечатка) — ошибка
{ const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n;\n'), t = path.join(os.tmpdir(), `mks-${process.pid}.mjs`);
  fs.writeFileSync(t, js); const r = spawnSync(process.execPath, ['--check', t], { encoding: 'utf8' }); fs.unlinkSync(t);
  if (r.status) { const e = /SyntaxError: .*/.exec(r.stderr), l = /\.mjs:\d+\n(.*)/.exec(r.stderr); console.error('Скрипт сломан: ' + (e ? e[0] : r.stderr.slice(0, 300)) + (l ? '\n  ' + l[1].slice(0, 160) : '')); process.exit(1); } }
html = csp(html, CSP['index.html']);
const other = ['app.html', 'game.html'].map((f) => { const p = path.join(root, f), was = fs.readFileSync(p, 'utf8'); return { f, p, was, now: csp(was, CSP[f]) }; });
if (process.argv.includes('--check')) {
  for (const o of other) if (o.was !== o.now) { console.error(o.f + ': отпечаток скрипта устарел — браузер его не выполнит. Запустите: node build.mjs'); process.exit(1); }
  if (fs.readFileSync(out, 'utf8') !== html) { console.error('index.html не совпадает со сборкой. Правьте файлы в src/ и запустите: node build.mjs'); process.exit(1); }
  console.log('index.html собран из src/');
} else { for (const o of other) if (o.was !== o.now) fs.writeFileSync(o.p, o.now); fs.writeFileSync(out, html); console.log('index.html: ' + Math.round(Buffer.byteLength(html) / 1024) + ' КБ'); }
