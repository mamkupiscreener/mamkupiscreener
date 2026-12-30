# -*- coding: utf-8 -*-
"""TradeCam — движок: запись экрана кольцевым буфером, распознавание сделок с экрана, монтаж вертикального видео."""
import os, sys, json, time, re, shutil, threading, subprocess, glob, math, datetime, base64, io, zipfile, urllib.request

VERSION = '1.1.2'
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
def _ocr_raw(im):
    """Готовую картинку (тёмный текст на белом) — в распознавание Windows 10/11 (Windows.Media.Ocr)."""
    global _ocr_engine
    import asyncio
    from winsdk.windows.media.ocr import OcrEngine
    from winsdk.windows.graphics.imaging import SoftwareBitmap, BitmapPixelFormat, BitmapAlphaMode
    from winsdk.windows.storage.streams import DataWriter
    if _ocr_engine is None:
        _ocr_engine = OcrEngine.try_create_from_user_profile_languages()
    im = im.convert('RGBA'); w, h = im.size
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

def clean(img):
    """Тёмный текст на белом, без рамок ячейки. None — в поле ничего не написано."""
    from PIL import Image, ImageOps, ImageDraw
    g = ImageOps.grayscale(img); lo, hi = g.getextrema()
    if hi - lo < 40:
        return None
    hist = g.histogram(); bg = hist.index(max(hist))
    if bg < (lo + hi) / 2: g = ImageOps.invert(g)
    g = ImageOps.autocontrast(g); d = ImageDraw.Draw(g); w, h = g.size
    for y, v in enumerate(g.resize((1, h), Image.BOX).tobytes()):      # линия через всё поле — рамка, а не текст
        if v < 60: d.line([(0, y), (w, y)], fill=255)
    for x, v in enumerate(g.resize((w, 1), Image.BOX).tobytes()):
        if v < 40: d.line([(x, 0), (x, h)], fill=255)
    return g

def text_pic(img):
    """Только сам текст, обрезанный по краям: по нему узнаём, что в поле то же, что и было. None — пусто."""
    from PIL import ImageOps
    g = clean(img)
    if g is None:
        return None
    b = ImageOps.invert(g).point(lambda v: 255 if v > 100 else 0).getbbox()
    return g.crop(b) if b and b[2] - b[0] > 1 else None

def same_pic(a, b):
    from PIL import ImageChops
    if a is None or b is None:
        return a is b
    return a.size == b.size and sum(ImageChops.difference(a, b).histogram()[90:]) <= 2

def ocr(img):
    """Обычный текст (название монеты)."""
    from PIL import Image
    g = clean(img)
    if g is None:
        return ''
    k = 3 if g.height < 40 else 2
    while k > 1 and g.width * g.height * k * k > 1500000: k -= 1      # выделили большую область — не раздуваем её ещё сильнее
    return _ocr_raw(g.resize((g.width * k, g.height * k), Image.LANCZOS))

def plus(c):
    """Плюс: по углам пусто, а посередине и сверху, и снизу что-то есть. Смотрим по самым бледным точкам — тонкая палочка плюса часто почти не видна,
    и он превращается в минус, а лонг в шорт."""
    b = c.point(lambda v: 255 if v < 190 else 0); bb = b.getbbox()
    if not bb: return False
    b = b.crop(bb); w, h = b.size
    if h < c.height * 0.35 or not 0.55 < w / h < 2.4: return False
    ink = lambda x0, y0, x1, y1: sum(b.crop((int(w * x0), int(h * y0), max(int(w * x0) + 1, int(w * x1)), max(int(h * y0) + 1, int(h * y1)))).histogram()[128:]) / max(1, int(w * (x1 - x0)) * int(h * (y1 - y0)))
    return all(ink(*q) < .08 for q in ((0, 0, .2, .2), (.8, 0, 1, .2), (0, .8, .2, 1), (.8, .8, 1, 1))) and ink(.35, 0, .65, .28) > .25 and ink(.35, .72, .65, 1) > .25 and ink(0, .35, .28, .65) > .25 and ink(.72, .35, 1, .65) > .25

