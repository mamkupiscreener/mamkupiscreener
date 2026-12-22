// Одно движение — одно сообщение: повтор правит прошлое, усиление и разворот приходят новым, удалённое сообщение присылается заново
import { W, DB, env, load, eq, done, clock } from './lib.mjs';
const mod = await load('srvScan');
let px = { AAAUSDT: [1, 1e8] };
W.http['okx.com/api/v5/market/tickers'] = () => ({ data: Object.entries(px).map(([s, [p, v]]) => ({ instId: s.replace('USDT', '-USDT-SWAP'), last: String(p), volCcy24h: String(v / p) })) });
await mod.srvScan(env);
const cnt = (m) => W.sent.filter((x) => x.m === m).length;
// шаг: через mins минут цена стала p; история за 1/5/15 минут — прежняя цена
async function step(mins, from, p, v = 2e6) {
  clock.d += mins * 6e4; const m = Math.floor(Date.now() / 6e4);
  await DB.prepare('DELETE FROM px').run();
  for (const o of [1, 5, 15]) await DB.prepare('INSERT INTO px (m,ex,data) VALUES (?,?,?)').bind(m - o, 'OKX', JSON.stringify({ AAAUSDT: [from, 1e8] })).run();
  px = { AAAUSDT: [p, (1e8 + v) * p / from] }; W.sent.length = 0; await mod.srvScan(env);
}
await step(1, 1, 1.03); eq('первый сигнал — новое сообщение', [cnt('sendMessage'), cnt('editMessageText')], [1, 0]);
await step(40, 1.03, 1.06); eq('такой же через 40 минут — правка', [cnt('sendMessage'), cnt('editMessageText')], [0, 1]);
eq('в правке счётчик и исходный текст', /Импульс[\s\S]*🔁 <b>Ещё 1×<\/b>/.test(W.sent[0].text) && W.sent[0].message_id === 101 && !!W.sent[0].reply_markup, true);
await step(40, 1.06, 1.092); eq('третий — снова правка, счётчик 2, строка не дублируется', [(W.sent[0].text.match(/🔁/g) || []).length, /Ещё 2×/.test(W.sent[0].text)], [1, true]);
eq('в ленте одна строка', (await DB.prepare('SELECT COUNT(*) n FROM al').first()).n, 1);
await step(40, 1.09, 1.16); eq('усиление в 1.8 раза — новое', [cnt('sendMessage'), /усилилось: было 3\.0%, стало 6\.4%/.test(W.sent[0].text)], [1, true]);
await step(40, 1.16, 1.08); eq('разворот такой же силы — новое', [cnt('sendMessage'), /Разворот/.test(W.sent[0].text)], [1, true]);
W.tgFail = (m) => (m === 'editMessageText' ? 'Bad Request: message to edit not found' : null);
await step(40, 1.08, 1.05); eq('сообщение удалили — присылаем новое', [cnt('editMessageText'), cnt('sendMessage')], [1, 1]);
W.tgFail = null;
await step(200, 1.05, 1.018); eq('3 часа тишины — новое', [cnt('sendMessage'), cnt('editMessageText')], [1, 0]);
done();
