# -*- coding: utf-8 -*-
"""Выделение области на мониторе мышью. Запускается отдельным процессом: app --pick L T W H "подсказка" """
import sys, json

def main():
    import engine as E
    E.set_dpi_aware()
    import tkinter as tk
    from PIL import ImageTk, ImageEnhance
    i = sys.argv.index('--pick')
    L, T, W, H = [int(v) for v in sys.argv[i + 1:i + 5]]
    hint = sys.argv[i + 5] if len(sys.argv) > i + 5 else 'Выделите область мышью'
    outp = sys.argv[i + 6] if len(sys.argv) > i + 6 else ''
    def out(v):
        # в собранной программе без консоли stdout нет — пишем ответ в файл
        if outp:
            with open(outp, 'w', encoding='utf-8') as f: f.write(json.dumps(v))
        else:
            print(json.dumps(v)); sys.stdout.flush()
    shot = E.grab([L, T, W, H])
    dark = ImageEnhance.Brightness(shot).enhance(0.55)
    root = tk.Tk(); root.overrideredirect(True); root.attributes('-topmost', True)
    root.geometry('%dx%d+%d+%d' % (W, H, L, T))
    cv = tk.Canvas(root, width=W, height=H, highlightthickness=0, cursor='cross'); cv.pack()
    im_dark = ImageTk.PhotoImage(dark); im_bright = ImageTk.PhotoImage(shot)
    cv.create_image(0, 0, image=im_dark, anchor='nw')
    cv.create_rectangle(W / 2 - 430, 18, W / 2 + 430, 74, fill='#16140f', outline='#e7b84a', width=2)
    cv.create_text(W / 2, 46, text=hint + '   ·   Esc — отмена', fill='#f4f1ea', font=('Segoe UI', 13, 'bold'))
    st = {'x': 0, 'y': 0, 'r': None, 'crop': None}
    def down(e):
        st['x'], st['y'] = e.x, e.y
    def move(e):
        for k in ('r', 'crop'):
            if st[k]: cv.delete(st[k])
        x0, y0, x1, y1 = min(st['x'], e.x), min(st['y'], e.y), max(st['x'], e.x), max(st['y'], e.y)
        if x1 - x0 > 2 and y1 - y0 > 2:
            st['tmp'] = ImageTk.PhotoImage(shot.crop((x0, y0, x1, y1)))
            st['crop'] = cv.create_image(x0, y0, image=st['tmp'], anchor='nw')
        st['r'] = cv.create_rectangle(x0, y0, x1, y1, outline='#e7b84a', width=2)
    def up(e):
        x0, y0, x1, y1 = min(st['x'], e.x), min(st['y'], e.y), max(st['x'], e.x), max(st['y'], e.y)
        if x1 - x0 < 6 or y1 - y0 < 6:
            return
        out([L + x0, T + y0, x1 - x0, y1 - y0]); root.destroy()
    cv.bind('<ButtonPress-1>', down); cv.bind('<B1-Motion>', move); cv.bind('<ButtonRelease-1>', up)
    root.bind('<Escape>', lambda e: (out(None), root.destroy()))
    root.focus_force(); root.mainloop()

if __name__ == '__main__':
    main()
