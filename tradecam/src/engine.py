# -*- coding: utf-8 -*-
"""TradeCam — движок: запись экрана кольцевым буфером, распознавание сделок с экрана, монтаж вертикального видео."""
import os, sys, json, time, re, shutil, threading, subprocess, glob, math, datetime, base64, io, zipfile, urllib.request

VERSION = '1.0.5'
IS_WIN = os.name == 'nt'
APPDIR = os.path.join(os.environ.get('APPDATA', os.path.expanduser('~')), 'TradeCam')
os.makedirs(APPDIR, exist_ok=True)
CFG_PATH = os.path.join(APPDIR, 'settings.json')
TRADES_PATH = os.path.join(APPDIR, 'trades.json')
BASE = os.path.dirname(os.path.abspath(sys.executable if getattr(sys, 'frozen', False) else __file__))
CREATE_NO_WINDOW = 0x08000000 if IS_WIN else 0

def log(*a):
    try:
        with open(os.path.join(APPDIR, 'tradecam.log'), 'a', encoding='utf-8') as f:
            f.write(time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a) + '\n')
    except Exception:
        pass

# ---------------------------------------------------------------- настройки
DEFAULTS = {
    'monitors': [],            # номера мониторов (как в mss: 1, 2, ...)
    'fps': 30,
    'grab': 'ddagrab',         # ddagrab (GPU, без мерцания курсора) | gdigrab. Старый ключ 'capture' больше не читается
    'gdi_cursor': 0,           # курсор в обычном захвате (из-за него мигает курсор)
    'encoder': 'auto',         # auto | h264_nvenc | h264_qsv | h264_amf | libx264
    'keep_sec': 240,           # сколько секунд держать запись, пока нет сделки
    'pre_sec': 6, 'post_sec': 4,
    'speed': 'auto',           # auto | 1 | 1.5 | 2 | 3
    'max_len': 60,             # авто-ускорение: итоговое видео не длиннее, сек
    'out_dir': os.path.join(os.path.expanduser('~'), 'Videos', 'TradeCam'),
    'logo': '', 'brand': 'mamkupiscreener',
    'workspaces': [],          # стаканы: {id,name,mon,crop:[x,y,w,h],pos:[..],price:[..],pnlp:[..],pnlu:[..],coin:[..],base:''}
    'min_trade_sec': 1.0,
    'autostart': True,
}

def load_cfg():
    c = dict(DEFAULTS)
    try:
        with open(CFG_PATH, encoding='utf-8') as f:
            c.update(json.load(f))
    except Exception:
        pass
    for k in ('capture', 'cap_v2', 'cap_v3'):
        c.pop(k, None)
    return c

def save_cfg(c):
    tmp = CFG_PATH + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(c, f, ensure_ascii=False, indent=1)
    os.replace(tmp, CFG_PATH)

def load_trades():
    try:
        with open(TRADES_PATH, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return []

def save_trades(t):
    tmp = TRADES_PATH + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(t, f, ensure_ascii=False, indent=1)
    os.replace(tmp, TRADES_PATH)

# ---------------------------------------------------------------- ffmpeg
def ffmpeg_path():
    for p in [os.path.join(BASE, 'ffmpeg', 'ffmpeg.exe'), os.path.join(os.path.dirname(BASE), 'ffmpeg', 'ffmpeg.exe'),
              os.path.join(APPDIR, 'ffmpeg', 'ffmpeg.exe'), os.path.join(BASE, 'ffmpeg.exe')]:
        if os.path.exists(p):
            return p
    return shutil.which('ffmpeg')

FFMPEG_URLS = ['https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
               'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip']

def download_ffmpeg(progress=None):
    """Скачивает ffmpeg (сборка gyan.dev) в папку программы в %APPDATA%."""
    dst = os.path.join(APPDIR, 'ffmpeg'); os.makedirs(dst, exist_ok=True)
    zpath = os.path.join(APPDIR, 'ffmpeg.zip')
    err = None
    for url in FFMPEG_URLS:
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'TradeCam'})
            with urllib.request.urlopen(req, timeout=60) as r, open(zpath, 'wb') as f:
                total = int(r.headers.get('Content-Length') or 0); got = 0
                while True:
                    b = r.read(1 << 20)
                    if not b: break
                    f.write(b); got += len(b)
                    if progress and total: progress(got / total)
            zipfile.ZipFile(zpath).close(); err = None; break
        except Exception as e:
            err = e; log('ffmpeg download', url, e)
    if err:
        raise err
    with zipfile.ZipFile(zpath) as z:
        for n in z.namelist():
            if n.endswith('/bin/ffmpeg.exe') or n.endswith('/bin/ffprobe.exe'):
                with z.open(n) as s, open(os.path.join(dst, os.path.basename(n)), 'wb') as o:
                    shutil.copyfileobj(s, o)
    os.remove(zpath)
    return ffmpeg_path()

