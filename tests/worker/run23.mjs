// Объём OKX: рост цены сам по себе — не всплеск объёма, а импульс вниз с настоящим объёмом приходит так же, как вверх
import { W, DB, env, load, eq, done, clock } from './lib.mjs';
const mod = await load('srvScan,volAdd');
let px = { AAAUSDT: [1, 1e8] };
W.http['okx.com/api/v5/market/tickers'] = () => ({ data: Object.entries(px).map(([s, [p, b]]) => ({ instId: s.replace('USDT', '-USDT-SWAP'), last: String(p), volCcy24h: String(b) })) });
await mod.srvScan(env);
// b — монет за сутки: как их отдаёт OKX. Снимки в базе хранят $ = монеты × цена того момента
async function step(p, add) { clock.d += 300 * 6e4; const m = Math.floor(Date.now() / 6e4); await DB.prepare('DELETE FROM px').run();
  for (const o of [1, 5, 15]) await DB.prepare('INSERT INTO px (m,ex,data) VALUES (?,?,?)').bind(m - o, 'OKX', JSON.stringify({ AAAUSDT: [1, 1e8] })).run();
  px = { AAAUSDT: [p, 1e8 + add] }; W.sent.length = 0; await mod.srvScan(env); return W.sent.filter((x) => x.m === 'sendMessage').map((x) => x.text).join('\n'); }
eq('+3% без торговли — молчим', await step(1.03, 0), '');
eq('+3% при обычном объёме ×2 — молчим', await step(1.03, 1.4e5), '');
eq('+3% с объёмом ×14 — импульс', /▲ \+3\.0% за минуту/.test(await step(1.03, 1e6)), true);
const dn = await step(0.97, 1e6); eq('−3% с объёмом ×14 — импульс вниз', /▼ -3\.0% за минуту/.test(dn), true);
eq('объём в алерте настоящий', Math.abs(+(/Объём ×([\d.]+)/.exec(dn) || [])[1] - 14.3) < 0.5, true);
eq('INIT 22.12: ×2.2, а не ×48', +(mod.volAdd('OKX', 0.20519, 366267691.5794, [0.19863, 354009789.3483]) / (366267691.5794 / 1440)).toFixed(1), 2.2);
eq('у остальных бирж суточный объём уже в $', mod.volAdd('Bybit', 2, 150, [1, 100]), 50);
done();
