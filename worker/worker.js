// mamkupiscreener — сервер бота (автозаливка из GitHub): вход через Telegram, уведомления, настройки в боте
// Секреты (Settings → Variables and Secrets): BOT_TOKEN, OWNER_ID
// Хранилище (Settings → Bindings → KV namespace): имя переменной KV — для настроек пользователей

const VERSION = 87;
// проценты со знаком: настоящий минус, а не дефис, и без «-0.0%»
const pcS = (v, k) => { const a = Math.abs(v).toFixed(k); return (+a === 0 ? '' : v > 0 ? '+' : '−') + a + '%'; };
// счётчик внешних запросов за запуск: на бесплатном тарифе Cloudflare их не больше 50 — карточки рисуем, пока хватает запаса
let SUB = 0;
{ const f0 = globalThis.fetch; globalThis.fetch = function (...a) { SUB++; return f0.apply(globalThis, a); }; }
const ORIGINS = ['https://mamkupiscreener.github.io'];
const SITE = 'https://mamkupiscreener.github.io/mamkupiscreener/';
const MAX_AGE = 180 * 24 * 3600;

// Какие уведомления можно включать и выключать в боте
const KINDS = [
  ['imp', '⚡ Импульсы'],
  ['pd', '🔥 Пампы и дампы'],
  ['ps', '⤒ Прострелы'],
  ['rb', '🤖 Роботы'],
  ['al', '🔔 Ценовые алерты'],
  ['den', '🧱 Плотности'],
  ['wh', '🐋 Киты'],
  ['dex', '💧 DEX'],
  ['cex', '🏦 Заводы/выводы'],
  ['sm', '🧠 Умные кош.'],
  ['lc', '💥 Каскады ликв.'],
  ['ice', '🧊 Айсберги'],
  ['fr', '💸 Фандинг'],
  ['lst', '🆕 Листинги'],
  ['mg', '🧲 Магнит'],
  ['ca', '✱ Свои условия'],
  ['ru', '🦔 Ерши'],
  ['flow', '🌊 Поток'],
  ['arb', '⇄ Арбитраж'],
  ['bz', '⚖️ Фьюч / спот'],
  ['srv', '🛰 Сервер 24/7'],
];
const DEF = { imp: 1, pd: 1, ps: 1, rb: 1, al: 1, den: 1, wh: 1, dex: 1, cex: 1, sm: 1, lc: 1, ice: 1, fr: 1, lst: 1, mg: 1, ca: 1, ru: 1, flow: 1, arb: 1, bz: 1, srv: 0, pause: 0, quiet: 0, msg: 1 };

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}
const json = (req, data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...cors(req) } });
// сравнение подписей за одинаковое время: по скорости ответа нельзя подбирать подпись посимвольно
const same = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
// тело запроса не больше max знаков: чужой огромный запрос не должен есть память и процессор
async function body(req, max) { if (Number(req.headers.get('Content-Length') || 0) > max) return null; const t = await req.text(); return t.length > max ? null : t; }
const BODY = { '/sync/put': 2_000_000, '/notify': 2_600_000, '/game/wave': 400_000 };

// ---------- защита открытых адресов (/px, /tts): только с сайта скринера и не чаще лимита с одного IP ----------
// Основной счётчик — привязка Cloudflare Rate Limiting (RL_PX, RL_TTS); если её нет, считаем в памяти. Заголовок Origin можно подделать,
// поэтому главное здесь — лимит. Сам отказ тоже тратит один запрос из суточной нормы воркера: полностью закрыть это можно только своим доменом
const RLM = new Map();
async function guard(req, env, name, limit) {
  if (!ORIGINS.includes(req.headers.get('Origin') || '')) return json(req, { ok: false, error: 'только для скринера' }, 403);
  return rate(req, env, name, limit, req.headers.get('CF-Connecting-IP') || '?');
}
async function rate(req, env, name, limit, who) {
  const key = name + ':' + who, b = env['RL_' + name.toUpperCase()];
  let ok = true;
  if (b) { try { ok = (await b.limit({ key })).success; } catch {} }
  else {
    const n = Date.now(); let o = RLM.get(key);
    if (!o || n - o.t > 60e3) { if (RLM.size > 5000) RLM.clear(); RLM.set(key, (o = { t: n, n: 0 })); }
    ok = ++o.n <= limit;
  }
  return ok ? null : json(req, { ok: false, error: 'слишком много запросов, подождите минуту' }, 429);
}

// Готовый ответ для открытых адресов (/top, /sig, /srv…): считаем не чаще раза в ttl, остальным отдаём сохранённое — из памяти или одной строкой из D1.
// Без этого любой мог бы за несколько минут потратить суточную норму KV (1000 списков) и D1 (5 млн строк), и сервер 24/7 остался бы без базы
const MEM = new Map();
async function snap(env, k, ttl, fn) {
  const now = Date.now(), m = MEM.get(k); if (m && now - m.t < ttl) return m.v;
  let old = null;
  try {
    await dbInit(env); const r = await env.DB.prepare('SELECT t,v FROM kc WHERE k=?').bind(k).first();
    if (r) {
      old = { t: r.t, v: JSON.parse(r.v) };
      // устарело — обновляет только один: кто первым передвинул время, остальные пока берут прежнее
      if (now - r.t < ttl || !(await env.DB.prepare('UPDATE kc SET t=? WHERE k=? AND t=?').bind(now, k, r.t).run()).meta.changes) { MEM.set(k, now - r.t < ttl ? old : { t: now, v: old.v }); return old.v; }
    }
  } catch {}
  let v; try { v = await fn(); } catch (e) { if (!old) throw e; MEM.set(k, { t: now, v: old.v }); return old.v; }
  MEM.set(k, { t: now, v });
  try { await env.DB.prepare('INSERT OR REPLACE INTO kc (k,t,v) VALUES (?,?,?)').bind(k, now, JSON.stringify(v)).run(); } catch {}
  return v;
}
// не чаще раза в ms на всех (настройка бота: повторные вызовы упираются в лимиты Telegram, и тогда встают алерты)
async function once(env, k, ms) { try { await dbInit(env); const n = Date.now(); return !!(await env.DB.prepare('INSERT INTO kc (k,t,v) VALUES (?,?,1) ON CONFLICT(k) DO UPDATE SET t=excluded.t WHERE kc.t < ?').bind(k, n, n - ms).run()).meta.changes; } catch { return true; } }
// сколько записей в KV человек потратил за сутки: у Cloudflare их 1000 в день на всех, один не должен забрать все
const KV_DAY = 250;
async function spend(env, id) {
  try { await dbInit(env); const d = Math.floor(Date.now() / 864e5), r = await env.DB.prepare('INSERT INTO kc (k,t,v) VALUES (?,?,1) ON CONFLICT(k) DO UPDATE SET v=CASE WHEN kc.t=excluded.t THEN kc.v+1 ELSE 1 END, t=excluded.t RETURNING v').bind('w:' + id, d).first(); return !r || +r.v <= KV_DAY; } catch { return true; }
}
// номер человека для чужих глаз: настоящий Telegram ID наружу не отдаём
async function pids(env, ids) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('pid:' + env.BOT_TOKEN), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Promise.all(ids.map(async (id) => [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(String(id))))].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('')));
}
const pid = async (env, id) => (await pids(env, [id]))[0];

async function api(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  return r.json();
}
const send = (env, chat, text, kb) =>
  api(env, 'sendMessage', { chat_id: chat, text: String(text).slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true, ...(kb ? { reply_markup: kb } : {}) });

// алерт картинкой: JPEG/PNG из скринера (data URL) → sendPhoto
async function sendPhoto(env, chat, dataUrl, caption, kb) {
  const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || m[2].length > 2_500_000) return { ok: false, description: 'bad image' };
  const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  const f = new FormData();
  f.append('chat_id', String(chat));
  f.append('photo', new Blob([bin], { type: 'image/' + m[1] }), 'alert.' + (m[1] === 'png' ? 'png' : 'jpg'));
  f.append('caption', String(caption || '').slice(0, 1024));
  f.append('parse_mode', 'HTML');
  if (kb) f.append('reply_markup', JSON.stringify(kb));
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: 'POST', body: f });
  return r.json();
}

async function hookSecret(token) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hook:' + token));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 48);
}

async function verify(auth, token) {
  if (!auth || typeof auth !== 'object' || !auth.hash || !/^\d{1,16}$/.test(String(auth.id)) || !/^\d{9,11}$/.test(String(auth.auth_date))) return false;
  if (Date.now() / 1000 - Number(auth.auth_date) > MAX_AGE) return false;
  // подпись считается по склеенным строкам «ключ=значение»: перенос строки в имени или в ключе позволил бы подсунуть чужой id, не меняя подписи
  for (const k in auth) if (!/^[a-z_]{1,32}$/.test(k) || (auth[k] != null && typeof auth[k] === 'object') || /[\n\r]/.test(String(auth[k]))) return false;
  const check = Object.keys(auth).filter((k) => k !== 'hash' && auth[k] !== undefined && auth[k] !== null && auth[k] !== '')
    .sort().map((k) => `${k}=${auth[k]}`).join('\n');
  const enc = new TextEncoder();
  const secret = await crypto.subtle.digest('SHA-256', enc.encode(token));
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(check));
  return same([...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join(''), auth.hash);
}

// ---------- настройки пользователей (KV) ----------
async function getPrefs(env, id) {
  if (!env.KV) return { ...DEF };
  try { return { ...DEF, ...(JSON.parse((await env.KV.get('u:' + id)) || '{}')), msg: 1 }; } catch { return { ...DEF }; }
}
// заглушить из алерта: монету или тип алертов на час (хранится в настройках пользователя: p.mu = { s: {DOGEUSDT: до}, k: {imp: до} })
// одна и та же монета на биржах зовётся по-разному: на Binance 1000PEPE, на OKX и Gate — PEPE. cBase — имя без множителя, cLike — условие «в тексте алерта эта монета под любым именем»
const cBase = (s) => String(s || '').replace(/USDT$/, '').replace(/^(?:1000000|10000|1000|1M)(?=[A-Z])/, '');
const cNames = (s) => { const b = cBase(s); return [b, '1000' + b, '1000000' + b, '1M' + b]; };
const cLike = '(text LIKE ? OR text LIKE ? OR text LIKE ? OR text LIKE ?)', cArgs = (s) => cNames(s).map((x) => '%<code>' + x + '</code>%');
function isMuted(p, s, k) { const n = Date.now(), m = p.mu || {}; return !!((s && m.s && Object.keys(m.s).some((x) => m.s[x] > n && cBase(x) === cBase(s))) || (k && m.k && m.k[k] > n)); }
function alSym(text, kb) {
  try { for (const r of (kb && kb.inline_keyboard) || []) for (const b of r || []) { const m = b && b.url && /#([\p{L}\p{N}]+USDT)\b/u.exec(b.url); if (m) return m[1]; } } catch {}
  // имя бывает из одной буквы (W, S, H) и не латиницей
  const m = /<code>([\p{Lu}\p{Lo}\p{N}]{1,20})<\/code>/u.exec(String(text || '')); return m ? (m[1].endsWith('USDT') ? m[1] : m[1] + 'USDT') : '';
}
function muteKb(kb, s, k) {
  const row = [], c = s ? s.replace('USDT', '') : '';
  if (s) row.push({ text: `🔕 ${c} на час`, callback_data: ('mu:s:' + s).slice(0, 64) });
  if (k && KINDS.some(([x]) => x === k && x !== 'srv')) row.push({ text: '🔕 Такие на час', callback_data: 'mu:k:' + k });
  if (!row.length) return kb;
  const rows = kb && kb.inline_keyboard ? kb.inline_keyboard.slice() : []; rows.push(row); return { inline_keyboard: rows };
}
async function setPrefs(env, id, p) { if (env.KV) await env.KV.put('u:' + id, JSON.stringify(p)); }

// тихие часы: 23:00–08:00 по Берлину
function isQuietNow() {
  const h = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hour12: false }));
  return h >= 23 || h < 8;
}

// ---------- экраны бота ----------
const mainKb = () => ({ inline_keyboard: [
  [{ text: '📱 Лента алертов', web_app: { url: APP_URL } }],
  [{ text: '📈 Открыть скринер', url: SITE }],
  [{ text: '⚙️ Настройки уведомлений', callback_data: 'set' }],
  [{ text: 'ℹ️ Что умеет скринер', callback_data: 'about' }, { text: '❔ Как пользоваться', callback_data: 'help' }],
] });

function welcome(name) {
  return `👋 Привет${name ? ', ' + esc(name) : ''}!\n\n<b>mamkupiscreener</b> — скринер для скальпинга криптофьючерсов. 🧪 <b>Бета, в активной разработке</b> — новые функции выходят почти каждый день.\n\n` +
    `⚡ Импульсы, пампы и прострелы · 🤖 роботы в стаканах 9 бирж и досье на них · 🐋 киты Hyperliquid, закупки на DEX, заводы на биржи, умные кошельки · 👻 призрак и турнир — проверка сигналов на бумаге · 🧱 плотности · ⇄ арбитраж и спред · 📊 ОИ, лонги и шорты · 🦔 ерши · 📱 алерты карточками сюда и лента в мини-приложении · 🛰 импульсы, пампы и фандинг сервер ищет сам круглые сутки.\n\n` +
    `<b>Как начать:</b>\n1. Откройте скринер на компьютере по кнопке ниже.\n2. Войдите через Telegram — и сигналы начнут приходить сюда.\n3. В «Настройках» выберите, какие уведомления получать.`;
}

function setText(p, kv) {
  return `⚙️ <b>Настройки уведомлений</b>\n\nНажимайте на кнопки, чтобы включить ✅ или выключить ❌.\n\n` +
    (p.pause ? '⏸ <b>Сейчас все уведомления на паузе.</b>\n\n' : '') +
    (p.quiet ? '🌙 Тихие часы: с 23:00 до 08:00 (Берлин) уведомления не приходят.\n\n' : '') +
    (kv ? '' : '⚠️ Хранилище настроек не подключено у владельца бота — изменения не сохранятся.\n\n') +
    'Сами сигналы (порог импульса, монеты и т.п.) настраиваются в скринере: ⚙ → Сигналы.\n\n' +
    '🛰 <b>Сервер 24/7</b> — пампы и импульсы ищет сам сервер каждую минуту, даже когда скринер закрыт и компьютер выключен. Приходят с пометкой 🛰.';
}
function setKb(p) {
  const rows = [];
  for (let i = 0; i < KINDS.length; i += 2) {
    rows.push(KINDS.slice(i, i + 2).map(([k, n]) => ({ text: `${p[k] ? '✅' : '❌'} ${n}`, callback_data: 't:' + k })));
  }
  rows.push([{ text: p.pause ? '▶️ Возобновить всё' : '⏸ Пауза на всё', callback_data: 't:pause' }, { text: `${p.quiet ? '✅' : '❌'} 🌙 Тихие часы`, callback_data: 't:quiet' }]);
  rows.push([{ text: '✅ Включить всё', callback_data: 'all:1' }, { text: '❌ Выключить всё', callback_data: 'all:0' }]);
  rows.push([{ text: '📈 Открыть скринер', url: SITE }, { text: '← Назад', callback_data: 'home' }]);
  return { inline_keyboard: rows };
}
const HELP = `❔ <b>Как пользоваться</b>\n\n` +
  `• Скринер работает в браузере на компьютере: роботы, плотности, киты, ерши, магнит и ваши «Свои условия» приходят сюда, пока он открыт.\n` +
  `• Сервер 24/7 (значок 🛰) сам ищет импульсы, пампы и перекос фандинга — эти сигналы приходят, даже когда скринер закрыт.\n` +
  `• В каждом сигнале название монеты копируется одним нажатием, а кнопка под ним открывает монету в скринере.\n` +
  `• Листинги и делистинги Binance, Bybit, OKX и Upbit сервер присылает сразу после анонса.\n` +
  `• Лента всех сигналов с графиками — кнопка «Алерты» слева от поля ввода или «📱 Лента алертов» в главном меню.\n` +
  `• Надоела монета или тип сигналов — нажмите под алертом «🔕 … на час» или «🔕 Такие на час». Вернуть — той же кнопкой.\n` +
  `• Какие сигналы присылать — в «Настройках» бота. Пороги и монеты — в настройках скринера.\n\n` +
  `<b>Команды:</b>\n/start — главное меню\n/settings — настройки уведомлений\n/pause — пауза на все уведомления\n/resume — снять паузу\n/help — эта справка`;

async function sendWelcome(env, chat, name) {
  const r = await api(env, 'sendPhoto', { chat_id: chat, photo: SITE + 'welcome.jpg?v=1', caption: welcome(name).slice(0, 1024), parse_mode: 'HTML', reply_markup: mainKb() });
  if (!r || !r.ok) return send(env, chat, welcome(name), mainKb());
  return r;
}

// ---------- обработка сообщений бота ----------
async function onUpdate(env, up) {
  if (up.callback_query) {
    const q = up.callback_query, id = q.from.id, chat = q.message && q.message.chat.id, mid = q.message && q.message.message_id, d = q.data || '';
    let p = await getPrefs(env, id), note = '';
    if (d.startsWith('mu:') || d.startsWith('um:')) {
      const [op, t, v] = d.split(':'), n = Date.now(); p.mu = p.mu || {}; p.mu.s = p.mu.s || {}; p.mu.k = p.mu.k || {};
      for (const g of ['s', 'k']) for (const x in p.mu[g]) if (p.mu[g][x] < n) delete p.mu[g][x];
      const nm = t === 's' ? v.replace('USDT', '') : (KINDS.find(([x]) => x === v) || [v, v])[1];
      if (op === 'mu') { p.mu[t][v] = n + 36e5; note = `🔕 ${nm}: тишина на час`; } else { for (const x of Object.keys(p.mu[t] || {})) if (x === v || (t === 's' && cBase(x) === cBase(v))) delete p.mu[t][x]; note = `🔔 ${nm}: снова присылаю`; }
      await setPrefs(env, id, p); await api(env, 'answerCallbackQuery', { callback_query_id: q.id, text: note });
      try {
        const rm = q.message && q.message.reply_markup;
        if (rm && rm.inline_keyboard && chat) {
          const flip = (b) => b.callback_data !== d ? b : op === 'mu' ? { text: t === 's' ? `🔔 Вернуть ${nm}` : '🔔 Вернуть такие', callback_data: 'um:' + t + ':' + v } : { text: t === 's' ? `🔕 ${nm} на час` : '🔕 Такие на час', callback_data: 'mu:' + t + ':' + v };
          await api(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: mid, reply_markup: { inline_keyboard: rm.inline_keyboard.map((r) => r.map(flip)) } });
        }
      } catch {}
      return;
    }
    if (d.startsWith('t:')) { const k = d.slice(2); p[k] = p[k] ? 0 : 1; await setPrefs(env, id, p); note = p[k] ? 'Включено' : 'Выключено'; if (k === 'srv') { await srvUsers(env, id, p.srv); if (p.srv) note = 'Сервер 24/7 включён: пампы и импульсы будут приходить, даже когда скринер закрыт'; } }
    else if (d.startsWith('all:')) { const v = d === 'all:1' ? 1 : 0; KINDS.forEach(([k]) => (p[k] = v)); if (v) p.pause = 0; await setPrefs(env, id, p); await srvUsers(env, id, p.srv); note = v ? 'Всё включено' : 'Всё выключено'; }
    await api(env, 'answerCallbackQuery', { callback_query_id: q.id, text: note });
    if (!chat) return;
    if (d === 'about') return sendWelcome(env, chat, q.from.first_name);
    if (q.message && q.message.photo) { // карточка с картинкой — отвечаем новым сообщением
      if (d === 'home') return send(env, chat, welcome(q.from.first_name), mainKb());
      if (d === 'help') return send(env, chat, HELP, { inline_keyboard: [[{ text: '← Назад', callback_data: 'home' }]] });
      return send(env, chat, setText(p, !!env.KV), setKb(p));
    }
    if (d === 'home') return api(env, 'editMessageText', { chat_id: chat, message_id: mid, text: welcome(q.from.first_name), parse_mode: 'HTML', reply_markup: mainKb() });
    if (d === 'help') return api(env, 'editMessageText', { chat_id: chat, message_id: mid, text: HELP, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: '← Назад', callback_data: 'home' }]] } });
    return api(env, 'editMessageText', { chat_id: chat, message_id: mid, text: setText(p, !!env.KV), parse_mode: 'HTML', reply_markup: setKb(p) });
  }
  const m = up.message;
  if (!m || !m.chat || m.chat.type !== 'private') return;
  const id = m.from.id, text = (m.text || '').trim(), cmd = text.split(/[\s@]/)[0].toLowerCase();
  if (cmd === '/settings') { const p = await getPrefs(env, id); return send(env, id, setText(p, !!env.KV), setKb(p)); }
  if (cmd === '/pause' || cmd === '/resume') { const p = await getPrefs(env, id); p.pause = cmd === '/pause' ? 1 : 0; await setPrefs(env, id, p); return send(env, id, p.pause ? '⏸ Все уведомления на паузе. /resume — включить обратно.' : '▶️ Уведомления снова включены.'); }
  if (cmd === '/help') return send(env, id, HELP, mainKb());
  if (cmd === '/id') return send(env, id, `Ваш Telegram ID: <code>${id}</code>`);
  if (cmd === '/users' && String(id) !== String(env.OWNER_ID || '').trim()) return send(env, id, `⛔ /users — только для владельца бота.\nВаш ID: <code>${id}</code>. Если бот ваш — впишите этот ID в секрет <b>OWNER_ID</b> в Cloudflare (Workers → mamkupi → Settings → Variables and Secrets) и нажмите Deploy.`);
  if (cmd === '/users') {
    if (!env.KV) return send(env, id, 'Хранилище KV не подключено — статистики нет.');
    const l = await env.KV.list({ prefix: 'seen:' });
    const all = (await Promise.all(l.keys.slice(0, 100).map(async (k) => { try { return { id: k.name.slice(5), ...JSON.parse((await env.KV.get(k.name)) || '{}') }; } catch { return null; } }))).filter(Boolean).sort((a, b) => (b.t || 0) - (a.t || 0));
    const day = all.filter((x) => Date.now() - (x.t || 0) < 864e5).length;
    const rows = all.slice(0, 20).map((x) => `• ${esc(x.n || '—')}${x.un ? ' @' + esc(x.un) : ''} — ${esc(new Date(x.t || 0).toLocaleString('ru-RU', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}`).join('\n');
    return send(env, id, `👥 Всего людей (скринер + бот): <b>${l.keys.length}${l.list_complete ? '' : '+'}</b>\nЗаходили за сутки: <b>${day}</b>\n\n<b>Последние:</b>\n${rows || '—'}`);
  }
  // /start и любое другое сообщение — главное меню (на /start — карточка со всем функционалом)
  if (cmd === '/start') await sendWelcome(env, id, m.from.first_name);
  else await send(env, id, welcome(m.from.first_name), mainKb());
  if (cmd === '/start') await notifyOwnerOnce(env, m.from, 'bot');
}