_enc_cache = None
def pick_encoder(cfg):
    """Аппаратный кодек, если есть (NVIDIA / Intel / AMD), иначе libx264."""
    global _enc_cache
    if cfg.get('encoder', 'auto') != 'auto':
        return cfg['encoder']
    if _enc_cache:
        return _enc_cache
    ff = ffmpeg_path()
    for enc in ['h264_nvenc', 'h264_qsv', 'h264_amf']:
        try:
            r = subprocess.run([ff, '-hide_banner', '-f', 'lavfi', '-i', 'color=c=black:s=256x256:d=0.2', '-c:v', enc, '-f', 'null', '-'],
                               capture_output=True, timeout=20, creationflags=CREATE_NO_WINDOW)
            if r.returncode == 0:
                _enc_cache = enc; return enc
        except Exception:
            pass
    _enc_cache = 'libx264'
    return _enc_cache

def enc_args(enc, fast=True, q=23):
    if enc == 'h264_nvenc':
        return ['-c:v', 'h264_nvenc', '-preset', 'p2' if fast else 'p5', '-rc', 'vbr', '-cq', str(q), '-b:v', '0']
    if enc == 'h264_qsv':
        return ['-c:v', 'h264_qsv', '-global_quality', str(q)]
    if enc == 'h264_amf':
        return ['-c:v', 'h264_amf', '-quality', 'speed' if fast else 'quality', '-rc', 'cqp', '-qp_i', str(q), '-qp_p', str(q)]
    return ['-c:v', 'libx264', '-preset', 'ultrafast' if fast else 'veryfast', '-crf', str(q)]

# ---------------------------------------------------------------- мониторы, снимки, распознавание текста
def set_dpi_aware():
    if IS_WIN:
        try:
            import ctypes; ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except Exception:
            try:
                import ctypes; ctypes.windll.user32.SetProcessDPIAware()
            except Exception:
                pass

def monitors():
    import mss
    with mss.mss() as s:
        return [{'i': i, 'left': m['left'], 'top': m['top'], 'width': m['width'], 'height': m['height']}
                for i, m in enumerate(s.monitors) if i > 0]

_tl = threading.local()
def _mss():
    """Один захватчик на поток. Флаг CAPTUREBLT выключен: именно из-за него Windows прячет и показывает курсор
    при каждом снимке экрана — курсор мигал, а окна дёргались при перетаскивании."""
    s = getattr(_tl, 's', None)
    if s is None:
        import mss
        try:
            import mss.windows.gdi as g; g.CAPTUREBLT = 0
        except Exception:
            try:
                import mss.windows as g; g.CAPTUREBLT = 0
            except Exception:
                pass
        s = _tl.s = mss.mss()
    return s

def grab(rect):
    """rect = [x, y, w, h] в координатах рабочего стола → PIL.Image"""
    from PIL import Image
    x, y, w, h = [int(v) for v in rect]
    im = _mss().grab({'left': x, 'top': y, 'width': max(1, w), 'height': max(1, h)})
    return Image.frombytes('RGB', im.size, im.bgra, 'raw', 'BGRX')

def dda_map(mons):
    """Какой номер выхода видеокарты (ddagrab output_idx) у какого монитора: снимаем по кадру с каждого выхода
    и сравниваем с картинкой монитора. Заодно проверяем, что GPU-захват вообще работает. → ({mon_i: idx}, ошибка)"""
    from PIL import Image, ImageChops, ImageStat
    import tempfile
    ff = ffmpeg_path(); res = {}; err = ''; ok_idx = []
    shots = {}
    for m in mons:
        try: shots[m['i']] = grab([m['left'], m['top'], m['width'], m['height']]).resize((96, 54)).convert('L')
        except Exception: pass
    for idx in range(max(len(mons), 1) + 1):
        out = os.path.join(tempfile.gettempdir(), 'tc_dda_%d.png' % idx)
        try:
            if os.path.exists(out): os.remove(out)
            r = subprocess.run([ff, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
                                'ddagrab=output_idx=%d:framerate=5,hwdownload,format=bgra' % idx, '-frames:v', '1', out],
                               capture_output=True, timeout=12, creationflags=CREATE_NO_WINDOW)
            if not os.path.exists(out):
                if idx == 0: err = (r.stderr or b'').decode('utf-8', 'ignore').strip()[-300:] or 'нет кадра'
                break
            im = Image.open(out); sz = im.size; th = im.convert('L').resize((96, 54))
            best, bd = None, 1e9
            for m in mons:
                if (m['width'], m['height']) != sz or m['i'] not in shots: continue
                d = ImageStat.Stat(ImageChops.difference(th, shots[m['i']])).mean[0]
                if d < bd: best, bd = m['i'], d
            ok_idx.append(idx)
            if best is not None and best not in res: res[best] = idx
        except Exception as e:
            if idx == 0: err = str(e)
            break
    # кто не опознался по картинке — получает свободный выход видеокарты по порядку
    free = [i for i in ok_idx if i not in res.values()]
    for m in sorted(mons, key=lambda m: m['i']):
        if m['i'] not in res and free: res[m['i']] = free.pop(0)
    log('dda_map', res, err)
    return res, err

