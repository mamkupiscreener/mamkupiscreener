// /sig: список сигналов сервера для проверки результатов в скринере — без данных пользователей
import { DB, env, load, eq, done, NOW0 } from './lib.mjs';
const mod = await load('dbInit');
await mod.dbInit(env);
const add = (t, k, s, d) => DB.prepare('INSERT OR IGNORE INTO sig (t,k,s,d) VALUES (?,?,?,?)').bind(t, k, s, d).run();
await add(NOW0 - 36e5, 'pd', 'AAAUSDT', 1); await add(NOW0 - 36e5, 'pd', 'AAAUSDT', 1); await add(NOW0 - 72e5, 'imp', 'BBBUSDT', -1); await add(NOW0 - 9 * 864e5, 'imp', 'OLDUSDT', 1);
const r = await (await mod.default.fetch(new Request('https://w/sig'), env)).json();
eq('два свежих сигнала, повтор не задвоен', r.items.map((x) => [x.k, x.s, x.d]), [['pd', 'AAAUSDT', 1], ['imp', 'BBBUSDT', -1]]);
eq('только общие поля', Object.keys(r.items[0]).sort(), ['d', 'k', 's', 't']);
done();
