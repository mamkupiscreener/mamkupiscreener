// «кто покупает» и доля покупок на карточке алерта — только по сделкам последних 15 минут
import fs from 'fs';
const e = [], now = Date.now(); let L = [];
const J = (x) => ({ ok: true, status: 200, headers: new Headers(), json: async () => x, text: async () => JSON.stringify(x) });
globalThis.fetch = async (u) => { u = String(u);
  if (u.includes('okx')) return J({ data: L.map((t) => ({ ts: String(t.t), px: '1', sz: String(t.u), side: t.b ? 'buy' : 'sell' })) });
  if (u.includes('bybit')) return J({ result: { list: L.map((t) => ({ time: String(t.t), price: '1', size: String(t.u), side: t.b ? 'Buy' : 'Sell' })) } });
  return J(L.map((t) => ({ T: t.t, p: '1', q: String(t.u), m: !t.b }))); };
const src = fs.readFileSync('w.mjs', 'utf8'), mod = await import('data:text/javascript;base64,' + Buffer.from(src + '\nexport {srvTrades};').toString('base64'));
const old = [...Array(300)].map((_, i) => ({ t: now - 36e5 - i * 3e4, u: 146, b: true })), fresh = (n) => [...Array(n)].map((_, i) => ({ t: now - 6e5 + i * 5e3, u: 100 + i * 7.3, b: i % 4 === 0 }));
for (const ex of ['OKX', 'Bybit', 'Binance']) {
  L = [...fresh(60), ...old]; const r = await mod.srvTrades(ex, 'AAAUSDT', 1);
  if (!r || r.buy > 35 || r.buy < 15) e.push(ex + ': покупок ' + (r && r.buy)); if (r && /алгоритм/.test(r.who || '')) e.push(ex + ': старые покупки — ' + r.who);
  L = [...fresh(12), ...old]; if (await mod.srvTrades(ex, 'AAAUSDT', 1)) e.push(ex + ': 12 свежих сделок, а вывод сделан'); }
console.log(e.length ? 'FAIL ' + e.join('; ') : 'OK');