_ocr_engine = None
def ocr(img):
    """Встроенное распознавание текста Windows 10/11 (Windows.Media.Ocr)."""
    global _ocr_engine
    import asyncio
    from PIL import Image, ImageOps
    from winsdk.windows.media.ocr import OcrEngine
    from winsdk.windows.graphics.imaging import SoftwareBitmap, BitmapPixelFormat, BitmapAlphaMode
    from winsdk.windows.storage.streams import DataWriter
    if _ocr_engine is None:
        _ocr_engine = OcrEngine.try_create_from_user_profile_languages()
    # мелкий текст терминала: увеличиваем и делаем контрастнее
    k = 3 if img.height < 40 else 2
    im = img.resize((img.width * k, img.height * k), Image.LANCZOS)
    g = ImageOps.grayscale(im)
    if sum(g.resize((1, 1)).getdata()) < 128:      # тёмная тема — инвертируем
        g = ImageOps.invert(g)
    im = ImageOps.autocontrast(g).convert('RGBA')
    w, h = im.size
    raw = im.tobytes('raw', 'BGRA'); dw = DataWriter()
    for v in (raw, bytearray(raw), memoryview(raw), list(raw)):   # разные сборки winsdk принимают разный тип буфера
        try:
            dw.write_bytes(v); break
        except TypeError:
            continue
    bmp = SoftwareBitmap.create_copy_from_buffer(dw.detach_buffer(), BitmapPixelFormat.BGRA8, w, h, BitmapAlphaMode.PREMULTIPLIED)
    async def run():
        r = await _ocr_engine.recognize_async(bmp)
        return ' '.join(l.text for l in r.lines)
    return asyncio.run(run())

NUM_RE = re.compile(r"[-−–]?\s?\d[\d\s'’.,]*\d|[-−–]?\d")
def parse_num(s):
    """'−505,61' → -505.61 ; '2,409' → 2.409 ; '1 234,5' → 1234.5 ; '12.5K' → 12500"""
    if not s:
        return None
    s = s.replace('O', '0').replace('o', '0') if re.search(r'\d', s) else s
    m = NUM_RE.search(s)
    if not m:
        return None
    t = m.group(0)
    neg = t.strip()[0] in '-−–'
    t = re.sub(r"[\s'’−–-]", '', t)
    if t.count(',') and t.count('.'):
        t = t.replace(',', '') if t.rfind('.') > t.rfind(',') else t.replace('.', '').replace(',', '.')
    elif t.count(',') == 1:
        t = t.replace(',', '.')
    elif t.count(',') > 1:
        t = t.replace(',', '')
    elif t.count('.') > 1:
        t = t.replace('.', '')
    try:
        v = float(t)
    except ValueError:
        return None
    rest = s[m.end():m.end() + 2].strip().upper()
    if rest.startswith('K') or rest.startswith('К'): v *= 1e3
    elif rest.startswith('M') or rest.startswith('М'): v *= 1e6
    return -v if neg else v

COIN_RE = re.compile(r'\b([A-Z0-9]{2,15}?)(USDT|USDC|USD|BUSD|PERP)\b')
def parse_coin(s):
    m = COIN_RE.search((s or '').upper().replace(' ', ''))
    return (m.group(1) + m.group(2)) if m else ''

