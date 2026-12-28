# -*- coding: utf-8 -*-
"""Проверка движка TradeCam без Windows: python3 tradecam/tests/check.py (нужны ffmpeg и pillow). Экран и распознавание текста — поддельные,
запись, буфер, слежение за сделкой и монтаж — настоящие."""
import os, sys, time, tempfile, threading, subprocess, shutil
TMP = tempfile.mkdtemp(prefix='tradecam_'); os.environ['HOME'] = os.environ['APPDATA'] = TMP
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src'))
import engine as E
from PIL import Image

bad = 0
def ok(name, cond, info=''):
    global bad
    print('  OK  ' if cond else ' FAIL ', name, '' if cond else info, flush=True); bad += not cond

MON = {'i': 1, 'left': 0, 'top': 0, 'width': 1920, 'height': 1080}
MON2 = {'i': 2, 'left': 1920, 'top': -200, 'width': 2560, 'height': 1440}
E.monitors = lambda: [dict(MON), dict(MON2)]
E.dda_map = lambda mons: ({1: 0, 2: 1}, '')
E._enc_cache = []                      # видеокарты нет: кодирует процессор
CROP = [600, 100, 400, 700]

# «экран»: синий, область стакана красная. Способ gpu/dl «не заводится», gdi работает
BROKEN = {'gpu', 'dl'}
def fake_input(mode, enc, idx, mon, reg, fps, cursor):
    if mode in BROKEN: return ['-f', 'lavfi', '-i', 'nosuchfilter']
    x, y, w, h = reg; c = CROP
    return ['-re', '-f', 'lavfi', '-i', 'color=blue:s=%dx%d:r=%d,drawbox=x=%d:y=%d:w=%d:h=%d:c=red:t=fill,crop=%d:%d:%d:%d' %
            (mon['width'], mon['height'], fps, c[0] - mon['left'], c[1] - mon['top'], c[2], c[3], w, h, x, y)]
real_input = E.rec_input; E.rec_input = fake_input

def wait(f, sec):
    t = time.time()
    while time.time() - t < sec:
        if f(): return True
        time.sleep(0.1)
    return False
def ffmpegs():
    r = subprocess.run(['pgrep', '-af', 'ffmpeg'], capture_output=True, text=True).stdout.splitlines()
    return [l for l in r if TMP in l]

def t_region():
    print('Область записи')
    ok('только стакан', E.rec_region(MON, [CROP]) == [600, 100, 400, 700])
    ok('второй монитор со сдвигом', E.rec_region(MON2, [[2021, -101, 501, 601]]) == [100, 98, 502, 602], E.rec_region(MON2, [[2021, -101, 501, 601]]))
    ok('два стакана — общий прямоугольник', E.rec_region(MON, [CROP, [1200, 50, 300, 300]]) == [600, 50, 900, 750])
    r = E.rec_region(MON, [[1900, 1070, 15, 8]]); ok('крошечная у края растёт внутрь экрана', r == [1600, 840, 320, 240], r)
    ok('вылезла за экран — обрезается', E.rec_region(MON, [[-50, -50, 5000, 5000]]) == [0, 0, 1920, 1080])
    ok('не на этом мониторе — не пишем', E.rec_region(MON, [[3000, 100, 400, 400]]) is None)
    a = [[10, 10, 101, 99], [400, 300, 77, 55]]; u = E.rec_region(MON, a)
    ok('каждый стакан целиком внутри общей области', all(E.inside(u, E.rec_region(MON, [c], (2, 2))) for c in a))

def t_cmd():
    print('Способы записи')
    c = E.rec_chain({'grab': 'ddagrab'}, ['h264_nvenc', 'h264_qsv'])
    ok('от лёгкого к надёжному', c == [('gpu', 'h264_nvenc'), ('gpu', 'h264_qsv'), ('dl', 'h264_nvenc'), ('dl', 'libx264'), ('gdi', 'h264_nvenc'), ('gdi', 'libx264')], c)
    ok('выбран обычный захват — GPU не трогаем', E.rec_chain({'grab': 'gdigrab'}, []) == [('gdi', 'libx264')])
    s = real_input('gpu', 'h264_nvenc', 1, MON2, [100, 98, 502, 602], 30, 0)[3]
    ok('напрямую: без выгрузки кадра', 'hwdownload' not in s and 'video_size=502x602:offset_x=100:offset_y=98' in s, s)
    g = real_input('gdi', 'libx264', 1, MON2, [100, 98, 502, 602], 30, 0); ok('обычный: координаты рабочего стола', g[g.index('-offset_x') + 1] == '2020' and g[g.index('-offset_y') + 1] == '-102', g)

