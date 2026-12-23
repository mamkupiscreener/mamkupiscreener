// «Из-за чего»: под тем же именем на другой бирже акция — её сделки и ликвидации не наши
import { W, load, eq, done, NOW0 } from './lib.mjs';
const mod = await load('srvWhy,cUnit,cSame'), m0 = Math.floor(NOW0 / 6e4) * 6e4; let px = 1, asked = [];
const K = (p) => [...Array(300)].map((_, i) => { const g = i >= 298, a = p * (g ? 1 + (i - 298) * 0.0125 : 1), b = g ? a * 1.0125 : a * 1.0005; return { t: (m0 - (299 - i) * 6e4) / 1e3, o: String(a), h: String(b), l: String(a * 0.9995), c: String(b), v: 5, sum: g ? '200000' : '10000' }; });
let kp = 1;
W.http['/futures/usdt/candlesticks'] = () => K(kp);
W.http['okx.com/api/v5/market/trades'] = (u) => (asked.push(u), { data: [...Array(120)].map((_, i) => ({ ts: String(m0 - 5e4 + i * 400), px: String(px * (1 + i * 0.0002)), sz: String((i === 61 ? 90 : 0.6) / px), side: i % 4 ? 'buy' : 'sell' })) });
W.http['public/instruments'] = () => ({ data: [{ ctVal: '1000' }] });
W.http['liquidation-orders'] = (u) => (asked.push(u), { data: [{ details: [{ side: 'buy', sz: String(50 / px), bkPx: String(px), ts: String(NOW0) }] }] });
const go = async (s, main, own, okx) => { kp = own; px = okx; asked = []; return mod.srvWhy({ s, p: own * 1.025, k: 'imp', w: 1, d: 2.5, c1: 2.5, c5: 2.5, c15: 2.5, dir: 1 }, main, (v) => '$' + v); };
const own = await go('AAAUSDT', 'Gate', 1, 1); eq('своя монета: лента OKX и ликвидации есть', [/OKX/.test(own), /ликвидации/.test(own)], [true, true]);
const alien = await go('ONUSDT', 'Gate', 0.0675, 67.5); eq('акция ON на OKX: ни ленты, ни ликвидаций', [/OKX/.test(alien), /ликвидации/.test(alien)], [false, false]);
await go('1000000MOGUSDT', 'Gate', 0.2, 2e-7); eq('приставка 1000000 снимается целиком', asked.every((u) => /[=]MOG-USDT/.test(u)) && asked.length, 2);
eq('цена без приставки', [mod.cUnit('1000PEPEUSDT', 4), mod.cUnit('1MBABYDOGEUSDT', 2e6), mod.cUnit('1INCHUSDT', 0.3)], [0.004, 2, 0.3]);
eq('нет цены — не отбрасываем', [mod.cSame(NaN, 1), mod.cSame(1, 0), mod.cSame(1, 1.4), mod.cSame(1, 3)], [true, true, true, false]);
done();
