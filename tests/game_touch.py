# Мини-игра на телефоне: есть джойстик и «ОК», джойстик двигает выбор и отпускается. Запуск: python3 tests/game_touch.py
import asyncio,subprocess,sys
from playwright.async_api import async_playwright
import os;ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));PORT=8799
async def main():
    srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT)],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    try:
        async with async_playwright() as p:
            b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); pg=await ctx.new_page()
            await pg.route('**/*',lambda rt: rt.continue_() if 'localhost' in rt.request.url else rt.abort())
            errs=[];pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
            await pg.goto(f'http://localhost:{PORT}/game.html'); await pg.wait_for_timeout(1500)
            print('controls',await pg.evaluate("!!document.getElementById('tj')&&!!document.getElementById('tok')"))
            s0=await pg.evaluate("sel");
            # joystick down on title menu -> sel changes
            r=await pg.evaluate("(()=>{const r=document.getElementById('tj').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
            cdp=await ctx.new_cdp_session(pg)
            async def touch(t,x,y):
                await cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':[{'x':x,'y':y}] if t!='touchEnd' else []})
            await touch('touchStart',r[0],r[1]); await touch('touchMove',r[0],r[1]+50); await pg.wait_for_timeout(100)
            held=await pg.evaluate("JSON.stringify({down:keys.ArrowDown,sel})")
            await touch('touchEnd',0,0); await pg.wait_for_timeout(100)
            rel=await pg.evaluate("keys.ArrowDown")
            print('title sel before',s0,'while held',held,'after release key',rel)
            await pg.screenshot(path='/tmp/game_mob.png')
            ok=held=='{"down":1,"sel":2}' and rel==0 and not errs
            print('errs',errs);print('OK' if ok else 'FAIL')
            await b.close()
    finally: srv.kill()
asyncio.run(main())
