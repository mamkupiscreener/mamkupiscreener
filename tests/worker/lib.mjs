// Заглушки для сценариев воркера: биржи, Telegram, KV и D1 в памяти. D1 настоящий по смыслу — на встроенном в Node SQLite.
import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
export const NOW0 = Date.now();
export const W = { sent: [], http: {}, hits: {}, mid: 100, tgFail: null };
const res = (st, body) => ({ ok: st === 200, status: st, json: async () => body, text: async () => JSON.stringify(body), arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => '' }, body: JSON.stringify(body) });
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('api.telegram.org')) {
    const m = u.split('/').pop(), b = o && typeof o.body === 'string' ? JSON.parse(o.body) : Object.fromEntries(o.body.entries());
    W.sent.push({ m, ...b }); if (W.tgFail && W.tgFail(m, b)) return res(400, { ok: false, description: W.tgFail(m, b) });
    return res(200, { ok: true, result: { message_id: ++W.mid } });
  }
  for (const k in W.http) if (u.includes(k)) { W.hits[k] = (W.hits[k] || 0) + 1; const r = W.http[k](u, o); return typeof r === 'number' ? res(r, {}) : res(200, r); }
  return res(451, {});
};
const sq = new DatabaseSync(':memory:');
class St { constructor(q, a = []) { this.q = q; this.a = a; } bind(...a) { return new St(this.q, a.map((x) => (x === undefined ? null : x))); }
  async run() { const r = sq.prepare(this.q).run(...this.a); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
  async first() { return sq.prepare(this.q).get(...this.a) || null; }
  async all() { return { results: sq.prepare(this.q).all(...this.a) }; } }
export const DB = { prepare: (q) => new St(q), batch: async (L) => { const o = []; for (const s of L) o.push(await s.run()); return o; } };
export const KVm = new Map(), KVn = { put: 0, list: 0 };
export const KVs = new Map(), KV = { get: async (k) => KVs.get(k) ?? null, put: async (k, v, o) => { KVs.set(k, v); KVm.set(k, (o && o.metadata) || null); KVn.put++; }, delete: async (k) => void KVs.delete(k),
  getWithMetadata: async (k) => ({ value: KVs.get(k) ?? null, metadata: KVm.get(k) || null }),
  list: async ({ prefix }) => { KVn.list++; return { list_complete: true, keys: [...KVs.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: KVm.get(name) || undefined })) }; } };
export const env = { DB, KV, BOT_TOKEN: '1:x', OWNER_ID: '1' };
export async function load(names) { const src = fs.readFileSync(new URL('../../worker/worker.js', import.meta.url), 'utf8');
  const v = /const VERSION = (\d+)/.exec(src)[1]; KVs.set('cardTest', v); KVs.set('srvU', '["1"]');
  return import('data:text/javascript;base64,' + Buffer.from(src + `\nexport {${names}};`).toString('base64')); }
let bad = 0; export const eq = (n, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); bad += !ok; console.log(ok ? 'OK  ' : 'FAIL', n, ok ? '' : `получили ${JSON.stringify(got)}, ждали ${JSON.stringify(want)}`); };
export const done = () => process.exit(bad ? 1 : 0);
// ускоряем паузы между попытками
const st0 = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => st0(f, Math.min(ms || 0, 5), ...a);
export const clock = { d: 0 }; const n0 = Date.now.bind(Date); Date.now = () => n0() + clock.d;
