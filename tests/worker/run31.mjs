// SKYAI на Bybit зовётся SKYAI1, 1000SHIB — SHIB1000: в сообщении, кнопке и «тишине» — обычное имя, а запросы к Bybit идут под их именем
import { W, load, eq, done, NOW0, env, DB, KVs } from './lib.mjs';
const mod = await load('srvFunding,srvKlines,srvTrades,srvOI,srvFund,whyTrades'); Date.prototype.getUTCMinutes = () => 51;
await DB.prepare('CREATE TABLE IF NOT EXISTS srvd (k TEXT PRIMARY KEY, t INTEGER)').run();
let asked = []; const nf = NOW0 + 9 * 6e4, tk = (symbol, fundingRate) => ({ symbol, fundingRate, nextFundingTime: String(nf), turnover24h: '50000000', lastPrice: '1' });
W.http['market/tickers?category=linear'] = (u) => (asked.push(u), { result: { list: [tk('SKYAI1USDT', '-0.005'), tk('SHIB1000USDT', '0.003'), tk('INITUSDT', '0.002')] } });
W.http['api.bybit.com'] = (u) => (asked.push(u), { result: { list: [] } });
await mod.srvFunding(env, { ex: 'OKX' }, ['1']);
const m = W.sent.find((x) => x.m === 'sendMessage') || {}, kb = JSON.stringify(m.reply_markup || '');
eq('имена в сообщении', [...String(m.text).matchAll(/<code>(\w+)<\/code>/g)].map((x) => x[1]).sort(), ['1000SHIB', 'INIT', 'SKYAI']);
eq('кнопка ведёт на монету скринера', [/#SKYAIUSDT/.test(kb), /SKYAI1/.test(kb)], [true, false]);
asked = []; for (const f of [() => mod.srvKlines('Bybit', 'SKYAIUSDT', 40), () => mod.srvTrades('Bybit', 'SKYAIUSDT', 1), () => mod.srvOI('Bybit', 'SKYAIUSDT'), () => mod.srvFund('Bybit', 'SKYAIUSDT'), () => mod.whyTrades('Bybit', 'SKYAIUSDT', 'Bybit')]) try { await f(); } catch {}
eq('запросы к Bybit под их именем', [asked.length, asked.every((u) => u.includes('symbol=SKYAI1USDT'))], [5, true]);
asked = []; try { await mod.srvFund('Bybit', 'INITUSDT'); } catch {} eq('остальные монеты без изменений', asked[0].includes('symbol=INITUSDT'), true);
done();
