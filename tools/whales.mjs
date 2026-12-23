// Короткий список китов для вкладки «Ончейн»: node tools/whales.mjs <куда.json> [прошлый.json]
// Полный список Hyperliquid весит 40 МБ. Здесь он разбирается один раз за всех, посетителю достаётся файл в десятки килобайт.
// Отбор — тот же код, что и на сайте (whPick из src/js/06-onchain.js), второй копии правил нет.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const URL_FULL = 'https://stats-data.hyperliquid.xyz/Mainnet/leaderboard';
export const LEVELS = [3e5, 1e6, 5e6];   // пороги капитала из настроек вкладки
export const TOP = 100;                  // больше ста китов вкладка не показывает

export function picker() {
  const src = readFileSync(new URL('../src/js/06-onchain.js', import.meta.url), 'utf8');
  const a = src.indexOf('const whPick='), b = src.indexOf('\nconst WHU=', a);
  if (a < 0 || b < 0) throw new Error('в src/js/06-onchain.js не найден whPick');
  return new Function(src.slice(a, b) + '\nreturn whPick;')();
}

export function build(rows, now = Date.now()) {
  if (!Array.isArray(rows) || rows.length < 1000) throw new Error('список подозрительно короткий: ' + (rows && rows.length));
  const pick = picker(), by = {};
  for (const av of LEVELS) {
    const o = pick(rows, av);
    by[av] = { mm: o.mm, L: o.L.slice(0, TOP).map(x => { const y = {}; for (const k in x) y[k] = typeof x[k] === 'number' ? Math.round(x[k]) : String(x[k]).slice(0, 80); return y; }) };
    if (by[av].L.length < 30) throw new Error(`китов от $${av} всего ${by[av].L.length}`);
  }
  return { v: 1, t: now, by };
}

async function load() {
  let er;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(URL_FULL, { signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.json()).leaderboardRows;
    } catch (e) { er = e; console.log(`попытка ${i + 1}: ${e.message}`); await new Promise(z => setTimeout(z, 20000 * (i + 1))); }
  }
  throw er;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, prev] = process.argv.slice(2);
  try {
    const d = build(await load()), s = JSON.stringify(d);
    writeFileSync(out, s);
    console.log(`готово: ${LEVELS.map(l => `от $${l} — ${d.by[l].L.length}, маркет-мейкеров ${d.by[l].mm}`).join('; ')}; ${Math.round(s.length / 1024)} КБ`);
  } catch (e) {
    // разовый сбой источника не страшен: прошлый список остаётся, а сайт умеет взять полный сам. Краснеем (и письмо приходит), только если список старше трёх суток
    let t = 0; try { if (prev && existsSync(prev)) t = JSON.parse(readFileSync(prev, 'utf8')).t || 0; } catch { /* прошлого файла нет */ }
    const h = (Date.now() - t) / 36e5;
    console.log(`::warning::Список китов не обновлён: ${e.message}. Прошлому ${t ? Math.round(h) + ' ч' : 'нет'}`);
    process.exit(t && h > 72 ? 1 : 0);
  }
}
