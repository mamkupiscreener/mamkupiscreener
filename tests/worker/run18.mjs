// OKX молчит — цены берём с Gate, а сигнал перепроверяем по её минутным свечам
import { W, DB, env, load, eq, done } from './lib.mjs';
const mod = await load('srvScan,srvTickers');
const now = Date.now(), m = Math.floor(now / 6e4); let grow = true, up = 1.05;
W.http['okx.com/api/v5/market/tickers'] = () => 429;
W.http['gateio.ws/api/v4/futures/usdt/tickers'] = () => [{ contract: 'AAA_USDT', last: String(up), volume_24h_quote: '144000000', high_24h: '1.06', low_24h: '1' }];
W.http['gateio.ws/api/v4/futures/usdt/candlesticks'] = () => Array.from({ length: 40 }, (_, i) => { const l = i >= 36, c = l && grow ? 1 + (up - 1) * (i - 35) / 4 : 1; return { t: (m - 39 + i) * 60, o: String(c), h: String(c * 1.001), l: String(c * 0.999), c: String(c), sum: l && grow ? '900000' : '100000' }; });
const T = await mod.srvTickers(); eq('резерв Gate', [T.ex, T.L[0][0], T.L[0][2]], ['Gate', 'AAAUSDT', 144000000]);
await mod.srvScan(env); await DB.prepare('DELETE FROM px').run();
const snap = () => Promise.all([1, 5, 15].map((o) => DB.prepare('INSERT OR REPLACE INTO px (m,ex,data) VALUES (?,?,?)').bind(m - o, 'OKX', JSON.stringify({ AAAUSDT: [1, 9e7] })).run()));
await snap(); W.sent.length = 0; grow = false; await mod.srvScan(env);
eq('цена разошлась, а на свечах тихо — не шлём', W.sent.length, 0);
grow = true; await snap(); await mod.srvScan(env);
eq('на свечах рост — шлём, биржа Gate', [W.sent.length, /Gate/.test(W.sent[0] && W.sent[0].text)], [1, true]);
W.http['gateio.ws/api/v4/futures/usdt/tickers'] = () => 403;
W.http['contract.mexc.com/api/v1/contract/ticker'] = () => ({ data: [{ symbol: 'AAA_USDT', lastPrice: 1.02, amount24: 5e7, high24Price: 1.1, lower24Price: 1 }] });
eq('Gate тоже молчит — MEXC', (await mod.srvTickers()).ex, 'MEXC');
// запуск на границе минут: снимок пишется в минуту по расписанию, соседняя не затирается
await DB.prepare('DELETE FROM px').run(); await mod.srvScan(env, (m - 1) * 6e4); await mod.srvScan(env, m * 6e4);
eq('два запуска в одну минуту — два снимка', (await DB.prepare('SELECT m FROM px ORDER BY m').all()).results.map((r) => r.m - m), [-1, 0]);
W.http['contract.mexc.com/api/v1/contract/ticker'] = () => 403;
eq('никто не ответил — null', await mod.srvTickers(), null);
await mod.srvScan(env); eq('пропуск записан в журнал', (await DB.prepare("SELECT COUNT(*) n FROM srvlog WHERE s='PX' AND ok=0").first()).n, 1);
done();