def t_segments():
    print('Буфер после 10 часов')
    r = E.MonRec(dict(MON, i=7), [0, 0, 320, 240], dict(E.DEFAULTS), TMP); r.run = 1; r.t0 = time.time() - 36000
    with open(r._list(), 'w') as f:
        for i in range(18000): f.write('s1_%06d.ts,%.6f,%.6f\n' % (i, i * 2, i * 2 + 2))
    r.cleanup(time.time() - 240); n = len(r.segments()); t = time.process_time()
    for _ in range(50): r.segments()
    ms = (time.process_time() - t) / 50 * 1e3; ok('в памяти только живые куски (%d), чтение %.2f мс' % (n, ms), 118 <= n <= 122 and ms < 2, (n, ms))
    with open(r._list(), 'a') as f: f.write('s1_018000.ts,36000.0,36002.0\ns1_018001.ts,360')
    ok('недописанная строка подождёт', len(r.segments()) == n + 1)
    with open(r._list(), 'a') as f: f.write('02.0,36004.0\n')
    ok('дописалась — подхватили', len(r.segments()) == n + 2 and abs(r.segments()[-1][2] - r.t0 - 36004) < .01)

def t_detect():
    print('Слежение за сделкой')
    F = {'pos': '0', 'price': '100', 'pnlu': ''}; calls = []
    def grab(rect):
        k = rect[0]; im = Image.new('RGB', (40, 20), (0, 0, 0)); im.info['t'] = (k, F[k])
        im.putpixel((0, 0), tuple(abs(hash((k, F[k]))) >> s & 255 for s in (0, 8, 16))); return im
    def ocr(im): calls.append(im.info['t'][0]); return im.info['t'][1]
    g0, o0 = E.grab, E.ocr; E.grab, E.ocr = grab, ocr
    try:
        e = E.Engine(); e.cfg = dict(E.DEFAULTS, workspaces=[]); w = {'id': 'w', 'name': 'С1', 'mon': 1, 'pos': ['pos'], 'price': ['price'], 'coin_fixed': 'EVAAUSDT'}
        st = E.WsState(w); done = []; e._finish = lambda tr, ws: done.append(tr); now = 1000.0
        def tick(n=1):
            nonlocal now
            for _ in range(n): now += .3; e._tick('w', st, now)
        for i in range(200): F['price'] = str(100 + i); tick()
        ok('минута без сделки: распознаваний %d вместо 400' % len(calls), len(calls) <= 14, len(calls))
        F.update(pos='-505,61', price='2,409'); tick(); F['price'] = '2,5'; tick(); tr = st.trade
        ok('вход: шорт по цене первого кадра', st.open and tr['side'] == -1 and tr['entry'] == 2.409 and tr['qty'] == 505.61, tr)
        ok('время входа — первый кадр', abs(tr['t0'] - (now - .6)) < .01)
        calls.clear()
        for i in range(100): F['price'] = '2,%03d' % (400 - i); tick()
        ok('30 секунд в сделке: распознаваний %d вместо 200' % len(calls), len(calls) <= 32, len(calls))
        F['price'] = '2,201'; tick(); F['pos'] = '0'; F['price'] = '9,9'; tick(3)
        ok('выход: последняя цена до закрытия', done and done[0]['exit'] == 2.201 and not st.open, done)
        F['pos'] = '7'; tick(2)
        def boom(rect): raise OSError('экран заблокирован')
        E.grab = boom; tick(10); ok('экран заблокирован — сделка не закрылась', st.open and len(done) == 1)
        E.grab = grab; F['pos'] = '0'; tick(3); ok('короткая сделка закрылась с ценой', len(done) == 2 and done[1]['exit'] is not None, done[-1])
    finally: E.grab, E.ocr = g0, o0