# ---------------------------------------------------------------- запись экрана кольцевым буфером
class MonRec:
    """Один процесс ffmpeg на монитор: пишет куски по 2 секунды, мы помним их время."""
    SEG = 2
    def __init__(self, mon, cfg, root):
        self.mon, self.cfg = mon, cfg
        self.dir = os.path.join(root, 'buf_%d' % mon['i']); os.makedirs(self.dir, exist_ok=True)
        for f in glob.glob(os.path.join(self.dir, '*')):
            try: os.remove(f)
            except Exception: pass
        self.p = None; self.t0 = 0; self.err = ''; self.dda_bad = False; self.mode = ''; self.dda_idx = mon['i'] - 1
    def start(self):
        ff = ffmpeg_path(); m = self.mon; fps = int(self.cfg.get('fps', 30))
        enc = pick_encoder(self.cfg)
        self.mode = 'gdigrab' if (self.dda_bad or self.cfg.get('grab') != 'ddagrab') else 'ddagrab'
        if self.mode == 'ddagrab':
            inp = ['-f', 'lavfi', '-i', 'ddagrab=output_idx=%d:framerate=%d,hwdownload,format=bgra' % (self.dda_idx, fps)]
        else:
            inp = ['-f', 'gdigrab', '-framerate', str(fps), '-draw_mouse', '1' if self.cfg.get('gdi_cursor') else '0', '-offset_x', str(m['left']), '-offset_y', str(m['top']),
                   '-video_size', '%dx%d' % (m['width'], m['height']), '-i', 'desktop']
        cmd = [ff, '-hide_banner', '-loglevel', 'error', '-y'] + inp + ['-pix_fmt', 'yuv420p'] + enc_args(enc, True, 23) + \
              ['-g', str(fps), '-f', 'segment', '-segment_time', str(self.SEG), '-segment_format', 'mpegts', '-reset_timestamps', '1',
               '-segment_list', os.path.join(self.dir, 'list.csv'), '-segment_list_type', 'csv', '-segment_list_flags', '+live',
               os.path.join(self.dir, 's%06d.ts')]
        log('rec start', VERSION, self.mode, m, ' '.join(cmd))
        self.t0 = time.time()
        self.p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=CREATE_NO_WINDOW)
        threading.Thread(target=self._err, args=(self.p, self.t0), daemon=True).start()
    def _err(self, p, t0):
        try:
            for line in p.stderr:
                self.err = line.decode('utf-8', 'ignore').strip()[:300]; log('ffmpeg', self.mon['i'], self.err)
        except Exception:
            pass
        try: p.wait(2)
        except Exception: pass
        # GPU-захват не завёлся (старая Windows / ffmpeg / видеокарта) — сразу переходим на обычный, без курсора
        if self.mode == 'ddagrab' and p is self.p and p.poll() is not None and p.returncode != 0 and time.time() - t0 < 8 and not self.stopping:
            log('ddagrab failed, fallback to gdigrab', self.err); self.dda_bad = True; self.start()
    def alive(self):
        return self.p is not None and self.p.poll() is None
    stopping = False
    def stop(self):
        self.stopping = True
        if self.p and self.p.poll() is None:
            try:
                self.p.stdin.write(b'q'); self.p.stdin.flush(); self.p.wait(5)
            except Exception:
                self.p.kill()
    def segments(self):
        """[(файл, начало_эпоха, конец_эпоха)] по списку, который пишет ffmpeg."""
        out = []
        try:
            with open(os.path.join(self.dir, 'list.csv'), encoding='utf-8') as f:
                for line in f:
                    p = line.strip().split(',')
                    if len(p) >= 3:
                        fn = os.path.join(self.dir, p[0])
                        if os.path.exists(fn):
                            out.append((fn, self.t0 + float(p[1]), self.t0 + float(p[2])))
        except Exception:
            pass
        return out
    def cleanup(self, keep_from):
        for fn, a, b in self.segments():
            if b < keep_from:
                try: os.remove(fn)
                except Exception: pass

# ---------------------------------------------------------------- сделки с экрана
class WsState:
    def __init__(self, ws):
        self.ws = ws; self.open = False; self.cnt_on = 0; self.cnt_off = 0
        self.trade = None; self.last = {}