// уведомление владельцу — только о новых людях (если подключено хранилище), иначе каждый раз
async function notifyOwnerOnce(env, u, where) {
  if (!env.OWNER_ID || String(u.id) === String(env.OWNER_ID).trim()) return;
  if (env.KV) {
    const k = 'seen:' + u.id, was = await env.KV.get(k);
    let old = {}; try { old = JSON.parse(was || '{}') || {}; } catch {}
    if (was && Date.now() - (old.t || 0) < 36e5) return;
    await env.KV.put(k, JSON.stringify({ t: Date.now(), un: u.username || '', n: u.first_name || '' }));
    if (was) return;
  }
  const name = [u.first_name, u.last_name].filter(Boolean).join(' ');
  const when = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Berlin' });
  await send(env, String(env.OWNER_ID).trim(), `${where === 'bot' ? '🆕 <b>Новый человек в боте</b>' : '👤 <b>Новый вход в скринер</b>'}\n\nИмя: ${esc(name)}\n` +
    (u.username ? `Ник: @${esc(u.username)}\n` : '') + `ID: <code>${esc(u.id)}</code>\n🕐 ${esc(when)}`);
}


// ===== Нейро-озвучка алертов (голоса Microsoft Neural: Светлана, Дария) =====
const TTS_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const TTS_VER = '143.0.3650.75';
async function sha256hex(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase(); }
async function edgeTts(text, voice, rate) {
  let ticks = Math.floor(Date.now() / 1000) + 11644473600; ticks -= ticks % 300;
  const gec = await sha256hex(String(BigInt(ticks) * 10000000n) + TTS_TOKEN);
  const cid = crypto.randomUUID().replace(/-/g, '');
  const url = `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TTS_TOKEN}&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=1-${TTS_VER}&ConnectionId=${cid}`;
  const resp = await fetch(url, { headers: { Upgrade: 'websocket', Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold', 'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${TTS_VER.split('.')[0]}.0.0.0 Safari/537.36 Edg/${TTS_VER}`, Pragma: 'no-cache', 'Cache-Control': 'no-cache' } });
  const ws = resp.webSocket; if (!ws) throw new Error('tts ws ' + resp.status);
  ws.accept();
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ts = new Date().toString();
  const chunks = [];
  const done = new Promise((res, rej) => {
    const to = setTimeout(() => rej(new Error('tts timeout')), 8000);
    ws.addEventListener('message', (e) => {
      if (typeof e.data === 'string') { if (e.data.includes('Path:turn.end')) { clearTimeout(to); res(); } return; }
      const b = new Uint8Array(e.data), hl = (b[0] << 8) | b[1], head = new TextDecoder().decode(b.slice(2, 2 + hl));
      if (head.includes('Path:audio')) chunks.push(b.slice(2 + hl));
    });
    ws.addEventListener('close', () => { clearTimeout(to); res(); });
    ws.addEventListener('error', () => { clearTimeout(to); rej(new Error('tts ws error')); });
  });
  ws.send(`X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`);
  ws.send(`X-RequestId:${cid}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${ts}Z\r\nPath:ssml\r\n\r\n<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ru-RU'><voice name='Microsoft Server Speech Text to Speech Voice (ru-RU, ${voice})'><prosody pitch='+0Hz' rate='${rate}' volume='+0%'>${esc(text)}</prosody></voice></speak>`);
  await done; try { ws.close(); } catch (e) {}
  const n = chunks.reduce((a, c) => a + c.length, 0); if (!n) throw new Error('tts empty');
  const out = new Uint8Array(n); let o = 0; chunks.forEach((c) => { out.set(c, o); o += c.length; });
  return out;
}

// ===== ПОСЛЕДНЯЯ СВЕЧА — симуляция боя (одинаковая в браузере и на сервере)
// Только + - * / и Math.sqrt/floor/abs/min/max — чтобы результат был одинаковым в любом браузере.
const GS = (() => {
  const PI = 3.141592653589793;
  function sn(x) { // свой синус (полином), детерминированный
    x = x % (2 * PI); if (x > PI) x -= 2 * PI; if (x < -PI) x += 2 * PI;
    const x2 = x * x; return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110)))));
  }
  const cs = (x) => sn(x + PI / 2);
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hash(a, b) { let h = (a ^ Math.imul(b + 0x9E3779B9, 0x85EBCA6B)) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x7FEB352D) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x846CA68B) >>> 0; return (h ^ (h >>> 16)) >>> 0; }
  const CX = 320, CY = 300; // центр арены
  // пуля: k 0 прямоугольник, 1 гор. луч, 2 верт. луч; c цвет 0 белый 1 красный 2 зелёный 3 золото 4 синий (бьёт, только если двигаешься) 5 оранжевый (бьёт, если стоишь)
  function B(o) { return Object.assign({ k: 0, x: 0, y: 0, w: 8, h: 8, vx: 0, vy: 0, ax: 0, ay: 0, wt: 0, lt: -1, hm: 0, c: 0, fk: -1, d: 0 }, o); }

  // ===== волны боссов. f(s,t) вызывается каждый тик (60 в секунду)
  const BOSSES = {
    1: { name: 'КУКЛОВОД', frame: 101, waves: [
      { d: 640, box: [220, 170], f(s, t) { // нити: свечи падают, перед этим видна нить
        const n = 26 - Math.min(14, (t / 60) | 0);
        if (t % n === 0) { const x = s.freeX(10, 8) + 5, up = s.r() < .5; s.add(B({ x: x - 5, y: s.by0() - 40, w: 10, h: 26 + s.r() * 22, vy: 3.2 + t / 300, wt: 28, c: up ? 2 : 1 })); }
      } },
      { d: 700, box: [240, 170], f(s, t) { // стены-плотности с щелью, щель гуляет как на нитке
        const n = 46 - Math.min(16, (t / 50) | 0);
        if (t % n === 0) { const gh = 40, gy = s.by0() + 10 + (s.box.h - gh - 20) * (.5 + .45 * sn(t / 37 + s.ph)); s.wall(true, gy, gh, -3.4 - t / 400, 0); }
      } },
      { d: 640, box: [200, 200], f(s, t) { // переставляшки: блоки появляются там, где ты будешь
        const n = 34 - Math.min(16, (t / 40) | 0);
        if (t % n === 0) { const px = s.hx + s.mvx * 18, py = s.hy + s.mvy * 18; s.add(B({ x: px - 14, y: py - 14, w: 28, h: 28, wt: 30, lt: 26, c: 0 })); }
        if (t % 90 === 45) { for (let i = 0; i < 4; i++) { const a = i * PI / 2 + t / 50; s.add(B({ x: s.hx + cs(a) * 140 - 5, y: s.hy + sn(a) * 140 - 5, w: 10, h: 10, hm: .055 + t / 30000, lt: 200, c: 1 })); } }
      } },
      { d: 700, box: [260, 160], f(s, t) { // спуфинг: синие стены — бьют, только если двигаешься; белые — всегда
        const n = 40 - Math.min(12, (t / 60) | 0);
        if (t % n === 0) { const k = (t / n) | 0, grp = (k / 5) | 0; if (k % 5 === 4) return; const fromL = grp % 2 === 0, blue = s.r() < .4, gh = 40, lim = s.box.h - gh - 16;
          if (s.lg == null) s.lg = lim / 2; s.lg = Math.max(0, Math.min(lim, s.lg + (s.r() - .5) * 110)); const gy = s.by0() + 8 + s.lg;
          if (blue) s.add(B({ x: fromL ? s.bx0() - 14 : s.bx1() + 2, y: s.by0(), w: 12, h: s.box.h, vx: fromL ? 3.6 : -3.6, c: 4 }));
          else s.wall(!fromL, gy, gh, fromL ? 3.6 : -3.6, 0); }
      } },
      { d: 700, box: [220, 220], f(s, t) { // ценовые нити: лучи крест-накрест
        const n = 50 - Math.min(22, (t / 40) | 0);
        if (t % n === 0) { const k = 1 + (s.r() < .5 ? 1 : 0); for (let i = 0; i < 1 + (t > 300 ? 1 : 0); i++) { const hor = (i + (t / n | 0)) % 2 === 0;
          if (hor) { const y = s.r() < .55 ? s.hy : s.by0() + s.r() * s.box.h; s.add(B({ k: 1, x: s.bx0(), y: y - 9, w: s.box.w, h: 18, wt: 34, lt: 16, c: k })); }
          else { const x = s.r() < .55 ? s.hx : s.bx0() + s.r() * s.box.w; s.add(B({ k: 2, x: x - 9, y: s.by0(), w: 18, h: s.box.h, wt: 34, lt: 16, c: k })); } } }
      } },
      { d: 880, box: [230, 190], f(s, t) { // финал куклы: нити + переставляшки + стены
        const sp = 1 + t / 840;
        if (t % ((22 / sp) | 0) === 0) { const x = s.freeX(10, 8) + 5; s.add(B({ x: x - 5, y: s.by0() - 40, w: 10, h: 30, vy: 3.6 * sp, wt: 24, c: s.r() < .5 ? 2 : 1 })); }
        if (t % 70 === 35) s.add(B({ x: s.hx - 14, y: s.hy - 14, w: 28, h: 28, wt: 28, lt: 22 }));
        if (t > 300 && t % 110 === 0) { const gh = 46, gy = s.by0() + 10 + s.r() * (s.box.h - gh - 20); s.wall(true, gy, gh, -3 * sp, 0); }
      } },
    ] },
    2: { name: 'ПАЛАЧ', frame: 102, waves: [
      { d: 700, box: [260, 140], blue: 1, f(s, t) { // топор: свечи по полу — прыгай; высокие — пригнись
        const n = 52 - Math.min(18, (t / 40) | 0);
        if (t % n === 0) { const L = s.r() < .5, hi = s.r() < .3, h = hi ? s.box.h - 34 : 22 + s.r() * 12;
          s.add(B({ x: L ? s.bx0() - 12 : s.bx1() + 2, y: hi ? s.by0() : s.by1() - h, w: 10, h, vx: (L ? 1 : -1) * (3.6 + t / 300), c: hi ? 4 : 1 })); }
      } },
      { d: 700, box: [230, 200], f(s, t) { // каскад ликвидаций: косой дождь, ветер меняется
        const wind = sn(t / 90) * 2.2, n = 5 - Math.min(2, (t / 250) | 0);
        if (t % n === 0) s.add(B({ x: s.bx0() - 30 + s.r() * (s.box.w + 60), y: s.by0() - 10, w: 6, h: 6, vx: wind, vy: 2.6 + s.r() * 1.4 + t / 500, c: 1 }));
      } },
      { d: 700, box: [240, 200], f(s, t) { // пробой уровней: лучи серией
        const n = 34 - Math.min(12, (t / 50) | 0);
        if (t % n === 0) { const hor = (t / n | 0) % 2 === 0; const v = hor ? s.hy + (s.r() - .5) * 30 : s.hx + (s.r() - .5) * 30;
          s.add(hor ? B({ k: 1, x: s.bx0(), y: v - 10, w: s.box.w, h: 20, wt: 30, lt: 12, c: 1 }) : B({ k: 2, x: v - 10, y: s.by0(), w: 20, h: s.box.h, wt: 30, lt: 12, c: 1 })); }
      } },
      { d: 760, box: [300, 190], f(s, t) { // сжатие: арена сужается, сверху сыплются свечи
        s.box.tw = 300 - Math.min(210, t * .35);
        if (t % 9 === 0) s.add(B({ x: s.freeX(8, 6), y: s.by0() - 20, w: 8, h: 16, vy: 3.4 + t / 400, wt: 16, c: 1 }));
      } },
      { d: 760, box: [260, 150], blue: 1, f(s, t) { // маржин-колл: шипы из пола + свечи сбоку
        if (t % 40 === 0) { const x = s.r() < .5 ? s.hx : s.bx0() + s.r() * s.box.w; s.add(B({ x: x - 16, y: s.by1() - 40, w: 32, h: 40, wt: 34, lt: 20, c: 1 })); }
        if (t % 64 === 20) { const L = s.r() < .5; s.add(B({ x: L ? s.bx0() - 12 : s.bx1() + 2, y: s.by1() - 24, w: 10, h: 24, vx: (L ? 1 : -1) * 4.2, c: 1 })); }
      } },
      { d: 820, box: [240, 220], f(s, t) { // палач: самонаводящиеся топоры + дождь
        if (t % 60 === 0) { const a = s.r() * PI * 2; s.add(B({ x: s.hx + cs(a) * 160 - 7, y: s.hy + sn(a) * 160 - 7, w: 14, h: 14, hm: .07 + t / 20000, lt: 240, c: 1 })); }
        if (t % 7 === 0) s.add(B({ x: s.bx0() + s.r() * s.box.w - 3, y: s.by0() - 10, w: 6, h: 6, vy: 3 + t / 400, c: 0 }));
      } },
      { d: 1000, box: [250, 190], blue: 1, f(s, t) { // казнь: всё сразу
        const sp = 1 + t / 900;
        if (t % ((44 / sp) | 0) === 0) { const L = s.r() < .5; s.add(B({ x: L ? s.bx0() - 12 : s.bx1() + 2, y: s.by1() - 26, w: 10, h: 26, vx: (L ? 1 : -1) * 4 * sp, c: 1 })); }
        if (t % 50 === 25) s.add(B({ k: 1, x: s.bx0(), y: s.by0() + 10 + s.r() * (s.box.h - 90), w: s.box.w, h: 18, wt: 30, lt: 14, c: 1 }));
        if (t > 400 && t % 90 === 0) s.add(B({ x: s.hx - 16, y: s.by1() - 44, w: 32, h: 44, wt: 30, lt: 18, c: 1 }));
      } },
    ] },
    3: { name: 'КОРОЛЬ-КИТ', frame: 103, waves: [
      { d: 760, box: [240, 200], f(s, t) { // монетный фонтан: монеты летят дугой
        const n = 9 - Math.min(4, (t / 180) | 0);
        if (t % n === 0) { const x = s.bx0() + s.r() * s.box.w; s.add(B({ x: x - 5, y: s.by1() + 6, w: 10, h: 10, vx: (s.r() - .5) * 2.4, vy: -6.2 - s.r() * 1.6, ay: .13, c: 3 })); }
      } },
      { d: 760, box: [260, 160], blue: 1, f(s, t) { // памп/дамп: гравитация переворачивается
        if (t % 150 === 0 && t > 0) s.grav = -s.grav;
        if (t % 34 === 0) { const L = s.r() < .5, h = 20 + s.r() * 14, top = s.grav < 0; s.add(B({ x: L ? s.bx0() - 12 : s.bx1() + 2, y: top ? s.by0() : s.by1() - h, w: 10, h, vx: (L ? 1 : -1) * (3.8 + t / 300), c: 3 })); }
      } },
      { d: 820, box: [230, 230], f(s, t) { // волна объёма: кольца с дыркой сходятся к сердцу
        if (t % 70 === 0) { const gap = s.r() * PI * 2, N = 18; for (let i = 0; i < N; i++) { const a = i * 2 * PI / N; let da = a - gap; da = da % (2 * PI); if (da < 0) da += 2 * PI; if (da < .55 || da > 2 * PI - .55) continue;
          s.add(B({ x: CX + cs(a) * 170 - 5, y: CY + sn(a) * 170 - 5, w: 10, h: 10, vx: -cs(a) * (2.2 + t / 500), vy: -sn(a) * (2.2 + t / 500), lt: 150, c: 3 })); } }
      } },
      { d: 820, box: [250, 200], f(s, t) { // кит заглатывает: стены сверху и снизу смыкаются, щель гуляет
        if (t % 44 === 0) { const gw = 44 - Math.min(10, t / 80), gx = s.bx0() + 12 + (s.box.w - gw - 24) * (.5 + .45 * sn(t / 61 + s.ph)); s.wall2(gx, gw, -3.6 - t / 300); }
        if (t % 40 === 20) s.add(B({ x: s.bx0() - 10, y: s.by0() + s.r() * s.box.h, w: 8, h: 8, vx: 3, c: 0 }));
      } },
      { d: 880, box: [240, 210], f(s, t) { // золотой дождь + лучи-хаи
        if (t % 6 === 0) s.add(B({ x: s.freeX(6, 4), y: s.by0() - 10, w: 6, h: 10, vy: 3.2 + s.r() * 1.2 + t / 500, c: 3 }));
        if (t % 44 === 0) { const hor = s.r() < .5; s.add(hor ? B({ k: 1, x: s.bx0(), y: s.hy - 9, w: s.box.w, h: 18, wt: 28, lt: 14, c: 3 }) : B({ k: 2, x: s.hx - 9, y: s.by0(), w: 18, h: s.box.h, wt: 28, lt: 14, c: 3 })); }
      } },
      { d: 880, box: [260, 170], blue: 1, f(s, t) { // гравитация скачет чаще + шипы
        if (t % 110 === 0 && t > 0) s.grav = -s.grav;
        if (t % 38 === 0) { const top = s.grav < 0, x = s.r() < .5 ? s.hx : s.bx0() + s.r() * s.box.w; s.add(B({ x: x - 15, y: top ? s.by0() : s.by1() - 40, w: 30, h: 40, wt: 30, lt: 16, c: 3 })); }
        if (t % 52 === 26) { const L = s.r() < .5, top = s.grav < 0; s.add(B({ x: L ? s.bx0() - 12 : s.bx1() + 2, y: top ? s.by0() : s.by1() - 24, w: 10, h: 24, vx: (L ? 1 : -1) * 4.4, c: 3 })); }
      } },
      { d: 2440, box: [230, 210], f(s, t) { // ФИНАЛ: 40 секунд выживания, всё быстрее
        const sp = 1 + t / 2400, ph = (t / 600) | 0;
        if (t % ((13 / sp) | 0 || 1) === 0) s.add(B({ x: s.freeX(7, 4), y: s.by0() - 12, w: 7, h: 10, vy: 3 * sp + s.r(), c: 3 }));
        if (ph >= 1 && t % 100 === 0) { const gap = s.r() * PI * 2, N = 14; for (let i = 0; i < N; i++) { const a = i * 2 * PI / N; let da = (a - gap) % (2 * PI); if (da < 0) da += 2 * PI; if (da < .75 || da > 2 * PI - .75) continue; s.add(B({ x: CX + cs(a) * 160 - 5, y: CY + sn(a) * 160 - 5, w: 10, h: 10, vx: -cs(a) * 2.1 * sp, vy: -sn(a) * 2.1 * sp, lt: 140, c: 0 })); } }
        if (ph >= 2 && t % 75 === 10) s.add(B({ k: (t / 55 | 0) % 2 ? 1 : 2, x: s.bx0(), y: s.by0(), w: 18, h: 18, wt: 30, lt: 14, c: 3, d: 1 }));
        if (ph >= 3 && t % 130 === 40) { const a = s.r() * PI * 2; s.add(B({ x: s.hx + cs(a) * 150 - 7, y: s.hy + sn(a) * 150 - 7, w: 14, h: 14, hm: .06, lt: 200, c: 1 })); }
      } },
    ] },
  };

  class Sim {
    constructor(boss, wave, seed, lives) {
      lives = Math.max(0, Math.min(12, lives | 0)); let df = 1; for (let i = 0; i < lives; i++) df *= 1.5; this.df = df; this.sv = Math.sqrt(df); this.pt = 0; this.pk = 0;
      const W = BOSSES[boss].waves[wave]; this.W = W; this.D = W.d; this.t = 0; this.rs = hash(seed >>> 0, boss * 100 + wave + lives * 1000); this.ph = this.r() * 6.28;
      this.box = { w: W.box[0], h: W.box[1], tw: W.box[0], th: W.box[1] }; this.hx = CX; this.hy = CY; this.vy = 0; this.blue = !!W.blue; this.grav = 1; this.gnd = 0; this.mvx = 0; this.mvy = 0; this.moved = 0;
      this.bs = []; this.dead = 0; this.jh = 0;
      if (this.blue) this.hy = CY + this.box.h / 2 - 8;
    }
    r() { this.rs = (this.rs + 0x6D2B79F5) >>> 0; let t = this.rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    clone() { const c = Object.create(Sim.prototype); Object.assign(c, this); c.box = Object.assign({}, this.box); c.bs = this.bs.map((q) => Object.assign({}, q)); return c; }
    bx0() { return CX - this.box.w / 2; } bx1() { return CX + this.box.w / 2; } by0() { return CY - this.box.h / 2; } by1() { return CY + this.box.h / 2; }
    freeX(w, pad) { // место для свечи, чтобы свечи не падали одна на другую
      const now = this.t; this.rx = (this.rx || []).filter((q) => now - q[1] < 26);
      let x = 0; for (let k = 0; k < 8; k++) { x = this.bx0() + 4 + this.r() * (this.box.w - w - 8); if (!this.rx.some((q) => Math.abs(q[0] - x) < w + pad)) break; }
      this.rx.push([x, now]); return x; }
    add(b) { b.vx *= this.sv; b.vy *= this.sv; b.ay *= this.df; b.hm *= this.df; if (this.bs.length < 200) this.bs.push(b); }
    wall(fromRight, gy, gh, vx, c) { const x = fromRight ? this.bx1() + 2 : this.bx0() - 14; this.add(B({ x, y: this.by0() - 4, w: 12, h: gy - this.by0() + 4, vx, c, gp: 1, gy, gh })); this.add(B({ x, y: gy + gh, w: 12, h: this.by1() - gy - gh + 4, vx, c })); }
    wall2(gx, gw, vy) { const y = this.by1() + 2; this.add(B({ x: this.bx0() - 4, y, w: gx - this.bx0() + 4, h: 12, vy, gp: 2, gx, gw })); this.add(B({ x: gx + gw, y, w: this.bx1() - gx - gw + 4, h: 12, vy })); }
    step(m) { // m: битовая маска 1 W, 2 A, 4 S, 8 D
      if (this.dead || this.t >= this.D) return;
      const b = this.box; b.w += (b.tw - b.w) * .08; b.h += (b.th - b.h) * .08;
      const sp = 2.9, L = (m & 2) ? 1 : 0, R = (m & 8) ? 1 : 0, U = (m & 1) ? 1 : 0, Dn = (m & 4) ? 1 : 0, ox = this.hx, oy = this.hy;
      this.hx += (R - L) * sp;
      if (!this.blue) this.hy += (Dn - U) * sp;
      else { const g = this.grav; this.vy += .3 * g; if (U && this.gnd) { this.vy = -5.6 * g; this.gnd = 0; this.jh = 1; } if (!U && this.jh && this.vy * g < -1.5) { this.vy = -1.5 * g; this.jh = 0; } if (this.vy * g > 7) this.vy = 7 * g; this.hy += this.vy; }
      const x0 = this.bx0() + 7, x1 = this.bx1() - 7, y0 = this.by0() + 7, y1 = this.by1() - 7;
      if (this.hx < x0) this.hx = x0; if (this.hx > x1) this.hx = x1;
      this.gnd = 0;
      if (this.hy > y1) { this.hy = y1; if (this.blue && this.grav > 0) { this.vy = 0; this.gnd = 1; this.jh = 0; } }
      if (this.hy < y0) { this.hy = y0; if (this.blue && this.grav < 0) { this.vy = 0; this.gnd = 1; this.jh = 0; } else if (this.blue) this.vy = 0; }
      this.mvx = this.hx - ox; this.mvy = this.hy - oy; this.moved = (this.mvx !== 0 || (!this.blue && this.mvy !== 0)) ? 1 : 0;
      if (this.t >= 40) { this.pt += this.sv; while (this.pk < this.pt) { this.W.f(this, this.pk); this.pk++; } } // 2/3 секунды, чтобы осмотреться; при возрождении атаки идут чаще
      const hx = this.hx, hy = this.hy, hr = 4, out = [];
      for (const q of this.bs) {
        if (q.k === 1) { q.x = this.bx0(); q.w = this.box.w; } else if (q.k === 2) { q.y = this.by0(); q.h = this.box.h; }
        if (q.d && q.wt > 16) { if (q.k === 1) q.y = hy - 9; else q.x = hx - 9; }
        if (q.wt > 0) { q.wt--; out.push(q); continue; }
        if (q.hm) { const dx = hx - (q.x + q.w / 2), dy = hy - (q.y + q.h / 2), dd = Math.sqrt(dx * dx + dy * dy) || 1; q.vx += dx / dd * q.hm; q.vy += dy / dd * q.hm; const v = Math.sqrt(q.vx * q.vx + q.vy * q.vy), mx = 3.2 * this.sv; if (v > mx) { q.vx *= mx / v; q.vy *= mx / v; } }
        q.vx += q.ax; q.vy += q.ay; q.x += q.vx; q.y += q.vy; if (q.lt > 0) q.lt--;
        const hit = hx + hr > q.x && hx - hr < q.x + q.w && hy + hr > q.y && hy - hr < q.y + q.h;
        if (hit && (q.c === 4 ? this.moved : q.c === 5 ? !this.moved : 1)) this.dead = 1;
        const far = q.x > 700 || q.x + q.w < -60 || q.y > 640 || q.y + q.h < -80;
        if (q.lt !== 0 && !far) out.push(q);
      }
      this.bs = out; this.t++;
    }
  }
  // запись ввода: [маска,кол-во, маска,кол-во ...]
  function rle(a) { const o = []; for (const m of a) { if (o.length && o[o.length - 2] === m && o[o.length - 1] < 65535) o[o.length - 1]++; else o.push(m, 1); } return o; }
  function verify(boss, wave, seed, rec, lives) { const s = new Sim(boss, wave, seed, lives); let n = 0; for (let i = 0; i + 1 < rec.length; i += 2) { const m = rec[i] & 15, c = rec[i + 1]; for (let k = 0; k < c; k++) { if (s.t >= s.D) break; s.step(m); n++; if (s.dead) return { ok: false, t: s.t }; } } return { ok: s.t >= s.D && !s.dead, t: s.t }; }
  return { BOSSES, Sim, rle, verify, CX, CY, sn, cs };
})();


