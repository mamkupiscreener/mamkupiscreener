// цены взяли с запасной Gate — покупки, ОИ и фандинг на карточке тоже с Gate, а не прочерки
import { W, load, eq, done } from './lib.mjs';
const mod = await load('srvTrades,srvOI,srvFund'), G = 'gateio.ws/api/v4/futures/usdt/', now = Date.now(); let ask = [];
const say = (f) => (u) => { ask.push(String(u)); return f(u); };
W.http[G + 'trades'] = say(() => Array.from({ length: 60 }, (_, i) => ({ create_time: (now - i * 5e3) / 1e3, create_time_ms: (now - i * 5e3) / 1e3, size: i % 4 ? 10 + i * 7 : -(10 + i * 7), price: '0.05' })).concat(Array.from({ length: 200 }, (_, i) => ({ create_time: now / 1e3 - 3600 - i, create_time_ms: now / 1e3 - 3600 - i, size: -99999, price: '0.05' }))));
W.http[G + 'contract_stats'] = say(() => Array.from({ length: 13 }, (_, i) => ({ time: 1000 + i * 300, open_interest: 1000 + i * 10 })).reverse());
W.http[G + 'contracts/'] = say(() => ({ name: 'AAA_USDT', funding_rate: '-0.0125' }));
const t = await mod.srvTrades('Gate', 'AAAUSDT', 1);
eq('покупки — только за последние 15 минут', t && t.buy > 65 && t.buy < 85, true); eq('кто покупает', /^Покупает /.test((t && t.who) || ''), true);
eq('ОИ за час', +(await mod.srvOI('Gate', 'AAAUSDT')).toFixed(3), 12); eq('ОИ за 10 минут', +(await mod.srvOI('Gate', 'AAAUSDT', 2)).toFixed(3), +((1120 / 1100 - 1) * 100).toFixed(3));
eq('фандинг', await mod.srvFund('Gate', 'AAAUSDT'), -0.0125);
eq('имя контракта Gate', ask.every((u) => /AAA_USDT/.test(u)), true);
W.http[G + 'trades'] = () => ({ label: 'ERR' }); W.http[G + 'contract_stats'] = () => ({ label: 'ERR' }); W.http[G + 'contracts/'] = () => ({ label: 'ERR' });
eq('Gate ответила ошибкой — прочерк, а не ноль', [await mod.srvTrades('Gate', 'AAAUSDT', 1), await mod.srvOI('Gate', 'AAAUSDT'), await mod.srvFund('Gate', 'AAAUSDT')], [null, null, null]);
eq('MEXC — без запросов', [await mod.srvTrades('MEXC', 'AAAUSDT', 1), await mod.srvOI('MEXC', 'AAAUSDT'), await mod.srvFund('MEXC', 'AAAUSDT')], [null, null, null]);
done();