class Engine:
    def __init__(self):
        self.cfg = load_cfg(); self.trades = load_trades(); self.recs = {}; self.state = {}
        self.running = False; self.status = 'Остановлено'; self.lock = threading.Lock()
        self.queue = []; self.rendering = None; self.events = []; self.live = {}
        threading.Thread(target=self._render_loop, daemon=True).start()

    # --- запуск/остановка
    def start(self):
        if self.running:
            return True
        if not ffmpeg_path():
            self.status = 'Нужен ffmpeg — нажмите «Скачать ffmpeg» в настройках'; return False
        mons = {m['i']: m for m in monitors()}
        sel = [i for i in self.cfg.get('monitors') or [] if i in mons] or sorted({w.get('mon') for w in self.cfg['workspaces'] if w.get('mon') in mons})
        if not sel:
            self.status = 'Выберите мониторы и добавьте хотя бы один стакан'; return False
        root = os.path.join(APPDIR, 'buffer')
        dmap, derr = ({}, '')
        if self.cfg.get('grab') == 'ddagrab':
            self.status = 'Проверяю GPU-захват…'
            dmap, derr = dda_map(list(mons.values()))
            if derr: self.ev('GPU-захват не работает (%s) — пишу обычным способом, курсор может мигать. Пришлите tradecam.log' % derr[:150])
        for i in sel:
            r = MonRec(mons[i], self.cfg, root)
            if self.cfg.get('grab') == 'ddagrab':
                if i in dmap: r.dda_idx = dmap[i]
                elif derr or dmap: r.dda_bad = True     # монитор не нашёлся среди выходов видеокарты
            r.start(); self.recs[i] = r
        def note():
            time.sleep(10)
            bad = [r.mon['i'] for r in self.recs.values() if r.dda_bad]
            if bad and self.running: self.ev('GPU-захват не поддерживается на мониторе %s — пишу обычным способом (без курсора)' % ', '.join(map(str, bad)))
        threading.Thread(target=note, daemon=True).start()
        self.state = {w['id']: WsState(w) for w in self.cfg['workspaces']}
        self.running = True; self.status = 'Запись идёт · жду сделку'
        threading.Thread(target=self._detect_loop, daemon=True).start()
        threading.Thread(target=self._cleanup_loop, daemon=True).start()
        return True

    def stop(self):
        self.running = False
        for r in self.recs.values():
            r.stop()
        self.recs = {}; self.status = 'Остановлено'

    def restart(self):
        self.stop(); time.sleep(0.5); return self.start()

    def ev(self, t):
        self.events.insert(0, {'t': time.time(), 'x': t}); self.events = self.events[:80]; log(t)

    # --- чтение полей стакана
    def read_ws(self, ws):
        o = {}
        for k in ('pos', 'price', 'pnlp', 'pnlu', 'coin'):
            r = ws.get(k)
            if not r:
                continue
            try:
                txt = ocr(grab(r))
            except Exception as e:
                txt = ''; o['err'] = str(e)[:120]
            o[k + '_t'] = txt
            o[k] = parse_coin(txt) if k == 'coin' else parse_num(txt)
        return o

    def _detect_loop(self):
        while self.running:
            t0 = time.time()
            for wid, st in list(self.state.items()):
                ws = st.ws
                if not ws.get('pos'):
                    continue
                r = self.read_ws(ws); self.live[wid] = r
                pos = r.get('pos'); base = parse_num(ws.get('base') or '') or 0
                active = pos is not None and abs(pos) > 1e-12 and abs(pos - base) > 1e-12
                if active:
                    st.cnt_on += 1; st.cnt_off = 0
                else:
                    st.cnt_off += 1; st.cnt_on = 0
                if not st.open and st.cnt_on >= 2:
                    st.open = True
                    st.trade = {'id': '%d' % (time.time() * 1000), 'ws': wid, 'ws_name': ws.get('name', ''), 't0': time.time() - 0.6,
                                'side': -1 if pos < 0 else 1, 'qty': abs(pos), 'qty_max': abs(pos), 'entry': r.get('price'),
                                'coin': r.get('coin') or ws.get('coin_fixed', ''), 'pnlp': None, 'pnlu': None}
                    self.status = 'Сделка идёт · %s' % (st.trade['coin'] or ws.get('name', ''))
                    self.ev('Вход: %s %s, позиция %s' % (st.trade['coin'] or ws.get('name', ''), 'лонг' if pos > 0 else 'шорт', pos))
                elif st.open and active:
                    tr = st.trade; tr['qty_max'] = max(tr['qty_max'], abs(pos))
                    if r.get('price') is not None:
                        tr['last_price'] = r['price']
                        if tr.get('entry') is None: tr['entry'] = r['price']
                    if r.get('pnlp') is not None: tr['pnlp'] = r['pnlp']
                    if r.get('pnlu') is not None: tr['pnlu'] = r['pnlu']
                    if not tr.get('coin') and r.get('coin'): tr['coin'] = r['coin']
                elif st.open and st.cnt_off >= 3:
                    st.open = False; tr = st.trade; st.trade = None
                    tr['t1'] = time.time() - 0.9
                    tr['exit'] = tr.get('last_price') or r.get('price')
                    self._finish(tr, ws)
                    self.status = 'Запись идёт · жду сделку'
            time.sleep(max(0.05, 0.3 - (time.time() - t0)))

    def _finish(self, tr, ws):
        dur = tr['t1'] - tr['t0']
        if dur < float(self.cfg.get('min_trade_sec', 1)):
            self.ev('Слишком короткая сделка (%.1f с) — пропускаю' % dur); return
        e, x, s, q = tr.get('entry'), tr.get('exit'), tr['side'], tr['qty_max']
        if e and x:
            if tr.get('pnlp') is None: tr['pnlp'] = (x / e - 1) * 100 * s
            if tr.get('pnlu') is None: tr['pnlu'] = (x - e) * q * s
        tr['vol'] = (e or 0) * q
        tr['dur'] = dur; tr['status'] = 'queued'; tr['mon'] = ws.get('mon')
        with self.lock:
            self.trades.insert(0, tr); save_trades(self.trades)
        self.queue.append(tr['id'])
        self.ev('Выход: %s, %.1f с, результат %s' % (tr.get('coin') or '', dur, ('%+.2f%%' % tr['pnlp']) if tr.get('pnlp') is not None else '—'))

    def manual_clip(self, wid, sec=30):
        """Кнопка «Клип последних N секунд» — без распознавания сделки."""
        ws = next((w for w in self.cfg['workspaces'] if w['id'] == wid), None)
        if not ws:
            return False
        now = time.time()
        tr = {'id': '%d' % (now * 1000), 'ws': wid, 'ws_name': ws.get('name', ''), 't0': now - sec + self.cfg['pre_sec'], 't1': now - 1 - self.cfg['post_sec'],
              'side': 0, 'qty': 0, 'qty_max': 0, 'coin': ws.get('coin_fixed', ''), 'manual': 1, 'dur': sec, 'status': 'queued', 'mon': ws.get('mon')}
        with self.lock:
            self.trades.insert(0, tr); save_trades(self.trades)
        self.queue.append(tr['id']); return True

    def _cleanup_loop(self):
        while self.running:
            keep = float(self.cfg.get('keep_sec', 240))
            oldest = time.time() - keep
            for st in self.state.values():
                if st.open and st.trade:
                    oldest = min(oldest, st.trade['t0'] - self.cfg['pre_sec'] - 5)
            for tid in self.queue + ([self.rendering] if self.rendering else []):
                tr = self.get(tid)
                if tr: oldest = min(oldest, tr['t0'] - self.cfg['pre_sec'] - 5)
            oldest = max(oldest, time.time() - 3600)   # не держим больше часа
            for r in list(self.recs.values()):
                r.cleanup(oldest)
                if not r.alive() and self.running:
                    self.ev('Запись монитора %d остановилась: %s — перезапускаю' % (r.mon['i'], r.err)); r.stopping = False; r.start()
            time.sleep(5)

    def get(self, tid):
        return next((t for t in self.trades if t['id'] == tid), None)

    # --- монтаж
    def _render_loop(self):
        while True:
            if not self.queue:
                time.sleep(0.5); continue
            tid = self.queue[0]; tr = self.get(tid)
            if not tr:
                self.queue.pop(0); continue
            if time.time() < tr['t1'] + float(self.cfg['post_sec']) + MonRec.SEG + 1.5:
                time.sleep(0.5); continue
            self.queue.pop(0); self.rendering = tid; tr['status'] = 'render'
            try:
                render_trade(self, tr); tr['status'] = 'done'
                self.ev('Видео готово: %s' % os.path.basename(tr.get('video', '')))
            except Exception as e:
                tr['status'] = 'error'; tr['err'] = str(e)[:400]; log('render error', e); self.ev('Ошибка монтажа: %s' % str(e)[:150])
            self.rendering = None
            with self.lock:
                save_trades(self.trades)

