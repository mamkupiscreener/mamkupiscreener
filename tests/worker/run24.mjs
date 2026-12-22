// Защита сервера: подмена чужого входа, перегруз открытых адресов, лимиты, огромные и кривые запросы
import crypto from 'node:crypto';
import { DB, W, env, KVs, KVm, KVn, load, eq, done, clock, NOW0 } from './lib.mjs';
const mod = await load('verify,pid,spend'), H = (ip) => ({ 'CF-Connecting-IP': ip || '9.9.9.9', Origin: 'https://mamkupiscreener.github.io' });
const raw = (p, o = {}) => mod.default.fetch(new Request('https://w' + p, { method: o.body == null ? 'GET' : 'POST', headers: H(o.ip), body: o.body }), env);
const call = async (p, b, ip) => (await raw(p, { ip, body: b && JSON.stringify(b) })).json();
const sign = (a) => crypto.createHmac('sha256', crypto.createHash('sha256').update(env.BOT_TOKEN).digest()).update(Object.keys(a).sort().map((k) => k + '=' + a[k]).join('\n')).digest('hex');
const T = Math.floor(NOW0 / 1000), user = (id, x) => { const a = { id, first_name: 'И', auth_date: T, ...x }; a.hash = sign(a); return a; };
// 1. чужой вход
eq('честный вход', await mod.verify(user(7), env.BOT_TOKEN), true);
const evil = { auth_date: T, first_name: 'x\nid=1', id: 777, username: 'u' }, hash = sign(evil);
eq('перенос строки в имени: чужой id не подсунуть', await mod.verify({ auth_date: T, first_name: 'x', id: 1, 'id=777\nusername': 'u', hash }, env.BOT_TOKEN), false);
eq('id с переносом строки', await mod.verify({ auth_date: T, first_name: 'x', id: '1\nid=777', username: 'u', hash }, env.BOT_TOKEN), false);
eq('подпись не та', await mod.verify({ ...user(7), id: 1 }, env.BOT_TOKEN), false);
eq('подпись не строка', [await mod.verify({ ...user(7), hash: {} }, env.BOT_TOKEN), await mod.verify([], env.BOT_TOKEN), await mod.verify('x', env.BOT_TOKEN)], [false, false, false]);
eq('вход полугодовой давности', await mod.verify(user(7, { auth_date: T - 181 * 86400 }), env.BOT_TOKEN), false);
// 2. кривые запросы не роняют сервер
for (const b of ['null', '[]', '5', '"x"', '{', '{"auth":null}', '{"auth":[]}', '{"auth":{"id":{}}}']) { const r = await raw('/xp', { body: b }); eq('тело ' + b, [r.status === 400 || r.status === 401, (await r.json()).ok], [true, false]); }
eq('огромное тело', (await raw('/xp', { body: '{"a":"' + 'x'.repeat(70000) + '"}' })).status, 413);
eq('кривое тело мини-приложения', (await call('/app/feed', null)).ok, false);
// 3. открытые адреса считаются один раз, а не на каждый запрос
KVs.set('xp:1', '{"s":5}'); KVm.set('xp:1', { s: 5, n: 'Вл' });
const q0 = KVn.list; for (let i = 0; i < 60; i++) await call('/top', null, '1.0.0.' + i); eq('60 запросов к топу — одно чтение списка', KVn.list - q0, 1);
W.sent.length = 0; for (let i = 0; i < 20; i++) await call('/botinfo', null, '1.0.1.' + i); eq('имя бота спрашиваем у Telegram один раз', W.sent.length <= 1, true);
for (let i = 0; i < 5; i++) await raw('/setup?k=1', { ip: '1.0.2.' + i }); eq('повторная настройка бота не чаще раза в минуту', W.sent.filter((x) => x.m === 'setWebhook').length, 1);
let st = 0; for (let i = 0; i < 121; i++) st = (await raw('/srv', { ip: '5.5.5.5' })).status; eq('121-й запрос за минуту с одного адреса', st, 429);
eq('другой адрес не задет', (await raw('/srv', { ip: '5.5.5.6' })).status, 200);
// 4. ID людей не видны
const top = await call('/top'), txt = JSON.stringify(top); eq('в топе нет настоящих ID и таблицы соответствия', [top.top.some((x) => /^\d{1,12}$/.test(x.id)), txt.includes('ids')], [false, false]);
await call('/gt/push', { auth: user(7), g: [{ id: 'a', n: 'n', c: 1 }] }); const bd = await call('/gt/board', { auth: user(7) });
eq('общий рейтинг: своя строка узнаётся, ID не виден', [bd.board[0].uid === bd.me, bd.me === await mod.pid(env, 7), JSON.stringify(bd).includes('"7"')], [true, true, false]);
// 5. один человек не тратит суточную норму записей
KVn.put = 0; for (let i = 0; i < 100; i++) await call('/xp', { auth: user(7), add: 60, pf: { fr: 1 } }, '6.0.0.' + i); eq('100 вызовов подряд — одна запись', KVn.put, 1);
const x1 = await call('/xp', { auth: user(7), add: 60 }, '6.0.1.1'); eq('непринятое время не теряется: сервер говорит, сколько принял', x1.add, 0);
clock.d += 130e3; const x2 = await call('/xp', { auth: user(7), add: 100 }, '6.0.1.2'); eq('через 2 минуты принял', x2.add, 100);
let n = 0; for (let i = 0; i < 300; i++) n += await mod.spend(env, 42) ? 1 : 0; eq('не больше 250 изменений в сутки', n, 250);
clock.d += 864e5; eq('на следующий день снова можно', await mod.spend(env, 42), true);
// 6. вход записывается не каждый раз
KVn.put = 0; for (let i = 0; i < 20; i++) await call('/login', { auth: user(8) }, '7.0.0.' + i); eq('20 входов подряд — одна запись', KVn.put, 1);
// 7. игра: бой живёт в базе и не тратит KV
KVn.put = 0; const g = await call('/game/start', { auth: user(7), boss: 1 }, '8.0.0.1'), w = await call('/game/wave', { auth: user(7), boss: 1, seed: g.seed, sig: 'нет', w: 0, rec: [] }, '8.0.0.1'), rv = await call('/game/revive', { auth: user(7), boss: 1, seed: g.seed }, '8.0.0.1');
eq('бой начат, чужая подпись не проходит, возрождение работает', [g.ok, w.ok, rv.lives, KVn.put], [true, false, 1, 0]);
// 8. мини-приложение: испорченные кнопки одного алерта не закрывают всю ленту
const wsign = (u) => { const P = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(u) }), k = crypto.createHmac('sha256', 'WebAppData').update(env.BOT_TOKEN).digest(); P.set('hash', crypto.createHmac('sha256', k).update([...P.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([x, v]) => x + '=' + v).join('\n')).digest('hex')); return P.toString(); };
const init = wsign({ id: 91, first_name: 'Л' }), feed = (after) => call('/app/feed', { init, after }, '9.0.0.1'), btn = (n) => ({ inline_keyboard: [[{ text: 'Терминал', url: 'https://t.me/' + 'x'.repeat(n) }]] });
await call('/notify', { auth: user(91), kind: 'arb', text: '⇄ <b>Арбитраж</b> <code>SOL</code>', kb: btn(3) }, '9.0.0.2');
await call('/notify', { auth: user(91), kind: 'flow', text: '🌊 <b>Поток</b> <code>XRP</code>', kb: btn(3000) }, '9.0.0.2');
await env.DB.prepare('INSERT INTO al (uid,t,kind,text,kb) VALUES (?,?,?,?,?)').bind('91', Date.now(), 'imp', 'старый', '{"inline_keyboard":[[{"te').run();
const f1 = await feed(0); eq('лента открывается, кнопки целые или их нет', [f1.ok, f1.items.map((x) => [x.kind, !!x.kb])], [true, [['imp', false], ['flow', false], ['arb', true]]]);
eq('в ленту приходит только новое', (await feed(f1.items[1].id)).items.length, 1);
eq('чужая подпись не открывает ленту', (await call('/app/feed', { init: init.replace('91', '92'), after: 0 }, '9.0.0.1')).ok, false);
eq('поток, арбитраж и фьюч/спот можно выключить', ['flow', 'arb', 'bz'].every((k) => f1.kinds.some((x) => x[0] === k)), true);
await call('/app/prefs', { init, prefs: { arb: 0 } }, '9.0.0.1'); eq('выключенный арбитраж не приходит', (await call('/notify', { auth: user(91), kind: 'arb', text: '⇄ <b>Арбитраж</b> <code>ADA</code>' }, '9.0.0.2')).skipped, 'arb');
done();
