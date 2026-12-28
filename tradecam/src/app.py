# -*- coding: utf-8 -*-
"""TradeCam — сам записывает твои сделки в терминале и монтирует вертикальные видео. Интерфейс — HTML (pywebview)."""
import os, sys, json, time, threading, contextlib, subprocess, base64, io, mimetypes, urllib.parse, http.server, socketserver, re, glob

if '--pick' in sys.argv:
    import pick; pick.main(); sys.exit(0)

import engine as E
E.set_dpi_aware()

# ---------------------------------------------------------------- локальный сервер для плеера (с перемоткой)
class Media(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        q = urllib.parse.urlparse(self.path); p = urllib.parse.parse_qs(q.query).get('p', [''])[0]
        p = os.path.abspath(p)
        allowed = [os.path.abspath(api._eng.cfg['out_dir']), os.path.abspath(E.APPDIR)]
        if q.path != '/f' or not any(p.startswith(a) for a in allowed) or not os.path.isfile(p) or not p.lower().endswith(('.mp4', '.jpg', '.png')):
            self.send_response(404); self.end_headers(); return
        size = os.path.getsize(p); rng = self.headers.get('Range'); a, b = 0, size - 1
        if rng and rng.startswith('bytes='):
            s, e = rng[6:].split('-')[:2]; a = int(s or 0); b = int(e) if e else size - 1
            self.send_response(206); self.send_header('Content-Range', 'bytes %d-%d/%d' % (a, b, size))
        else:
            self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(p)[0] or 'application/octet-stream')
        self.send_header('Accept-Ranges', 'bytes'); self.send_header('Content-Length', str(b - a + 1)); self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        try:
            with open(p, 'rb') as f:
                f.seek(a); left = b - a + 1
                while left > 0:
                    chunk = f.read(min(1 << 20, left))
                    if not chunk: break
                    self.wfile.write(chunk); left -= len(chunk)
        except Exception:
            pass

