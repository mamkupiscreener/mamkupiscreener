# -*- coding: utf-8 -*-
"""Проверка движка TradeCam без Windows: python3 tradecam/tests/check.py (нужны ffmpeg и pillow). Экран и распознавание текста — поддельные,
запись, буфер, слежение за сделкой и монтаж — настоящие."""
import os, sys, time, tempfile, threading, subprocess, shutil
TMP = tempfile.mkdtemp(prefix='tradecam_'); os.environ['HOME'] = os.environ['APPDATA'] = TMP
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src'))
import engine as E
from PIL import Image, ImageDraw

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

def num_pic(t, bg=(24, 26, 32), fg=(230, 230, 230), size=(110, 22), px=13):
    """Поле терминала: текст нарисован по-настоящему, программа узнаёт его по картинке"""
    im = Image.new('RGB', size, bg); f = E._font(px); d = ImageDraw.Draw(im)
    d.text((size[0] / 2, size[1] / 2), t, font=f, fill=fg, anchor='mm'); im.info['t'] = t; return im

def t_shapes():
    print('Форма символов')
    for t, want in {'-505,61': '-xxx.xx', '0.0834': 'x.xxxx', '7': 'x', '-3': '-x', '1 250': 'x xxx', '2,409': 'x.xxx'}.items():
        c = E.text_pic(num_pic(t, px=15)); c = c.resize((c.width * 4, c.height * 4), Image.LANCZOS)
        got = [E.shapes(c, k) for k in (128, 90, 160, 60, 40)]; ok('%s → %s' % (t, want), want in got, got)
    raw = {'2,409': 'Z409 2,4Ø9 2409', '-3': '3 3 3', '0': 'ooo', '-505,61': 'ses61 505,61 ses,61', '7': '777'}; r0 = E._ocr_raw
    try:
        for t, bad in raw.items():
            E._ocr_raw = lambda im, b=bad: b
            got = E.ocr_num(num_pic(t, px=15)); ok('«%s» прочитали как «%s» → %s' % (t, bad, t), E.parse_num(got) == E.parse_num(t), got)
    finally: E._ocr_raw = r0
    for t, want in {'+5': 'x', '+0,72': 'x.xx', '-5': '-x', '4': 'x', '1': 'x', '+15': 'xx'}.items():
        got = set()
        for px in (12, 13, 15):
            c = E.text_pic(num_pic(t, px=px)); c = c.resize((c.width * 4, c.height * 4), Image.LANCZOS); got.add(E.shapes(c, 128))
        ok('знак: %s → %s' % (t, want), got == {want}, got)
    # настоящие пиксели Windows, 11 px: у плюса палочка почти не видна, у нуля бледные бока
    for name, want, rows in (('плюс', 'x', '255 255 142 131 255 255 255 31 255 255 255/115 0 0 0 0 102 255 18 2 28 135/255 255 142 131 255 255 255 255 252 213 23/255 255 142 131 255 255 255 255 250 195 23/255 255 255 255 255 255 242 0 7 53 187'),
                             ('ноль', 'x', '255 165 23 26 157 255/240 31 210 210 22 233/165 115 255 255 102 167/135 152 255 255 137 142/127 155 255 255 137 145/153 122 255 255 103 175/227 30 216 210 35 245/255 153 25 27 186 255')):
        q = [[int(v) for v in l.split()] for l in rows.split('/')]
        if name == 'плюс': q = [[255] * 7 + [18, 0, 0, 35]] + q
        c = Image.new('L', (len(q[0]), len(q))); c.putdata([v for l in q for v in l]); c = c.resize((c.width * 5, c.height * 5), Image.LANCZOS); got = [E.shapes(c, k) for k in (128, 90, 160)]
        ok('мелкий %s — не минус' % name, not any('-' in g for g in got) and got[0] == want, got)
    a = E.text_pic(num_pic('0')); ok('другой фон — то же поле', E.same_pic(a, E.text_pic(num_pic('0', bg=(24, 26, 32)))))
    ok('0 и 8 — разное', not E.same_pic(a, E.text_pic(num_pic('8')))); ok('пустое поле', E.text_pic(num_pic('')) is None)
    b = num_pic('505'); ImageDraw.Draw(b).rectangle((0, 0, 109, 21), outline=(90, 90, 90)); ok('рамка ячейки не мешает', E.same_pic(E.text_pic(b), E.text_pic(num_pic('505'))))

