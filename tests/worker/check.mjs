// Прогон всех сценариев воркера с проверкой результата. Запуск: node tests/worker/check.mjs — код 1, если что-то сломалось.
import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.dirname(fileURLToPath(import.meta.url)); process.chdir(dir);
// старые сценарии только печатают: здесь записано, что они обязаны напечатать (n — сколько сообщений ушло)
const imp1 = '▲ +2.5% за минуту', imp5 = '▲ +2.6% за 5 мин';
const WANT = {
  'run.mjs': { n: 7, has: ['проход 1 (тихий): в базе 5 отправлено 0', 'Листинг на Binance</b>: <code>KITE', 'Листинг на Bybit</b>: <code>ABC</code>, <code>AB2</code>, <code>AB3</code>, <code>AB4</code>, <code>AB5</code>, <code>AB6</code>, <code>AB7</code>', '… и ещё 3', 'Листинг на Upbit</b>: <code>API3', 'Делистинг на OKX</b>: <code>ZKJ</code>, <code>NAVX</code>, <code>J</code>, <code>RVN</code>', 'Делистинг на Binance</b>: <code>PNUT', 'Снято предупреждение о делистинге на Upbit</b>: <code>EGLD', 'пометку «под риском»'], not: ['INIT'] },
  'run2.mjs': { n: 1, has: ['у 3 монет', '<code>AAA</code> −0.400%', '<code>FFF</code> +0.300%'], not: ['CCC', 'DDD'] },
  'run3.mjs': { n: 1, has: [imp1] }, 'run5.mjs': { n: 0 }, 'run6.mjs': { n: 1, has: [imp5] }, 'run7.mjs': { n: 0 }, 'run8.mjs': { n: 0 }, 'run9.mjs': { n: 1, has: [imp5] },
  'run4.mjs': { has: ['sym DOGEUSDT PEPEUSDT', 'muted DOGE true XRP false', 'imp muted true', 'after unmute DOGE false'] },
  'run10.mjs': { n: 1, has: ['Отскок: перед этим упала на 17.3%'] }, 'run11.mjs': { n: 1, has: ['OKX попыток 3', imp1] }, 'run13.mjs': { n: 1, has: ['OKX попыток 4', imp1] },
  'run14.mjs': { n: 3, has: ['выплата через 9 мин', '<code>CFX</code> −0.892%', '<code>ZZZ</code> +0.400%'] },
};
fs.copyFileSync('../../worker/worker.js', 'w.mjs');
const run = (f) => new Promise((ok) => { let o = ''; const p = spawn('node', ['--import', './freeze.mjs', f]), t = setTimeout(() => { o += '\nFAIL завис'; p.kill('SIGKILL'); }, 60e3); p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d));
  p.on('close', (c) => { clearTimeout(t); const w = WANT[f], e = []; if (c !== 0) e.push('код ' + c); if (/^FAIL/m.test(o)) e.push('FAIL');
    if (w) { const n = [...o.matchAll(/отправлено (\d+)/g)].pop(); if (w.n != null && (!n || +n[1] !== w.n)) e.push(`отправлено ${n && n[1]}, ждали ${w.n}`); for (const h of w.has || []) if (!o.includes(h)) e.push('нет «' + h + '»'); for (const h of w.not || []) if (o.includes(h)) e.push('лишнее «' + h + '»'); }
    else if (!/^OK/m.test(o)) e.push('сценарий ничего не проверил');
    console.log(e.length ? 'FAIL' : 'OK  ', f, e.join('; ')); if (e.length) console.log(o.slice(0, 3000)); ok(!e.length); }); });
const Q = fs.readdirSync('.').filter((f) => /^run\d*\.mjs$/.test(f)).sort((a, b) => (parseInt(a.slice(3)) || 0) - (parseInt(b.slice(3)) || 0)); let bad = 0, N = Q.length;
await Promise.all([1, 2, 3, 4].map(async () => { while (Q.length) if (!(await run(Q.shift()))) bad++; }));
fs.rmSync('w.mjs', { force: true }); console.log(bad ? `\nСломано: ${bad} из ${N}` : `\nВоркер: все ${N} сценариев зелёные`); process.exit(bad ? 1 : 0);