class TS(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True

# ---------------------------------------------------------------- API для интерфейса
UPD_URL = 'https://mamkupiscreener.github.io/mamkupiscreener/tradecam/version.json'

def _du(p):
    t = 0
    if os.path.isfile(p): return os.path.getsize(p)
    for r, d, f in os.walk(p):
        for x in f:
            try: t += os.path.getsize(os.path.join(r, x))
            except Exception: pass
    return t

class Api:
    def __init__(self):
        self._eng = E.Engine(); self._win = None; self._port = 0; self._dl = None; self._ex = {}

    def _exists(self, p):
        """Есть ли файл видео. Интерфейс спрашивает раз в секунду про все сделки сразу — диск проверяем не чаще раза в 10 секунд."""
        t, v = self._ex.get(p, (0, False)); now = time.time()
        if now - t > 10: v = os.path.exists(p); self._ex[p] = (now, v)
        return v

    # --- состояние
    def state(self):
        e = self._eng; now = time.time()
        live = {}
        for wid, r in list(e.live.items()):
            live[wid] = dict(r)
        st = {wid: {'open': s.open, 'trade': s.trade} for wid, s in list(e.state.items())}; recs = list(e.recs.items())
        return {'running': e.running, 'status': e.status, 'events': e.events[:40], 'live': live, 'ws_state': st,
                'queue': len(e.queue), 'rendering': e.rendering, 'ffmpeg': bool(E.ffmpeg_path()), 'dl': self._dl, 'port': self._port,
                'recs': [{'i': i, 'alive': r.alive(), 'err': r.err, 'segs': len(r.segments()), 'mode': r.mode, 'how': E.MODES[r.mode], 'enc': r.enc,
                          'w': r.reg[2], 'h': r.reg[3], 'mw': r.mon['width'], 'mh': r.mon['height']} for i, r in recs],
                'encoder': recs[0][1].enc if recs else '', 'now': now,
                'ws': [[w['id'], w.get('grid') or 1, w.get('repick') or ''] for w in e.cfg['workspaces']]}      # программа сама меняет это на ходу — интерфейс должен увидеть

    def trades(self):
        out = []
        for t in list(self._eng.trades):
            o = {k: v for k, v in t.items() if k not in ('err',)}
            o['err'] = t.get('err', '')[:200] if t.get('err') else ''
            o['exists'] = bool(t.get('video') and self._exists(t['video']))
            out.append(o)
        return out

    def get_cfg(self):
        return self._eng.cfg

    def set_cfg(self, part):
        c = self._eng.cfg; restart = any(k in part for k in ('monitors', 'fps', 'grab', 'encoder', 'gdi_cursor'))
        c.update(part); E.save_cfg(c)
        if 'encoder' in part or 'grab' in part: E._enc_cache = None; E._good_mode.clear()
        if restart and self._eng.running: self._eng.restart()
        return True

    def monitors(self):
        out = []
        for m in E.monitors():
            try:
                im = E.grab([m['left'], m['top'], m['width'], m['height']]); im.thumbnail((360, 200))
                b = io.BytesIO(); im.save(b, 'JPEG', quality=70); m['img'] = 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
            except Exception:
                m['img'] = ''
            out.append(m)
        return out

    # --- запись
    def start(self):
        ok = self._eng.start(); return {'ok': ok, 'status': self._eng.status}

    def stop(self):
        self._eng.stop(); return True

    def clip(self, wid, sec):
        return self._eng.manual_clip(wid, int(sec))

    # --- стаканы
    def _pick(self, mon_i, hint):
        m = next((x for x in E.monitors() if x['i'] == int(mon_i)), None)
        if not m: return None
        outp = os.path.join(E.APPDIR, 'pick_%d.json' % int(time.time() * 1000))
        args = [sys.executable] + ([] if getattr(sys, 'frozen', False) else [os.path.abspath(__file__)]) + \
               ['--pick', str(m['left']), str(m['top']), str(m['width']), str(m['height']), hint, outp]
        try:
            self._win.minimize()
        except Exception:
            pass
        time.sleep(0.35)
        subprocess.run(args, creationflags=E.CREATE_NO_WINDOW); v = None; self._shot = None; self._exe = ('', 0); self._full = False
        try:
            with open(outp, encoding='utf-8') as f: v = json.load(f)
            os.remove(outp)
            if v:      # пока наше окно свёрнуто: что под выделенным местом на самом деле
                time.sleep(0.2); self._shot = E.grab(v); self._exe = E.win_at(v[0] + v[2] / 2, v[1] + v[3] / 2); self._full = E.owners(v)[0][1] >= .85
        except Exception as e:
            E.log('pick', e)
        try:
            self._win.restore()
        except Exception:
            pass
        return v

    @contextlib.contextmanager
    def _aside(self, *rects):
        """Если окно TradeCam закрывает терминал — убираем его на время снимка, иначе прочитаем сами себя."""
        hid = False
        try:
            hid = any(r and E.covered(r) for r in rects)
            if hid: self._win.minimize(); time.sleep(0.45)
        except Exception as e:
            E.log('aside', e)
        try:
            yield
        finally:
            if hid:
                try: self._win.restore()
                except Exception: pass

    def ws_grid(self, wid, n=0):
        """Сколько стаканов в ряд в области видео. 0 — найти самому. → число"""
        w = next((x for x in self._eng.cfg['workspaces'] if x['id'] == wid), None)
        if not w or not w.get('crop'): return 1
        n = int(n); w['auto'] = int(not n)      # поправили руками — сами больше не пересчитываем
        if not n:
            with self._aside(w['crop']): n = E.find_grid(E.grab(w['crop']))
        w['bases'] = {}; self.ws_set(wid, 'grid', max(1, min(30, n))); return w['grid']

    def ws_add(self, mon_i):
        c = self._eng.cfg; wid = 'w%d' % int(time.time() * 1000)
        c['workspaces'].append({'id': wid, 'name': 'Стакан %d' % (len(c['workspaces']) + 1), 'mon': int(mon_i)})
        if int(mon_i) not in c['monitors']: c['monitors'].append(int(mon_i))
        E.save_cfg(c); self._eng.sync(); return wid

    def ws_set(self, wid, key, val):
        c = self._eng.cfg; w = next((x for x in c['workspaces'] if x['id'] == wid), None)
        if not w: return False
        w[key] = val; E.save_cfg(c); self._eng.sync(); return True

    HINTS = {'crop': 'Выделите всё, что должно попасть в видео: график, стакан и ленту этой монеты',
             'pos': 'Выделите ТОЛЬКО размер ПОЗИЦИИ — одну цифру внизу стакана, без цены и PnL',
             'price': 'Выделите поле с ТЕКУЩЕЙ ЦЕНОЙ монеты', 'pnlp': 'Выделите поле с PnL в процентах (необязательно)',
             'pnlu': 'Выделите поле с PnL в долларах (необязательно)', 'coin': 'Выделите название монеты, например EVAAUSDT (необязательно)'}

    def ws_pick(self, wid, key):
        w = next((x for x in self._eng.cfg['workspaces'] if x['id'] == wid), None)
        if not w: return None
        r = self._pick(w['mon'], self.HINTS.get(key, 'Выделите область'))
        if r:
            if key == 'pos': w['base'] = w['base_pic'] = ''; w['bases'] = {}; w['exe'], w['hwnd'] = self._exe if self._exe[0] not in ('explorer.exe', E.OWN) else ('', 0); w.pop('repick', None)      # поле другое — старое «пустое» к нему не относится
            if key == 'crop':
                w['bases'] = {}; w.pop('grid', None); w.pop('repick', None); self._eng.seen.pop(wid, None); n = E.find_grid(self._shot) if self._shot and self._full else 1
                if n > 1: w['grid'] = n; w['auto'] = 1      # не нашли — может, терминал чем-то прикрыт: поищем ещё раз, когда пойдёт запись
            self.ws_set(wid, key, r)
        return r

    def ws_del(self, wid):
        c = self._eng.cfg; c['workspaces'] = [x for x in c['workspaces'] if x['id'] != wid]; E.save_cfg(c); self._eng.sync(); return True

    def ws_test(self, wid):
        w = next((x for x in self._eng.cfg['workspaces'] if x['id'] == wid), None)
        if not w: return None
        r = {}; row = int(w.get('grid') or 1) > 1
        with self._aside(w.get('crop'), w.get('pos')):
            try:
                r = self._eng.read_ws(w)
                if row: r['row'] = ['закрыто другим окном' if v.get('pos') and v.get('exe') and E.foreign(v) else self._eng.read_ws(v, ('pos',)).get('pos_t', '') for v in E.split(w)]
            except Exception as e:
                r = {'err': str(e)}
            if w.get('crop'):
                try:
                    im = E.grab(w['crop']); im.thumbnail((1100, 420) if row else (300, 420)); b = io.BytesIO(); im.save(b, 'JPEG', quality=75)
                    r['img'] = 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
                except Exception:
                    pass
        return r

    def ws_base(self, wid):
        w = next((x for x in self._eng.cfg['workspaces'] if x['id'] == wid), None)
        if not w or not w.get('pos'): return ''
        try:
            with self._aside(w['pos']):
                for v in E.split(w): t = self._eng.remember_empty(v)
        except Exception as e:
            return 'ошибка: ' + str(e)
        self._eng.sync(); return t

    def not_trade(self):
        with self._aside(*[s.ws.get('pos') for s in list(self._eng.state.values()) if s.open]):
            return self._eng.not_trade()

    # --- сделки
    def open_file(self, p):
        if p and os.path.exists(p): os.startfile(p)
        return True

    def open_folder(self, p=None):
        d = os.path.dirname(p) if p and os.path.exists(p) else self._eng.cfg['out_dir']
        os.makedirs(d, exist_ok=True)
        if p and os.path.exists(p): subprocess.Popen(['explorer', '/select,', os.path.normpath(p)])
        else: os.startfile(d)
        return True

    def trade_del(self, tid, files=True):
        e = self._eng; t = e.get(tid)
        if not t: return False
        if files:
            for k in ('video', 'thumb'):
                try:
                    self._ex.pop(t.get(k), None)
                    if t.get(k) and os.path.exists(t[k]): os.remove(t[k])
                except Exception:
                    pass
        with e.lock:
            e.trades = [x for x in e.trades if x['id'] != tid]; E.save_trades(e.trades)
        return True

    def trade_set(self, tid, key, val):
        t = self._eng.get(tid)
        if not t: return False
        t[key] = val
        with self._eng.lock: E.save_trades(self._eng.trades)
        return True

    def rerender(self, tid):
        t = self._eng.get(tid)
        if not t: return False
        self._ex.pop(t.get('video'), None); t['status'] = 'queued'; self._eng.queue.append(tid); return True

    def pick_logo(self):
        import webview
        r = self._win.create_file_dialog(webview.OPEN_DIALOG, file_types=('Картинки (*.png;*.jpg;*.jpeg)',))
        if r: self.set_cfg({'logo': r[0]}); return r[0]
        return ''

    def pick_dir(self):
        import webview
        r = self._win.create_file_dialog(webview.FOLDER_DIALOG)
        if r: self.set_cfg({'out_dir': r[0]}); return r[0]
        return ''

    # --- версия, обновления, удаление старых версий
    def version(self):
        return {'v': E.VERSION, 'dir': os.path.dirname(E.BASE) if os.path.basename(E.BASE) == 'app' else E.BASE}

    def check_update(self):
        import urllib.request
        try:
            with urllib.request.urlopen(urllib.request.Request(UPD_URL + '?t=%d' % time.time(), headers={'User-Agent': 'TradeCam'}), timeout=15) as r:
                d = json.loads(r.read().decode('utf-8'))
        except Exception as e:
            return {'err': 'не удалось проверить: %s' % e}
        vt = lambda v: tuple(int(x) for x in str(v).split('.') if x.isdigit())
        d['newer'] = vt(d.get('v', '0')) > vt(E.VERSION); d['cur'] = E.VERSION
        return d

    def do_update(self, url):
        import urllib.request, tempfile
        if self._dl and self._dl.get('busy'): return True
        self._dl = {'busy': 1, 'p': 0, 'what': 'update'}
        def run():
            try:
                dst = os.path.join(tempfile.gettempdir(), 'TradeCam-update.exe')
                with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'TradeCam'}), timeout=60) as r, open(dst, 'wb') as f:
                    total = int(r.headers.get('Content-Length') or 0); got = 0
                    while True:
                        b = r.read(1 << 20)
                        if not b: break
                        f.write(b); got += len(b)
                        if total: self._dl['p'] = got / total
                self._dl = {'ok': 1, 'what': 'update'}
                self._eng.stop()
                subprocess.Popen([dst, '/S'], creationflags=0x00000008)   # установщик сам закроет старую версию и откроет новую
                time.sleep(1); os._exit(0)
            except Exception as e:
                self._dl = {'err': str(e), 'what': 'update'}
        threading.Thread(target=run, daemon=True).start(); return True

    def old_list(self):
        """Что осталось от старых версий: архив со start.bat и его .venv, старые установщики, лишний ffmpeg, буфер."""
        import tempfile
        out = []; home = os.path.expanduser('~'); me = os.path.abspath(E.BASE)
        def add(k, n, p, d):
            if os.path.exists(p):
                out.append({'k': k, 'n': n, 'p': p, 'd': d, 'size': _du(p)})
        roots = [os.path.join(home, x) for x in ('Downloads', 'Загрузки', 'Desktop', 'Рабочий стол', 'Documents')] + list(self._eng.cfg.get('src_dirs', []))
        seen = set()
        for r in roots:
            if not os.path.isdir(r): continue
            cand = [r] if os.path.exists(os.path.join(r, 'start.bat')) else []
            try:
                for x in os.listdir(r):
                    q = os.path.join(r, x)
                    if os.path.isdir(q) and x.lower().startswith('tradecam') and os.path.exists(os.path.join(q, 'start.bat')): cand.append(q)
                    if os.path.isdir(q):
                        q2 = os.path.join(q, 'tradecam')
                        if os.path.exists(os.path.join(q2, 'start.bat')): cand.append(q2)
                    if os.path.isfile(q) and re.match(r'(?i)tradecam.*\.(zip|exe)$', x) and 'update' not in x.lower():
                        add('f:' + q, 'Старый установщик / архив', q, x)
            except Exception:
                pass
            for c in cand:
                c = os.path.abspath(c)
                if c in seen or c == me or os.path.abspath(os.path.join(c, 'app')) == me: continue
                seen.add(c); add('d:' + c, 'Старая версия (запуск через start.bat)', c, c)
        bundled = os.path.join(os.path.dirname(E.BASE), 'ffmpeg', 'ffmpeg.exe')
        if os.path.exists(bundled) and os.path.exists(os.path.join(E.APPDIR, 'ffmpeg')):
            add('ff', 'Лишняя копия ffmpeg', os.path.join(E.APPDIR, 'ffmpeg'), 'уже есть в папке программы')
        if not self._eng.running: add('buf', 'Остатки буфера записи', os.path.join(E.APPDIR, 'buffer'), 'временные куски видео')
        add('upd', 'Скачанное обновление', os.path.join(tempfile.gettempdir(), 'TradeCam-update.exe'), 'уже установлено')
        for f in glob.glob(os.path.join(E.APPDIR, '*.log.old')) + glob.glob(os.path.join(E.APPDIR, 'concat_*.txt')) + glob.glob(os.path.join(E.APPDIR, 'panels_*.png')):
            add('f:' + f, 'Временный файл', f, os.path.basename(f))
        return [o for o in out if o['size'] > 0]

    def old_clean(self, keys):
        import shutil
        done = 0
        for o in self.old_list():
            if o['k'] not in keys: continue
            try:
                if os.path.isdir(o['p']): shutil.rmtree(o['p'], ignore_errors=True)
                else: os.remove(o['p'])
                done += o['size']
            except Exception as e:
                E.log('clean', o['p'], e)
        return done

    def get_ffmpeg(self):
        if self._dl and self._dl.get('busy'): return True
        self._dl = {'busy': 1, 'p': 0}
        def run():
            try:
                E.download_ffmpeg(lambda p: self._dl.update(p=p)); self._dl = {'ok': 1}
            except Exception as e:
                self._dl = {'err': str(e)}
        threading.Thread(target=run, daemon=True).start(); return True

