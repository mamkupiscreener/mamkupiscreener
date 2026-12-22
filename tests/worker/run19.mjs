// Защита /px и /tts: чужой сайт, лимит, белый список, метод
import { W, env, load, eq, done } from './lib.mjs';
const mod = await load('guard'), O = 'https://mamkupiscreener.github.io';
W.http['api.bybit.com'] = () => ({ ok: 1 }); W.http['api.hyperliquid.xyz'] = () => ({ ok: 1 });
const px = async (u, o = O, x = {}) => (await mod.default.fetch(new Request('https://w/px?u=' + encodeURIComponent(u), { headers: { ...(o ? { Origin: o } : {}), 'CF-Connecting-IP': x.ip || '1.1.1.1' }, method: x.method || 'GET', body: x.body }), x.env || env)).status;
eq('со скринера', await px('https://api.bybit.com/v5'), 200);
eq('без Origin', await px('https://api.bybit.com/v5', ''), 403);
eq('чужой сайт', await px('https://api.bybit.com/v5', 'https://evil.com'), 403);
eq('чужой хост', await px('https://evil.com/'), 403);
eq('POST к Hyperliquid', await px('https://api.hyperliquid.xyz/info', O, { method: 'POST', body: '{}' }), 200);
eq('POST на торговый адрес Hyperliquid нельзя', await px('https://api.hyperliquid.xyz/exchange', O, { method: 'POST', body: '{}' }), 405);
eq('POST к другим нельзя', await px('https://api.bybit.com/v5', O, { method: 'POST', body: '{}' }), 405);
eq('огромный POST', await px('https://api.hyperliquid.xyz/info', O, { method: 'POST', body: 'x'.repeat(20001) }), 413);
let last = 0; for (let i = 0; i < 301; i++) last = await px('https://api.bybit.com/v5', O, { ip: '2.2.2.2' }); eq('301-й запрос за минуту', last, 429);
eq('другой IP не задет', await px('https://api.bybit.com/v5', O, { ip: '3.3.3.3' }), 200);
const keys = []; eq('привязка Cloudflare решает', await px('https://api.bybit.com/v5', O, { env: { ...env, RL_PX: { limit: async ({ key }) => (keys.push(key), { success: false }) } } }), 429); eq('ключ с IP', keys, ['px:1.1.1.1']);
const s = await mod.default.fetch(new Request('https://w/setup?k=1'), env), j = await s.json(), hook = W.sent.find((x) => x.m === 'setWebhook');
eq('/setup не сбрасывает очередь и не показывает подробности', [hook.drop_pending_updates, Object.keys(j).sort()], [undefined, ['db', 'kv', 'ok', 'version']]);
done();
