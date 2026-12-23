// Таблица «максимальное плечо и поддерживающая маржа» по монетам Binance для карты ликвидаций: node tools/leverage.mjs <куда.json>
// Открытая страница правил Binance браузеру с чужого сайта не отдаётся, поэтому её дважды в сутки забирает автозадача (.github/workflows/whales.yml).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SRC = 'https://www.binance.com/bapi/futures/v1/friendly/future/common/brackets';

// {v:1, t, g:[[плечо, маржа, 'BTC ETH …'], …]} — монеты с одинаковыми условиями вместе, так файл в разы меньше
export function build(list, now = Date.now()) {
  const G = new Map(); let n = 0;
  for (const x of list || []) {
    const m = /^([^\s]+)USDT$/.exec(String(x && x.symbol || '')), B = x && x.riskBrackets;
    if (!m || !Array.isArray(B) || !B.length) continue;
    const r = B.reduce((a, b) => b.bracketNotionalFloor < a.bracketNotionalFloor ? b : a), lv = +r.maxOpenPosLeverage, mm = +r.bracketMaintenanceMarginRate;
    if (!(lv >= 1 && lv <= 500) || !(mm > 0 && mm < 1 / lv + .001)) continue;
    const k = lv + '|' + mm; if (!G.has(k)) G.set(k, [lv, mm, []]); G.get(k)[2].push(m[1]); n++;
  }
  if (n < 200) throw new Error('монет подозрительно мало: ' + n);
  return { v: 1, t: now, g: [...G.values()].sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([l, m, L]) => [l, m, L.sort().join(' ')]) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2]; let er;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(SRC, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = build((await r.json()).data?.brackets), s = JSON.stringify(d);
      writeFileSync(out, s); console.log(`готово: ${d.g.reduce((a, x) => a + x[2].split(' ').length, 0)} монет, ${Math.round(s.length / 1024)} КБ`); process.exit(0);
    } catch (e) { er = e; console.log(`попытка ${i + 1}: ${e.message}`); await new Promise(z => setTimeout(z, 10000 * (i + 1))); }
  }
  // плечи меняются редко: прошлая таблица остаётся, краснеем только через месяц без обновлений
  let t = 0; try { if (existsSync(out)) t = JSON.parse(readFileSync(out, 'utf8')).t || 0; } catch { /* прошлой таблицы нет */ }
  console.log(`::warning::Таблица плеч не обновлена: ${er.message}`);
  process.exit(t && Date.now() - t > 30 * 864e5 ? 1 : 0);
}
