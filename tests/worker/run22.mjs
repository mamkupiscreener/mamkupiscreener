// причина импульса дописывается в уже отправленный алерт; общие функции совпадают с сайтом
import fs from 'fs';
const e = [], sent = [], edits = [], sql = []; let P = {};
const now = Date.now(), m = Math.floor(now / 6e4), m0 = m * 6e4;
const K = [...Array(300)].map((_, i) => { const g = i >= 298, a = g ? 1 + (i - 298) * 0.0125 : 1, b = g ? a + 0.0125 : 1.0005; return [String(m0 - (299 - i) * 6e4), a, b, a * 0.9995, b, 5, 5, g ? 2e5 : 1e4, '1'].map(String); }).reverse();
const TR = [...Array(120)].map((_, i) => ({ ts: String(m0 - 5e4 + i * 400), px: String(1 + i * 0.0002), sz: String(i === 61 ? 90 : 0.6), side: i % 4 ? 'buy' : 'sell' }));
const J = (x) => ({ ok: true, status: 200, headers: new Headers(), json: async () => x, text: async () => JSON.stringify(x) });
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('api.telegram.org')) { let b = {}; try { b = JSON.parse(o.body); } catch {} if (u.includes('editMessage')) { edits.push(b); return J({ ok: true, result: {} }); } sent.push(b); return J({ ok: true, result: { message_id: 77 } }); }
  if (u.includes('/market/tickers')) return u.includes('okx') ? J({ data: Object.entries(P).map(([s, [p, v]]) => ({ instId: s.replace('USDT', '-USDT-SWAP'), last: String(p), volCcy24h: String(v / p) })) }) : { ok: false, status: 451, json: async () => ({}), text: async () => '' };
  if (u.includes('/market/candles')) return J({ code: '0', data: K });
  if (u.includes('/market/trades')) return J({ data: TR });
  if (u.includes('/public/instruments')) return J({ data: [{ ctVal: '1000' }] });
  if (u.includes('liquidation-orders')) return J({ data: [{ details: [{ side: 'buy', sz: '50', bkPx: '1.01', ts: String(now) }, { side: 'sell', sz: '900', bkPx: '1.01', ts: String(now) }] }] });
  if (u.includes('open-interest-history')) return J({ data: [[0, '98'], [0, '99'], [0, '100'], [0, '100']] });
  return { ok: false, status: 451, headers: new Headers(), json: async () => ({}), text: async () => '' };
};
const seen = new Map(), PX = new Map();
class St { constructor(q, a = []) { this.sql = q; this.a = a; } bind(...a) { return new St(this.sql, a); }
  async run() { sql.push(this.sql); if (this.sql.startsWith('INSERT OR REPLACE INTO srvd')) for (let i = 0; i + 1 < this.a.length; i += 2) seen.set(this.a[i], this.a[i + 1]); if (this.sql.startsWith('INSERT OR REPLACE INTO px')) PX.set(this.a[0], { m: this.a[0], ex: this.a[1], data: this.a[2] }); return { meta: { changes: 1 } }; }
  async first() { return this.sql.startsWith('SELECT t FROM srvd') && seen.has(this.a[0]) ? { t: seen.get(this.a[0]) } : null; }
  async all() { return { results: this.sql.startsWith('SELECT m,ex,data FROM px') ? this.a.map((x) => PX.get(x)).filter(Boolean) : [] }; } }
const DB = { prepare: (s) => new St(s), batch: async () => [] }, V = new Map([['cardTest', '999'], ['srvU', '["1"]']]), KV = { get: async (k) => V.get(k) ?? null, put: async (k, v) => V.set(k, v) };
const src = fs.readFileSync('w.mjs', 'utf8'), mod = await import('data:text/javascript;base64,' + Buffer.from(src + '\nexport {srvScan,whyText};').toString('base64'));
const base = { AAAUSDT: [1, 1e8], BBBUSDT: [10, 5e7] }; for (const a of [16, 6, 2]) PX.set(m - a, { m: m - a, ex: 'OKX', data: JSON.stringify(base) });
P = { AAAUSDT: [1.025, (1e8 + 1e6) * 1.025], BBBUSDT: [10.01, 5e7 * 1.001] };
await mod.srvScan({ DB, KV, BOT_TOKEN: 'x' });
if (sent.length !== 1) e.push('отправлено ' + sent.length);
const t = edits[0] ? edits[0].text || edits[0].caption : '';
if (edits.length !== 1 || edits[0].message_id !== 77) e.push('правок ' + edits.length);
for (const w of ['🧩 Из-за чего: ', 'на OKX одной заявкой купили $91K', 'ликвидации шортов $51K', 'объёма хода', 'Сервер 24/7']) if (!t.includes(w)) e.push('нет «' + w + '»');
if (!sql.some((q) => q.startsWith('UPDATE smsg SET text'))) e.push('текст для будущих правок не сохранён');
const site = fs.readFileSync('../../src/js/43-impulse-why.js', 'utf8'), cut = (s) => s.slice(s.indexOf('function whyTape('), s.indexOf("map(r=>r[1]).join('; ')}"));
if (cut(site) !== cut(src)) e.push('whyTape/whyText на сайте и в воркере разошлись');
console.log(e.length ? 'FAIL ' + e.join('; ') + '\n' + t : 'OK\n' + t);