def t_record():
    print('Запись, перезапуски и монтаж')
    e = E.Engine(); c = e.cfg = dict(E.DEFAULTS, monitors=[1, 2], out_dir=os.path.join(TMP, 'out'), pre_sec=1, post_sec=1, brand='test',
        workspaces=[{'id': 'w', 'name': 'С1', 'mon': 1, 'crop': CROP}])
    r = []; th = [threading.Thread(target=lambda: r.append(e.start())) for _ in range(3)]
    [t.start() for t in th]; [t.join() for t in th]; rec = e.recs[1]
    ok('монитор без стакана не пишется', list(e.recs) == [1])
    ok('GPU не завёлся — перешли на рабочий способ', wait(lambda: rec.mode == 'gdi' and len(rec.segments()) >= 1, 12), (rec.mode, rec.err))
    ok('три запуска подряд — одна запись', r == [True] * 3 and len(ffmpegs()) == 1, ffmpegs())
    ok('способ запомнен', wait(lambda: E._good_mode.get(1) == ('gdi', 'libx264'), 7))
    n = len(rec.segments()); rec.p.kill()
    ok('ffmpeg убили — запись вернулась, старые куски целы', wait(lambda: rec.run > 1 and rec.alive() and len(rec.segments()) > n and rec.mode == 'gdi' and rec.t0 > 0 and os.path.exists(rec.segments()[0][0]) and rec.fresh >= 2, 25), (rec.mode, rec.err, rec.run))
    old = [t for t in threading.enumerate()]
    now = time.time(); tr = {'id': 'x', 'ws': 'w', 'ws_name': 'С1', 't0': now - 2.5, 't1': now - 1.2, 'side': 1, 'qty': 1, 'qty_max': 1, 'coin': 'EVAAUSDT', 'dur': 1.3,
                             'entry': 2.4, 'exit': 2.5, 'pnlp': 4.1, 'pnlu': .1, 'vol': 2.4, 'status': 'queued'}
    e.trades.insert(0, tr); e.queue.append('x')
    done = wait(lambda: tr['status'] in ('done', 'error'), 30); ok('ролик смонтирован', done and tr['status'] == 'done', tr.get('err'))
    if tr['status'] == 'done':
        f = os.path.join(TMP, 'f.png'); subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', '1', '-i', tr['video'], '-frames:v', '1', f]); im = Image.open(f).convert('RGB')
        ok('1080×1920', im.size == (1080, 1920), im.size)
        px = [im.getpixel(q) for q in ((540, 960), (250, 960), (830, 960), (540, 500), (540, 1400))]
        ok('в кадре ровно область стакана, без соседнего экрана', all(p[0] > 180 and p[2] < 60 for p in px), px)
    c['workspaces'].append({'id': 'w2', 'name': 'С2', 'mon': 2, 'crop': [2000, 0, 400, 400]}); e.sync()
    ok('добавили стакан на ходу — запись сама подхватила второй монитор', wait(lambda: set(e.recs) == {1, 2} and all(x.fresh for x in list(e.recs.values())), 20), (list(e.recs), e.events[:3]))
    loops = [t for t in threading.enumerate() if t.is_alive() and getattr(t, '_target', None) and t._target.__name__ in ('_detect_loop', '_cleanup_loop')]
    ok('после перезапуска нет лишних циклов', wait(lambda: sum(t.is_alive() for t in threading.enumerate() if getattr(t, '_target', None) and t._target.__name__ in ('_detect_loop', '_cleanup_loop')) == 2, 7), len(loops))
    m = E.monitors; E.monitors = lambda: []; ok('монитор погас — запись не выключается', not e._outdated()); E.monitors = m
    e.stop(); ok('стоп закрывает все ffmpeg', wait(lambda: not ffmpegs(), 6), ffmpegs())

try:
    T = {'region': t_region, 'cmd': t_cmd, 'segments': t_segments, 'detect': t_detect, 'record': t_record}
    for k in sys.argv[1:] or T: T[k]()
finally:
    subprocess.run(['pkill', '-f', TMP]); shutil.rmtree(TMP, ignore_errors=True)
print('\nВсё зелёное' if not bad else '\nОшибок: %d' % bad); sys.stdout.flush(); os._exit(1 if bad else 0)
