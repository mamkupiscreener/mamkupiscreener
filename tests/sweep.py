# Полный обход: все вкладки и разделы настроек, нажимает все кнопки, ищет ошибки JS и элементы за краем экрана.
# Запуск: python3 tests/sweep.py (дольше смоук-тестов, ~2 мин); SWEEP_W=390 python3 tests/sweep.py — то же на ширине телефона
"""Смоук-тесты скринера перед выкладкой.
Запуск:  python3 tests/smoke.py          (нужны: pip install playwright && playwright install chromium)
Поднимает локальный сервер, подменяет все запросы к биржам фейковыми данными и прогоняет главные сценарии.
Код выхода 0 — всё зелёное, 1 — что-то сломано (печатается, что именно)."""
import asyncio, json, os, random, subprocess, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('SWEEP_PORT', 8795))
PART = os.environ.get('SWEEP_PART', '')   # tabs — только вкладки, cfg — только настройки, пусто — всё
CSPW = "addEventListener('securitypolicyviolation',e=>setTimeout(()=>{throw new Error('защита не пустила: '+e.effectiveDirective+' '+e.blockedURI)}));"
# наружу нельзя: иначе живые потоки бирж (WebSocket) подмешивают настоящие цены к тестовым, и проверки падают случайно
NONET = ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost']
SY = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'DOGEUSDT', 'ADAUSDT', 'LINKUSDT', 'AVAXUSDT']
TK = [{"symbol": s, "priceChangePercent": str(5 - i), "quoteVolume": str(9e9 / (i + 1)), "count": "86400", "lastPrice": "100"} for i, s in enumerate(SY)]
BK = [{"symbol": s, "bidPrice": "99.99", "askPrice": "100.01"} for s in SY]


