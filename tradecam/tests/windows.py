# -*- coding: utf-8 -*-
"""Проверка на настоящей Windows (GitHub Actions): чтение цифр, живое окно с рядом стаканов, вход, выход и ролик."""
import os, sys, time, tempfile, threading, subprocess
TMP = tempfile.mkdtemp(); os.environ['APPDATA'] = TMP; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src'))
import engine as E
from PIL import Image, ImageDraw, ImageFont, ImageTk
E.set_dpi_aware(); bad = 0
def ok(n, c, i=''):
    global bad
    print('  OK  ' if c else ' FAIL ', n, '' if c else i, flush=True); bad += not c
F = lambda f, s: ImageFont.truetype('C:\\Windows\\Fonts\\' + f, s)
def pic(t, size, box, fg, bg, font):
    im = Image.new('RGB', box, bg); ImageDraw.Draw(im).text((box[0] / 2, box[1] / 2), t, font=F(font, size), fill=fg, anchor='mm'); return im
styles = [(s, (90, s + 8), fg, bg, f) for s in (11, 12, 13, 15) for fg, bg in (((230, 230, 230), (24, 26, 32)), ((20, 20, 20), (245, 245, 245)), ((80, 210, 140), (18, 18, 20))) for f in ('segoeui.ttf', 'arial.ttf', 'consola.ttf')]
W = ['0', '7', '3', '-3', '+5', '15', '100', '-505,61', '2,409', '0.0834', '1,25', '0,5', '-0.72', '98321.5', '1 250']
def reading():
    tot = 0; res = {}; sign = []
    for w in W:
        miss = {}
        for s in styles:
            t = E.ocr_num(pic(w, *s)); v = E.parse_num(t)
            if v is None or abs(v - E.parse_num(w)) > 1e-9: miss[t] = miss.get(t, 0) + 1
            if v is not None and v * E.parse_num(w) < 0: sign.append((w, t, s[0], s[4]))
        res[w] = miss; tot += sum(miss.values())
    n = len(W) * len(styles); print('чтение чисел: верно %d из %d (%.0f%%)' % (n - tot, n, 100 - tot / n * 100)); [print('   ', w, m) for w, m in res.items() if m]; sys.stdout.flush()
    ok('чисел верно больше 85%', tot < n * .15); ok('лонг с шортом не путается', len(sign) <= 2, sign)
