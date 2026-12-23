// Проверка сборщика таблицы плеч без сети: node tests/leverage.mjs
import { build } from '../tools/leverage.mjs';
const bad = [], br = (l, m, f) => ({ bracketNotionalFloor: f, maxOpenPosLeverage: l, bracketMaintenanceMarginRate: m });
const list = Array.from({ length: 300 }, (_, i) => ({ symbol: `C${i}USDT`, riskBrackets: [br(10, .05, 5e4), br(i % 2 ? 20 : 75, i % 2 ? .025 : .01, 0)] }));
list.push({ symbol: 'BTCUSDC', riskBrackets: [br(125, .004, 0)] }, { symbol: 'BADUSDT', riskBrackets: [br(0, .1, 0)] }, { symbol: 'EMPTYUSDT', riskBrackets: [] }, null);
const d = build(list, 7), all = d.g.flatMap(x => x[2].split(' '));
if (d.v !== 1 || d.t !== 7 || d.g.length !== 2 || d.g[0][0] !== 75 || d.g[0][1] !== .01 || d.g[1][0] !== 20) bad.push('группы ' + JSON.stringify(d.g.map(x => x.slice(0, 2))));
if (all.length !== 300 || new Set(all).size !== 300 || !all.includes('C5')) bad.push('монеты ' + all.length);
for (const x of [null, [], list.slice(0, 50)]) { try { build(x); bad.push('принял короткую таблицу'); } catch { /* так и надо */ } }
console.log(bad.length ? 'СЛОМАНО: ' + bad.join(' | ') : 'Таблица плеч: сборщик в порядке'); process.exit(bad.length ? 1 : 0);
