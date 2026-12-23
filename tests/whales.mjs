// Проверка сборщика короткого списка китов без сети: node tests/whales.mjs
import { build, picker, LEVELS, TOP } from '../tools/whales.mjs';
import { readFileSync } from 'node:fs';
const bad = [], row = (i, v, pm, vm) => ({ ethAddress: '0x' + i.toString(16).toUpperCase().padStart(40, '0'), accountValue: String(v), displayName: i % 2 ? 'Кит ' + i : null,
  windowPerformances: [['day', { pnl: '1.5', vlm: '1' }], ['week', { pnl: '2', vlm: '1' }], ['month', { pnl: String(pm), vlm: String(vm) }], ['allTime', { pnl: '3', vlm: '1' }]] });
const rows = []; for (let i = 1; i <= 1500; i++) rows.push(row(i, 2e5 + i * 5e3, i * 100.7, 1e7));
rows.push(row(9001, 8e6, 9e9, 9e12), row(9002, 8e6, -5, 1e7), row(9003, 8e6, 9e9, 0));   // маркет-мейкер, в минусе, не торгует
const d = build(rows, 123);
if (d.v !== 1 || d.t !== 123) bad.push('шапка');
for (const av of LEVELS) {
  const q = d.by[av], w = picker()(rows, av);
  if (!q || q.L.length !== Math.min(TOP, w.L.length) || q.mm !== 1) bad.push(`порог ${av}: ${q && q.L.length}, маркет-мейкеров ${q && q.mm}`);
  if (q.L.some((x, i) => x.a !== w.L[i].a || !/^0x[0-9a-f]{40}$/.test(x.a) || x.av < av - 1 || !Number.isInteger(x.pm))) bad.push(`порог ${av}: порядок или поля`);
}
for (const x of [null, [], rows.slice(0, 50)]) { try { build(x); bad.push('принял короткий список'); } catch { /* так и надо */ } }
// пороги на сайте и в сборщике одни и те же — иначе сайт молча вернётся к 40 МБ
const src = readFileSync(new URL('../src/js/06-onchain.js', import.meta.url), 'utf8'), m = /abSeg\('whav',(\[\[.*?\]\])/.exec(src);
const site = m ? [...m[1].matchAll(/\[([\d.e]+),/g)].map(x => +x[1]) : [];
if (site.join() !== LEVELS.join()) bad.push(`пороги на сайте ${site} и в сборщике ${LEVELS}`);
console.log(bad.length ? 'СЛОМАНО: ' + bad.join(' | ') : 'Список китов: сборщик в порядке'); process.exit(bad.length ? 1 : 0);
