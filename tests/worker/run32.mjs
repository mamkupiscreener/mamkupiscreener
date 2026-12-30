// «Проснувшаяся» монета: оборот проходит $5M как раз во время пампа — сигнал приходит сразу, а не через 15 минут.
// И объём, спрятанный суточной суммой (вчера в это время было бурно), находится по минутным свечам
import { W, DB, env, load, eq, done, clock } from './lib.mjs';
const mod = await load('srvScan'), scan = async () => { let p; mod.default.scheduled({ scheduledTime: Date.now() }, env, { waitUntil: (x) => (p = x) }); await p; }; let px = {}, K = {}, asked = [];
W.http['okx.com/api/v5/market/tickers'] = () => ({ data: Object.entries(px).map(([s, [p, usd]]) => ({ instId: s.replace('USDT', '-USDT-SWAP'), last: String(p), volCcy24h: String(usd / p) })) });
W.http['market/candles'] = (u) => { const s = /instId=(\w+)-USDT/.exec(u)[1] + 'USDT'; asked.push(s); return { code: '0', data: K[s] ? K[s]() : [] }; };
// 40 минут свечей: цена стояла, за последние 5 минут выросла; hot — во сколько раз минута тяжелее обычной
const bars = (p, up, usd, hot) => () => { const m0 = Math.floor(Date.now() / 6e4) * 6e4; return [...Array(40)].map((_, i) => { const k = 39 - i, c = k < 5 ? p * (1 + up * (5 - k) / 5) : p; return [String(m0 - k * 6e4), c, c * 1.0005, c * 0.9995, c, 1, 1, usd / 1440 * (k < 5 ? hot : 1), '1'].map(String); }).reverse(); };
// имя: [цена, оборот $] в минуту i
const at = (i) => { const g = Math.max(0, i - 16); return {
  WAKEUSDT: [1 + g * 0.013, 4e6 + g * 4e5], SMALLUSDT: [1 + g * 0.013, 2e6 + g * 1e5], CALMUSDT: [1, 9e7],
  HIDEUSDT: [1 + g * 0.013, 4e7 - i * 1e5], THINUSDT: [1 + g * 0.013, 4e7 - i * 1e5] }; };
K.HIDEUSDT = bars(1, 0.052, 4e7, 8); K.THINUSDT = bars(1, 0.052, 4e7, 1);
const got = {}; let n = 0;
for (let i = 0; i <= 20; i++) { px = at(i); W.sent.length = 0; await scan(); for (const x of W.sent) for (const m of String(x.text || x.caption || '').matchAll(/<code>(\w+)<\/code>/g)) { if (!got[m[1]]) got[m[1]] = i; n++; } clock.d += 6e4; }
eq('проснувшаяся монета: сигнал в минуты пампа', got.WAKE >= 18 && got.WAKE <= 20, true);
eq('оборот меньше $5M — молчим', got.SMALL, undefined);
eq('спрятанный объём найден по свечам', got.HIDE >= 18 && got.HIDE <= 20, true);
eq('по свечам объёма нет — молчим', [got.THIN, asked.includes('THINUSDT')], [undefined, true]);
eq('спокойная монета: ни сигнала, ни запроса свечей', [got.CALM, asked.includes('CALMUSDT')], [undefined, false]);
done();