// ===== Игра «Последняя свеча»: проверка прохождения на сервере (рамки нельзя накрутить)
async function gSig(env, s) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('game:' + env.BOT_TOKEN), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); const b = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
// бой хранится в D1: за одну игру набирается десятки записей, а в KV их 1000 в сутки на всех
const gsGet = async (env, id) => { try { const r = await env.DB.prepare('SELECT v FROM kc WHERE k=? AND t>?').bind('gs:' + id, Date.now() - 4 * 36e5).first(); return r ? JSON.parse(r.v) : null; } catch { return null; } };
const gsPut = (env, id, g) => env.DB.prepare('INSERT OR REPLACE INTO kc (k,t,v) VALUES (?,?,?)').bind('gs:' + id, Date.now(), JSON.stringify(g)).run();
const gsDel = (env, id) => env.DB.prepare('DELETE FROM kc WHERE k=?').bind('gs:' + id).run();
async function gXp(env, id) { try { return JSON.parse((await env.KV.get('xp:' + id)) || '{}'); } catch { return {}; } }
async function gGame(env, url, data, a) {
  if (!env.KV || !(await dbInit(env))) return { ok: false, error: 'нет хранилища' };
  const id = String(a.id), now = Date.now(), v = await gXp(env, id), gf = Array.isArray(v.gf) ? v.gf : [];
  if (url.pathname === '/game/status') return { ok: true, gf };
  const boss = Math.max(1, Math.min(3, Number(data.boss) | 0)), BS = GS.BOSSES[boss];
  if (url.pathname === '/game/start') {
    if (boss > 1 && !gf.includes(GS.BOSSES[boss - 1].frame)) return { ok: false, error: 'Сначала пройдите предыдущий уровень' };
    const seed = crypto.getRandomValues(new Uint32Array(1))[0], t = now, sig = await gSig(env, `${id}|${boss}|${seed}|${t}`);
    await gsPut(env, id, { boss, seed, t, w: 0, off: 0, st: null, tk: 0, lives: 0 });
    return { ok: true, seed, t, sig };
  }
  if (url.pathname === '/game/revive') { // возрождение: та же волна заново, всё дальше в 1.5 раза сложнее
    const g = await gsGet(env, id);
    if (!g || g.boss !== boss || g.seed !== (Number(data.seed) >>> 0)) return { ok: false, error: 'Бой не найден — начните заново' };
    g.lives = Math.min(12, (g.lives || 0) + 1); g.off = 0; g.st = null;
    await gsPut(env, id, g); return { ok: true, lives: g.lives, w: g.w };
  }
  if (url.pathname === '/game/wave') {
    const g = await gsGet(env, id);
    if (!g || g.boss !== boss || g.seed !== (Number(data.seed) >>> 0) || !same(data.sig, await gSig(env, `${id}|${boss}|${g.seed}|${g.t}`))) return { ok: false, error: 'Бой не найден — начните заново' };
    const w = Number(data.w) | 0; if (w !== g.w) return { ok: false, error: 'Не та волна', need: g.w };
    const rec = Array.isArray(data.rec) ? data.rec.slice(0, 20000).map((x) => Number(x) | 0) : [];
    const sim = new GS.Sim(boss, w, g.seed, g.lives || 0); if (g.st) Object.assign(sim, g.st, { box: g.st.box, bs: g.st.bs });
    let i = 0, used = 0; const LIM = 700; let ok = true;
    for (; i + 1 < rec.length && sim.t < sim.D; i += 2) { const m = rec[i] & 15, c = rec[i + 1]; for (let k = 0; k < c; k++) { used++; if (used <= g.off) continue; if (sim.t >= sim.D) break; sim.step(m); if (sim.dead) { ok = false; break; } if (used - g.off >= LIM) break; } if (!ok || used - g.off >= LIM) break; }
    if (!ok) { await gsDel(env, id); return { ok: false, error: 'Запись боя не сошлась — сердце было задето' }; }
    if (sim.t < sim.D) {
      if (used - g.off < LIM) return { ok: false, error: 'Запись волны неполная' };
      g.off = used; const st = {}; for (const k of ['t', 'pt', 'pk', 'rs', 'ph', 'box', 'hx', 'hy', 'vy', 'blue', 'grav', 'gnd', 'mvx', 'mvy', 'moved', 'bs', 'dead', 'jh', 'lg', 'rx']) st[k] = sim[k]; g.st = st;
      await gsPut(env, id, g); return { ok: true, more: true };
    }
    g.tk += sim.D; g.w++; g.off = 0; g.st = null;
    if ((now - g.t) / 1000 < g.tk / 60 * 0.85) { await gsDel(env, id); return { ok: false, error: 'Слишком быстро для живого человека' }; }
    if (g.w >= BS.waves.length) {
      await gsDel(env, id);
      if (!gf.includes(BS.frame)) { gf.push(BS.frame); v.gf = gf; v.gw = Object.assign(v.gw || {}, { [boss]: now });
        let meta = {}; try { const l = await env.KV.getWithMetadata('xp:' + id); meta = l.metadata || {}; } catch {}
        await env.KV.put('xp:' + id, JSON.stringify(v), { metadata: meta });
        try { await send(env, String(env.OWNER_ID || '').trim(), `🎮 <b>${esc([a.first_name, a.last_name].filter(Boolean).join(' '))}</b> победил босса «${BS.name}» в игре и получил рамку!${g.lives ? ` (возрождений: ${g.lives})` : ' Без единой смерти!'}`); } catch {} }
      return { ok: true, done: true, win: true, gf, lives: g.lives || 0 };
    }
    await gsPut(env, id, g);
    return { ok: true, done: true, next: g.w };
  }
  return { ok: false, error: 'нет такого метода' };
}