TITLE = 'TradeCam · mamkupiscreener'
_mutex = None
def already_running():
    """Вторая копия писала бы тот же экран второй раз. Если программа уже открыта — показываем её окно."""
    global _mutex
    if os.name != 'nt':
        return False
    try:
        import ctypes
        from ctypes import wintypes as w
        k = ctypes.WinDLL('kernel32', use_last_error=True); u = ctypes.WinDLL('user32')
        k.CreateMutexW.restype = w.HANDLE; k.CreateMutexW.argtypes = [ctypes.c_void_p, w.BOOL, w.LPCWSTR]
        u.FindWindowW.restype = w.HWND; u.FindWindowW.argtypes = [w.LPCWSTR, w.LPCWSTR]
        u.ShowWindow.argtypes = [w.HWND, ctypes.c_int]; u.SetForegroundWindow.argtypes = [w.HWND]
        ctypes.set_last_error(0); _mutex = k.CreateMutexW(None, False, 'Local\\TradeCam_mamkupiscreener')
        if ctypes.get_last_error() != 183:      # ERROR_ALREADY_EXISTS
            return False
        for _ in range(16):      # первая копия могла ещё не успеть показать окно
            h = u.FindWindowW(None, TITLE)
            if h:
                u.ShowWindow(h, 9); u.SetForegroundWindow(h); return True
            time.sleep(0.25)
        return False      # окна нет — первая копия зависла: лучше открыться, чем молча не запуститься
    except Exception as e:
        E.log('mutex', e); return False

