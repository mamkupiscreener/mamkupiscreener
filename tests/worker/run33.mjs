// Делистинг сразу нескольких фьючерсов на Binance: в заголовке монет нет, они внутри анонса
import { W, DB, env, load, eq, done, NOW0 } from './lib.mjs';
const mod = await load('srvListings,lstMulti'); let arts = [{ code: 'old1', title: 'Binance Will Delist PNUT on 2026-12-16', releaseDate: NOW0 - 9e8 }], body = '';
W.http['article/list/query'] = () => ({ data: { catalogs: [{ catalogId: 161, articles: arts }] } }); let asked = 0;
W.http['article/detail/query?articleCode=mul'] = () => (asked++, body === null ? 451 : { data: { body } });
await mod.srvListings(env, ['1']); eq('первый проход молчит', W.sent.length, 0);
const go = async (code, title) => { W.sent.length = 0; arts = [{ code, title, releaseDate: NOW0 - 6e4 }, ...arts]; await mod.srvListings(env, ['1']); await mod.srvListings(env, ['1']); return W.sent.filter((x) => x.m === 'sendMessage').map((x) => x.text); };
body = JSON.stringify({ child: [{ text: '2026-12-16 11:30 (UTC) : USDⓈ-M PNUTUSDT and PNUTUSDC Perpetual Contracts\n2026-12-17 09:00 (UTC):' }, { text: '1000WHYUSDT, ACTUSDT' }, { text: 'settle in USDT' }] });
const a = await go('mul1', 'Binance Futures Will Delist Multiple USDⓈ-M Perpetual Contracts');
eq('одно сообщение со всеми монетами', [a.length, [...String(a[0]).matchAll(/<code>(\w+)<\/code>/g)].map((x) => x[1])], [1, ['PNUT', '1000WHY', 'ACT']]);
eq('анонс открываем один раз', asked, 1);
eq('монеты видны и скринеру', (await DB.prepare("SELECT coins,al FROM lst2 WHERE id='bn:mul1'").first()), { coins: 'PNUT,1000WHY,ACT', al: 1 });
body = null; const b = await go('mul2', 'Binance Futures Will Delist Multiple USDⓈ-M Perpetual Contracts (2027-01-05)'); eq('анонс не открылся — сообщение всё равно пришло', [b.length, /Делистинг на Binance/.test(b[0])], [1, true]);
eq('акции не звенят', (await go('mul3', 'Binance Futures Will Launch Multiple USDⓈ-Margined TradFi Perpetual Contracts (2026-12-23)')).length, 0);
done();