// ===== Мини-приложение в Telegram: лента алертов (база D1, привязка DB)
const APP_URL = SITE + 'app.html';
let dbReady = false;
async function dbInit(env) { if (!env.DB || dbReady) return !!env.DB; await env.DB.batch([env.DB.prepare('CREATE TABLE IF NOT EXISTS al (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, t INTEGER, kind TEXT, text TEXT, kb TEXT)'), env.DB.prepare('CREATE INDEX IF NOT EXISTS al_u ON al(uid, id)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS sy (uid TEXT PRIMARY KEY, t INTEGER, data TEXT)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS sig (t INTEGER, k TEXT, s TEXT, d INTEGER, PRIMARY KEY (t, k, s))'), env.DB.prepare('CREATE TABLE IF NOT EXISTS gb (uid TEXT PRIMARY KEY, n TEXT, t INTEGER, data TEXT)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS kc (k TEXT PRIMARY KEY, t INTEGER, v)')]); dbReady = true; return true; }
// скринер открыт сразу на двух устройствах (компьютер и телефон) — каждый пришлёт тот же алерт. Второй за 90 секунд не отправляем:
// сравниваем вид алерта и первую строку без цифр (цены и проценты на двух устройствах чуть расходятся)
const alHead = (t) => String(t || '').split('\n')[0].replace(/<[^>]+>/g, '').replace(/[\d.,$%×+\-−]+/g, '#').replace(/\s+/g, ' ').trim();
async function alDevDup(env, uid, kind, text) {
  // ценовые алерты и «Свои условия» — явные правила пользователя: два срабатывания подряд по одной монете — это два разных уровня/правила
  if (!env.DB || !kind || kind === 'test' || kind === 'al' || kind === 'ca' || String(text).startsWith('🛰')) return false;
  try {
    const { results } = await env.DB.prepare("SELECT text FROM al WHERE uid=? AND kind=? AND t>? AND text NOT LIKE '🛰%' ORDER BY t DESC LIMIT 6").bind(String(uid), kind, Date.now() - 90e3).all();
    const h = alHead(text);
    return !!h && (results || []).some((r) => alHead(r.text) === h);
  } catch { return false; }
}
async function alSave(env, uid, kind, text, kb) {
  let id = 0, kbs = kb ? JSON.stringify(kb) : null; if (kbs && kbs.length > 2000) kbs = null; // обрезанные посередине кнопки не прочитать, и из-за них не открывалась вся лента
  try { if (!(await dbInit(env))) return 0; const r = await env.DB.prepare('INSERT INTO al (uid,t,kind,text,kb) VALUES (?,?,?,?,?)').bind(String(uid), Date.now(), String(kind || '').slice(0, 12), String(text).slice(0, 4000), kbs).run(); id = (r && r.meta && r.meta.last_row_id) || 0;
    if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM al WHERE uid=? AND id < (SELECT id FROM al WHERE uid=? ORDER BY id DESC LIMIT 1 OFFSET 600)').bind(String(uid), String(uid)).run(); } catch (e) {}
  return id;
}
async function webAppUser(env, init) { // проверка подписи Telegram WebApp initData
  try { const P = new URLSearchParams(init || ''), hash = P.get('hash'); if (!hash) return null; P.delete('hash');
    const dcs = [...P.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => k + '=' + v).join('\n'), enc = new TextEncoder();
    const k1 = await crypto.subtle.importKey('raw', enc.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), sec = await crypto.subtle.sign('HMAC', k1, enc.encode(env.BOT_TOKEN));
    const k2 = await crypto.subtle.importKey('raw', sec, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), sig = [...new Uint8Array(await crypto.subtle.sign('HMAC', k2, enc.encode(dcs)))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (!same(sig, hash)) return null; if (Date.now() / 1000 - Number(P.get('auth_date') || 0) > 30 * 86400) return null; return JSON.parse(P.get('user') || 'null'); } catch { return null; }
}
async function appApi(env, url, data) {
  const u = await webAppUser(env, data.init); if (!u) return { ok: false, error: 'auth' };
  if (url.pathname === '/app/prefs') { if (!(await spend(env, u.id))) return { ok: false, error: 'слишком много изменений за сутки' }; const p = await getPrefs(env, u.id); for (const k of [...KINDS.map((x) => x[0]), 'pause', 'quiet', 'msg']) if (data.prefs && data.prefs[k] != null) p[k] = data.prefs[k] ? 1 : 0; await setPrefs(env, u.id, p); return { ok: true, prefs: p }; }
  const prefs = await getPrefs(env, u.id);
  if (!env.DB) return { ok: false, error: 'nodb', prefs };
  await dbInit(env); const after = Number(data.after) || 0;
  const r = await env.DB.prepare('SELECT id,t,kind,text,kb FROM al WHERE uid=? AND id>? ORDER BY id DESC LIMIT 120').bind(String(u.id), after).all();
  return { ok: true, items: (r.results || []).map((x) => { let kb = null; try { kb = x.kb ? JSON.parse(x.kb) : null; } catch {} return { ...x, kb }; }), prefs, kinds: KINDS, me: { id: u.id, n: [u.first_name, u.last_name].filter(Boolean).join(' ') } };
}

// ---------- СЕРВЕР 24/7: каждую минуту смотрим все USDT-фьючерсы и ищем пампы и импульсы ----------
async function srvUsers(env, id, on) {
  if (!env.KV) return; let L = []; try { L = JSON.parse((await env.KV.get('srvU')) || '[]'); } catch {}
  const s = String(id), has = L.includes(s); if (on && !has) L.push(s); else if (!on && has) L = L.filter((x) => x !== s); else return;
  await env.KV.put('srvU', JSON.stringify(L));
}
// Пороги объёма (×3, ×3 и ×5 к обычному) подобраны вместе с починкой объёма OKX: август–октябрь и отдельно ноябрь — сообщений столько же, сколько было,
// а монета в следующий час ходит шире обычного в 92% случаев вместо 87–88%. Сторону сигнал не предсказывает: 45–47% продолжений через 15 минут
const SRV = { minVol: 5e6, mem: 1.5e6, pump15: 3, pumpRv: 3, imp5: 2.5, impRv: 3, imp1: 1.8, imp1Rv: 5, cool: 30 * 60e3 };
// Сколько наторговали с прошлого снимка a=[цена, объём за сутки], $. OKX отдаёт суточный объём в монетах, и мы умножаем его на цену, поэтому разница самих сумм
// росла вместе с ценой: INIT 22.12 +3.3% за минуту — «объём ×48» при настоящих ×2.2, а на падении выходил минус, и импульсы вниз почти не приходили (45 из 551)
const volAdd = (ex, p, v, a) => (ex === 'OKX' ? (v / p - a[1] / a[0]) * p : v - a[1]);
let TKERR = [];
// размах цены за сутки, % — мерило «обычной» волатильности монеты
// на Bybit часть монет зовётся иначе: SKYAI — это SKYAI1, 1000SHIB — SHIB1000. Без этого в Telegram приходило «SKYAI1», кнопка вела на несуществующую монету, а «тишина по монете» не срабатывала
const BYX = { SKYAIUSDT: 'SKYAI1USDT', '1000SHIBUSDT': 'SHIB1000USDT' }, BYR = Object.fromEntries(Object.entries(BYX).map(([k, v]) => [v, k])), byTo = (s) => BYX[s] || s, byFrom = (s) => BYR[s] || s;
const rg24 = (h, l) => (h > 0 && l > 0 && h >= l ? (h / l - 1) * 100 : 0);
async function srvTickers() {
  // Binance → OKX (два раза) → Bybit → Bitget: сервер Cloudflare может оказаться в стране, где одна из бирж закрыта.
  // OKX раньше Bybit: Bybit часто отвечает 1015, источник прыгал каждую минуту, история цен рвалась и алерты опаздывали.
  // Что ответила каждая биржа — в TKERR: если не отдал никто, причина попадает в журнал
  TKERR = [];
  const why = (ex, e) => TKERR.push(ex + ' ' + String(e && e.message || e).slice(0, 60));
  try { const r = await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr'); if (r.ok) { const a = await r.json(); if (Array.isArray(a) && a.length) { const out = { ex: 'Binance', L: a.filter((x) => x.symbol.endsWith('USDT')).map((x) => [x.symbol, +x.lastPrice, +x.quoteVolume, rg24(+x.highPrice, +x.lowPrice)]) }; try { const vol = Object.fromEntries(out.L.map((x) => [x[0], x[2]])), P = await (await fetch('https://fapi.binance.com/fapi/v1/premiumIndex')).json(); if (Array.isArray(P)) out.F = P.filter((x) => vol[x.symbol]).map((x) => [x.symbol, +x.lastFundingRate, +x.nextFundingTime, vol[x.symbol]]); } catch {} return out; } why('Binance', 'пусто'); } else why('Binance', 'HTTP ' + r.status); } catch (e) { why('Binance', e); }
  // OKX отвечает 429, когда с общих адресов Cloudflare спрашивают слишком часто: третья попытка через 1.2 с (8 пропусков минуты за 12 часов 13.12)
  // OKX режет общие адреса Cloudflare на несколько секунд в начале минуты (все cron'ы стучатся одновременно): 4 попытки за 7 с тоже упирались в 429 (13.12 16:11, 16:35, 17:00),
  // поэтому ещё две — через ~5 и ~12 с; лучше сигнал на 15–20 секунд позже, чем пропуск всей минуты
  // между третьей и четвёртой попыткой — резерв: Gate, MEXC, Bybit, Bitget (22.12: за 3 суток 56 записей «ни одна биржа не отдала цены»)
  const OKXW = [500, 1200, 3000 + Math.random() * 2000, 8000 + Math.random() * 4000];
  for (let t = 0; t < 5; t++) {
    if (t === 3) { const r = await srvReserve(why); if (r) return r; await new Promise((r2) => setTimeout(r2, OKXW[2])); }
    try { const r = await fetch('https://www.okx.com/api/v5/market/tickers?instType=SWAP'); if (r.ok) { const j = await r.json(), a = j && j.data; if (a && a.length) return { ex: 'OKX', L: a.filter((x) => x.instId.endsWith('-USDT-SWAP')).map((x) => [x.instId.replace('-USDT-SWAP', 'USDT'), +x.last, +x.volCcy24h * +x.last, rg24(+x.high24h, +x.low24h)]) }; why('OKX', (j && (j.msg || j.code)) || 'пусто'); } else why('OKX', 'HTTP ' + r.status); } catch (e) { why('OKX', e); }
    if (t < 2 || t === 3) await new Promise((r) => setTimeout(r, OKXW[t]));
  }
  return null;
}
async function srvReserve(why) {
  const num = (x) => +x || 0;
  try { const r = await fetch('https://api.gateio.ws/api/v4/futures/usdt/tickers'); if (r.ok) { const a = await r.json(); if (Array.isArray(a) && a.length) return { ex: 'Gate', L: a.filter((x) => String(x.contract).endsWith('_USDT')).map((x) => [x.contract.replace('_USDT', 'USDT'), num(x.last), num(x.volume_24h_quote), rg24(num(x.high_24h), num(x.low_24h))]) }; why('Gate', 'пусто'); } else why('Gate', 'HTTP ' + r.status); } catch (e) { why('Gate', e); }
  try { const r = await fetch('https://contract.mexc.com/api/v1/contract/ticker'); if (r.ok) { const j = await r.json(), a = j && j.data; if (Array.isArray(a) && a.length) return { ex: 'MEXC', L: a.filter((x) => String(x.symbol).endsWith('_USDT')).map((x) => [x.symbol.replace('_USDT', 'USDT'), num(x.lastPrice), num(x.amount24), rg24(num(x.high24Price), num(x.lower24Price))]) }; why('MEXC', 'пусто'); } else why('MEXC', 'HTTP ' + r.status); } catch (e) { why('MEXC', e); }
  try { const r = await fetch('https://api.bybit.com/v5/market/tickers?category=linear'); if (r.ok) { const j = await r.json(), a = j && j.result && j.result.list; if (a && a.length) return { ex: 'Bybit', L: a.filter((x) => x.symbol.endsWith('USDT')).map((x) => [byFrom(x.symbol), +x.lastPrice, +x.turnover24h, rg24(+x.highPrice24h, +x.lowPrice24h)]), F: a.filter((x) => x.symbol.endsWith('USDT') && x.fundingRate !== '' && +x.nextFundingTime > 0).map((x) => [byFrom(x.symbol), +x.fundingRate, +x.nextFundingTime, +x.turnover24h]) }; why('Bybit', (j && j.retMsg) || 'пусто'); } else why('Bybit', 'HTTP ' + r.status); } catch (e) { why('Bybit', e); }
  try { const r = await fetch('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES'); if (r.ok) { const j = await r.json(), a = j && j.data; if (a && a.length) return { ex: 'Bitget', L: a.filter((x) => String(x.symbol).endsWith('USDT')).map((x) => [x.symbol, +x.lastPr, +x.usdtVolume, rg24(+x.high24h, +x.low24h)]) }; why('Bitget', (j && j.msg) || 'пусто'); } else why('Bitget', 'HTTP ' + r.status); } catch (e) { why('Bitget', e); }
  return null;
}

// ---------- карточки для алертов сервера 24/7: картинка с графиком за 1.5 часа, как у алертов из скринера ----------
// Картинку рисует QuickChart (обычный Chart.js 2.9.4, свечи — «плавающими» столбиками); если не вышло — уходит текстом, как раньше
// конфиг карточки для QuickChart: обычный Chart.js 2.9.4 (версия по умолчанию в QuickChart), свечи — «плавающими» столбиками
function srvCardCfg(K, line1, line2, tzOff) {
  const up = '#2ebd85', dn = '#f6465d';
  const lab = K.map((k) => { const d = new Date(k.t + tzOff); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); });
  const col = K.map((k) => (k.c >= k.o ? up : dn));
  const lo = Math.min(...K.map((k) => k.l)), hi = Math.max(...K.map((k) => k.h)), span = hi - lo || hi * 0.004;
  const dec = Math.max(2, Math.min(8, 4 - Math.floor(Math.log10(Math.max(1e-9, hi))))), r = (v) => +v.toFixed(dec);
  const vmax = Math.max(...K.map((k) => k.v || 0), 1);
  const grid = { color: 'rgba(255,255,255,0.06)', zeroLineColor: 'rgba(255,255,255,0.06)', drawBorder: false };
  return {
    type: 'bar',
    data: {
      labels: lab,
      datasets: [
        { yAxisID: 'p', data: K.map((k) => [r(k.l), r(k.h)]), backgroundColor: col, barThickness: 1.4, order: 2 },
        { yAxisID: 'p', data: K.map((k) => { const a = Math.min(k.o, k.c), b = Math.max(k.o, k.c); return [r(a), r(Math.max(b, a + span * 0.004))]; }), backgroundColor: col, barThickness: 5, order: 1 },
        { yAxisID: 'v', data: K.map((k) => k.v || 0), backgroundColor: K.map((k) => (k.c >= k.o ? 'rgba(46,189,133,0.28)' : 'rgba(246,70,93,0.28)')), barThickness: 5, order: 3 },
      ],
    },
    options: {
      legend: { display: false }, animation: { duration: 0 }, tooltips: { enabled: false },
      title: { display: true, text: [line1, line2], fontColor: '#e9ebf0', fontSize: 18, fontStyle: 'bold', padding: 14, lineHeight: 1.4 },
      layout: { padding: { left: 12, right: 6, top: 6, bottom: 4 } },
      scales: {
        xAxes: [{ stacked: true, gridLines: grid, ticks: { fontColor: '#8a90a0', fontSize: 12, maxRotation: 0, autoSkip: true, maxTicksLimit: 7 } }],
        yAxes: [
          { id: 'p', position: 'right', gridLines: grid, ticks: { fontColor: '#8a90a0', fontSize: 12, suggestedMin: r(lo - span * 0.35), suggestedMax: r(hi + span * 0.04), maxTicksLimit: 6 } },
          { id: 'v', display: false, ticks: { min: 0, max: vmax * 4 } },
        ],
      },
    },
  };
}

function berlinOff() { try { const d = new Date(), s = d.toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }); return Date.parse(s.replace(' ', 'T') + 'Z') - Math.floor(d.getTime() / 1000) * 1000; } catch { return 3600e3; } }
let klErr = '';
async function srvKlines(ex, s, n = 90, own) {   // own — только эта биржа: объём с другой сравнивать не с чем
  const get = {
    Binance: async () => { const a = await (await fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${s}&interval=1m&limit=${n}`)).json(); return a.map((k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[7] })); },
    Bybit: async () => { const r = await fetch(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${byTo(s)}&interval=1&limit=${n}`), x = await r.text(); let j; try { j = JSON.parse(x); } catch { throw new Error('HTTP ' + r.status + ' ' + x.slice(0, 40)); } if (!j.result || !j.result.list) throw new Error('bybit ' + j.retCode + ' ' + j.retMsg); return (j.result.list || []).map((k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[6] })).reverse(); },
    Gate: async () => { const a = await (await fetch(`https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${s.replace('USDT', '_USDT')}&interval=1m&limit=${n}`)).json(); return a.map((k) => ({ t: +k.t * 1000, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.sum || 0 })).sort((x, y) => x.t - y.t); },
    MEXC: async () => { const d = (await (await fetch(`https://contract.mexc.com/api/v1/contract/kline/${s.replace('USDT', '_USDT')}?interval=Min1&start=${Math.floor(Date.now() / 1000) - n * 60}`)).json()).data; return d.time.map((t, i) => ({ t: +t * 1000, o: +d.open[i], h: +d.high[i], l: +d.low[i], c: +d.close[i], v: +(d.amount || [])[i] || 0 })); },
    OKX: async () => { let j = null, last = ''; for (const [path, w] of [['candles', 0], ['history-candles', 0], ['candles', 800], ['mark-price-candles', 0]]) { if (w) await nap(w); const r = await fetch(`https://www.okx.com/api/v5/market/${path}?instId=${s.replace('USDT', '')}-USDT-SWAP&bar=1m&limit=${Math.min(n, 300)}`), x = await r.text(); try { j = JSON.parse(x); } catch { last = path + ' HTTP ' + r.status; j = null; continue; } if (j.data && j.data.length) break; last = path + ' ' + j.code + ' ' + j.msg; j = null; } if (!j) throw new Error('okx ' + last); return (j.data || []).map((k) => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[7] || +k[6] || 0 })).reverse(); },
  };
  const why = [];
  // тикеры берутся по порядку Binance → Bybit → OKX: если сейчас ответила только OKX, остальные в этом запуске закрыты
  for (const e of own ? [ex] : ex === 'Binance' ? ['Binance', 'Bybit', 'OKX'] : ex === 'Bybit' ? ['Bybit', 'OKX'] : ex === 'Gate' ? ['Gate', 'MEXC'] : ex === 'MEXC' ? ['MEXC', 'Gate'] : ['OKX', 'Bybit', 'Gate']) { try { const K = await get[e](); if (K && K.length >= 20 && K.every((k) => k.h > 0 && k.l > 0)) return K; why.push(e + ' ' + (K ? K.length : 0)); } catch (er) { why.push(e + ' ' + String(er && er.message || er).slice(0, 60)); } }
  klErr = why.join('; ');
  return null;
}
async function srvCard(x, ex, fmtP, K0) {
  const K = K0 ? K0.slice(-90) : await srvKlines(ex, x.s); if (!K) return { err: 'нет свечей' };
  const coin = x.s.replace('USDT', ''), l1 = x.k === 'pd' ? `${coin}   Памп +${x.c15.toFixed(1)}% за 15 мин` : `${coin}   Импульс ${pcS(srvMv(x)[0], 1)} за ${srvMv(x)[1]}`;
  const l2 = `${fmtP} · объём ×${x.rv.toFixed(1)} к обычному · ${ex} · сервер 24/7`;
  const body = { version: '2.9.4', backgroundColor: '#101216', width: 720, height: 400, devicePixelRatio: 2, format: 'png', chart: srvCardCfg(K, l1, l2, berlinOff()) };
  const r = await fetch('https://quickchart.io/chart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  if (!r.ok || !ct.includes('image')) return { err: 'quickchart ' + r.status + ' ' + ct };
  const b = new Uint8Array(await r.arrayBuffer()); if (b.length < 2000) return { err: 'картинка ' + b.length + ' байт' };
  return { png: b };
}
async function sendPhotoAny(env, chat, photo, caption, kb) {
  const f = new FormData(); f.append('chat_id', String(chat));
  if (typeof photo === 'string') f.append('photo', photo); else f.append('photo', new Blob([photo], { type: 'image/png' }), 'card.png');
  f.append('caption', String(caption || '').slice(0, 1024)); f.append('parse_mode', 'HTML'); if (kb) f.append('reply_markup', JSON.stringify(kb));
  return (await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: 'POST', body: f })).json();
}
async function srvLog(env, s, ok, info) { try { await env.DB.prepare('INSERT INTO srvlog (t,s,ok,info) VALUES (?,?,?,?)').bind(Date.now(), s, ok ? 1 : 0, String(info).slice(0, 300)).run(); } catch {} }

