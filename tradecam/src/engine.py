# -*- coding: utf-8 -*-
"""TradeCam — движок: запись экрана кольцевым буфером, распознавание сделок с экрана, монтаж вертикального видео."""
import os, sys, json, time, re, shutil, threading, subprocess, glob, math, datetime, base64, io, zipfile, urllib.request

VERSION = '1.1.0'
IS_WIN = os.name == 'nt'
APPDIR = os.path.join(os.environ.get('APPDATA', os.path.expanduser('~')), 'TradeCam')
os.makedirs(APPDIR, exist_ok=True)
CFG_PATH = os.path.join(APPDIR, 'settings.json')
TRADES_PATH = os.path.join(APPDIR, 'trades.json')
BASE = os.path.dirname(os.path.abspath(sys.executable if getattr(sys, 'frozen', False) else __file__))
CREATE_NO_WINDOW = 0x08000000 if IS_WIN else 0
LOW_PRIO = CREATE_NO_WINDOW | (0x00004000 if IS_WIN else 0)      # BELOW_NORMAL: терминал всегда важнее записи и монтажа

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

# ---------------------------------------------------------------- процессы ffmpeg: умирают вместе с программой
_job = None
def _job_add(p):
    """Кладёт процесс в «job» Windows: закрылась или упала программа — система сама закроет её ffmpeg.
    Раньше после обновления или вылета ffmpeg оставался и продолжал писать экран впустую."""
    global _job
    if not IS_WIN:
        return
    try:
        import ctypes
        from ctypes import wintypes as w
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        k.CreateJobObjectW.restype = w.HANDLE; k.CreateJobObjectW.argtypes = [ctypes.c_void_p, w.LPCWSTR]
        k.SetInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.DWORD]
        k.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
        if _job is None:
            class Basic(ctypes.Structure):
                _fields_ = [('t1', ctypes.c_int64), ('t2', ctypes.c_int64), ('LimitFlags', w.DWORD), ('mn', ctypes.c_size_t), ('mx', ctypes.c_size_t),
                            ('n', w.DWORD), ('aff', ctypes.c_size_t), ('prio', w.DWORD), ('sched', w.DWORD)]
            class Ext(ctypes.Structure):
                _fields_ = [('b', Basic), ('io', ctypes.c_uint64 * 6), ('m', ctypes.c_size_t * 4)]
            j = k.CreateJobObjectW(None, None); e = Ext(); e.b.LimitFlags = 0x2000      # KILL_ON_JOB_CLOSE
            if not j or not k.SetInformationJobObject(j, 9, ctypes.byref(e), ctypes.sizeof(e)):
                raise OSError(ctypes.get_last_error())
            _job = j
        if not k.AssignProcessToJobObject(_job, int(p._handle)):
            raise OSError(ctypes.get_last_error())
    except Exception as e:
        log('job', e)

def popen(cmd, **kw):
    p = subprocess.Popen(cmd, creationflags=LOW_PRIO, **kw); _job_add(p); return p

def run_low(cmd, timeout):
    p = popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        out, err = p.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        p.kill(); p.communicate(); raise
    return subprocess.CompletedProcess(cmd, p.returncode, out, err)

def kill_orphans():
    """Закрывает ffmpeg, оставшиеся от прошлых запусков. Узнаём их по папке буфера TradeCam в командной строке — чужие не трогаем."""
    if not IS_WIN:
        return 0
    ps = ("Get-CimInstance Win32_Process -Filter 'Name=''ffmpeg.exe''' | Where-Object { $_.CommandLine -like '*\\TradeCam\\buffer\\buf_*' } | "
          "ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }")
    try:
        r = subprocess.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', ps], capture_output=True, timeout=25, creationflags=CREATE_NO_WINDOW)
        n = len(r.stdout.split())
        if n: log('orphans killed', r.stdout.split())
        return n
    except Exception as e:
        log('orphans', e); return 0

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
def hw_encoders(cfg):
    """Какие видеокарты умеют кодировать: проверяем по кадру на NVIDIA / AMD / Intel. Выбран кодек вручную — только он."""
    global _enc_cache
    e = cfg.get('encoder', 'auto')
    if e != 'auto':
        return [] if e == 'libx264' else [e]
    if _enc_cache is None:
        ff = ffmpeg_path(); ok = []
        for enc in ['h264_nvenc', 'h264_amf', 'h264_qsv']:
            try:
                r = subprocess.run([ff, '-hide_banner', '-f', 'lavfi', '-i', 'color=c=black:s=320x240:d=0.2', '-c:v', enc, '-f', 'null', '-'],
                                   capture_output=True, timeout=20, creationflags=CREATE_NO_WINDOW)
                if r.returncode == 0: ok.append(enc)
            except Exception:
                pass
        _enc_cache = ok; log('encoders', ok)
    return _enc_cache