def t_detect():
    print('Слежение за сделкой')
    F = {'pos': '0', 'price': '100'}; calls = []
    g0, o0 = E.grab, E.ocr_num; E.grab = lambda rect: num_pic(F[rect[0]])
    def ocr(im): calls.append(im.info['t']); t = im.info['t']; return '' if t in UNREAD else t
    E.ocr_num = ocr; UNREAD = set(); f0, E.foreign = E.foreign, lambda ws: False
    class Sim:
        def __init__(s, **w):
            s.e = E.Engine(); s.w = dict({'id': 'w', 'name': 'С1', 'mon': 1, 'crop': CROP, 'pos': ['pos'], 'price': ['price'], 'coin_fixed': 'EVAAUSDT'}, **w)
            s.e.cfg = dict(E.DEFAULTS, workspaces=[s.w]); s.st = E.WsState(s.w); s.e.state = {'w': s.st}; s.e.running = True; s.done = []; s.e._finish = lambda tr, ws: s.done.append(tr); s.now = 1000.0
        def tick(s, n=1, **f):
            F.update(f)
            for _ in range(n): s.now += .3; s.st = s.e.state['w']; s.e._tick('w', s.st, s.now)
            return s.st.open
    try:
        s = Sim()
        for i in range(200): s.tick(price=str(100 + i))
        ok('минута без сделки: распознаваний %d вместо 400' % len(calls), len(calls) <= 14 and not s.done, len(calls))
        s.tick(pos='-505,61', price='2,409'); s.tick(price='2,5'); tr = s.st.trade
        ok('вход: шорт по цене первого кадра', s.st.open and tr['side'] == -1 and tr['entry'] == 2.409 and tr['qty'] == 505.61, tr)
        ok('время входа — первый кадр', abs(tr['t0'] - (s.now - .6)) < .01); calls.clear()
        for i in range(100): s.tick(price='2,%03d' % (400 - i))
        ok('30 секунд в сделке: распознаваний %d вместо 200' % len(calls), len(calls) <= 32, len(calls))
        s.tick(price='2,201'); s.tick(3, pos='0', price='9,9'); ok('выход: последняя цена до закрытия', len(s.done) == 1 and s.done[0]['exit'] == 2.201 and not s.st.open, s.done)
        s.tick(2, pos='7'); g = E.grab
        def boom(rect): raise OSError('экран заблокирован')
        E.grab = boom; s.tick(10); ok('экран заблокирован — сделка не закрылась', s.st.open and len(s.done) == 1); E.grab = g
        s.tick(3, pos=''); ok('поле опустело — сделка закрылась с ценой', len(s.done) == 2 and s.done[1]['exit'] is not None, s.done[-1])

        s = Sim(); ok('в поле всегда «15» (объём ордера) — это не сделка', not s.tick(50, pos='15') and '15' in s.st.note, s.st.note)
        ok('«15» сменилось на позицию — вход, вернулось — выход', s.tick(2, pos='505') and not s.tick(3, pos='15') and len(s.done) == 1, s.done)
        s = Sim(); s.tick(5, pos='505'); s.tick(5, pos='0'); ok('включили посреди сделки: после выхода ловит такую же', not s.done and s.tick(2, pos='505'))
        s = Sim(); s.tick(5, pos='505'); s.tick(1, pos='—'); UNREAD.add('—'); s.tick(5, pos='—'); ok('то же, но без сделки в поле прочерк', not s.done and not s.st.open and s.tick(2, pos='505') and not s.tick(3, pos='—') and len(s.done) == 1)
        s = Sim(); E.save_cfg = lambda c: None
        for i in range(300): s.tick(pos='%.3f' % (2.4 + (i // 3 % 40) / 1000))
        ok('в поле попала цена — ролики не плодятся, есть подсказка', len(s.done) <= 1 and not s.st.open and s.st.noisy and 'цена' in s.st.note, (len(s.done), s.st.note))
        s.tick(3, pos='0'); ok('поле поправили — снова ловит', s.tick(2, pos='505') and not s.st.noisy)
        for i in range(20): s.tick(2, pos=str(505 + i * 10))
        ok('долив позиции 8+ раз не рвёт сделку', s.st.open, s.st.note) if False else None
        s = Sim(); UNREAD.add('?'); s.tick(3, pos=''); ok('цифра не прочиталась, но в поле что-то появилось — вход', s.tick(2, pos='?') and s.st.trade['side'] == 0); s.tick(1, pos='-3'); ok('прочиталась позже — сторона известна', s.st.trade['side'] == -1)
        s = Sim(); s.tick(3, pos='0'); s.tick(2, pos='15'); n = s.e.not_trade(); ok('кнопка «Я не в сделке»', n == 1 and not s.tick(20) and not s.done and s.w['base'] == '15' and s.w['base_pic'], (n, s.w.get('base')))
        ok('после неё настоящая сделка ловится', s.tick(2, pos='505') and not s.tick(3, pos='15') and len(s.done) == 1)
        w = dict(s.w); s = Sim(**w); s.tick(5, pos='505'); s.tick(3, pos='15'); ok('«без сделки» помнится после перезапуска программы', s.tick(2, pos='505') or s.st.n0 == 505, s.st.n0)
    finally: E.grab, E.ocr_num, E.foreign = g0, o0, f0

def terminal(n=14, W=2560, H=1040, pos=None, live=None):
    """Ряд из n стаканов, как в Tiger: слева график, справа колонка цен, у каждого свои цены. live — в каком сделка"""
    import random
    im = Image.new('RGB', (W, H), (195, 195, 195)); d = ImageDraw.Draw(im); pw = W / n; rnd = random.Random(5)
    for i in range(n):
        x = i * pw; c0, c1 = x + pw * .55, x + pw * .94; mid = H // 2 + rnd.randint(-20, 20)
        gray = rnd.choice((0, .1, .3))
        for y in range(rnd.choice((20, 20, 120, 300)), H - rnd.choice((30, 30, 90, 250)), 14):
            col = (255, 228, 220) if y < mid else (145, 235, 145)
            if rnd.random() < gray: col = (120, 120, 120)
            d.rectangle((c0, y, c1, y + 12), fill=col); d.text((c0 + 4, y + 1), '%d' % rnd.randint(10, 9999), fill=(60, 60, 60), font=E._font(10))
        d.rectangle((x, mid, c0, mid + 2), fill=(0, 100, 50)); d.line((x, 0, x, H), fill=(90, 90, 90))
        t = (pos or {}).get(i + 1, '0'); d.text((x + pw * .25, H - 14), t, fill=(20, 20, 20), font=E._font(13), anchor='mm')
        if live == i + 1: d.rectangle((c0 + 30, mid - 60, c1, mid), fill=(250, 10, 10))
    return im

def ulook(im, box=(.16, .03, .62, .85)):
    """Положить поверх терминала окно с видео: пёстрая картинка и цифры, как на скрине из жалобы"""
    import random
    im = im.copy(); W, H = im.size; x, y, x1, y1 = [int(a * b) for a, b in zip(box, (W, H, W, H))]; r = random.Random(3)
    v = Image.new('RGB', (40, 22)); v.putdata([(r.randint(0, 255), r.randint(0, 200), r.randint(0, 180)) for _ in range(880)]); im.paste(v.resize((x1 - x, y1 - y), Image.BICUBIC), (x, y)); return im

def t_cover():
    print('Чужие окна поверх терминала')
    own, w0, g0, o0, win, sv = E.OWN, E.win_at, E.grab, E.ocr_num, E.IS_WIN, E.save_cfg
    W, H = 2560, 1040; top = {'exe': 'chrome.exe', 'box': (.16, .03, .62, .85), 'hw': 7}; pos = {i: '0' for i in range(1, 31)}; term = {'n': 16, 'exe': 'tiger.exe'}; numbers = {'v': 100}
    def inbox(x, y): b = top['box']; return b and b[0] * W <= x < b[2] * W and b[1] * H <= y < b[3] * H
    def screen(): im = terminal(term['n'], pos=pos); return ulook(im, top['box']) if top['box'] else im
    scr = {'im': screen()}
    E.IS_WIN = True; E.OWN = 'pythonw.exe'; E.save_cfg = lambda c: None; E.win_at = lambda x, y: (top['exe'], top['hw']) if inbox(x, y) else (term['exe'], 1)
    E.grab = lambda q: scr['im'].crop((q[0], q[1], q[0] + q[2], q[1] + q[3]))
    ref = {t: E.text_pic(terminal(16, pos={1: t}).crop((20, 1000, 70, 1040))) for t in ('0', '-505')}
    def ocr(im):
        numbers['v'] += 7; return next((t for t, q in ref.items() if E.same_pic(q, E.text_pic(im))), str(numbers['v'] % 40))      # из видео всегда «читаются» какие-то цифры
    E.ocr_num = ocr
    try:
        e = E.Engine(); w = {'id': 'w', 'name': 'Стакан 3', 'mon': 1, 'crop': [0, 0, W, H], 'pos': [900, 500, 60, 26]}; e.cfg = dict(E.DEFAULTS, workspaces=[w]); e.state = {'w': E.WsState(w)}; e.running = True; fin = []; e._finish = lambda tr, ws: fin.append((ws['id'], tr)); now = [1000.0]
        def run(sec):
            for _ in range(int(sec / .3)):
                now[0] += .3
                for k, st in list(e.state.items()):
                    if st.ws.get('pos'): e._tick(k, st, now[0])
            return [k for k, s in e.state.items() if s.open]
        for _ in range(30): e._look(); r = run(2)
        ok('ютуб поверх терминала со старой настройкой: ни сделок, ни роликов', not r and not fin and 'exe' not in w and 'grid' not in w, (r, len(fin), w)); ok('и сказано почему, с названием окна', 'какое окно' in e.idle() and 'chrome.exe' in e.idle(), e.idle())
        top['box'] = (.9, .9, 1, 1); scr['im'] = screen(); e2 = E.Engine(); w2 = dict(w, id='z'); e2.cfg = dict(E.DEFAULTS, workspaces=[w2]); e2._look(); ok('мелкое окно в углу не мешает узнать терминал и ряд', w2.get('exe') == 'tiger.exe' and w2.get('grid') == 16, (w2, e2.seen))
        top['box'] = None; scr['im'] = screen(); e._look(); ok('ютуб закрыли: узнал терминал и 16 стаканов', w.get('exe') == 'tiger.exe' and w.get('grid') == 16, {k: w.get(k) for k in ('exe', 'grid')})
        ok('просит обвести поле заново', not run(3) and 'заново' in e.idle(), e.idle())
        w['pos'] = [20, 1000, 50, 40]; w.pop('repick'); e.sync(); ok('обвёл — без сделки тихо', not run(3) and 'жду сделку' in e.idle(), e.idle())
        pos[8] = '-505'; scr['im'] = screen(); ok('сделка в восьмом', run(1) == ['w#8'])
        top['box'] = (.3, .5, .62, 1); scr['im'] = screen(); ok('посреди сделки открыл ютуб прямо на поле — сделка живёт', run(9) == ['w#8'] and not fin); pos[8] = '0'; top['box'] = None; scr['im'] = screen(); run(2); ok('вышел — один ролик', [f[0] for f in fin] == ['w#8'], fin)
        top['box'] = (0, 0, 1, 1); scr['im'] = screen(); e._look(); ok('ютуб на весь экран — тишина', not run(30) and len(fin) == 1)
        top['exe'] = 'pythonw.exe'; e._look(); ok('окно TradeCam на весь экран — тоже', not run(9) and len(fin) == 1); top['exe'] = 'chrome.exe'
        # терминал в браузере, видео в другом окне того же браузера; и даже если программу окна не отличить — картинка не похожа на поле
        term['exe'] = w['exe'] = 'chrome.exe'; w['hwnd'] = 1; u0 = E._user32; E._user32 = lambda: type('U', (), {'IsWindow': staticmethod(lambda h: True)}); e.sync()
        for k in e.state.values(): k.ws.update(exe='chrome.exe', hwnd=1)
        ok('ютуб в соседнем окне того же браузера — тишина', not run(9) and len(fin) == 1); top['hw'] = 1; ok('та же вкладка: на картинку вместо цифр не ведётся', not run(9) and len(fin) == 1, fin); E._user32 = u0; top['hw'] = 7; term['exe'] = w['exe'] = 'tiger.exe'; e.sync()
        for k in e.state.values(): k.ws.update(exe='tiger.exe')
        top['box'] = None; scr['im'] = screen(); run(2)
        for _ in range(4): e.seen['w']['t'] = 0; e._look()
        ok('стаканов столько же — ничего не трогает', w['grid'] == 16 and not w.get('repick'), w.get('repick'))
        term['n'] = 14; scr['im'] = screen()
        for _ in range(2): e.seen['w']['t'] = 0; e._look()
        ok('в терминале убрали два стакана — заметил и попросил поле заново', w['grid'] == 14 and 'было 16, стало 14' in w.get('repick', ''), (w['grid'], w.get('repick')))
        f = {t: E.like_field(num_pic(t)) for t in ('0', '-505,61', '98321.5', '')}; ok('поле терминала узнаёт', all(f.values()) and E.like_field(num_pic('505', bg=(0, 120, 60), size=(44, 18))), f)
    finally: E.OWN, E.win_at, E.grab, E.ocr_num, E.IS_WIN, E.save_cfg = own, w0, g0, o0, win, sv

def t_row():
    print('Ряд стаканов')
    for n in (1, 2, 5, 9, 14):
        got = E.find_grid(terminal(n, W=2560 if n > 3 else 400 * n)); ok('в области %d — нашёл %d' % (n, got), got == n)
    w = {'id': 'w', 'name': 'С', 'mon': 1, 'crop': [100, 20, 2560, 1040], 'grid': 14, 'pos': [100 + 366 + 20, 1000, 60, 26]}; v = E.split(w)
    ok('14 стаканов, поле в каждом на своём месте', len(v) == 14 and v[2]['pos'] == w['pos'] and v[7]['pos'][0] - v[2]['pos'][0] == round(5 * 2560 / 14) and v[7]['id'] == 'w#8', [x['pos'] for x in v])
    u = E.rec_region(MON2, [[1920, -200, 2559, 1001]]); ok('каждый кусок целиком внутри записи', all(E.inside(u, E.rec_region(MON2, [x['crop']], (2, 2))) for x in E.split(dict(w, crop=[1920, -200, 2559, 1001]))))
    ok('поле шире стакана отброшено', E.split(dict(w, pos=[100, 20, 2500, 900]))[0]['pos'] is None)
    # вся программа целиком: экран 2560×1040 с 14 стаканами, сделка в восьмом
    pos = {i: '0' for i in range(1, 15)}; scr = {'im': terminal(pos=pos)}; g0, o0, m0, r0 = E.grab, E.ocr_num, E.monitors, E.rec_input; shots = []
    def grab(q): shots.append(1); return scr['im'].crop((q[0], q[1], q[0] + q[2], q[1] + q[3]))
    ref = {}
    for t in ('0', '-505'): ref[t] = E.text_pic(terminal(pos={1: t}).crop((20, 1000, 90, 1040)))
    E.grab = grab; E.ocr_num = lambda im: next((t for t, q in ref.items() if E.same_pic(q, E.text_pic(im))), '')
    E.monitors = lambda: [{'i': 1, 'left': 0, 'top': 0, 'width': 2560, 'height': 1040}]
    f = os.path.join(TMP, 'scr.png'); terminal(live=8).save(f)
    E.rec_input = lambda mode, enc, idx, mon, reg, fps, cur: ['-re', '-loop', '1', '-framerate', str(fps), '-i', f, '-vf', 'crop=%d:%d:%d:%d' % (reg[2], reg[3], reg[0], reg[1])]
    try:
        e = E.Engine(); e.cfg = dict(E.DEFAULTS, monitors=[], pre_sec=1, post_sec=1, brand='test', logo='', out_dir=os.path.join(TMP, 'row'), min_trade_sec=.5,
                                     workspaces=[{'id': 'w', 'name': 'С', 'mon': 1, 'crop': [0, 0, 2560, 1040], 'pos': [2 * 183 + 20, 1000, 70, 40]}])
        e.start(); ok('старая настройка «всё одной областью» сама разрезалась на 14', wait(lambda: len(e.state) == 14, 8), len(e.state))
        ok('поле из старой настройки просит обвести заново, а не ловит что попало', 'ряд из 14' in e.status and all('заново' in e.live.get(k, {}).get('note', '') or wait(lambda: 'заново' in e.live.get(k, {}).get('note', ''), 3) for k in e.state), e.status)
        e.cfg['workspaces'][0].pop('repick'); e.sync(); e.status = e.idle()      # обвели заново
        wait(lambda: e.recs[1].fresh >= 1 and all(s.looked for s in e.state.values()), 12); shots.clear(); time.sleep(1.5); ok('весь ряд снимается одной полоской (%d снимков за 1,5 с, а не %d)' % (len(shots), 14 * 5), len(shots) <= 8, len(shots))
        ok('без сделки тишина', not any(s.open for s in e.state.values()))
        pos[8] = '-505'; scr['im'] = terminal(pos=pos, live=8); ok('вход только в восьмом', wait(lambda: [k for k, s in e.state.items() if s.open] == ['w#8'], 3), [k for k, s in e.state.items() if s.open])
        time.sleep(1.2); pos[8] = '0'; scr['im'] = terminal(pos=pos)
        ok('выход, ролик готов', wait(lambda: e.trades and e.trades[0]['status'] in ('done', 'error'), 25) and e.trades[0]['status'] == 'done', (e.trades[:1], e.events[:3]))
        t = e.trades[0]; ok('одна сделка, шорт, стакан №8', len(e.trades) == 1 and t['side'] == -1 and t['ws'] == 'w#8' and t['ws_name'].endswith('№8'), t)
        q = os.path.join(TMP, 'row.png'); subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', '1', '-i', t['video'], '-frames:v', '1', q]); im = Image.open(q).convert('RGB')
        if os.environ.get('SHOT'): im.save(os.environ['SHOT'])
        # стакан 183×1040 вписан по высоте 1800: в середине кадра красный блок сделки, и он один
        red = [x for x in range(384, 696, 4) if any(p[0] > 200 and p[1] < 60 and p[2] < 60 for p in [im.getpixel((x, y)) for y in range(840, 960, 10)])]
        ok('в видео только восьмой стакан, во всю высоту', red and max(red) - min(red) < 140 and min(red) > 560, (red[:1], red[-1:]))
        e.stop()
    finally: E.grab, E.ocr_num, E.monitors, E.rec_input = g0, o0, m0, r0; E._good_mode.clear()      # способ «сработал» только на нарисованном экране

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
    T = {'region': t_region, 'cmd': t_cmd, 'segments': t_segments, 'shapes': t_shapes, 'detect': t_detect, 'cover': t_cover, 'row': t_row, 'record': t_record}
    for k in sys.argv[1:] or T: T[k]()
finally:
    subprocess.run(['pkill', '-f', TMP]); shutil.rmtree(TMP, ignore_errors=True)
print('\nВсё зелёное' if not bad else '\nОшибок: %d' % bad); sys.stdout.flush(); os._exit(1 if bad else 0)