// ---------- карточка алерта в стиле карточек «Пампы» ----------
// QuickChart свой JS-код исполняет в песочнице без доступа к холсту, поэтому карточка собрана из обычного JSON для Chart.js 2.9.4:
// прямоугольники и надписи — подписи datalabels (их QuickChart рисует сам), мини-график — линия. Раскладка та же, что в скринере.
const DJ_CH = " АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюяABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;!?%+-−–—·×$€()[]/'\"«»#@&*_=<>|…▲▼";
const DJ_R = [32,68,69,69,61,78,63,63,108,64,75,75,71,75,86,75,79,75,60,70,61,61,86,69,78,69,107,109,83,88,69,70,108,69,61,62,59,53,69,62,62,90,53,65,65,60,64,75,65,61,65,63,55,58,59,85,59,68,59,92,94,71,79,59,55,84,60,68,69,70,77,63,58,77,75,29,29,66,56,86,75,79,60,79,69,63,61,73,68,99,69,61,69,61,63,55,63,62,35,63,63,28,28,58,28,97,63,61,63,63,41,52,39,63,59,82,59,59,52,64,64,64,64,64,64,64,64,64,64,32,32,34,34,40,53,95,84,36,84,50,100,32,84,64,64,39,39,39,39,34,27,46,61,61,84,100,78,50,50,84,84,84,34,100,77,77];
const DJ_B = [35,77,76,76,64,89,68,68,122,71,84,84,82,83,100,84,85,84,73,73,68,77,99,77,93,81,124,133,94,104,76,73,117,77,67,70,63,52,81,68,68,100,58,70,70,68,73,82,69,69,69,72,59,58,65,99,65,74,69,106,111,75,90,63,59,97,64,77,76,73,83,68,68,82,84,37,37,77,64,100,84,85,73,85,77,72,68,81,77,110,77,72,73,67,72,59,72,68,44,72,71,34,34,67,34,104,71,69,72,72,49,60,48,71,65,92,65,65,58,70,70,70,70,70,70,70,70,70,70,38,38,40,40,46,58,100,84,42,84,50,100,38,84,70,70,46,46,46,46,37,31,52,65,65,84,100,87,52,50,84,84,84,37,100,77,77];
const DJ = {}; for (let i = 0; i < DJ_CH.length; i++) DJ[DJ_CH[i]] = [DJ_R[i], DJ_B[i]];
// ширина текста шрифтом DejaVu Sans (им рисует QuickChart) — чтобы раскладывать карточку без холста
function djW(s, size, bold) { let w = 0; for (const c of String(s)) { const x = DJ[c]; w += x ? x[bold ? 1 : 0] : bold ? 68 : 62; } return (w * size) / 100; }
function djWrap(t, w, size, bold, max) {
  const words = String(t).split(' '), out = []; let cur = '';
  for (const wd of words) { const s = cur ? cur + ' ' + wd : wd; if (djW(s, size, bold) > w && cur) { out.push(cur); cur = wd; } else cur = s; }
  if (cur) out.push(cur);
  if (out.length > max) { out.length = max; let l = out[max - 1] + ' …'; while (l.length > 2 && djW(l, size, bold) > w) l = l.slice(0, -3) + ' …'; out[max - 1] = l; }
  return out;
}
function djFit(t, w, size, bold) { t = String(t); if (djW(t, size, bold) <= w) return t; while (t.length > 1 && djW(t + '…', size, bold) > w) t = t.slice(0, -1); return t + '…'; }
// карточка алерта в стиле вкладки «Пампы» — только JSON для Chart.js 2.9.4 + datalabels (их QuickChart рисует сам; свой код QuickChart не исполняет).
// Раскладка та же, что у mkCardDraw в скринере (вариант «во всю картинку»): шапка, мини-график, 6 плиток, строки, подвал
function qcCardCfg(d, W = 640) {
  const FF = "'DejaVu Sans', 'Liberation Sans', sans-serif", P = 24, x0 = P, x1 = W - P, ds = [];
  // раскладка строк — заранее, чтобы знать высоту картинки
  const LN = (d.lines || []).map((l) => ({ ...l, rows: djWrap(l.t, x1 - x0 - 34, 16, !!l.b, l.max || 2) }));
  let yL = P + 50 + 112 + 12 + Math.ceil((d.tiles || []).length / 3) * 72 + 6; const yLines = yL;
  for (const l of LN) yL += l.rows.length * 22 + 10;
  const H = Math.round(yL + 36);
  // все надписи — точки одного набора; у каждой свои настройки (в datalabels настройку можно задать массивом — по номеру точки)
  const LB = [], lab = (x, y, text, o = {}) => LB.push({ x, y, text: String(text), o });
  // прозрачная точка с отступами = скруглённый прямоугольник нужного размера
  // (пробел шрифтом в 1px QuickChart рисовать не может — после первой такой подписи обрывались все остальные)
  const box = (cx, cy, w, h, o) => { const sz = Math.max(6, Math.min(8, h - 1)), tw = djW('.', sz, 0); lab(cx, cy, '.', { align: 'center', size: sz, lh: 1, color: 'rgba(0,0,0,0)', pad: { left: (w - tw) / 2, right: (w - tw) / 2, top: (h - sz) / 2, bottom: (h - sz) / 2 }, ...o }); };
  // шапка: плашка · монета · оценка
  let y = P; const tg = d.tag || { t: '', c: '#9aa0ac' }, tagW = djW(tg.t, 16, 1) + 35;
  // у datalabels текст стоит по центру, а рамка сдвигается при разных отступах слева и справа — точка привязки x0 + (25 − 10) / 2
  lab(x0 + 7.5, y + 17, tg.t, { size: 16, w: 600, color: '#d6d9e0', lh: 1.125, pad: { left: 25, right: 10, top: 8, bottom: 8 }, bg: 'rgba(255,255,255,0.07)', r: 9 });
  box(x0 + 14, y + 17, 10, 10, { bg: tg.c, r: 5 });
  const bw = d.badge ? Math.max(44, djW(d.badge.t, 18, 1) + 20) : 0;
  lab(x0 + tagW + 14, y + 18, djFit(d.coin, x1 - x0 - tagW - 14 - bw - 12, 30, 1), { size: 30, w: 800, color: '#ffffff', lh: 1 });
  if (d.badge) lab(x1, y + 17, d.badge.t, { align: 'left', size: 18, w: 800, color: d.badge.c || '#e7b84a', bg: d.badge.bg || 'rgba(231,184,74,0.18)', r: 8, lh: 1, pad: { left: 10, right: 10, top: 6, bottom: 6 } });
  // мини-график: подложка, цена, изменение
  y += 50; const sh = 112;
  box((x0 + x1) / 2, y + sh / 2, x1 - x0, sh, { bg: 'rgba(255,255,255,0.035)', r: 14 });
  if (d.price) lab(x0 + 12, y + 20, d.price, { size: 15, w: 700, color: 'rgba(255,255,255,0.75)' });
  if (d.sparkLbl) { const sub = d.sparkSub || ''; lab(x1 - 12, y + 20, sub, { align: 'left', size: 15, w: 500, color: 'rgba(255,255,255,0.45)' }); lab(x1 - 16 - djW(sub, 15, 0), y + 20, d.sparkLbl, { align: 'left', size: 17, w: 800, color: d.sparkLblC || '#2ebd85' }); }
  const S = (d.spark || []).filter((v) => isFinite(v)), n = S.length, gx0 = x0 + 10, gx1 = x1 - 10, gy0 = y + 34, gy1 = y + sh - 12;
  let xs = { min: 0, max: 1 }, ys = { min: 0, max: 1 };
  if (n > 1) {
    const lo = Math.min(...S), hi = Math.max(...S), sp = hi - lo || hi * 0.002 || 1, xsp = ((n - 1) * W) / (gx1 - gx0), ysp = (sp * H) / (gy1 - gy0);
    xs = { min: (-gx0 * xsp) / W, max: (-gx0 * xsp) / W + xsp }; ys = { max: lo + sp + (gy0 * ysp) / H }; ys.min = ys.max - ysp;
    const col = d.sparkCol || '#8d877b', nodl = { display: false };
    ds.push({ xAxisID: 'xs', yAxisID: 'ys', data: S.map((v, i) => ({ x: i, y: v })), showLine: true, lineTension: 0, borderColor: col, borderWidth: 3, borderJoinStyle: 'round', borderCapStyle: 'round', pointRadius: 0, pointHoverRadius: 0, fill: '+1', backgroundColor: d.sparkFill || 'rgba(46,189,133,0.15)', datalabels: nodl });
    ds.push({ xAxisID: 'xs', yAxisID: 'ys', data: S.map((v, i) => ({ x: i, y: lo })), showLine: true, borderWidth: 0, borderColor: 'rgba(0,0,0,0)', backgroundColor: 'rgba(0,0,0,0)', pointRadius: 0, pointHoverRadius: 0, fill: false, datalabels: nodl });
    ds.push({ xAxisID: 'xs', yAxisID: 'ys', data: [{ x: n - 1, y: S[n - 1] }], showLine: false, pointRadius: 4.5, pointHoverRadius: 4.5, pointBackgroundColor: col, pointBorderColor: col, pointBorderWidth: 0, borderColor: 'rgba(0,0,0,0)', backgroundColor: col, datalabels: nodl });
  }
  // плитки метрик 3×2
  y += sh + 12; const T = d.tiles || [], tw2 = (x1 - x0 - 20) / 3;
  T.forEach((t, k) => { const tx = x0 + (k % 3) * (tw2 + 10), ty = y + Math.floor(k / 3) * 72;
    box(tx + tw2 / 2, ty + 31, tw2, 62, { bg: 'rgba(255,255,255,0.045)', r: 12 });
    lab(tx + 12, ty + 20, djFit(t[0], tw2 - 24, 14, 0), { size: 14, w: 500, color: 'rgba(255,255,255,0.5)' });
    lab(tx + 12, ty + 44, djFit(t[1], tw2 - 24, 19, 1), { size: 19, w: 800, color: t[2] || '#ffffff' }); });
  // строки: что случилось, кто покупает, подробности
  y = yLines;
  for (const l of LN) {
    const icc = l.ic === 'info' ? 'rgba(255,255,255,0.4)' : l.c || '#a78bfa';
    if (l.ic === 'info') { box(x0 + 9, y + 12, 17, 17, { bc: icc, bw: 2, r: 8.5 }); lab(x0 + 9, y + 12.5, 'i', { align: 'center', size: 11, w: 800, color: icc, lh: 1 }); }
    else if (l.ic === 'who') { box(x0 + 9, y + 8, 9, 9, { bg: icc, r: 4.5 }); box(x0 + 9, y + 18, 15, 7, { bg: icc, r: 3.5 }); }
    else box(x0 + 9, y + 12, 10, 10, { bg: icc, r: 5 });
    lab(x0 + 26, y + 12 + (l.rows.length - 1) * 11, l.rows.join('\n'), { size: 16, w: l.b ? 600 : 500, color: l.ic === 'info' ? 'rgba(255,255,255,0.55)' : l.tc || '#e9ebf0', lh: 22 / 16 });
    y += l.rows.length * 22 + 10;
  }
  // подвал
  lab(x0, H - 20, 'MAMKUPI SCREENER', { size: 12.5, w: 700, color: 'rgba(231,184,74,0.6)', lh: 1 });
  if (d.foot) lab(x1, H - 20, djFit(d.foot, x1 - x0 - 170, 12.5, 0), { align: 'left', size: 12.5, w: 500, color: 'rgba(255,255,255,0.4)', lh: 1 });
  // datalabels рисует точки набора с конца: первая добавленная надпись получает последний номер — и ложится вниз
  LB.reverse(); const pick = (f) => LB.map((l) => f(l.o));
  ds.unshift({ xAxisID: 'x', yAxisID: 'y', data: LB.map((l) => ({ x: l.x, y: l.y, label: l.text })), pointRadius: 0, pointHoverRadius: 0, pointHitRadius: 0, showLine: false, fill: false, borderWidth: 0, backgroundColor: 'rgba(0,0,0,0)', borderColor: 'rgba(0,0,0,0)',
    datalabels: { display: true, anchor: 'center', offset: 0, clip: false, clamp: false, align: pick((o) => o.align || 'right'), color: pick((o) => o.color || '#e9ebf0'), textAlign: pick((o) => o.ta || 'left'),
      font: pick((o) => ({ family: FF, size: o.size || 16, weight: o.w || 500, lineHeight: o.lh || 1.15 })), padding: pick((o) => o.pad || 0), backgroundColor: pick((o) => o.bg || null), borderColor: pick((o) => o.bc || null), borderWidth: pick((o) => o.bw || 0), borderRadius: pick((o) => o.r || 0) } });
  const ax = (id, r, rev) => ({ id, type: 'linear', display: false, gridLines: { display: false }, ticks: { min: r.min, max: r.max, reverse: !!rev, display: false } });
  return { H, chart: { type: 'scatter', data: { datasets: ds }, options: { animation: false, legend: { display: false }, title: { display: false }, tooltips: { enabled: false }, events: [], layout: { padding: 0 }, plugins: { datalabels: { display: false } },
    scales: { xAxes: [ax('x', { min: 0, max: W }), ax('xs', xs)], yAxes: [ax('y', { min: 0, max: H }, 1), ax('ys', ys)] } } } };
}

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const rateLimited = (j) => j && (j.code === '50011' || j.retCode === 10006 || j.retCode === 10018);
async function jf(url, ms = 4000) {
  for (let a = 0; a < 2; a++) { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms); try { const j = await (await fetch(url, { signal: ac.signal })).json(); if (!rateLimited(j) || a) return j; } finally { clearTimeout(tm); } await nap(700); }
}
// резерв: Gate отдаёт всё, что нужно карточке; у MEXC берём только цены и свечи — покупки, ОИ и фандинг будут прочерком
const RSV = { Gate: 1, MEXC: 1 };
const gtId = (s) => s.replace(/USDT$/, '_USDT');
async function srvTrades(ex, s, dir) {
  if (ex === 'MEXC') return null;
  let T = [];
  // размер у Gate и OKX — в контрактах: для долей в процентах это всё равно
  if (ex === 'Gate') { const a = await jf(`https://api.gateio.ws/api/v4/futures/usdt/trades?contract=${gtId(s)}&limit=500`); T = (Array.isArray(a) ? a : []).map((t) => ({ t: Math.round(+t.create_time_ms * 1e3) || +t.create_time * 1e3, u: +t.price * Math.abs(+t.size), b: +t.size > 0 })); }
  else if (ex === 'Bybit') { const j = await jf(`https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=${byTo(s)}&limit=500`); T = ((j.result && j.result.list) || []).map((t) => ({ t: +t.time, u: +t.price * +t.size, b: t.side === 'Buy' })); }
  else if (ex === 'OKX') { const j = await jf(`https://www.okx.com/api/v5/market/trades?instId=${s.replace('USDT', '')}-USDT-SWAP&limit=500`); T = (j.data || []).map((t) => ({ t: +t.ts, u: +t.px * +t.sz, b: t.side === 'buy' })); }
  else { const a = await jf(`https://fapi.binance.com/fapi/v1/aggTrades?symbol=${s}&limit=500`); T = (Array.isArray(a) ? a : []).map((t) => ({ t: +t.T, u: +t.p * +t.q, b: !t.m })); }
  // только последние 15 минут: у тихой монеты 500 сделок — это часы, и старые покупки выдавались за причину движения
  const t15 = Date.now() - 9e5; T = T.filter((t) => t.u > 0 && t.t >= t15); if (T.length < 30) return null;
  const vb = T.filter((t) => t.b).reduce((a, t) => a + t.u, 0), vs = T.filter((t) => !t.b).reduce((a, t) => a + t.u, 0), buy = vb + vs > 0 ? vb / (vb + vs) * 100 : null;
  // кто давит в сторону сигнала: одинаковые заявки — алгоритм, несколько очень крупных — крупный игрок, иначе толпа
  const sd = T.filter((t) => (dir >= 0 ? t.b : !t.b)), vol = sd.reduce((a, t) => a + t.u, 0), w = dir >= 0 ? 'Покупает' : 'Продаёт', ww = dir >= 0 ? 'покупок' : 'продаж';
  let who = null;
  if (sd.length >= 20 && vol > 0) {
    const grp = {}; for (const t of sd) { const k = +t.u.toPrecision(2); grp[k] = (grp[k] || 0) + 1; }
    const top = Object.entries(grp).sort((a, b) => b[1] - a[1])[0], tv = top ? +top[0] * top[1] : 0;
    const big = sd.map((t) => t.u).sort((a, b) => b - a), nb = Math.max(1, Math.ceil(big.length * 0.03)), bs = big.slice(0, nb).reduce((a, v) => a + v, 0) / vol * 100;
    if (top && top[1] >= 8 && tv / vol >= 0.25) who = `${w} алгоритм — одинаковые заявки, это ${Math.round(tv / vol * 100)}% ${ww}`;
    else if (bs >= 45) who = `${w} крупный игрок — 3% самых больших сделок дают ${Math.round(bs)}% ${ww}`;
    else who = `${w} толпа — крупного участника не видно`;
  }
  return { buy, who };
}
async function srvOI(ex, s, n) {   // n — за сколько пятиминуток; без него — за час
  if (ex === 'MEXC') return null;
  if (ex === 'Gate') { const a = await jf(`https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=${gtId(s)}&interval=5m&limit=13`), L = (Array.isArray(a) ? a : []).filter((x) => +x.open_interest > 0).sort((x, y) => x.time - y.time); return L.length > 2 ? (+L[L.length - 1].open_interest / +L[n ? Math.max(0, L.length - 1 - n) : 0].open_interest - 1) * 100 : null; }
  if (ex === 'Bybit') { const j = await jf(`https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${byTo(s)}&intervalTime=5min&limit=13`); const L = (j.result && j.result.list) || []; return L.length > 2 ? (+L[0].openInterest / +L[n || L.length - 1].openInterest - 1) * 100 : null; }
  if (ex === 'OKX') { const j = await jf(`https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=${s.replace('USDT', '')}-USDT-SWAP&period=5m&limit=13`); const L = j.data || []; return L.length > 2 ? (+L[0][1] / +L[n || L.length - 1][1] - 1) * 100 : null; }
  const a = await jf(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${s}&period=5m&limit=13`); return Array.isArray(a) && a.length > 2 ? (+a[a.length - 1].sumOpenInterest / +a[n ? a.length - 1 - n : 0].sumOpenInterest - 1) * 100 : null;
}
async function srvFund(ex, s) {
  if (ex === 'MEXC') return null;
  if (ex === 'Gate') { const j = await jf(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${gtId(s)}`); return j && j.funding_rate != null && isFinite(+j.funding_rate) ? +j.funding_rate : null; }
  if (ex === 'Bybit') { const j = await jf(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${byTo(s)}`); const x = j.result && j.result.list && j.result.list[0]; return x ? +x.fundingRate : null; }
  if (ex === 'OKX') { const j = await jf(`https://www.okx.com/api/v5/public/funding-rate?instId=${s.replace('USDT', '')}-USDT-SWAP`); return j.data && j.data[0] ? +j.data[0].fundingRate : null; }
  const j = await jf(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${s}`); return j && j.lastFundingRate != null ? +j.lastFundingRate : null;
}
// тип движения по цене и ОИ (ОИ в контрактах): новые лонги, шорт-сквиз, новые шорты, вынос лонгов
const MVT = { nl: ['Новые лонги', 'в рынок заходят новые покупатели', '#2ebd85'], sq: ['Шорт-сквиз', 'растёт на закрытии шортов — может быстро выдохнуться', '#f97316'], ns: ['Новые шорты', 'открывают новые шорты', '#f6465d'], ll: ['Вынос лонгов', 'закрываются и ликвидируются лонги — может отскочить', '#a78bfa'] };
function mvType(dir, oi) { if (oi == null || !isFinite(oi) || !dir || Math.abs(oi) < 0.5) return null; return dir > 0 ? (oi > 0 ? 'nl' : 'sq') : (oi > 0 ? 'ns' : 'll'); }

// ---------- ЛИСТИНГИ И ДЕЛИСТИНГИ: анонсы Binance, Bybit, OKX и Upbit раз в минуту ----------
function lstCoins(t) {
  const S = new Set(), add = (x) => { x = String(x).toUpperCase(); if (x.length >= 2 && x.length <= 12 && !/^(USDT|USDC|USD|KRW|BTC|ETH|SPOT|NEW|THE|AND|FOR|WILL)$/.test(x)) S.add(x); };
  for (const m of String(t).matchAll(/\(([A-Za-z0-9]{2,12})\)/g)) add(m[1]);
  for (const m of String(t).matchAll(/\b([A-Z0-9]{2,15})(?:\/)?USDT\b/g)) add(m[1]);
  for (const m of String(t).matchAll(/\b([A-Z0-9]{2,15})\/(?:USD|USDC|KRW|BTC)\b/g)) add(m[1]);
  // голый список без скобок и USDT: «Will Delist PNUT on…», «to delist ZKJ, NAVX and RVN spot trading pairs», «Notice of PNUT Delisting». Раньше такие делистинги проходили без алерта
  const lst = '([A-Z0-9]{1,12}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)[A-Z0-9]{1,12})*)';
  const bare = (x) => x.split(/\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*/).forEach((c) => { if (!/^\d+$/.test(c)) { if (/^[A-Z]$/.test(c)) S.add(c); else add(c); } });
  for (const m of String(t).matchAll(new RegExp('\\b(?:[Dd]elist|[Rr]emove)\\s+' + lst + '(?=\\s*$|\\s+(?:on|from|spot|perpetual|trading)\\b|\\s*[(–—-])', 'g'))) bare(m[1]);
  for (const m of String(t).matchAll(new RegExp('\\bof\\s+' + lst + '\\s+Delisting\\b', 'g'))) bare(m[1]);
  if (/Inverse/.test(t)) for (const m of String(t).matchAll(/\b([A-Z0-9]{2,12})USD\b/g)) add(m[1]);
  return [...S].slice(0, 15);
}
// маржа, займы, Binance Alpha, местные сайты OKX: сама монета с биржи не уходит — в список попадает, но не звенит
const lstMinor = (a) => (a.kind === 'del' && a.ex === 'Binance' && /\b(?:Margin|Loans?|Alpha|Collateral|Earn)\b/.test(a.title) && !/\b(?:Spot|Futures)\b/i.test(a.title)) || /\bOKX (?:Brazil|Australia|TR|US|EEA|Singapore|UAE)\b/.test(a.title);
// «Binance Futures Will Delist Multiple USDⓈ-M Perpetual Contracts»: какие монеты — написано только внутри анонса. Раньше такие делистинги проходили молча
const lstMulti = (a) => a.ex === 'Binance' && /\bFutures Will (?:Delist|Launch|List) Multiple\b/i.test(a.title) && !/TradFi/i.test(a.title);
async function lstBody(a) { try { const j = await jf('https://www.binance.com/bapi/composite/v1/public/cms/article/detail/query?articleCode=' + encodeURIComponent(a.id.slice(3)), 5000);
  return [...new Set([...String((j && j.data && j.data.body) || '').matchAll(/(?<![A-Z0-9])([A-Z0-9]{1,15})USDT(?![A-Z0-9])/g)].map((m) => m[1]))].slice(0, 30); } catch { return []; } }
async function lstFetch() {
  const out = [], why = [], ms = (e) => String(e && e.message || e).slice(0, 60);
  try { const j = await jf('https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&pageNo=1&pageSize=15', 5000); const C = (j && j.data && j.data.catalogs) || []; let n = 0;
    for (const c of C) { if (c.catalogId !== 48 && c.catalogId !== 161) continue; for (const a of c.articles || []) { n++; out.push({ id: 'bn:' + (a.code || a.id), ex: 'Binance', kind: c.catalogId === 48 ? 'new' : 'del', title: a.title, t: +a.releaseDate || 0, url: 'https://www.binance.com/en/support/announcement/' + (a.code || '') }); } }
    why.push('Binance ' + n); } catch (e) { why.push('Binance ✕ ' + ms(e)); }
  for (const [ty, k] of [['new_crypto', 'new'], ['delistings', 'del']]) { try { const j = await jf(`https://api.bybit.com/v5/announcements/index?locale=en-US&type=${ty}&limit=10`, 5000); const L = (j && j.result && j.result.list) || [];
    L.forEach((a) => out.push({ id: 'bb:' + (a.url || a.title), ex: 'Bybit', kind: k, title: a.title, t: +a.publishTime || +a.dateTimestamp || 0, url: a.url })); why.push('Bybit ' + ty + ' ' + L.length); } catch (e) { why.push('Bybit ✕ ' + ms(e)); } }
  for (const [ty, k] of [['announcements-new-listings', 'new'], ['announcements-delistings', 'del']]) { try { const j = await jf(`https://www.okx.com/api/v5/support/announcements?annType=${ty}`, 5000); const L = (j && j.data && j.data[0] && j.data[0].details) || [];
    L.slice(0, 10).forEach((a) => out.push({ id: 'ok:' + (a.url || a.title), ex: 'OKX', kind: k, title: a.title, t: +a.pTime || 0, url: a.url })); why.push('OKX ' + k + ' ' + L.length + (L.length ? '' : ' ' + JSON.stringify(j).slice(0, 60))); } catch (e) { why.push('OKX ✕ ' + ms(e)); } }
  try { const j = await jf('https://api-manager.upbit.com/api/v1/announcements?os=web&page=1&per_page=20&category=trade', 5000); const L = (j && j.data && j.data.notices) || [];
    L.forEach((a) => { const t = String(a.title || ''); const k = /거래지원 종료|delist/i.test(t) ? 'del' : /유의 ?종목.*해제/.test(t) ? 'ok' : /유의 종목|유의종목/.test(t) ? 'warn' : /디지털 자산 추가|신규 거래지원|마켓 추가|거래지원 안내|listing/i.test(t) ? 'new' : null;
      if (k) out.push({ id: 'up:' + a.id, ex: 'Upbit', kind: k, title: t, t: Date.parse(a.listed_at || a.first_listed_at || '') || 0, url: 'https://upbit.com/service_center/notice?id=' + a.id }); });
    why.push('Upbit ' + L.length); } catch (e) { why.push('Upbit ✕ ' + ms(e)); }
  return { out, why };
}
async function srvListings(env, users) {
  // seen — когда сервер впервые увидел анонс, al — был ли он свежим (такие уходят в алерты; старые при первом проходе — нет)
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS lst2 (id TEXT PRIMARY KEY, seen INTEGER, al INTEGER, ex TEXT, kind TEXT, title TEXT, coins TEXT, url TEXT)').run();
  const { out, why } = await lstFetch(); const now = Date.now();
  // первый проход по бирже — запоминаем всё без алертов, чтобы не прислать пачку старых анонсов
  const known = {}; for (const r of (await env.DB.prepare('SELECT ex, COUNT(*) AS n FROM lst2 GROUP BY ex').all()).results || []) known[r.ex] = r.n > 0;
  const fresh = [], A = out.filter((a) => a.title), isF = (a) => known[a.ex] && (!a.t || now - a.t < 6 * 3600e3) && !lstMinor(a) && (lstCoins(a.title).length > 0 || lstMulti(a));
  if (A.length) { const st = env.DB.prepare('INSERT OR IGNORE INTO lst2 (id,seen,al,ex,kind,title,coins,url) VALUES (?,?,?,?,?,?,?,?)'); const res = await env.DB.batch(A.map((a) => st.bind(a.id, now, isF(a) ? 1 : 0, a.ex, a.kind, String(a.title).slice(0, 300), lstCoins(a.title).join(','), a.url || '')));
    A.forEach((a, i) => { const r = res[i]; if (r && r.meta && r.meta.changes && isF(a)) fresh.push(a); });
    for (const a of fresh) if (lstMulti(a) && !lstCoins(a.title).length) { a.cs = await lstBody(a); if (a.cs.length) await env.DB.prepare('UPDATE lst2 SET coins=? WHERE id=?').bind(a.cs.join(','), a.id).run(); } }
  if ((await env.KV.get('lstProbe')) !== String(VERSION)) { await env.KV.put('lstProbe', String(VERSION)); await srvLog(env, 'LST', out.length ? 1 : 0, why.join(' · ')); }
  if (Math.floor(now / 60e3) % 60 === 0) { await env.DB.prepare('DELETE FROM lst2 WHERE seen < ?').bind(now - 30 * 864e5).run(); try { await env.DB.prepare("DELETE FROM kc WHERE k LIKE 'gs:%' AND t < ?").bind(now - 864e5).run(); } catch {} }
  const KN = { new: ['🆕', 'Листинг'], del: ['⛔', 'Делистинг'], warn: ['⚠️', 'Предупреждение о делистинге'], ok: ['✅', 'Снято предупреждение о делистинге'] };
  // объявления одной биржи — одним сообщением: Bybit снимает по 7 монет за раз, а раньше всё после пятого терялось
  const G = []; for (const a of fresh) { const g = G.find((x) => x.ex === a.ex && x.kind === a.kind); if (g) g.L.push(a); else G.push({ ex: a.ex, kind: a.kind, url: a.url, L: [a] }); }
  for (const a of G) {
    const cs = [...new Set(a.L.flatMap((x) => x.cs || lstCoins(x.title)))].slice(0, 30), k = KN[a.kind] || KN.new, more = a.L.length - 4;
    const tt = a.L.slice(0, 4).map((x) => '<i>' + esc(String(x.title).trim().slice(0, 300)) + '</i>').join('\n') + (more > 0 ? `\n<i>… и ещё ${more}</i>` : '');
    const text = `${k[0]} <b>${k[1]} на ${a.ex}</b>${cs.length ? ': ' + cs.map((c) => '<code>' + esc(c) + '</code>').join(', ') : ''}\n${tt}` +
      (a.kind === 'new' ? `\n${a.ex === 'Upbit' ? 'После листинга на Upbit монета часто резко растёт на всех биржах в первые минуты' : 'Монета может резко двигаться сразу после анонса и в момент начала торгов'}` : a.kind === 'ok' ? '\nБиржа сняла с монеты пометку «под риском»: торги продолжаются' : '\nПосле анонса делистинга монету обычно продают') + '\n<i>Сервер 24/7</i>';
    const kb = { inline_keyboard: [[...(cs[0] ? [{ text: '📈 ' + cs[0] + ' в скринере', url: SITE + '#' + cs[0] }] : []), ...(a.url ? [{ text: 'Анонс', url: a.url }] : [])]] };
    for (const u of users) { const pr = await getPrefs(env, u); if (pr.pause || pr.lst === 0 || (pr.quiet && isQuietNow())) continue; await alSave(env, u, 'lst', text, kb); try { await send(env, u, text, kb); } catch {} }
    await srvLog(env, 'LST:' + a.ex, 1, a.kind + ' ' + cs.join(',') + ' · ' + a.L[0].title);
  }
}

