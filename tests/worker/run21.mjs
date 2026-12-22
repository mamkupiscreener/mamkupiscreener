// профиль: ник Telegram не хранится и не отдаётся посторонним, даже если остался в старой записи
import crypto from 'node:crypto';
import { env, KVs, KVm, load, eq, done, NOW0 } from './lib.mjs';
const mod = await load('verify'), call = (p, body) => mod.default.fetch(new Request('https://w' + p, body ? { method: 'POST', body: JSON.stringify(body) } : undefined), env).then((r) => r.json());
KVm.set('xp:5', { s: 100, n: 'Старый', fr: 1 }); KVs.set('xp:5', JSON.stringify({ s: 100, n: 'Старый', pf: { fr: 1, un: 'old_nick' } }));
const tp = (await call('/top')).top[0]; eq('в топе номер, а не Telegram ID', [tp.n, /^[0-9a-f]{16}$/.test(tp.id)], ['Старый', true]);
eq('по настоящему ID профиль не достать', (await call('/pf?id=5')).ok, false);
const o = await call('/pf?id=' + tp.id); eq('старая запись: ник вырезан, остальное на месте', [o.ok, o.n, o.pf], [true, 'Старый', { fr: 1 }]);
const a = { id: 7, first_name: 'Иван', username: 'secret_nick', auth_date: Math.floor(NOW0 / 1000) };
a.hash = crypto.createHmac('sha256', crypto.createHash('sha256').update(env.BOT_TOKEN).digest()).update(Object.keys(a).sort().map((k) => k + '=' + a[k]).join('\n')).digest('hex');
const x = await call('/xp', { auth: a, add: 0, pf: { fr: 0 } });
eq('профиль сохранён без ника', [x.ok, KVs.get('xp:7').includes('Иван'), KVs.get('xp:7').includes('secret_nick')], [true, true, false]);
eq('подделанная подпись не проходит', (await call('/xp', { auth: { ...a, id: 8 }, add: 0 })).ok, false);
done();