def main():
    global api
    if already_running():
        return
    import webview
    api = Api()
    srv = TS(('127.0.0.1', 0), Media); api._port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    ui = os.path.join(E.BASE, 'ui', 'index.html')
    if not os.path.exists(ui) and hasattr(sys, '_MEIPASS'):
        ui = os.path.join(sys._MEIPASS, 'ui', 'index.html')
    api._win = webview.create_window(TITLE, ui, js_api=api, width=1440, height=900, min_size=(1100, 700), background_color='#0d0c0a')
    try:
        with open(os.path.join(E.APPDIR, 'app.pid'), 'w') as f: f.write(str(os.getpid()))
    except Exception:
        pass
    # окно свёрнуто — интерфейс замирает: не опрашивает программу и не крутит видео
    def hide(v):
        try: api._win.evaluate_js('window.setHidden&&setHidden(%s)' % v)
        except Exception as e: E.log('hide', e)
    api._win.events.minimized += lambda: hide('true')
    api._win.events.restored += lambda: hide('false')
    c = api._eng.cfg
    if not getattr(sys, 'frozen', False) and os.path.exists(os.path.join(E.BASE, 'start.bat')):
        c.setdefault('src_dirs', [])
        if E.BASE not in c['src_dirs']: c['src_dirs'].append(E.BASE); E.save_cfg(c)
    def boot():
        time.sleep(1.5)
        if not E.ffmpeg_path():          # первый запуск — сами скачиваем видеодвижок
            api.get_ffmpeg()
            while api._dl and api._dl.get('busy'): time.sleep(1)
        if api._eng.cfg.get('autostart') and api._eng.cfg['workspaces'] and E.ffmpeg_path():
            api._eng.start()
    threading.Thread(target=boot, daemon=True).start()
    webview.start(debug=False)
    api._eng.stop()

if __name__ == '__main__':
    main()