# ---------------------------------------------------------------- картинка с плашками сбоку
def _font(size, bold=False):
    from PIL import ImageFont
    names = (['seguisb.ttf', 'segoeuib.ttf', 'arialbd.ttf'] if bold else ['segoeui.ttf', 'arial.ttf']) + ['DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf']
    dirs = [os.path.join(os.environ.get('WINDIR', 'C:\\Windows'), 'Fonts'), '/usr/share/fonts/truetype/dejavu', '']
    for n in names:
        for d in dirs:
            p = os.path.join(d, n)
            if os.path.exists(p):
                return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def fmt_price(v):
    if v is None: return '—'
    a = abs(v)
    d = 2 if a >= 100 else 4 if a >= 1 else 6 if a >= 0.01 else 8
    return ('%.' + str(d) + 'f') % v

def fmt_dur(s):
    s = int(round(s))
    return '%d s' % s if s < 60 else '%d m %02d s' % (s // 60, s % 60) if s < 3600 else '%d h %02d m' % (s // 3600, s % 3600 // 60)

def make_panels(tr, W, H, side_w, speed, cfg):
    """Прозрачная картинка 1080x1920 с карточками слева и справа."""
    from PIL import Image, ImageDraw
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    gold = (231, 184, 74, 255); up = (79, 209, 139, 255); dn = (240, 97, 109, 255); mut = (190, 182, 165, 255); wht = (244, 241, 234, 255)
    res = tr.get('pnlu'); resp = tr.get('pnlp'); good = (resp if resp is not None else (res or 0)) >= 0
    def card(x, y, w, h, title, val, sub=None, col=wht, big=46):
        d.rounded_rectangle([x, y, x + w, y + h], radius=26, fill=(14, 13, 10, 200), outline=(231, 184, 74, 120), width=3)
        d.text((x + w / 2, y + 34), title, font=_font(26, True), fill=mut, anchor='mm')
        f = _font(big, True)
        while d.textlength(val, font=f) > w - 24 and big > 20:
            big -= 2; f = _font(big, True)
        d.text((x + w / 2, y + 34 + 18 + big * 0.62), val, font=f, fill=col, anchor='mm')
        if sub:
            d.text((x + w / 2, y + h - 30), sub, font=_font(26, True), fill=col, anchor='mm')
    m = 14; cw = side_w - 2 * m; y = 150; h = 150; gap = 22
    L = [('ENTRY', fmt_price(tr.get('entry'))), ('EXIT', fmt_price(tr.get('exit'))), ('TIME', fmt_dur(tr.get('dur', 0))),
         ('UTC', datetime.datetime.utcfromtimestamp(tr['t0']).strftime('%H:%M:%S'))]
    if tr.get('vol'):
        L.append(('VOLUME', '$%s' % (('%.1fK' % (tr['vol'] / 1e3)) if tr['vol'] >= 1e3 else '%.0f' % tr['vol'])))
    for i, (t, v) in enumerate(L):
        card(m, y + i * (h + gap), cw, h, t, v)
    x = W - side_w + m
    side = tr.get('side', 0)
    if side:
        d.rounded_rectangle([x, y, x + cw, y + h], radius=26, fill=(14, 13, 10, 200), outline=(231, 184, 74, 120), width=3)
        c = up if side > 0 else dn; cx = x + cw / 2
        if side > 0: d.polygon([(cx - 28, y + 66), (cx + 28, y + 66), (cx, y + 26)], fill=c)
        else: d.polygon([(cx - 28, y + 26), (cx + 28, y + 26), (cx, y + 66)], fill=c)
        d.text((cx, y + 108), 'LONG' if side > 0 else 'SHORT', font=_font(40, True), fill=c, anchor='mm')
    ry = y + h + gap
    if res is not None or resp is not None:
        c = up if good else dn
        d.rounded_rectangle([x, ry, x + cw, ry + 210], radius=26, fill=(14, 13, 10, 200), outline=(231, 184, 74, 120), width=3)
        d.text((x + cw / 2, ry + 34), 'RESULT', font=_font(26, True), fill=mut, anchor='mm')
        if res is not None:
            rt = '%+.2f' % res; fs = 48
            while d.textlength(rt, font=_font(fs, True)) > cw - 20 and fs > 22: fs -= 2
            d.text((x + cw / 2, ry + 92), rt, font=_font(fs, True), fill=c, anchor='mm')
            d.text((x + cw / 2, ry + 136), 'USDT', font=_font(26, True), fill=c, anchor='mm')
        if resp is not None:
            d.text((x + cw / 2, ry + 178), '%+.2f%%' % resp, font=_font(32, True), fill=c, anchor='mm')
        ry += 210 + gap
    if tr.get('coin'):
        card(x, ry, cw, h, 'COIN', tr['coin'].replace('USDT', ''), col=gold); ry += h + gap
    if speed and abs(speed - 1) > 0.01:
        card(x, ry, cw, h, 'SPED UP', '×%s' % (('%.1f' % speed).rstrip('0').rstrip('.')), col=wht); ry += h + gap
    # логотип / подпись
    logo = cfg.get('logo')
    if logo and os.path.exists(logo):
        try:
            from PIL import Image as I
            lg = I.open(logo).convert('RGBA'); s = side_w - 20; lg.thumbnail((s, s))
            img.alpha_composite(lg, (W - lg.width - 10, H - lg.height - 40))
        except Exception:
            pass
    elif cfg.get('brand'):
        fs = 24
        while d.textlength(cfg['brand'], font=_font(fs, True)) > side_w - 16 and fs > 12: fs -= 1
        d.text((W - side_w / 2, H - 70), cfg['brand'], font=_font(fs, True), fill=gold, anchor='mm')
    return img

# ---------------------------------------------------------------- монтаж ролика
def render_trade(eng, tr):
    cfg = eng.cfg; ff = ffmpeg_path()
    ws = next((w for w in cfg['workspaces'] if w['id'] == tr['ws']), None)
    if not ws:
        raise RuntimeError('стакан удалён из настроек')
    rec = eng.recs.get(ws['mon'])
    if not rec:
        raise RuntimeError('монитор %s не записывался' % ws['mon'])
    pre, post = float(cfg['pre_sec']), float(cfg['post_sec'])
    a, b = tr['t0'] - pre, tr['t1'] + post
    segs = [s for s in rec.segments() if s[2] > a and s[1] < b]
    if not segs:
        raise RuntimeError('нет записи за это время (буфер уже очищен?)')
    a = max(a, segs[0][1])
    # список для склейки кусков с точной обрезкой начала и конца
    lst = os.path.join(APPDIR, 'concat_%s.txt' % tr['id'])
    with open(lst, 'w', encoding='utf-8') as f:
        for i, (fn, s0, s1) in enumerate(segs):
            f.write("file '%s'\n" % fn.replace('\\', '/').replace("'", "'\\''"))
            if i == 0 and a > s0: f.write('inpoint %.3f\n' % (a - s0))
            if i == len(segs) - 1 and b < s1: f.write('outpoint %.3f\n' % (b - s0))
    length = b - a
    sp = cfg.get('speed', 'auto')
    if sp == 'auto':
        mx = float(cfg.get('max_len', 60)); speed = 1.0 if length <= mx else min(8.0, math.ceil(length / mx * 2) / 2)
    else:
        speed = float(sp)
    W, H, SW = 1080, 1920, 196
    mon = rec.mon; x, y, w, h = ws['crop']
    cx, cy = int(x - mon['left']) // 2 * 2, int(y - mon['top']) // 2 * 2
    cw, ch = int(w) // 2 * 2, int(h) // 2 * 2
    panels = make_panels(tr, W, H, SW, speed, cfg)
    ppath = os.path.join(APPDIR, 'panels_%s.png' % tr['id']); panels.save(ppath)
    day = datetime.datetime.fromtimestamp(tr['t0']).strftime('%Y-%m-%d')
    outd = os.path.join(cfg['out_dir'], day); os.makedirs(outd, exist_ok=True)
    nm = '%s_%s_%s_%s.mp4' % (datetime.datetime.fromtimestamp(tr['t0']).strftime('%H-%M-%S'), (tr.get('coin') or ws.get('name') or 'trade').replace('/', ''),
                              'long' if tr.get('side', 0) > 0 else 'short' if tr.get('side', 0) < 0 else 'clip',
                              ('%+.2f' % tr['pnlp']).replace('.', ',') if tr.get('pnlp') is not None else '')
    out = os.path.join(outd, re.sub(r'[^\w.,+\-]', '_', nm).strip('_'))
    fw, fh = W - 2 * SW, H - 120
    flt = ('[0:v]crop=%d:%d:%d:%d,setpts=(PTS-STARTPTS)/%s,fps=30,split=2[c][b];' % (cw, ch, cx, cy, speed) +
           '[b]scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,boxblur=28:2,eq=brightness=-0.18:saturation=1.3[bg];' % (W, H, W, H) +
           '[c]scale=%d:%d:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2[fg];' % (fw, fh) +
           '[bg][fg]overlay=(W-w)/2:(H-h)/2[v1];[v1][1:v]overlay=0:0,format=yuv420p[out]')
    enc = pick_encoder(cfg)
    cmd = [ff, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-loop', '1', '-i', ppath,
           '-filter_complex', flt, '-map', '[out]', '-t', '%.3f' % (length / speed)] + enc_args(enc, False, 21) + ['-movflags', '+faststart', '-an', out]
    log('render', ' '.join(cmd))
    r = subprocess.run(cmd, capture_output=True, creationflags=CREATE_NO_WINDOW, timeout=900)
    if r.returncode != 0 and enc != 'libx264':
        cmd = [c for c in cmd]; i = cmd.index('-c:v'); cmd[i:i + len(enc_args(enc, False, 21))] = enc_args('libx264', False, 21)
        r = subprocess.run(cmd, capture_output=True, creationflags=CREATE_NO_WINDOW, timeout=1800)
    for p in (lst, ppath):
        try: os.remove(p)
        except Exception: pass
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode('utf-8', 'ignore')[-400:])
    # кадр-превью
    th = out[:-4] + '.jpg'
    subprocess.run([ff, '-hide_banner', '-loglevel', 'error', '-y', '-ss', '%.2f' % min(1.5, length / speed / 2), '-i', out, '-frames:v', '1', '-vf', 'scale=270:-2', th],
                   capture_output=True, creationflags=CREATE_NO_WINDOW, timeout=60)
    tr['video'] = out; tr['thumb'] = th if os.path.exists(th) else ''; tr['speed'] = speed; tr['vlen'] = length / speed