N = 7
def draw(pos, live=0):
    pw = SW / N
    im = Image.new('RGB', (SW, H), (195, 195, 195)); d = ImageDraw.Draw(im)
    for i in range(N):
        x = i * pw; c0, c1 = x + pw * .55, x + pw * .94
        for k, y in enumerate(range(20 + i * 7, H - 40, 14)):
            d.rectangle((c0, y, c1, y + 12), fill=(255, 228, 220) if y < H // 2 else (145, 235, 145)); d.text((c0 + 3, y), str(100 + (k * 37 + i * 91) % 900), fill=(60, 60, 60), font=F('segoeui.ttf', 9))
        d.line((x, 0, x, H), fill=(90, 90, 90)); d.text((x + pw * .25, H - 16), pos.get(i + 1, '0'), fill=(20, 20, 20), font=F('segoeui.ttf', 13), anchor='mm')
        if live == i + 1: d.rectangle((c0 + 20, H // 2 - 50, c1, H // 2), fill=(250, 10, 10))
    return im
def screen():
    global SW, SH, H
    m = E.monitors()[0]; SW, SH = m['width'], m['height']; H = min(700, SH - 60)
if 'terminal' in sys.argv:      # отдельная программа «терминал»: показывает то, что лежит в файле
    import tkinter as tk, json
    screen(); f = sys.argv[-1]; root = tk.Tk(); root.overrideredirect(True); root.geometry('%dx%d+0+0' % (SW, H)); lb = tk.Label(root, bd=0); lb.pack(); old = [None]
    def upd():
        try: q = open(f).read()
        except OSError: q = '{}'
        if q != old[0]:
            old[0] = q; d = json.loads(q or '{}'); lb.ph = ImageTk.PhotoImage(draw({int(k): v for k, v in d.items()}, int(next(iter(d), 0)))); lb.configure(image=lb.ph)
        root.after(50, upd)
    upd(); root.mainloop(); os._exit(0)

if 'video' in sys.argv:      # «ютуб»: окно с видео поверх терминала, в кадре бегут картинки и цифры. Пока есть файл — видно
    import tkinter as tk, random
    screen(); f = sys.argv[-1]; root = tk.Tk(); root.overrideredirect(True); root.attributes('-topmost', True); root.geometry('%dx%d+%d+%d' % (SW * .5, H - 20, SW * .15, 25)); lb = tk.Label(root, bd=0); lb.pack(); vis = [True]
    def upd():
        on = os.path.exists(f)
        if on != vis[0]: vis[0] = on; (root.deiconify if on else root.withdraw)()
        if on:
            im = Image.frombytes('RGB', (24, 18), random.randbytes(24 * 18 * 3)).resize((SW // 2, H - 20), Image.BICUBIC); d = ImageDraw.Draw(im)
            for y in range(0, H, 24):
                for x in range(0, SW // 2, 60): d.text((x, y), str(random.randint(1, 999)), fill=(255, 255, 255), font=F('segoeui.ttf', 14))
            lb.ph = ImageTk.PhotoImage(im); lb.configure(image=lb.ph)
        root.after(150, upd)
    upd(); root.mainloop(); os._exit(0)

def app():
    """Программа целиком, как у пользователя: настоящее окно поверх терминала, выделение мышью, вход, выход, ролик, просмотр."""
    import json, shutil, ctypes, app as A
    screen(); E.download_ffmpeg(); f = os.path.join(TMP, 'pos.json'); open(f, 'w').write('{}'); d = os.path.dirname(sys.executable); exe = os.path.join(d, 'tiger.exe'); shutil.copy(sys.executable, exe)
    yt = os.path.join(d, 'chrome.exe'); shutil.copy(sys.executable, yt); vf = os.path.join(TMP, 'video.on'); open(vf, 'w').close()
    term = subprocess.Popen([exe, '-X', 'utf8', os.path.abspath(__file__), 'terminal', f]); time.sleep(3); vid = subprocess.Popen([yt, '-X', 'utf8', os.path.abspath(__file__), 'video', vf]); time.sleep(2)
    # настройка из старой версии: ряд одной областью, поле — где попало, про терминал ничего не известно
    os.makedirs(E.APPDIR, exist_ok=True); E.save_cfg(dict(E.load_cfg(), workspaces=[{'id': 'old', 'name': 'Стакан 3', 'mon': 1, 'crop': [0, 0, SW, H], 'pos': [int(SW * .3), H // 2, 60, 24]}], out_dir=os.path.join(TMP, 'out'))); u = ctypes.WinDLL('user32'); pw = SW / N
    def hide():      # консоль самого GitHub вылезает поверх «терминала»
        for c in ('CASCADIA_HOSTING_WINDOW_CLASS', 'ConsoleWindowClass'):
            h = u.FindWindowW(c, None); h and u.ShowWindow(h, 0)
    hide()
    def drag(x0, y0, x1, y1):
        time.sleep(4); u.SetCursorPos(int(x0), int(y0)); time.sleep(.2); u.mouse_event(2, 0, 0, 0, 0)
        for k in range(1, 11): u.SetCursorPos(int(x0 + (x1 - x0) * k / 10), int(y0 + (y1 - y0) * k / 10)); time.sleep(.04)
        u.mouse_event(4, 0, 0, 0, 0); time.sleep(.1); u.SetCursorPos(SW // 2, 200)      # иначе над полем всплывёт подсказка кнопки «Пуск»
    def pos(d): open(f, 'w').write(json.dumps(d))
    def wait(c, sec):
        t = time.time()
        while time.time() - t < sec:
            if c(): return True
            time.sleep(.1)
        return False
    def drive():
        try:
            ok('окно программы открылось', wait(lambda: getattr(A, 'api', None) and A.api._win and A.api._win.events.loaded.is_set(), 40)); a = A.api; e = a._eng; js = a._win.evaluate_js; time.sleep(2)
            ok('интерфейс получил данные от программы', wait(lambda: js('typeof C==="object"&&!!C.workspaces'), 10)); w = e.cfg['workspaces'][0]
            a._win.minimize(); time.sleep(1); hide(); ok('старая настройка, поверх терминала видео: запись идёт', a._eng.start() and wait(lambda: e.recs and e.recs[1].fresh >= 2, 40)); time.sleep(14)
            ok('ни сделок, ни роликов', not e.trades and not any(s.open for s in e.state.values()) and 'exe' not in w and 'grid' not in w, (e.trades[:1], w)); print('    пишет:', e.status)
            os.remove(vf); ok('видео закрыли — узнал терминал и ряд', wait(lambda: w.get('exe') == 'tiger.exe' and w.get('grid') == 7, 20), w); print('    в области видно:', E.owners([0, 0, SW, H])); time.sleep(2); print('    пишет:', e.status); ok('просит обвести поле заново', 'заново' in e.status and not e.trades, e.status)
            a._win.restore(); time.sleep(2.5); js('document.querySelector("[data-p=ws]").click()'); time.sleep(1); ok('и в «Стаканах» это видно', 'Обведите' in js('document.getElementById("wsl").textContent'), js('document.getElementById("wsl").textContent')[:300]); js('document.querySelector("[data-p=tr]").click()')
            e.stop(); a.ws_del('old'); wid = a.ws_add(1); w = e.cfg['workspaces'][0]
            e.cfg.update(pre_sec=1, post_sec=1, out_dir=os.path.join(TMP, 'out'))
            hide(); ok('окно закрывает терминал — программа это видит', E.covered([0, 0, SW, H]))
            for key, q in (('crop', (0, 0, SW - 1, H - 1)), ('pos', (2 * pw + pw * .1, H - 28, 2 * pw + pw * .4, H - 4))):
                threading.Thread(target=drag, args=q).start(); print('    выделено мышью', key, a.ws_pick(wid, key))
            ok('ряд из 7 нашёлся при выделении', w.get('grid') == 7, w.get('grid')); ok('запомнил программу-терминал', w.get('exe') == 'tiger.exe', w.get('exe')); time.sleep(1)
            for _ in range(5):      # подсказка «Пуск» от Windows висит над полем несколько секунд
                t = a.ws_test(wid)
                if 'закрыто другим окном' not in (t.get('row') or []): break
                print('    ', t.get('row')); time.sleep(2)
            ok('«Проверить» читает терминал, а не своё окно: %s' % t.get('row'), t.get('row') == ['0'] * 7, (t.get('err'), t.get('row')))
            ok('запись пошла', a._eng.start() and wait(lambda: e.recs and e.recs[1].fresh >= 2, 40), e.events[:3]); print('    способ', e.recs[1].mode, e.recs[1].enc)
            time.sleep(2); ok('окно TradeCam поверх терминала — не сделка', not any(s.open for s in e.state.values()) and 'закрыто другим окном' in str(e.live), str(e.live)[:200])
            a._win.minimize(); time.sleep(1.5); open(vf, 'w').close(); time.sleep(8); ok('видео поверх настроенного терминала — тишина', not e.trades and not any(s.open for s in e.state.values()), (e.trades[:1], str(e.live)[:200])); os.remove(vf); time.sleep(1); pos({5: '-505,61'}); ok('вход', wait(lambda: [k for k, s in e.state.items() if s.open] == [wid + '#5'], 5), str(e.live)[:300]); time.sleep(2.5); pos({}); ok('выход и ролик', wait(lambda: e.trades and e.trades[0]['status'] == 'done', 60), (e.trades[:1], e.events[:3])); a._win.restore(); time.sleep(3)
            print('    ', [(t['ws_name'], t['side'], t['qty'], os.path.getsize(t['video'])) for t in e.trades])
            ok('ролик в списке и открывается на весь экран', js('!!document.querySelector("#pl video")&&(fsOn(),document.getElementById("fs").classList.contains("on")&&!!document.querySelector("#fs video"))')); time.sleep(1)
            js('document.querySelector("#fs .btn").click()'); ok('«← Назад» возвращает в меню', js('!document.getElementById("fs").classList.contains("on")&&!!document.querySelector("#pl video")')); e.stop()
        except Exception as x:
            import traceback; traceback.print_exc(); ok('без падений', False, repr(x))
        term.kill(); vid.kill(); print('Ошибок: %d' % bad if bad else 'Всё зелёное', flush=True); subprocess.run(['taskkill', '/F', '/IM', 'ffmpeg.exe'], capture_output=True); os._exit(1 if bad else 0)
    threading.Thread(target=drive, daemon=True).start(); A.main()
if 'app' in sys.argv: app()
if 'read' in sys.argv: reading()
if 'live' in sys.argv:
    print('мониторы', E.monitors()); t = time.time(); E.download_ffmpeg(); print('ffmpeg скачан за %.0f с' % (time.time() - t), flush=True)
    import tkinter as tk
    screen(); pw = SW / N
    root = tk.Tk(); root.overrideredirect(True); root.attributes('-topmost', True); root.geometry('%dx%d+0+0' % (SW, H)); lb = tk.Label(root, bd=0); lb.pack(); top = {}
    def show(im): lb.ph = ImageTk.PhotoImage(im); lb.configure(image=lb.ph); root.update()
    def pump(f, sec):
        t = time.time()
        while time.time() - t < sec:
            root.update(); time.sleep(.03)
            if f and f(): return True
        return not f
    show(draw({})); pump(None, 1)
    print('окно под точкой:', E.exe_at([10, 10, 20, 20]))
    ok('своё окно поверх терминала видно', E.OWN == 'python.exe' and E.covered([0, 0, SW, H]) and not E.covered([0, H + 8, SW, SH - H - 8]), E.OWN); E.OWN = '-'      # дальше это окно играет роль терминала
    e = E.Engine(); w = {'id': 'w', 'name': 'С', 'mon': 1, 'crop': [0, 0, SW, H], 'pos': [round(2 * pw + pw * .1), H - 28, round(pw * .3), 24], 'exe': E.exe_at([10, 10, 20, 20])}
    e.cfg = dict(E.DEFAULTS, monitors=[], pre_sec=1, post_sec=1, out_dir=TMP + '\\out', workspaces=[w]); r = []; th = threading.Thread(target=lambda: r.append(e.start())); th.start(); pump(lambda: not th.is_alive(), 60)
    ok('запись стартовала', r == [True], e.status); ok('ряд найден сам: %s' % w.get('grid'), pump(lambda: w.get('grid') == N, 8), w.get('grid'))
    w.pop('repick', None); e.sync(); e.status = e.idle()      # поле здесь стоит верно с самого начала
    ok('кадры пишутся', pump(lambda: e.recs[1].fresh >= 2, 40), (e.recs[1].mode, e.recs[1].err)); print('    способ:', e.recs[1].mode, e.recs[1].enc, [x['x'] for x in e.events])
    pump(None, 2); ok('без сделки тихо', not any(s.open for s in e.state.values()), {k: (s.note, e.live.get(k)) for k, s in e.state.items()})
    op = lambda: [k for k, s in e.state.items() if s.open]
    show(draw({5: '-505,61'}, 5)); ok('вход только в пятом', pump(lambda: op() == ['w#5'], 4), (op(), e.live.get('w#5'))); pump(None, 2)
    cov = tk.Toplevel(root); cov.overrideredirect(True); cov.attributes('-topmost', True); cov.geometry('%dx60+0+%d' % (SW, H - 50)); cov.configure(bg='white'); w5 = e.state['w#5'].ws; old = w5['exe']; w5['exe'] = 'tiger.exe'; pump(None, 2)
    ok('терминал закрыли другим окном — сделка не закрылась', op() == ['w#5'], op()); w5['exe'] = old; cov.destroy()
    show(draw({5: '-505,61', 2: '7'}, 5)); ok('вторая сделка одной цифрой — поймал', pump(lambda: op() == ['w#2', 'w#5'], 4), (op(), e.live.get('w#2'))); pump(None, e.cfg['min_trade_sec'] + 1)      # короче минимума — ролика и не должно быть
    show(draw({})); ok('обе закрылись, ролики готовы', pump(lambda: len(e.trades) == 2 and all(t['status'] in ('done', 'error') for t in e.trades), 60) and all(t['status'] == 'done' for t in e.trades), [(t['status'], t.get('err')) for t in e.trades])
    print('    ', [(t['ws_name'], t['side'], t['qty'], os.path.basename(t.get('video', ''))) for t in e.trades]); pt = time.process_time(); t = time.time(); pump(None, 5); print('    слежение без сделки: %.0f%% ядра' % ((time.process_time() - pt) / (time.time() - t) * 100))
    e.stop(); print(subprocess.run(['tasklist', '/FI', 'IMAGENAME eq ffmpeg.exe'], capture_output=True, text=True).stdout.strip()[:200])
print('Ошибок: %d' % bad if bad else 'Всё зелёное', flush=True); os._exit(1 if bad else 0)