def kl(n, iv, seed):
    sec = {'1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400}.get(iv, 300)
    r = random.Random(seed + iv); p = 100; out = []; end = (1764770000 // sec) * sec * 1000
    for i in range(n):
        o = p; p = p * (1 + r.gauss(0, 0.003))
        out.append([end - (n - 1 - i) * sec * 1000, str(o), str(max(o, p) * 1.002), str(min(o, p) * 0.998), str(p), '10', 0, '1000', 50, 0, '500'])
    return out


# --- сценарии: имя → JS, который возвращает true или строку с описанием проблемы
CASES = [
    ('Список монет заполнен', "document.querySelectorAll('#tb tr[data-s]').length>=5||'строк: '+document.querySelectorAll('#tb tr[data-s]').length"),
    ('График нарисован', "(()=>{try{return cs.data().length>50||'свечей: '+cs.data().length}catch(e){return e.message}})()"),
    ('Вкладки открываются', """(()=>{const F=['ghShow','pmShow','rbShow','ocShow','dosShow','arShow','abShow','spxShow'],bad=[];try{wbShow(Object.keys(WEB)[0]);wbShow('')}catch(e){bad.push('wbShow: '+e.message)}
        for(const f of F){if(typeof window[f]!=='function'){bad.push(f+' нет');continue}try{window[f](true);window[f](false)}catch(e){bad.push(f+': '+e.message)}}return bad.length?bad.join('; '):true})()"""),
    ('Призрак: вход и выход по тейку', """(()=>{cfg.ghOff=false;cfg.ghMode='fix';GH.pos=[];GH.hist=[];const d=D.SOLUSDT,p0=d.p;ghOpen('imp','SOLUSDT',1,'тест',60);const p=GH.pos[0];if(!p)return 'не вошёл';
        d.p=p0*(1+(p.tp||1)*2/100);ghTick();d.p=p0;return GH.hist.length===1&&GH.hist[0].r>0||'не закрылся в плюс: '+JSON.stringify({p:{tp:p.tp,sl:p.sl,stop:p.stop,done:p.done,mode:cfg.ghMode},h:GH.hist.map(x=>x.r),n:GH.pos.length})})()"""),
    ('Призрак: частичное закрытие', """(()=>{cfg.ghMode='smart';cfg.ghPart=1;GH.pos=[];GH.hist=[];const d=D.ETHUSDT,p0=d.p;ghOpen('imp','ETHUSDT',1,'тест',60);const p=GH.pos[0];if(!p)return 'не вошёл';
        d.p=p0*(1+p.sl*1.05/100);ghTick();const ok=(p.rem??1)<1&&p.pt>=1;d.p=p0;GH.pos=[];return ok||'нет частичного: rem='+p.rem})()"""),
    ('Турнир: Пампер берёт разгон', """(()=>{GTS.pump.pos=[];pmGt({s:'XRPUSDT',st:'run',sc:65,c15:3.1,rv:2.4},D.XRPUSDT);const q=GTS.pump.pos[0];return (GTS.pump.pos.length===1&&q.sl===10&&q.tp===200)||('позиций '+GTS.pump.pos.length+', стоп '+(q&&q.sl)+', тейк '+(q&&q.tp))})()"""),
    ('Стрелка «разгон»: одна на памп', """(()=>{const K=[];let p=100;const add=(up,q,tb)=>{p*=up;K.push([K.length*3e5,0,p*1.001,p*.999,p,0,0,q,0,0,tb])};
        for(let i=0;i<200;i++)add(1,1000,500);for(let i=0;i<8;i++)add(1.015,4000,2600);for(let i=0;i<20;i++)add(.997,1000,450);for(let i=0;i<8;i++)add(1.015,5000,3000);for(let i=0;i<30;i++)add(1,1000,500);
        const a=pmRunCalc(K).length;for(let i=0;i<40;i++)add(.985,1000,400);for(let i=0;i<8;i++)add(1.02,6000,3500);const b=pmRunCalc(K).length;return (a===1&&b===2)||('догон '+a+', после возврата '+b)})()"""),
    ('Быстрый детектор пампа срабатывает', """(async()=>{const d=D.DOGEUSDT,now=Date.now(),old=window.pmDeep;let hit=0;window.pmDeep=async()=>{hit++};cfg.gtOn=true;
        d.h=[];for(let i=45;i>=0;i--)d.h.push([now-i*4000,100*(1+(45-i)*.0006)]);d.p=d.h[d.h.length-1][1];d.tps=3;delete PMF[d.s];pmFastChk(d,now);await new Promise(r=>setTimeout(r,50));window.pmDeep=old;return hit===1||'проверок: '+hit})()"""),
    ('Журнал Telegram пишет причину', """(async()=>{const on=cfg.tgOn;cfg.tgOn=false;await tgSend('тест журнала');cfg.tgOn=on;const x=TGL[0];return (x&&!x.ok&&/выключено/.test(x.why))||JSON.stringify(x)})()"""),
    ('Подсказка над лучом кита', None),
    ('Виджет «Лонги» перетаскивается', """(()=>{const W=$('lsw');W.hidden=false;W.innerHTML='<div class=\"lsh\"><b>Лонги · X</b><button>✕</button></div><div style=\"height:120px\"></div>';const hd=W.querySelector('.lsh'),r=hd.getBoundingClientRect();
        const ev=(t,x,y,el)=>(el||document).dispatchEvent(new MouseEvent(t,{bubbles:true,clientX:x,clientY:y}));ev('mousedown',r.left+20,r.top+5,hd);ev('mousemove',r.left+320,r.top+305);ev('mouseup',0,0);
        const r2=W.getBoundingClientRect(),ok=Math.abs(r2.left-r.left-300)<40&&Math.abs(r2.top-r.top-300)<40;hd.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));const back=!cfg.lsPos;W.hidden=true;return (ok&&back)||('сдвиг '+(r2.left-r.left)+','+(r2.top-r.top)+', сброс '+back)})()"""),
    ('Роботы: кнопка «без звука»', """(()=>{rbShow(true);const b=$('rbsnd');if(!b)return 'нет кнопки';cfg.rbSnd=true;cfg.rbVoice=true;b.click();const off=!cfg.rbSnd&&!cfg.rbVoice&&cfg.rbOn!==false;b.click();const on=cfg.rbSnd&&cfg.rbVoice;rbShow(false);return (off&&on)||('выкл '+off+', вкл '+on)})()"""),
    ('Метки роботов не спамят график', """(()=>{cfg.rbMk=true;cfg.rbOn=true;cfg.rbConf=50;const now=Date.now(),old=[...RB.entries()];RB.clear();
        for(let r=0;r<12;r++){const tr=[];for(let i=0;i<40;i++)tr.push({t:now-(60-r*3-i)*6e4,p:100,u:500});RB.set('t'+r,{id:'t'+r,s:sel,side:r%2?'BUY':'SELL',type:'buyer',conf:80,tr,ex:'bf',q:1,usd:500})}
        marks();const n=cs.markers().filter(m=>/🤖/.test(m.text||'')).length;RB.clear();old.forEach(([k,v])=>RB.set(k,v));marks();return (n>0&&n<=12)||('меток '+n)})()"""),
    ('Спреда BingX нет', """(()=>!document.querySelector('[data-v=spread],[data-rv=spread]')||'вкладка осталась')()"""),
    ('Обучение: сливающий сигнал не берётся, каждый 4-й — разведка', """(()=>{cfg.ghMode='smart';cfg.ghLearn=true;GH.pos=[];GH.hist=[];GHL.cnt={};GHL.skip=[];const now=Date.now();
        for(let i=0;i<16;i++)GH.hist.push({id:'L'+i,src:'rb',dir:-1,s:'BTCUSDT',t:now-i*36e5-6e4,t1:now-i*36e5,r:-.6,sl:.8,pk:.1,mn:-.8});
        const S=['ETHUSDT','SOLUSDT','XRPUSDT','DOGEUSDT'];S.forEach(s=>ghOpen('rb',s,-1,'тест',60));const n=GH.pos.length,sc=GH.pos.filter(p=>p.sc).length,sk=GHL.skip.length;GH.pos=[];GH.hist=[];
        return (n===1&&sc===1&&sk===3)||('вошёл '+n+', разведка '+sc+', пропусков '+sk)})()"""),
    ('Обучение: подбор стопа и тейка', """(()=>{cfg.ghMode='smart';GH.hist=[];const now=Date.now();for(let i=0;i<30;i++)GH.hist.push({id:'T'+i,src:'imp',dir:1,s:'BTCUSDT',t:now-i*6e5-6e4,t1:now-i*6e5,r:.2,sl:1,tp:1.4,pk:3.2,mn:-.3});
        for(const k in GHTC)delete GHTC[k];const tu=ghTune('imp',1);GH.hist=[];return (tu&&tu.tpR>=2.5&&tu.e>tu.e0)||JSON.stringify(tu)})()"""),
    ('Эволюция турнира заменяет худшего', """(()=>{const now=Date.now(),mk=(id,r)=>{GTS[id].hist=[];for(let i=0;i<20;i++)GTS[id].hist.push({id:id+i,s:'BTCUSDT',src:'imp',dir:1,t:now-i*36e5-6e4,t1:now-i*36e5,r})};
        GTD.forEach(g=>{GTS[g.id].hist=[]});mk('sniper',.5);mk('scalp',-.4);mk('be',.1);const L0=GTE.log.length;gtEvolve(1);const g=GTD.find(x=>x.id==='scalp');const ok=GTE.log.length===L0+1&&/ v[0-9]/.test(g.n)&&GTS.scalp.hist.length===0;
        GTD.forEach(g=>{GTS[g.id].hist=[]});return ok||('имя '+g.n)})()"""),
    ('Арбитраж: кривые цены и вечный спред отсекаются', """(()=>{const now=Date.now(),q=(a,b)=>({a,b}),mk=(bu,se,sp,age)=>({s:'SOLUSDT',sp,age,bu:{x:q(bu,bu*.999)},se:{x:q(se*1.001,se)},L:[{x:q(100,99.98)},{x:q(100.02,100)},{x:q(bu,bu*.999)},{x:q(se*1.001,se)}]});
        GH.ah=[];const good=ghArbSane(mk(99.6,100.3,.7,60000),now),bigsp=ghArbSane(mk(80,100,25,60000),now),old=ghArbSane(mk(99.6,100.3,.7,40*6e4),now);
        return (good&&!bigsp&&!old)||('норм '+good+', кривая '+bigsp+', вечный '+old)})()"""),
    ('Дневник Пампера и график сделки', """(async()=>{GTS.pump.pos=[];GTS.pump.hist=[];pmGt({s:'ADAUSDT',st:'run',sc:66,c15:3,rv:2.2},D.ADAUSDT);const d=D.ADAUSDT,p0=d.p;d.p=p0*.85;gtTick();d.p=p0;
        if(GTS.pump.hist.length!==1)return 'сделка не закрылась';cfg.ghTab='gt';ghShow(true);gtOpenRow='pump';ghRender();const row=document.querySelector('[data-gtj] [data-ghm]');if(!row)return 'нет строки в дневнике';
        row.click();await new Promise(r=>setTimeout(r,800));const M=document.getElementById('ghm');const ok=M&&!M.hidden;try{ghMClose()}catch(e){}ghShow(false);return ok||'график сделки не открылся'})()"""),
    ('Лента алертов и «только сильные»', """(()=>{arch('imp','SOLUSDT','тест ленты',1);feedToggle(true);const n1=document.querySelectorAll('#feedp .fr').length;cfg.strong=true;let shown=0;const T=$('toasts');T.innerHTML='';
        window._gv=ghVerdict;ghVerdict=()=>({v:-1,t:'x'});toast('слабый',D.SOLUSDT?'SOLUSDT':null,1000,{src:'imp',dir:1});shown=T.children.length;ghVerdict=window._gv;cfg.strong=false;feedToggle(false);
        return (n1>=1&&shown===0)||('строк '+n1+', слабый показан '+shown)})()"""),
    ('Режим для новичков прячет вкладки', """(()=>{cfg.easy=true;easyApply();const b=document.querySelector('#views [data-v=dmap]'),r=document.querySelector('#rail [data-rv=dmap]'),hid=(!b||getComputedStyle(b).display==='none')&&(!r||getComputedStyle(r).display==='none'),ch=getComputedStyle(document.querySelector('#views [data-v=chart]')).display!=='none';cfg.easy=false;easyApply();return (hid&&ch)||('dmap скрыт '+hid+', график виден '+ch)})()"""),
    ('Список: нижние строки обновляются после прокрутки', """(()=>{const L=$('list');const s=vis[vis.length-1];D[s].p*=1.37;D[s].ch=(D[s].ch||0)+0.01;render();
        L.scrollTop=L.scrollHeight;L._st=L.scrollTop;render();const tr=RW[s],ok=tr&&tr.isConnected&&tr._h&&tr._h.includes(ghP?'':'');L.scrollTop=0;L._st=0;render();return ok||'после прокрутки строки нет'})()"""),
    ('Пыль китов не считается', """(()=>{const src=whPoll.toString();return src.includes('positionValue)<1e4')||'фильтр пыли пропал'})()"""),
    ('Одна ошибка не спамит', """(()=>{const T=$('toasts');T.innerHTML='';toast('Тест: биржа недоступна');T.innerHTML='';toast('Тест: биржа недоступна');return T.children.length===0||'показалась повторно'})()"""),   # отдельный сценарий с мышью — ниже
    ('Настройки → Telegram открываются', """(()=>{try{sec='tg';cfgUI();return /Журнал доставки/.test(document.body.textContent)||'нет журнала'}catch(e){return e.message}})()"""),
]


async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    res = []; errs = []
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=NONET); W = int(os.environ.get('SWEEP_W', '1280')); pg = await b.new_page(viewport={'width': W, 'height': 720 if W > 800 else 844}, is_mobile=W <= 800, has_touch=W <= 800)
            pg.on('pageerror', lambda e: errs.append(str(e) + ' @ ' + ' < '.join(x.strip()[:80] for x in (getattr(e, 'stack', '') or '').split('\n')[1:7])));pg.on('console', lambda m: errs.append('console: '+m.text[:160]) if m.type=='error' and 'net::' not in m.text and 'Failed to load' not in m.text and 'CORS' not in m.text and 'fstream' not in m.text and 'WebSocket' not in m.text else None)

            async def route(rt):
                u = rt.request.url
                if 'localhost' in u: return await rt.continue_()
                if 'fonts.g' in u or 'telegram' in u or 'workers.dev' in u: return await rt.abort()
                if 'klines' in u:
                    q = dict(x.split('=', 1) for x in u.split('?')[1].split('&'))
                    body = json.dumps(kl(min(700, int(q.get('limit', 5))), q.get('interval', '5m'), q.get('symbol', 'X')))
                elif 'ticker/24hr' in u: body = json.dumps(TK)
                elif 'bookTicker' in u: body = json.dumps(BK)
                else: body = '[]'
                await rt.fulfill(status=200, content_type='application/json', body=body, headers={'access-control-allow-origin': '*'})
            await pg.route('**/*', route)
            await pg.add_init_script(CSPW); await pg.add_init_script("localStorage.setItem('cfg',JSON.stringify({mvc:1,denOn:false,user:{id:1,name:'T'},tourDone:true,newsSeen:'9999'}))")
            await pg.goto(f'http://localhost:{PORT}/'); await pg.wait_for_timeout(4000)
            be = await pg.evaluate("window.bootErr?String(window.bootErr):''")   # скринер мог не запуститься, а страница при этом без ошибок
            if be: errs.append('скринер не запустился: ' + be)
            await pg.evaluate("document.querySelectorAll('#news').forEach(e=>e.remove())")
            await pg.evaluate("window.alert=()=>{};window.confirm=()=>false;window.prompt=()=>null;document.querySelectorAll('#news').forEach(e=>e.remove());window.open=()=>null")
            views=['chart','grid','mtf','dmap','arb','robots','dos','pump','ghost','chain','archive']
            report=[]
            async def sweep(label,root_sel):
                n0=len(errs)
                # нажать все видимые кнопки/чипы внутри root (по одному разу), кроме опасных
                cnt=await pg.evaluate("""(sel)=>{const R=document.querySelector(sel);if(!R)return -1;const B=[...R.querySelectorAll('button,[data-s],.chip,[role=button]')].filter(b=>b.offsetParent&&!/удал|очист|сброс|выйти|del|clear|reset|logout/i.test((b.textContent||'')+(b.title||'')+Object.keys(b.dataset).join(' ')));let k=0;for(const b of B.slice(0,80)){try{b.click();k++}catch(e){}}return k}""",root_sel)
                await pg.wait_for_timeout(500)
                await pg.evaluate("document.querySelectorAll('#ghm').forEach(m=>m.hidden=true);try{feedToggle(false)}catch(e){}")
                off=await pg.evaluate("""(sel)=>{const R=document.querySelector(sel);if(!R)return [];const W=innerWidth,out=[];R.querySelectorAll('*').forEach(e=>{if(!e.offsetParent||e.children.length)return;const r=e.getBoundingClientRect();if(r.width>0&&(r.right>W+2)&&getComputedStyle(e).position!=='fixed'){let p=e.parentElement,clip=false;while(p&&p!==document.body){const o=getComputedStyle(p).overflowX;if(o==='auto'||o==='hidden'||o==='scroll'){clip=true;break}p=p.parentElement}if(!clip)out.push((e.className||e.tagName)+':'+(e.textContent||'').trim().slice(0,30)+' →'+Math.round(r.right))}});return out.slice(0,5)}""",root_sel)
                report.append((label,cnt,errs[n0:],off))
            for v in ([] if PART == 'cfg' else views):
                try:
                    await pg.evaluate(f"setView('{v}')");await pg.wait_for_timeout(1200)
                except Exception as e:
                    errs.append(f'setView {v}: {e}'); continue
                root={'radar':'#rdv','chart':'#cw','grid':'#cw','mtf':'#cw','dmap':'#cw','arb':'#abv','robots':'#rbv','dos':'#dosv','pump':'#pmv','ghost':'#ghv','chain':'#ocv','archive':'#arv'}[v]
                await sweep('вкладка '+v,root)
                if v=='ghost':
                    for tb in ['deals','gt','arb','stat']:
                        await pg.evaluate(f"cfg.ghTab='{tb}';try{{ghRender(1)}}catch(e){{}}");await pg.wait_for_timeout(400);await sweep('призрак/'+tb,'#ghv')
            await pg.evaluate("setView('chart')")
            secs=await pg.evaluate("[...document.querySelectorAll('#nv a[data-s]')].map(a=>a.dataset.s)")
            if not secs:
                await pg.evaluate("$('cfg').hidden=false;cfgUI()");await pg.wait_for_timeout(600)
                secs=await pg.evaluate("[...document.querySelectorAll('#nv a[data-s]')].map(a=>a.dataset.s)")
            for sc in ([] if PART == 'tabs' else secs):
                await pg.evaluate(f"$('cfg').hidden=false;sec='{sc}';cfgUI()");await pg.wait_for_timeout(250)
                await sweep('настройки/'+sc,'#ct')
            for lb,c,e,o in report:
                print('!!' if (e or o or c==-1) else '  ',lb,'кнопок',c,'| ошибки:',e[:2],'| за экраном:',o[:3])
            print('проверено разделов',len(report),'всего ошибок',len(errs))
            await b.close()
    finally:
        srv.kill()
    bad = 0
    for n, ok, why in res:
        print(('  OK  ' if ok else ' FAIL ') + n + ('' if ok else '  → ' + why)); bad += not ok
    if errs:
        bad += 1; print(' FAIL ошибки JS на странице:'); [print('       ' + e[:200]) for e in errs[:10]]
    pass
    sys.exit(1 if bad else 0)


async def whale_tip(pg):
    try:
        await pg.evaluate("""(()=>{const c=sel.replace('USDT','');const p=cs.coordinateToPrice(250);OC.wl=[{a:'0xabc1',n:'Кит1',av:6e6,eq:7e6}];
            OC.pos={'0xabc1':{t:Date.now(),p:{[c]:{sz:10,px:p,v:214000,liq:p*.9,lev:10,up:-5000}}}};cfg.whChart=true;whMarks()})()""")
        await pg.wait_for_timeout(400)
        box = await pg.evaluate("(()=>{const b=[...document.querySelectorAll('#ov rect')].map(r=>r.getBoundingClientRect()).find(b=>b.y>80&&b.y<800);return b?[b.x+b.width/2,b.y+b.height/2]:null})()")
        if not box: return 'плашки кита нет на графике'
        await pg.evaluate("document.querySelectorAll('#news').forEach(e=>e.remove())")
        await pg.mouse.move(box[0] - 3, box[1]); await pg.wait_for_timeout(500)
        t = await pg.evaluate("(()=>{const e=document.getElementById('rtip');return e&&!e.hidden?e.innerText:''})()")
        await pg.evaluate("OC.pos={};whMarks()"); await pg.mouse.move(5, 5)
        return ('Кит1' in t) or 'подсказка не появилась'
    except Exception as e:
        return str(e).split('\n')[0]

asyncio.run(main())