function berlinTime() { try { return new Date().toLocaleTimeString('ru-RU', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } }
async function srvCardData(x, ex, fmtP) {
  const K = await srvKlines(ex, x.s, 240); if (!K) return null;
  const isP = x.k === 'pd', dir = srvDir(x), G = '#3ddc97', Rd = '#f6465d', M = '#9aa0ac', col = dir > 0 ? G : Rd;
  const pc = (v) => (v == null || !isFinite(v) ? '–' : pcS(+v, 1)), cc = (v) => (v == null || !isFinite(v) ? M : v > 0 ? G : v < 0 ? Rd : M);
  const last = K[K.length - 1].c, at = (n) => K[Math.max(0, K.length - 1 - n)].c, c1h = (last / at(60) - 1) * 100, c4h = (last / K[0].o - 1) * 100;
  const [tr, oi, fr] = await Promise.all([srvTrades(ex, x.s, dir).catch(() => null), srvOI(ex, x.s).catch(() => null), srvFund(ex, x.s).catch(() => null)]);
  const buy = tr ? tr.buy : null, ch = srvMv(x)[0];
  const lines = [{ ic: 'dot', c: col, b: true, t: (isP ? `Памп +${x.c15.toFixed(1)}% за 15 мин` : `Импульс ${pc(ch)} за ${srvMv(x)[1]}`) + ` · объём ×${x.rv.toFixed(1)} к обычному`, max: 2 }];
  if (tr && tr.who) lines.push({ ic: 'who', c: '#a78bfa', t: tr.who, max: 2 });
  const mv = mvType(dir, oi); if (mv) lines.push({ ic: 'dot', c: MVT[mv][2], t: `${MVT[mv][0]}: ОИ ${oi >= 0 ? '+' : '−'}${Math.abs(oi).toFixed(1)}% за 1 ч — ${MVT[mv][1]}`, max: 2 });
  lines.push({ ic: 'info', t: 'Сервер 24/7 — ловит, даже когда скринер закрыт', max: 2 });
  return {
    tag: { t: isP ? 'Памп' : 'Импульс', c: isP ? '#f5b544' : col }, coin: x.s.replace('USDT', ''),
    badge: { t: pc(ch), c: col, bg: dir > 0 ? 'rgba(61,220,151,0.16)' : 'rgba(246,70,93,0.16)' },
    spark: K.slice(-90).map((k) => k.c), sparkCol: col, sparkFill: dir > 0 ? 'rgba(61,220,151,0.09)' : 'rgba(246,70,93,0.09)', sparkLbl: pc(x.c15), sparkSub: '· 15м', sparkLblC: cc(x.c15), price: fmtP,
    K, tiles: [['1ч', pc(c1h), cc(c1h)], ['4ч', pc(c4h), cc(c4h)], ['Объём', '×' + x.rv.toFixed(1)], ['Покупки', buy == null ? '–' : Math.round(buy) + '%', buy == null ? M : buy >= 55 ? G : buy < 45 ? Rd : '#ffffff'], ['ОИ 1ч', pc(oi), cc(oi)], ['Фандинг', fr == null || !isFinite(fr) ? '–' : pcS(fr * 100, 3), fr != null && fr < 0 ? Rd : M]],
    lines, foot: `${berlinTime()} · ${ex} · сервер 24/7`,
  };
}
async function qcCard(d, W = 640, dpr = 2) {
  const { H, chart } = qcCardCfg(d, W);
  const r = await fetch('https://quickchart.io/chart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '2.9.4', backgroundColor: '#17181d', width: W, height: H, devicePixelRatio: dpr, format: 'png', chart }) });
  const ct = r.headers.get('content-type') || ''; if (!r.ok || !ct.includes('image')) return { err: 'qc ' + r.status + ' ' + (r.headers.get('x-quickchart-error') || ct).slice(0, 300) };
  const b = new Uint8Array(await r.arrayBuffer()); return b.length < 15000 ? { err: 'пустая карточка ' + b.length } : { png: b };
}
async function srvCardNew(x, ex, fmtP) { const d = await srvCardData(x, ex, fmtP); if (!d) return { err: 'нет свечей: ' + klErr, noK: 1 }; const c = await qcCard(d); if (c.png) c.mode = 'pump'; c.d = d; c.K = d.K; return c; }
// перекос фандинга: |ставка| от 0.1% и до выплаты меньше 10 минут — не больше трёх монет за выплату, текстом (без карточки, чтобы не тратить лимит запросов)
async function srvFunding(env, T, users) {
  // у OKX в общем списке тикеров нет фандинга — за 10 минут до часа добираем его с Bybit отдельным запросом
  if ((!T.F || !T.F.length) && new Date().getUTCMinutes() >= 49) { try { const r = await fetch('https://api.bybit.com/v5/market/tickers?category=linear'); if (r.ok) { const j = await r.json(), a = j && j.result && j.result.list; if (a && a.length) T.F = a.filter((x) => x.symbol.endsWith('USDT') && x.fundingRate !== '' && +x.nextFundingTime > 0).map((x) => [byFrom(x.symbol), +x.fundingRate, +x.nextFundingTime, +x.turnover24h]); if (a && a.length) T.Fx = 'Bybit'; } } catch {} }
  if (!T.F || !T.F.length) return; const now = Date.now();
  const L = T.F.filter((x) => Math.abs(x[1]) >= 0.001 && x[3] >= SRV.minVol && x[2] - now > 0 && x[2] - now <= 10 * 6e4).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3);
  // отбор монет — как раньше (по монете не чаще раза в 4 часа, если перекос не вырос в полтора раза); но если перекос сразу у нескольких —
  // одно сообщение со всеми, а не три уведомления за 7 секунд (реальные алерты 13.12 16:51: CFX, EUL, ARK подряд)
  const Q = [];
  for (const [s, fr, nft] of L) {
    const key = 'fr:' + s + ':' + nft, seen = await env.DB.prepare('SELECT t FROM srvd WHERE k=?').bind(key).first(); if (seen) continue;
    await env.DB.prepare('INSERT OR REPLACE INTO srvd (k,t) VALUES (?,?)').bind(key, now).run();
    { const lk = 'frl:' + s, vk = 'frv:' + s, last = await env.DB.prepare('SELECT t FROM srvd WHERE k=?').bind(lk).first(), lv = await env.DB.prepare('SELECT t FROM srvd WHERE k=?').bind(vk).first(), a = Math.round(Math.abs(fr) * 1e6);
      if (last && lv && now - last.t < 4 * 36e5 && a < lv.t * 1.5) continue;
      await env.DB.prepare('INSERT OR REPLACE INTO srvd (k,t) VALUES (?,?)').bind(lk, now).run(); await env.DB.prepare('INSERT OR REPLACE INTO srvd (k,t) VALUES (?,?)').bind(vk, a).run(); }
    Q.push({ s, fr, m: Math.max(1, Math.round((nft - now) / 6e4)) });
  }
  if (!Q.length) return;
  const why = (neg) => neg ? 'Шорты платят лонгам: перед выплатой шорты часто закрывают — возможен вынос вверх' : 'Лонги платят шортам: перед выплатой лонги часто закрывают — возможен пролив';
  const frText = (q) => {
    if (q.length === 1) { const { s, fr, m } = q[0]; return `🛰💸 <b>Перекос фандинга</b> <code>${s.replace('USDT', '')}</code> ${pcS(fr * 100, 3)} — выплата через ${m} мин\n${why(fr < 0)}\n<i>${T.Fx || T.ex} · сервер 24/7</i>`; }
    const sameM = q.every((x) => x.m === q[0].m), it = (x) => `<code>${x.s.replace('USDT', '')}</code> ${pcS(x.fr * 100, 3)}${sameM ? '' : ` (через ${x.m} мин)`}`, N = q.filter((x) => x.fr < 0), P = q.filter((x) => x.fr >= 0);
    return `🛰💸 <b>Перекос фандинга</b> у ${q.length} монет${sameM ? ` — выплата через ${q[0].m} мин` : ''}\n` + (N.length && P.length ? `▲ ${N.map(it).join(' · ')}\n${why(true)}\n▼ ${P.map(it).join(' · ')}\n${why(false)}` : `${q.map(it).join(' · ')}\n${why(q[0].fr < 0)}`) + `\n<i>${T.Fx || T.ex} · сервер 24/7</i>`;
  };
  for (const u of users) {
    const pr = await getPrefs(env, u); if (pr.pause || pr.fr === 0 || (pr.quiet && isQuietNow())) continue;
    const q = Q.filter((x) => !isMuted(pr, x.s, 'fr')); if (!q.length) continue;
    const text = frText(q), kb = { inline_keyboard: [q.slice(0, 3).map((x) => ({ text: q.length === 1 ? '📈 Открыть в скринере' : '📈 ' + x.s.replace('USDT', ''), url: SITE + '#' + x.s }))] };
    await alSave(env, u, 'fr', text, kb); try { await send(env, u, text, muteKb(kb, q.length === 1 ? q[0].s : '', 'fr')); } catch {}
  }
  for (const { s, fr, m } of Q) await srvLog(env, 'FR:' + s, 1, (fr * 100).toFixed(3) + '% через ' + m + ' мин' + (Q.length > 1 ? ' · в одном сообщении с ' + (Q.length - 1) : ''));
}
// движение против того, что было перед ним: «+6.8% за минуту» при «−11.7% за 15 мин» — это отскок после пролива, а не начало пампа
// (реальный алерт AT 13.12 08:52); такой контекст трейдеру важнее самой цифры
function srvCtx(x) {
  if (x.w !== 1 && x.w !== 5) return '';
  const m = x.w === 1 ? x.c1 : x.c5, pr = ((1 + x.c15 / 100) / (1 + m / 100) - 1) * 100;
  if (!m || !pr || Math.sign(pr) === Math.sign(m) || Math.abs(pr) < Math.max(2.5, 0.8 * Math.abs(m))) return '';   // «отскок после −1.6%» на импульсе +2.1% (RIVER 13.12) — не отскок, а шум
  return m > 0 ? `↩️ Отскок: перед этим упала на ${Math.abs(pr).toFixed(1)}%` : `↩️ Откат: перед этим выросла на ${pr.toFixed(1)}%`;
}
// ---------- из-за чего импульс ----------
// две функции ниже — копия из src/js/43-impulse-why.js (там же пояснения к порогам), менять в обоих местах
function whyTape(T,dir){let c=null,big=null,im=0,vd=0,va=0,b10=0,w=0,sum=0;const L=T.filter(x=>x.u>0&&x.p>0).sort((a,b)=>a.t-b.t),D=[];
 for(let i=0;i<L.length;i++){const x=L[i];va+=x.u;if(x.d===dir){vd+=x.u;D.push(x)}if(c&&x.d===c.d&&x.t-c.t<=2){c.u+=x.u;c.p1=x.p;c.t=x.t}else c={d:x.d,t:x.t,u:x.u,p0:i?L[i-1].p:x.p,p1:x.p};if(c.d===dir&&(!big||c.u>big.u)){big=c}}
 for(const x of D){sum+=x.u;while(x.t-D[w].t>1e4)sum-=D[w++].u;b10=Math.max(b10,sum)}
 if(big)im=Math.max(0,dir*(big.p1/big.p0-1)*100);return {big:big?big.u:0,im,b10,vd,va,t0:L.length?L[0].t:0,n:L.length}}
// x: dir, mv — ход в %, V — весь объём хода на бирже main, tape:[[биржа, whyTape]], liq — $ ликвидаций, wall:{usd,p,eat}, lvl — часов у пробитого экстремума, oi — % ОИ, rob — кто работает; m — формат суммы, pf — формат цены
function whyText(x,m,pf){const up=x.dir>0,R=[],tp=(x.tape||[]).filter(q=>q[1]&&q[1].n>=30),all=tp.reduce((a,q)=>[a[0]+q[1].vd,a[1]+q[1].va],[0,0]),sd=all[1]>0?all[0]/all[1]:null,VD=(x.V||0)*(sd==null?.6:sd),pc=v=>Math.min(99,Math.round(v*100));
 if(x.wall)R.push([x.wall.eat===1?.75:.5,(x.wall.eat===1?'разъели':x.wall.eat===0?'убрали':'прошли')+` плотность $${m(x.wall.usd)} на ${pf(x.wall.p)}`]);
 if(VD>0&&x.liq>=1e4&&x.liq/VD>=.04)R.push([Math.min(1,.45+x.liq/VD*3),`ликвидации ${up?'шортов':'лонгов'} $${m(x.liq)}`+(x.liqEx&&x.liqEx!==x.main?` на ${x.liqEx}`:` — ${pc(x.liq/VD)}% объёма хода`)]);
 if(VD>0&&tp.length){const b=tp.slice().sort((a,c)=>c[1].big-a[1].big)[0],s=b[1].big/VD,i=x.mv>0?b[1].im/x.mv:0,z=tp.slice().sort((a,c)=>c[1].b10-a[1].b10)[0],q=z[1].b10/VD;
  if(b[1].big>=5e3&&(s>=.1||s>=.04&&i>=.2))R.push([Math.min(1,.4+s*2+i*.5),`на ${b[0]} одной заявкой ${up?'купили':'продали'} $${m(b[1].big)} по рынку`+(s>=.1&&(!x.main||b[0]===x.main)?` — ${pc(s)}% объёма хода`:'')]);
  if(q>=.4)R.push([.3+q*.5,`на ${z[0]} за 10 секунд ${up?'купили':'продали'} $${m(z[1].b10)} по рынку`])}
 if(x.lvl){const w=`пробит ${up?'максимум':'минимум'} за ${x.lvl} ч`;if(x.oi!=null&&x.oi<=-.5)R.push([.62,`похоже на стопы: ${w}, открытый интерес −${Math.abs(x.oi).toFixed(1)}%`]);else R.push([.33,w])}
 if(x.rob)R.push([.35,x.rob]);R.sort((a,b)=>b[0]-a[0]);
 if(!R.some(r=>r[0]>.35)&&sd!=null){const E=[...new Set(tp.map(q=>q[0]))],w=E.length>3?`на ${E.length} биржах`:'на '+E.join(', ').replace(/, ([^,]+)$/,' и $1');R.unshift([0,sd>=.55?`крупных заявок ${w} не видно — много мелких ${up?'покупок':'продаж'} (${pc(sd)}% ленты)`:`явной причины не видно: крупных заявок ${w} нет, перевеса в ленте тоже`])}
 return R.slice(0,R[2]&&R[2][0]>=.6?3:2).map(r=>r[1]).join('; ')}
const whyM = (v) => v >= 1e6 ? (v / 1e6).toFixed(1).replace('.0', '') + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'K' : String(Math.round(v));
// цена монеты без приставки: 1000PEPE по $0.004 — это PEPE по $0.000004
const cUnit = (s, p) => { const m = String(s).match(/^(1000000|10000|1000|1M)(?=[A-Z])/); return m ? p / (m[1] === '1M' ? 1e6 : +m[1]) : p; };
// под тем же именем на другой бирже бывает акция: ON на OKX стоит $67, монета ON — $0.067. Её сделки и ликвидации к нашей монете отношения не имеют
const cSame = (p, u) => !(p > 0 && u > 0) || Math.abs(Math.log(p / u)) < 0.5;
async function whyTrades(ex, s, main) {
  const b = s.replace(/USDT$/, ''), n = ex === main ? b : cBase(s);
  if (ex === 'Bybit') { const r = await jf(`https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=${byTo(s)}&limit=500`, 2500); return ((r.result && r.result.list) || []).map((x) => ({ t: +x.time, d: x.side === 'Buy' ? 1 : -1, p: +x.price, u: +x.price * +x.size })); }
  if (ex === 'Binance') { const a = await jf(`https://fapi.binance.com/fapi/v1/aggTrades?symbol=${s}&limit=500`, 2500); return (Array.isArray(a) ? a : []).map((x) => ({ t: +x.T, d: x.m ? -1 : 1, p: +x.p, u: +x.p * +x.q })); }
  if (ex === 'OKX') { const id = n + '-USDT-SWAP', [r, c] = await Promise.all([jf(`https://www.okx.com/api/v5/market/trades?instId=${id}&limit=500`, 2500), jf(`https://www.okx.com/api/v5/public/instruments?instType=SWAP&instId=${id}`, 2500)]), ct = c && c.data && c.data[0] ? +c.data[0].ctVal : 0; const L = ct > 0 ? ((r && r.data) || []).map((x) => ({ t: +x.ts, d: x.side === 'buy' ? 1 : -1, p: +x.px, u: +x.px * +x.sz * ct })) : []; L.ct = ct; return L; }
  if (ex === 'Gate') { const id = n + '_USDT', [r, c] = await Promise.all([jf(`https://api.gateio.ws/api/v4/futures/usdt/trades?contract=${id}&limit=500`, 2500), jf(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${id}`, 2500)]), ct = c ? +c.quanto_multiplier : 0; return ct > 0 && Array.isArray(r) ? r.map((x) => ({ t: Math.round(+x.create_time_ms * 1e3) || +x.create_time * 1e3, d: +x.size > 0 ? 1 : -1, p: +x.price, u: Math.abs(+x.size) * +x.price * ct })) : []; }
  return [];
}
// ликвидации берём у OKX: из крупных бирж только она отдаёт их обычным запросом
async function whyLiqs(s, dir, t0, u) {
  const fam = cBase(s) + '-USDT', r = await jf(`https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&instFamily=${fam}&state=filled&limit=100`, 2500);
  let n = 0; for (const g of (r && r.data) || []) for (const x of g.details || []) if (+x.ts >= t0 && x.side === (dir > 0 ? 'buy' : 'sell') && cSame(+x.bkPx, u)) n += +x.sz * +x.bkPx; return n;
}
async function srvWhy(x, ex, fmtP) {
  const dir = srvDir(x), W = x.k === 'pd' ? 15 : x.w === 1 ? 2 : 5, K = await srvKlines(ex, x.s, 300); if (!K || K.length < 20) return '';
  const w = K.slice(-(W + 1)); let i0 = 0; for (let i = 0; i < w.length; i++) if (dir > 0 ? w[i].l < w[i0].l : w[i].h > w[i0].h) i0 = i;
  const t0 = w[i0].t, p0 = dir > 0 ? w[i0].l : w[i0].h, o = { dir, main: ex, mv: Math.abs(x.p / p0 - 1) * 100, V: w.slice(i0).reduce((a, k) => a + k.v, 0) };
  const EX = [...new Set([RSV[ex] ? 'Gate' : ex, 'OKX', 'Gate'])], ok = (p) => p.catch(() => null);
  const [oi, ct, ...T] = await Promise.all([ok(srvOI(ex, x.s, 2)), ok(whyLiqs(x.s, dir, t0, cUnit(x.s, x.p))), ...EX.map((e) => ok(whyTrades(e, x.s, ex)))]);
  EX.forEach((e, i) => { if (e !== ex && T[i] && T[i].length && !cSame(T[i].reduce((a, q) => q.t > a.t ? q : a).p, cUnit(x.s, x.p))) T[i] = null; });
  o.oi = oi; o.tape = EX.map((e, i) => [e, whyTape((T[i] || []).filter((q) => q.t >= t0), dir)]).filter((q) => q[1].n);
  for (const h of [4]) { const L = K.filter((k) => k.t < t0 - 15 * 6e4 && k.t >= t0 - h * 36e5); if (L.length >= h * 50 && (dir > 0 ? x.p > Math.max(...L.map((k) => k.h)) : x.p < Math.min(...L.map((k) => k.l)))) o.lvl = h; }
  const okT = T[EX.indexOf('OKX')]; if (ct > 0 && okT && okT.ct) { o.liq = ct * okT.ct; o.liqEx = 'OKX'; }   // объём ликвидаций OKX отдаёт в контрактах
  return whyText(o, whyM, () => fmtP);
}
// правила «импульс / памп»: одни и те же для обычного прохода и для проверки по свечам
function srvRule(s, p, c1, c5, c15, rv1, rv, rg) {
  // пороги растут с суточным размахом: у монеты, которая за сутки ходит на 35%, +3% за 15 минут — обычное дело, а не памп
  // (по реальным алертам RIVER присылал «Памп +3.0%» по 9 раз в день)
  const thP = Math.max(SRV.pump15, rg / 8), th5 = Math.max(SRV.imp5, rg / 12), th1 = Math.max(SRV.imp1, rg / 20), C = `<code>${s.replace('USDT', '')}</code>`;
  if (rv1 != null && Math.abs(c1) >= th1 && rv1 >= SRV.imp1Rv) return { k: 'imp', s, p, c1, c5, c15, w: 1, rv: rv1, t: `🛰⚡ <b>Импульс</b> ${C} ${c1 > 0 ? '▲ ' : '▼ '}${pcS(c1, 1)} за минуту` };
  if (c15 >= thP && rv >= SRV.pumpRv && c5 > 0) return { k: 'pd', s, p, c1, c5, c15, w: 15, rv, t: `🛰🔥 <b>Памп</b> ${C} +${c15.toFixed(1)}% за 15 мин` };
  if (Math.abs(c5) >= th5 && rv >= SRV.impRv) return { k: 'imp', s, p, c1, c5, c15, w: 5, rv, t: `🛰⚡ <b>Импульс</b> ${C} ${c5 > 0 ? '▲ ' : '▼ '}${pcS(c5, 1)} за 5 мин` };
  return null;
}
// биржа сменилась, и своей истории цен у неё нет: сравнивать объёмы разных бирж нельзя, поэтому кандидата пересчитываем по минутным свечам одной биржи
function srvByK(s, K, v24, rg) {
  const L = K.length, i0 = Date.now() - K[L - 1].t < 30e3 ? L - 2 : L - 1; if (i0 < 16) return null;   // последняя свеча только открылась — отсчёт от предыдущей
  const p = K[L - 1].c, ch = (n) => (p / K[i0 - n].c - 1) * 100, vol = (n) => K.slice(i0 - n + 1).reduce((a, k) => a + k.v, 0), m1 = v24 / 1440;
  return m1 > 0 ? srvRule(s, p, ch(1), ch(5), ch(15), vol(1) / m1, vol(5) / (m1 * 5), rg) : null;
}
// ---------- одно движение — одно сообщение ----------
// Повторный сигнал по монете не присылаем новым сообщением, а дописываем в прошлое (Telegram правит его без звука). Новое — только если движение
// усилилось в 1.8 раза, развернулось с не меньшей силой, прошло 3 часа тишины или 8 часов с последнего сообщения.
// На 523 реальных алертах 17–22.12 осталось бы 256 сообщений
const GRP = { quiet: 3 * 36e5, max: 8 * 36e5, up: 1.8 };
const srvMag = (x) => Math.max(Math.abs(x.c1), Math.abs(x.c5), Math.abs(x.c15));
// какое движение сработало: величина и за сколько. По нему и цвет, и подпись картинки: раньше картинка минутного импульса брала ход за 5 минут и могла показать «−0.5%» красным под текстом «▲ +1.6% за минуту»
const srvMv = (x) => (x.k === 'pd' ? [x.c15, '15 мин'] : x.w === 1 ? [x.c1, 'минуту'] : [x.c5, '5 мин']);
const srvDir = (x) => (srvMv(x)[0] >= 0 ? 1 : -1);
function grpNew(r, x, now) {
  if (!r || !r.mid || now - r.a >= GRP.quiet || now - r.t >= GRP.max) return 'new';
  const m = srvMag(x); return srvDir(x) !== r.d ? (m >= r.m ? 'flip' : '') : m >= GRP.up * r.m ? 'up' : '';
}
async function grpGet(env, u, s) { try { return await env.DB.prepare('SELECT * FROM smsg WHERE uid=? AND s=?').bind(String(u), s).first(); } catch { return null; } }
async function grpPut(env, u, s, r) { try { await env.DB.prepare('INSERT OR REPLACE INTO smsg (uid,s,mid,ph,t,a,d,m,n,al,text) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(String(u), s, r.mid, r.ph, r.t, r.a, r.d, r.m, r.n, r.al, r.text).run(); } catch {} }
// true — сообщение обновлено; false — его больше нет (удалили), нужно новое
async function grpEdit(env, u, x, r, fmtP, kb, now) {
  const w = srvMv(x), n = r.n + 1;
  const text = `${r.text}\n\n🔁 <b>Ещё ${n - 1}×</b> · в ${berlinTime()} ${pcS(w[0], 1)} за ${w[1]}, цена ${fmtP}`;
  const q = { chat_id: u, message_id: r.mid, parse_mode: 'HTML', reply_markup: kb };
  let j = null; try { j = r.ph ? await api(env, 'editMessageCaption', { ...q, caption: text }) : await api(env, 'editMessageText', { ...q, text, disable_web_page_preview: true }); } catch {}
  if (j && !j.ok && /not found|can't be edited/i.test(String(j.description))) return false;
  await grpPut(env, u, x.s, { ...r, a: now, n });
  if (r.al) { try { await env.DB.prepare('UPDATE al SET t=?, text=? WHERE id=?').bind(now, text, r.al).run(); } catch {} }
  return true;
}
async function srvScan(env, plan) {
  if (!env.DB || !env.KV) return;
  await env.DB.batch([env.DB.prepare('CREATE TABLE IF NOT EXISTS px (m INTEGER PRIMARY KEY, ex TEXT, data TEXT)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS srvd (k TEXT PRIMARY KEY, t INTEGER)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS srvlog (t INTEGER, s TEXT, ok INTEGER, info TEXT)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS smsg (uid TEXT, s TEXT, mid INTEGER, ph INTEGER, t INTEGER, a INTEGER, d INTEGER, m REAL, n INTEGER, al INTEGER, text TEXT, PRIMARY KEY (uid, s))')]);
  // старые отметки «уже присылали» — чистим изредка (frv: хранит не время, а размер фандинга)
  if (Math.random() < 0.02) { try { await env.DB.prepare("DELETE FROM srvd WHERE t < ? AND k NOT LIKE 'frv:%' AND k NOT LIKE 'mvv:%'").bind(Date.now() - 2 * 864e5).run(); await env.DB.prepare("DELETE FROM srvd WHERE k LIKE 'mvv:%' AND k NOT IN (SELECT 'mvv:' || substr(k, 4) FROM srvd WHERE k LIKE 'mv:%')").run(); } catch {} }
  const T = await srvTickers();
  if (!T) { await srvLog(env, 'PX', 0, 'ни одна биржа не отдала цены — минута пропущена: ' + TKERR.join('; ')); return; }
  if (RSV[T.ex]) await srvLog(env, 'PX', 1, 'резерв: цены с ' + T.ex + ' · ' + TKERR.join('; '));
  try { if ((await env.KV.get('cardTest')) !== String(VERSION)) { await env.KV.put('cardTest', String(VERSION)); const TL = T.L.filter((r) => r[2] > 0).sort((a, b) => b[2] - a[2]); let top = TL[3], x, c; for (const cand of [TL[3], TL[0]]) { if (!cand) continue; top = cand; x = { k: 'pd', s: top[0], p: top[1], c1: 0.2, c5: 1.1, c15: 3.2, rv: 2.5 }; c = await srvCardNew(x, T.ex, String(top[1])).catch((e) => ({ err: String(e && e.message || e) })); if (c.png) break; await srvLog(env, 'TEST:' + top[0], 0, c.err + ' · ' + T.ex); } if (top && c) { await srvLog(env, 'TEST:' + top[0], !!c.png, c.err || c.mode + ' png ' + c.png.length);
        // уменьшенная копия карточки — в базу, чтобы проверить, как её нарисовал QuickChart
        if (c.d) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS srvimg (k TEXT PRIMARY KEY, b TEXT)').run();
          // пробы: какая подпись ломает рисование у QuickChart
          const L0 = (ch) => ch.data.datasets[0], drop = (ch, f) => { const D = L0(ch), keep = D.data.map((p, i) => !f(p, i)); D.data = D.data.filter((_, i) => keep[i]); for (const k of Object.keys(D.datalabels)) if (Array.isArray(D.datalabels[k])) D.datalabels[k] = D.datalabels[k].filter((_, i) => keep[i]); };
          const V = { a: () => {} };
          for (const [k, f] of Object.entries(V)) { try { const { H, chart } = qcCardCfg(c.d, 640); f(chart);
            const r3 = await fetch('https://quickchart.io/chart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: '2.9.4', backgroundColor: '#17181d', width: 640, height: H, devicePixelRatio: 0.5, format: 'webp', chart }) });
            const b = new Uint8Array(await r3.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
            await env.DB.prepare('INSERT OR REPLACE INTO srvimg (k,b) VALUES (?,?)').bind('t' + k, btoa(s)).run(); await srvLog(env, 'TESTIMG' + k, r3.ok ? 1 : 0, r3.status + ' ' + (r3.headers.get('x-quickchart-error') || '') + ' ' + b.length); } catch (e) { await srvLog(env, 'TESTIMG' + k, 0, String(e && e.message || e)); } } } } } } catch {}
  // минута — по расписанию, а не по часам: запуск бывает на границе минут, и два снимка попадали в одну минуту, а соседняя пропадала
  const m = Math.floor((plan || Date.now()) / 60e3), cur = {}, RG = {};
  // помним и монеты с оборотом поменьше: «проснувшаяся» монета проходит $5M как раз во время пампа, и без прошлых снимков сигнал опаздывал на 5–30 минут или пропадал (ACU, MAGIC, GRASS, APR 29–30.12)
  for (const [s, p, v, rg] of T.L) if (p > 0 && v >= SRV.mem) { cur[s] = [p, v]; RG[s] = rg || 0; }
  await env.DB.prepare('INSERT OR REPLACE INTO px (m,ex,data) VALUES (?,?,?)').bind(m, T.ex, JSON.stringify(cur)).run();
  if (m % 10 === 0) { await env.DB.prepare('DELETE FROM px WHERE m < ?').bind(m - 20).run(); await env.DB.prepare('DELETE FROM srvlog WHERE t < ?').bind(Date.now() - 3 * 864e5).run(); await env.DB.prepare('DELETE FROM smsg WHERE a < ?').bind(Date.now() - 864e5).run(); try { await env.DB.prepare('DELETE FROM sig WHERE t < ?').bind(Date.now() - 30 * 864e5).run(); } catch {} }
  // снимки той же биржи минуту, 5 и 15 минут назад; если cron пропустил минуту — берём соседнюю
  const { results } = await env.DB.prepare('SELECT m,ex,data FROM px WHERE m IN (?,?,?,?,?,?) ').bind(m - 1, m - 2, m - 5, m - 6, m - 15, m - 16).all();
  // если та биржа в ту минуту молчала — берём снимок другой: цены почти совпадают, а сигнал ниже перепроверяется по свечам (cross)
  const raw = {}, alt = {}; for (const r of results || []) (r.ex === T.ex ? raw : alt)[m - r.m] = r.data;
  const snap = {}; let cross = false; for (const o of [1, 5, 15]) { let d = raw[o] || raw[o + 1]; if (!d && (d = alt[o] || alt[o + 1])) cross = true; if (d) snap[o] = JSON.parse(d); }
  let users = []; try { users = JSON.parse((await env.KV.get('srvU')) || '[]'); } catch {}
  if (!users.length && env.OWNER_ID) users = [String(env.OWNER_ID).trim()];
  try { await srvFunding(env, T, users); } catch (e) { await srvLog(env, 'FR', 0, String(e && e.message || e)); }
  if (!snap[5] || !snap[15]) return; // копим историю первые 15 минут
  const sig = [], cand = [], chk = [];
  for (const s in cur) {
    const [p, v] = cur[s]; if (v < SRV.minVol) continue;
    const a5 = snap[5][s], a15 = snap[15][s], a1 = snap[1] && snap[1][s]; if (!a5 || !a15) continue;
    const c1 = a1 ? (p / a1[0] - 1) * 100 : 0, c5 = (p / a5[0] - 1) * 100, c15 = (p / a15[0] - 1) * 100, avg5 = v / 288, rv = avg5 > 0 ? Math.max(0, volAdd(T.ex, p, v, a5) / avg5 + 1) : 0;
    // быстрый импульс за последнюю минуту — чтобы не ждать, пока движение наберётся за 5–15 минут
    const rv1 = a1 && avg5 > 0 ? Math.max(0, volAdd(T.ex, p, v, a1) / (v / 1440)) : 0;
    const rg = RG[s] || 0;
    if (cross) { const mg = Math.max(Math.abs(c1) / SRV.imp1, Math.abs(c5) / SRV.imp5, c15 / SRV.pump15); if (mg >= 0.9 && Math.max(Math.abs(c1), Math.abs(c5), Math.abs(c15)) < 60) cand.push([mg, s, v, rg]); continue; }
    const x = srvRule(s, p, c1, c5, c15, a1 ? rv1 : null, rv, rg); if (x) sig.push(x); else if (srvRule(s, p, c1, c5, c15, 99, 99, rg)) chk.push([srvMag({ c1, c5, c15 }), s, v, rg]);
  }
  // кандидаты после смены биржи: не больше четырёх самых сильных, каждому — один запрос свечей
  for (const [, s, v, rg] of cand.sort((a, b) => b[0] - a[0]).slice(0, 4)) { if (SUB > 24) break; const K = await srvKlines(T.ex, s, 40, true), x = K && srvByK(s, K, v, rg); if (x) sig.push(x); }
  // цена прошла порог, а объёма «не видно»: суточная сумма заодно теряет сделки суточной давности, и если вчера в это время было бурно, рост объёма прячется (TRUST 29.12: +10% без сообщения).
  // Таким монетам — не больше двух за минуту — считаем объём по минутным свечам
  let nk = 0; for (const [, s, v, rg] of chk.sort((a, b) => b[0] - a[0]).slice(0, 12)) { if (nk >= 2 || SUB > 16) break; const mv = await env.DB.prepare('SELECT t FROM srvd WHERE k=?').bind('mv:' + s).first(); if (mv && Date.now() - mv.t < 10 * 6e4) continue; nk++; const K = await srvKlines(T.ex, s, 40, true), x = K && srvByK(s, K, v, rg); if (x) sig.push(x); }
  if (!sig.length) return;
  sig.sort((a, b) => Math.abs(b.c1) - Math.abs(a.c1) || Math.abs(b.c15) - Math.abs(a.c15));
  const now = Date.now();
  let cards = 0, whys = 0;
  for (const x of sig.slice(0, 5)) {
    const key = x.k + ':' + x.s, seen = await env.DB.prepare('SELECT t FROM srvd WHERE k=?').bind(key).first();
    if (seen && now - seen.t < SRV.cool) continue;
    // импульс и памп по одной монете — одно и то же движение: второй алерт за 10 минут только если движение выросло в 1.6+ раза
    // (по реальным алертам: UB — «Импульс» 04:21 и «Памп» 04:22 про один и тот же рост)
    const mag = srvMag(x), mv = await env.DB.prepare('SELECT t FROM srvd WHERE k=?').bind('mv:' + x.s).first();
    if (mv && now - mv.t < 10 * 6e4) { const mvv = await env.DB.prepare('SELECT t FROM srvd WHERE k=?').bind('mvv:' + x.s).first(); if (!mvv || mag < 1.6 * (mvv.t / 1000)) continue; }
    await env.DB.prepare('INSERT OR REPLACE INTO srvd (k,t) VALUES (?,?)').bind(key, now).run();
    await env.DB.prepare('INSERT OR REPLACE INTO srvd (k,t) VALUES (?,?),(?,?)').bind('mv:' + x.s, now, 'mvv:' + x.s, Math.round(mag * 1000)).run();
    // общий список сигналов сервера — скринер в браузере потом проверяет по свечам, куда ушла цена (/sig)
    try { await dbInit(env); await env.DB.prepare('INSERT OR IGNORE INTO sig (t,k,s,d) VALUES (?,?,?,?)').bind(now, x.k, x.s, srvDir(x)).run(); } catch (e) {}
    const fmtP = x.p >= 100 ? x.p.toFixed(2) : x.p >= 1 ? x.p.toFixed(4) : x.p.toPrecision(4);
    const ctx = srvCtx(x);
    // монета идёт волнами (EDEN 13.12: памп в 11:15, 12:38, импульс в 13:11, памп в 13:13) — трейдеру важно знать, что это не первый сигнал
    let rpt = '';
    try {
      const coin = x.s.replace(/USDT$/, '');
      const r = await env.DB.prepare("SELECT COUNT(DISTINCT t/60000) n FROM al WHERE t > ? AND text LIKE '🛰%' AND " + cLike).bind(Date.now() - 2 * 36e5, ...cArgs(x.s)).first();
      const n = r ? +r.n || 0 : 0;
      if (n >= 1) rpt = `🔁 ${n + 1}-й сигнал по ${coin} за 2 часа — монета идёт волнами`;
    } catch (e) {}
    const text = `${x.t}${ctx ? '\n' + ctx : ''}${rpt ? '\n' + rpt : ''}\n${fmtP} · 1м ${pcS(x.c1, 1)} · 5м ${pcS(x.c5, 1)} · 15м ${pcS(x.c15, 1)}\nОбъём ×${x.rv.toFixed(1)} к обычному · ${T.ex}\n<i>Сервер 24/7 — работает, даже когда скринер закрыт</i>`;
    const kb = { inline_keyboard: [[{ text: '📈 Открыть в скринере', url: SITE + '#' + x.s }]] };
    let card = null, fid = null; const out = [];
    for (const u of users) {
      const pr = await getPrefs(env, u);
      if (pr.pause || pr[x.k] === 0 || (pr.quiet && isQuietNow()) || isMuted(pr, x.s, x.k)) continue;
      // скринер открыт и уже прислал алерт по этой монете за последние 15 минут — серверный не дублируем (иначе он выглядит как тот же алерт с опозданием)
      try { const dup = await env.DB.prepare("SELECT 1 FROM al WHERE uid=? AND t>? AND kind IN ('imp','pd','ps','lc','mg','flow','rb','den') AND text NOT LIKE '🛰%' AND " + cLike + ' LIMIT 1').bind(String(u), Date.now() - 15 * 6e4, ...cArgs(x.s)).first(); if (dup) continue; } catch {}
      const kbm = muteKb(kb, x.s, x.k), rec = await grpGet(env, u, x.s), why = grpNew(rec, x, now);
      if (!why && await grpEdit(env, u, x, rec, fmtP, kbm, now)) continue;
      const nl = text.indexOf('\n'), add = why === 'up' ? `💪 Движение усилилось: было ${rec.m.toFixed(1)}%, стало ${srvMag(x).toFixed(1)}%` : why === 'flip' ? '↕️ Разворот: прошлый сигнал был в другую сторону' : '';
      const txt = add ? text.slice(0, nl) + '\n' + add + text.slice(nl) : text;
      const al = await alSave(env, u, x.k, txt, kb);
      const keep = (res, ph) => { const mid = res && res.ok && res.result && res.result.message_id; if (mid) out.push({ u, mid, ph, txt, kbm, al }); return mid ? grpPut(env, u, x.s, { mid, ph, t: now, a: now, d: srvDir(x), m: srvMag(x), n: 1, al, text: txt }) : null; };
      try {
        // картинка рисуется один раз на алерт (не больше трёх за минуту), остальным получателям уходит тот же файл по file_id
        if (card === null) { if (SUB <= 34) { card = await srvCardNew(x, T.ex, fmtP).catch((e) => ({ err: String(e && e.message || e) })); if (!card.png && !card.noK) { const e1 = card.err; card = await srvCard(x, T.ex, fmtP, card.K).catch((e) => ({ err: String(e && e.message || e) })); if (card.png) card.mode = 'candles (' + e1 + ')'; } } else card = { err: 'лимит запросов: ' + SUB }; cards++; await srvLog(env, x.s, !!card.png, (card.err || card.mode + ' png ' + card.png.length) + ' · запросов ' + SUB); }
        let ok = false;
        if (card.png) { const res = await sendPhotoAny(env, u, fid || card.png, txt, kbm); ok = !!(res && res.ok); if (ok) await keep(res, 1); if (ok && !fid) { try { const ph = res.result.photo; fid = ph[ph.length - 1].file_id; } catch {} } if (!ok) await srvLog(env, x.s, 0, 'sendPhoto: ' + (res && res.description)); }
        if (!ok) await keep(await send(env, u, txt, kbm), 0);
      } catch {}
    }
    // причину дописываем в уже отправленный алерт: он не ждёт разбора и не пропадёт, если запросов не хватит. Не больше двух монет за минуту
    if (out.length && whys < 2 && SUB <= 36) {
      whys++; let why = ''; try { why = await srvWhy(x, T.ex, fmtP); await srvLog(env, 'WHY:' + x.s, !!why, (why || 'нет данных') + ' · ' + T.ex + ' · запросов ' + SUB); } catch (e) { await srvLog(env, 'WHY:' + x.s, 0, String(e && e.message || e)); }
      if (why) for (const o of out) { if (SUB > 47) break; try {
        const nl = o.txt.indexOf('\n'), text = `${o.txt.slice(0, nl)}\n🧩 Из-за чего: ${why}${o.txt.slice(nl)}`, q = { chat_id: o.u, message_id: o.mid, parse_mode: 'HTML', reply_markup: o.kbm };
        const j = o.ph ? await api(env, 'editMessageCaption', { ...q, caption: text }) : await api(env, 'editMessageText', { ...q, text, disable_web_page_preview: true });
        if (j && j.ok) { await env.DB.prepare('UPDATE smsg SET text=? WHERE uid=? AND s=? AND mid=?').bind(text, String(o.u), x.s, o.mid).run(); if (o.al) await env.DB.prepare('UPDATE al SET text=? WHERE id=?').bind(text, o.al).run(); }
        else await srvLog(env, 'WHY:' + x.s, 0, 'правка: ' + (j && j.description));
      } catch {} }
    }
  }
}

export default {
  async scheduled(ev, env, ctx) {
    SUB = 0; const plan = +(ev && ev.scheduledTime) || Date.now();
    ctx.waitUntil((async () => {
      await srvScan(env, plan).catch(() => {});
      // листинги — после алертов: им нужно 6 запросов, а карточкам — сколько останется
      if (!env.DB || !env.KV) return;
      let users = []; try { users = JSON.parse((await env.KV.get('srvU')) || '[]'); } catch {}
      if (!users.length && env.OWNER_ID) users = [String(env.OWNER_ID).trim()];
      if (SUB <= 42) { try { await srvListings(env, users); } catch (e) { await srvLog(env, 'LST', 0, String(e && e.message || e)); } }
      else await srvLog(env, 'LST', 0, 'пропуск: потрачено запросов ' + SUB);
    })());
  },
  // любая ошибка внутри — короткий ответ без подробностей
  async fetch(req, env) { try { return await route(req, env); } catch (e) { return json(req, { ok: false, error: 'ошибка сервера' }, 500); } },
};
// открытые адреса: ответ общий для всех и меняется нечасто
const PUB = {
  '/lst': [60e3, async (env) => ({ ok: true, items: ((await env.DB.prepare('SELECT id,seen,al,ex,kind,title,coins,url FROM lst2 ORDER BY seen DESC LIMIT 30').all()).results || []).map((x) => ({ id: x.id, t: x.al ? x.seen : 0, ex: x.ex, kind: x.kind, title: x.title, url: x.url, coins: x.coins ? x.coins.split(',') : [] })) })],
  '/sig': [60e3, async (env) => ({ ok: true, items: (await env.DB.prepare('SELECT t,k,s,d FROM sig WHERE t > ? ORDER BY t DESC LIMIT 1500').bind(Date.now() - 7 * 864e5).all()).results || [] })],
  '/srv': [20e3, async (env) => { const r = await env.DB.prepare('SELECT COUNT(*) AS n, MAX(m) AS m, (SELECT ex FROM px ORDER BY m DESC LIMIT 1) AS ex FROM px').first(); let cards = []; try { cards = (await env.DB.prepare('SELECT t,s,ok,info FROM srvlog ORDER BY t DESC LIMIT 10').all()).results || []; } catch {} return { n: r.n, last: r.m * 60e3, ex: r.ex, cards }; }],
};
// таблица лидеров: наружу — номер вместо Telegram ID, соответствие номеров и ID остаётся в базе
const topSnap = (env) => snap(env, 'top', 120e3, async () => {
  const l = await env.KV.list({ prefix: 'xp:', limit: 1000 }), K = l.keys.filter((k) => k.metadata), P = await pids(env, K.map((k) => k.name.slice(3)));
  return { ids: Object.fromEntries(K.map((k, i) => [P[i], k.name.slice(3)])),
    top: K.map((k, i) => ({ id: P[i], n: k.metadata.n || '', s: k.metadata.s || 0, fr: k.metadata.fr || 0, ti: k.metadata.ti || 0, ph: k.metadata.ph || '' })).sort((a, b) => b.s - a.s).slice(0, 25) };
});
async function route(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
    const url = new URL(req.url), ip = req.headers.get('CF-Connecting-IP') || '?';
    // общий лимит с одного адреса; у /px и /tts свои, Telegram (/tg) проверяется подписью
    if (!['/px', '/tts', '/tg'].includes(url.pathname)) { const no = await rate(req, env, 'api', 120, ip); if (no) return no; }

    if (req.method === 'GET' && url.pathname === '/') return json(req, { ok: true, service: 'mamkupiscreener', version: VERSION, kv: !!env.KV, db: !!env.DB });
    if (req.method === 'GET' && Object.hasOwn(PUB, url.pathname)) {
      const [ttl, fn] = PUB[url.pathname]; let v = null; try { await dbInit(env); v = await snap(env, url.pathname, ttl, () => fn(env)); } catch {}
      if (url.pathname !== '/srv') return json(req, v || { ok: true, items: [] });
      v = v || { n: 0, last: 0, ex: '', cards: [] };
      return json(req, { ok: true, version: VERSION, snapshots: v.n, last: v.last, ex: v.ex, ago: v.last ? Math.round((Date.now() - v.last) / 1000) : null, cards: v.cards });
    }

    if (url.pathname === '/botinfo') {
      if (!env.BOT_TOKEN) return json(req, { ok: false });
      try { return json(req, { ok: true, username: await snap(env, 'bot', 864e5, async () => { const r = await api(env, 'getMe'); if (!r.ok) throw 0; return r.result.username; }) }); } catch { return json(req, { ok: false }); }
    }

    // Прокси для открытого интереса: только публичные данные бирж из белого списка
    // Озвучка: /tts?t=текст&v=SvetlanaNeural&r=+5%
    if (url.pathname === '/tts') {
      const no = await guard(req, env, 'tts', 40); if (no) return no;
      const t = (url.searchParams.get('t') || '').slice(0, 300), v = ['SvetlanaNeural', 'DariyaNeural', 'DmitryNeural'].includes(url.searchParams.get('v')) ? url.searchParams.get('v') : 'SvetlanaNeural';
      const r = /^[+-]\d{1,2}%$/.test(url.searchParams.get('r') || '') ? url.searchParams.get('r') : '+5%';
      if (!t) return json(req, { ok: false, error: 'нет текста' }, 400);
      const ck = new Request('https://tts.cache/' + v + '/' + r + '/' + encodeURIComponent(t)), cache = caches.default;
      let hit = await cache.match(ck);
      if (hit) return new Response(hit.body, { headers: { 'Content-Type': 'audio/mpeg', ...cors(req) } });
      let audio;
      try { audio = await edgeTts(t, v, r); } catch (e) {
        const g = await fetch('https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ru&q=' + encodeURIComponent(t), { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://translate.google.com/' } });
        if (!g.ok) return json(req, { ok: false, error: 'tts: ' + e.message }, 502);
        audio = new Uint8Array(await g.arrayBuffer());
      }
      const res = new Response(audio, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=2592000' } });
      try { await cache.put(ck, res.clone()); } catch (e) {}
      return new Response(audio, { headers: { 'Content-Type': 'audio/mpeg', ...cors(req) } });
    }

    if (url.pathname === '/px') {
      const no = await guard(req, env, 'px', 300); if (no) return no;
      let t; try { t = new URL(url.searchParams.get('u') || ''); } catch { return json(req, { ok: false, error: 'bad url' }, 400); }
      const HOSTS = ['fapi.binance.com', 'api.bybit.com', 'www.okx.com', 'api.gateio.ws', 'api.bitget.com', 'open-api.bingx.com', 'contract.mexc.com',
        'api-futures.kucoin.com', 'api.kucoin.com', 'api.hbdm.com', 'fapi.asterdex.com', 'futures.kraken.com', 'api.hyperliquid.xyz',
        'stats-data.hyperliquid.xyz', 'api.dexscreener.com', 'api.geckoterminal.com', 'api.etherscan.io'];
      if (t.protocol !== 'https:' || !HOSTS.includes(t.hostname)) return json(req, { ok: false, error: 'host not allowed' }, 403);
      // POST нужен только Hyperliquid (у него все запросы такие), и только на чтение: /exchange (заявки) через нас не пропускаем
      if (req.method === 'POST' && (t.hostname !== 'api.hyperliquid.xyz' || t.pathname !== '/info')) return json(req, { ok: false, error: 'method' }, 405);
      const q = req.method === 'POST' ? await body(req, 20000) : '';
      if (q == null) return json(req, { ok: false, error: 'слишком большой запрос' }, 413);
      const init = req.method === 'POST' ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: q, redirect: 'manual' } : { cf: { cacheTtl: 10, cacheEverything: true }, redirect: 'manual' };
      const r = await fetch(t.toString(), init);
      return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', ...cors(req) } });
    }

    if (url.pathname === '/app/feed' || url.pathname === '/app/prefs') { let d = null; try { d = JSON.parse(await body(req, 20000)); } catch {} return json(req, await appApi(env, url, d && typeof d === 'object' ? d : {})); }

    // Настройка бота (один раз после обновления кода): https://<воркер>/setup?k=<OWNER_ID>
    if (url.pathname === '/setup') {
      if (!env.BOT_TOKEN || !env.OWNER_ID || !same(url.searchParams.get('k'), String(env.OWNER_ID).trim())) return json(req, { ok: false, error: 'нет доступа' }, 403);
      if (!(await once(env, 'setup', 60e3))) return json(req, { ok: false, error: 'уже настроено, повторить можно через минуту' }, 429);
      const out = {};
      out.webhook = await api(env, 'setWebhook', { url: url.origin + '/tg', secret_token: await hookSecret(env.BOT_TOKEN), allowed_updates: ['message', 'callback_query'] });
      out.commands = await api(env, 'setMyCommands', { commands: [
        { command: 'start', description: 'Главное меню и ссылка на скринер' },
        { command: 'settings', description: 'Какие уведомления присылать' },
        { command: 'pause', description: 'Пауза на все уведомления' },
        { command: 'resume', description: 'Снять паузу' },
        { command: 'help', description: 'Как пользоваться' },
      ] });
      out.menu = await api(env, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Алерты', web_app: { url: APP_URL } } });
      out.desc = await api(env, 'setMyDescription', { description: 'mamkupiscreener — скринер для скальпинга криптофьючерсов: импульсы, пампы и дампы, прострелы, плотности, роботы. Нажмите «Старт», чтобы получить ссылку и настроить уведомления.' });
      out.short = await api(env, 'setMyShortDescription', { short_description: 'Скринер для скальпинга: ' + SITE });
      // Telegram ID владельца — не секрет, поэтому сюда может зайти и чужой: очередь сообщений не сбрасываем, подробности вебхука не показываем
      return json(req, { ok: !!(out.webhook && out.webhook.ok), version: VERSION, kv: !!env.KV, db: !!env.DB });
    }

    // Сообщения боту от Telegram
    if (url.pathname === '/tg' && req.method === 'POST') {
      if (!env.BOT_TOKEN || !same(req.headers.get('X-Telegram-Bot-Api-Secret-Token'), await hookSecret(env.BOT_TOKEN))) return new Response('forbidden', { status: 403 });
      let up; try { up = await req.json(); } catch { return new Response('ok'); }
      try { await onUpdate(env, up); } catch (e) { /* не роняем вебхук */ }
      return new Response('ok');
    }

    // Таблица лидеров по времени в скринере
    if (url.pathname === '/top') {
      if (!env.KV) return json(req, { ok: false, error: 'нет хранилища' });
      const { top } = await topSnap(env);
      return json(req, { ok: true, top });
    }

    // Публичный профиль пользователя (для просмотра из топа)
    if (url.pathname === '/pf') {
      if (!env.KV) return json(req, { ok: false, error: 'нет хранилища' });
      const q = String(url.searchParams.get('id') || ''), ids = (await topSnap(env)).ids, id = Object.hasOwn(ids, q) ? ids[q] : '';
      const raw = id && (await env.KV.get('xp:' + id));
      if (!raw) return json(req, { ok: false, error: 'не найден' }, 404);
      let v = {}; try { v = JSON.parse(raw); } catch {}
      if (v.pf) delete v.pf.un; // ник Telegram посторонним не отдаём (в старых записях он ещё есть)
      return json(req, { ok: true, id: q, s: v.s || 0, n: v.n || '', pf: v.pf || {}, gf: Array.isArray(v.gf) ? v.gf : [], own: id === String(env.OWNER_ID || '').trim() });
    }

    if (req.method !== 'POST') return json(req, { ok: false, error: 'method' }, 405);
    if (!env.BOT_TOKEN) return json(req, { ok: false, error: 'BOT_TOKEN не задан' }, 500);
    let data = await body(req, BODY[url.pathname] || 60000); if (data == null) return json(req, { ok: false, error: 'слишком большой запрос' }, 413);
    try { data = JSON.parse(data); } catch { data = null; }
    if (!data || typeof data !== 'object') return json(req, { ok: false, error: 'bad json' }, 400);
    if (!(await verify(data.auth, env.BOT_TOKEN))) return json(req, { ok: false, error: 'Подпись Telegram не сошлась' }, 401);
    const a = data.auth;
    { const no = await rate(req, env, 'api', 120, 'u' + a.id); if (no) return no; }

    // Синхронизация данных скринера между устройствами (сжатый снимок, хранится в D1)
    if (url.pathname === '/sync/info' || url.pathname === '/sync/get' || url.pathname === '/sync/put') {
      if (!(await dbInit(env))) return json(req, { ok: false, error: 'нет базы D1 (привязка DB)' });
      const uid = String(a.id);
      if (url.pathname === '/sync/put') {
        const d = String(data.data || ''); if (!d || d.length > 1_900_000) return json(req, { ok: false, error: 'слишком большой снимок' }, 413);
        // base — время снимка, поверх которого сохраняют. Другое устройство успело раньше — отвечаем «newer», и скринер сначала сливает его правки со своими
        const now = Date.now(), T = Object.fromEntries((await env.DB.prepare('SELECT uid,t FROM sy WHERE uid IN (?1,?1||\':d\')').bind(uid).all()).results.map((x) => [x.uid === uid ? 'm' : 'd', Number(x.t)]));
        if (data.base != null && T.m > Number(data.base)) return json(req, { ok: false, error: 'newer', t: T.m });
        // копии на случай, если что-то пропадёт: :d — не старше суток с лишним, :e — предыдущая. Меняем раз в 20 часов
        if (T.m && !(now - T.d < 20 * 36e5)) await env.DB.batch([env.DB.prepare("INSERT OR REPLACE INTO sy (uid,t,data) SELECT ?1||':e',t,data FROM sy WHERE uid=?1||':d'").bind(uid), env.DB.prepare("INSERT OR REPLACE INTO sy (uid,t,data) SELECT ?1||':d',?2,data FROM sy WHERE uid=?1").bind(uid, now)]);
        const t = Math.max(now, (T.m || 0) + 1);
        const w = await env.DB.prepare('INSERT INTO sy (uid,t,data) VALUES (?1,?2,?3) ON CONFLICT(uid) DO UPDATE SET t=?2,data=?3 WHERE sy.t<=?4').bind(uid, t, d, data.base != null ? Number(data.base) : t).run();
        if (!(w.meta && w.meta.changes)) return json(req, { ok: false, error: 'newer' });
        return json(req, { ok: true, t, size: d.length });
      }
      if (url.pathname === '/sync/get') {
        const r = await env.DB.prepare('SELECT t,data FROM sy WHERE uid=?').bind(uid + ({ 1: ':d', 2: ':e' }[data.old] || '')).first();
        return json(req, r ? { ok: true, ...r } : { ok: true, none: true });
      }
      const L = (await env.DB.prepare("SELECT uid,t,length(data) AS size FROM sy WHERE uid IN (?1,?1||':d',?1||':e')").bind(uid).all()).results, m = L.find((x) => x.uid === uid);
      return json(req, m ? { ok: true, t: m.t, size: m.size, old: [':d', ':e'].map((q) => (L.find((x) => x.uid === uid + q) || {}).t).filter(Boolean) } : { ok: true, none: true });
    }

    // Турнир призраков: общий рейтинг друзей
    if (url.pathname === '/gt/push' || url.pathname === '/gt/board') {
      if (!(await dbInit(env))) return json(req, { ok: false, error: 'нет базы D1 (привязка DB)' });
      if (url.pathname === '/gt/push') {
        const g = Array.isArray(data.g) ? data.g.slice(0, 12).map((x) => ({ id: String(x.id || '').slice(0, 12), n: String(x.n || '').slice(0, 24), ic: String(x.ic || '').slice(0, 4), c: +x.c || 0, w: +x.w || 0, pf: +x.pf || 0, s: +x.s || 0 })) : [];
        const n = (String(data.name || '') || [a.first_name, a.last_name].filter(Boolean).join(' ')).slice(0, 32);
        await env.DB.prepare('INSERT OR REPLACE INTO gb (uid,n,t,data) VALUES (?,?,?,?)').bind(String(a.id), n, Date.now(), JSON.stringify(g)).run();
        return json(req, { ok: true });
      }
      const { results } = await env.DB.prepare('SELECT uid,n,t,data FROM gb WHERE t>? ORDER BY t DESC LIMIT 300').bind(Date.now() - 3 * 864e5).all();
      const L = results || [], P = await pids(env, L.map((r) => r.uid));
      return json(req, { ok: true, me: await pid(env, a.id), board: L.map((r, i) => { let g = []; try { g = JSON.parse(r.data); } catch {} return { uid: P[i], n: r.n, t: r.t, g }; }) });
    }

    // монеты, по которым пользователь выключил алерты навсегда (из скринера): и сервер 24/7 по ним молчит. В p.mu.s хранится «до» = +10 лет
    if (url.pathname === '/cmute') {
      if (!(await spend(env, a.id))) return json(req, { ok: false, error: 'слишком много изменений за сутки' }, 429);
      const p = await getPrefs(env, a.id), n = Date.now(), FOR = n + 10 * 365 * 864e5, L = (Array.isArray(data.cm) ? data.cm : []).map((x) => String(x).toUpperCase()).filter((x) => /^[\p{L}\p{N}]{1,20}USDT$/u.test(x)).slice(0, 200);
      p.mu = p.mu || {}; p.mu.s = p.mu.s || {}; p.mu.k = p.mu.k || {};
      for (const x in p.mu.s) if (p.mu.s[x] > n + 5 * 365 * 864e5 && !L.includes(x)) delete p.mu.s[x];
      for (const x of L) p.mu.s[x] = FOR;
      await setPrefs(env, a.id, p);
      return json(req, { ok: true, n: L.length });
    }

    if (url.pathname === '/login') {
      await notifyOwnerOnce(env, a, 'site');
      return json(req, { ok: true });
    }

    // Время в скринере для уровней профиля (считает сервер, чтобы нельзя было накрутить)
    if (url.pathname === '/xp') {
      if (!env.KV) return json(req, { ok: false, error: 'нет хранилища' });
      const key = 'xp:' + a.id, now = Date.now();
      let v = { s: 0, lt: 0 };
      try { v = JSON.parse((await env.KV.get(key)) || '{}'); v.s = v.s || 0; v.lt = v.lt || 0; } catch {}
      let add = Math.max(0, Math.min(630, Number(data.add) || 0));
      if (v.lt) add = Math.min(add, Math.max(0, (now - v.lt) / 1000 + 5));
      const pf = data.pf && typeof data.pf === 'object' ? data.pf : null;
      // записей в KV 1000 в сутки на всех: время копится у пользователя и пишется раз в 2 минуты, а новая рамка или звание — сразу
      const P0 = v.pf || {}, look = pf && ['fr', 'ti', 'bn'].some((k) => (Number(pf[k]) || 0) !== (P0[k] || 0)), since = now - v.lt;
      const wr = (!v.lt || since >= 120e3 || (look && since >= 15e3)) && (await spend(env, a.id));
      if (!wr) add = 0;
      if (wr) {
        v.s = Math.round(v.s + add); v.lt = now;
        const n = [a.first_name, a.last_name].filter(Boolean).join(' ').slice(0, 40);
        v.n = n;
        if (pf) {
          const num = (x, m) => Math.max(0, Math.min(m, Math.round(Number(x) || 0)));
          const gfr = Number(pf.fr) > 100 && Array.isArray(v.gf) && v.gf.includes(Number(pf.fr)) ? Number(pf.fr) : num(pf.fr, 100);
          v.pf = { fr: gfr, ti: num(pf.ti, 100), bn: num(pf.bn, 100), ph: String(a.photo_url || '').slice(0, 300),
            ach: Array.isArray(pf.ach) ? pf.ach.slice(0, 60).map((x) => String(x).slice(0, 12)) : [], coins: num(pf.coins, 100000), streak: num(pf.streak, 10000),
            st: Object.fromEntries(['imp', 'pd', 'ps', 'rb', 'al', 'den'].map((k) => [k, num(pf.st && pf.st[k], 1e7)])) };
        }
        const P = v.pf || {};
        await env.KV.put(key, JSON.stringify(v), { metadata: { s: v.s, n, fr: P.fr || 0, ti: P.ti || 0, ph: (P.ph || '').slice(0, 300) } });
      }
      return json(req, { ok: true, add, pid: await pid(env, a.id), sec: v.s, gf: Array.isArray(v.gf) ? v.gf : [], own: String(a.id) === String(env.OWNER_ID || '').trim() });
    }

    if (url.pathname.startsWith('/game/')) return json(req, await gGame(env, url, data, a));
    if (url.pathname === '/notify') {
      if (!data.text) return json(req, { ok: false, error: 'нет текста' }, 400);
      // в алертах только кнопка скринера: ссылки на Binance и TradingView убираем и у вкладок со старой версией скринера
      if (data.kb && Array.isArray(data.kb.inline_keyboard)) { const rows = data.kb.inline_keyboard.map((r) => (Array.isArray(r) ? r.filter((b) => !(b && b.url && /binance\.com|tradingview\.com/i.test(b.url))) : [])).filter((r) => r.length); data.kb = rows.length ? { inline_keyboard: rows } : undefined; }
      const p = await getPrefs(env, a.id), k = data.kind;
      if (k !== 'test') {
        if (p.pause) return json(req, { ok: true, skipped: 'pause' });
        if (k && p[k] === 0) return json(req, { ok: true, skipped: k });
        if (p.quiet && isQuietNow()) return json(req, { ok: true, skipped: 'quiet' });
      }
      const sym = alSym(data.text, data.kb);
      if (k !== 'test' && isMuted(p, sym, k)) return json(req, { ok: true, skipped: 'muted' });
      // сервер 24/7 уже прислал такой же алерт по этой монете за последние 15 минут — второй из браузера не нужен
      // (по реальным алертам: «Перекос фандинга» BARD приходил дважды с разницей 3 секунды — от сервера и от скринера)
      if (sym && (k === 'fr' || k === 'imp' || k === 'pd')) { try { const ks = k === 'fr' ? ['fr'] : ['imp', 'pd'], dup = await env.DB.prepare(`SELECT t FROM al WHERE uid=? AND kind IN (${ks.map(() => '?').join(',')}) AND text LIKE '🛰%' AND ${cLike} AND t>? LIMIT 1`).bind(String(a.id), ...ks, ...cArgs(sym), Date.now() - 15 * 6e4).first(); if (dup) return json(req, { ok: true, skipped: 'server' }); } catch {} }
      if (k !== 'test' && await alDevDup(env, a.id, k, data.text)) return json(req, { ok: true, skipped: 'dup' });
      if (k !== 'test') await alSave(env, a.id, k, data.text, data.kb);
      if (k !== 'test') data.kb = muteKb(data.kb, sym, k);
      let r = null;
      if (data.img) { try { r = await sendPhoto(env, a.id, data.img, data.cap || data.text, data.kb); } catch (e) { r = null; } }
      if (!r || !r.ok) r = await send(env, a.id, data.text, data.kb);
      return json(req, { ok: !!r.ok, error: r.ok ? undefined : r.description });
    }

    return json(req, { ok: false, error: 'not found' }, 404);
}