def pick_encoder(cfg):
    """Аппаратный кодек, если есть, иначе libx264."""
    return (hw_encoders(cfg) or ['libx264'])[0]

def enc_args(enc, fast=True, q=23):
    if enc == 'h264_nvenc':
        return ['-c:v', 'h264_nvenc', '-preset', 'p1' if fast else 'p4', '-rc', 'vbr', '-cq', str(q), '-b:v', '0', '-bf', '0']
    if enc == 'h264_qsv':
        return ['-c:v', 'h264_qsv', '-global_quality', str(q)]
    if enc == 'h264_amf':
        return ['-c:v', 'h264_amf', '-quality', 'speed' if fast else 'quality', '-rc', 'cqp', '-qp_i', str(q), '-qp_p', str(q)]
    # процессор: не больше половины ядер, чтобы терминал не тормозил
    return ['-c:v', 'libx264', '-preset', 'ultrafast' if fast else 'veryfast', '-crf', str(q), '-threads', str(max(2, (os.cpu_count() or 4) // 2))]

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
_buf_kind = [bytes, bytearray, memoryview, list]      # разные сборки winsdk принимают разный тип буфера; подошедший запоминаем первым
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
    while k > 1 and img.width * img.height * k * k > 1500000: k -= 1      # выделили большую область — не раздуваем её ещё сильнее
    im = img.resize((img.width * k, img.height * k), Image.LANCZOS)
    g = ImageOps.grayscale(im)
    if g.resize((1, 1)).getpixel((0, 0)) < 128:      # тёмная тема — инвертируем
        g = ImageOps.invert(g)
    im = ImageOps.autocontrast(g).convert('RGBA')
    w, h = im.size
    raw = im.tobytes('raw', 'BGRA'); dw = DataWriter()
    for kind in list(_buf_kind):
        try:
            dw.write_bytes(raw if kind is bytes else kind(raw))
            if _buf_kind[0] is not kind: _buf_kind.remove(kind); _buf_kind.insert(0, kind)
            break
        except TypeError:
            continue
    bmp = SoftwareBitmap.create_copy_from_buffer(dw.detach_buffer(), BitmapPixelFormat.BGRA8, w, h, BitmapAlphaMode.PREMULTIPLIED)
    async def run():
        r = await _ocr_engine.recognize_async(bmp)
        return ' '.join(l.text for l in r.lines)
    lp = getattr(_tl, 'loop', None)
    if lp is None: lp = _tl.loop = asyncio.new_event_loop()
    return lp.run_until_complete(run())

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
# gpu — кадр не покидает видеокарту: снят и сжат там же. dl — снят видеокартой, но идёт через память и процессор. gdi — старый захват Windows
MODES = {'gpu': 'видеокарта напрямую', 'dl': 'видеокарта + процессор', 'gdi': 'обычный захват'}

def rec_region(mon, crops, least=(320, 240)):
    """Что писать с монитора: прямоугольник вокруг областей видео всех его стаканов, а не весь экран.
    → [x, y, w, h] от угла монитора, чётные; None — писать нечего"""
    W, H = int(mon['width']) // 2 * 2, int(mon['height']) // 2 * 2
    bx = []
    for c in crops:
        x0, y0 = max(0, int(c[0] - mon['left'])), max(0, int(c[1] - mon['top']))
        x1, y1 = min(W, int(c[0] - mon['left'] + c[2])), min(H, int(c[1] - mon['top'] + c[3]))
        if x1 - x0 > 1 and y1 - y0 > 1: bx.append((x0, y0, x1, y1))
    if not bx:
        return None
    def span(a, b, full, least):      # чётные края и не меньше least: совсем маленькие кадры видеокарты не сжимают
        a = a // 2 * 2; b = min(full, (b + 1) // 2 * 2); n = min(full, max(b - a, least))
        return min(a, full - n), n
    x, w = span(min(b[0] for b in bx), max(b[2] for b in bx), W, least[0])
    y, h = span(min(b[1] for b in bx), max(b[3] for b in bx), H, least[1])
    return [x, y, w, h]

def inside(reg, need):
    return need[0] >= reg[0] and need[1] >= reg[1] and need[0] + need[2] <= reg[0] + reg[2] and need[1] + need[3] <= reg[1] + reg[3]

def rec_chain(cfg, encs):
    """Способы записи от самого лёгкого к самому надёжному. Не завёлся один — берём следующий."""
    top = encs[0] if encs else 'libx264'; out = []
    if cfg.get('grab') == 'ddagrab':
        out += [('gpu', e) for e in encs] + [('dl', top), ('dl', 'libx264')]
    out += [('gdi', top), ('gdi', 'libx264')]
    return list(dict.fromkeys(out))

def rec_input(mode, enc, idx, mon, reg, fps, cursor):
    x, y, w, h = reg
    if mode == 'gdi':
        return ['-f', 'gdigrab', '-framerate', str(fps), '-draw_mouse', '1' if cursor else '0', '-offset_x', str(mon['left'] + x), '-offset_y', str(mon['top'] + y),
                '-video_size', '%dx%d' % (w, h), '-i', 'desktop']
    src = 'ddagrab=output_idx=%d:framerate=%d:video_size=%dx%d:offset_x=%d:offset_y=%d' % (idx, fps, w, h, x, y)
    if mode == 'dl': src += ',hwdownload,format=bgra'
    elif enc == 'h264_qsv': src += ',hwmap=derive_device=qsv,vpp_qsv=format=nv12'
    return ['-f', 'lavfi', '-i', src]

_good_mode = {}      # монитор → способ, который уже сработал: после перезапуска начинаем с него

class MonRec:
    """Один процесс ffmpeg на монитор: пишет куски по 2 секунды, мы помним их время."""
    SEG = 2
    def __init__(self, mon, reg, cfg, root, idx=None, chain=None):
        self.mon, self.reg, self.cfg = mon, reg, cfg
        self.dir = os.path.join(root, 'buf_%d' % mon['i']); os.makedirs(self.dir, exist_ok=True)
        for f in glob.glob(os.path.join(self.dir, '*')):
            try: os.remove(f)
            except Exception: pass
        self.idx = mon['i'] - 1 if idx is None else idx
        self.chain = chain or rec_chain(cfg, hw_encoders(cfg))
        g = _good_mode.get(mon['i']); self.k = self.chain.index(g) if g in self.chain else 0
        self.lock = threading.RLock(); self.segs = []; self.run = 0; self.pos = 0; self.fresh = 0
        self.p = None; self.t0 = 0; self.seen = 0; self.err = ''; self.stopping = False; self.fails = 0; self.next_try = 0; self.told = None
    mode = property(lambda s: s.chain[s.k][0])
    enc = property(lambda s: s.chain[s.k][1])
    def _list(self):
        return os.path.join(self.dir, 'list_%d.csv' % self.run)
    def start(self):
        with self.lock:
            if self.stopping: return
            self.segments()      # дочитываем список прошлого запуска, пока не перешли на новый
            self.run += 1; self.pos = 0; self.fresh = 0; fps = int(self.cfg.get('fps', 30))
            cmd = [ffmpeg_path(), '-hide_banner', '-loglevel', 'error', '-y'] + rec_input(self.mode, self.enc, self.idx, self.mon, self.reg, fps, self.cfg.get('gdi_cursor')) + \
                  ([] if self.mode == 'gpu' else ['-pix_fmt', 'yuv420p']) + enc_args(self.enc, True, 23) + \
                  ['-g', str(fps), '-f', 'segment', '-segment_time', str(self.SEG), '-segment_format', 'mpegts', '-reset_timestamps', '1',
                   '-segment_list', self._list(), '-segment_list_type', 'csv', '-segment_list_flags', '+live',
                   os.path.join(self.dir, 's%d_%%06d.ts' % self.run)]
            log('rec start', VERSION, self.mode, self.enc, self.mon, self.reg, ' '.join(cmd))
            self.t0 = self.seen = time.time()
            self.p = popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            threading.Thread(target=self._watch, args=(self.p,), daemon=True).start()
    def _watch(self, p):
        try:
            for line in p.stderr:
                self.err = line.decode('utf-8', 'ignore').strip()[:300]; log('ffmpeg', self.mon['i'], self.err)
        except Exception:
            pass
        p.wait()
        with self.lock:
            if self.stopping or p is not self.p: return
            self.segments()
            if self.fresh:      # писал и остановился (экран заблокирован, сменилось разрешение) — способ рабочий, перезапустит сторож
                self.fails = 0; self.next_try = time.time() + 2; return
            if _good_mode.get(self.mon['i']) != self.chain[self.k] and self.k < len(self.chain) - 1:
                log('mode failed', self.mode, self.enc, self.err); self.k += 1; self.start(); return
            # ни один способ не завёлся (или рабочий временно не может) — пробуем всё реже, а не по кругу каждые 5 секунд
            self.fails += 1; self.next_try = time.time() + min(60, 5 * self.fails)
            if self.fails >= 5: _good_mode.pop(self.mon['i'], None)
            if self.mon['i'] not in _good_mode: self.k = 0
    def check(self):
        """Сторож: зависший ffmpeg закрываем, остановившийся запускаем снова. → текст события или None"""
        with self.lock:
            if self.stopping: return None
            self.segments(); now = time.time()
            if self.alive():
                if now - self.seen > 20:
                    self.err = 'нет новых кадров'; log('stalled', self.mode); self.p.kill()
                    return None
                if self.fresh: self.err = ''
                if self.fresh and self.told != self.chain[self.k]:
                    self.told = _good_mode[self.mon['i']] = self.chain[self.k]
                    return 'Монитор %d пишется: %s, %s, %d×%d' % (self.mon['i'], MODES[self.mode], self.enc, self.reg[2], self.reg[3])
            elif self.p is not None and self.next_try and now >= self.next_try:
                self.next_try = 0; self.start()
                return 'Запись монитора %d остановилась: %s — перезапускаю' % (self.mon['i'], self.err or 'без ошибки')
            return None
    def alive(self):
        return self.p is not None and self.p.poll() is None
    def stop(self):
        with self.lock:
            self.stopping = True; p = self.p
        if p and p.poll() is None:
            try:
                p.stdin.write(b'q'); p.stdin.flush(); p.wait(5)
            except Exception:
                p.kill()
    def segments(self):
        """[(файл, начало_эпоха, конец_эпоха)]. Список ffmpeg только растёт, поэтому дочитываем лишь новые строки:
        раньше он читался целиком с проверкой каждого файла, и чем дольше шла запись, тем сильнее грузился процессор."""
        with self.lock:
            try:
                with open(self._list(), 'rb') as f:
                    f.seek(self.pos); new = f.read()
                new = new[:new.rfind(b'\n') + 1]; self.pos += len(new)
                for line in new.decode('utf-8', 'ignore').splitlines():
                    q = line.strip().split(',')
                    if len(q) >= 3:
                        self.segs.append((os.path.join(self.dir, q[0]), self.t0 + float(q[1]), self.t0 + float(q[2])))
                        self.fresh += 1; self.seen = time.time()
            except OSError:
                pass
            return list(self.segs)
    def cleanup(self, keep_from):
        with self.lock:
            keep = []
            for s in self.segments():
                if s[2] >= keep_from: keep.append(s); continue
                try: os.remove(s[0])
                except FileNotFoundError: pass
                except OSError: keep.append(s)      # файл занят монтажом — удалим в следующий раз
            self.segs = keep

# ---------------------------------------------------------------- сделки с экрана
class WsState:
    def __init__(self, ws):
        self.ws = ws; self.open = False; self.cnt_on = 0; self.cnt_off = 0
        self.trade = None; self.first = {}; self.t_first = 0; self.t_read = 0; self.imgs = {}

class Engine:
    def __init__(self):
        self.cfg = load_cfg(); self.trades = load_trades(); self.recs = {}; self.state = {}
        self.running = False; self.status = 'Остановлено'; self.lock = threading.Lock()
        self.queue = []; self.rendering = None; self.events = []; self.live = {}
        self.slock = threading.RLock(); self.gen = 0; self.cache = {}; self.cleaned = False
        threading.Thread(target=self._render_loop, daemon=True).start()

    # --- запуск/остановка
    def regions(self, mons):
        """{монитор: область} — только мониторы, где у стакана отмечена область видео"""
        out = {}; only = self.cfg.get('monitors') or []
        for i, m in mons.items():
            r = rec_region(m, [w['crop'] for w in self.cfg['workspaces'] if w.get('mon') == i and w.get('crop')])
            if r: out[i] = r
        return {i: r for i, r in out.items() if i in only} or out

    def start(self):
        # автозапуск и кнопка могли сработать одновременно и поднять две записи — теперь второй ждёт первого
        with self.slock:
            if self.running:
                return True
            if not ffmpeg_path():
                self.status = 'Нужен ffmpeg — нажмите «Скачать ffmpeg» в настройках'; return False
            mons = {m['i']: m for m in monitors()}; reg = self.regions(mons)
            if not reg:
                self.status = 'Добавьте стакан и отметьте «Область видео»'; return False
            self.status = 'Запускаюсь…'
            if not self.cleaned:
                self.cleaned = True; n = kill_orphans()
                if n: self.ev('Закрыл %d зависших ffmpeg от прошлых запусков — они грузили компьютер' % n)
            chain = rec_chain(self.cfg, hw_encoders(self.cfg)); gdi = [c for c in chain if c[0] == 'gdi']
            dmap, derr = {i: 0 for i in mons}, ''
            if chain[0][0] != 'gdi' and len(mons) > 1:
                self.status = 'Проверяю GPU-захват…'; dmap, derr = dda_map(list(mons.values()))
                if derr: self.ev('GPU-захват не работает (%s) — пишу обычным способом. Пришлите tradecam.log' % derr[:150])
            root = os.path.join(APPDIR, 'buffer')
            for i, r in reg.items():
                self.recs[i] = MonRec(mons[i], r, self.cfg, root, dmap.get(i, 0), chain if i in dmap else gdi); self.recs[i].start()
            self.state = {w['id']: WsState(w) for w in self.cfg['workspaces']}
            self.gen += 1; self.running = True; self.status = 'Запись идёт · жду сделку'
            for f in (self._detect_loop, self._cleanup_loop):
                threading.Thread(target=f, args=(self.gen,), daemon=True).start()
            return True

    def stop(self):
        self.running = False; self.gen += 1      # старые циклы узнают по номеру, что они уже не нужны
        got = self.slock.acquire(timeout=30)
        try:
            self.running = False
            for r in self.recs.values():
                r.stop()
            self.recs = {}; self.status = 'Остановлено'
        finally:
            if got: self.slock.release()

    def restart(self):
        with self.slock:
            self.stop(); return self.start()

    def on(self, gen):
        return self.running and self.gen == gen

    def sync(self):
        """Стаканы изменили в настройках на ходу. Если поменялась область записи, сторож перезапустит её, когда не будет сделки."""
        if self.running:
            old = self.state; new = {}
            for w in self.cfg['workspaces']:
                st = old.get(w['id']) or WsState(w); st.ws = w; new[w['id']] = st
            self.state = new

    def _outdated(self):
        mons = {m['i']: m for m in monitors()}; need = self.regions(mons)
        if not need and any(w.get('crop') for w in self.cfg['workspaces']):
            return False      # монитор погас или отключён — ждём, пока вернётся
        geo = lambda m: [m[k] for k in ('left', 'top', 'width', 'height')]
        return set(need) != set(self.recs) or any(geo(self.recs[i].mon) != geo(mons[i]) or not inside(self.recs[i].reg, r) for i, r in need.items())

    def ev(self, t):
        self.events.insert(0, {'t': time.time(), 'x': t}); self.events = self.events[:80]; log(t)

    # --- чтение полей стакана
    def field(self, ws, k, im=None):
        """Текст поля. Картинка не изменилась — ответ прошлый, без распознавания: это самая тяжёлая часть слежения за сделкой."""
        im = im or grab(ws[k]); raw = (im.size, im.tobytes()); c = self.cache.get((ws['id'], k))
        if c and c[0] == raw:
            return c[1]
        txt = ocr(im); self.cache[(ws['id'], k)] = (raw, txt); return txt

    def read_ws(self, ws, keys=('pos', 'price', 'pnlp', 'pnlu', 'coin'), imgs=None):
        o = {}
        for k in keys:
            if not ws.get(k):
                continue
            try:
                txt = self.field(ws, k, (imgs or {}).get(k))
            except Exception as e:
                txt = ''; o['err'] = str(e)[:120] or type(e).__name__
            o[k + '_t'] = txt
            o[k] = parse_coin(txt) if k == 'coin' else parse_num(txt)
        return o

    def _detect_loop(self, gen):
        while self.on(gen):
            t0 = time.time()
            for wid, st in list(self.state.items()):
                if st.ws.get('pos'):
                    try: self._tick(wid, st, time.time())
                    except Exception as e: log('tick', wid, repr(e))
            time.sleep(max(0.05, 0.3 - (time.time() - t0)))

    @staticmethod
    def _upd(tr, r):
        if r.get('price') is not None:
            tr['last_price'] = r['price']
            if tr.get('entry') is None: tr['entry'] = r['price']
        for k in ('pnlp', 'pnlu'):
            if r.get(k) is not None: tr[k] = r[k]
        if not tr.get('coin') and r.get('coin'): tr['coin'] = r['coin']

    def _tick(self, wid, st, now):
        """Один взгляд на стакан. Пока сделки нет, следим только за полем позиции; остальные поля обновляем раз в 5 секунд для вкладки «Запись»."""
        ws = st.ws; r = self.read_ws(ws, ('pos',)); live = self.live.setdefault(wid, {}); live.pop('err', None); live.update(r)
        if r.get('err'):
            return      # экран сейчас не прочитать (заблокирован, окно UAC) — это не выход из сделки
        pos = r.get('pos'); base = parse_num(ws.get('base') or '') or 0
        active = pos is not None and abs(pos) > 1e-12 and abs(pos - base) > 1e-12
        if active: st.cnt_on += 1; st.cnt_off = 0
        else: st.cnt_off += 1; st.cnt_on = 0
        name = ws.get('name', '')
        if not st.open:
            if active and st.cnt_on == 1:
                st.t_first = now; st.first = self.read_ws(ws, ('price', 'coin')); live.update(st.first)      # цена входа — с первого же кадра
            elif active:
                f = st.first; st.open = True; st.imgs = {}; st.t_read = 0
                st.trade = {'id': '%d' % (now * 1000), 'ws': wid, 'ws_name': name, 't0': st.t_first - 0.3,
                            'side': -1 if pos < 0 else 1, 'qty': abs(pos), 'qty_max': abs(pos), 'entry': f.get('price'),
                            'coin': f.get('coin') or ws.get('coin_fixed', ''), 'pnlp': None, 'pnlu': None}
                self.status = 'Сделка идёт · %s' % (st.trade['coin'] or name)
                self.ev('Вход: %s %s, позиция %s' % (st.trade['coin'] or name, 'лонг' if pos > 0 else 'шорт', pos))
            elif now - st.t_read >= 5:
                st.t_read = now; live.update(self.read_ws(ws, ('price', 'pnlp', 'pnlu', 'coin')))
        elif active:
            tr = st.trade; tr['qty_max'] = max(tr['qty_max'], abs(pos))
            # снимок полей — на каждом шаге (дёшево), распознавание — раз в секунду; последний снимок прочитаем на выходе
            keys = [k for k in ('price', 'pnlp', 'pnlu') if ws.get(k)] + (['coin'] if ws.get('coin') and not tr.get('coin') else [])
            st.imgs = {k: grab(ws[k]) for k in keys}
            if now - st.t_read >= 1:
                st.t_read = now; o = self.read_ws(ws, keys, st.imgs); live.update(o); self._upd(tr, o)
        elif st.cnt_off >= 3:
            st.open = False; tr = st.trade; st.trade = None
            self._upd(tr, self.read_ws(ws, list(st.imgs) or ('price', 'pnlp', 'pnlu'), st.imgs)); st.imgs = {}
            tr['t1'] = now - 0.9; tr['exit'] = tr.get('last_price')
            self._finish(tr, ws); self.status = 'Запись идёт · жду сделку'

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

    def _cleanup_loop(self, gen):
        while self.on(gen):
            try:
                keep = float(self.cfg.get('keep_sec', 240))
                oldest = time.time() - keep
                for st in list(self.state.values()):
                    if st.open and st.trade:
                        oldest = min(oldest, st.trade['t0'] - self.cfg['pre_sec'] - 5)
                busy = list(self.queue) + ([self.rendering] if self.rendering else [])
                for tid in busy:
                    tr = self.get(tid)
                    if tr: oldest = min(oldest, tr['t0'] - self.cfg['pre_sec'] - 5)
                oldest = max(oldest, time.time() - 3600)   # не держим больше часа
                for r in list(self.recs.values()):
                    t = r.check()
                    if t: self.ev(t)
                    r.cleanup(oldest)
                if not busy and not any(s.open for s in list(self.state.values())) and self._outdated() and self.on(gen):
                    self.ev('Области стаканов изменились — перезапускаю запись'); self.restart(); return
            except Exception as e:
                log('cleanup', repr(e))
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
    need = rec_region(rec.mon, [ws['crop']], (2, 2))
    if not need or not inside(rec.reg, need):
        raise RuntimeError('область видео изменилась — в буфере её ещё нет')
    cx, cy, cw, ch = need[0] - rec.reg[0], need[1] - rec.reg[1], need[2], need[3]      # отсчёт от угла записанной области, а не экрана
    panels = make_panels(tr, W, H, SW, speed, cfg)
    ppath = os.path.join(APPDIR, 'panels_%s.png' % tr['id']); panels.save(ppath)
    day = datetime.datetime.fromtimestamp(tr['t0']).strftime('%Y-%m-%d')
    outd = os.path.join(cfg['out_dir'], day); os.makedirs(outd, exist_ok=True)
    nm = '%s_%s_%s_%s.mp4' % (datetime.datetime.fromtimestamp(tr['t0']).strftime('%H-%M-%S'), (tr.get('coin') or ws.get('name') or 'trade').replace('/', ''),
                              'long' if tr.get('side', 0) > 0 else 'short' if tr.get('side', 0) < 0 else 'clip',
                              ('%+.2f' % tr['pnlp']).replace('.', ',') if tr.get('pnlp') is not None else '')
    out = os.path.join(outd, re.sub(r'[^\w.,+\-]', '_', nm).strip('_'))
    fw, fh = W - 2 * SW, H - 120
    flt = ('[0:v]crop=%d:%d:%d:%d,setpts=(PTS-STARTPTS)/%s,fps=%d,split=2[c][b];' % (cw, ch, cx, cy, speed, int(cfg.get('fps', 30))) +
           # фон всё равно размыт: считаем его в 4 раза меньшим и растягиваем
           '[b]scale=%d:%d:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=%d:%d,boxblur=7:2,eq=brightness=-0.18:saturation=1.3,scale=%d:%d:flags=bilinear[bg];' % (W // 4, H // 4, W // 4, H // 4, W, H) +
           '[c]scale=%d:%d:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2[fg];' % (fw, fh) +
           '[bg][fg]overlay=(W-w)/2:(H-h)/2[v1];[v1][1:v]overlay=0:0,format=yuv420p[out]')
    enc = pick_encoder(cfg)
    # картинка с плашками одна на весь ролик: раньше из-за -loop она распаковывалась заново на каждый кадр
    cmd = [ff, '-hide_banner', '-loglevel', 'error', '-y', '-threads', '2', '-f', 'concat', '-safe', '0', '-i', lst, '-i', ppath,
           '-filter_complex_threads', '2', '-filter_complex', flt, '-map', '[out]', '-t', '%.3f' % (length / speed)] + enc_args(enc, False, 21) + ['-movflags', '+faststart', '-an', out]
    log('render', ' '.join(cmd))
    r = run_low(cmd, 900)
    if r.returncode != 0 and enc != 'libx264':
        cmd = [c for c in cmd]; i = cmd.index('-c:v'); cmd[i:i + len(enc_args(enc, False, 21))] = enc_args('libx264', False, 21)
        r = run_low(cmd, 1800)
    for p in (lst, ppath):
        try: os.remove(p)
        except Exception: pass
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode('utf-8', 'ignore')[-400:])
    # кадр-превью
    th = out[:-4] + '.jpg'
    run_low([ff, '-hide_banner', '-loglevel', 'error', '-y', '-ss', '%.2f' % min(1.5, length / speed / 2), '-i', out, '-frames:v', '1', '-vf', 'scale=270:-2', th], 60)
    tr['video'] = out; tr['thumb'] = th if os.path.exists(th) else ''; tr['speed'] = speed; tr['vlen'] = length / speed