def shapes(c, cut, spans=None):
    """Символы по просветам между столбцами: '.' — точка или запятая, '-' — минус, 'x' — всё остальное, ' ' — широкий пробел."""
    b = c.point(lambda v: 255 if v < cut else 0); w, h = b.size; out = []
    from PIL import Image
    cols = [v > 0 for v in b.resize((w, 1), Image.BOX).point(lambda v: 255 if v else 0).tobytes()]; x = 0; end = None
    while x < w:
        if not cols[x]: x += 1; continue
        x1 = x
        while x1 < w and cols[x1]: x1 += 1
        bb = b.crop((x, 0, x1, h)).getbbox(); gh, gw = bb[3] - bb[1], x1 - x
        if gw < h * 0.2 and gh < h * 0.3 and h * 0.25 < (bb[1] + bb[3]) / 2 < h * 0.7: x = x1; continue      # бледный бочок нуля в мелком шрифте — не минус
        if end is not None and x - end > h * 0.45: out.append(' ')
        if not out and plus(c.crop((max(0, x - h // 7), 0, min(w, x1 + h // 7), h))): pass      # «+5» — это просто 5
        elif gh < h * 0.3 and h * 0.25 < (bb[1] + bb[3]) / 2 < h * 0.8 and gw > gh * 1.3: out.append('-')
        elif gh < h * 0.45 and bb[1] > h * 0.55 and gw < h * 0.4: out.append('.')
        else:
            out.append('x')
            if spans is not None: spans.append((x, x1))
        end = x; x = x1; end = x1
    return ''.join(out)

LOOK = str.maketrans({c: d for d, cs in {'0': 'oOøØeQ', '1': 'lI|', '2': 'zZ', '5': 's', '8': 'B', '9': 'g'}.items() for c in cs})
def ocr_num(img):
    """Число из поля. Одиночную цифру распознавание Windows не видит совсем, а в мелком тексте теряет запятую и минус. Поэтому показываем ему
    текст три раза подряд и берём то, на чём сошлось большинство, а точку и минус ставим сами — по форме символов."""
    from PIL import Image
    c = text_pic(img)
    if c is None:
        return ''
    if c.width > c.height * 14 or c.height > 60:
        return ocr(img)      # не одно число, а кусок экрана
    k = 5 if c.height < 12 else 4 if c.height < 20 else 2
    c = c.resize((c.width * k, c.height * k), Image.LANCZOS); h = c.height
    def read(pics, gap):      # [кусочки одного числа] ×3 в строку → то, что повторилось
        w = sum(q.width for q in pics) + gap * (len(pics) - 1); big = max(12, int(h * 0.7))
        W = Image.new('L', ((w + big) * 3 + 60, h + 80), 255); x = 30
        for _ in range(3):
            for q in pics: W.paste(q, (x, 40)); x += q.width + gap
            x += big - gap
        t = _ocr_raw(W); q = ''.join(a for a in t if a.isalnum() or a in '|$%').translate(LOOK)
        if not q or len(q) % 3: return '', t
        n = len(q) // 3; return ''.join(max((q[a], q[a + n], q[a + 2 * n]), key=[q[a], q[a + n], q[a + 2 * n]].count) for a in range(n)), t
    def join(sh, digits):
        it = iter(digits); return ''.join(next(it) if x == 'x' else x for x in sh)
    seen = set()
    for cut in (128, 90, 160):      # одни цифры, без точек и минусов: на них распознавание и спотыкается
        sp = []; sh = shapes(c, cut, sp)
        if not sp or len(sp) > 12 or tuple(sp) in seen: continue
        seen.add(tuple(sp)); d, _ = read([c.crop((max(0, a - 1), 0, min(c.width, b + 1), h)) for a, b in sp], max(2, h // 9))
        if d and len(d) == len(sp): return join(sh, d)
    d, t = read([c], 0)      # символы слиплись — показываем как есть
    for cut in (128, 90, 160, 60, 40):
        sh = shapes(c, cut)
        if d and sh.count('x') == len(d): return join(sh, d)
    parts = t.split(); t = (max(parts, key=parts.count) if len(parts) == 3 else ocr(img) or d).translate(LOOK)
    m = re.match(r'[-−–+.\s]*(?=\d)', t)      # знак и тут ставим по форме: спутать минус — значит спутать лонг с шортом
    return ('-' if shapes(c, 128)[:1] == '-' else '') + t[m.end():] if m else t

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

# ---------------------------------------------------------------- ряд одинаковых стаканов
FIELDS = ('pos', 'price', 'pnlp', 'pnlu', 'coin')
def find_grid(img, old=0):
    """Сколько одинаковых стаканов стоит в ряд в выделенной области: ищем шаг, с которым картинка повторяется слева направо. 1 — ряда нет.
    old — сколько их было: пока картинка и к нему подходит, считаем, что ничего не изменилось."""
    from PIL import Image
    w, h = img.size
    if w < 200 or h < 100:
        return 1
    W = min(w, 1600); im = img.convert('RGB').resize((W, 24), Image.BOX); L = []
    for ch in im.split():      # полосы по высоте × 3 цвета: у каждой свой узор вдоль ряда
        b = ch.tobytes()
        for y in range(3, 21, 3):
            r = b[y * W:(y + 1) * W]; m = sum(r) / W; v = [x - m for x in r]; e = sum(x * x for x in v)
            if e > W * 30: L.append((v, e))
    if not L:
        return 1
    def score(p):
        return sum(sum(a * b for a, b in zip(v, v[p:])) / (e * (W - p) / W) for v, e in L) / len(L)
    best = {}; fit = 0
    for n in range(2, 31):
        p = W / n
        if w / n < 50: break
        v = max(score(q) for q in range(round(p * (1 - .25 / n)), round(p * (1 + .25 / n)) + 1))
        if n == old: fit = v
        # у настоящего повтора между соседями есть провал; у просто широких пятен похожесть падает плавно
        if v > 0.3 and min(score(round(p * k)) for k in (.35, .5, .65)) < v - 0.25: best[n] = v
    top = max(best.values(), default=0)
    if old > 1 and top > 0.35 and fit >= top * 0.5: return old
    return max(n for n, v in best.items() if v >= top * 0.75) if top > 0.35 else 1

def split(ws):
    """Стакан из настроек → то, за чем следим. Ряд из N стаканов превращается в N отдельных: поля отмечают один раз в любом из них,
    в остальных они стоят на том же месте."""
    n = int(ws.get('grid') or 1)
    if n < 2 or not ws.get('crop'):
        return [ws]
    x, y, w, h = ws['crop']; pw = w / n; out = []
    for i in range(n):
        l = round(x + i * pw); v = dict(ws, id='%s#%d' % (ws['id'], i + 1), name='%s №%d' % (ws.get('name', ''), i + 1), up=ws['id'], crop=[l, y, min(round(pw), x + w - l), h])
        for k in FIELDS:
            r = ws.get(k)
            if not r: continue
            j = min(n - 1, max(0, int((r[0] + r[2] / 2 - x) // pw))); v[k] = [r[0] + round((i - j) * pw), r[1], r[2], r[3]]
            if r[2] > pw * 1.1: v[k] = None      # поле шире одного стакана — это не поле
        v['base'], v['base_pic'] = (ws.get('bases') or {}).get(str(i + 1)) or (ws.get('base', ''), ws.get('base_pic', ''))
        out.append(v)
    return out

_exe = {}
OWN = os.path.basename(sys.executable or '').lower()      # окно самой TradeCam
WEB = {'chrome.exe', 'msedge.exe', 'firefox.exe', 'browser.exe', 'opera.exe', 'brave.exe', 'vivaldi.exe', 'arc.exe', 'chromium.exe'}
# в этих окнах терминала почти наверняка нет: сама программа такое окно терминалом не назначит, только если поле обвели в нём руками
NOT_TERM = WEB | {'explorer.exe', 'applicationframehost.exe', 'windowsterminal.exe', 'cmd.exe', 'telegram.exe', 'ayugram.exe', 'discord.exe', 'whatsapp.exe', 'vlc.exe', 'mpc-hc64.exe', 'mpc-be64.exe',
                  'potplayermini64.exe', 'obs64.exe', 'spotify.exe', 'steamwebhelper.exe', 'notepad.exe', 'taskmgr.exe', 'claude.exe'}
_u32 = None
def _user32():
    global _u32
    if _u32: return _u32
    import ctypes
    from ctypes import wintypes as w
    u = ctypes.WinDLL('user32')
    u.WindowFromPoint.restype = u.GetAncestor.restype = w.HWND; u.WindowFromPoint.argtypes = [w.POINT]; u.GetAncestor.argtypes = [w.HWND, w.UINT]
    u.GetWindowThreadProcessId.argtypes = [w.HWND, ctypes.POINTER(w.DWORD)]; u.GetClassNameW.argtypes = [w.HWND, w.LPWSTR, ctypes.c_int]; u.IsWindow.argtypes = [w.HWND]
    _u32 = u; return u

def win_at(x, y):
    """Чьё окно сейчас видно в этой точке экрана → ('tiger.exe', номер окна). ('', 0) — это не Windows"""
    if not IS_WIN:
        return '', 0
    try:
        import ctypes
        from ctypes import wintypes as w
        u = _user32(); k = ctypes.WinDLL('kernel32')
        k.OpenProcess.restype = w.HANDLE; k.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]; k.CloseHandle.argtypes = [w.HANDLE]
        k.QueryFullProcessImageNameW.argtypes = [w.HANDLE, w.DWORD, w.LPWSTR, ctypes.POINTER(w.DWORD)]
        hw = u.WindowFromPoint(w.POINT(int(x), int(y))); hw = u.GetAncestor(hw, 2) or hw; t = time.time()      # 2 — главное окно: страница внутри него принадлежит другому процессу
        pid = w.DWORD(); u.GetWindowThreadProcessId(hw, ctypes.byref(pid)); c = _exe.get(pid.value)
        if c and t - c[0] < 30:
            return c[1], hw or 0
        h = k.OpenProcess(0x1000, False, pid.value); name = ''; b = ctypes.create_unicode_buffer(1024)
        if h:
            n = w.DWORD(1024)
            if k.QueryFullProcessImageNameW(h, 0, b, ctypes.byref(n)): name = os.path.basename(b.value).lower()
            k.CloseHandle(h)
        if not name:      # имя программы не дали — отличаем её хотя бы по виду окна
            u.GetClassNameW(hw, b, 1024); name = '?' + b.value.lower()
        _exe[pid.value] = (t, name); return name, hw or 0
    except Exception as e:
        log('win_at', e); return '', 0

def exe_at(rect):
    return win_at(rect[0] + rect[2] / 2, rect[1] + rect[3] / 2)[0]

def owners(rect):
    """Чьи окна видны в этом месте → [(программа, какую долю занимает)], с самой большой."""
    from collections import Counter
    x, y, w, h = rect; c = Counter(win_at(x + w * (i + .5) / 16, y + h * (j + .5) / 9)[0] for i in range(16) for j in range(9))
    return [(n, k / 144) for n, k in c.most_common()]

def covered(rect):
    """Закрывает ли окно TradeCam это место экрана (хотя бы частично)."""
    x, y, w, h = rect
    return any(win_at(x + w * i / 8, y + h * j / 8)[0] == OWN for i in (1, 3, 5, 7) for j in (1, 4, 7))

def foreign(ws):
    """Над полем позиции сейчас не терминал, а другое окно?"""
    p = ws['pos']; on, hw = win_at(p[0] + p[2] / 2, p[1] + p[3] / 2)
    if not on: return False
    if on == OWN or on != ws.get('exe'): return True
    # терминал открыт в браузере: ютуб в соседнем окне того же браузера — тоже чужое окно
    return bool(on in WEB and ws.get('hwnd') and hw != ws['hwnd'] and _user32().IsWindow(ws['hwnd']))

def like_field(im):
    """Похоже ли на поле терминала: ровный фон и на нём текст. Кусок видео или фотографии — нет."""
    from PIL import Image
    from collections import Counter
    im = im.convert('RGB')
    if im.width * im.height > 6000: im = im.resize((min(im.width, 120), min(im.height, 50)), Image.NEAREST)
    b = im.tobytes(); px = list(zip(b[::3], b[1::3], b[2::3])); q = Counter(px).most_common(1)[0][0]
    return sum(abs(p[0] - q[0]) < 4 and abs(p[1] - q[1]) < 4 and abs(p[2] - q[2]) < 4 for p in px) >= len(px) * .3      # у терминала фон одного цвета точь-в-точь, у видео он всегда плывёт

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
    """Что известно про стакан. Сделка — когда в поле позиции не то, что было без сделки."""
    def __init__(self, ws):
        self.ws = ws; self.open = False; self.cnt_on = 0; self.cnt_off = 0; self.key = self.pick_key(ws)
        self.trade = None; self.first = {}; self.t_first = 0; self.t_read = 0; self.imgs = {}
        self.looked = False; self.p0 = None; self.n0 = None      # что было в поле при запуске: картинка и число
        self.flat = 0; self.vals = {}; self.noisy = False; self.note = ''; self.base = None
        if ws.get('base_pic'):
            try:
                from PIL import Image
                self.base = Image.open(io.BytesIO(base64.b64decode(ws['base_pic']))).convert('L')
            except Exception as e:
                log('base_pic', e)
    @staticmethod
    def pick_key(ws):
        return json.dumps([ws.get('pos'), ws.get('base'), ws.get('base_pic')])

    def forget(self):      # сделки не было
        self.open = False; self.trade = None; self.cnt_on = self.cnt_off = 0; self.imgs = {}

    def in_trade(self, pic, num, txt, now):
        """→ True, если сейчас есть позиция"""
        base = parse_num(self.ws.get('base') or '')
        if not self.looked:      # первый взгляд: с чем бы программу ни включили, сделку она начинает считать с этого места
            self.looked = True; self.p0, self.n0 = pic, num
            if num: self.note = 'При запуске в поле позиции было «%s» — считаю, что это без сделки' % txt.strip()
            return False
        empty = pic is None or num == 0
        if empty or (self.base is not None and same_pic(pic, self.base)) or (base is not None and num == base) or (not self.n0 and same_pic(pic, self.p0)):
            self.flat += 1
            if self.flat == 3:
                self.vals = {}; self.noisy = False
                if empty and self.n0: self.p0 = self.n0 = None      # включили посреди сделки, и она закрылась
                self.note = ''
            return False
        self.flat = 0
        if self.n0 and (same_pic(pic, self.p0) or num == self.n0):
            return False
        if num is None:      # что-то написано, но не прочиталось. Включили посреди сделки — значит, она закрылась и это прочерк
            if not self.n0: return True
            self.p0, self.n0, self.note = pic, None, ''; return False
        self.vals[num] = now; self.vals = {k: t for k, t in self.vals.items() if now - t < 60}
        if len(self.vals) >= 8 or (self.noisy and len(self.vals) >= 3):
            self.noisy = True; self.note = 'Числа в поле позиции всё время меняются — похоже, туда попала цена, PnL или лента. Выделите только размер позиции'
            return False
        self.noisy = False; return True

class Engine:
    def __init__(self):
        self.seen = {}      # что уже разглядели в областях видео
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

    def wss(self):
        return [v for w in self.cfg['workspaces'] for v in split(w)]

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
            self.state = {w['id']: WsState(w) for w in self.wss()}
            self.gen += 1; self.running = True; self.status = self.idle()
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

    def idle(self):
        ws = [w for w in self.cfg['workspaces'] if w.get('crop')]; no = [w.get('name', '') for w in ws if not any(v.get('pos') for v in split(w))]
        if ws and len(no) == len(ws): return 'Запись идёт, но сделки не ловлю: не отмечено «Поле позиции»'
        h = [(w.get('name', ''), self.hold(w)) for w in ws if w.get('pos')]; h = [x for x in h if x[1]]
        if h: return 'Сделки не ловлю (%s): %s' % h[0]
        return 'Запись идёт · жду сделку' + (' (кроме: %s — нет поля позиции)' % ', '.join(no) if no else '')

    def not_trade(self):
        """Кнопка «Я не в сделке»: то, что сейчас в поле позиции, запоминаем как «без сделки»."""
        n = 0
        for wid, st in list(self.state.items()):
            if st.open:
                self.remember_empty(st.ws); st.forget(); n += 1
                self.ev('%s: это была не сделка — запомнил, как выглядит поле без неё' % st.ws.get('name', ''))
        self.sync(); self.status = self.idle(); return n

    def remember_empty(self, ws):
        im = grab(ws['pos']); p = text_pic(im); t = self.field(ws, 'pos', im); s = ''
        if p is not None:
            b = io.BytesIO(); p.save(b, 'PNG'); s = base64.b64encode(b.getvalue()).decode()
        up = next((w for w in self.cfg['workspaces'] if w['id'] == ws.get('up')), None)
        if up: up.setdefault('bases', {})[ws['id'].split('#')[1]] = [t, s]      # стакан из ряда: у каждого своё «без сделки»
        else: ws['base'], ws['base_pic'] = t, s
        save_cfg(self.cfg); return t

    def on(self, gen):
        return self.running and self.gen == gen

    def sync(self):
        """Стаканы изменили в настройках на ходу. Если поменялась область записи, сторож перезапустит её, когда не будет сделки."""
        if self.running:
            old = self.state; new = {}
            for w in self.wss():
                st = old.get(w['id'])
                if st is None or st.key != WsState.pick_key(w): st = WsState(w)      # поле позиции или «пустое» поменяли — смотрим на него заново
                st.ws = w; new[w['id']] = st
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
        txt = (ocr if k == 'coin' else ocr_num)(im); self.cache[(ws['id'], k)] = (raw, txt); return txt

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
            rows = {}
            for wid, st in list(self.state.items()):
                if st.ws.get('pos'): rows.setdefault(st.ws.get('up') or wid, []).append((wid, st))
            for g in rows.values():
                im = None
                if len(g) > 1:      # ряд стаканов снимаем одной полоской, а не по разу на каждый
                    r = [st.ws['pos'] for _, st in g]; x, y = min(a[0] for a in r), min(a[1] for a in r)
                    try: im = grab([x, y, max(a[0] + a[2] for a in r) - x, max(a[1] + a[3] for a in r) - y])
                    except Exception as e: log('row', repr(e)); continue
                for wid, st in g:
                    a = st.ws['pos']
                    try: self._tick(wid, st, time.time(), im and im.crop((a[0] - x, a[1] - y, a[0] - x + a[2], a[1] - y + a[3])))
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

    def _tick(self, wid, st, now, im=None):
        """Один взгляд на стакан. Пока сделки нет, следим только за полем позиции; остальные поля обновляем раз в 5 секунд для вкладки «Запись»."""
        ws = st.ws; live = self.live.setdefault(wid, {}); live.pop('err', None)
        if not st.open:
            h = self.hold(ws)
            if h: live['note'] = 'Сделки не ловлю: ' + h; st.cnt_on = 0; return
        if foreign(ws):
            live['note'] = 'Поле позиции закрыто другим окном — жду, пока снова увижу терминал'; st.cnt_on = 0; return
        try:
            im = im or grab(ws['pos'])
        except Exception as e:
            live['err'] = str(e)[:120] or type(e).__name__; return      # экран сейчас не прочитать (заблокирован, окно UAC) — это не выход из сделки
        if not like_field(im):
            live['note'] = 'В поле позиции сейчас картинка, а не цифры — это не похоже на терминал'; st.cnt_on = 0; return
        r = self.read_ws(ws, ('pos',), {'pos': im}); live.update(r); pos = r.get('pos')
        active = st.in_trade(text_pic(im), pos, r.get('pos_t', ''), now); live['note'] = st.note
        if st.noisy and st.open:
            st.forget(); self.status = self.idle(); self.ev('%s: %s' % (ws.get('name', ''), st.note)); return
        if active: st.cnt_on += 1; st.cnt_off = 0
        else: st.cnt_off += 1; st.cnt_on = 0
        name = ws.get('name', '')
        if not st.open:
            if active and st.cnt_on == 1:
                st.t_first = now; st.first = self.read_ws(ws, ('price', 'coin')); live.update(st.first)      # цена входа — с первого же кадра
            elif active:
                f = st.first; st.open = True; st.imgs = {}; st.t_read = 0
                st.trade = {'id': '%d' % (now * 1000), 'ws': wid, 'ws_name': name, 't0': st.t_first - 0.3,
                            'side': 0 if pos is None else -1 if pos < 0 else 1, 'qty': abs(pos or 0), 'qty_max': abs(pos or 0), 'entry': f.get('price'),
                            'coin': f.get('coin') or ws.get('coin_fixed', ''), 'pnlp': None, 'pnlu': None}
                self.status = 'Сделка идёт · %s' % (st.trade['coin'] or name)
                self.ev('Вход: %s %s, позиция %s' % (st.trade['coin'] or name, 'не прочиталась' if pos is None else 'лонг' if pos > 0 else 'шорт', '' if pos is None else pos))
            elif now - st.t_read >= 5 and not ws.get('up'):
                st.t_read = now; live.update(self.read_ws(ws, ('price', 'pnlp', 'pnlu', 'coin')))
        elif active:
            tr = st.trade; tr['qty_max'] = max(tr['qty_max'], abs(pos or 0))
            if pos and not tr['side']: tr['side'] = -1 if pos < 0 else 1
            # снимок полей — на каждом шаге (дёшево), распознавание — раз в секунду; последний снимок прочитаем на выходе
            keys = [k for k in ('price', 'pnlp', 'pnlu') if ws.get(k)] + (['coin'] if ws.get('coin') and not tr.get('coin') else [])
            st.imgs = {k: grab(ws[k]) for k in keys}
            if now - st.t_read >= 1:
                st.t_read = now; o = self.read_ws(ws, keys, st.imgs); live.update(o); self._upd(tr, o)
        elif st.cnt_off >= 3:
            st.open = False; tr = st.trade; st.trade = None
            self._upd(tr, self.read_ws(ws, list(st.imgs) or ('price', 'pnlp', 'pnlu'), st.imgs)); st.imgs = {}
            tr['t1'] = now - 0.9; tr['exit'] = tr.get('last_price')
            self._finish(tr, ws); self.status = self.idle()

    def _finish(self, tr, ws):
        dur = tr['t1'] - tr['t0']
        if dur < float(self.cfg.get('min_trade_sec', 1)):
            self.ev('Слишком короткая сделка (%.1f с) — пропускаю' % dur); return
        e, x, s, q = tr.get('entry'), tr.get('exit'), tr['side'], tr['qty_max']
        if e and x and s:
            if tr.get('pnlp') is None: tr['pnlp'] = (x / e - 1) * 100 * s
            if tr.get('pnlu') is None and q: tr['pnlu'] = (x - e) * q * s
        tr['vol'] = (e or 0) * q
        tr['dur'] = dur; tr['status'] = 'queued'; tr['mon'] = ws.get('mon')
        with self.lock:
            self.trades.insert(0, tr); save_trades(self.trades)
        self.queue.append(tr['id'])
        self.ev('Выход: %s, %.1f с, результат %s' % (tr.get('coin') or '', dur, ('%+.2f%%' % tr['pnlp']) if tr.get('pnlp') is not None else '—'))

    def manual_clip(self, wid, sec=30):
        """Кнопка «Клип последних N секунд» — без распознавания сделки."""
        ws = next((w for w in self.wss() + self.cfg['workspaces'] if w['id'] == wid), None)
        if not ws or not ws.get('crop'):
            return False
        now = time.time()
        tr = {'id': '%d' % (now * 1000), 'ws': wid, 'ws_name': ws.get('name', ''), 't0': now - sec + self.cfg['pre_sec'], 't1': now - 1 - self.cfg['post_sec'],
              'side': 0, 'qty': 0, 'qty_max': 0, 'coin': ws.get('coin_fixed', ''), 'manual': 1, 'dur': sec, 'status': 'queued', 'mon': ws.get('mon')}
        with self.lock:
            self.trades.insert(0, tr); save_trades(self.trades)
        self.queue.append(tr['id']); return True

    def hold(self, ws):
        """Почему сделки этого стакана пока нельзя ловить. '' — можно. Лучше промолчать, чем снять ролик про ютуб."""
        c = ws.get('crop')
        if ws.get('repick'):
            return ws['repick']
        if IS_WIN and not ws.get('exe'):
            o = self.seen.get(ws.get('up') or ws['id'], {}).get('over')
            return 'не знаю, какое окно — терминал' + (' (в области видео сейчас: %s)' % ', '.join(o) if o else '') + '. Откройте его так, чтобы сверху ничего не лежало, или обведите «Поле позиции» заново'
        if c and 'grid' not in ws and c[2] > c[3] * 1.2:
            o = self.seen.get(ws.get('up') or ws['id'], {}).get('over')
            return 'не могу посчитать стаканы' + (', терминал закрывает %s' % ', '.join(o) if o else '') + '. Уберите окна, которые лежат сверху, или задайте число сами в «Стаканах» кнопками − и +'
        return ''

    def _look(self):
        """Разбираемся, что на экране: какая программа — терминал и сколько в области видео стаканов. Только когда терминал виден целиком."""
        for w in self.cfg['workspaces']:
            c, p, wid = w.get('crop'), w.get('pos'), w['id']
            if not c: continue
            o = owners(c); top, part = o[0]; m = self.seen.setdefault(wid, {'miss': 0, 'diff': None, 't': time.time()}); term = w.get('exe') or ''
            m['over'] = [{OWN: 'TradeCam', 'explorer.exe': 'рабочий стол или панель задач'}.get(n, n) for n, _ in o if n != term][:3] if len(o) > 1 or top == OWN or (term and top != term) else []
            if self.status.startswith('Сделки не ловлю'): self.status = self.idle()
            if part < .85 or top == OWN: continue      # мелочь поверх (подсказка, уголок чата) не мешает
            if p and not w.get('exe') and top:      # настройка из старой версии: программу тогда не запоминали
                e = top if inside(c, p) else exe_at(p)
                if e in NOT_TERM or e == OWN: continue
                w['exe'] = e; save_cfg(self.cfg); self.sync(); self.status = self.idle(); self.ev('%s: терминал — это %s, на другие окна не смотрю' % (w.get('name', ''), e))
            if top and top != (w.get('exe') or top): continue
            if top in NOT_TERM and not w.get('exe'): continue
            if any(s.open for s in list(self.state.values()) if s.ws.get('up', s.ws['id']) == wid): continue
            t = time.time(); old = w.get('grid')
            if old is None:
                n = find_grid(grab(c)); m['miss'] += n < 2 and part == 1      # «ряда нет» решаем, только когда ничего не загораживает
                if n > 1 or m['miss'] >= 3: self.set_grid(w, n, bool(p) and n > 1)
            elif w.get('auto') and old > 1 and (t - m['t'] >= 60 or m['diff']):      # в терминале могли добавить или убрать стаканы
                m['t'] = t; n = find_grid(grab(c), old); same = n > 1 and n == m['diff']; m['diff'] = n if n > 1 and n != old else None
                if same and n != old: self.set_grid(w, n, bool(p)); m['diff'] = None

    def set_grid(self, w, n, repick):
        old = w.get('grid'); w['grid'] = n; w['auto'] = 1; w['bases'] = {}
        if repick:      # поле отмечали при другом виде терминала: оно могло уехать на график или в соседний стакан
            w['repick'] = ('стаканов было %d, стало %d' % (old, n) if old and old > 1 else 'в области видео ряд из %d стаканов' % n) + '. Обведите «Поле позиции» заново в любом из них'
        save_cfg(self.cfg); self.sync(); self.status = self.idle()
        if n > 1: self.ev('%s: вижу ряд из %d стаканов, слежу за каждым отдельно' % (w.get('name', ''), n))

    def _cleanup_loop(self, gen):
        while self.on(gen):
            try:
                try:
                    self._look()
                except Exception as e:
                    log('rows', repr(e))      # экран не прочитался — запись от этого страдать не должна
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
    L = [(k, fmt_price(tr[v])) for k, v in (('ENTRY', 'entry'), ('EXIT', 'exit')) if tr.get(v) is not None] + [('TIME', fmt_dur(tr.get('dur', 0))),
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
    ws = next((w for x in cfg['workspaces'] for w in split(x) + [x] if w['id'] == tr['ws']), None)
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
