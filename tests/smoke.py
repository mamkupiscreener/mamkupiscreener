"""Смоук-тесты скринера перед выкладкой.
Запуск:  python3 tests/smoke.py          (нужны: pip install playwright && playwright install chromium)
Поднимает локальный сервер, подменяет все запросы к биржам фейковыми данными и прогоняет главные сценарии.
Код выхода 0 — всё зелёное, 1 — что-то сломано (печатается, что именно)."""
import asyncio, json, os, random, subprocess, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('SMOKE_PORT', 8791))
PART = os.environ.get('SMOKE_PART', '1/1')   # «2/3» — вторая треть сценариев: части можно гонять одновременно на разных портах
# браузер отказался выполнить или загрузить что-то из-за защиты (CSP) — значит, скринеру чего-то не хватает в разрешениях
CSPW = "addEventListener('securitypolicyviolation',e=>{if(!window._evil&&!(parent!==window&&parent._evil))setTimeout(()=>{throw new Error('защита не пустила: '+e.effectiveDirective+' '+e.blockedURI+' '+(e.sample||''))})});"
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


async def broken_store(pg):
    """Испорченная память браузера (сбой записи, чужой файл) не должна мешать скринеру открыться."""
    b = pg.context.browser; bad = []
    KEYS = ['arc', 'tgl', 'onch', 'esno', 'lsts', 'lstf', 'dage', 'frc', 'oiacc', 'lqmAcc', 'pms3', 'rbStat', 'alOut', 'keep', 'dos', 'ghost', 'ghL', 'gtEvo', 'ghT', 'ruC', 'ruR', 'pf', 'avg', 'alx', 'fav', 'ct_okx']
    async def one(v, cfgx):
        c = await b.new_context(viewport={'width': 1300, 'height': 800}); q = await c.new_page(); er = []
        q.on('pageerror', lambda e: er.append(str(e)[:160]))
        await q.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else r.abort())
        cf = dict({'mvc': 1, 'user': {'id': 1, 'name': 'T'}, 'tourDone': True, 'newsSeen': '9999', 'sgMig': 1}, **cfgx)
        st = {k: v for k in KEYS} if v is not None else {}
        await q.add_init_script("if(!window.name){window.name='x';const s=%s;for(const k in s)localStorage.setItem(k,s[k])}" % json.dumps(dict(st, cfg=json.dumps(cf))))
        await q.goto(f'http://localhost:{PORT}/', wait_until='domcontentloaded'); await q.wait_for_timeout(900)
        r = await q.evaluate("(()=>{try{setView('ghost');setView('archive');setView('dos');setView('chart');return [typeof APPV,...erqTx().map(String)]}catch(e){return ['не запустился: '+e.message]}})()")
        if r[:1] != ['string'] or len(r) > 1 or er: bad.append(f'{v or cfgx}: {(er + r[1:] + r[:1])[:2]}')
        await c.close()
    junk = dict(gs='x', rOff='x', fs=None, oh=[], tabs=[None], rays=None, ex='bin', al=[None], col=[], lqMin={}, mtf=0, rbEx={}, vol='громко')
    await asyncio.gather(*[one(v, {}) for v in ('true', '[null]', '{"a":null}', '{bad')], one(None, junk))
    return not bad or ' | '.join(bad)


# --- сценарии: имя → JS, который возвращает true или строку с описанием проблемы
CASES = [
    ('Список монет заполнен', "document.querySelectorAll('#tb tr[data-s]').length>=5||'строк: '+document.querySelectorAll('#tb tr[data-s]').length"),
    ('График нарисован', "(()=>{try{return cs.data().length>50||'свечей: '+cs.data().length}catch(e){return e.message}})()"),
    ('Вкладки открываются', """(()=>{const F=['rdShow','ghShow','pmShow','rbShow','ocShow','dosShow','arShow','abShow','spxShow'],bad=[];try{wbShow(Object.keys(WEB)[0]);wbShow('')}catch(e){bad.push('wbShow: '+e.message)}
        for(const f of F){if(typeof window[f]!=='function'){bad.push(f+' нет');continue}try{window[f](true);window[f](false)}catch(e){bad.push(f+': '+e.message)}}return bad.length?bad.join('; '):true})()"""),
    ('Призрак: вход и выход по тейку', """(()=>{cfg.ghOff=false;cfg.ghMode='fix';GH.pos=[];GH.hist=[];const d=D.SOLUSDT,p0=d.p;ghOpen('imp','SOLUSDT',1,'тест',60);const p=GH.pos[0];if(!p)return 'не вошёл';
        d.p=p0*(1+(p.tp||1)*2/100);ghTick();d.p=p0;return GH.hist.length===1&&GH.hist[0].r>0||'не закрылся в плюс: '+JSON.stringify({p:{tp:p.tp,sl:p.sl,stop:p.stop,done:p.done,mode:cfg.ghMode},h:GH.hist.map(x=>x.r),n:GH.pos.length})})()"""),
    ('Призрак: частичное закрытие', """(()=>{cfg.ghMode='smart';cfg.ghPart=1;GH.pos=[];GH.hist=[];const d=D.ETHUSDT,p0=d.p;ghOpen('imp','ETHUSDT',1,'тест',60);const p=GH.pos[0];if(!p)return 'не вошёл';
        d.p=p0*(1+p.sl*1.05/100);ghTick();const ok=(p.rem??1)<1&&p.pt>=1;d.p=p0;GH.pos=[];return ok||'нет частичного: rem='+p.rem})()"""),
    ('Турнир: Пампер берёт разгон', """(()=>{GTS.pump.pos=[];const hv=cfg.hvVol,rh=cfg.rbHeavy;cfg.hvVol=0;cfg.rbHeavy='';hvC=null;pmGt({s:'XRPUSDT',st:'run',sc:65,c15:3.1,rv:2.4},D.XRPUSDT);cfg.hvVol=hv;cfg.rbHeavy=rh;hvC=null;const q=GTS.pump.pos[0];return (GTS.pump.pos.length===1&&q.sl===10&&q.tp===200)||('позиций '+GTS.pump.pos.length+', стоп '+(q&&q.sl)+', тейк '+(q&&q.tp))})()"""),
    ('Стрелка «разгон»: одна на памп', """(()=>{const K=[];let p=100;const add=(up,q,tb)=>{p*=up;K.push([K.length*3e5,0,p*1.001,p*.999,p,0,0,q,0,0,tb])};
        for(let i=0;i<200;i++)add(1,1000,500);for(let i=0;i<8;i++)add(1.015,4000,2600);for(let i=0;i<20;i++)add(.997,1000,450);for(let i=0;i<8;i++)add(1.015,5000,3000);for(let i=0;i<30;i++)add(1,1000,500);
        const a=pmRunCalc(K).length;for(let i=0;i<40;i++)add(.985,1000,400);for(let i=0;i<8;i++)add(1.02,6000,3500);const b=pmRunCalc(K).length;return (a===1&&b===2)||('догон '+a+', после возврата '+b)})()"""),
    ('Быстрый детектор пампа срабатывает', """(async()=>{const d=D.DOGEUSDT,now=Date.now(),old=window.pmDeep;let hit=0;window.pmDeep=async()=>{hit++};cfg.gtOn=true;
        d.h=[];for(let i=45;i>=0;i--)d.h.push([now-i*4000,100*(1+(45-i)*.0006)]);d.p=d.h[d.h.length-1][1];d.tps=3;delete PMF[d.s];pmFastChk(d,now);await new Promise(r=>setTimeout(r,50));window.pmDeep=old;return hit===1||'проверок: '+hit})()"""),
    ('Журнал Telegram пишет причину', """(async()=>{const on=cfg.tgOn;cfg.tgOn=false;await tgSend('тест журнала');cfg.tgOn=on;const x=TGL[0];return (x&&!x.ok&&/выключено/.test(x.why))||JSON.stringify(x)})()"""),
    ('Подсказка над лучом кита', None),
    ('Разбор открытой сделки не пропадает', """(async()=>{cfg.ghMode='smart';GH.pos=[];GH.hist=[];ghOpen('imp','SOLUSDT',1,'тест',60);const p=GH.pos[0];ghModal(p.id);await new Promise(r=>setTimeout(r,1500));
        const a=document.querySelector('#ghm .ghan').textContent;ghMInfo(p);const b=document.querySelector('#ghm .ghan').textContent;ghMClose();GH.pos=[];return (!/пишет разбор/.test(b)&&a===b)||('до: '+a.slice(0,40)+' | после: '+b.slice(0,40))})()"""),
    ('Профиль, игра, новости и настройки — только слева внизу, и работают', """(async()=>{const see=e=>!!e&&e.getClientRects().length>0,R=v=>document.querySelector('#rail .rit[data-rv='+v+']'),top=['bgame','bnew','gear','me'].filter(i=>see($(i))),left=['game','news','gear'].filter(v=>!see(R(v)));
        const sv=cfg.seenV;cfg.seenV='x';newsDot();const dot=getComputedStyle(R('news'),':before').width==='8px';cfg.seenV=sv;newsDot();const c0=$('cfg').hidden;R('gear').click();await new Promise(r=>setTimeout(r,80));const op=!$('cfg').hidden;if(op&&c0)$('cfg').hidden=true;
        return (!top.length&&!left.length&&dot&&op)||JSON.stringify({top,left,dot,op})})()"""),
    ('Хаи пампа: вершина и неперебитые хаи видны на любом расстоянии, без пампа — нет', """(()=>{const now=Date.now(),n=300,mk=f=>Array.from({length:n},(_,i)=>{const p=f(i);return [now-(n-i)*9e5,p,p*1.002,p*.998,p]});
        const pump=i=>i<150?100:i<=170?100+(i-150)*8:i<200?260-(i-170)*3:i<=215?170+(i-200)*4:i<=240?230-(i-215)*2.4:170,P=alPk(mk(pump),now),F=alPk(mk(i=>100+Math.sin(i/9)*2),now),U=alPk(mk(i=>i<250?100:100+(i-250)*4),now);
        const s=sel,k=ALC[s],o=cfg.alOn,r=cfg.alRange,pp=cfg.alPump;cfg.alOn=true;cfg.alRange=5;cfg.alPump=true;ALC[s]={t:now,v:ALV,lv:[{p:D[s].p*1.27,kind:'pk',str:true,lab:'Хай пампа',dir:'h',ts:0},{p:D[s].p*1.2,kind:'d',str:true,lab:'PDH',dir:'h',ts:0}]};alevDraw();const L=alRays.map(x=>x.lab).join();cfg.alPump=false;alevDraw();const L2=alRays.length;
        if(k)ALC[s]=k;else delete ALC[s];cfg.alOn=o;cfg.alRange=r;cfg.alPump=pp;alevDraw();
        return (P.length===2&&Math.abs(P[0].p-260*1.002)<1&&P[0].lab==='Хай пампа'&&Math.abs(P[1].p-230*1.002)<1&&!F.length&&!U.length&&L==='Хай пампа'&&L2===0)||JSON.stringify({P:P.map(x=>[x.p,x.lab]),F:F.length,U:U.length,L,L2})})()"""),
    ('Хаи пампа: закрытия до хая его не «пробивают», после — пробивают', """(()=>{const s=sel,k=ALC[s],o=off(),T=Object.keys(bars).map(Number).sort((a,b)=>a-b),i=T.length-20,p=Math.max(...T.map(t=>bars[t][1]),D[s].p)*1.05,b0=bars[T[i-5]].slice(),b1=bars[T[i+5]].slice(),on=cfg.alOn;cfg.alOn=true;
        ALC[s]={t:Date.now(),v:ALV,lv:[{p,kind:'pk',str:true,lab:'Хай',dir:'h',ts:(T[i]+o)*1000}]};bars[T[i-5]][3]=p*1.03;alevLive();const a=!!ALC[s].lv[0].brk;bars[T[i-5]]=b0;bars[T[i+5]][3]=p*1.03;alevLive();const b=!!ALC[s].lv[0].brk;bars[T[i+5]]=b1;
        if(k)ALC[s]=k;else delete ALC[s];cfg.alOn=on;alevDraw();return (!a&&b)||JSON.stringify({a,b})})()"""),
    ('Автонаклонки: линия от дна до пампа, далёкая от цены, не рисуется', """(()=>{const B=[];for(let x=0;x<200;x++){const f=100+x*.5,t=[10,160,190].includes(x),lo=f+(t?0:x>20&&x<150?40:3)+(t?0:((x*7)%5)*.01);B.push([x,lo+.4,lo+1.2,lo,lo+.7])}
        const far=atCalc(B,3).filter(l=>!l.hi&&l.t[0]<20);const src=atCalc.toString().replace('AT_FAR','1e9'),old=new Function('return '+src)()(B,3).filter(l=>!l.hi&&l.t[0]<20);return (!far.length&&old.length>0)||JSON.stringify({far:far.map(l=>l.t),old:old.map(l=>l.t)})})()"""),
    ('ОИ без истории: 38 минут — окна нет, час — есть; одни копящиеся — панель сжата', """(()=>{const K=Object.keys(oc);if(!K.length)return 'нет окон';const sv=K.map(k=>[k,oc[k].a,oc[k].wait,oc[k].el.style.display]),mk=m=>Object.assign(Array.from({length:m+1},(_,i)=>[Date.now()-(m-i)*6e4,100+i]),{hist:false});
        const o=oc[K[0]];K.forEach(k=>{oc[k].a=null;oc[k].wait=false});o.a=mk(38);oiDraw(o);layoutOI();oiWaitNote();const h38=o.el.style.display==='none',one=$('oip').classList.contains('oinone')&&/наберётся час/.test($('oin').textContent);o.a=mk(61);oiDraw(o);layoutOI();const h61=o.el.style.display!=='none'&&!$('oip').classList.contains('oinone');
        sv.forEach(([k,a,w,d])=>{oc[k].a=a;oc[k].wait=w;oc[k].el.style.display=d});$('oin').textContent='';if(o.a)oiDraw(o);layoutOI();oiWaitNote();return (h38&&one&&h61)||JSON.stringify({h38,one,h61})})()"""),
    ('ОИ KuCoin и Bitget: история с биржи, единицы сверены, сбой — копим сами', """(async()=>{const j0=jx,s='SOLUSDT',now=Date.now(),T=i=>now-(100-i)*3e5;let bad=0;OIH.clear();
        jx=async u=>{if(u.includes('open-interest-history')){if(bad)throw new Error('HTTP 404');return {data:{list:Array.from({length:100},(_,i)=>({timestamp:''+T(i),openInterest:''+(2000+i),oneSideOpenInterest:''+(1000+i/2)})).reverse()}}}
          if(u.includes('bitget'))return {data:{openInterestList:[{size:'1050'}]}};if(u.includes('ua/v1/market/open-interest')){if(bad)throw new Error('HTTP 404');return {data:Array.from({length:100},(_,i)=>({ts:T(i),openInterest:''+(500+i)}))}}
          if(u.includes('kucoin'))return {data:{openInterest:'600',multiplier:.1}};throw new Error('?')};
        try{const b=await oiGet('bgt',s),k=await oiGet('kuc',s);OIH.clear();bad=1;const b2=await oiGet('bgt',s);const r={bh:b.hist,bn:b.length,b0:b[0][1],bl:b[b.length-1][1],kh:k.hist,k0:k[0][1],kl:k[k.length-1][1],b2:b2.hist};
          return (r.bh===true&&r.bn===101&&r.b0===1000&&r.bl===1050&&r.kh===true&&r.k0===50&&r.kl===60&&r.b2===false)||JSON.stringify(r)}finally{jx=j0;OIH.clear();delete oiAcc['bgt'+s]}})()"""),
    ('Мульти-ОИ: пустые копящиеся окна спрятаны', """(()=>{const k=Object.keys(oc)[0];if(!k)return true;const o=oc[k],old=o.a;o.a=Object.assign([[Date.now()-6e4,1],[Date.now(),2]],{hist:false});oiDraw(o);const hid=o.el.style.display==='none'&&o.wait;o.a=old;o.wait=false;o.el.style.display='';return hid||'окно видно'})()"""),
    ('Поток: виджет и алерт против шорта', """(async()=>{setView('chart');cfg.flowOn=true;const s=sel,now=Date.now();FL.s='';FL.alT=0;cfg.flP={};cfg.flP[s]={d:-1,t:now};
        for(let i=0;i<400;i++)flAdd({s,p:100,q:1+Math.random()*5,m:i%2===0,T:now-20000+i*10});
        for(let i=0;i<6;i++)flAdd({s,p:100,q:900,m:false,T:now-3000+i*200});FL.thrT=0;const n0=ARC.length;flRender();await new Promise(r=>setTimeout(r,50));
        const W=$('flw'),vis=W&&!W.hidden,txt=W?W.textContent:'',hit=ARC.length>n0&&ARC[0].k==='flow';cfg.flP={};FL.ag=false;
        return (vis&&/Покупки/.test(txt)&&/Поток против шорта/.test(txt)&&hit)||('виден '+vis+', алерт '+hit+', текст: '+txt.slice(0,120))})()"""),
    ('Результаты алертов: по свечам, даже если скринер был закрыт', """(async()=>{const s='SOLUSDT',f0=window.fetch,A0=ARC,o={R:AO.R,K:AO.K,srv:AO.srv,bad:AO.bad},bg=window.bnBg,L0=mkLead;const urls=[];
        const t0=Math.floor((Date.now()-5*36e5)/6e4)*6e4+20000;try{mkLead=true;window.bnBg=()=>false;AO.R=[];AO.K=new Map();AO.bad={};AO.busy=false;
        ARC=[{t:t0,k:'ps',s,dir:1,txt:'a'},{t:t0+3*6e4,k:'ps',s,dir:1,txt:'повтор того же движения'},{t:t0+40*6e4,k:'ps',s,dir:-1,txt:'b'},{t:t0+5*6e4,k:'rb',s,dir:0,txt:'Робот остановился'},{t:Date.now()-20*6e4,k:'ps',s,dir:1,txt:'рано'}];AO.srv=[{t:t0,k:'spd',s,dir:1}];
        window.fetch=async u=>{u=String(u);if(!/interval=1m&startTime/.test(u))return f0(u);urls.push(u);const q=new URLSearchParams(u.split('?')[1]),a=+q.get('startTime'),n=+q.get('limit');return new Response(JSON.stringify(Array.from({length:n},(_,i)=>{const p=100+i*.1;return [a+i*6e4,String(p),String(p+.1),String(p-.5),String(p+.1)]})))};
        aoFill();await aoTick();const r=AO.R.find(x=>x[1]==='ps'&&x[3]===1),r2=AO.R.find(x=>x[3]===-1),c=ALS.st.ps&&ALS.st.ps[15];
        const res={req:urls.length,rows:AO.R.length,r,r2:!!r2&&r2[5]<0,n:c&&c.n,w:c&&c.w,srv:!!(ALS.st.spd&&ALS.st.spd[60].w===1),rb:!!ALS.st.rb};
        return (res.req===1&&res.rows===4&&Math.abs(r[4]-.5)<.01&&Math.abs(r[5]-1.5)<.01&&Math.abs(r[6]-6)<.01&&Math.abs(r[7]-6)<.01&&Math.abs(r[8]-.5)<.01&&res.r2&&res.n===2&&res.w===1&&res.srv&&!res.rb)||JSON.stringify(res)}
        finally{window.fetch=f0;ARC=A0;Object.assign(AO,o);AO.Q=new Map();window.bnBg=bg;mkLead=L0;aoStat()}})()"""),
    ('Выключенный тип алертов молчит, таблица на месте', """(async()=>{cfg.alMute={imp:1};$('ctoasts').innerHTML='';arch('imp','ETHUSDT','тест выкл',1);toast('Импульс ETH','ETHUSDT',5000);const shown=$('ctoasts').children.length;cfg.alMute={};
        setView('chart');$('cigo').click();await new Promise(r=>setTimeout(r,700));const t=$('cinfo').textContent;$('cw').scrollTop=0;
        return (shown===0&&/Насколько работают алерты/.test(t)&&/Импульс/.test(t))||('всплывашек '+shown+', карточка '+/Насколько работают алерты/.test(t))})()"""),
    ('Таймеры тикают из фонового потока', """(async()=>{if(!window.WT||!WT.on())return 'Web Worker не запущен';let n=0;const i=setInterval(()=>n++,120);let t=0;setTimeout(()=>t=1,150);await new Promise(r=>WT.native.setTimeout(r,700));clearInterval(i);const n1=n;await new Promise(r=>WT.native.setTimeout(r,300));
        return (n1>=3&&n===n1&&t===1&&WT.n()<400)||('тиков '+n1+'→'+n+', таймаут '+t+', живых '+WT.n())})()"""),
    ('Плавный зум колесом', """(async()=>{setView('chart');const ts=chart.timeScale(),r0=ts.getVisibleLogicalRange(),w0=r0.to-r0.from,el=$('chart'),cv=el.querySelector('canvas'),rc=el.getBoundingClientRect();
        cv.dispatchEvent(new WheelEvent('wheel',{deltaY:200,clientX:rc.left+rc.width/2,clientY:rc.top+rc.height/2,bubbles:true,cancelable:true}));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const r1=ts.getVisibleLogicalRange(),w1=r1.to-r1.from;await new Promise(r=>WT.native.setTimeout(r,1300));const r2=ts.getVisibleLogicalRange(),w2=r2.to-r2.from,want=w0*Math.exp(200*zoomPar().k);ts.setVisibleLogicalRange(r0);
        return (w1>w0&&w1<w2-0.5&&Math.abs(w2/want-1)<.12)||('ширина '+w0.toFixed(1)+' → '+w1.toFixed(1)+' → '+w2.toFixed(1)+', ждали '+want.toFixed(1))})()"""),
    ('Стрелка «Всё о монете» в углу шкал', """(()=>{setView('chart');cigoPos();const g=$('cigo'),C=$('chart').getBoundingClientRect(),r=g.getBoundingClientRect(),pw=chart.priceScale('right').width(),th=chart.timeScale().height();
        const inX=r.left>=C.right-pw-1&&r.right<=C.right+1,inY=r.top>=C.bottom-th-1&&r.bottom<=C.bottom+1;return (inX&&inY)||('стрелка '+JSON.stringify([r.left,r.top,r.right,r.bottom])+' угол '+JSON.stringify([C.right-pw,C.bottom-th,C.right,C.bottom]))})()"""),
    ('Размер шрифта меняет список', """(()=>{const f0=cfg.fs,q=s=>parseFloat(getComputedStyle(document.querySelector(s)).fontSize);cfg.fs=11;applyTheme();const a=[q('#list .nm'),q('#list td:nth-child(2)'),document.querySelector('#list tbody tr[data-s]').offsetHeight];
        cfg.fs=16;applyTheme();const b=[q('#list .nm'),q('#list td:nth-child(2)'),document.querySelector('#list tbody tr[data-s]').offsetHeight];cfg.fs=f0;applyTheme();
        return (a[0]===11&&b[0]===16&&b[1]>a[1]&&b[2]>a[2])||('11: '+a.join('/')+' · 16: '+b.join('/'))})()"""),
    ('Зум у предела не катается', """(async()=>{setView('chart');const ts=chart.timeScale(),r0=ts.getVisibleLogicalRange(),W=ts.width(),el=$('chart'),cv=el.querySelector('canvas'),rc=el.getBoundingClientRect(),mn=Math.max(chart.options().timeScale.minBarSpacing||.5,W/(cs.data().length*1.15+12));
        ts.setVisibleLogicalRange({from:r0.to-W/mn,to:r0.to});await new Promise(r=>requestAnimationFrame(r));const a=ts.getVisibleLogicalRange();
        for(let i=0;i<5;i++)cv.dispatchEvent(new WheelEvent('wheel',{deltaY:300,clientX:rc.left+rc.width*.3,clientY:rc.top+100,bubbles:true,cancelable:true}));
        const seen=[];for(let i=0;i<10;i++){await new Promise(r=>requestAnimationFrame(r));const x=ts.getVisibleLogicalRange();seen.push(x.from,x.to)}const b=ts.getVisibleLogicalRange();ts.setVisibleLogicalRange(r0);
        const drift=Math.max(...seen.map((v,i)=>Math.abs(v-(i%2?a.to:a.from))));return drift<Math.max(1,(a.to-a.from)*.01)||('сдвиг '+drift.toFixed(2)+' баров из '+(a.to-a.from).toFixed(0))})()"""),
    ('Ячейки строки списка одной высоты', """(()=>{const f0=cfg.fs,bad=[];for(const fs of [11,12,13,14,15,16]){cfg.fs=fs;applyTheme();render();const tr=document.querySelector('#tb tr');if(!tr)return 'нет строк';
        const r=[...tr.children].slice(0,4).map(td=>{const b=td.getBoundingClientRect();return b.top.toFixed(1)+'/'+b.height.toFixed(1)});if(new Set(r).size>1)bad.push(fs+': '+r.join(' '))}cfg.fs=f0;applyTheme();render();return bad.length?bad.join('; '):true})()"""),
    ('Алерт в Telegram — карточка как у пампов, без Binance и TV', """(async()=>{const s=sel||Object.keys(D)[0];const cc=tgCard(D[s],'⚡ <b>Импульс</b> X вверх +3.1% за 5 мин');const kb=JSON.stringify(cc.kb);if(/binance|tradingview/i.test(kb))return 'в кнопках остались ссылки: '+kb;
        const url=await tgImg(cc.text,s,'imp');const im=new Image();await new Promise(r=>{im.onload=r;im.onerror=r;im.src=url});return (url.startsWith('data:image/jpeg')&&url.length>40000&&im.width===1280&&im.height>700)||('картинка '+url.length+' '+im.width+'×'+im.height)})()"""),
    ('Тип движения по цене и ОИ', """(()=>{const a=[mvType(1,2),mvType(1,-2),mvType(-1,2),mvType(-1,-2),mvType(1,.2)].join(',');return (a==='nl,sq,ns,ll,'&&/Шорт-сквиз/.test(mvTx('sq',-2)))||a})()"""),
    ('Каскад ликвидаций', """(()=>{const s='ETHUSDT';ARC.length=0;delete LCAL[s+'SELL'];LC[s]=[];for(let i=0;i<5;i++)lcAdd(s,'SELL',lcThr(s)/3,Date.now());const x=ARC.find(e=>e.k==='lc');return (x&&/лонгов/.test(x.txt)&&ARC.filter(e=>e.k==='lc').length===1)||JSON.stringify(ARC.slice(0,2))})()"""),
    ('Время до разъедания плотности', """(()=>{const d=D.SOLUSDT,v=d.v1h;d.v1h=6e6;const m=eatMin('SOLUSDT',1e6);const now=Date.now();AN['t|1|1']={key:'t',s:'SOLUSDT',side:1,p:1,u0:2e6,usd:1.5e6,k:30,t0:now-6e5,seen:now,st:'eat',al:{},dist:.3,pv:2,eat:.25,eh:[[now-60000,2e6],[now,1.5e6]]};const h=anHTML();delete AN['t|1|1'];d.v1h=v;
        return (Math.round(m)===20&&eatTx(m)==='20 мин'&&/съесть от/.test(h)&&/по темпу ~3 мин/.test(h))||('m='+m+' '+(h.match(/⏱[^<]*/)||[''])[0])})()"""),
    ('Фильтр по биткоину глушит лонги против рынка', """(()=>{const d=D.BTCUSDT,now=Date.now(),h0=d.h,p0=d.p;d.h=[];for(let i=600;i>=0;i-=4)d.h.push([now-i*1000,100*(1-(600-i)/600*.02)]);d.p=d.h[d.h.length-1][1];const a=btcAgainst('SOLUSDT',1),b=btcAgainst('SOLUSDT',-1);
        cfg.btcF='mute';ARC.length=0;fireImp2(D.SOLUSDT,1,3,false,'SOL','⚡ Импульс SOL',{});const muted=!ARC.length;cfg.btcF='mark';d.h=h0;d.p=p0;return (a<-.9&&b===null&&muted)||JSON.stringify({a,b,muted})})()"""),
    ('Листинг: всплывашка и архив', """(()=>{ARC.length=0;lstAlert({ex:'Upbit',kind:'new',coins:['API3'],title:'API3 KRW market'});const x=ARC[0];return (x&&x.k==='lst'&&/Листинг на Upbit: API3/.test(x.txt))||JSON.stringify(x)})()"""),
    ('CVD строится из свечей', """(()=>{cfg.cvdOn=true;const k=cs.data().map((b,i)=>[(b.time+off())*1000,b.open,b.high,b.low,b.close,10,(i%3-1)*100]);cvdSet(sel,k);const n=cvF.data().length,last=cvF.data().slice(-1)[0];cfg.cvdOn=false;cvdSet(sel,k);return (n===k.length&&last&&isFinite(last.value)&&cvF.data().length===0)||('точек '+n)})()"""),
    ('Тепловая карта стакана рисуется', """(async()=>{cfg.hmOn=true;hmSwitch(sel);const p=cs.data().slice(-1)[0].close,now=Date.now(),pd0=D[sel].p;D[sel].p=p;HM.step=hmStep(p);HM.ready=true;HM.cols=[];for(let i=0;i<120;i++){const col=new Map();for(let k=-50;k<=50;k++)col.set(Math.floor(p*(1+k*.001)/HM.step),1e4+(k===10?5e5:0));HM.cols.push({t:now-(120-i)*2000,k:Int32Array.from(col.keys()),v:Float32Array.from(col.values())})}
        HM.need=1;hmReq();await new Promise(r=>setTimeout(r,400));const g=HM.img&&HM.img.getContext('2d'),px=g?g.getImageData(119,HM.rb1-Math.floor(p*1.01/HM.step),1,1).data[3]:0;D[sel].p=p;HM.ready=true;HM.bids.set(p*.99,1e5);hmSnap();const ok=HM.img&&HM.img.width===1800&&HM.img.height>10&&px>0&&HM.cols.length===121;D[sel].p=pd0;cfg.hmOn=false;hmReq();return ok||('картинка '+(HM.img?HM.img.width+'x'+HM.img.height:'нет')+' px '+px+' cols '+HM.cols.length)})()"""),
    ('Карта и алерт ликвидаций китов', """(async()=>{setView('chart');const c=sel.replace('USDT',''),pd0=D[sel].p,p=cs.data().slice(-1)[0].close,w0=OC.wl,p0=OC.pos;D[sel].p=p;OC.wl=[{a:'0xq1',n:'К1',av:5e6},{a:'0xq2',n:'К2',av:5e6}];OC.pos={'0xq1':{t:Date.now(),p:{[c]:{sz:1,px:p,v:3e6,liq:p*.993,lev:10,up:0}}},'0xq2':{t:Date.now(),p:{[c]:{sz:-1,px:p,v:2e6,liq:p*1.03,lev:5,up:0}}}};
        cfg.whLm=true;cfg.whLmAl=true;Object.keys(WLMA).forEach(k=>delete WLMA[k]);whMarks();ARC.length=0;whLmCheck();await new Promise(r=>setTimeout(r,300));const n=whLm.length,al=ARC.filter(x=>x.k==='wh').length,bars=document.querySelectorAll('#ov rect.wlm').length;OC.wl=w0;OC.pos=p0;D[sel].p=pd0;whMarks();
        return (n===2&&al===1&&bars>=1)||JSON.stringify({n,al,bars})})()"""),
    ('Звук ленты', """(async()=>{cfg.tsOn=true;let n=[];const o=window.tsBeep;tsBeep=(b,k)=>n.push(b);const thr=tsThr();tsAdd({s:sel,p:'1',q:String(thr*3),m:false});tsAdd({s:sel,p:'1',q:String(thr*2),m:true});tsAdd({s:sel,p:'1',q:String(thr/10),m:false});await new Promise(r=>setTimeout(r,200));tsBeep=o;cfg.tsOn=false;return (n.length===2&&n.includes(true)&&n.includes(false))||JSON.stringify(n)})()"""),
    ('Киты против толпы', """(()=>{const a=wvc({L:6e6,S:4e6},.71),b=wvc({L:9e6,S:1e6},.5),c=wvc({L:5e6,S:5e6},.52);return (Math.round(a.df)===-11&&/медвежьее толпы на 11/.test(a.t)&&a.c==='dn'&&b.c==='up'&&/заодно/.test(c.t))||JSON.stringify([a,b,c])})()"""),
    ('Айсберг: исполнено больше видимого, уровень держится', """(async()=>{setView('chart');cfg.iceOn=true;const p0=D[sel].p,p=cs.data().slice(-1)[0].close;D[sel].p=p*1.0002;HM.s=sel;HM.ready=true;HM.bids.clear();HM.bids.set(p,(iceThr()/p)/10);ARC.length=0;iceMk.length=0;Object.keys(ICE).forEach(k=>delete ICE[k]);
        for(let i=0;i<8;i++)iceAdd({s:sel,p:String(p),q:String(iceThr()/p/5),m:true});await new Promise(r=>setTimeout(r,300));const a=ARC.filter(x=>x.k==='ice').length,mk=iceMk.length,drawn=[...document.querySelectorAll('#ov text')].some(t=>/айсберг/.test(t.textContent));
        HM.bids.clear();HM.ready=false;iceMk.length=0;cfg.iceOn=false;D[sel].p=p0;return (a===1&&mk===1&&drawn)||JSON.stringify({a,mk,drawn})})()"""),
    ('Перекос фандинга перед выплатой', """(()=>{const now=Date.now(),S=['SOLUSDT','ETHUSDT','XRPUSDT','DOGEUSDT','ADAUSDT'],old=S.map(s=>[D[s].fr,D[s].nf]);S.forEach((s,i)=>{D[s].fr=-.002-i*.001;D[s].nf=now+5*6e4});Object.keys(FRAL).forEach(k=>delete FRAL[k]);FRC={};ARC.length=0;
        frAlChk();frAlChk();const L=ARC.filter(x=>x.k==='fr');S.forEach((s,i)=>{D[s].fr=old[i][0];D[s].nf=old[i][1]});return (L.length===3&&L.map(x=>x.s).sort().join()==='ADAUSDT,DOGEUSDT,XRPUSDT'&&/шорты платят лонгам/.test(L[0].txt))||JSON.stringify(L.map(x=>x.s+' '+x.txt))})()"""),
    ('VWAP: разрыв на смене суток и живое обновление', """(()=>{cfg.vwOn=true;const D0=Date.UTC(2026,11,10),k=[];for(let i=0;i<12;i++){const t=D0+20*36e5+i*36e5;k.push([t,100+i,101+i,99+i,100+i,10,0])}const s0=tf;tf='1h';vwSet(sel,k);const d=vwS.data(),gap=d.findIndex(x=>x.color);
        const d1=d[0].value,last=VW.lastV;vwLive({t:k[11][0]+36e5,h:'130',l:'110',c:'120',v:'10'},k[11][0]/1000-off()+3600);const after=vwS.data().length;tf=s0;cfg.vwOn=false;vwSet(sel,null);
        return (d.length===12&&gap===3&&Math.abs(d1-100)<1e-9&&after===13)||JSON.stringify({n:d.length,gap,d1,after})})()"""),
    ('Профиль объёма и сессии', """(()=>{cfg.vpOn=true;vpT=0;vpCalc();const ok1=VP&&VP.B.length===48&&VP.poc>=0;cfg.vpOn=false;const H=(y,m,d,tz,hh,mm)=>new Date(sesOpen(Date.UTC(y,m,d),tz,hh,mm)).toISOString().slice(11,16);
        const w=[H(2026,11,14,'Europe/London',8,0),H(2026,11,14,'America/New_York',9,30),H(2026,11,14,'Asia/Tokyo',9,0),H(2026,6,14,'Europe/London',8,0),H(2026,6,14,'America/New_York',9,30)].join(',');
        return (ok1&&w==='08:00,14:30,00:00,07:00,13:30')||JSON.stringify({ok1,w})})()"""),
    ('Наборы фильтров списка', """(()=>{const m0=cfg.mvc,h0=cfg.hideHv,s0=sk,d0=sd;cfg.fsets=[{name:'Крупные',f:Object.assign(fsGet(),{mvc:500,hideHv:true,sk:'natr',sd:-1})},{name:'Все',f:Object.assign(fsGet(),{mvc:0,hideHv:false})}];fsRender();
        document.querySelector('#fsets [data-fs="0"]').click();const a=cfg.mvc===500&&cfg.hideHv===true&&sk==='natr'&&document.querySelector('#fsets [data-fs="0"]').classList.contains('on');document.querySelector('#fsets [data-fsdel="1"]').click();const b=cfg.fsets.length===1;
        cfg.mvc=m0;cfg.hideHv=h0;sk=s0;sd=d0;cfg.fsets=[];volUI();fsRender();return (a&&b)||JSON.stringify({a,b,mvc:cfg.mvc})})()"""),
    ('Аномальную плотность сняли перед ценой', """(()=>{const d=D.SOLUSDT,now=Date.now();ARC.length=0;delete ANRM.SOLUSDT;const a={key:'x',s:'SOLUSDT',side:1,p:d.p*.997,u0:2e6,usd:2e6,k:30,t0:now-3e5,seen:now,st:'stand',al:{},dist:.3,pv:2,eat:0};anGone(a,d);const x=ARC.find(e=>e.k==='den');
        const b={key:'y',s:'SOLUSDT',side:1,p:d.p*.98,u0:2e6,usd:2e6,k:30,t0:now-3e5,seen:now,st:'stand',al:{},dist:2,pv:2,eat:0};anGone(b,d);return (a.st==='removed'&&x&&/сняли/.test(x.txt)&&ARC.length===1)||JSON.stringify({st:a.st,arc:ARC.map(e=>e.txt)})})()"""),
    ('Сессии: время открытия считается один раз (график не лагает)', """(()=>{SESC.clear();const d=Date.UTC(2026,11,10);const a=sesOpen(d,'Europe/London',8,0);let t=performance.now();for(let i=0;i<20000;i++)sesOpen(d,'Europe/London',8,0);const ms=performance.now()-t;return (a===d+8*36e5&&ms<60&&Object.keys(TZF).length>=1)||JSON.stringify({a:new Date(a).toISOString(),ms})})()"""),
    ('Ликвидации BTCUSD_PERP идут по BTCUSDT, чужих монет нет', """(()=>{for(const k in LC)delete LC[k];lcAdd('ZZZUSD_PERP','SELL',1e6);const z=Object.keys(LC).length===0;let s='BTCUSD_PERP';const m=/^([A-Z0-9]+)USD_?(PERP|\\d{6})?$/.exec(s);return (z&&m&&D[m[1]+'USDT']!=null)||JSON.stringify({z,LC:Object.keys(LC)})})()"""),
    ('Лента сигналов: колонки, превью и переход на график', """(()=>{const now=Date.now(),S=Object.keys(D).filter(s=>D[s].p&&s!=='BTCUSDT');const s0=S[0],s1=S[1],s2=S[2];PM[s0]={s:s0,st:'run',sc:80,t:now,c15:5,rv:3,buy:60,oi:2};ARC.unshift({k:'lc',s:s2,t:now-1e4,txt:'Каскад ликвидаций шортов: $1.2M за 30 с',dir:1,st:1});AN['zz']={key:'zz',s:s1,side:1,p:D[s1].p*.99,usd:9e5,t0:now,st:'stand',dist:1,al:{}};setView('sig');SG.h1='';sgRender();const V=$('sgv'),n=[...V.querySelectorAll('.sgcol')].map(c=>c.querySelectorAll('.sgc').length);const ok1=!V.hidden&&n[0]>=1&&n[1]>=1&&n[2]>=1&&document.body.classList.contains('nochart')&&$('sgph').textContent.length>3&&$('sgpb').querySelectorAll('.sgtl div').length===6;cfg.sgF='fav';sgRender();const nf=V.querySelectorAll('.sgc').length;cfg.sgF='all';sgRender();V.querySelector('.sgc [data-sgo]').click();const ok2=!cfg.sgView&&V.hidden&&!document.body.classList.contains('nochart');delete PM[s0];delete AN.zz;ARC.shift();return (ok1&&ok2&&nf===0)||JSON.stringify({n,ok1,ok2,nf})})()"""),
    ('Сводка под графиком и мини-графики в списке', """(()=>{cfg.sgStrip=true;sgStrip();const E=$('sgst'),ok=!E.hidden&&E.children.length===5;cfg.sgStrip=false;sgStrip();const off=E.hidden;cfg.sgStrip=true;const d=D[sel];const sp=C.spk(d);return (ok&&off&&/polyline|–/.test(sp[0]))||JSON.stringify({ok,off,sp:sp[0].slice(0,40)})})()"""),
    ('Сессии: кадр не пересчитывает раскладку страницы', """(()=>{cfg.sesOn=true;draw();const L=$('list'),e=document.createElement('div');L.appendChild(e);let ms=0;for(let i=0;i<30;i++){e.textContent='x'+i;const t0=performance.now();draw();ms+=performance.now()-t0}e.remove();const lines=$('ov').querySelectorAll('line').length;cfg.sesOn=false;draw();return (ms/30<1.5&&lines>0)||JSON.stringify({ms:ms/30,lines})})()"""),
    ('Пампер на тяжах: тейк от волатильности, а не +200%', """(()=>{const S=GTS.pump,b=S.pos.slice(),hv=cfg.hvVol,on=cfg.gtOn;cfg.gtOn=true;cfg.hvVol=1;hvC=null;S.pos=[];const s='BTCUSDT';D[s].natr=.2;gtOpen('pm',s,1,'тест',60);const p=S.pos.find(x=>x.s===s);
 S.pos.push({id:'old',s,dir:1,sd:1,p0:D[s].p,t:Date.now(),sl:10,tp:200,stop:-10,pk:0,conf:72,gt:'pump',ev:[]});gtHvFix();const o=S.pos.find(x=>x.id==='old');
 cfg.hvVol=0;const rh=cfg.rbHeavy;cfg.rbHeavy='';hvC=null;const L=Object.keys(D).find(x=>x!==s&&D[x].p&&!hvList().has(x));gtOpen('pm',L,1,'тест',60);const q=S.pos.find(x=>x.s===L);
 S.pos=b;cfg.hvVol=hv;cfg.rbHeavy=rh;cfg.gtOn=on;hvC=null;return (p&&p.tp<20&&p.sl>=1.5&&!p.tm&&o.tp<20&&o.sl<=4&&!o.tm&&q&&q.tp===200)||JSON.stringify({p:p&&[p.sl,p.tp,p.tm],o:[o.sl,o.tp,o.tm],q:q&&q.tp})})()"""),
    ('Тепловая карта: стакан идёт отдельным потоком через /public', """(()=>{setView('chart');delete WSB.hm;cfg.hmOn=true;hmWsSync();const u=hmW&&hmW.url,ok=!!u&&/\\/public\\/stream\\?streams=[a-z0-9]+@depth@500ms/.test(u)&&!kWant().some(x=>/depth/.test(x));cfg.hmOn=false;hmWsSync();return (ok&&!hmW)||JSON.stringify({u,kw:kWant()})})()"""),
    ('Звёздочка в «Слоях» выносит слой в шапку', """(()=>{const old=cfg.lyPin;cfg.lyPin=[];$('blay').click();$('bvw').querySelector('.lystar').click();const c=$('laypin').querySelector('[data-lp=bvw]'),was=!!cfg.vwOn;c&&c.click();const tog=!!cfg.vwOn!==was;$('bvw').querySelector('.lystar').click();const gone=!$('laypin').querySelector('[data-lp=bvw]');if(!!cfg.vwOn!==was)$('bvw').click();cfg.lyPin=old;document.body.click();return (!!c&&tog&&gone)||JSON.stringify({c:!!c,tog,gone})})()"""),
    ('Карта ликвидаций: уровни по плечам, выбитые убираются', """(()=>{const T0=Date.UTC(2026,0,1),k=[],oi=[];for(let i=0;i<40;i++){const p=100;k.push([T0+i*3e5,p,p+.1,p-.1,p,1,0,1e6,0,0,5e5]);oi.push({timestamp:T0+(i+1)*3e5,sumOpenInterest:String(1e5+i*1e3)})}
 const r=lqmCalc(oi,k),Lp=[...r.L.keys()].map(q=>q*r.st),Sp=[...r.S.keys()].map(q=>q*r.st);const has=(A,x)=>A.some(p=>Math.abs(p-x)<.3);
 const ok1=has(Lp,90)&&has(Lp,96)&&has(Lp,98)&&has(Lp,99)&&has(Sp,110)&&has(Sp,101);
 k.push([T0+40*3e5,100,100.2,97.5,98,1,0,1e6,0,0,5e5]);oi.push({timestamp:T0+41*3e5,sumOpenInterest:'1.4e5'});const r2=lqmCalc(oi,k),L2=[...r2.L.keys()].map(q=>q*r2.st);
 const ok2=!has(L2,98)&&!has(L2,99)&&has(L2,96)&&has(L2,90);return (ok1&&ok2)||JSON.stringify({Lp:Lp.map(x=>+x.toFixed(1)),Sp:Sp.map(x=>+x.toFixed(1)),L2:L2.map(x=>+x.toFixed(1))})})()"""),
    ('Etherscan: платная сеть пропускается, остальные работают', """(async()=>{const k=cfg.esKey,oc=cfg.ocOn,s0=Object.keys(D)[0],s1=Object.keys(D)[1],dm0=OC.dm[s0],dm1=OC.dm[s1],fv=fav;cfg.esKey='x';fav=[s0,s1];OC.dm[s0]={ch:'bsc',ta:'0xabc'};OC.dm[s1]={ch:'ethereum',ta:'0xdef'};ESNO.clear();
 const jx0=window.jx;let n=0;window.jx=async u=>{n++;return /chainid=56/.test(u)?{status:'0',message:'NOTOK',result:'Free API access is not supported for this chain. Please upgrade your api plan for full chain coverage.'}:{status:'0',message:'No transactions found',result:[]}};
 const ok0=cexList().includes(s0);for(let i=0;i<4;i++)await cexStep();const ok=ok0&&ESNO.has('bsc')&&!cexList().includes(s0)&&cexList().includes(s1)&&!ocErr.cex;
 window.jx=jx0;ESNO.clear();localStorage.removeItem('esno');if(dm0)OC.dm[s0]=dm0;else delete OC.dm[s0];if(dm1)OC.dm[s1]=dm1;else delete OC.dm[s1];cfg.esKey=k;fav=fv;return ok||JSON.stringify({ok0,esno:[...ESNO],err:ocErr.cex,n})})()"""),
    ('Магнит: подход к уровню — одно сообщение со всем, что там стоит', """(()=>{const s=sel,d=D[s],now=Date.now(),p0=d.p,h0=d.h,dn=d.dens,tg=window.tgSend;let sent=[];window.tgSend=(t,a,b,k)=>{sent.push([k,t]);return Promise.resolve(true)};const mt=cfg.mgTg;delete cfg.mgTg;
 mkLead=true;d.p=100;d.h=[[now-6e5,99],[now-2.9e5,99.2],[now-1e4,99.9]];d.dens=[{p:100.3,usd:5e7,side:-1,dist:.3,t0:now}];MGC[s]={t:now,L:new Map(),S:new Map([[Math.round(100.35/.25),7e5]]),st:.25,hod:100.32,lod:95,pdh:null,pdl:null};for(const k in MGAL)delete MGAL[k];mgN=[];
 mgCheck();const a=ARC[0],ok1=a&&a.k==='mg'&&a.s===s&&/плотность продажи/.test(a.txt)&&/хай дня/.test(a.txt)&&/ликвидации шортов/.test(a.txt)&&!sent.length;for(const k in MGAL)delete MGAL[k];for(const k in MGH)delete MGH[k];mgN=[];cfg.mgTg=true;mgCheck();const tgOk=sent.length===1&&sent[0][0]==='mg';if(mt==null)delete cfg.mgTg;else cfg.mgTg=mt;const n1=ARC.filter(x=>x.k==='mg').length;mgCheck();const n2=ARC.filter(x=>x.k==='mg').length;
 d.dens=[];MGC[s]={t:now,L:new Map(),S:new Map(),st:.25};for(const k in MGAL)delete MGAL[k];mgN=[];d.p=99.95;mgCheck();const n3=ARC.filter(x=>x.k==='mg').length;
 d.p=p0;d.h=h0;d.dens=dn;window.tgSend=tg;delete MGC[s];return (ok1&&tgOk&&n2===n1&&n3===n2)||JSON.stringify({a:a&&[a.k,a.txt],n1,n2,n3,tgOk,sent:sent.length})})()"""),
    ('Магнит: без спама — сдвиг уровня и слабая плотность не дают повторов', """(()=>{const s=sel,d=D[s],now=Date.now(),p0=d.p,h0=d.h,dn=d.dens,v0=d.vol,tg=window.tgSend;let sent=0;window.tgSend=()=>{sent++;return Promise.resolve(true)};mkLead=true;d.vol=3e8;
        const setup=(px,dens)=>{d.p=px;d.h=[[now-6e5,px*.99],[now-2.9e5,px*.992],[now-1e4,px*.999]];d.dens=dens;MGC[s]={t:now,L:new Map(),S:new Map(),st:.25}};for(const k in MGAL)delete MGAL[k];for(const k in MGH)delete MGH[k];mgN=[];
        const n=()=>ARC.filter(x=>x.k==='mg'&&x.s===s).length,n0=n();
        setup(100,[{p:100.3,usd:3e5,side:-1,dist:.3,t0:now}]);mgCheck();const weak=n()-n0;
        setup(100,[{p:100.3,usd:4e5,side:-1,dist:.3,t0:now},{p:100.32,usd:2e5,side:-1,dist:.32,t0:now}]);mgCheck();const a1=n()-n0;
        mgN=[];setup(100.05,[{p:100.38,usd:4e5,side:-1,dist:.33,t0:now},{p:100.4,usd:2.5e5,side:-1,dist:.35,t0:now}]);mgCheck();const a2=n()-n0;
        d.p=p0;d.h=h0;d.dens=dn;d.vol=v0;window.tgSend=tg;delete MGC[s];return (weak===0&&a1===1&&a2===1)||JSON.stringify({weak,a1,a2})})()"""),
    ('Плотность: «разъедают / почти съели / съели» — одно сообщение в Telegram, если доели сразу', """(async()=>{const tg=window.tgSend;let sent=[];window.tgSend=(t,a,b,k)=>{sent.push(t.slice(0,40));return Promise.resolve(true)};const on=cfg.anOn,s=sel,d=D[s];cfg.anOn=true;
        const a={s,side:-1,p:d.p*1.002,u0:2e6,usd:1e5,eat:.95,dist:.1,t0:Date.now()-6e4,al:{},k:400,pv:2,st:'eat'};const n0=ARC.filter(x=>x.k==='den').length;anAl(a,'e30',d);anAl(a,'e70',d);const n1=ARC.filter(x=>x.k==='den').length-n0;a.st='eaten';anAl(a,'eaten',d);
        await new Promise(r=>setTimeout(r,6500));const one=sent.length;const b={s,side:1,p:d.p*.998,u0:1e6,usd:6e5,eat:.4,dist:.1,t0:Date.now()-6e4,al:{},k:300,pv:1,st:'eat'};anAl(b,'e30',d);await new Promise(r=>setTimeout(r,6500));const two=sent.length;
        window.tgSend=tg;cfg.anOn=on;return (n1===1&&one===1&&/съели/.test(sent[0])&&two===2)||JSON.stringify({n1,one,two,sent})})()"""),
    ('Киты пачкой: первое сообщение сразу, остальные — одной сводкой', """(async()=>{const tg=window.tgSend;let sent=[];window.tgSend=(t)=>{sent.push(t);return Promise.resolve(true)};const s=Object.keys(D).find(x=>/USDT$/.test(x));delete WHB[s];
        const st=setTimeout;let fl=null;window.setTimeout=(f,ms)=>ms===6e4?(fl=f,1):st(f,ms);try{ocAlert('wh',s,'a','<b>a</b>',{side:-1,dv:2e6,nm:'A'});ocAlert('wh',s,'b','<b>b</b>',{side:-1,dv:5e6,nm:'B'});ocAlert('wh',s,'c','<b>c</b>',{side:1,dv:1e6,nm:'C'})}finally{window.setTimeout=st}
        const before=sent.length;if(fl)fl();const after=sent.length,txt=sent[sent.length-1]||'';window.tgSend=tg;delete WHB[s];return (before===1&&after===2&&/Ещё 2 кита/.test(txt)&&/шорт/.test(txt)&&/лонг/.test(txt)&&/B/.test(txt))||JSON.stringify({before,after,txt:txt.slice(0,200)})})()"""),
    ('Свои условия: срабатывает при входе в условие, без пачки при старте и с паузой', """(()=>{const s=Object.keys(D).find(x=>/USDT$/.test(x)&&D[x].p&&x!==sel),d=D[s],tg=window.tgSend;let sent=[];window.tgSend=t=>{sent.push(t);return Promise.resolve(true)};mkLead=true;const ca0=cfg.ca,v50=d.v5,va0=d.vavg,n0=d.natr;
        const r={id:'t1',n:'Тест',on:true,c:[{m:'vb',o:'ge',v:3},{m:'natr',o:'ge',v:.5}],cd:30,tg:true,snd:false};cfg.ca=[r];caReset(r);for(const x of Object.values(D)){x._v5=x.v5;x.v5=0}
        d.vavg=100;d.natr=1;d.v5=10;caCheck();const n1=ARC.filter(x=>x.k==='ca').length;d.v5=500;caCheck();const n2=ARC.filter(x=>x.k==='ca').length;caCheck();const n3=ARC.filter(x=>x.k==='ca').length;
        d.v5=10;caCheck();d.v5=500;caCheck();const n4=ARC.filter(x=>x.k==='ca').length;const okv=caOk({m:'ch',o:'ab',v:1},{ch:-2})&&!caOk({m:'ch',o:'al',v:1},{ch:-2})&&caFmt('vb',3.14)==='×3.1'&&caFmt('ch5',2)==='+2.00%';
        for(const x of Object.values(D)){x.v5=x._v5;delete x._v5}d.v5=v50;d.vavg=va0;d.natr=n0;cfg.ca=ca0;window.tgSend=tg;
        return (n2===n1+1&&n3===n2&&n4===n2&&sent.length===1&&/Тест/.test(sent[0])&&okv)||JSON.stringify({n1,n2,n3,n4,sent:sent.length,okv})})()"""),
    ('Свои условия: правило из примера и правка в настройках', """(async()=>{const ca0=cfg.ca;cfg.ca=[];openCfg('ca');await new Promise(r=>setTimeout(r,200));const b=document.querySelector('#ct [data-caadd="0"]');if(!b)return 'нет кнопки примера';b.click();await new Promise(r=>setTimeout(r,100));
        const r=cfg.ca[0],rows=document.querySelectorAll('#ct .carow').length,sel=document.querySelector('#ct [data-cam="0.0"]');sel.value='ch15';sel.dispatchEvent(new Event('input',{bubbles:true}));const m=cfg.ca[0].c[0].m;
        const inp=document.querySelector('#ct [data-cav="0.1"]');inp.value='4,5';inp.dispatchEvent(new Event('input',{bubbles:true}));const v=cfg.ca[0].c[1].v;document.querySelector('#ct [data-cadel="0"]').click();const left=cfg.ca.length;closeCfg();cfg.ca=ca0;
        return (r&&r.n==='Разгон с объёмом'&&rows===2&&m==='ch15'&&v===4.5&&left===0)||JSON.stringify({n:r&&r.n,rows,m,v,left})})()"""),
    ('Настройки открываются поверх любого раздела (в «Ленте» их перекрывало)', """(async()=>{const v0=document.body.dataset.view||'chart',bad=[];for(const v of Object.keys(VIEWS)){if(v==='reels'||v==='tiktok')continue;setView(v);await new Promise(r=>setTimeout(r,120));openCfg('grid');await new Promise(r=>setTimeout(r,60));const P=$('cfg'),R=P.querySelector('#ct').getBoundingClientRect(),el=document.elementFromPoint(R.x+R.width/2,R.y+Math.min(R.height/2,120));if(!P.contains(el))bad.push(v+':'+(el&&(el.id||el.className)));closeCfg()}setView('chart');return !bad.length||bad.join('; ')})()"""),
    ('Здоровье скринера: точка и список источников', """(()=>{const B=$('hlb');if(!B)return 'нет точки';B.click();const P=$('hlp'),n=P.querySelectorAll('.hlr').length,ok=!P.hidden&&n>=12;const st0=B.dataset.st;HLT.kl=Date.now()-3e5;const R=hlRows(),kl=R.find(r=>/Свечи/.test(r[0]));document.body.click();HLT.kl=Date.now();return (ok&&kl&&kl[1]==='bad'&&!!st0)||JSON.stringify({n,hidden:P.hidden,kl,st0})})()"""),
    ('Топ сейчас: оценка из нескольких сигналов', """(()=>{const now=Date.now(),S=Object.keys(D).filter(s=>D[s].p&&s!=='BTCUSDT'),a=S[0],b=S[1];PM[a]={s:a,st:'run',sc:80,t:now,rv:3,c15:4};ARC.unshift({k:'lc',s:a,t:now,txt:'Каскад',dir:1,st:1});ARC.unshift({k:'imp',s:b,t:now,txt:'Импульс',dir:-1});
 const T=sgScore(),A=T.find(o=>o.s===a),B=T.find(o=>o.s===b);setView('sig');SG.h1='';sgRender();const chip=$('sgv').querySelector('.sgtc[data-sgs="'+a+'"]');ARC.shift();ARC.shift();delete PM[a];setView('chart');
 return (A&&A.v>=40&&A.dir>0&&A.why.length>=2&&(!B||B.v<A.v)&&!!chip)||JSON.stringify({A,B,chip:!!chip})})()"""),
    ('Горячие клавиши: Лента ⇄ график, избранное, листание карточек', """(()=>{try{closeCfg()}catch(e){}document.activeElement&&document.activeElement.blur();const k=(code)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{code,key:'x',shiftKey:true,bubbles:true}));setView('chart');const s0=sel,f0=fav.slice();k('KeyQ');const a=cfg.sgView;k('KeyW');const fv=fav.includes(SG.sel||s0);k('KeyW');const fv2=fav.includes(SG.sel||s0);k('KeyQ');const b=!cfg.sgView;fav=f0;return (a&&fv&&!fv2&&b)||JSON.stringify({a,fv,fv2,b})})()"""),
    ('Автоотсев: слабый тип не звенит и не идёт в Telegram', """(()=>{const st0=JSON.stringify(ALS.st),a0=cfg.alAuto;ALS.st.ps={15:{n:40,w:10,sum:0}};ALS.st.imp={15:{n:40,w:30,sum:0}};cfg.alAuto=false;const off=!alMuted('ps');cfg.alAuto=true;const weak=alMuted('ps'),strong=!alMuted('imp');ALS.st.ps={15:{n:10,w:1,sum:0}};const few=!alMuted('ps');ALS.st=JSON.parse(st0);cfg.alAuto=a0;return (off&&weak&&strong&&few)||JSON.stringify({off,weak,strong,few})})()"""),
    ('Карта ликвидаций: часовая история до 5-минутной', """(()=>{const T0=Date.UTC(2026,0,1),k1=[],o1=[],k=[],oi=[];for(let i=0;i<30;i++){k1.push([T0+i*36e5,50,50.1,49.9,50,1,0,1e6,0,0,5e5]);o1.push({timestamp:T0+(i+1)*36e5,sumOpenInterest:String(2e5+i*4e3)})}
 const T5=T0+31*36e5;for(let i=0;i<20;i++){k.push([T5+i*3e5,52,52.05,51.95,52,1,0,1e6,0,0,5e5]);oi.push({timestamp:T5+(i+1)*3e5,sumOpenInterest:String(3.2e5+i*2e2)})}
 const a=lqmCalc(oi,k),b=lqmCalc(oi,k,[o1,k1]),has=(r,x)=>[...r.L.keys()].some(q=>Math.abs(q*r.st-x)<.2);const lb=b.LB&&b.LB.size>0;
 return (!has(a,45)&&has(b,45)&&has(b,49.5)&&lb)||JSON.stringify({a:[...a.L.keys()].map(q=>+(q*a.st).toFixed(1)),b:[...b.L.keys()].map(q=>+(q*b.st).toFixed(1)),lb})})()"""),
    ('Карта ликвидаций: рост одной только цены — это не новые позиции', """(()=>{const T0=Date.UTC(2026,0,1),k=[],oi=[];for(let i=0;i<30;i++){const p=100+i;k.push([T0+i*3e5,p,p+.1,p-.1,p,1,0,1e6,0,0,5e5]);oi.push({timestamp:T0+(i+1)*3e5,sumOpenInterest:'1000',sumOpenInterestValue:String(1000*p)})}
        const a=lqmCalc(oi,k);k.push([T0+30*3e5,130,130.1,129.9,130,1,0,1e6,0,0,5e5]);oi.push({timestamp:T0+31*3e5,sumOpenInterest:'1100',sumOpenInterestValue:'143000'});const b=lqmCalc(oi,k),sum=M=>[...M.values()].reduce((x,y)=>x+y,0);
        return (!a.L.size&&!a.S.size&&Math.abs(sum(b.L)-6500)<1&&Math.abs(sum(b.S)-6500)<1)||JSON.stringify([a.L.size,a.S.size,sum(b.L),sum(b.S)])})()"""),
    ('Лонги и шорты: считаем монеты, а не доллары', """(()=>{const T=Date.UTC(2026,0,1),Q=[1000,1100,1050,1250,1200,1200],C=[10,11,10,9,10,12],H=Q.map((q,i)=>({timestamp:T+i*3e5,sumOpenInterest:String(q),sumOpenInterestValue:String(q*C[i])})),K=C.map((c,i)=>[T+(i-1)*3e5,'0','0','0',String(c),'100',0,'0',1,'60','0',0]);
        // +100 на росте = лонги +1050$, −50 на падении = лонги −525$, +200 на падении = шорты +1900$, −50 на росте = шорты −475$, цена +20% без новых монет = ничего
        const d=lsCalc(H,[],[],K,{t:T+3e5},null),r=lsLead(d),kk=d.all.map(x=>x.k).join(),ok1=kk==='lo,lc,so,sc,'&&d.all.map(x=>Math.round(x.dv)).join()==='1050,-525,1900,-475,0'&&Math.abs(d.ch-20)<1e-9&&d.oi===14400&&r.k==='so'&&Math.round(r.v)===1425&&d.sum.lo===0&&d.sum.lc===525&&d.per==='С начала пампа';
        // одна цена: +20% за 15 минут, монет столько же — «новых позиций почти нет»; ОИ прямо сейчас с той же ценой — новый шаг решает ход цены
        const f=lsCalc([1,2,3,4].map(i=>({timestamp:T+i*3e5,sumOpenInterest:'500'})),[],[],K,null,null),g=lsLead(f).k,L=lsCalc(H,[],[],K,null,{t:T+5*3e5+12e4,q:1300,p:11}),e=L.all[L.all.length-1],bad=lsCalc(H,[],[],K,null,{t:T+9*3e5+18e5,q:9e9,p:11}).all.length;
        // цена не изменилась — решают сделки по рынку: 60 из 100 куплено = лонги; нет такого поля (запасной источник) — не угадываем
        const E=K.map(x=>{const y=x.slice();y[4]='10';return y}),t1=lsCalc(H,[],[],E,null,null).all[0].k,t2=lsCalc(H,[],[],E.map(x=>x.slice(0,8)),null,null).all[0].k;
        return (ok1&&g===''&&e.k==='so'&&e.dv===1150&&L.all.length===6&&bad===5&&t1==='lo'&&t2==='')||JSON.stringify({kk,dv:d.all.map(x=>x.dv),ch:d.ch,oi:d.oi,r,sum:d.sum,per:d.per,g,e,bad,t1,t2})})()"""),
    ('Лонги и шорты: панель показывает обе стороны, без NaN и обрезанных слов', """(async()=>{const s=sel,keep=[PMS[s],LSW.d,WLQ[s],lsHide],T=Math.floor(Date.now()/3e5)*3e5,f=async(Q,C,lq,P)=>{const n=Q.length,H=Q.map((q,i)=>({timestamp:T-(n-1-i)*3e5,sumOpenInterest:String(q)})),K=C.map((c,i)=>[T-(n-i)*3e5,'0','0','0',String(c),'100',0,'0']);
          const d=lsCalc(H,P||[],[],K,{t:T-864e5*3},null);d.s=s;LSW.d=d;WLQ[s]=lq||[];lsDraw();const W=$('lsw'),o=[];for(const ff of ['',"'DejaVu Sans',Verdana,sans-serif"]){W.style.fontFamily=ff;const r=W.getBoundingClientRect();if(r.width>345)o.push('широкая '+Math.round(r.width));W.querySelectorAll('.lsg span,.lsg b,.lsl span,.lsst span,.lsh b').forEach(e=>{const q=e.getBoundingClientRect();if(q.width&&(q.right>r.right||q.left<r.left||q.height>22))o.push((ff?'широкий шрифт: ':'')+e.textContent)})}W.style.fontFamily='';return [W.querySelector('.lsst').textContent,W.textContent,o.join(),W.hidden]};
        setView('chart');PMS[s]={t:T-36e5,p:1,t5:1,h:1};lsHide={};const M=Date.now()-6e4;
        const a=await f([3e8,3.03e8,3.06e8,3.1e8],[.11,.108,.107,.105]),b=await f([3.1e8,3.06e8,3.03e8,3e8],[.105,.107,.108,.11],[[M,'BUY',42e3],[M,'SELL',5e6]]),c=await f([3.1e8,3.06e8,3.03e8,3e8],[.11,.108,.107,.105],[[M,'SELL',42e3]],[{longAccount:'.51'},{longAccount:'.48'}]),e=await f([3e8,3.03e8,3.06e8,3.1e8],[.105,.107,.108,.11]),z=await f([3e8,3e8,3e8,3e8],[.105,.107,.108,.11]);
        const h0=LSW.h;lsDraw();const n0=$('lsw').firstChild;lsDraw();const same=n0===$('lsw').firstChild&&h0===LSW.h;
        if(keep[0])PMS[s]=keep[0];else delete PMS[s];LSW.d=keep[1];if(keep[2])WLQ[s]=keep[2];else delete WLQ[s];lsHide=keep[3];lsDraw();
        const ok=/Шорты набирают: \+\$/.test(a[0])&&/Шорты закрывают: −\$/.test(b[0])&&/ликвидировало шортов \$42K/.test(b[0])&&!/лонгов/.test(b[0])&&/Лонги закрывают: −\$/.test(c[0])&&/ликвидировало лонгов \$42K/.test(c[0])&&/Крупные в лонг48% \(было 51%\)/.test(c[1])&&/Лонги набирают: \+\$/.test(e[0])&&/Новых позиций почти нет/.test(z[0]);
        const all=[a,b,c,e,z];return (ok&&same&&all.every(x=>!x[2]&&!x[3]&&!/NaN|undefined|null|Infinity/.test(x[1])))||JSON.stringify({same,all})})()"""),
    ('Колонки «Изм 15м», «Изм 1ч» и «Объём 5м»: точное окно, без провала в начале свечи', """(()=>{const n=Date.now(),D0=Date.now,fr=.2,t0=n-fr*3e5;Date.now=()=>n;try{const mk=N=>Array.from({length:N},(_,i)=>{const o=100+i,c=101+i;return [t0-(N-1-i)*3e5,o,c,o,c,1,0,1000]});
        const k=mk(15);k[14][7]=100;const d={s:'XUSDT',p:115};natrSet(d,k,115,1);   // свеча открыта 1 минуту назад: в ней 100$, в прошлой 1000$ → за 5 минут 100+1000·0.8=900
        const a=[Math.round(d.v5),Math.round(d.v1h),+d.p1h.toFixed(2),+(d.ch1h-(115/102.2-1)*100).toFixed(6),+(d.ch15-(115/111.2-1)*100).toFixed(6)].join();
        d.p=116;d.h=[[n-19*6e4,90],[n-15*6e4+500,100],[n-6e4,110]];chLive(d,n);const b=[+(d.ch15-16).toFixed(6),+(d.ch1h-(116/102.2-1)*100).toFixed(6)].join();   // дальше ведёт поток цен
        const y={s:'YUSDT',p:104};natrSet(y,mk(3),104,1);const z={s:'ZUSDT',p:104};natrSet(z,mk(1),104,NaN);   // монете несколько минут
        return (a==='900,11900,102.2,0,0'&&b==='0,0'&&y.ch1h===null&&y.ch15===null&&y.v5===1800&&y.natr>0&&z.natr===null&&z.v5===1000)||JSON.stringify({a,b,y,z})}finally{Date.now=D0}})()"""),
    ('Колонка «ОИ»: изменение за сутки, а не с открытия страницы', """(async()=>{const F0=window.fetch,d=D.SOLUSDT,o=d.oi,o0=d.o0;let now=0,H=[{sumOpenInterest:'200'},{sumOpenInterest:'250'}],q=250;
        window.fetch=async u=>{const s=String(u);if(s.includes('openInterestHist'))return new Response(JSON.stringify(H));now++;return new Response(JSON.stringify({openInterest:String(q)}))};let a,b,c,n;
        try{await oi24(d);await oi24(d);a=d.oi;n=now;H=[];delete d.o0;await oi24(d);b=d.oi;q=300;await oi24(d);c=d.oi}finally{window.fetch=F0;d.oi=o;if(o0)d.o0=o0;else delete d.o0}
        return (Math.abs(a-25)<1e-9&&!n&&b===0&&Math.abs(c-20)<1e-9)||JSON.stringify({a,n,b,c})})()"""),
    ('Запасной источник ОИ: нужный шаг и столько точек, сколько просили', """(async()=>{const f=window._of,seen=[];window._of=async u=>{seen.push(decodeURIComponent(String(u)));return new Response(JSON.stringify({retCode:0,result:{list:[{timestamp:'2',openInterest:'20'},{timestamp:'1',openInterest:'10'}]}}))};
        let a,b;try{a=await byAlt('https://fapi.binance.com/futures/data/openInterestHist?symbol=SOLUSDT&period=5m&limit=13');b=await byAlt('https://fapi.binance.com/futures/data/openInterestHist?symbol=SOLUSDT&period=1h&limit=500')}finally{window._of=f}
        return (a.length===2&&a[0].timestamp===1&&/intervalTime=5min&limit=13/.test(seen[0])&&/intervalTime=1h&limit=200/.test(seen[1])&&b.length===2)||JSON.stringify([seen,a])})()"""),
    ('Карта ликвидаций сверяется с реальными ликвидациями', """(()=>{const keep={s:LQM.s,st:LQM.st,L:LQM.L,S:LQM.S,pp:LQM.pp},acc=JSON.stringify(LQACC),p0=D[sel].p,on=cfg.lqmOn;cfg.lqmOn=true;
 Object.assign(LQM,{s:sel,st:1,L:new Map([[95,1e6],[80,2e5]]),S:new Map([[110,9e5]]),pp:96,chk:[],mk:[],rl:[]});D[sel].p=94.5;lqmTick();const n1=LQM.chk.length,gone=!LQM.L.has(95);
 LQM.chk[0].t-=61000;lqmLiq(sel,'SELL',5e4,LQM.chk[0].t+2000);lqmTick();const m=LQM.mk[0];
 D[sel].p=111;LQM.pp=109;lqmTick();LQM.chk[0].t-=61000;lqmTick();const m2=LQM.mk[1];
 Object.assign(LQM,keep,{chk:[],mk:[],rl:[]});D[sel].p=p0;LQACC=JSON.parse(acc);try{localStorage.setItem('lqmAcc',acc)}catch(e){}cfg.lqmOn=on;
 return (n1===1&&gone&&m&&m.ok&&m.sum===5e4&&m2&&!m2.ok)||JSON.stringify({n1,gone,m,m2})})()"""),
    ('Лента: «Где сейчас ходит» — по NATR, тихая уходит, старый импульс не висит', """(()=>{const now=Date.now(),S=Object.keys(D).filter(s=>D[s].p&&s!=='BTCUSDT'&&okS(D[s])),K=Object.keys(D).map(s=>[D[s],{hM:D[s].hM,hT:D[s].hT,k5:D[s].k5,k5T:D[s].k5T,natr:D[s].natr,v1h:D[s].v1h,h:D[s].h}]),A0=ARC.splice(0),P0=Object.assign({},PM);for(const k in PM)delete PM[k];SGW.in={};
 const put=(s,q,natr,hM=2)=>{const d=D[s];Object.assign(d,{hM,hT:now,k5T:now,natr,v1h:0,h:[],k5:[...Array(12)].map((_,i)=>[now-(12-i)*3e5+1e3,d.p*(1+(i===5?q*2/100:0)),d.p])})};
 for(const [d] of K)d.hM=0;const [a,b,c,e]=S;put(a,1.5,1);put(b,3,2);put(c,1.2,5);const run=()=>sgCards().run,g=()=>run().map(o=>o.s).join();
 const r1=g()===[b,a].join(),x=run()[0],r2=x.big==='×3.0'&&x.st&&/За час 6.0%, обычно 2.0%/.test(x.ds);put(a,1.2,1);const r3=g()===[b,a].join();put(a,1.05,1);const r4=g()===b;put(a,1.2,1);const r5=g()===b;
 ARC.unshift({k:'imp',s:e,t:now-40*6e4,txt:'+3% за минуту',dir:1});const r6=g()===b;ARC[0].t=now-6e4;const r7=g()===[b,e].join();
 ARC.length=0;ARC.push(...A0);for(const k in P0)PM[k]=P0[k];for(const [d,o] of K)Object.assign(d,o);SGW.in={};return (r1&&r2&&r3&&r4&&r5&&r6&&r7)||JSON.stringify({r1,r2,r3,r4,r5,r6,r7,x})})()"""),
    ('График не лагает: нет :has() на весь документ, подпись % не читает раскладку, ОИ доезжает', """(async()=>{setView('chart');const bad=[];for(const S of document.styleSheets){let R;try{R=S.cssRules}catch(e){continue}for(const r of R)if(/(^|,|\\s)(body|html|:root)[^\\s>+~]*:has\\(/.test(r.selectorText||''))bad.push(r.selectorText)}
 const L=$('login'),app=$('app'),w=()=>new Promise(r=>setTimeout(r,60));const h0=L.hidden;L.hidden=false;await w();const on=getComputedStyle(app).visibility==='hidden'&&getComputedStyle(L).visibility==='visible';L.hidden=true;await w();const offv=getComputedStyle(app).visibility==='visible';L.hidden=h0;await w();
 const p={point:{x:200,y:120}},d=D[sel],p0=d.p;d.p=cs.coordinateToPrice(260);xhPctShow(p);const E=$('xhp'),r=E.getBoundingClientRect(),C=$('chart').getBoundingClientRect(),psw=chart.priceScale('right').width(),pos=Math.abs(C.right-psw-r.right)<=1.5&&Math.abs(r.top+r.height/2-C.top-120)<=1.5&&E.textContent[0]==='+';
 const ds=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetWidth');let reads=0;Object.defineProperty(HTMLElement.prototype,'offsetWidth',{configurable:true,get(){if(this===E)reads++;return ds.get.call(this)}});xhPctShow({point:{x:200,y:140}});Object.defineProperty(HTMLElement.prototype,'offsetWidth',ds);xhPctShow(null);const hid=E.style.display==='none';d.p=p0;
 const k0=Object.keys(oc);let oi=true;if(k0.length>1){const f0=oiFollow,seen={};oiFollow=o=>{seen[k0.find(k=>oc[k]===o)]=1};oiFollowQ();for(let i=0;i<12;i++)await new Promise(r=>requestAnimationFrame(r));oiFollow=f0;const need=k0.filter(k=>!oiShort(oc[k])&&oc[k].el._vis!==false);oi=need.every(k=>seen[k])}
 return (!bad.length&&on&&offv&&pos&&!reads&&hid&&oi)||JSON.stringify({bad,on,offv,pos,reads,hid,oi})})()"""),
    ('Зажать левую кнопку и крутить колесо: линии там же, где свечи, график не прыгает', lambda pg: drag_wheel(pg)),
    ('Лента: карточки не пересоздаются при обновлении', """(()=>{const now=Date.now(),s=Object.keys(D).find(x=>D[x].p&&x!=='BTCUSDT');ARC.unshift({k:'lc',s,t:now,txt:'Каскад ликвидаций шортов: $1M за 30 с',dir:1,st:1});setView('sig');sgRender();const e1=$('sgv').querySelector('.sgcol[data-col="wh"] .sgc[data-sgs="'+s+'"]');sgRender();sgRender();const e2=$('sgv').querySelector('.sgcol[data-col="wh"] .sgc[data-sgs="'+s+'"]');ARC.shift();setView('chart');return (!!e1&&e1===e2)||JSON.stringify({e1:!!e1,same:e1===e2})})()"""),
    ('Фандинг: та же монета не чаще раза в 4 часа', """(()=>{const now=Date.now(),s='SOLUSDT',o=[D[s].fr,D[s].nf];FRC={};Object.keys(FRAL).forEach(k=>delete FRAL[k]);const n0=ARC.filter(x=>x.k==='fr').length;
 D[s].fr=-.003;D[s].nf=now+5*6e4;frAlChk();const n1=ARC.filter(x=>x.k==='fr').length;D[s].nf=now+5*6e4+36e5;D[s].nf=now+6*6e4;frAlChk();const n2=ARC.filter(x=>x.k==='fr').length;
 D[s].fr=-.006;D[s].nf=now+7*6e4;frAlChk();const n3=ARC.filter(x=>x.k==='fr').length;D[s].fr=o[0];D[s].nf=o[1];FRC={};return (n1===n0+1&&n2===n1&&n3===n2+1)||JSON.stringify({n0,n1,n2,n3})})()"""),
    ('Аптик: робот внутри спреда — да, обычный рост цены — нет', """(()=>{const s='LINKUSDT',k0=[...RB.keys()],nh=cfg.rbNoHv;cfg.rbNoHv=false;hvC=null;const run=(ex,f)=>{delete rbBk[ex+'|'+s];for(let i=0;i<9;i++){const [B,A]=f(i);rbBook(ex,s,B,A)}return [...RB.values()].filter(x=>x.ex===ex&&x.s===s&&x.type==='uptick')};
 const trend=run('bin',i=>[[[100+i*.01,37.3],[99.9,50]],[[100.05+i*.01,500],[100.2,80]]]);
 const robot=run('byb',i=>[[[100+i*.01,37.3],[99.9,50]],[[100.2,500],[100.3,80]]]);
 const round=run('okx',i=>[[[100+i*.01,100],[99.9,50]],[[100.2,500],[100.3,80]]]);
 for(const k of [...RB.keys()])if(!k0.includes(k))RB.delete(k);cfg.rbNoHv=nh;hvC=null;
 return (!trend.length&&robot.length===1&&!round.length)||JSON.stringify({trend:trend.length,robot:robot.length,round:round.length,r:robot[0]&&[robot[0].n,robot[0].t1r,robot[0].insr]})})()"""),
    ('Ерши: статистика по монете и вкладка', """(()=>{const s=Object.keys(D).find(x=>okS(D[x])&&/USDT$/.test(x)),now=Date.now(),sp=new Map();const add=(m,d,p,r)=>sp.set(now-m*6e4,{t:now-m*6e4,d,p,r,v:1e5,tp:100});
 add(10,1,2.5,80);add(30,-1,1.2,70);add(50,1,.6,90);add(70,-1,3.1,55);add(300,1,2,80);const keep=RU.c[s];RU.c[s]={sp,at:now,lt:now,t0:now-8*36e5,n:0};
 const o={p:cfg.ruP,d:cfg.ruD,r:cfg.ruR,dir:cfg.ruDir};cfg.ruP=4;cfg.ruD=1;cfg.ruR=60;cfg.ruDir='all';const a1=ruStats(s);cfg.ruD=3;const a=ruStats(s);cfg.ruR=50;const b=ruStats(s);cfg.ruD=5;const b5=ruStats(s);cfg.ruD=3;cfg.ruR=60;cfg.ruDir='up';const c=ruStats(s);cfg.ruP=8;cfg.ruDir='all';const d8=ruStats(s);
 cfg.ruP=4;cfg.ruR=60;cfg.ruD=3;setView('ruff');RU.h='';ruRender();const row=$('ruv').querySelector('tr[data-rus="'+s+'"]');setView('chart');
 if(keep)RU.c[s]=keep;else delete RU.c[s];Object.assign(cfg,{ruP:o.p,ruD:o.d,ruR:o.r,ruDir:o.dir});
 return (a1.n===1&&a.n===3&&a.up===2&&a.dn===1&&b.n===3&&b5.n===4&&c.n===2&&d8.n===4&&Math.abs(a.mx-2.5)<1e-9&&!row)||JSON.stringify({a1:a1&&a1.n,a:a&&a.n,b:b&&b.n,b5:b5&&b5.n,c:c&&c.n,d8:d8&&d8.n,row:!!row})})()"""),
    ('Ерши в списке справа: переключатель и клик по монете', """(()=>{const FL0=cfg.ruFl;cfg.ruFl=0;setView('chart');const s=Object.keys(D).find(x=>okS(D[x])&&/USDT$/.test(x)&&x!==sel)||sel,now=Date.now(),keep=RU.c[s],m0=cfg.lsMode;RU.c[s]={sp:new Map([[now-6e5,{t:now-6e5,d:1,p:2.5,r:80,v:1e5,tp:100}],[now-9e5,{t:now-9e5,d:-1,p:2.4,r:80,v:1e5,tp:100}]]),at:now,lt:now,t0:now-8*36e5,n:0};
 const o={p:cfg.ruP,d:cfg.ruD,r:cfg.ruR,dir:cfg.ruDir};Object.assign(cfg,{ruP:4,ruD:3,ruR:60,ruDir:'all'});$('lmode').querySelector('[data-lsw=ruff]').click();RU.sh='';ruSide();
 const hid=$('list').style.display==='none'&&!$('rul').hidden,row=$('rul').querySelector('tr[data-rus="'+s+'"]');const tf0=tf;if(row)row.click();const picked=sel===s&&tf==='5s';tf=tf0;tfBtns();$('lmode').querySelector('[data-lsw=coins]').click();const back=$('list').style.display===''&&$('rul').hidden;
 if(keep)RU.c[s]=keep;else delete RU.c[s];Object.assign(cfg,{ruP:o.p,ruD:o.d,ruR:o.r,ruDir:o.dir});cfg.lsMode=m0;lsApply();cfg.ruFl=FL0;return (hid&&!!row&&picked&&back)||JSON.stringify({hid,row:!!row,picked,back})})()"""),
    ('Ерши в списке: панель справа не раздувается', """(()=>{const m0=cfg.lsMode,w0=cfg.sw;cfg.lsMode='ruff';lsApply();swSig='';for(let i=0;i<5;i++){fitT=0;fitSig='';fit(1)}const w1=cfg.sw;cfg.lsMode=m0||'coins';lsApply();cfg.sw=w0;applyTheme();return (w1===w0)||JSON.stringify({w0,w1})})()"""),
    ('Водяной знак: по центру, 20%, цвет из темы', """(()=>{const W=()=>JSON.parse(JSON.stringify(chart.options().watermark)),sk0=cfg.skin;skinSet('term');const a=W();skinSet('feed');const b=W();cfg.wmOn=false;theme();const off=W().visible;cfg.wmOn=true;cfg.wmOp=50;theme();const c=W();cfg.wmOp=20;skinSet(sk0||'classic');const ok=a.visible&&a.text==='mamkupiscreener'&&a.horzAlign==='center'&&a.vertAlign==='center'&&a.color==='rgba(230,230,230,0.05)'&&b.color==='rgba(23,24,28,0.05)'&&off===false&&/,0\.5\)$/.test(c.color)&&a.fontSize>=20&&a.fontSize<=96;return ok||JSON.stringify({a,b,c,off})})()"""),
    ('Водяной знак под свечами: тело свечи не перекрыто', """(async()=>{const op=cfg.wmOp,c=cfg.col;cfg.wmOp=100;WMW=0;wmApply(1);chart.applyOptions({watermark:{fontSize:400}});await new Promise(r=>setTimeout(r,250));const cv=chart.takeScreenshot(),x=cv.getContext('2d'),dpr=cv.width/$('chart').querySelector('canvas').parentElement.parentElement.parentElement.offsetWidth||1;
        const d=cs.data(),R=chart.timeScale().getVisibleLogicalRange();let bad=0,n=0;for(let i=Math.max(0,Math.ceil(R.from));i<Math.min(d.length,Math.floor(R.to));i++){const k=d[i];if(!k||k.open==null||Math.abs(k.close-k.open)/k.open<.003)continue;const X=chart.timeScale().timeToCoordinate(k.time),Y=cs.priceToCoordinate((k.open+k.close)/2);if(X==null||Y==null)continue;const p=x.getImageData(Math.round(X*devicePixelRatio),Math.round(Y*devicePixelRatio),1,1).data,want=k.close>=k.open?c.cu:c.cdn,w=parseInt(want.slice(1),16);n++;if(Math.abs(p[0]-(w>>16&255))+Math.abs(p[1]-(w>>8&255))+Math.abs(p[2]-(w&255))>12)bad++}
        cfg.wmOp=op;WMW=0;wmApply(1);return (n>5&&bad===0)||JSON.stringify({n,bad})})()"""),
    ('Ерши: игла на фоне спокойных свечей — да, обычная волатильность — нет', """(async()=>{const s='RUTESTUSDT',now=Math.floor(Date.now()/6e4)*6e4,mk=(i,o,h,l,c)=>[now-(40-i)*6e4,String(o),String(h),String(l),String(c),'1',0,'100000'];
        const calm=[],vol=[],tick=[];for(let i=0;i<40;i++){calm.push(i===30?mk(i,100,100.6,99.98,100.03):mk(i,100,100.06,99.95,100.01));vol.push(i===30?mk(i,100,100.6,99.98,100.03):mk(i,100,100.6,99.6,100.1));tick.push(i===30?mk(i,.74,.744,.74,.74):i===20?mk(i,.74,.747,.74,.74):mk(i,.74,.741,.739,.74))};const runup=[];for(let i=0;i<40;i++){const b=100*(1+(i>=25&&i<30?(i-24)*.004:i>=30?.02:0));runup.push(i===30?mk(i,b,b*1.009,b*.9998,b*1.0003):mk(i,b,b*1.0006,b*.9995,b*1.0001))}
        const f0=window.fetch,bb=window.bnBusy,bn=window.bnBan,m0=cfg.lsMode;let K=calm;window.fetch=async(u,o)=>/klines\?symbol=RUTEST/.test(String(u))?new Response(JSON.stringify(K),{status:200,headers:{'content-type':'application/json'}}):f0(u,o);window.bnBusy=()=>false;window.bnBan=()=>false;D[s]={s,p:100,vol:5e6,h:[]};cfg.lsMode='ruff';
        const run=async()=>{delete RU.c[s];RU.busy=0;const keep=Object.keys(D).filter(x=>x!==s&&!RU.c[x]);keep.forEach(x=>RU.c[x]={sp:new Map(),at:Date.now(),lt:Date.now(),rg:[]});await ruLoad();keep.forEach(x=>delete RU.c[x]);return RU.c[s]?[...RU.c[s].sp.values()]:null};
        let A,B,C,E2,e='';try{A=await run();K=vol;B=await run();K=tick;C=await run();K=runup;E2=await run()}catch(x){e=String(x)}finally{window.fetch=f0;window.bnBusy=bb;window.bnBan=bn;delete D[s];delete RU.c[s];cfg.lsMode=m0}
        return (!e&&A&&A.length===1&&Math.abs(A[0].p-.6)<1e-6&&A[0].d===1&&B&&B.length===0&&C&&C.length===1&&Math.abs(C[0].p-.9459)<1e-3&&E2&&E2.length===0)||JSON.stringify({e,A:A&&A.map(x=>[x.p,x.r,x.bg]),B:B&&B.map(x=>[x.p,x.bg]),C:C&&C.map(x=>[x.p,x.bg]),E2:E2&&E2.map(x=>[x.p,x.bg])})})()"""),
    ('Ерши: охват — все монеты Binance, от неликвида к ликвиду', """(()=>{const a0=cfg.ruAll;cfg.ruAll=true;const A=ruCoins();cfg.ruAll=false;const L=ruCoins();cfg.ruAll=a0;const nOk=Object.values(D).filter(d=>okS(d)&&!isEq(d.s)&&/USDT$/.test(d.s)&&d.p>0).length;
        const first=A.every((s,i)=>!i||D[A[i-1]].vol<=D[s].vol);return (A.length>=L.length&&L.every(s=>okS(D[s]))&&first&&A.every(s=>!isEq(s)))||JSON.stringify({A:A.length,L:L.length,nOk,first})})()"""),
    ('Ерши: монеты из списка — сделки пишутся заранее для 5s', """(()=>{const m0=cfg.lsMode,l0=RU.lst,S=Object.keys(D).filter(x=>/USDT$/.test(x)&&x!==sel).slice(0,3);cfg.lsMode='ruff';RU.lst=S;secRL=[];secRT=0;SECQ.length=0;secRu();const ok1=S.every(s=>secRL.includes(s)&&SECQ.includes(s));
        RU.lst=S.concat(Object.keys(D).filter(x=>/USDT$/.test(x)&&!S.includes(x)).slice(0,2));secRu();const ok3=secRL.length===Math.min(12,RU.lst.length);cfg.lsMode='coins';secRu();const ok2=!secRL.length;cfg.lsMode=m0;RU.lst=l0;SECQ.length=0;return (ok1&&ok2&&ok3)||JSON.stringify({ok1,ok2,ok3,secRL,q:SECQ})})()"""),
    ('Ерши: на секундном графике кружок — на секунде иглы', """(()=>{const t0=tf,b0=SEC.get(sel),m=Math.floor(Date.now()/6e4-3)*60,b=[];for(let i=0;i<60;i++)b.push([m+i,100,i===37?101:100.1,i===12?99:99.9,100,1]);SEC.set(sel,b);tf='5s';
        const u=ruSecT({t:m*1000,d:1}),d=ruSecT({t:m*1000,d:-1});tf='1m';const k=ruSecT({t:m*1000,d:1});tf=t0;if(b0)SEC.set(sel,b0);else SEC.delete(sel);return (u===(m+37)*1000&&d===(m+12)*1000&&k===m*1000)||JSON.stringify({u,d,k,m})})()"""),
    ('Ерши в списке: в каждой строке столько же ячеек, сколько колонок', """(()=>{const FL0=cfg.ruFl;cfg.ruFl=0;const s=Object.keys(D).find(x=>/USDT$/.test(x)&&D[x].p),now=Date.now(),keep=RU.c[s],m0=cfg.lsMode,d0=cfg.ruD;RU.c[s]={sp:new Map([[now-6e5,{t:now-6e5,d:1,p:.8,r:80,v:1e5,tp:100}],[now-9e5,{t:now-9e5,d:1,p:.7,r:80,v:1e5,tp:100}]]),at:now,lt:now,t0:now-8*36e5,rg:[]};cfg.ruD=1;cfg.lsMode='ruff';lsApply();RU.sh='';ruSide();
        const th=$('rul').querySelectorAll('thead th').length,tr=$('rul').querySelector('tbody tr'),td=tr?tr.children.length:0,vol=tr&&/\$/.test(tr.children[[...$('rul').querySelectorAll('thead th')].findIndex(x=>/Объём/.test(x.textContent))].textContent);
        if(keep)RU.c[s]=keep;else delete RU.c[s];cfg.ruD=d0;cfg.lsMode=m0;lsApply();cfg.ruFl=FL0;return (th>0&&th===td&&vol)||JSON.stringify({th,td,vol})})()"""),
    ('Лимит Binance: вес запросов считается, фоновые загрузки уступают заранее', """(()=>{const w=[bnW('https://fapi.binance.com/fapi/v1/klines?symbol=X&interval=1m&limit=480'),bnW('https://fapi.binance.com/fapi/v1/klines?symbol=X&interval=1m&limit=50'),bnW('https://fapi.binance.com/fapi/v1/aggTrades?symbol=X&limit=1000'),bnW('https://fapi.binance.com/fapi/v1/ticker/24hr'),bnW('https://fapi.binance.com/fapi/v1/depth?symbol=X&limit=1000'),bnW('https://fapi.binance.com/futures/data/openInterestHist?symbol=X&period=5m')];
        const e0=bnEst(),b0=bnBg();return (JSON.stringify(w)==='[2,1,20,40,20,0]'&&typeof e0==='number'&&b0===(e0>900))||JSON.stringify({w,e0,b0})})()"""),
    ('Ерши: в списке только монеты, где ёрш был хотя бы дважды', """(()=>{const FL0=cfg.ruFl;cfg.ruFl=0;const S=Object.keys(D).filter(x=>/USDT$/.test(x)&&D[x].p).slice(0,2),now=Date.now(),keep=S.map(s=>RU.c[s]),m0=cfg.lsMode,d0=cfg.ruD;const e=(m,p)=>[now-m*6e4,{t:now-m*6e4,d:1,p,r:80,v:1e5,tp:100}];
        RU.c[S[0]]={sp:new Map([e(5,.8)]),at:now,lt:now,t0:now-8*36e5,rg:[]};RU.c[S[1]]={sp:new Map([e(5,.8),e(15,.9),e(25,.3)]),at:now,lt:now,t0:now-8*36e5,rg:[]};cfg.ruD=1;cfg.lsMode='ruff';lsApply();RU.sh='';ruSide();
        const r0=!!$('rul').querySelector('tr[data-rus="'+S[0]+'"]'),r1=$('rul').querySelector('tr[data-rus="'+S[1]+'"]'),n1=r1&&+r1.children[1].querySelector('b').textContent;
        S.forEach((s,i)=>{if(keep[i])RU.c[s]=keep[i];else delete RU.c[s]});cfg.ruD=d0;cfg.lsMode=m0;lsApply();cfg.ruFl=FL0;return (!r0&&!!r1&&n1===2)||JSON.stringify({r0,r1:!!r1,n1})})()"""),
    ('Ерши в списке: сортировка и порядок для листания', """(()=>{const FL0=cfg.ruFl;cfg.ruFl=0;const S=Object.keys(D).filter(x=>/USDT$/.test(x)&&D[x].p).slice(0,3),now=Date.now(),keep=S.map(s=>RU.c[s]),m0=cfg.lsMode,d0=cfg.ruD,s0=RU.srt,x0=RU.dir;const e=(m,p)=>[now-m*6e4,{t:now-m*6e4,d:1,p,r:80,v:1e5,tp:100}];
        S.forEach((s,i)=>{const sp=new Map();for(let k=0;k<2+i*2;k++)sp.set(...e(5+k*7,.6+k*.1+(2-i)*.5));RU.c[s]={sp,at:now,lt:now,t0:now-8*36e5,rg:[]}});cfg.ruD=5;cfg.lsMode='ruff';RU.srt='n';RU.dir=-1;lsApply();RU.sh='';ruSide();
        const L1=(RU.lst||[]).filter(s=>S.includes(s)),rows=[...$('rul').querySelectorAll('tr[data-rus]')].map(r=>r.dataset.rus).filter(s=>S.includes(s));RU.srt='mx';RU.dir=-1;ruSide();const L2=(RU.lst||[]).filter(s=>S.includes(s));
        S.forEach((s,i)=>{if(keep[i])RU.c[s]=keep[i];else delete RU.c[s]});cfg.ruD=d0;cfg.lsMode=m0;RU.srt=s0;RU.dir=x0;lsApply();
        cfg.ruFl=FL0;return (JSON.stringify(L1)===JSON.stringify([S[2],S[1],S[0]])&&JSON.stringify(rows)===JSON.stringify(L1)&&L2[0]===S[0])||JSON.stringify({S,L1,rows,L2})})()"""),
    ('Ерши: где ставить лимитку — доля исполнения и уровень игл', """(()=>{const A=[.6,.7,.8,.9,1].map(p=>({p})),F=ruFill(A).map(z=>[z.f,z.d,z.k,z.n]);const s=sel,now=Date.now(),keep=RU.c[s],o={p:cfg.ruP,d:cfg.ruD,r:cfg.ruR,dir:cfg.ruDir};Object.assign(cfg,{ruP:4,ruD:3,ruR:60,ruDir:'all'});
        const sp=new Map();[[5,1,.8,101],[15,1,.9,101.1],[25,1,.85,101.05],[35,1,2.5,103],[45,-1,.7,99.3],[55,-1,.75,99.28]].forEach(([m,d,p,tp])=>{const t=now-m*6e4;sp.set(t,{t,d,p,r:80,v:1e5,tp})});RU.c[s]={sp,at:now,lt:now,t0:now-8*36e5,rg:[]};
        const st=ruStats(s);if(keep)RU.c[s]=keep;else delete RU.c[s];Object.assign(cfg,{ruP:o.p,ruD:o.d,ruR:o.r,ruDir:o.dir});
        const ok=JSON.stringify(F)==='[[0.8,0.7,4,5],[0.5,0.8,3,5],[0.25,0.9,2,5]]'&&st.lvU.n===4&&st.lvU.k===3&&Math.abs(st.lvU.p-101.1)<1e-9&&st.lvD.n===2&&st.lvD.k===2&&Math.abs(st.iv-10)<1e-6;return ok||JSON.stringify({F,lvU:st.lvU,lvD:st.lvD,iv:st.iv})})()"""),
    ('Ерши: карточка монеты над списком и сворачивание', """(()=>{const s=sel,now=Date.now(),keep=RU.c[s],m0=cfg.lsMode,c0=cfg.ruCard,d0=cfg.ruD;cfg.ruD=3;const sp=new Map();[[5,1,.8],[15,1,.9],[25,-1,.7],[35,-1,.75]].forEach(([m,d,p])=>{const t=now-m*6e4;sp.set(t,{t,d,p,r:80,v:1e5,tp:D[s].p*(1+d*p/100)})});RU.c[s]={sp,at:now,lt:now,t0:now-8*36e5,rg:[]};
        cfg.lsMode='ruff';cfg.ruCard=true;lsApply();ruCard();const E=document.querySelector('#rul .rucd'),t1=E.textContent,sides=E.querySelectorAll('.rusd').length,rows=E.querySelectorAll('.rufr').length,hist=!!E.querySelector('.ruhist svg rect');
        E.querySelector('[data-rucard="0"]').click();const col=E.textContent.includes('карточка монеты')&&!E.querySelector('.rusd');E.querySelector('[data-rucard="1"]').click();const back=!!E.querySelector('.rusd');
        if(keep)RU.c[s]=keep;else delete RU.c[s];cfg.lsMode=m0;cfg.ruCard=c0;cfg.ruD=d0;lsApply();return (sides===2&&rows>=4&&hist&&/Шорт сверху/.test(t1)&&/Лонг снизу/.test(t1)&&col&&back)||JSON.stringify({sides,rows,hist,col,back,t1:t1.slice(0,120)})})()"""),
    ('Сетка и мульти-ТФ: свечи загружаются (нет двух функций с одним именем)', """(async()=>{const m0=cfg.mgOn,mm=cfg.mgMode;cfg.mgOn=true;cfg.mgMode='mtf';mgBuild(1);await new Promise(r=>setTimeout(r,2500));const n=mgCh.map(c=>{try{return c.se.data().length}catch(e){return -1}});cfg.mgOn=m0;cfg.mgMode=mm;mgBuild(1);
        const src0=[...document.scripts].map(x=>x.text).join('\\n'),src=src0.slice(Math.max(0,src0.indexOf('LightweightCharts=Oe}()'))),dup=Object.entries([...src.matchAll(/(?:^|[\\s;}])(?:async\\s+)?function\\s+([A-Za-z_$][\\w$]*)\\s*\\(/g)].reduce((a,m)=>(a[m[1]]=(a[m[1]]||0)+1,a),{})).filter(([k,v])=>v>1&&k!=='step').map(x=>x[0]);
        return (n.length>0&&n.every(x=>x>10)&&!dup.length)||JSON.stringify({n,dup})})()"""),
    ('Ерши вживую: закрытая свеча из сокета сразу даёт ерша', """(()=>{const WS0=window.WebSocket;let url='',sock=null;window.WebSocket=function(u){url=u;sock=this;this.close=()=>{}};const S=Object.keys(D).filter(x=>/USDT$/.test(x)).slice(0,2),now=Math.floor(Date.now()/6e4)*6e4,keep=S.map(s=>RU.c[s]),m0=cfg.lsMode,l0=RU.lst;
        const c={sp:new Map(),at:now,lt:0,t0:now-8*36e5,rg:[]};const K=[];for(let i=0;i<20;i++)K.push([now-(25-i)*6e4,100,100.06,99.95,100.01,1,0,1e5]);ruAdd(c,K);RU.c[S[0]]=c;RU.c[S[1]]={sp:new Map(),at:now,lt:now,rg:[]};
        cfg.lsMode='ruff';RU.lst=S.slice();ruWK='';ruWT=0;ruW=null;ruLive();const okUrl=/@kline_1m/.test(url)&&url.toLowerCase().includes(S[0].toLowerCase());
        const before=c.sp.size;if(sock&&sock.onmessage)sock.onmessage({data:JSON.stringify({data:{s:S[0],k:{t:now-4*6e4,o:'100',h:'100.7',l:'99.99',c:'100.02',v:'1',T:0,q:'100000',x:true}}})});const after=c.sp.size,x=[...c.sp.values()][0];
        window.WebSocket=WS0;ruW=null;ruWK='';S.forEach((s,i)=>{if(keep[i])RU.c[s]=keep[i];else delete RU.c[s]});cfg.lsMode=m0;RU.lst=l0;
        return (okUrl&&before===0&&after===1&&x&&Math.abs(x.p-.7)<1e-6)||JSON.stringify({okUrl,url:url.slice(0,120),before,after,x})})()"""),
    ('Горячие клавиши: ← → меняют таймфрейм', """(()=>{setView('chart');const t0=tf;const B=[...document.querySelectorAll('#tf [data-t]')].filter(b=>b.offsetParent);const i=B.findIndex(b=>b.dataset.t==='5m');if(i<0)return 'нет 5m: '+B.map(b=>b.dataset.t).join();B[i].click();const k=(code)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{code,key:code,bubbles:true}));k('ArrowRight');const a=tf;k('ArrowLeft');k('ArrowLeft');const b=tf;const back=B.find(x=>x.dataset.t===t0);if(back)back.click();return (a===B[i+1].dataset.t&&b===B[i-1].dataset.t)||JSON.stringify({a,b,t0})})()"""),
    ('Аптик: в алерте перевес стакана', """(()=>{const k='bin|XTESTUSDT';rbBk[k]={B:[[100,50],[99.9,40]],A:[[100.1,10],[100.2,10]]};const a=rbImb({ex:'bin',s:'XTESTUSDT'});rbBk[k].A=[[100.1,500]];const b=rbImb({ex:'bin',s:'XTESTUSDT'});rbBk[k].A=[[100.1,90]];const c=rbImb({ex:'bin',s:'XTESTUSDT'});delete rbBk[k];return (/покупатели ×4\.5/.test(a)&&/продавцы ×5\.6/.test(b)&&c==='стакан ровный')||JSON.stringify({a,b,c})})()"""),
    ('Ерши: алерт — повтор той же глубины в диапазоне, один раз; на росте и на разной глубине молчит', """(()=>{const s=Object.keys(D).find(x=>/USDT$/.test(x)&&D[x].p&&x!==sel),tg=window.tgSend,a0=cfg.ruAl,d0=cfg.ruD,r0=cfg.ruR,f0=cfg.ruFl;let sent=[];window.tgSend=t=>{sent.push(t);return Promise.resolve(true)};const aS=cfg.ruAlS,rs=RST.L,lr=localStorage.getItem('ruR');RST.own=1;RST.L=[];cfg.ruAlS=false;cfg.ruAl=true;cfg.ruD=3;cfg.ruR=60;delete cfg.ruFl;mkLead=true;
        const now=Math.floor(Date.now()/6e4)*6e4,run=(slope,p1,p2,dir)=>{delete RUN[s];sent=[];const c={sp:new Map(),at:now,lt:0,t0:now-8*36e5,rg:[]},n=110,K=[];
         for(let i=0;i<n;i++){const o=100*(1+slope*i/100)+(i%4)*.05,sp=i===80?[1,p1]:i===108?[dir,p2]:null;K.push([now-(n-i)*6e4,o,sp&&sp[0]>0?o*(1+sp[1]/100):o+.06,sp&&sp[0]<0?o*(1-sp[1]/100):o-.05,o+.01,1,0,1e5])}
         ruAdd(c,K.slice(0,105),false,s);const q0=sent.length;ruAdd(c,K.slice(105),true,s);const q1=sent.length;ruAdd(c,[[now,100,100.05,99.95,100.01,1,0,1e5]],true,s);return [q0,q1,sent.length].join('')+(sent[0]?' '+sent[0].split('\\n')[0].replace(/<[^>]+>/g,''):'')};
        const A=run(0,.8,.75,1),B=run(0,.8,.75,-1),C=run(.04,.8,.75,1),E=run(0,.8,1.3,1),n1=ARC.filter(x=>x.k==='ru'&&x.s===s).length;cfg.ruFl=0;const G=run(.04,.8,.75,1);
        cfg.ruAlS=aS;RST.L=rs;lr==null?localStorage.removeItem('ruR'):localStorage.setItem('ruR',lr);cfg.ruAl=a0;cfg.ruD=d0;cfg.ruR=r0;cfg.ruFl=f0;window.tgSend=tg;delete RUN[s];ARC=ARC.filter(x=>!(x.k==='ru'&&x.s===s));
        return (/^011 🦔 Ёрш повторился .*▲0.80% → ▲0.75% через 28 мин · стоит в диапазоне 0\\.\\d%/.test(A)&&/^011 .*▲0.80% → ▼0.75%/.test(B)&&C==='000'&&E==='000'&&/^011 /.test(G)&&n1===2)||JSON.stringify({A,B,C,E,G,n1})})()"""),
    ('Ерши ⭐: игла торчит из диапазона — отметка, отдельный алерт и подсчёт результата', """(()=>{const s=Object.keys(D).find(x=>/USDT$/.test(x)&&D[x].p&&x!==sel),tg=window.tgSend,o=[cfg.ruAl,cfg.ruAlS,RST.L,localStorage.getItem('ruR'),RST.own];let sent=[];window.tgSend=t=>{sent.push(t.split('\\n')[0].replace(/<[^>]+>/g,''));return Promise.resolve(true)};cfg.ruAl=true;cfg.ruAlS=true;mkLead=true;
        const now=Math.floor(Date.now()/6e4)*6e4,bar=(t,o,h,l,c)=>[t,o,h,l,c,1,0,1e5],go=(p1,p2,d2,amp,tail)=>{RST.own=1;RST.L=[];delete RUN[s];sent=[];const n=110,k=tail.length,c={sp:new Map(),at:now,lt:0,t0:now-8*36e5,rg:[]},K=[];
         for(let i=0;i<n;i++){const O=100+(i%5)*amp,sp=i===80?[1,p1]:i===108?[d2,p2]:null;K.push(bar(now-(n+k-i)*6e4,O,sp&&sp[0]>0?O*(1+sp[1]/100):O+.05,sp&&sp[0]<0?O*(1-sp[1]/100):O-.05,O+.01))}
         ruAdd(c,K.slice(0,105),false,s);for(const z of K.slice(105))ruAdd(c,[z],true,s);const a=sent.join(' / ');tail.forEach((z,i)=>ruAdd(c,[bar(now-(k-i)*6e4,...z)],true,s));return {a,L:RST.L.slice()}},f=[100.1,100.15,100.05,100.1],e=[];
        const A=go(.8,.8,1,.05,[f,[100.1,101.1,100.1,100.2],f]),a=A.L[0];if(!a||a.st!=='d'||Math.abs(a.res-(.4-.07))>1e-6||!/^⭐ Ёрш торчит из диапазона .*▲0.80% → ▲0.80%/.test(A.a)||/ \\/ /.test(A.a))e.push('тейк '+JSON.stringify(A));
        const S=go(.8,.8,1,.05,[f,[100.1,101.9,100.1,100.2]]).L[0];if(!S||Math.abs(S.res+.87)>1e-6)e.push('стоп в минуту входа '+JSON.stringify(S));
        const W=go(.8,.8,1,.05,[f,f]).L[0];if(!W||W.st!=='w')e.push('ждёт '+JSON.stringify(W));
        const X=go(.8,.8,-1,.05,[f]);if(X.L.length||!/Ёрш повторился/.test(X.a))e.push('разные стороны '+JSON.stringify(X));const Y=go(.8,.8,1,.35,[f]);if(Y.L.length||!/Ёрш повторился/.test(Y.a))e.push('широкий диапазон '+JSON.stringify(Y));
        RST.L=[{s,t:now,d:1,lv:100,m:.8,r:1,lt:now,st:'d',res:.33},{s,t:now-6e5,d:1,lv:100,m:.8,r:1,lt:now,st:'d',res:-.87}];const q=ruSum(),h=ruStHtml();if(q.k!==2||q.w!==1||Math.abs(q.a+.27)>1e-9||!/в плюс 50%/.test(h))e.push('сводка '+JSON.stringify(q));
        [cfg.ruAl,cfg.ruAlS,RST.L]=o;RST.own=o[4];o[3]==null?localStorage.removeItem('ruR'):localStorage.setItem('ruR',o[3]);window.tgSend=tg;delete RUN[s];ARC=ARC.filter(x=>!(x.k==='ru'&&x.s===s));$('ctoasts').innerHTML='';return !e.length||e.join(' || ')})()"""),
    ('Прострел: одиночный молчит, повтор похожей глубины приходит, в падающей монете — нет', """(()=>{const s=Object.keys(D).find(x=>/USDT$/.test(x)&&okS(D[x])),d=D[s],F=window.psFire,o=[cfg.psRep,cfg.psP,cfg.psR,cfg.psFlat,cfg.psD,d.h,d.p,RU.c[s]],now=Math.floor(Date.now()/6e4)*6e4;let got=[];cfg.psRep=true;cfg.psP=1.5;cfg.psR=60;cfg.psFlat=true;cfg.psD='both';
        const a0=ARC.length,i0=imps.length,mk=sl=>{d.h=[];for(let i=0;i<280;i++)d.h.push([Date.now()-12e5+i*4200,100*(1+sl*i/280)])},w=(ago,p,dir)=>{for(const k in psLast)if(k.startsWith(s))delete psLast[k];const n=ARC.length;psChk(s,{t:now-ago*6e4,o:100,h:dir>0?100+p:100.1,l:dir<0?100-p:99.9,c:100.1},'bin');return ARC.length>n?ARC[0].txt:''};
        const old=RU.c[s];delete RU.c[s];mk(0);for(const k in PSH)if(k.endsWith(s))delete PSH[k];const r1=w(40,2,1),r2=w(20,3.5,1),r3=w(5,3.2,-1);cfg.psRep=false;const r4=w(1,6,1);cfg.psRep=true;for(const k in PSH)delete PSH[k];mk(-.1);const r5=w(30,2,1)+w(3,2.1,1);
        [cfg.psRep,cfg.psP,cfg.psR,cfg.psFlat,cfg.psD,d.h,d.p]=o;if(old)RU.c[s]=old;for(const k in PSH)delete PSH[k];while(ARC.length>a0)ARC.shift();while(imps.length>i0)imps.shift();$('ctoasts').innerHTML='';
        return (!r1&&!r2&&/вниз 3.2%.*повтор: 3.5% был/.test(r3)&&!!r4&&!r5)||JSON.stringify({r1,r2,r3,r4,r5})})()"""),
    ('Лента: магнит, ерши и свои условия попадают в колонки', """(async()=>{const s=Object.keys(D).find(x=>/USDT$/.test(x)&&D[x].p);arch('ru',s,'Ерши на тесте: 3 за час',0);arch('mg',s,'Магнит тест',1);arch('ca',s,'Своё условие тест',1);setView('sig');await new Promise(r=>setTimeout(r,400));try{sgRender&&sgRender()}catch(e){}
        const txt=$('sgv').textContent;setView('chart');return (/Ерши на тесте/.test(txt)&&/Магнит тест/.test(txt)&&/Своё условие тест/.test(txt))||'нет в ленте: '+['Ерши на тесте','Магнит тест','Своё условие тест'].filter(x=>!txt.includes(x)).join(', ')})()"""),
    ('Телефон: график сверху во всю ширину, список под ним', lambda pg: mobile_layout(pg)),
    ('Что нового: одна дата на день', """(()=>{newsShow(true);const d=[...document.querySelectorAll('#news .nwd')].map(e=>e.textContent),dup=d.filter((x,i)=>i&&d[i-1]===x).length,items=document.querySelectorAll('#news .nwi').length;$('news').hidden=true;return (dup===0&&items>=NEWS.reduce((a,n)=>a+n.items.length,0))||('повторов даты '+dup+', пунктов '+items)})()"""),
    ('Ссылка из алерта на монету не с Binance — объясняет, а не молчит', """(async()=>{const T=$('toasts');T.innerHTML='';const s0=sel;location.hash='ZZQXUSDT';await new Promise(r=>setTimeout(r,300));const t=T.textContent;location.hash='ETHUSDT';await new Promise(r=>setTimeout(r,300));const ok2=sel==='ETHUSDT';history.replaceState(null,'',location.pathname);pick(s0);T.innerHTML='';
        return (/ZZQX нет во фьючерсах Binance/.test(t)&&ok2)||('тост: '+t.slice(0,80)+', ETH открыт '+ok2)})()"""),
    ('Сокеты: пауза растёт при обрывах, сбрасывается после долгой жизни', """(()=>{const now=Date.now(),q={target:{_t0:now-800}},lg={target:{_t0:now-9e4}},k='zz'+Math.random();const d1=wsBack(k,1000,q),d2=wsBack(k,1000,q),ok1=!wsOk(k);let d=0;for(let i=0;i<8;i++)d=wsBack(k,1000,q);const d3=wsBack(k,1000,lg);
        dispatchEvent(new Event('online'));const ok2=wsOk(k)&&wsOk('нет такого');delete WSB[k];
        return (d1>=2000&&d1<2500&&d2>=4000&&d2<4500&&d<=60400&&d>=6e4&&d3<1500&&ok1&&ok2)||JSON.stringify({d1,d2,d,d3,ok1,ok2})})()"""),
    ('Роботы: обрыв одной биржи не перезапускает остальные', """(()=>{const o={bin:window.rbBin,byb:window.rbByb},ex=cfg.rbEx,mk=cfg.rbMkt,sy=rbSyms,saved=Object.assign({},rbWs),called=[];for(const n in rbWs)delete rbWs[n];
        window.rbBin=()=>called.push('bin');window.rbByb=()=>called.push('byb');cfg.rbEx=['bin','byb'];cfg.rbMkt=['fut'];rbSyms=['BTCUSDT'];const f=()=>({c:0,close(){this.c=1}});rbWs.bint=f();rbWs.bind=f();rbWs.byb=f();const bt=rbWs.bint,by=rbWs.byb;
        rbRe('bind');const ok=called.join()==='bin'&&bt.c===1&&!rbWs.bint&&!rbWs.bind&&rbWs.byb===by&&by.c===0;cfg.rbEx=['byb'];called.length=0;rbRe('bint');const off=called.length===0;
        window.rbBin=o.bin;window.rbByb=o.byb;cfg.rbEx=ex;cfg.rbMkt=mk;rbSyms=sy;for(const n in rbWs)delete rbWs[n];Object.assign(rbWs,saved);return (ok&&off)||JSON.stringify({called,ok,off})})()"""),
    ('Здоровье: строка подключений к Binance', """(()=>{const sv=Object.assign({},WSB);for(const x in WSB)delete WSB[x];const k='zzh';WSB[k]={n:2,u:Date.now()+5000};const r=hlRows().find(x=>/Подключения к Binance/.test(x[0]));WSB[k].u=Date.now()-4e5;const r2=hlRows().find(x=>/Подключения к Binance/.test(x[0]));delete WSB[k];Object.assign(WSB,sv);
        return (r&&r[1]==='warn'&&/из 300 за 5 минут/.test(r[2])&&/1 поток/.test(r[2])&&r2&&!/поток/.test(r2[2]))||JSON.stringify({r,r2})})()"""),
    ('Быстрое листание монет не шлёт Binance больше 10 сообщений в секунду', """(async()=>{const k0=kw,s0=sel,sent=[],WS0=window.WebSocket,fk={readyState:1,close(){},send:x=>sent.push(JSON.parse(x))};if(k0)k0.onclose=null;window.WebSocket=function(u,p){return u===W+'/ws'?fk:p?new WS0(u,p):new WS0(u)};Object.assign(window.WebSocket,{OPEN:1,CONNECTING:0,CLOSING:2,CLOSED:3});kw=fk;await new Promise(r=>setTimeout(r,350));const L=vis.slice(0,6);
        for(let i=0;i<30;i++){sel=L[i%L.length];kSwitch()}const burst=sent.length;await new Promise(r=>setTimeout(r,450));const want=kWant().slice().sort().join(),got=kSubs.slice().sort().join();window.WebSocket=WS0;kw=null;sel=s0;kSwitch();if(k0)try{k0.close()}catch(_){}kSock();
        return (burst<=2&&sent.length<=4&&want===got)||JSON.stringify({burst,all:sent.length,want,got})})()"""),
    ('Быстрое листание: история грузится только для монеты, где остановились', """(async()=>{const s0=sel,f0=window.fetch;let n=0;await new Promise(r=>setTimeout(r,400));const L=vis.filter(x=>x!==sel).slice(0,7);L.forEach(s=>KC.delete(s+tf));
        window.fetch=(u,o)=>{const st=new Error().stack||'';if(/klines\\?symbol=/.test(String(u))&&/limit=1[05]00/.test(String(u))&&/pick/.test(st)&&!/wRun/.test(st))n++;return f0(u,o)};
        for(const s of L){pick(s);await new Promise(r=>setTimeout(r,30))}const mid=n;await new Promise(r=>setTimeout(r,1000));window.fetch=f0;const last=L[L.length-1],ok=sel===last&&KC.has(last+tf),tot=n;pick(s0);
        return (mid<=1&&tot<=2&&ok)||JSON.stringify({mid,tot,ok})})()"""),
    ('Ерши: подпись зоны не налезает на метки игл', """(()=>{const W2=900,ty=200;RU.mb=[[880,212,204],[820,212,204],[760,212,204],[700,190,182]];const tw=['🦔 шорт 0.82% · 100.82 · 3/6'].map(t=>[...t].length*6.2+8)[0];
        let tx=W2-8,anc='end';const band=RU.mb.filter(m=>(m[2]!=null&&Math.abs(m[2]-ty)<12)||(m[1]>ty-12&&m[1]<ty+7));for(let g=0;g<40;g++){const hit=band.filter(m=>m[0]>tx-tw-16&&m[0]<tx+16);if(!hit.length)break;tx=Math.min(...hit.map(m=>m[0]))-18;if(tx-tw<4){tx=8;anc='start';break}}
        const src=ovDraw.toString(),live=src.includes('band.filter(m=>m[0]>tx-tw-16')&&src.includes('RU.mb.push([X,Y,lbl?ty:null])');RU.mb=[];return (live&&tx===682&&anc==='end')||JSON.stringify({live,tx,anc})})()"""),
    ('Киты: один кит в нескольких монетах сразу — одно сообщение', """(async()=>{const sent=[],tg0=window.tgSend,j0=window.jx,wl0=OC.wl,pos0=OC.pos,wm=cfg.whMin,a='0xtestwhale0000000000000000000000000000001';window.tgSend=(h)=>{sent.push(String(h));return Promise.resolve()};
        OC.wl=[{a,n:'',av:5e6,pm:2e6}];OC.pos={[a]:{t:Date.now()-6e4,p:{BTC:{sz:-1,px:100,v:3e5,liq:0,lev:10,up:0}}}};const P=(coin,sz,v)=>({position:{coin,szi:String(sz),entryPx:'100',positionValue:String(v),liquidationPx:'150',leverage:{value:10},unrealizedPnl:'0'}});
        window.jx=async()=>({assetPositions:[P('BTC',-5,15e5),P('ETH',-3,9e5),P('SOL',-2,6e5)],marginSummary:{accountValue:'5000000'}});cfg.whMin=2e5;['BTCUSDT','ETHUSDT','SOLUSDT'].forEach(s=>delete WHB[s]);let err='';try{await whPoll()}catch(e){err=e.message}
        window.jx=j0;window.tgSend=tg0;OC.wl=wl0;OC.pos=pos0;cfg.whMin=wm;['BTCUSDT','ETHUSDT','SOLUSDT'].forEach(s=>delete WHB[s]);const w=sent.filter(h=>/Кит Hyperliquid/.test(h));
        return (w.length===1&&/сразу 3 монеты/.test(w[0])&&/BTC/.test(w[0])&&/ETH/.test(w[0])&&/SOL/.test(w[0])&&w[0].indexOf('BTC')<w[0].indexOf('SOL'))||JSON.stringify({err,n:w.length,s:w.map(h=>h.slice(0,120))})})()"""),
    ('DEX: направление алерта не спорит с ценой', """(async()=>{const sent=[],o0=window.ocAlert,j0=window.jx,dm0=OC.dm,dt0=OC.dexT;window.ocAlert=(k,s,t,h)=>sent.push([k,s,t,h]);OC.dm={SOLUSDT:{ch:'solana',pa:'PAIR1',dx:'raydium',liq:1e6}};OC.dexT={};
        const pr=(b,se,pc)=>({pairs:[{pairAddress:'PAIR1',volume:{m5:137000,h1:140000,h24:6e6},txns:{m5:{buys:b,sells:se}},priceChange:{m5:pc},liquidity:{usd:1e6}}]});const vv=D.SOLUSDT.vol;D.SOLUSDT.vol=6e6;window.jx=async()=>pr(619,292,-17.09);await dexScan();OC.dexT={};window.jx=async()=>pr(619,292,1.2);await dexScan();
        D.SOLUSDT.vol=5e9;OC.dexT={};window.jx=async()=>pr(40,3,-0.4);await dexScan();D.SOLUSDT.vol=vv;const major=sent.length===2;
        window.jx=j0;window.ocAlert=o0;OC.dm=dm0;OC.dexT=dt0;const [a,b]=sent;return (major&&sent.length===2&&/сбрасывают/.test(a[2])&&/крупные продажи весомее/.test(a[3])&&/закупают/.test(b[2])&&!/весомее/.test(b[3]))||JSON.stringify(sent.map(x=>x[2]))})()"""),
    ('Левая панель не пересобирается при переключении вкладок', """(async()=>{let nb=0;const o=window.railBuild;window.railBuild=function(){nb++;return o.apply(this,arguments)};for(const v of ['robots','sig','chart']){setView(v);await new Promise(r=>setTimeout(r,120))}window.railBuild=o;
        const on=document.querySelector('#rail .rit.on[data-rv="chart"]');return (nb===0&&!!on)||JSON.stringify({nb,on:!!on})})()"""),
    ('Импульс после пролива подписан как отскок', """(()=>{const n=Date.now(),w=cfg.scW*6e4,mk=f=>{const h=[];for(let t=n-20*6e4;t<=n;t+=4000)h.push([t,f(t)]);return {s:'ZZTUSDT',h}};
        const crash=mk(t=>t<n-w-12*6e4?100:t<n-w?100-17*(t-(n-w-12*6e4))/(12*6e4):83+6*(t-(n-w))/w),calm=mk(t=>t<n-w?100:100+6*(t-(n-w))/w),pump=mk(t=>t<n-w?100+10*(t-(n-20*6e4))/(20*6e4-w):108-5*(t-(n-w))/w);
        const a=impBack(crash,1,6),b=impBack(calm,1,6),c=impBack(pump,-1,5),src=fireImp2.toString();return (a>15&&a<18&&b===0&&c>5&&/откат после \\+/.test(src)&&/Отскок: перед этим упала/.test(src))||JSON.stringify({a,b,c})})()"""),
    ('Обучение подсвечивает вкладки в левой панели', """(async()=>{const td=cfg.tourDone;tourStart();await new Promise(r=>setTimeout(r,200));const miss=[];for(let i=0;i<TOUR.length;i++){if(!TOUR[i][0]||!/data-v=/.test(TOUR[i][0]))continue;tourGo(i);await new Promise(r=>setTimeout(r,80));
        if(!document.querySelector('#tour .tsp').getBoundingClientRect().width)miss.push(TOUR[i][0])}tourEnd();cfg.tourDone=td;save();setView('chart');return !miss.length||('без подсветки: '+miss.join(' '))})()"""),
    ('Ноутбук 1024×700: во вкладках ничего не обрезано за краем', lambda pg: laptop_clip(pg)),
    ('Что нового: оглавление и переход к пункту', """(async()=>{const sv=cfg.seenV;cfg.seenV='2026.01.01';newsShow(false);const li=document.querySelectorAll('#news .nwtoc li[data-nwj]'),dl=document.querySelectorAll('#news .nwtoc li[data-nwdj]'),it=document.querySelectorAll('#news .nwi');const n=li.length,d0=NEWS[0].d,today=NEWS.filter(x=>x.d===d0).reduce((a,x)=>a+x.items.length,0);let ok2=false,ok3=false;
        if(n>0){const q=Math.min(10,n-1);li[q].click();await new Promise(r=>setTimeout(r,1100));const x=document.getElementById('nwi'+q),b=document.querySelector('#news .nwb').getBoundingClientRect(),r=x.getBoundingClientRect();ok2=r.top>=b.top-2&&r.top<b.bottom&&x.classList.contains('nwhl')}
        if(dl.length){dl[0].click();await new Promise(r=>setTimeout(r,1100));const h=[...document.querySelectorAll('#news .nwd')].find(z=>z.dataset.nwd===dl[0].dataset.nwdj),b=document.querySelector('#news .nwb').getBoundingClientRect(),r=h&&h.getBoundingClientRect();ok3=!!r&&r.top>=b.top-2&&r.top<b.bottom}else ok3=true;
        const ids=[...it].every((e,k)=>e.id==='nwi'+k);$('news').hidden=true;cfg.seenV=sv;return (n===today&&n>0&&ok2&&ok3&&ids&&it.length>n)||JSON.stringify({n,today,days:dl.length,items:it.length,ok2,ok3,ids})})()"""),
    ('ОИ: загрузка не падает, если панель убрали во время запроса', """(async()=>{const N=$('oin');const par=N&&N.parentElement,nx=N&&N.nextSibling;if(N)N.remove();let err='';try{await oiLoad()}catch(e){err=e.message}if(N&&par)par.insertBefore(N,nx);return !err||err})()"""),
    ('Профиль: имя читается на светлой теме', """(async()=>{const sk=cfg.skin||'classic';skinSet('feed');const b=document.querySelector('#rail [data-rv=me]')||$('me');b.click();await new Promise(r=>setTimeout(r,500));const h=document.querySelector('.pfhd'),c=h&&getComputedStyle(h.querySelector('.pfnm')).color;
        const P=$('prof');if(P)P.hidden=true;cfg.pfOpen=false;skinSet(sk);return (!!h&&h.classList.contains('pfdef')&&c!=='rgb(255, 255, 255)')||JSON.stringify({cls:h&&h.className,c})})()"""),
    ('Плотность: огромный множитель пишется как ×1000+', """(async()=>{anTgD=0;const sent=[],t0=window.tgSend,o0=window.toast;window.tgSend=(h)=>{sent.push(String(h));return Promise.resolve()};window.toast=()=>{};const ao=cfg.anOn,at=cfg.anTg;cfg.anOn=true;cfg.anTg=true;
        const a={s:'BTCUSDT',side:1,p:100,k:17221,pv:.2,dist:.3,t0:Date.now()-17000,usd:959000,u0:959000,al:{}};let err='';try{anAl(a,'near',D.BTCUSDT)}catch(e){err=e.message}await new Promise(r=>setTimeout(r,60));anTgD=6000;window.tgSend=t0;window.toast=o0;cfg.anOn=ao;cfg.anTg=at;
        const h=sent.join(' ');return (!err&&sent.length===1&&/×1000\\+ к обычной/.test(h)&&!/17221/.test(h))||JSON.stringify({err,h:h.slice(0,200)})})()"""),
    ('Телефон экономит трафик: роботы и прострелы только Binance, плотности 25 монет', """(()=>{const F=['rbBin','rbByb','rbOkx','rbSpot','psFeed'],o={},called=[];F.forEach(f=>{o[f]=window[f];window[f]=(...a)=>called.push(f+(f==='psFeed'?':'+a[0]:''))});const sv={on:cfg.rbOn,ex:cfg.rbEx,mk:cfg.rbMkt,ps:cfg.psOn,pex:cfg.psEx,rl:window.rbList};
        cfg.rbOn=true;cfg.rbEx=['bin','byb','okx'];cfg.rbMkt=['fut','spot'];cfg.psOn=true;cfg.psEx=['bin','byb'];window.rbList=()=>['BTCUSDT','ETHUSDT'];window.__phone=true;rbStart(1);psKey='';psStart();const ph=called.slice().sort().join();
        called.length=0;window.__phone=false;rbStart(1);psKey='';psStart();const pc=called.slice().sort().join();cfg.phoneEco=false;window.__phone=true;called.length=0;rbStart(1);const off=called.length;delete cfg.phoneEco;window.__phone=null;
        F.forEach(f=>window[f]=o[f]);window.rbList=sv.rl;cfg.rbOn=sv.on;cfg.rbEx=sv.ex;cfg.rbMkt=sv.mk;cfg.psOn=sv.ps;cfg.psEx=sv.pex;rbStop();psKey='';try{psStart()}catch(e){}
        return (ph==='psFeed:bin,rbBin'&&/rbByb/.test(pc)&&/rbOkx/.test(pc)&&/psFeed:byb/.test(pc)&&/rbSpot/.test(pc)&&off>=3)||JSON.stringify({ph,pc,off})})()"""),
    ('Нет комментариев //, которые отрезают код до конца строки', lambda pg: cut_comments()),
    ('«Поток» не висит поверх сетки и мульти-ТФ', """(()=>{const W=$('flw'),h0=W.hidden;W.hidden=false;const vis=()=>W.getClientRects().length>0;setView('grid');const g=vis();setView('mtf');const m=vis();setView('chart');const c=vis();W.hidden=h0;return (!g&&!m&&c)||JSON.stringify({grid:g,mtf:m,chart:c})})()"""),
    ('Плотность там, где её уже снимали, — предупреждение о спуфере', """(async()=>{anTgD=0;delete ANRM.ETHUSDT;const d=D.ETHUSDT,now=Date.now(),sent=[],tg0=window.tgSend;window.tgSend=(h)=>{sent.push(String(h));return Promise.resolve()};for(const k in ANSP)delete ANSP[k];
        const a={key:'sp1',s:'ETHUSDT',side:-1,p:d.p*1.003,u0:2e6,usd:2e6,k:30,t0:now-3e5,seen:now,st:'stand',al:{},dist:.3,pv:2,eat:0};anGone(a,d);
        const b={key:'sp2',s:'ETHUSDT',side:-1,p:d.p*1.003,u0:2e6,usd:2e6,k:30,t0:now-2e3,seen:now,st:'stand',al:{},dist:.3,pv:2,eat:0};anAl(b,'near',d);
        const c={key:'sp3',s:'ETHUSDT',side:1,p:d.p*.997,u0:2e6,usd:2e6,k:30,t0:now-2e3,seen:now,st:'stand',al:{},dist:.3,pv:2,eat:0};anAl(c,'near',d);await new Promise(r=>setTimeout(r,60));anTgD=6000;window.tgSend=tg0;
        const near=sent.filter(h=>/подходит/.test(h));return (near.length===2&&/уже снимали/.test(near[0])&&!/уже снимали/.test(near[1]))||JSON.stringify(sent.map(h=>h.slice(0,90)))})()"""),
    ('Линейка: зажатое колёсико, Shift + левая и кнопка слева — на графике, в ОИ, арбитраже, у роботов и в сделке призрака', lambda pg: mouse_ruler(pg)),
    ('Версия сайта совпадает с первой записью «Что нового»', """NEWS[0].v===APPV||('APPV '+APPV+' ≠ NEWS '+NEWS[0].v)"""),
    ('Киты: докупки того же кита не спамят', """(async()=>{const sent=[],tg0=window.tgSend,j0=window.jx,wl0=OC.wl,pos0=OC.pos,wm=cfg.whMin,a='0xtestwhale0000000000000000000000000000002';window.tgSend=(h)=>{sent.push(String(h));return Promise.resolve()};
        OC.wl=[{a,n:'NMTD',av:1e7,pm:3e6}];OC.pos={[a]:{t:Date.now()-6e4,p:{}}};cfg.whMin=2e5;delete WHB.BTCUSDT;for(const k in WHL)delete WHL[k];const P=(sz,v)=>({assetPositions:[{position:{coin:'BTC',szi:String(sz),entryPx:'47700',positionValue:String(v),liquidationPx:'0',leverage:{value:10},unrealizedPnl:'0'}}],marginSummary:{accountValue:'1e7'}});
        const step=async(sz,v)=>{window.jx=async()=>P(sz,v);const n=sent.length;await whPoll();delete WHB.BTCUSDT;OC.pos[a].t=Date.now()-6e4;return sent.length>n};
        const r1=await step(125,6e6),r2=await step(146,7e6),r3=await step(313,15e6);window.jx=j0;window.tgSend=tg0;OC.wl=wl0;OC.pos=pos0;cfg.whMin=wm;delete WHB.BTCUSDT;
        return (r1&&!r2&&r3)||JSON.stringify({r1,r2,r3})})()"""),
    ('Импульс: «🔁 N-й за 2 часа», если монета идёт волнами', """(()=>{const sent=[],tg0=window.tgSend,tc=cfg.tgSc,it=cfg.iToast;window.tgSend=(h)=>{sent.push(String(h));return Promise.resolve()};cfg.tgSc=true;cfg.iToast=false;const d=D.XRPUSDT,n=Date.now();
        ARC.unshift({t:n-36e5,k:'pd',s:'XRPUSDT',txt:'Памп +5%',dir:1},{t:n-18e5,k:'imp',s:'XRPUSDT',txt:'Импульс +3%',dir:1});const e={m:{sc:2}};fireImp2(d,1,3.2,false,'XRP','⚡ XRP +3.2%',e);
        ARC.splice(0,ARC.findIndex(x=>x.k==='pd'&&x.s==='XRPUSDT'&&x.txt==='Памп +5%')+1);window.tgSend=tg0;cfg.tgSc=tc;cfg.iToast=it;const h=sent.find(x=>/Импульс/.test(x))||'';return /3-й сигнал по XRP за 2 часа/.test(h)||h.slice(0,200)||'не отправлено'})()"""),
    ('Контраст второстепенного текста во всех стилях ≥ 4.5', """(()=>{const L=h=>{const n=parseInt(h.slice(1),16),f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(n>>16&255)+.7152*f(n>>8&255)+.0722*f(n&255)};const bad=[];
        const all=[...Object.keys(SK).map(k=>[k,SK[k][2]||{}]),...Object.keys(PRE).map(k=>[k,PRE[k]])];for(const [k,v] of all){const c=Object.assign({},COL0,v),bg=c.p||c.bg;if(!/^#[0-9a-f]{6}$/i.test(c.m||'')||!/^#[0-9a-f]{6}$/i.test(bg||''))continue;const a=L(c.m),b=L(bg),r=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(r<4.5)bad.push(k+' '+r.toFixed(2))}return !bad.length||bad.join(', ')})()"""),
    ('Таймер до закрытия свечи у ярлыка цены', """(async()=>{setView('chart');const t0=tf;if(TSEC[tf]<60){$('tf').querySelector('[data-t="5m"]').click();await new Promise(r=>setTimeout(r,600))}cdTick();const E=$('cdn'),C=$('chart'),r=E.getBoundingClientRect(),c=C.getBoundingClientRect(),psw=chart.priceScale('right').width();
        const fmt=/^\\d{2}:\\d{2}$/.test(E.textContent)||/^\\d+:\\d{2}:\\d{2}$/.test(E.textContent),pos=E.style.display==='block'&&Math.abs(r.right-(c.left+C.clientWidth-psw))<=2;
        const f1=cdFmt(65e3)==='01:05'&&cdFmt(3725e3)==='1:02:05'&&cdFmt(-5)==='00:00';cfg.cdOn=false;cdTick();const off=E.style.display==='none';cfg.cdOn=true;cdTick();
        return (fmt&&pos&&f1&&off)||JSON.stringify({txt:E.textContent,disp:E.style.display,right:r.right,axis:c.left+C.clientWidth-psw,f1,off})})()"""),
    ('Ерши: когда ждать следующую иглу', """(()=>{const n=Date.now(),a=ruNext({n:5,iv:20,last:n-5*6e4}),b=ruNext({n:5,iv:20,last:n-30*6e4}),c=ruNext({n:5,iv:20,last:n-90*6e4}),d=ruNext({n:2,iv:20,last:n});
        return (/через 15 мин/.test(a)&&/пора/.test(b)&&/выключиться/.test(c)&&d==='')||JSON.stringify({a,b,c,d})})()"""),
    ('Плотность: «подходит» не раньше чем через 15 с после появления', """/nowT-\\(b\\.t0\\|\\|nowT\\)>=15e3\\)anAl\\(b,'near'/.test(anWatch.toString())||'нет проверки возраста'"""),
    ('Перекрестие: проценты от цены до курсора у шкалы', """(()=>{setView('chart');const d=D[sel],y=cs.priceToCoordinate(d.p*1.01);if(y==null)return 'нет координаты';xhPctShow({point:{x:100,y}});const E=$('xhp'),t=E.textContent,vis=E.style.display==='block',C=$('chart'),r=E.getBoundingClientRect(),c=C.getBoundingClientRect(),psw=chart.priceScale('right').width(),at=Math.abs(r.right-(c.left+C.clientWidth-psw))<=2;
        xhPctShow(null);const h1=E.style.display==='none';cfg.xhPct=false;xhPctShow({point:{x:100,y}});const h2=E.style.display==='none';cfg.xhPct=true;return (/^\\+1\\.0\\d%$/.test(t)&&vis&&at&&h1&&h2&&E.className==='up')||JSON.stringify({t,vis,at,h1,h2})})()"""),
    ('Цвет строки браузера на телефоне совпадает с фоном темы', """(()=>{const M=document.querySelector('meta[name=theme-color]'),k0=cfg.skin;const a=M.content===cfg.col.bg;skinSet('classic');const b=M.content===cfg.col.bg;skinSet(k0||'feed');const c=M.content===cfg.col.bg;return (a&&b&&c)||JSON.stringify({a,b,c,m:M.content,bg:cfg.col.bg})})()"""),
    ('Скринер не загрузился: понятная причина и кнопка повтора', """(()=>{const a=bootWhy('HTTP 451')[1],b=bootWhy('Failed to fetch')[1],c=bootWhy('HTTP 502')[1];const sp=bootFail(new Error('HTTP 451'));const B=$('booterr'),ok=!!B&&/вашей страны/.test(B.innerText)&&!!B.querySelector('button')&&!!sp;
        const lt=lastTk,lp0=lastTkP;lastTk=0;lastTkP=0;const r1=hlRows().find(r=>r[0]==='Цены всех монет');B&&B.remove();delete window.bootErr;lastTk=Date.now();const r2=hlRows().find(r=>r[0]==='Цены всех монет');lastTk=0;lastTkP=Date.now()-3000;const r3=hlRows().find(r=>r[0]==='Цены всех монет');lastTkP=lp0;lastTk=lt;
        return (a==='Binance недоступен из вашей страны'&&/Нет интернета/.test(b)&&/не отвечает/.test(c)&&ok&&r1[1]==='bad'&&/страны/.test(r1[2])&&r2[1]!=='bad'&&r3[1]==='warn'&&/запросом/.test(r3[2]))||JSON.stringify({a,b,c,ok,r1,r2,r3})})()"""),
    ('Текст на кнопках с цветом акцента читается во всех стилях', """(()=>{const k0=cfg.skin,bad=[];const b=document.createElement('button');b.className='btn pri';b.textContent='Тест';document.body.appendChild(b);
        const lum=c=>{const v=c.match(/[\\d.]+/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
        for(const k of Object.keys(SK)){skinSet(k);const cs=getComputedStyle(b),x=lum(cs.color),y=lum(cs.backgroundColor),cr=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);if(cr<4.5)bad.push(k+':'+cr.toFixed(2))}
        b.remove();skinSet(k0||'feed');return !bad.length||bad.join(' ')})()"""),
    ('Поиск по настройкам: находит, подсвечивает, меняет на месте, ведёт в раздел', """(()=>{openCfg();const I=$('cfq');if(!I||!I.isConnected)return 'нет поля поиска';cfgQ='звук';cfgSearch();const C=$('ct'),n=C.querySelectorAll('.cfqg [data-cfgi]').length,mk=C.querySelectorAll('mark.cfm').length,on=!!$('nv').querySelector('a.on');
        const sw=C.querySelector('.cfqg .sw');let kept=false;if(sw){const was=sw.classList.contains('on');sw.click();const sw2=$('ct').querySelector('.cfqg .sw');kept=!!$('ct').querySelector('.cfqn')&&sw2&&sw2.classList.contains('on')!==was;sw2.click()}
        cfgQ='pder';cfgSearch();const lay=/раскладка/.test($('ct').innerText)&&$('ct').querySelectorAll('.cfqg [data-cfgi]').length>0;
        cfgQ='абырвалг';cfgSearch();const none=!!$('ct').querySelector('.cfqno');
        cfgQ='плотн';cfgSearch();const hint=!!$('ct').querySelector('[data-cfgv=dmap]');
        cfgQ='звук';cfgSearch();const b=$('ct').querySelector('.cfqh button');const want=b.dataset.cfgs;b.click();const jump=sec===want&&!cfgQ&&I.value===''&&!!$('ct').querySelector('.cfflash');
        const ic=$('nv').querySelector('a[data-s=grid] span');ic.click();const navIcon=sec==='grid';
        closeCfg();return (n>=5&&mk>=5&&!on&&kept&&lay&&none&&hint&&jump&&navIcon)||JSON.stringify({n,mk,on,kept,lay,none,hint,jump,navIcon})})()"""),
    ('Настройки перерисовываются без перестройки меню (cfgUI(1))', """(()=>{openCfg('grid');const h=$('ct').innerHTML;const was=cfg.cdOn;cfg.cdOn=!(cfg.cdOn!==false);cfgUI(1);const changed=$('ct').innerHTML!==h;cfg.cdOn=was;cfgUI(1);closeCfg();return changed||'cfgUI(1) ничего не перерисовал'})()"""),
    ('Ерши: несколько монет параллельно, когда лимит свободен, и ручеёк при нагрузке', """(async()=>{const f0=window.fetch,bb=window.bnBusy,be=window.bnEst,m0=cfg.lsMode,keep=RU.c,inf=RU.inf;let cur=0,mx=0;
        window.fetch=async(u,o)=>{if(/klines\\?symbol=.*interval=1m&limit=480/.test(String(u))){cur++;mx=Math.max(mx,cur);await new Promise(r=>setTimeout(r,150));cur--;return new Response('[]',{status:200,headers:{'content-type':'application/json'}})}return f0(u,o)};
        window.bnBusy=()=>false;cfg.lsMode='ruff';RU.c={};RU.inf=new Set();RU.busy=0;let a=0,b=0,c=0;
        try{window.bnEst=()=>100;for(let i=0;i<6;i++)ruLoad();await new Promise(r=>setTimeout(r,250));a=mx;window.bnEst=()=>5000;while(cur)await new Promise(r=>setTimeout(r,20));mx=0;RU.c={};RU.busy=0;RU.inf=new Set();
          window.bnEst=()=>1200;for(let i=0;i<6;i++)ruLoad();await new Promise(r=>setTimeout(r,250));b=mx;window.bnEst=()=>5000;while(cur)await new Promise(r=>setTimeout(r,20));mx=0;RU.c={};RU.busy=0;RU.inf=new Set();
          window.bnEst=()=>1350;for(let i=0;i<6;i++)ruLoad();await new Promise(r=>setTimeout(r,250));c=mx}
        finally{window.fetch=f0;window.bnBusy=bb;window.bnEst=be;cfg.lsMode=m0;RU.c=keep;RU.inf=inf;RU.busy=0}
        return (a===4&&b===1&&c===0)||JSON.stringify({a,b,c})})()"""),
    ('Ерши сохраняются: после перезагрузки на месте, догружаются только новые минуты', """(async()=>{const s='RUSAVEUSDT',n=Math.floor(Date.now()/6e4)*6e4,keep=RU.c;RU.c={};const c=RU.c[s]={sp:new Map(),at:n,lt:n-10*6e4,n:0,rg:[[n-11*6e4,.1,1]],tk:.001,t0:n-3*36e5};
        c.sp.set(n-30*6e4,{t:n-30*6e4,d:1,p:.83,r:77,v:12000,tp:1.0083,bg:.21});c.sp.set(n-9*36e5,{t:n-9*36e5,d:-1,p:.6,r:60,v:1,tp:1,bg:.1});RU.dirty=1;ruSave();const raw=localStorage.getItem('ruC');
        RU.c={};const k=ruRestore(),r=RU.c[s],sp=r&&[...r.sp.values()];
        const f0=window.fetch,bb=window.bnBusy,be=window.bnEst,m0=cfg.lsMode;let url='';window.fetch=async(u,o)=>{if(/RUSAVEUSDT/.test(String(u))){url=String(u);return new Response('[]',{status:200,headers:{'content-type':'application/json'}})}return f0(u,o)};
        window.bnBusy=()=>false;window.bnEst=()=>100;cfg.lsMode='ruff';D[s]={s,p:1,vol:6e6,h:[]};const L0=Object.keys(RU.c);
        try{for(const x of Object.keys(D))if(x!==s&&!RU.c[x])RU.c[x]={sp:new Map(),at:Date.now(),lt:Date.now(),rg:[]};RU.c[s].at=0;RU.busy=0;RU.inf=new Set();await ruLoad()}finally{window.fetch=f0;window.bnBusy=bb;window.bnEst=be;cfg.lsMode=m0;delete D[s];RU.c=keep;localStorage.removeItem('ruC')}
        const st=+(url.match(/startTime=(\\d+)/)||[])[1],lim=+(url.match(/limit=(\\d+)/)||[])[1];
        return (k===1&&sp&&sp.length===1&&sp[0].p===.83&&sp[0].tp===1.0083&&r.tk===.001&&Math.abs(st-(n-95*6e4))<=6e4&&lim>=95&&lim<=99)||JSON.stringify({k,sp,st,exp:n-95*6e4,lim,raw:raw&&raw.length,url})})()"""),
    ('Ерши: видно, сколько проверено и сколько ждать', """(()=>{const n=Date.now(),f=RU.ft,w=RU.wait;RU.ft=[n-20e3,n-15e3,n-10e3,n-5e3];RU.wait=0;const a=ruEta(100,350);RU.wait=n;const b=ruEta(100,350);RU.ft=f;RU.wait=w;
        return (/проверено 100 из 350/.test(a)&&/ещё ~\\d+ мин/.test(a)&&/сохраняются/.test(a)&&/пауза/.test(b))||JSON.stringify({a,b})})()"""),
    ('Связь пропала посреди работы: плашка сверху, потом «восстановлена»', """(async()=>{const a=lastTk,b=lastTkP;lastTk=Date.now()-3e4;lastTkP=0;tkPoll=Date.now()+6e4;await new Promise(r=>setTimeout(r,4500));lastTk=Date.now()-3e4;const B=$('stale'),on=!!B&&!B.hidden&&/Нет связи с Binance 3\\d с/.test(B.textContent);
        lastTk=Date.now();await new Promise(r=>setTimeout(r,2300));const off=!B||B.hidden,t=[...document.querySelectorAll('#toasts > *')].some(e=>/восстановлена/.test(e.innerText));lastTk=a;lastTkP=b;tkPoll=0;
        return (on&&off&&t)||JSON.stringify({on,off,t,txt:B&&B.textContent})})()"""),
    ('Плотности открытой монеты не качаются, когда графика не видно', """(async()=>{const f0=window.fetch,d0=cfg.denOn;let n=0;window.fetch=async(u,o)=>{if(/depth\\?symbol=.*limit=1000/.test(String(u))){n++;return new Response('{"bids":[],"asks":[]}',{status:200,headers:{'content-type':'application/json'}})}return f0(u,o)};cfg.denOn=true;
        let a=-1,b=-1;try{setView('sig');await new Promise(r=>setTimeout(r,100));denBusy=0;await denMain();a=n;setView('chart');await new Promise(r=>setTimeout(r,150));denBusy=0;await denMain();b=n}finally{window.fetch=f0;cfg.denOn=d0;denBusy=0}
        return (a===0&&b>=1)||JSON.stringify({a,b})})()"""),
    ('Поток цен молчит: цены лёгким запросом раз в 3 с, сутки — раз в минуту', """(async()=>{const s=Object.keys(D)[0],d=D[s],p0=d.p,c0=d.ch,f0=window.fetch,lt=lastTk;let n24=0,np=0;
        window.fetch=async(u,o)=>{u=String(u);if(/ticker\\/24hr/.test(u)){n24++;return new Response('[]',{status:200,headers:{'content-type':'application/json'}})}if(/v2\\/ticker\\/price/.test(u)){np++;return new Response(JSON.stringify([{symbol:s,price:String(p0*1.05)}]),{status:200,headers:{'content-type':'application/json'}})}return f0(u,o)};
        lastTk=0;tk24=Date.now();TKO[s]=p0;tkPoll=0;await new Promise(r=>setTimeout(r,1300));const p1=d.p,c1=d.ch;window.fetch=f0;lastTk=lt;tkPoll=0;d.p=p0;d.ch=c0;
        return (np>=1&&n24===0&&Math.abs(p1/p0-1.05)<1e-9&&Math.abs(c1-5)<1e-6&&bnW('https://fapi.binance.com/fapi/v2/ticker/price')===2)||JSON.stringify({np,n24,p1,p0,c1})})()"""),
    ('Плотности: маркетмейкер, который весь день ставит и снимает заявки, не спамит', """(()=>{const s='SPOOFTUSDT',sent=[],tg=window.tgSend;window.tgSend=(t)=>sent.push(t);const d={s,p:2.5,vol:1e8};const mk=(dist,age,i)=>({s,side:-1,p:+(2.5*(1+dist/100)).toFixed(4)+i*1e-4,u0:5e5,usd:5e5,k:200,t0:Date.now()-age,seen:0,st:'stand',al:{},dist,pv:.5,eat:0});
        const an=cfg.anRm,ao=window.anOn;window.anOn=()=>true;cfg.anRm=true;let far=0,young=0;try{anGone(mk(.5,5*6e4,0),d);far=Object.keys(ANRM).includes(s)?1:0;anGone(mk(.2,60e3,1),d);young=ANRM[s]?ANRM[s].t.length:0;
        for(let i=2;i<7;i++)anGone(mk(.2,5*6e4,i),d)}finally{window.anOn=ao;cfg.anRm=an;window.tgSend=tg}const n=ANRM[s].t.length,muted=ANRM[s].mute>Date.now();delete ANRM[s];
        return (far===0&&young===0&&muted&&n===3)||JSON.stringify({far,young,n,muted})})()"""),
    ('Плотность: «подходит» и сразу «съели» — в Telegram одно сообщение', """(async()=>{const sent=[],t0=window.tgSend,ao=cfg.anOn;window.tgSend=(h)=>{sent.push(String(h));return Promise.resolve()};cfg.anOn=true;anTgD=150;const d=D.BTCUSDT;
        const a={s:'BTCUSDT',side:1,p:d.p*.999,k:50,pv:.2,dist:.1,t0:Date.now()-6e4,usd:9e5,u0:9e5,al:{},st:'stand'};anAl(a,'near',d);a.st='eaten';anAl(a,'eaten',d);await new Promise(r=>setTimeout(r,300));
        const b={s:'BTCUSDT',side:-1,p:d.p*1.001,k:50,pv:.2,dist:.1,t0:Date.now()-6e4,usd:9e5,u0:9e5,al:{},st:'stand'};anAl(b,'near',d);await new Promise(r=>setTimeout(r,300));anTgD=6000;window.tgSend=t0;cfg.anOn=ao;
        return (sent.length===2&&/съели/.test(sent[0])&&/подходит/.test(sent[1]))||JSON.stringify(sent.map(x=>x.slice(0,60)))})()"""),
    ('Пампер держит сделку без ограничения по времени', """(()=>{const S=GTS.pump,b=S.pos.slice(),h=S.hist.slice(),on=cfg.gtOn;cfg.gtOn=true;const s=Object.keys(D).find(x=>D[x].p);
        S.pos=[{id:'old5d',s,dir:1,sd:1,p0:D[s].p,t:Date.now()-5*864e5,sl:10,tp:200,stop:-10,pk:0,conf:60,gt:'pump',ev:[],tm:4320,hvFix:1}];gtHvFix();gtTick();const alive=S.pos.some(x=>x.id==='old5d'),noTm=alive&&!S.pos[0].tm;
        const sc=GTS.scalp,b2=sc.pos.slice(),h2=sc.hist.slice();sc.pos=[{id:'sc',s,dir:1,sd:1,p0:D[s].p,t:Date.now()-20*6e4,sl:1,tp:1,stop:-1,pk:0,conf:60,ev:[]}];gtTick();const scClosed=!sc.pos.some(x=>x.id==='sc');
        S.pos=b;S.hist=h;sc.pos=b2;sc.hist=h2;cfg.gtOn=on;return (alive&&noTm&&scClosed&&GTD.find(g=>g.id==='pump').tm===0)||JSON.stringify({alive,noTm,scClosed})})()"""),
    ('Монеты без алертов: NEAR молчит — всплывашки, звук, Telegram; список уходит на сервер', """(async()=>{const c0=cfg.coinMute,f0=window.fetch,t0=cfg.tgOn,a0=cfg.auth;let body=null;window.fetch=async(u,o)=>{if(/\\/cmute$/.test(String(u))){body=JSON.parse(o.body);return new Response('{"ok":true}',{status:200})}if(/\\/notify$/.test(String(u)))return new Response('{"ok":true}',{status:200});return f0(u,o)};cfg.tgOn=true;cfg.auth=cfg.auth||'x';
        openCfg('alert');const I=$('ct').querySelector('[data-cmu]');I.value='near ,doge;NEARUSDT';I.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,50));const L=cfg.coinMute.slice(),v=I.value;closeCfg();
        const n0=document.querySelectorAll('#ctoasts .ct, #toasts > *').length;toast('🫥 NEAR: тест','NEARUSDT',3000);const n1=document.querySelectorAll('#ctoasts .ct, #toasts > *').length;const wk=weakNow();
        tgSend('🫥 <b>ТестNM</b> <code>NEAR</code>',0,null,'den');tgSend('🔥 <b>ТестNS</b> <code>SOL</code>',0,null,'den');await new Promise(r=>setTimeout(r,300));const e1=TGL.find(x=>/ТестNM/.test(x.x)),e2=TGL.find(x=>/ТестNS/.test(x.x)),why=e1&&e1.why,ok2=!!e2&&!/не присылать/i.test(e2.why||'');
        cfg.coinMute=c0;window.fetch=f0;cfg.tgOn=t0;cfg.auth=a0;
        return (JSON.stringify(L)==='["NEARUSDT","DOGEUSDT"]'&&v==='NEAR, DOGE'&&n1===n0&&wk&&/не присылать/i.test(why||'')&&ok2&&body&&body.cm.includes('NEARUSDT'))||JSON.stringify({L,v,n0,n1,wk,why,ok2,body})})()"""),
    ('Таймер свечи едет вместе с графиком при прокрутке, а не залипает', """(async()=>{setView('chart');const tf0=tf;if((TSEC[tf]||0)<60)setTf&&setTf('5m');await new Promise(r=>setTimeout(r,400));{const k=Object.keys(bars||{}).map(Number).sort((a,b)=>b-a)[0];if(k)D[sel].p=bars[k][3]??D[sel].p}/* цена из тестовых данных может не совпасть со свечами */cdTick();const E=$('cdn');if(!E||E.style.display!=='block')return 'таймер не показан: '+(E&&E.style.display);
        const ps=chart.priceScale('right');ps.applyOptions({autoScale:false});const r=cs.priceScale?null:null;const d=D[sel];const y0=cs.priceToCoordinate(d.p);
        cs.applyOptions({autoscaleInfoProvider:()=>({priceRange:{minValue:d.p*.8,maxValue:d.p*1.02}})});ps.applyOptions({autoScale:true});for(let i=0;i<20;i++){await new Promise(r=>setTimeout(r,100));if(cs.priceToCoordinate(d.p)!==y0)break}await new Promise(r=>setTimeout(r,60));
        const y1=cs.priceToCoordinate(d.p),top=parseFloat(E.style.top)+(E._h||E.offsetHeight)/2;cs.applyOptions({autoscaleInfoProvider:undefined});ps.applyOptions({autoScale:true});
        return (Math.abs(y1-y0)>20&&Math.abs(top-y1)<=2)||JSON.stringify({y0,y1,top})})()"""),
    ('Наклонный уровень: рисуется вправо до края, удаляется правым кликом, алерт при пробое', """(async()=>{setView('chart');await new Promise(r=>setTimeout(r,200));const s=sel,d=D[s],o=off(),tf0=TSEC[tf],L0=lastT+o,keep=cfg.tls[s];
        const L={t1:L0-40*tf0,p1:d.p*.98,t2:L0-10*tf0,p2:d.p*.99,al:true};cfg.tls[s]=[L];await new Promise(r=>setTimeout(r,80));
        const W2=chart.timeScale().width(),g=tlGeo(L,W2),drawn=[...document.querySelectorAll('#ov line')].some(e=>Math.abs(+e.getAttribute('x2')-W2)<1&&Math.abs(+e.getAttribute('y2')-g.y2)<1);
        const mid=Math.abs(tlAt(L,(L.t1+L.t2)/2)-(L.p1+L.p2)/2)<1e-9,slopeUp=g.y2<g.ay;
        const sent=[],t0=window.tgSend,p0=d.p,on=cfg.tgOn;window.tgSend=(h)=>{sent.push(String(h));return Promise.resolve()};const k=s+':'+L.t1+':'+L.p1;delete TLS[k];
        const lp=tlAt(L,Date.now()/1000);d.p=lp*.995;tlCheck();d.p=lp*1.005;tlCheck();const n1=sent.length;tlCheck();const n2=sent.length;d.p=p0;window.tgSend=t0;
        const hx=(g.a+g.b)/2,hy=(g.ay+g.by)/2,hit=tlHit(hx,hy),miss=tlHit(hx,hy+60);
        const rc=$('chart').getBoundingClientRect();$('chart').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:rc.left+hx,clientY:rc.top+hy}));const gone=!cfg.tls[s];
        cfg.tls[s]=[L];$('tools').querySelector('[data-tl=clr]').click();const clr=!cfg.tls[s];if(keep)cfg.tls[s]=keep;save();
        return (drawn&&mid&&slopeUp&&n1===1&&/вверх/.test(sent[0])&&n2===1&&hit===0&&miss===-1&&gone&&clr)||JSON.stringify({drawn,mid,slopeUp,n1,n2,hit,miss,gone,clr,g})})()"""),
    ('Линии китов на графике выключены, пока их не включат', """(()=>{const c=sel.replace('USDT',''),d=D[sel],w0=OC.wl,p0=OC.pos,on=cfg.whChart;OC.wl=[{a:'0xt1',n:'К',av:6e6,eq:7e6}];OC.pos={'0xt1':{t:Date.now(),p:{[c]:{sz:10,px:d.p,v:214000,liq:d.p*.9,lev:10,up:0}}}};
        whMarks();const def=on===false&&!whRays.length;cfg.whChart=true;whMarks();const n=whRays.length;cfg.whChart=on;OC.wl=w0;OC.pos=p0;whMarks();return (def&&n>0&&!whRays.length)||JSON.stringify({on,def,n})})()"""),
    ('Окно входа: стаканы рисуются, кнопка видна, после входа анимация останавливается', '''(async()=>{const L=$('login'),cv=$('lgcv'),w=ms=>new Promise(r=>setTimeout(r,ms)),was=L.hidden,e=[];try{L.hidden=false;lgAnim();await w(250);const B=document.querySelector('.lgbox').getBoundingClientRect(),t=$('tgbtn').getBoundingClientRect(),d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;let red=0,grn=0,org=0;for(let i=0;i<d.length;i+=16){const r=d[i],g=d[i+1],b=d[i+2];if(r>200&&g>110&&b<90)org++;else if(r>g+20)red++;else if(g>r+15)grn++}if(red<500||grn<500||org<50)e.push('цвета '+[red,grn,org]);if(t.top<B.top||t.bottom>B.bottom||t.right>innerWidth)e.push('кнопка');if(/Бесплатно/.test(L.textContent))e.push('подпись под кнопкой');L.hidden=true;await w(250);if(cv.width!==1)e.push('анимация не остановилась')}finally{L.hidden=was}return !e.length||e.join(' | ')})()'''),
    ('Окно входа: скринер под ним не ловит мышь и клавиши и спрятан', '''(async()=>{const L=$('login'),was=L.hidden,e=[];let n=0;const f=()=>n++,T=['mousemove','keydown','wheel','mousedown'];T.forEach(t=>{document.addEventListener(t,f,true);document.addEventListener(t,f)});const go=()=>{n=0;$('lgcv').dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:400,clientY:600}));document.body.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,code:'F24'}));return n};try{L.hidden=false;await null;if(go()!==0)e.push('события проходят '+n);for(const id of ['app','toasts'])if(getComputedStyle($(id)).visibility!=='hidden')e.push(id+' виден');if(getComputedStyle($('tgbtn')).visibility!=='visible')e.push('кнопка спрятана');L.hidden=true;await null;if(go()<3)e.push('после входа события не идут '+n);if(getComputedStyle($('app')).visibility!=='visible')e.push('скринер не вернулся')}finally{T.forEach(t=>{document.removeEventListener(t,f,true);document.removeEventListener(t,f)});L.hidden=was}return !e.length||e.join(' | ')})()'''),
    ('Чистый старт: слои и оповещения выключены, поиск и свои алерты работают, кнопка есть в настройках', '''(()=>{const c0=JSON.stringify(cfg),e=[];try{Object.assign(cfg,{al:[{s:'BTCUSDT',p:1}],aToast:true,aSnd:true,snd:true,rbOn:true,scOn:true,psOn:true});cfgClean();for(const k of ['denOn','alOn','atOn','flowOn','lqmOn','oi','sgStrip','rbMk','impOn','iToast','iSnd','psToast','rbAl','mgAl','frAl','lstOn','lcOn','anOn','ruAl','ruAlS','ocTg','ocPop','tgSc'])if(cfg[k]!==false)e.push(k);for(const k of ['aToast','aSnd','snd','rbOn','scOn','psOn'])if(!cfg[k])e.push('лишнее '+k);if(cfg.al.length!==1)e.push('алерты пропали');if(!/data-cfgclean/.test(cfgUI('*').H.main))e.push('нет кнопки')}finally{const c=JSON.parse(c0);for(const k in cfg)if(!(k in c))delete cfg[k];Object.assign(cfg,c)}return !e.length||e.join(' ')})()'''),
    ('Самолётик: ставка, выигрыш, проигрыш, автовывод, честный шанс, остановка после входа', '''(async()=>{const L=$('login'),was=L.hidden,old=localStorage.getItem('avg'),A0=AV,w=ms=>new Promise(r=>setTimeout(r,ms)),e=[];const run=(o,s)=>{for(let i=0;i<s*20;i++){avTick(.05);if(o())return true}return false},fresh=()=>{localStorage.removeItem('avg');avInit()};try{
        fresh();avBtn();if(!AV.q||AV.b!==1000)e.push('ставка до взлёта');AV.cr=5;run(()=>AV.ph==='fly',6);if(AV.b!==900)e.push('списание '+AV.b);run(()=>AV.m>=2,9);const m=Math.floor(AV.m*100)/100;avBtn();if(AV.b!==900+Math.floor(100*m))e.push('выплата '+AV.b);const b1=AV.b;avOut(4);if(AV.b!==b1)e.push('забрал дважды');
        fresh();avBtn();AV.cr=1.5;run(()=>AV.ph==='gone',12);if(AV.b!==900)e.push('проигрыш '+AV.b);avBtn();if(AV.b!==900||!AV.q)e.push('забрал после падения');
        fresh();AV.ac=true;AV.am=2;avBtn();AV.cr=2.01;run(()=>AV.ph==='gone',14);if(AV.b!==1100)e.push('автовывод '+AV.b);fresh();AV.ac=true;AV.am=2;avBtn();AV.cr=2;run(()=>AV.ph==='gone',14);if(AV.b!==900)e.push('автовывод ровно на падении '+AV.b);
        fresh();avBtn();avBtn();run(()=>AV.ph==='fly',6);if(AV.b!==1000||AV.bet)e.push('отмена');fresh();AV.b=40;avBtn();if(AV.st!==40)e.push('ставка больше остатка');AV.b=0;AV.q=false;avBtn();if(AV.b!==1000)e.push('пополнение');
        let n=0,N=60000;for(let i=0;i<N;i++)if(avCrash()>=2)n++;if(Math.abs(n/N-.485)>.012)e.push('шанс 2x '+n/N);
        AV=undefined;L.hidden=false;avPlay();await w(250);if($('avcv').width<50)e.push('график не рисуется');L.hidden=true;await w(200);if($('avcv').width!==1)e.push('цикл не остановился')}finally{L.hidden=was;AV=A0;if(old==null)localStorage.removeItem('avg');else localStorage.setItem('avg',old)}return !e.length||e.join(' | ')})()'''),
    ('Арбитраж: таблица фандинга рисуется со временем до выплаты', '''(()=>{const x=(fr,m)=>({fr,iv:8,nf:Date.now()+m*6e4,a:1,b:1}),h=abFundTable([{fund:1,s:'XRPUSDT',key:'F|t',bu:{k:'byb',x:x(-.01,45)},se:{k:'gat',x:x(.05,185)},vol:1e7,day:.1,apr:36,basis:.1,cost:.1,be:5}]);return (/через 45 мин/.test(h)&&/через 3 ч 5 мин/.test(h))||h.slice(0,300)})()'''),
    ('Запросы к биржам: нет монеты — воркер не дёргаем; запрет браузера — сразу через воркер; биржа лежит — пауза', '''(async()=>{const f0=window.fetch,w0=jxW,clr=()=>{for(const k in JXH)if(k.startsWith('test.example'))delete JXH[k];jxW=0},U='https://test.example/x',L=[],e=[];let dir=()=>{throw new TypeError('Failed to fetch')},px=()=>new Response('{"ok":1}');window.fetch=async u=>{const p=String(u).includes('/px?u=');L.push(p?'п':'б');return p?px():dir()};const go=async()=>{try{return await jx(U)}catch(er){return er.message}},run=async n=>{L.length=0;let r;for(let i=0;i<n;i++)r=await go();return [L.join(''),r]};
        try{clr();let r=await run(5);if(r[0]!=='бпбпбппп'||!r[1].ok)e.push('запрет '+r);clr();dir=()=>new Response('',{status:404});r=await run(2);if(r[0]!=='бб')e.push('404 '+r);clr();dir=()=>{throw new TypeError('Failed to fetch')};px=()=>new Response('',{status:502});r=await run(5);if(r[0]!=='бпбпбпбб'||!/не отвечает/.test(r[1]))e.push('лежит '+r);clr();dir=()=>new Response('{"a":2}');r=await run(1);if(r[0]!=='б'||r[1].a!==2)e.push('обычный '+r);
        clr();dir=()=>{throw new TypeError('Failed to fetch')};px=()=>new Response('',{status:400});r=await run(4);if(r[0]!=='бпбпбпбп')e.push('биржа ответила «нет монеты» без разрешения браузеру — весь раздел ушёл в воркер '+r);
        clr();const Q=async p=>{L.length=0;try{await jx('https://test.example'+p)}catch(e){}return L.join('')};px=()=>new Response('{"ok":1}');for(let i=0;i<3;i++)await Q('/api/v5/rubik/oi');dir=()=>new Response('{"a":2}');const sh=await Q('/api/v5/rubik/oi'),op=await Q('/api/v5/market/tickers');if(sh!=='п'||op!=='б')e.push('закрыта одна история ОИ, а в воркер ушли и цены: '+sh+' '+op);
        clr();dir=()=>{throw new TypeError('Failed to fetch')};px=()=>new Response('',{status:429});await Q('/a/b/c/d');const q=await Q('/x/y/z/w');if(q!=='б')e.push('лимит воркера: продолжаем стучаться '+q)}finally{window.fetch=f0;clr();jxW=w0}return !e.length||e.join(' | ')})()'''),
    ('Робот остановился: ждём среднюю паузу от последней заявки, заявка из ленты сдвигает отсчёт, обрыв связи не считается', '''(()=>{const now=Date.now(),s=Object.keys(D).find(x=>/USDT$/.test(x)),al0=[cfg.rbAl,cfg.rbAlT,cfg.rbNoHv],o=[cfg.rbStopAl,cfg.rbStopMn,cfg.rbTg,window.tgSend,rbSyms,rbWs.byb,cfg.rbEx,cfg.rbMkt],R0=new Map(RB),A0=ARC.slice(),e=[];let sent=[];window.tgSend=t=>{sent.push(t);return Promise.resolve(true)};cfg.rbStopAl=true;cfg.rbTg=true;cfg.rbAl=true;cfg.rbNoHv=false;cfg.rbAlT={buyer:0};delete cfg.rbStopMn;rbSyms=[s];
        const mk=(iv,ago)=>{RB.clear();sent=[];const tr=[];for(let i=0;i<10;i++)tr.push({t:now-ago-(9-i)*iv,p:1,u:2000});const x={id:'t|1',ex:'byb',s,type:'buyer',side:'BUY',q:100,p:20,usd:2000,vol:2e4,n:10,iv:iv/1e3,cv:.1,sc:20,conf:90,al:1,first:tr[0].t,last:now-ago,tr};RB.set(x.id,x);return x},link=(st,op)=>{rbWs.byb={readyState:st,_op:op,close(){}}},n=()=>{rbStopTick();return sent.length};
        link(1,now-36e5);mk(3000,50e3);if(n())e.push('частый: 50 с — рано');mk(3000,62e3);if(n()!==1||!/покупал в среднем раз в 3.0 с, молчит 1 мин/.test(sent[0]))e.push('частый: 62 с '+sent[0]);if(n()!==1)e.push('повторный алерт');
        mk(60e3,80e3);if(n())e.push('раз в минуту: 80 с — рано');mk(60e3,95e3);if(n()!==1)e.push('раз в минуту: 95 с');
        let x=mk(3000,70e3);rbSeen('byb',s,{side:'BUY',q:101,T:now,pq:2020});if(n()||x.pz.length!==10||x.pz[9]!==70e3)e.push('своя заявка не сдвинула отсчёт');x=mk(3000,70e3);rbSeen('byb',s,{side:'BUY',q:300,T:now,pq:6e3});rbSeen('byb',s,{side:'SELL',q:100,T:now,pq:2e3});if(n()!==1)e.push('чужая заявка сдвинула отсчёт');
        link(3,now-36e5);mk(3000,300e3);if(n())e.push('нет связи');link(1,now-20e3);mk(3000,300e3);if(n())e.push('только переподключились');link(1,now-36e5);rbSyms=[];mk(3000,300e3);if(n())e.push('монету больше не слушаем');rbSyms=[s];
        cfg.rbStopMn=0;mk(20e3,19e3);if(n())e.push('ровно пауза: рано');mk(20e3,21e3);if(n()!==1)e.push('ровно пауза');cfg.rbStopMn=180;mk(3000,170e3);if(n())e.push('от 3 мин: рано');
        RB.clear();R0.forEach((v,k)=>RB.set(k,v));[cfg.rbStopAl,cfg.rbStopMn,cfg.rbTg,window.tgSend,rbSyms]=o;[cfg.rbAl,cfg.rbAlT,cfg.rbNoHv]=al0;if(o[1]===undefined)delete cfg.rbStopMn;if(o[5])rbWs.byb=o[5];else delete rbWs.byb;ARC=A0;$('ctoasts').innerHTML='';return !e.length||e.join(' || ')})()'''),
    ('Робот потоком: мелкие разные продажи ловятся (цифры со SKYAI), ровная лента и один удар — нет', '''(()=>{const V=[6.4,10,9,12,13,7.6,6.1,10,6.4,14,8.4,12,9,7.4,5,7.7,5.7,15],d=[6,7.5,9,11,1,7.6,6.1,9,6.4,11,8.4,12,8.1,7.3,5,7.3,5.5,13];
        const sv=[...RB],T0=Math.floor(Date.now()/3e4)*3e4-V.length*3e4,run=(s,f)=>{const c={cur:null,sz:new Map()};V.forEach((v,i)=>{const [b,a]=f(v*1e3,Math.min(v,d[i])*1e3,i);for(let j=0;j<60;j++){const w=.5+((j*7)%11)/10;[['BUY',b],['SELL',a]].forEach(([side,u],z)=>{const pq=u/60*w;if(pq>0)rbFlow('bin',s,{side,T:T0+i*3e4+j*500+z*20,q:pq/.096,pq},c)})}})},
        get=s=>[...RB.values()].filter(x=>x.s===s&&x.flow),on=cfg.rbFlow,al=window.rbAlert;window.rbAlert=()=>{};cfg.rbFlow=true;
        run('T1USDT',(v,x)=>[(v-x)/2,(v+x)/2]);run('T2USDT',v=>[v/2,v/2]);run('T3USDT',(v,x,i)=>[300,i===9?9e4:400]);const a=get('T1USDT'),x=a[0];cfg.rbFlow=false;run('T4USDT',(v,x)=>[0,v]);cfg.rbFlow=on;window.rbAlert=al;
        const r={n:a.length,ty:x&&x.type,sh:x&&x.share>.8,cf:x&&x.conf>=60,us:x&&x.usd<1000,vol:x&&x.vol>5e4,flat:get('T2USDT').length,one:get('T3USDT').length,off:get('T4USDT').length};RB.clear();sv.forEach(([k,y])=>RB.set(k,y));
        return (r.n===1&&r.ty==='seller'&&r.sh&&r.cf&&r.us&&r.vol&&!r.flat&&!r.one&&!r.off)||JSON.stringify(r)})()'''),
    ('Автонаклонки: линия по 3+ касаниям, сплошной отрезок до последнего касания, алерт при закрытии за ней', """(async()=>{const B=[];for(let x=0;x<200;x++){const base=100+x*.05,off2=Math.abs(Math.sin((x%40)/40*Math.PI))*3,lo=base+off2+.15+((x*7)%5)*.01,hi=lo+1.2;B.push([x,lo+.3,hi,lo,lo+.6])}
        const L=atCalc(B,2),sup=L.find(x=>!x.hi),ok1=!!sup&&sup.t.length>=3&&sup.sl>0;
        const N=[];for(let x=0;x<200;x++){const v=100+((x*37)%11)*.01;N.push([x,v,v+.02,v-.02,v])}const flat=atCalc(N,2).length===0;
        setView('chart');const a0=cfg.alOn,t0=cfg.atOn;cfg.alOn=true;cfg.atOn=true;const d=D[sel],o=off(),tf0=TSEC[tf],T=lastT+o;
        const keep=ATC.L,kk=ATC.k,upd=window.atUpd;window.atUpd=()=>{};ATC.k='lock';ATC.L=[{hi:false,t1:T-60*tf0,p1:d.p*.97,t2:T-10*tf0,p2:d.p*.99,n:3,tt:[T-60*tf0,T-35*tf0,T-10*tf0],s:sel}];await new Promise(r=>setTimeout(r,80));
        const xe=xOf(ATC.L[0].t2-o),dash=[...document.querySelectorAll('#ov line')].some(e=>!e.getAttribute('stroke-dasharray')&&Math.abs(+e.getAttribute('x2')-xe)<1.5&&+e.getAttribute('x2')<chart.timeScale().width()-5),lbl=[...document.querySelectorAll('#ov text')].some(e=>e.textContent==='×3');
        const sent=[],tg=window.tgSend,al=cfg.atAl;window.tgSend=h=>{sent.push(String(h));return Promise.resolve()};cfg.atAl=true;ATC.T=Object.keys(bars).map(Number).sort((a,b)=>a-b);const lb=ATC.T[ATC.T.length-2],bk2=bars[lb].slice();
        const lp=tlAt(ATC.L[0],lb+o);bars[lb][3]=lp*.99;for(const k in ATS)delete ATS[k];atAlert();atAlert();const n=sent.length;bars[lb]=bk2;window.tgSend=tg;cfg.atAl=al;ATC.L=keep;ATC.k=kk;window.atUpd=upd;cfg.alOn=a0;cfg.atOn=t0;
        return (ok1&&flat&&dash&&lbl&&n===1&&/вниз/.test(sent[0]))||JSON.stringify({ok1,flat,dash,lbl,n,L:L.map(x=>[x.hi,x.t])})})()"""),
    ('Автонаклонки: локальные (короткие, касания подряд) не строятся', """(()=>{const B=[];for(let x=0;x<300;x++){const v=100+((x*37)%11)*.002;B.push([x,v,v+.05,v-.05,v])}
        for(let x=250;x<295;x++){const base=100+(x-250)*.02,w=Math.abs(Math.sin((x-250)/6*Math.PI))*.5;B[x]=[x,base+w+.1,base+w+.3,base+w,base+w+.15]}
        const L=atCalc(B,3);return L.every(l=>l.t[l.t.length-1]-l.t[0]>=60&&l.t.every((x,k)=>!k||x-l.t[k-1]>=10))||JSON.stringify(L.map(l=>l.t))})()"""),
    ('Автонаклонки: новое касание (даже на свежей свече) продлевает линию до него', """(()=>{const B=[];for(let x=0;x<200;x++){const base=100+x*.05,off2=Math.abs(Math.sin((x%40)/40*Math.PI))*3,lo=base+off2+.15+((x*7)%5)*.01,hi=lo+1.2;B.push([x,lo+.3,hi,lo,lo+.6])}
        const n=B.length;for(let x=n-12;x<n;x++){const v=100+x*.05+1.5;B[x]=[x,v+.2,v+.5,v,v+.3]}const L0=atCalc(B,2).find(x=>!x.hi);if(!L0)return 'нет линии';const f=x=>L0.yi+L0.sl*(x-L0.i);B[n-2]=[n-2,f(n-2)+.4,f(n-2)+.6,f(n-2)+.02,f(n-2)+.3];
        const L1=atCalc(B,2).find(x=>!x.hi);return (L1&&L1.t[L1.t.length-1]===n-2&&L1.t.length===L0.t.length+1)||JSON.stringify({a:L0.t,b:L1&&L1.t})})()"""),
    ('Призраки: разбор «где теряем» и фильтр сливающих групп', """(()=>{const keep={};GTD.forEach(g=>keep[g.id]={pos:GTS[g.id].pos,hist:GTS[g.id].hist});const gh={pos:GH.pos,hist:GH.hist},on=cfg.gtOn,fl=cfg.gtFlt;cfg.gtOn=true;cfg.gtFlt=true;
        const s=Object.keys(D).find(x=>D[x].p&&gtCls(x)==='alt')||Object.keys(D)[0],cls=gtCls(s),now=Date.now();GTD.forEach(g=>{GTS[g.id].pos=[];GTS[g.id].hist=[]});GH.pos=[];GH.hist=[];
        GTS.scalp.hist=Array.from({length:60},(_,i)=>({s,src:'imp',sd:1,dir:1,t:now-i*6e4-1e5,t1:now-i*6e4,r:-.3,ex:'стоп'}));GTS.be.hist=Array.from({length:50},(_,i)=>({s,src:'rb',sd:-1,dir:-1,t:now-i*6e4-1e5,t1:now-i*6e4,r:.4,ex:'тейк'}));
        for(const k in GTF)delete GTF[k];gtAgg(true);let res={};try{
        gtOpen('imp',s,1,'тест',60);res.blocked1=GTD.filter(g=>!g.inv&&!g.fixed&&!g.src).every(g=>!GTS[g.id].pos.length);res.contra=GTS.contra.pos.length===1;GTD.forEach(g=>GTS[g.id].pos=[]);
        gtOpen('imp',s,1,'тест',60);res.blocked2=GTS.scalp.pos.length===0;GTD.forEach(g=>GTS[g.id].pos=[]);for(let i=0;i<3;i++){gtOpen('imp',s,1,'тест',60);if(i<2&&GTS.scalp.pos.length)res.early=false}res.scout=GTS.scalp.pos.length===1;GTD.forEach(g=>GTS[g.id].pos=[]);
        gtOpen('rb',s,-1,'тест',60);res.good=GTS.robot.pos.length===1;GTD.forEach(g=>GTS[g.id].pos=[]);
        const h=gtWhy();res.html=/🚫 не берём/.test(h)&&/✅ работает/.test(h)&&/-0\\.30%/.test(h);
        cfg.gtFlt=false;gtOpen('imp',s,1,'тест',60);res.off=GTS.scalp.pos.length===1}finally{GTD.forEach(g=>{GTS[g.id].pos=keep[g.id].pos;GTS[g.id].hist=keep[g.id].hist});GH.pos=gh.pos;GH.hist=gh.hist;cfg.gtOn=on;cfg.gtFlt=fl;GTA.t=0}
        return Object.values(res).every(Boolean)||JSON.stringify(res)})()"""),
    ('Список: сначала выросшие, под чертой упавшие (по изменению за 24ч)', """(()=>{const k0=sk,d0=sd,m0=cfg.chMode,f0=fav.slice();fav.length=0;sk='ch';sd=-1;cfg.chMode='split';
        const a=rows().filter(d=>d.ch!=null),ch=a.map(d=>d.ch),i=ch.findIndex(v=>v<0),up=i<0?ch:ch.slice(0,i),dn=i<0?[]:ch.slice(i);
        const ok1=up.every(v=>v>=0)&&dn.every(v=>v<0)&&up.every((v,k)=>!k||up[k-1]>=v)&&dn.every((v,k)=>!k||dn[k-1]<=v);
        sd=1;const b=rows().filter(d=>d.ch!=null).map(d=>d.ch),ok2=b[0]<0&&b[0]===Math.min(...b);
        sd=-1;render();const line=!dn.length||!!document.querySelector('#list tr.chsp');cfg.chMode='abs';const c=rows().map(d=>Math.abs(d.ch||0)),ok3=c.every((v,k)=>!k||c[k-1]>=v);
        sk=k0;sd=d0;cfg.chMode=m0;fav.push(...f0);render();return (ok1&&ok2&&line&&ok3&&up.length>0&&dn.length>0)||JSON.stringify({ch,b,ok1,ok2,line,ok3})})()"""),
    ('Стили интерфейса переключаются', """(()=>{const c0=JSON.stringify(cfg.col),ff=cfg.ff;const bad=[];for(const k of ['term','glass','min','feed','light']){skinSet(k);if(!document.body.classList.contains('sk-'+k))bad.push(k+': нет класса');if(cfg.col.bg!==SK[k][2].bg)bad.push(k+': цвета')}
        skinSet('classic');const cl=[...document.body.classList].some(c=>c.startsWith('sk-'));return (!bad.length&&!cl)||(bad.join('; ')+(cl?'; классика не сняла стиль':''))})()"""),
    ('Принты: фильтр, поиск робота, следы на графике', """(()=>{const s=sel,p=D[s].p,o={L:PR.L,s:PR.s,on:cfg.prOn,S:cfg.prS},now=Date.now();try{setView('chart');PR.s=s;PR.L=[];cfg.prS={};
        for(let i=0;i<60;i++)PR.L.push({t:now-3e5+i*4700+(i*i*397)%3100,ex:'bin',d:i%2?1:-1,p,u:300+(i*7919)%9000});for(let i=0;i<20;i++)PR.L.push({t:now-1e5+i*4e3,ex:'byb.s',d:1,p:p*.99,u:2500+(i%3)*40});PR.L.sort((a,b)=>a.t-b.t);PXL['byb.s|'+s]=p;
        const b=prFind(PR.L);cfg.prOn=true;prShell(1);prRender();const all=prList().length;document.querySelector('[data-prfind]').click();const L=prList(),t=$('prw').textContent,m=[];prMarks(m,x=>Math.floor(x/3e5)*300);
        const i=document.querySelector('[data-prl=lo]');i.value='1.5к';i.dispatchEvent(new Event('change',{bubbles:true}));const lo=prF().lo;
        return (b&&b.ex==='byb.s'&&b.n===20&&all>20&&L.length===20&&/Bybit спот/.test(t)&&/покупает каждые 4 с по/.test(t)&&/\\+1\\.01%/.test(t)&&m.length>0&&lo===1500)||JSON.stringify({b,all,n:L.length,m:m.length,lo,t:t.slice(-260)})}
        finally{PR.L=o.L;PR.s=o.s;cfg.prOn=o.on;cfg.prS=o.S;prRender()}})()"""),
    ('Принты робота: клик по роботу ставит его размер и биржу', """(()=>{const now=Date.now(),s=sel,o={L:PR.L,on:cfg.prOn,S:cfg.prS},tr=[...Array(8)].map((_,i)=>({t:now-6e4+i*5e3,p:D[s].p,u:9000+i*10}));RB.set('_p',{id:'_p',s,type:'seller',side:'SELL',usd:9000,ex:'okx',iv:5,conf:80,first:now-6e4,last:now,n:8,vol:7e4,tr});
        try{const card=rbPrt(RB.get('_p'),5);prRobot('_p');const f=prF(),n=prList().length;return (f.ex==='okx'&&f.d===-1&&f.lo<9000&&f.hi>9070&&n===8&&(card.match(/<time>/g)||[]).length===5)||JSON.stringify({f,n})}finally{RB.delete('_p');PR.L=o.L;cfg.prOn=o.on;cfg.prS=o.S;prRender()}})()"""),
    ('Открытая монета вне списка роботов слушается сама', """(()=>{const WS0=window.WebSocket,S0=rbSyms,on=cfg.rbOn,U=[],eq=eco();if(eq)return true;class F{constructor(u){U.push(u);this.sent=[];F.L.push(this)}send(x){this.sent.push(x)}close(){}}F.L=[];
        try{window.WebSocket=F;cfg.rbOn=true;rbSyms=['XXXUSDT'];OW.want='';OW.s='';OW.w=[];owTick();OW.at=0;owTick();const n=OW.w.length,k=OW.s;F.L.forEach(w=>w.onopen&&w.onopen());const sub=F.L.some(w=>w.sent.join().includes('publicTrade.'+sel));
        delete PXL['byb|'+sel];const w=F.L.find(x=>x.sent.join().includes('publicTrade.'))||{};w.onmessage&&w.onmessage({data:JSON.stringify({topic:'publicTrade.'+sel,data:[{S:'Buy',p:''+D[sel].p,v:'100',T:1},{S:'Sell',p:''+D[sel].p,v:'100',T:900}]})});const got=Math.abs(PXL['byb|'+sel]/D[sel].p-1)<1e-9;
        rbSyms=[sel];owTick();return (n===5&&k===sel&&sub&&got&&OW.w.length===0)||JSON.stringify({n,k,sub,got,left:OW.w.length})}finally{window.WebSocket=WS0;rbSyms=S0;cfg.rbOn=on;owStop();OW.want=''}})()"""),
    ('Моргаш: ловит снятые заявки, а исполненные и случайные размеры — нет', """(()=>{const s=sel,p=D[s].p,bt=cfg.rbToast,on=cfg.blOn,hv=cfg.rbNoHv,sv=[...BKR];BKR.clear();cfg.rbToast=false;cfg.rbNoHv=false;cfg.blOn=true;
        const run=(kind)=>{BKR.clear();const st={};let now=Date.now()-2e5;const base=k=>[...Array(20)].map((_,i)=>[+(p*(1+k*(i+1)*2e-4)).toPrecision(9),1000/p]);
          for(let i=0;i<20;i++){const q=(kind==='rnd'?20000+i*2500:50000)/p,A=base(1),B=base(-1),A2=A.map((x,k)=>k===3?[x[0],x[1]+q]:x);bkRun('byb',s,st,B,A,now);now+=500;bkRun('byb',s,st,B,A2,now);now+=1500;if(kind==='fill')bkFill(st.bk,'BUY',A[3][0],q,now-50);bkRun('byb',s,st,B,A,now);now+=500;bkRun('byb',s,st,B,A,now);now+=6000}
          return {n:BKR.size,x:[...BKR.values()][0]}};
        try{const a=run('fill').n,b=run('rnd').n,r=run('real'),x=r.x;if(!x)return 'не нашёл моргаша';x.last=Date.now();const at=!!bkAt(s,-1,x.p,50000),no=!!bkAt(s,1,x.p,50000);sgStrip();const strip=/моргает/.test($('sgst').textContent);ciRender(1);const card=/Моргают в стакане/.test($('cinfo').textContent);
          return (a===0&&b===0&&r.n===1&&x.side==='SELL'&&x.n>=12&&at&&!no&&strip&&card)||JSON.stringify({a,b,n:r.n,k:x.n,at,no,strip,card})}
        finally{BKR.clear();sv.forEach(e=>BKR.set(...e));cfg.rbToast=bt;cfg.blOn=on;cfg.rbNoHv=hv;sgStrip();ciRender(1)}})()"""),
    ('Фьючерс дешевле спота: алерт только вниз и только если держится', """(async()=>{const mk=(...e)=>[...[...Array(121-e.length+1)].map((_,i)=>[0,0,0,0,(i%3-1)*1e-4]),...e.map(v=>[0,0,0,0,v]),[0,0,0,0,0]];
        const dn=bzEval(mk(-.008,-.009),70),one=bzEval(mk(-.009),70),up=bzEval(mk(.008,.009),70),few=bzEval(mk(-.009).slice(60),70);
        const s=sel,d=D[s],n0=ARC.length,b=d.bz,A=cfg.bzAl,v=d.vol,l=mkLead,f0=window.fetch,q=BZ[s],bb=window.bnBusy,bn=window.bnBan;try{window.bnBusy=window.bnBan=()=>false;mkLead=true;cfg.bzAl=true;d.vol=1e9;delete BZ[s];bzBusy=0;window.fetch=async(u,o)=>/premiumIndexKlines/.test(u)?new Response(JSON.stringify(mk(-.008,-.009))):f0(u,o);
          bzFeed([{symbol:s,indexPrice:String(d.p*1.009)}]);await new Promise(r=>setTimeout(r,60));const hit=ARC.length-n0,k=ARC[0]&&ARC[0].k;bzFeed([{symbol:s,indexPrice:String(d.p*1.009)}]);await new Promise(r=>setTimeout(r,60));const again=ARC.length-n0;ciRender(1);const tile=/К споту/.test($('cinfo').textContent);
          return (dn.hit&&dn.dv<0&&!one.hit&&up.hit&&up.dv>0&&few===null&&hit===1&&k==='bz'&&again===1&&tile)||JSON.stringify({dn,one,up,few,hit,k,again,tile})}
        finally{window.fetch=f0;mkLead=l;cfg.bzAl=A;d.vol=v;d.bz=b;window.bnBusy=bb;window.bnBan=bn;if(q)BZ[s]=q;else delete BZ[s];ARC.splice(0,ARC.length-n0)}})()"""),
    ('Смена часа: предупреждение за минуту, в первую минуту и тишина потом', """(()=>{const h0=Math.floor(Date.now()/36e5)*36e5,s=sel,o=HRC[s],on=cfg.hrOn,K=[...Array(1500)].map((_,i)=>{const t=h0-(1500-i)*6e4,z=!(Math.round(t/6e4)%60);return [t,'100',z?'100.3':'100.1','100','100','1',0,z?'2500':'1000',1,'1','1']});
        try{cfg.hrOn=true;const c=hrCalc(K);HRC[s]={t:Date.now(),r:c};const at=x=>{hrTick(h0+x*1e3-(cdOff||0));const E=$('hrb');return E.hidden?'':E.textContent},a=at(3560),b=at(20),n=at(1800);cfg.hrOn=false;const off=at(3560);
          return (c&&Math.abs(c.v-2.5)<.01&&Math.abs(c.r-3)<.05&&/через 40 с · обычно объём ×2\\.5, свеча ×3\\.0/.test(a)&&/^Первая минута/.test(b)&&n===''&&off==='')||JSON.stringify({c,a,b,n,off})}
        finally{cfg.hrOn=on;if(o)HRC[s]=o;else delete HRC[s];hrTick()}})()"""),
    ('Синхронизация: ключи Binance не уходят на сервер', """(()=>{const o=localStorage.getItem('cfg');try{localStorage.setItem('cfg',JSON.stringify(Object.assign(JSON.parse(o||'{}'),{bk:'KEYKEY1',bs:'SECSEC2',tgT:'TOKTOK3',rbN:30})));const s=sySnap();return !/KEYKEY1|SECSEC2|TOKTOK3/.test(s)&&/rbN/.test(s)&&SYKEEP.includes('bk')&&SYKEEP.includes('bs')}finally{if(o==null)localStorage.removeItem('cfg');else localStorage.setItem('cfg',o)}})()"""),
    ('Чужой текст не вырывается из атрибута', """(()=>{const d=document.createElement('div');d.innerHTML=`<i title="${hx('" onclick="x()" a="<b>')}"></i>`;const i=d.firstChild;return i.attributes.length===1&&i.title==='" onclick="x()" a="<b>'})()"""),
    ('В профилях нет ника Telegram', """(()=>{const src=[...document.scripts].map(s=>s.textContent).join('');return !/<span>@\\$\\{hx\\((u|P)\\.un/.test(src)})()"""),
    ('Карточка «Роботы»: видно, на какой бирже каждый', """(()=>{const now=Date.now(),mk=(id,ex,usd)=>RB.set(id,{id,s:sel,type:'buyer',side:'BUY',usd,ex,iv:52,conf:80,first:now-6e4,last:now,n:9,vol:usd});mk('_a','bin',9e6);mk('_b','okx.s',8e6);mk('_c','bin',7e6);
        const E=$('sgst');sgStrip();const e=E.children[1],t=e?e.textContent:'',tip=e?e.title:'';['_a','_b','_c'].forEach(k=>RB.delete(k));sgStrip();
        return (/Binance 2/.test(t)&&/Покупашка Binance · \\$9M/.test(t)&&/OKX спот · \\$8M/.test(t)&&tip.split('\\n').length>=3)||t+' | '+tip})()"""),
    ('Под графиком — всё о монете, вкладки Радар нет',"""(async()=>{const W=$('cw');$('cigo').click();await new Promise(r=>setTimeout(r,900));const t=$('cinfo').textContent,ok=/Объём 24ч/.test(t)&&/Роботы по видам/.test(t)&&/Айсберг/.test(t)&&/Насколько работают алерты/.test(t)&&/[Пп]ризрак/.test(t)&&/CVD|VWAP|Фандинг/.test(t)&&t.includes(sel.replace('USDT',''));
        const sc=W.scrollTop>40;W.scrollTop=0;const nr=!document.querySelector('[data-v=radar],[data-rv=radar]');return (ok&&sc&&nr)||('карточки '+ok+', прокрутка '+sc+', радара нет '+nr)})()"""),
    ('Переполнение памяти не теряет настройки и турнир', """(()=>{const big='x'.repeat(1e5);let k=0;try{for(;k<60;k++)localStorage.setItem('fill'+k,big)}catch(e){}for(let i=0;i<5;i++)localStorage.removeItem('fill'+(--k));
        const ev=[{t:1,p:1,k:'in',x:'y'.repeat(300)}];for(const g in GTS){GTS[g].hist=[];for(let i=0;i<1500;i++)GTS[g].hist.push({id:g+i,s:'BTCUSDT',src:'imp',dir:1,t:1,t1:2,r:.1,ex:'тейк',why:'z'.repeat(80),ev})}
        gtSave();const saved=(JSON.parse(localStorage.getItem('ghT')||'{}').scalp||{hist:[]}).hist.length;cfg._probe=Date.now();save();const okc=JSON.parse(localStorage.getItem('cfg')).probe!==undefined||JSON.parse(localStorage.getItem('cfg'))._probe===cfg._probe;
        for(let i=0;i<k;i++)localStorage.removeItem('fill'+i);for(const g in GTS)GTS[g].hist=[];gtSave();delete cfg._probe;save();return (saved>0&&okc)||('турнир сохранил '+saved+', настройки '+okc)})()"""),
    ('Виджет «Лонги» перетаскивается', """(()=>{const W=$('lsw');W.hidden=false;W.innerHTML='<div class=\"lsh\"><b>Лонги · X</b><button>✕</button></div><div style=\"height:120px\"></div>';const hd=W.querySelector('.lsh'),r=hd.getBoundingClientRect();
        const ev=(t,x,y,el)=>(el||document).dispatchEvent(new MouseEvent(t,{bubbles:true,clientX:x,clientY:y}));ev('mousedown',r.left+20,r.top+5,hd);ev('mousemove',r.left+320,r.top+305);ev('mouseup',0,0);
        const r2=W.getBoundingClientRect(),ok=Math.abs(r2.left-r.left-300)<40&&Math.abs(r2.top-r.top-300)<40;hd.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));const back=!cfg.lsPos;W.hidden=true;return (ok&&back)||('сдвиг '+(r2.left-r.left)+','+(r2.top-r.top)+', сброс '+back)})()"""),
    ('Покупашка: ровный ритм находится, случайный — нет', """(()=>{const f=(iv,s)=>{const c={};let t=Date.now()-2e5;for(let i=0;i<14;i++){t+=iv(i);rbOrder('byb',s,{side:'BUY',T:t,q:10,pq:3000},c)}return [...RB.values()].filter(x=>x.s===s&&x.type==='buyer'&&!x.flow)};
        const o=[cfg.rbNoHv,cfg.rbT];cfg.rbNoHv=false;cfg.rbT=['buyer','seller'];RB.clear();const a=f(i=>7000+(i%3)*150,'XRPUSDT'),b=f(i=>[900,14000,3000,21000,1500,9000,400][i%7],'ADAUSDT');RB.clear();[cfg.rbNoHv,cfg.rbT]=o;return (a.length===1&&a[0].conf>=60&&!b.length)||JSON.stringify([a.map(x=>[x.conf,x.n]),b.length])})()"""),
    ('Зум: догрузка истории не отбрасывает график назад', """(async()=>{setView('chart');await new Promise(r=>setTimeout(r,500));const key=sel+tf,c=KC.get(key),k0=c.k,st=TSEC[tf]*1000,F0=window.fetch,el=$('chart'),ts=chart.timeScale();delete kEnd[key];kMoreBusy=0;
        window.fetch=(u,o)=>{if(String(u).includes('endTime=')&&String(u).includes('klines')){const e=+/endTime=(\\d+)/.exec(u)[1]+1,K=[...Array(1000)].map((_,i)=>[e-(1000-i)*st,100,101,99,100,5,0,500,9,2,200,0]);return new Promise(r=>setTimeout(()=>r(new Response(JSON.stringify(K))),120))}return F0(u,o)};
        try{ts.setVisibleLogicalRange({from:35,to:155});await new Promise(r=>setTimeout(r,20));const b=el.getBoundingClientRect(),n0=c.k.length,x=ts.width()*.6,t0=ts.coordinateToTime(x);
        for(let i=0;i<22;i++){el.dispatchEvent(new WheelEvent('wheel',{deltaY:40,clientX:b.left+x,clientY:b.top+200,bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,30))}
        await new Promise(r=>setTimeout(r,900));const t1=ts.coordinateToTime(x),sh=Math.abs(t1-t0)/TSEC[tf];return (c.k.length>n0&&sh<=4)||JSON.stringify({added:c.k.length-n0,shift:sh})}finally{window.fetch=F0;c.k=k0;drawK(sel,k0,true)}})()"""),
    ('Поиск роботов: обе вкладки', """(async()=>{const s='DOGEUSDT',n=Date.now(),o=cfg.rbNoHv;cfg.rbNoHv=false;RB.clear();rsQ='';delete cfg.rsF;[['a',s,'buyer','BUY',0],['b','XRPUSDT','seller','SELL',0],['c','XRPUSDT','buyer','BUY',4e5]].forEach(([id,q,type,side,old])=>RB.set(id,{id,s:q,type,side,usd:2600,ex:'byb',conf:82,first:n-3e5-old,last:n-old,iv:6,n:40,q:1,vol:1e5,p:D[q].p,tr:[{t:n-9e3,p:D[q].p,u:2600}]}));
        setView('robots');await new Promise(r=>setTimeout(r,900));const B=$('rbl'),e=[],K=(q,R)=>{const x=(R||document).querySelector(q);if(!x)throw new Error('нет '+q+' | вид '+cfg.rbView+' | вкладка '+B.dataset.tab+' | роботов '+RB.size+' | '+B.textContent.slice(0,120));x.click()};if(B.querySelectorAll('.rsp:not(.rsk) .rspn').length!==4)e.push('панелей не 4');if(B.querySelectorAll('[data-rsl=r] .rsr').length!==3)e.push('роботов '+B.querySelectorAll('[data-rsl=r] .rsr').length);const ch=B.querySelectorAll('.rsm').length;if(ch<2)e.push('графиков '+ch);if(!['XRPUSDT',s].every(q=>[...B.querySelectorAll('.rsm')].some(x=>x.dataset.rsc===q)))e.push('нет графика монеты с роботом');
        K('[data-rstab=coins]');if(RSC.length)e.push('графики не закрыты');if(B.querySelectorAll('.rscc').length!==2)e.push('карточек '+B.querySelectorAll('.rscc').length);K('[data-rsf=sd][data-v=SELL]');if(B.querySelectorAll('.rscc').length!==1)e.push('фильтр не сработал');
        K('[data-rsf=sd][data-v=all]');K('.rscc [data-rbmute]',B);if(!cfg.rbView)e.push('крестик увёл на график');if((cfg.rbMute||[]).length!==1)e.push('крестик не скрыл робота');cfg.rbMute=[];const w=sel;pick(B.querySelector('.rscc').dataset.rsc);K('.rscc [data-prr]',B);if(cfg.rbView)e.push('робот текущей монеты не открыл график');setView('robots');pick(w);cfg.rsF.tab='coins';rbRender();K('.rscc',B);if(cfg.rbView)e.push('карточка не открыла график');RB.clear();cfg.rbNoHv=o;delete cfg.rsF;setView('chart');return !e.length||e.join('; ')})()"""),
    ('Поиск роботов: окно вида есть, только пока такой робот работает', """(async()=>{const s='DOGEUSDT',n=Date.now(),o=[cfg.rbNoHv,cfg.rbT],F0=window.bkList;cfg.rbNoHv=false;cfg.rbT=Object.keys(RBT);RB.clear();rsQ='';delete cfg.rsF;const R=(id,type,side,x)=>RB.set(id,{id,s,type,side,usd:2600,ex:'byb',conf:82,first:n-3e5,last:n,iv:6,n:40,q:1,vol:1e5,sec:5,p30:5e4,share:.6,p:D[s].p,tr:[{t:n-9e3,p:D[s].p,u:2600}],...x}),e=[];
        const vis=()=>[...document.querySelectorAll('#rbl [data-rsk]')].filter(E=>E.getClientRects().length).map(E=>E.dataset.rsk).join(),chips=()=>[...document.querySelectorAll('[data-rsf=ty]')].map(x=>x.dataset.v).join(),is=(w,g,t)=>{if(g!==w)e.push(t+': '+g)};
        setView('robots');await new Promise(r=>setTimeout(r,300));rbRender();is('',vis(),'без роботов');is('all',chips(),'кнопки без роботов');
        R('a','buyer','BUY');rbRender();is('buyer',vis(),'один');is('all,buyer',chips(),'кнопки');
        R('b','seller','SELL',{flow:1});R('c','clock','BUY');R('d','mover','SELL');R('e','uptick','BUY');R('f','ice','SELL');R('g','mm','BUY');rbRender();is('buyer,flow,clock,mover,uptick,ice,mm',vis(),'все');if(/undefined|NaN/.test($('rbl').innerText))e.push('мусор в тексте');
        document.querySelector('[data-rsf=ty][data-v=ice]').click();is('ice',vis(),'фильтр');document.querySelector('[data-rsf=ty][data-v=all]').click();
        for(const k of ['b','c','d','e','f','g'])RB.get(k).last=n-9e4;rbRender();is('buyer',vis(),'остановились');RB.clear();rbRender();is('',vis(),'пропали');
        [cfg.rbNoHv,cfg.rbT]=o;delete cfg.rsF;setView('chart');return !e.length||e.join('; ')})()"""),
    ('Закономерность: пишется, когда она есть, и «без закономерности», когда нет', """(()=>{const n=Date.now(),L=(ts,o)=>{const z=ts[ts.length-1];return ts.map(t=>({t:n-(z-t)*1e3,ex:'okx',d:1,p:1,u:5400,...o}))},T=A=>prPatT(A).replace(/<[^>]+>/g,'|'),e=[],is=(re,A,nm)=>{const g=T(A);if(!re.test(g))e.push(nm+': '+g)};
        is(/^.Покупает без закономерности.$/,L([0,162,222,289]),'INIT со скрина');is(/покупает каждые 68 с по \\$5.4K/,L([0,68,137,204,272]),'пять ровных');is(/Продаёт без закономерности/,L([0,10,101,174,190,260],{d:-1}),'неровные');
        is(/продаёт каждые 20 с/,L([...Array(12)].map((_,i)=>i*20.4),{d:-1}),'двенадцать');is(/покупал каждые 20 с/,L([...Array(12)].map((_,i)=>i*20.4)).map(x=>({...x,t:x.t-3e5})),'остановился');is(/OKX покупает каждые 68 с/,L([0,68,137,204,272]).concat(L([0,9],{ex:'byb',d:-1})),'две биржи');is(/Покупают и продают без/,L([0,9]).concat(L([0,7],{d:-1})),'обе стороны');
        const m0=Math.floor(n/6e4)*6e4,C=[5,4,3,1,0].map((k,i)=>({t:m0-k*6e4-13e3+i*200,ex:'okx',d:1,p:1,u:900}));is(/на 4[78]-й секунде минуты/,C,'секунда минуты');
        const r=[rbPatT({type:'buyer',side:'BUY',sc:9,iv:7.2}),rbPatT({type:'seller',side:'SELL',flow:true}),rbPatT({type:'buyer',side:'BUY',tr:[]}),rbPatT({type:'ice',side:'BUY'})].join('|');if(r!=='покупает каждые 7.2 с|продаёт без закономерности|покупает без закономерности|')e.push(r);return !e.length||e.join(' || ')})()"""),
    ('Алерты роботов: выбор видов', """(()=>{const o=[cfg.rbAl,cfg.rbAlT],h=cfg.rbNoHv;cfg.rbNoHv=false;const x={s:'XRPUSDT',type:'buyer',conf:70};cfg.rbAl=true;cfg.rbAlT={buyer:0};const a=rbwAl(x);cfg.rbAlT={buyer:75};const b=rbwAl(x);cfg.rbAlT={seller:0};const c=rbwAl(x);cfg.rbAl=false;cfg.rbAlT={buyer:0};const d=rbwAl(x);[cfg.rbAl,cfg.rbAlT]=o;cfg.rbNoHv=h;return (a&&!b&&!c&&!d)||JSON.stringify([a,b,c,d])})()"""),
    ('Импульс: из-за чего', """(async()=>{const now=Date.now(),e=[],m=v=>fm(v),pf=v=>v.toFixed(2),mk=(n,big)=>{const T=[];for(let i=0;i<n;i++)T.push({t:now-6e4+i*500,d:i%3?1:-1,p:100+i*.01,u:500});if(big)T.push({t:now-3e4+1,d:1,p:101,u:big});return whyTape(T,1)};
        const base={dir:1,mv:4,V:3e5},A=whyText({...base,tape:[['Bybit',mk(100,9e4)],['Binance',mk(100)]]},m,pf);if(!/на Bybit одной заявкой купили \\$90/.test(A))e.push('заявка: '+A);
        const B=whyText({...base,V:1e6,tape:[['Binance',mk(100)]],lvl:24,oi:-1.2},m,pf);if(!/похоже на стопы: пробит максимум за 24 ч, открытый интерес −1.2%/.test(B))e.push('стопы: '+B);
        const C=whyText({...base,tape:[['Binance',mk(100)]],wall:{usd:3e5,p:100.5,eat:1}},m,pf);if(!/^разъели плотность \\$300/.test(C))e.push('плотность: '+C);
        const L=whyText({...base,V:1e6,tape:[['Binance',mk(100)]],liq:2e5},m,pf);if(!/^ликвидации шортов \\$200/.test(L))e.push('ликвидации: '+L);
        const N=whyText({...base,V:1e7,tape:[['Binance',mk(100)]]},m,pf);if(!/много мелких покупок/.test(N))e.push('мелкие: '+N);
        const d=D.XRPUSDT,F0=window.fetch,o=[cfg.iToast,cfg.scStrong,cfg.oiOnly,cfg.iSnd,cfg.tgSc,d.hot,d.wl];cfg.iToast=true;cfg.scStrong=cfg.oiOnly=cfg.iSnd=cfg.tgSc=false;$('ctoasts').innerHTML='';const p=d.p,m0=Math.floor(now/6e4)*6e4;d.wl={a:{side:-1,p:p*.99,usd:2e5,t:now-3e4}};
        window.fetch=async(u,q)=>{u=String(u);const ok=x=>new Response(JSON.stringify(x));if(u.includes('interval=1m'))return ok([...Array(60)].map((_,i)=>{const g=i>=57,a=g?p*(.96+(i-57)*.0133):p*.96,b=g?a+p*.0133:p*.961;return [m0-(59-i)*6e4,a,b,a*.9999,b,5,0,g?2e5:2e4,50,3,g?1.4e5:1e4,0]}));
         if(u.includes('interval=15m'))return ok([...Array(97)].map((_,i)=>[m0-(97-i)*9e5,p*.95,p*.97,p*.94,p*.95,1,0,1,1,1,1,0]));if(u.includes('aggTrades'))return ok([...Array(120)].map((_,i)=>({a:i,T:m0-6e4+i*300,p:String(p*(.98+i*.00016)),q:String((i>58&&i<68?4e4:300)/p),m:i%4===0})));if(u.includes('openInterestHist'))return ok([{timestamp:now-9e5,sumOpenInterest:'100'},{timestamp:now-6e5,sumOpenInterest:'100'}]);if(u.includes('openInterest'))return ok({openInterest:'98'});if(u.includes('bybit'))return ok({retCode:0,result:{list:[]}});return ok([])};
        try{fireImp(d,1,4.1);await new Promise(r=>setTimeout(r,2600));const q=$('ctoasts').querySelector('.cwhy'),tx=q?q.textContent:'нет строки';if(!/^Из-за чего: /.test(tx)||!/разъели плотность/.test(tx)||!/стопы/.test(tx))e.push('алерт: '+tx+' | '+JSON.stringify(imps[0].m));if(!/разъели/.test(ARC[0].txt))e.push('архив: '+ARC[0].txt)}finally{window.fetch=F0;[cfg.iToast,cfg.scStrong,cfg.oiOnly,cfg.iSnd,cfg.tgSc,d.hot,d.wl]=o;imps.shift();ARC.shift();$('ctoasts').innerHTML=''}
        return !e.length||e.join(' || ')})()"""),
    ('В меню нет сетки и мульти-ТФ', """(()=>{const L=[...document.querySelectorAll('#rail .rit[data-rv]')].map(e=>e.dataset.rv);return (!L.includes('grid')&&!L.includes('mtf')&&L.includes('robots')&&!VIEWS.grid&&!VIEWS.mtf)||L.join()})()"""),
    ('Меню: сетка и мульти-ТФ не возвращаются из старых настроек, даже если уборка уже отмечена', """(()=>{const t0=cfg.tabs,f0=cfg.gmTab0;cfg.gmTab0=1;cfg.tabs=['sig','chart','grid','mtf','robots'];norm();vSync();railBuild();const a=cfg.tabs.join(),L=[...document.querySelectorAll('#rail .rit[data-rv]')].map(e=>e.dataset.rv);cfg.tabs=t0;cfg.gmTab0=f0;vSync();railBuild();
        return (a==='sig,chart,robots'&&!L.includes('grid')&&!L.includes('mtf'))||a+' | '+L.join()})()"""),
    ('Импульс: порог под монету', """(()=>{const o=[cfg.scP,cfg.scK,cfg.pdP];cfg.scP=3;cfg.scK=1.5;cfg.pdP=10;const a=impTh({natr:4}),b=impTh({natr:1}),c=impTh({natr:null}),e=impTh({natr:20});cfg.scK=0;const z=impTh({natr:4});[cfg.scP,cfg.scK,cfg.pdP]=o;
        return (a===6&&b===3&&c===3&&e===10&&z===3)||JSON.stringify([a,b,c,e,z])})()"""),
    ('Импульс после тихого часа не присылаем, памп и обычный — присылаем', '''(()=>{const n=Date.now(),b0=Math.floor(n/3e5)*3e5,e=[],mk=(r,hM)=>({s:'XRPUSDT',p:1,h:[],hM,hT:n,k5T:n,k5:[...Array(15)].map((_,i)=>[b0-(14-i)*3e5,1+r/100,1])}),o=[cfg.scQ,cfg.iToast,cfg.iSnd,cfg.tgSc,cfg.btcF,D.XRPUSDT],A0=ARC.slice();
        const go=(d,big)=>{ARC.length=0;const x={m:{sc:1}};fireImp2(d,1,big?12:4,big,'XRP','⚡ XRP',x);return [ARC.length,x.q]};try{cfg.iToast=cfg.iSnd=cfg.tgSc=false;cfg.btcF='off';delete cfg.scQ;let r=go(mk(1,4));if(r[0]||!(r[1]<.6))e.push('тихий прошёл '+r);r=go(mk(3,4));if(!r[0]||r[1]!=null)e.push('обычный не прошёл '+r);r=go(mk(1,4),true);if(!r[0])e.push('памп не прошёл');
        let d=mk(1,4);d.k5T=n-30*6e4;r=go(d);if(!r[0])e.push('старые данные глушат');d=mk(1,4);d.k5=null;r=go(d);if(!r[0])e.push('без данных глушит');cfg.scQ=false;r=go(mk(1,4));if(!r[0])e.push('выключатель не работает')}finally{[cfg.scQ,cfg.iToast,cfg.iSnd,cfg.tgSc,cfg.btcF]=o;if(o[0]===undefined)delete cfg.scQ;ARC.length=0;ARC.push(...A0)}return !e.length||e.join(' | ')})()'''),
    ('Поток мелких заявок не присылается, пока не включить; робот с ритмом присылается', '''(()=>{const o=cfg.rbFlAl;delete cfg.rbFlAl;const a=rbGate({type:'buyer',flow:true}),b=rbGate({type:'buyer'});cfg.rbFlAl=true;const c=rbGate({type:'seller',flow:true});if(o===undefined)delete cfg.rbFlAl;else cfg.rbFlAl=o;return (!a&&b&&c)||[a,b,c].join()})()'''),
    ('Настройки: выключатели тихого часа и потока работают', '''(()=>{const e=[],o=[cfg.scQ,cfg.rbFlAl,sec];try{for(const [s,k,f] of [['scan','data-scq',()=>cfg.scQ!==false],['robots','data-rbfla',()=>cfg.rbFlAl===true]]){sec=s;$('cfg').hidden=false;cfgUI(1);const b=()=>$('cfg').querySelector('['+k+']');if(!b()){e.push('нет '+k);continue}const w=f();b().click();if(f()===w)e.push(k+' не переключает');b().click();if(f()!==w)e.push(k+' не вернулся')}}finally{[cfg.scQ,cfg.rbFlAl,sec]=o;$('cfg').hidden=true;save()}return !e.length||e.join(' | ')})()'''),
    ('Роботы: кнопка «без звука»', """(()=>{rbShow(true);const b=$('rbsnd');if(!b)return 'нет кнопки';cfg.rbSnd=true;cfg.rbVoice=true;b.click();const off=!cfg.rbSnd&&!cfg.rbVoice&&cfg.rbOn!==false;$('rbsnd').click();const on=cfg.rbSnd&&cfg.rbVoice;rbShow(false);return (off&&on)||('выкл '+off+', вкл '+on)})()"""),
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
    ('Простой вид: главный экран короткий, возврат кнопкой', """(async()=>{const s='SOLUSDT';for(const k of ['pd','lc','wh','imp'])ARC.unshift({t:Date.now(),k,s,txt:'тест +5%',dir:1});cfg.easy=false;easyApply();setView('sig');sgRender();
        const vis=k=>{const e=document.querySelector('#sgv .sgcol[data-col='+k+']');return !!e&&e.getClientRects().length>0},all0=vis('rb')&&vis('wh');document.querySelector('#sgv [data-easy]').click();await new Promise(r=>setTimeout(r,100));
        const ez=cfg.easy&&vis('run')&&!vis('rb')&&!vis('wh')&&/На что посмотреть/.test($('sgm').textContent)&&!!document.querySelector('#sgv .sgtc');document.querySelector('#sgv [data-easy]').click();await new Promise(r=>setTimeout(r,100));
        const back=!cfg.easy&&vis('rb')&&vis('wh');ARC.splice(0,4);setView('chart');return (all0&&ez&&back)||JSON.stringify({all0,ez,back})})()"""),
    ('Простой вид на телефоне прячет лишние разделы', "PHONE_EASY"),
    ('Журнал ошибок: код — да, сеть — нет', """(()=>{const m0=erq.m,q0=erq.q;erq.m=null;erq.q=null;for(let i=0;i<30;i++)try{null.x}catch(e){erq(e)}erq(new TypeError('Failed to fetch'));erq(new Error('HTTP 429'));erq(null);const L=erqTx();erq.m=m0;erq.q=q0;
        return (L.length===2&&/×20/.test(L.join())&&/×10/.test(L.join()))||JSON.stringify(L)})()"""),
    ('Список: нижние строки обновляются после прокрутки', """(()=>{const L=$('list');const s=vis[vis.length-1];D[s].p*=1.37;D[s].ch=(D[s].ch||0)+0.01;render();
        L.scrollTop=L.scrollHeight;L._st=L.scrollTop;render();const tr=RW[s],ok=tr&&tr.isConnected&&tr._h&&tr._h.includes(ghP?'':'');L.scrollTop=0;L._st=0;render();return ok||'после прокрутки строки нет'})()"""),
    ('Пыль китов не считается', """(()=>{const src=whPoll.toString();return src.includes('positionValue)<1e4')||'фильтр пыли пропал'})()"""),
    ('Одна ошибка не спамит', """(()=>{const T=$('toasts');T.innerHTML='';toast('Тест: биржа недоступна');T.innerHTML='';toast('Тест: биржа недоступна');return T.children.length===0||'показалась повторно'})()"""),   # отдельный сценарий с мышью — ниже
    ('Чужой код не выполняется, даже если попал на страницу', """(async()=>{window._evil=1;window.pwn=[];const d=document.createElement('div');document.body.appendChild(d);
      d.innerHTML='<img src="data:," onerror="pwn.push(1)"><svg onload="pwn.push(2)"></svg><a href="javascript:pwn.push(3)">x</a><iframe srcdoc="<script>parent.pwn.push(4)</'+'script>"></iframe>';d.querySelector('a').click();
      for(const f of [s=>s.textContent='pwn.push(5)',s=>s.src='data:text/javascript,pwn.push(6)']){const s=document.createElement('script');f(s);d.appendChild(s)}
      setTimeout(()=>{try{(0,eval)('pwn.push(7)')}catch(e){}},0);await new Promise(r=>setTimeout(r,700));d.remove();const o=pwn;window._evil=0;return o.length===0||'выполнилось: '+o.join(',')})()"""),
    ('Файл и ссылка с настройками: без ключей наружу, чужое не подменяет вход и не меняет ничего без согласия', """(async()=>{const c0=JSON.stringify(cfg),ap=window.bakApply,cf=window.confirm,e=[];Object.assign(cfg,{auth:{id:7,hash:'мой'},bk:'МОЙКЛЮЧ',bs:'МОЙСЕКРЕТ',tgT:'МОЙТОКЕН',esKey:'МОЙES'});
        const out=JSON.stringify(bakObj());if(/МОЙКЛЮЧ|МОЙСЕКРЕТ|МОЙТОКЕН|МОЙES|"hash/.test(out))e.push('в файле остались ключи');
        const evil={app:'mamkupiscreener',ls:{cfg:JSON.stringify({auth:{id:666,hash:'чужой'},user:{id:666},bk:'ЧУЖОЙ',tgT:'ЧУЖОЙ',cols:'x',tabs:['sig'],fsets:[{n:'<img src=x onerror=alert(1)>',v:'"'}]}),fav:JSON.stringify({a:1}),bgimg:'https://evil.example/x.png',arc:JSON.stringify([{txt:'<b>1</b>'}]),evil:'1'}};
        const P=bakPick(evil),c=JSON.parse(P.cfg);if(c.auth.id!==7||c.bk!=='МОЙКЛЮЧ'||c.tgT!=='МОЙТОКЕН'||c.user&&c.user.id===666)e.push('подменён вход или ключ');if(/[<>]/.test(P.cfg+P.arc)||P.fav||P.bgimg||P.evil)e.push('прошло лишнее: '+Object.keys(P));
        if(!bakPick({app:'mamkupiscreener',ls:{cfg:'{}',bgimg:'data:image/jpeg;base64,/9j/4AAQ+/='}}).bgimg)e.push('настоящий фон не принят');for(const x of [null,{},{app:'mamkupiscreener',ls:{cfg:'[]'}},{app:'mamkupiscreener',ls:{cfg:'{'}}]){let ok=0;try{bakPick(x)}catch(_){ok=1}if(!ok)e.push('принят мусор '+JSON.stringify(x))}
        const f=cfgFit({cols:'x',tabs:{},lv:[],al:null,vol:.3,ff:'inter',rbT:['buyer']});if(Object.keys(f).join()!=='vol,ff,rbT')e.push('битые настройки: '+Object.keys(f));
        let n=0,ask='';window.bakApply=()=>{n++};const z=await b64z(JSON.stringify(evil));for(const yes of [false,true]){window.confirm=t=>{ask=t;return yes};history.replaceState(null,'','#bak='+z);await bakHash();if(n!==(yes?1:0))e.push(yes?'согласие не сработало':'сменилось без согласия')}if(!/Если ссылку вам прислали/.test(ask)||location.hash)e.push('вопрос или адрес');
        window.bakApply=ap;window.confirm=cf;history.replaceState(null,'','#%E0%A4%A');let h;try{h=hashSym()}catch(x){e.push('кривой адрес роняет запуск')}history.replaceState(null,'',location.pathname);const old=JSON.parse(c0);for(const k in cfg)if(!(k in old))delete cfg[k];Object.assign(cfg,old);save();return !e.length||e.join('; ')})()"""),
    ('Чужая ссылка не входит под чужим аккаунтом', """(()=>{const u0=JSON.stringify([cfg.user,cfg.auth]),h=btoa(JSON.stringify({id:666,first_name:'X',auth_date:1,hash:'a'}));localStorage.removeItem('lgT');history.replaceState(null,'','#tgAuthResult='+h);
      const f=window.onTelegramAuth;let got=0;window.onTelegramAuth=()=>{got++};const a=tgReturn();const n1=got;localStorage.setItem('lgT',Date.now());history.replaceState(null,'','#tgAuthResult='+h);const b=tgReturn();window.onTelegramAuth=f;$('login').hidden=true;$('lgmsg').textContent='';
      return (a===false&&n1===0&&b===true&&got===1&&JSON.stringify([cfg.user,cfg.auth])===u0&&!location.hash&&!localStorage.getItem('lgT'))||JSON.stringify([a,n1,b,got,location.hash])})()"""),
    ('Профиль меняет только окно игры', """(async()=>{const g0=JSON.stringify(cfg.gf||null);window.postMessage({mk:'gf',gf:[101,102,103]},'*');await new Promise(r=>setTimeout(r,150));return JSON.stringify(cfg.gf||null)===g0||'рамки подменились'})()"""),
    ('Магнит: проверка запускается сама', """(async()=>{const f=mgCheck;let n=0;window.mgCheck=()=>{n++};await new Promise(r=>setTimeout(r,2700));window.mgCheck=f;return n>0||'за 2.7 с ни разу не запустилась'})()"""),
    ('Живые свечи: не теряются при догрузке истории, пропуск докачивается, опоздавшая не роняет график', """(async()=>{setView('chart');const w=ms=>new Promise(r=>setTimeout(r,ms)),W0=window.WebSocket,F0=window.fetch,k0=kw,key=sel+tf,st=TSEC[tf]*1000,e=[];await getK(sel,tf);const c=KC.get(key),keep=c.k.slice();drawK(sel,c.k,true);
        const cd=t=>[t,'100','101','99','100','5',0,'500',9,'2','250','0'];let end=0;if(k0)k0.onclose=null;window.WebSocket=function(){this.send=()=>{};this.close=()=>{};this.readyState=1};
        window.fetch=(u,o)=>{u=String(u);if(u.includes('klines')&&u.includes('endTime=')){const z=+/endTime=(\\d+)/.exec(u)[1]+1;return Promise.resolve(new Response(JSON.stringify([...Array(50)].map((_,i)=>cd(z-(50-i)*st)))))}if(u.includes('/fapi/v1/klines')&&u.includes('symbol='+sel+'&interval='+tf+'&')&&end)return Promise.resolve(new Response(JSON.stringify([...Array(300)].map((_,i)=>cd(end-(299-i)*st)))));return F0(u,o)};
        try{kSock();const s=kw,T0=(lastT+off())*1000,go=t=>s.onmessage({data:JSON.stringify({e:'kline',s:sel,E:Date.now(),k:{t,i:tf,o:'100',h:'101',l:'99',c:'100',v:'5',q:'500',Q:'250',x:false}})}),L=()=>{const d=cs.data();return (d[d.length-1].time+off())*1000};
        go(T0+st);go(T0+2*st);if(L()!==T0+2*st)e.push('живая свеча не нарисована');delete kEnd[key];kMoreBusy=0;await kMore();if(L()!==T0+2*st)e.push('после догрузки истории пропало свечей: '+(T0+2*st-L())/st);
        try{go(T0+st)}catch(x){e.push('опоздавшая свеча: '+x.message)}if(L()!==T0+2*st)e.push('опоздавшая свеча сдвинула график');
        end=T0+12*st;kcT=0;go(end);await w(150);go(end);const d=cs.data();let g=0;for(let i=1;i<d.length;i++)g+=(d[i].time-d[i-1].time)/TSEC[tf]-1;if(g)e.push('дыра на графике: '+g+' свечей');if(L()!==end)e.push('последняя свеча не та')}
        finally{window.WebSocket=W0;window.fetch=F0;kMoreBusy=0;kSock.n=0;kw=null;KC.set(key,{k:keep,at:Date.now()});drawK(sel,keep,true);if(k0)try{k0.close()}catch(x){}kSock()}return e.length?e.join(' · '):true})()"""),
    ('Архив: у каждого вида алерта есть имя, и арбитраж его не ломает', """(async()=>{const T=[...document.scripts].map(x=>x.textContent).join('\\n'),K=[...new Set([...T.matchAll(/\\barch\\((['"])(\\w+)\\1/g)].map(m=>m[2]))],no=K.filter(k=>!ARK[k]),A0=ARC.slice(),e=[];if(K.length<10)e.push('видов найдено '+K.length);if(no.length)e.push('без имени: '+no);
        ARC.length=0;try{arch('arb','BTCUSDT','⇄ Арбитраж BTC 2% чистыми');arShow(true);await new Promise(r=>setTimeout(r,300));if(!/2% чистыми/.test($('arv').textContent))e.push('в архиве нет строки')}catch(x){e.push(x.message)}finally{arShow(false);ARC.length=0;ARC.push(...A0);}return e.length?e.join(' · '):true})()"""),
    ('Ценовой алерт: уровень прошли, пока скринер был закрыт, — сообщаем при открытии', """(()=>{const s='ETHUSDT',d=D[s],p=d.p,al0=cfg.al,o=toast,L=[],R=[],tg=cfg.tgAl;window.toast=t=>{L.push(t)};cfg.tgAl=false;
        const run=(dir,lv,first)=>{L.length=0;cfg.al=[{s,p:lv,dir}];delete d.p;upd({s,P:'1',q:'1e9',n:1000,c:''+first});return [cfg.al.length,L.length,/закрыт/.test(L[0]||'')]};
        try{R.push(run('up',p*1.01,p*1.03),run('dn',p*.99,p*.97),run('up',p*1.01,p),run('dn',p*.99,p));L.length=0;upd({s,P:'1',q:'1e9',n:1000,c:''+p*.985});R.push([cfg.al.length,L.length,/закрыт/.test(L[0]||'')])}finally{window.toast=o;cfg.al=al0;cfg.tgAl=tg;upd({s,P:'1',q:'1e9',n:1000,c:''+p});save()}
        const w='[[0,1,true],[0,1,true],[1,0,false],[1,0,false],[0,1,false]]';return JSON.stringify(R)===w||JSON.stringify(R)})()"""),
    ('Ценовой алерт в двух окнах: в Telegram один раз, снятый в одном — снят и в другом', """(()=>{const a0=cfg.al,k='T'+Date.now(),a=alFirst(k),b=alFirst(k);cfg.al=[{s:sel,p:1,dir:'dn'}];dispatchEvent(new StorageEvent('storage',{key:'cfg',newValue:JSON.stringify({al:[]})}));const n=cfg.al.length;cfg.al=a0;lines();localStorage.removeItem('alx');return (a&&!b&&n===0)||JSON.stringify({a,b,n})})()"""),
    ('Выключенный вид алерта молчит сразу: ни всплывашки, ни звука', """(async()=>{const L=[],o=[sfx,say,speak],lg=n=>x=>{if(!weakNow())L.push(n)},s='XRPUSDT',d=D[s],keep={m:cfg.alMute,b:cfg.btcF,t:cfg.iToast,i:cfg.iSnd,n:cfg.snd,q:cfg.scQ,g:cfg.tgSc,a:cfg.pmAl,w:cfg.pmWho,p:cfg.pmTg},A0=ARC.slice(),R={},w=ms=>new Promise(r=>setTimeout(r,ms));window.sfx=lg('sfx');window.say=lg('say');window.speak=lg('speak');Object.assign(cfg,{btcF:'off',iToast:true,iSnd:true,snd:true,scQ:0,tgSc:false,pmAl:50,pmWho:false,pmTg:false});
        try{for(const m of [0,1]){cfg.alMute=m?{pd:1,imp:1}:{};for(const f of ['imp','pm']){await w(800);MUTE_S=null;weakT=0;L.length=0;$('ctoasts').innerHTML='';if(f==='imp')fireImp2(d,1,12,true,'XRP','🔥 Памп XRP +12%',{m:{sc:4}});else{delete PMAL[s];pmAlert({s,st:'run',sc:99,c15:9,rv:5,buy:70,oi:3,smooth:1},d)}await w(60);R[f+m]=[$('ctoasts').children.length>0,L.length>0]}}}
        finally{[window.sfx,window.say,window.speak]=o;cfg.alMute=keep.m;cfg.btcF=keep.b;cfg.iToast=keep.t;cfg.iSnd=keep.i;cfg.snd=keep.n;cfg.scQ=keep.q;cfg.tgSc=keep.g;cfg.pmAl=keep.a;cfg.pmWho=keep.w;cfg.pmTg=keep.p;MUTE_S=null;weakT=0;$('ctoasts').innerHTML='';ARC.length=0;ARC.push(...A0);delete PMAL[s]}
        const ok=JSON.stringify(R)===JSON.stringify({imp0:[true,true],pm0:[true,true],imp1:[false,false],pm1:[false,false]});return ok||JSON.stringify(R)})()"""),
    ('Листинг звенит один раз, даже если память браузера заполнена', """(async()=>{const F0=window.fetch,S0=Storage.prototype.setItem,o=lstAlert,l0=localStorage.getItem('lsts'),m0=LSM.a,on=cfg.lstOn,ld=mkLead;let n=0;window.lstAlert=()=>{n++};cfg.lstOn=true;mkLead=true;LSM.a={};localStorage.setItem('lsts',JSON.stringify({old:Date.now()}));
        Storage.prototype.setItem=function(k,v){if(k==='lsts')throw new DOMException('quota','QuotaExceededError');return S0.call(this,k,v)};window.fetch=(u,x)=>String(u).includes('/lst')?Promise.resolve(new Response(JSON.stringify({items:[{id:'x1',ex:'Binance',kind:'new',coins:['ABC'],title:'ABC',t:Date.now()-6e4}]}))):F0(u,x);
        try{for(let i=0;i<4;i++)await lstPoll()}finally{Storage.prototype.setItem=S0;window.fetch=F0;window.lstAlert=o;LSM.a=m0;cfg.lstOn=on;mkLead=ld;l0?localStorage.setItem('lsts',l0):localStorage.removeItem('lsts')}return n===1||'алертов: '+n})()"""),
    ('Испорченная память браузера: скринер всё равно открывается', broken_store),
    ('Перенос настроек текстом: без входа, токена и ключей бирж, чужой вход не подставить', """(()=>{const K=['auth','user','tgT','bk','bs','esKey'],o={};K.forEach(k=>o[k]=cfg[k]);const e=[],fs=cfg.fs,fv=fav;try{Object.assign(cfg,{auth:{id:7,hash:'СЕКРЕТ1'},tgT:'СЕКРЕТ2',bk:'СЕКРЕТ3',bs:'СЕКРЕТ4',esKey:'СЕКРЕТ5'});openCfg('main');let t=$('io');if(!t)return 'поля переноса нет';if(/СЕКРЕТ/.test(t.value))e.push('в тексте секреты: '+t.value.match(/СЕКРЕТ./g));const x=JSON.parse(t.value);if(x.cfg.fs!==fs)e.push('настройки не выгрузились');cfg.auth={id:1,hash:'мой'};t.value=JSON.stringify({cfg:{auth:{id:7,hash:'чужой'},bk:'чужой',fs:15,oh:[],gs:'x'},fav:['SOLUSDT',5]});document.querySelector('#cfg [data-imp]').click();if(cfg.auth.id!==1||cfg.bk==='чужой')e.push('чужой вход принят');if(cfg.fs!==15)e.push('настройка не загрузилась');if(cfg.gs==='x'||Array.isArray(cfg.oh))e.push('мусор принят');if(fav.join()!=='SOLUSDT')e.push('избранное '+fav)}finally{fav=fv;cfg.fs=fs;closeCfg();save();K.forEach(k=>{if(o[k]===undefined)delete cfg[k];else cfg[k]=o[k]})}return !e.length||e.join(' | ')})()"""),
    ('Роботы: одна незнакомая монета не глушит биржу (Bybit, Gate — подписка по одной, Hyperliquid — только свои)', """(async()=>{const W0=window.WebSocket,S0=rbSyms,on=cfg.rbOn,ex=cfg.rbEx,mk=cfg.rbMkt,keep=Object.assign({},rbWs),L=[],e=[],g0=Object.assign({},gtCt),h0=[...hlSy];window.WebSocket=function(u){this.u=u;this.tx=[];this.send=x=>this.tx.push(JSON.parse(x));this.close=()=>{};this.readyState=1;L.push(this)};
        try{for(const k in rbWs)delete rbWs[k];cfg.rbOn=true;rbSyms=['SOLUSDT','NOSUCHUSDT','1000SHIBUSDT'];gtCt.SOL_USDT=1;gtCt.SHIB_USDT=10;gtCt.NOSUCH_USDT=1;hlSy.clear();hlSy.add('SOL');hlSy.add('kSHIB');rbByb();await rbGat();await rbHl();rbSpot('byb');rbSpot('gat');rbBgt();L.forEach(w=>w.onopen&&w.onopen());
          const by=u=>(L.find(w=>w.u.includes(u))||{tx:[]}).tx,coin=a=>new Set(a.map(x=>x.split('.').pop())).size;
          for(const u of ['bybit.com/v5/public/linear','bybit.com/v5/public/spot']){const t=by(u);if(t.length!==3||t.some(m=>coin(m.args)!==1))e.push('Bybit пачкой '+u+' '+JSON.stringify(t.map(m=>m.args)))}
          if(!by('v5/public/linear').some(m=>m.args[0]==='publicTrade.SHIB1000USDT'))e.push('SHIB на Bybit — SHIB1000');
          for(const [u,c] of [['fx-ws.gateio','futures.trades'],['api.gateio.ws/ws','spot.trades']]){const t=by(u).filter(m=>m.channel===c);if(t.length!==3||t.some(m=>m.payload.length!==1))e.push('Gate пачкой '+JSON.stringify(t.map(m=>m.payload)))}
          const h=by('hyperliquid').map(m=>m.subscription.coin);if([...new Set(h)].join()!=='SOL,kSHIB')e.push('Hyperliquid '+h);if(!by('bitget').some(m=>m.args.some(a=>a.instId==='SHIBUSDT')))e.push('SHIB на Bitget');
          const w1=rbWs.byb;rbByb();if(rbWs.byb===w1||w1.onmessage)e.push('старый поток Bybit остался — сделки удвоятся')}
        finally{window.WebSocket=W0;for(const k in rbWs){clearInterval(rbWs[k]._pi);delete rbWs[k]}Object.assign(rbWs,keep);rbSyms=S0;cfg.rbOn=on;for(const k in gtCt)delete gtCt[k];Object.assign(gtCt,g0);hlSy.clear();h0.forEach(x=>hlSy.add(x))}return !e.length||e.join(' | ')})()"""),
    ('Маркетмейкер: та же заявка перебивает цену с двух сторон — это не робот', """(()=>{const s='SOLUSDT',k='byb|'+s,b0=rbBk[k],now=Date.now(),mk=(q,side)=>{const U=upNew(),u={i:1,side,q,p:101,n:3,t:now};upAdd(U.p,101,u);upAdd(U.q,side+upQ(q),u);return U};try{rbBk[k]={up:mk(500,'SELL'),mv:{}};const a=rbIsMM({ex:'byb',s,type:'uptick',side:'BUY',q:510});rbBk[k]={up:mk(500,'BUY'),mv:{}};const b=rbIsMM({ex:'byb',s,type:'uptick',side:'BUY',q:510});rbBk[k]={up:mk(5000,'SELL'),mv:{}};const c=rbIsMM({ex:'byb',s,type:'uptick',side:'BUY',q:510});return (a&&!b&&!c)||JSON.stringify([a,b,c])}finally{if(b0)rbBk[k]=b0;else delete rbBk[k]}})()"""),
    ('Арбитраж: период фандинга у каждой биржи свой, PEPE и SHIB сведены к имени Binance', """(async()=>{const j0=window.jx,s='1000PEPEUSDT',d0=D[s],M0=Object.assign({},ABM),D0=Object.assign({},ABD),n=Date.now(),e=[];D[s]={s,p:.004,vol:9e8,n:1e6,ch:1,h:[]};for(const k in ABM)delete ABM[k];
        const R={'contract/funding_rate':{data:[{symbol:'SOL_USDT',collectCycle:1,nextSettleTime:n-6e5}]},'contract/ticker':{data:[{symbol:'SOL_USDT',bid1:100,ask1:100.1,lastPrice:100,fundingRate:-.0014,amount24:1e7},{symbol:'XRP_USDT',bid1:100,ask1:100.1,lastPrice:100,fundingRate:-.0014,amount24:1e7},{symbol:'PEPE_USDT',bid1:.00000401,ask1:.00000402,lastPrice:.00000401,fundingRate:0,amount24:1e7}]},'funding-rate?instId=ANY':{data:[{instId:'SOL-USDT-SWAP',fundingRate:'0.0002',fundingTime:''+(n+36e5),nextFundingTime:''+(n+5*36e5)}]},'tickers?instType=SWAP':{data:[{instId:'SOL-USDT-SWAP',bidPx:'100',askPx:'100.1',last:'100',volCcy24h:'1e5'}]},'depth/PEPE':{data:{bids:[[.00000401,5000]],asks:[[.00000402,7000]]}}};
        window.jx=async u=>{for(const k in R)if(u.includes(k))return JSON.parse(JSON.stringify(R[k]));throw new Error('нет '+u)};const mc=Object.assign({},mxCt);
        try{const m=await abFetch('mexc'),o=await abFetch('okx'),a=m.get('SOLUSDT'),x=m.get('XRPUSDT'),p=m.get(s),k=o.get('SOLUSDT');if(!a||a.iv!==1||Math.abs(a.fr+.14)>1e-9||!(a.nf>n&&a.nf-n<=36e5))e.push('MEXC '+JSON.stringify(a));if(!x||x.fr!=null)e.push('период неизвестен, а фандинг показан');
          if(!k||k.iv!==4||Math.abs(k.fr-.02)>1e-9)e.push('OKX '+JSON.stringify(k));if(!p||Math.abs(p.b-.00401)>1e-9||p.raw!=='PEPE_USDT')e.push('PEPE '+JSON.stringify(p));
          ABD.mexc={m,t:n,err:''};abQ('mexc','PEPE_USDT',.00000405,.00000406);if(Math.abs(m.get(s).b-.00405)>1e-9)e.push('живая цена PEPE '+m.get(s).b);mxCt.PEPE_USDT=1000;for(const q in ABB)delete ABB[q];const b=await abBook('mexc','PEPE_USDT');if(Math.abs(b.B[0][0]-.00401)>1e-9||b.B[0][1]!==5000)e.push('стакан PEPE '+b.B[0])}
        finally{window.jx=j0;for(const k in mxCt)delete mxCt[k];Object.assign(mxCt,mc);for(const k in ABM)delete ABM[k];Object.assign(ABM,M0);for(const k in ABD)delete ABD[k];Object.assign(ABD,D0);for(const k in ABB)delete ABB[k];if(d0)D[s]=d0;else delete D[s]}return !e.length||e.join(' | ')})()"""),
    ('ОИ у 1000PEPE: на OKX и Gate контракт без «1000», число сведено к графику', """(async()=>{const j0=window.jx,s='1000PEPEUSDT',o0=Object.assign({},okCt),U=[],T=Date.now(),e=[];for(const k in OIN)delete OIN[k];okCt['PEPE-USDT-SWAP']=1;okCt['SOL-USDT-SWAP']=1;
        window.jx=async u=>{U.push(u);if(u.includes('PEPE-USDT-SWAP')||u.includes('SOL-USDT-SWAP'))return {data:Array.from({length:20},(_,i)=>[T-i*3e5,'1',''+5e6])};if(u.includes('symbol=PEPEUSDT')&&u.includes('api-futures'))return {};if(u.includes('contract_code=PEPE-USDT'))return {data:{tick:[{ts:T-3e5,volume:7e6},{ts:T,volume:8e6}]}};if(u.includes('contract_code='))return {data:null};throw new Error('HTTP 404')};
        try{const a=await oiGet('okx',s),b=await oiGet('okx','SOLUSDT'),n=U.length,h=await oiGet('htx',s),m=U.length;await oiGet('htx',s);if(a[a.length-1][1]!==5000||a.hist!==true)e.push('PEPE '+a[a.length-1]);if(b[b.length-1][1]!==5e6)e.push('SOL '+b[b.length-1]);if(U.some(u=>u.includes('1000PEPE-USDT-SWAP')))e.push('спросили несуществующий контракт');if(h[1][1]!==8000||m-n!==2||U.length-m!==1)e.push('HTX '+JSON.stringify([h,m-n,U.length-m]))}
        finally{window.jx=j0;for(const k in okCt)delete okCt[k];Object.assign(okCt,o0);for(const k in OIN)delete OIN[k]}return !e.length||e.join(' | ')})()"""),
    ('Роботы на 1000PEPE: цена с других бирж приведена к графику', """(()=>{const s='1000PEPEUSDT',d0=D[s],k='okx|'+s,now=Date.now();D[s]={s,p:.0123,vol:9e8,n:1e6,ch:1,h:[]};try{rbTrade('okx',s,'BUY',.0000123,3e8,now);rbBook('okx',s,[[.0000122,1e9]],[[.0000124,1e9]]);rbTrade('byb',s,'BUY',.0123,3e5,now);
        const t=rbTr[k],b=rbBk[k],y=rbTr['byb|'+s],txt=JSON.stringify([t,b,y]);return (rbMul(s,.0000123)===1000&&rbMul(s,.0123)===1&&rbMul('BTCUSDT',D.BTCUSDT.p)===1&&rbMul('BTCUSDT',D.BTCUSDT.p/20)===0&&t.cur.q===3e5&&Math.abs(t.cur.pq/t.cur.q-.0123)<1e-9&&/0\\.0122\\b/.test(JSON.stringify(b))&&!/0\\.0000123|1\\.23e-/.test(txt))||txt.slice(0,300)}
        finally{for(const q of [k,'byb|'+s]){delete rbTr[q];delete rbBk[q]}if(d0)D[s]=d0;else delete D[s];for(const [q,r] of RB)if(r.s===s)RB.delete(q)}})()"""),
    ('Аптики: Binance и Aster передают встречную цену', """(async()=>{const W0=window.WebSocket,o=rbUpt,keep=Object.assign({},rbWs),S0=rbSyms,s='XRPUSDT',L=[],bk={};window.WebSocket=function(){this.send=()=>{};this.close=()=>{};this.readyState=1};window.rbUpt=(...a)=>{L.push([a[0],a[3],a[4],a[6]])};
        try{rbSyms=[s];for(const x of ['bin','ast']){bk[x]=rbBk[x+'|'+s];rbBk[x+'|'+s]={up:upNew()}}rbBin();await rbAst();for(const n of ['bind','astd']){const w=rbWs[n];if(!w)return 'нет потока '+n;w.onmessage({data:JSON.stringify({stream:s.toLowerCase()+'@bookTicker',data:{e:'bookTicker',s,b:'1.1',B:'5',a:'1.2',A:'6'}})})}}
        finally{window.WebSocket=W0;window.rbUpt=o;rbSyms=S0;for(const n of ['bint','bind','astt','astd']){const w=rbWs[n];if(w)clearInterval(w._pi);if(keep[n])rbWs[n]=keep[n];else delete rbWs[n]}for(const x in bk)if(bk[x])rbBk[x+'|'+s]=bk[x];else delete rbBk[x+'|'+s]}
        const w=JSON.stringify([['bin','BUY',1.1,1.2],['bin','SELL',1.2,1.1],['ast','BUY',1.1,1.2],['ast','SELL',1.2,1.1]]);return JSON.stringify(L)===w||JSON.stringify(L)})()"""),
    ('Binance закрыл доступ на время: цены продолжают идти с Bybit', """(async()=>{const f=window._of,b=byTk,t=byTkT;byTk=null;byTkT=0;window._of=async()=>new Response(JSON.stringify({retCode:0,result:{list:[{symbol:'SOLUSDT',lastPrice:'123.4',price24hPcnt:'0.01',turnover24h:'5'}]}}));let r;try{r=await byAlt('https://fapi.binance.com/fapi/v2/ticker/price')}finally{window._of=f;byTk=b;byTkT=t}return (Array.isArray(r)&&r[0].symbol==='SOLUSDT'&&r[0].price==='123.4')||JSON.stringify(r)})()"""),
    ('Арбитраж в фоновой вкладке: с оповещением опрашиваем, без него — нет', """(()=>{const o=abPoll,a=cfg.abAlP,l=abBgT;let n=0;window.abPoll=()=>{n++};Object.defineProperty(document,'hidden',{get:()=>true,configurable:true});try{cfg.abAlP=2;abBgT=0;abTick();abTick();const x=n;cfg.abAlP=0;abBgT=0;abTick();return (x===1&&n===1)||JSON.stringify([x,n])}finally{window.abPoll=o;cfg.abAlP=a;abBgT=l;delete document.hidden}})()"""),
    ('Настройки → Telegram открываются', """(()=>{try{sec='tg';cfgUI();return /Журнал доставки/.test(document.body.textContent)||'нет журнала'}catch(e){return e.message}})()"""),
]


async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(1)
    res = []; errs = []
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=NONET); pg = await b.new_page(viewport={'width': 1600, 'height': 900})
            pg.on('pageerror', lambda e: errs.append(str(e)))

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
            await pg.add_init_script(CSPW); await pg.add_init_script("localStorage.setItem('cfg',JSON.stringify({mvc:1,denOn:false,user:{id:1,name:'T'},tourDone:true,newsSeen:'9999',sgMig:1}))")
            await pg.goto(f'http://localhost:{PORT}/'); await pg.wait_for_timeout(4000)
            await pg.evaluate("document.querySelectorAll('#news').forEach(e=>e.remove())")
            # упавшую проверку повторяем один раз: случайный сбой от загрузки машины пройдёт, настоящая поломка упадёт снова
            async def run(js):
                if js is None:
                    r = await whale_tip(pg)
                elif js == 'PHONE_EASY':
                    await pg.set_viewport_size({'width': 390, 'height': 844})
                    r = await pg.evaluate("""(()=>{const see=v=>{const e=document.querySelector('#rail .rit[data-rv='+v+']');return !!e&&e.getClientRects().length>0};cfg.easy=true;easyApply();const a=['dmap','robots','arb','dos','chain'].filter(see),no=['sig','chart','archive'].filter(v=>!see(v)),ok=!no.length;cfg.easy=false;easyApply();return (!a.length&&ok&&see('robots'))||'видны: '+a.join()+' нет: '+no.join()+' роботы '+see('robots')})()""")
                    await pg.set_viewport_size({'width': 1600, 'height': 900})
                elif callable(js):
                    try: r = await js(pg)
                    except Exception as e: r = str(e).split('\n')[0]
                else:
                    try: r = await pg.evaluate(js)
                    except Exception as e: r = str(e).split('\n')[0]
                return r
            k, n = map(int, PART.split('/'))
            for name, js in CASES[len(CASES) * (k - 1) // n:len(CASES) * k // n]:
                r = await run(js)
                if r is not True:
                    first = str(r); await pg.wait_for_timeout(1500); r = await run(js)
                    if r is True: name += '  (со второго раза; сначала → ' + first[:200] + ')'
                res.append((name, r is True, '' if r is True else str(r)))
            await b.close()
    finally:
        srv.kill()
    bad = 0
    for n, ok, why in res:
        print(('  OK  ' if ok else ' FAIL ') + n + ('' if ok else '  → ' + why)); bad += not ok
    if errs:
        bad += 1; print(' FAIL ошибки JS на странице:'); [print('       ' + e[:200]) for e in errs[:10]]
    print('\nВсё зелёное' if not bad else f'\nСломано: {bad}')
    sys.exit(1 if bad else 0)


async def cut_comments():
    """Код скринера — длинные строки. Комментарий // посреди строки молча выключает всё, что после него.
    Так дважды ломались функции, а алерты «Магнит» 10 дней не запускались: запуск приклеился к комментарию."""
    import glob, re
    bad = []; n = 0
    for f in sorted(glob.glob(os.path.join(ROOT, 'src/js/*.js'))):
        for line in open(f, encoding='utf-8'):
            for m in re.finditer(r'(?<![:"\'\\/])//\s?[А-Яа-яЁё]', line):
                n += 1; rest = line[m.end():]
                if re.search(r'=>\s*\{|\}\s*\)\s*;|(setInterval|setTimeout|addEventListener|requestAnimationFrame)\s*\(|;\s*(const|let|if|for|function|return|[A-Za-z_$][\w$]*\()', rest):
                    bad.append(os.path.basename(f) + ': ' + line[max(0, m.start() - 40):m.start() + 60]); break
    if n < 100: return f'проверка ничего не видит: комментариев всего {n}'
    return True if not bad else 'отрезано: ' + ' || '.join(bad[:3])


async def drag_wheel(pg):
    """Настоящая мышь: тянем график и крутим колесо. Покадрово сверяем луч с местом, где нарисованы свечи; свеча под курсором должна остаться под ним."""
    try:
        await pg.evaluate("""(()=>{setView('chart');document.querySelectorAll('#news').forEach(e=>e.remove());$('ctoasts').innerHTML='';/* уведомление прошлого теста висит над графиком и ловит мышь */chart.timeScale().resetTimeScale();const T=Object.keys(bars).map(Number).sort((a,b)=>a-b),t=T[T.length-25];window._dw={r:cfg.rays[sel],pt:null,L:[],on:1};cfg.rays[sel]=[{t:t+off(),p:bars[t][3]}];
          _dw.pr={paneViews:()=>[{zOrder:()=>'bottom',renderer:()=>({draw:()=>{_dw.pt=chart.timeScale().timeToCoordinate(t)}})}],updateAllViews(){}};cs.attachPrimitive(_dw.pr);
          const ch=new MessageChannel();ch.port1.onmessage=()=>{if(!window._dw)return;const c=[...$('ov').querySelectorAll('circle')].filter(e=>e.getAttribute('r')==='3.5'&&e.getAttribute('fill')===cfg.col.lv).pop();if(c&&_dw.pt>0)_dw.L.push(Math.abs(c.getAttribute('cx')-_dw.pt))};(function f(){if(!window._dw||!_dw.on)return;ch.port2.postMessage(0);requestAnimationFrame(f)})()})()""")
        await pg.wait_for_timeout(400)
        b = await pg.evaluate("(()=>{const r=$('chart').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()"); x, y = b[0] + b[2] * .5, b[1] + b[3] * .4
        und = lambda q: pg.evaluate(f"chart.timeScale().coordinateToLogical({q}-$('chart').getBoundingClientRect().left)")
        await pg.mouse.move(x, y); await pg.mouse.down()
        for i in range(6): await pg.mouse.move(x - i * 5, y)
        await pg.wait_for_timeout(120); l0 = await und(x - 25)
        for i in range(40):
            await pg.mouse.move(x - 25 - i * 2, y)
            if i % 3 == 0: await pg.mouse.wheel(0, 160 if i < 26 else -160)
        await pg.wait_for_timeout(700); l1 = await und(x - 103); own = await pg.evaluate("chart.options().handleScroll.pressedMouseMove"); await pg.mouse.up(); await pg.wait_for_timeout(100)
        back = await pg.evaluate("chart.options().handleScroll.pressedMouseMove"); await pg.mouse.move(x, y); await pg.mouse.down()
        for i in range(1, 4): await pg.mouse.move(x + i * 6, y)
        await pg.wait_for_timeout(120); l2 = await und(x + 18)
        for i in range(4, 12): await pg.mouse.move(x + i * 6, y)
        await pg.wait_for_timeout(150); l3 = await und(x + 66); await pg.mouse.up()
        loops = await pg.evaluate("(async()=>{const f0=ovDraw;let n=0,fr=0;for(let i=0;i<5;i++)draw();ovDraw=()=>{n++;f0()};for(;fr<20;fr++)await new Promise(r=>requestAnimationFrame(r));ovDraw=f0;return n})()")
        d = await pg.evaluate("(()=>{_dw.on=0;cs.detachPrimitive(_dw.pr);if(_dw.r)cfg.rays[sel]=_dw.r;else delete cfg.rays[sel];chart.timeScale().resetTimeScale();const L=_dw.L;delete window._dw;return [L.length,L.filter(v=>v>2).length,Math.max(0,...L)]})()")
        await pg.mouse.move(5, 5)
        ok = d[0] > 15 and d[1] == 0 and abs(l1 - l0) <= 1.5 and own is False and back is True and abs(l3 - l2) <= 1.5 and loops <= 24
        return True if ok else f'кадров {d[0]}, мимо {d[1]}, худшее {d[2]:.0f}px; свеча под курсором {l0}→{l1}, после отпускания {l2}→{l3}; сами {own}, вернули {back}; рисований за 20 кадров {loops}'
    except Exception as e:
        return str(e).split('\n')[0]


async def mouse_ruler(pg):
    """Настоящая мышь. Линейка тянется, пока держат кнопку, и исчезает, когда отпустили; график под ней не двигается, случайный щелчок колёсика масштаб не меняет."""
    bad = []
    try:
        await pg.evaluate("""(async()=>{setView('chart');document.querySelectorAll('#news').forEach(e=>e.remove());$('ctoasts').innerHTML='';chart.timeScale().resetTimeScale();
            window._mr={hk:cfg.hk.ruler,m:cfg.rulM,oi:cfg.oi,moi:cfg.moi,ex:cfg.ex,F:window.fetch,K:abK,lv:JSON.stringify(cfg.lv[sel]||null)};cfg.hk.ruler='Shift';cfg.rulM='drag';
            const T=Math.floor(Date.now()/3e5)*3e5;window.fetch=async(u,o)=>String(u).includes('openInterestHist')?new Response(JSON.stringify(Array.from({length:300},(_,i)=>({timestamp:T-(299-i)*3e5,sumOpenInterest:String(1e6+i*1e3),sumOpenInterestValue:'1'})))):_mr.F(u,o);
            cfg.oi=true;cfg.moi=false;cfg.ex=['bin'];oiBuild(1);for(let i=0;i<30&&!Object.values(oc).some(o=>o.a&&o.a.length>50);i++)await new Promise(r=>setTimeout(r,100))})()""")
        await pg.wait_for_timeout(400)
        cdp = await pg.context.new_cdp_session(pg)
        box = lambda q: pg.evaluate(f"(()=>{{const e=document.querySelector('{q}');if(!e)return null;const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height]}})()")
        rng = lambda: pg.evaluate("(()=>{const r=chart.timeScale().getVisibleLogicalRange();return [r.from,r.to].map(v=>+v.toFixed(2)).join()})()")

        async def pull(x, y, btn, see, name, wheel=False):
            """зажать, повести, посмотреть линейку, отпустить, посмотреть, что её нет"""
            r0 = await rng(); await pg.mouse.move(x, y); await pg.wait_for_timeout(60); await pg.mouse.down(button=btn)
            for i in range(1, 7): await pg.mouse.move(x + i * 12, y - i * 5)
            if wheel:
                for dy in (120, -120, 120): await cdp.send('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': x + 72, 'y': y - 30, 'deltaX': 0, 'deltaY': dy, 'buttons': 4})
                await pg.wait_for_timeout(300)
            await pg.wait_for_timeout(100); on = await pg.evaluate(see); r1 = await rng(); await pg.mouse.up(button=btn); await pg.wait_for_timeout(100); off = await pg.evaluate(see)
            if not on: bad.append(name + ': линейки нет')
            if r1 != r0 or await rng() != r0: bad.append(name + f': график уехал {r0} → {r1}')
            return off
        M = "/свеч\\. ·/.test($('ov').innerHTML)"; free = "(()=>{const h=chart.options().handleScroll;return h===true||h.pressedMouseMove})()"
        b = await box('#chart'); x, y = b[0] + b[2] * .45, b[1] + b[3] * .4
        if await pull(x, y, 'middle', M, 'колёсико', True): bad.append('колёсико: линейка осталась')
        await pg.keyboard.down('Shift')
        if await pull(x, y, 'left', M, 'Shift + левая'): bad.append('Shift + левая: линейка осталась')
        await pg.keyboard.up('Shift'); await pg.evaluate("$('tools').querySelector('[data-tl=ruler]').click()")
        if await pull(x, y, 'left', M, 'кнопка слева'): bad.append('кнопка слева: линейка осталась')
        if await pg.evaluate("rulArm"): bad.append('кнопка слева не отжалась')
        await pg.evaluate("setTool('level')")   # выбран уровень: колёсико всё равно меряет, а уровень сам не ставится
        await pull(x, y, 'middle', M, 'колёсико при выбранном уровне')
        if not await pg.evaluate("tool==='level'&&JSON.stringify(cfg.lv[sel]||null)===_mr.lv"): bad.append('колёсико поставило уровень')
        await pg.evaluate("setTool(null);cfg.rulM='hold'")
        if await pull(x, y, 'middle', M, 'колёсико в режиме «Держать Shift»'): bad.append('держать Shift: линейка от колёсика осталась')
        await pg.evaluate("cfg.rulM='drag'"); await pg.mouse.move(x, y); await pg.mouse.down(button='middle'); await pg.mouse.move(x + 40, y - 20); await pg.wait_for_timeout(80)
        r = await pg.evaluate("(()=>{const a=!!rl;document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,buttons:0,clientX:400,clientY:300}));return [a,rl===null,%s]})()" % free)
        if r != [True, True, True]: bad.append(f'кнопку отпустили за окном: {r}')
        await pg.mouse.up(button='middle')
        o = await box('#oip .oc .oh')
        if not o: bad.append('нет окна ОИ')
        elif await pull(o[0] + o[2] * .4, o[1] + o[3] * .6, 'middle', "[...document.querySelectorAll('#oip .oov')].some(e=>/%/.test(e.innerHTML))", 'окно ОИ', True): bad.append('окно ОИ: линейка осталась')
        await pg.evaluate("""(async()=>{const T=Math.floor(Date.now()/6e4)*60,mk=k=>Array.from({length:300},(_,i)=>{const v=100*k+Math.sin(i/9);return {time:T-(299-i)*60,open:v,high:v+.3,low:v-.3,close:v+.1}});abK=async k=>mk(k==='bin'?1:1.01);setView('arb');
            await abCharts({s:sel,bu:{k:'bin',x:{raw:sel}},se:{k:'byb',x:{raw:sel}}})})()"""); await pg.wait_for_timeout(500)
        for i in (1, 3):
            a = await box(f'#abc{i}')
            if not a: bad.append('нет графиков арбитража'); break
            await pull(a[0] + a[2] * .4, a[1] + a[3] * .5, 'middle', f"/(%|спреда)/.test(($('abc{i}').querySelector('.abrul')||{{}}).innerHTML||'')", f'арбитраж, график {i}')
        # маленькие графики: окно робота и сделка призрака
        await pg.evaluate("""(()=>{abChartsClose();setView('chart');const G=document.createElement('div');G.id='zzr';G.style.cssText='position:fixed;left:300px;top:150px;width:420px;z-index:99999';document.body.appendChild(G);const c=rsNew(G);RSC=RSC.filter(x=>x!==c);_mr.rs=c;
            const T=Math.floor(Date.now()/6e4)*60;c.se.setData(Array.from({length:150},(_,i)=>{const v=100+Math.sin(i/9);return {time:T-(149-i)*60+(i===149?86400:0),open:v,high:v+.3,low:v-.3,close:v+.1}}))})()"""); await pg.wait_for_timeout(300)
        S = lambda q: f"/свеч\\. ·/.test((document.querySelector('{q} .abrul')||{{}}).innerHTML||'')"
        a = await box('#zzr .rsmh')
        # свечи минутные, а перед последней — пропуск в сутки: сколько свечей, столько и минут
        if await pull(a[0] + a[2] * .3, a[1] + a[3] * .6, 'middle', "(()=>{const m=/(\\d+) свеч\\. · (\\d+)м/.exec((document.querySelector('#zzr .abrul')||{}).innerHTML||'');return !!m&&+m[1]>0&&m[1]===m[2]})()", 'окно робота', True): bad.append('окно робота: линейка осталась')
        await pg.evaluate("""(async()=>{_mr.rs.ch.remove();$('zzr').remove();_mr.gt=[GTS.pump.pos.slice(),GTS.pump.hist.slice()];GTS.pump.pos=[];GTS.pump.hist=[];delete PMGT.LINKUSDT;/* на монету — одна сделка в полчаса, а её уже брал тест телефона */pmGt({s:'LINKUSDT',st:'run',sc:66,c15:3,rv:2.2},D.LINKUSDT);const d=D.LINKUSDT,p0=d.p;d.p=p0*.85;gtTick();d.p=p0;
            cfg.ghTab='gt';ghShow(true);gtOpenRow='pump';ghRender();document.querySelector('[data-gtj] [data-ghm]').click();for(let i=0;i<20&&!(ghLW&&ghLW.cs.data().length>5);i++)await new Promise(r=>setTimeout(r,100))})()"""); await pg.wait_for_timeout(300)
        a = await box('#ghm .ghlw')
        if not a: bad.append('нет графика сделки призрака')
        elif await pull(a[0] + a[2] * .4, a[1] + a[3] * .6, 'middle', S('#ghm'), 'сделка призрака', True): bad.append('сделка призрака: линейка осталась')
    except Exception as e:
        bad.append(str(e).split('\n')[0])
    try:
        await pg.keyboard.up('Shift'); await pg.evaluate("(()=>{const m=window._mr;if(!m)return;try{abChartsClose()}catch(e){}const z=$('zzr');if(z)z.remove();if(m.gt){try{ghMClose()}catch(e){}ghShow(false);GTS.pump.pos=m.gt[0];GTS.pump.hist=m.gt[1];delete PMGT.LINKUSDT}setView('chart');setTool(null);rulSet(false);window.fetch=m.F;abK=m.K;cfg.hk.ruler=m.hk;cfg.rulM=m.m;cfg.oi=m.oi;cfg.moi=m.moi;cfg.ex=m.ex;oiBuild(1);chart.timeScale().resetTimeScale();delete window._mr})()"); await pg.mouse.move(5, 5); await pg.wait_for_timeout(200)
    except Exception as e:
        bad.append('уборка: ' + str(e).split('\n')[0])
    return True if not bad else '; '.join(bad)


async def laptop_clip(pg):
    bad = []
    try:
        await pg.set_viewport_size({'width': 1024, 'height': 700})
        for v in ['sig', 'robots', 'dmap', 'arb', 'pump', 'dos', 'ghost', 'chain', 'archive']:
            await pg.evaluate(f"setView('{v}')"); await pg.wait_for_timeout(450)
            r = await pg.evaluate("""(()=>{const W=innerWidth,o=[];const sx=e=>{for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){const s=getComputedStyle(p);if(/(auto|scroll)/.test(s.overflowX)&&p.scrollWidth>p.clientWidth+1)return true}return false};
                document.querySelectorAll('#app *').forEach(e=>{if(e instanceof SVGElement||e.closest('#list'))return;if(e.children.length&&!/^(BUTTON|LABEL)$/.test(e.tagName))return;const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||s.position==='fixed')return;const r=e.getBoundingClientRect();if(!r.width||!r.height||r.top>innerHeight||r.bottom<0)return;if((r.right>W+2||r.left<-2)&&!sx(e))o.push((e.textContent||e.tagName).trim().slice(0,16))});return o.slice(0,4).join(' · ')})()""")
            if r: bad.append(v + ': ' + r)
        await pg.set_viewport_size({'width': 1600, 'height': 900}); await pg.evaluate("setView('chart')"); await pg.wait_for_timeout(400)
    except Exception as e:
        bad.append(str(e).split('\n')[0])
    return True if not bad else '; '.join(bad)


async def mobile_layout(pg):
    """На ширине телефона все скины: график и список на всю ширину, плавающие панели спрятаны, ничего не торчит вправо."""
    bad = []
    try:
        sk0 = await pg.evaluate("cfg.skin||'classic'")
        await pg.set_viewport_size({'width': 390, 'height': 844})
        for sk in ['classic', 'term', 'glass', 'min', 'feed', 'light']:
            await pg.evaluate(f"skinSet('{sk}');setView('chart')"); await pg.wait_for_timeout(350)
            r = await pg.evaluate("""(()=>{const g=id=>{const e=document.getElementById(id);return e?e.getBoundingClientRect():null};const cw=g('cw'),sd=g('side'),ch=g('chart'),o=[];
                if(!cw||cw.width<340)o.push('график '+(cw?Math.round(cw.width):0)+'px');if(!sd||sd.width<340||sd.top<cw.bottom-2)o.push('список '+(sd?Math.round(sd.width)+'px y'+Math.round(sd.top):'нет'));
                if(!ch||ch.width<320||ch.height<150)o.push('свечи '+(ch?Math.round(ch.width)+'x'+Math.round(ch.height):'нет'));
                for(const id of ['flw','sgst','vf']){const e=document.getElementById(id);if(e&&e.getClientRects().length)o.push(id+' виден')}
                {const T=document.getElementById('tools'),tr=T&&T.getBoundingClientRect(),n=T?[...T.querySelectorAll('button')].filter(b=>b.getClientRects().length).length:0;if(!T||!tr.width)o.push('нет инструментов');else if(tr.height>48||n>5||tr.left<ch.left-2||tr.right>ch.right+2||tr.top<cw.top)o.push('инструменты не компактные: '+n+' кнопок, '+Math.round(tr.width)+'x'+Math.round(tr.height))}
                if(document.documentElement.scrollWidth>innerWidth+1)o.push('страница шире экрана');
                const RL=document.getElementById('rail'),A=RL&&RL.querySelector('.rit.on[data-rv]:not(.rlogo)');if(!RL||getComputedStyle(RL).display==='none'||RL.getBoundingClientRect().bottom<innerHeight-2)o.push('нет нижней панели разделов');
                if(A){const r=A.getBoundingClientRect();if(r.left<0||r.right>innerWidth+1)o.push('открытый раздел за краем')}const CT=document.getElementById('ctoasts');if(CT&&getComputedStyle(CT).top!=='auto'&&parseFloat(getComputedStyle(CT).top)<innerHeight/2)o.push('всплывашки закрывают график');
                {const hb=document.getElementById('hlb');if(hb){hb.click();const hp=document.getElementById('hlp');if(hp&&!hp.hidden){const q=hp.getBoundingClientRect();if(q.left<0||q.right>innerWidth+1)o.push('«Здоровье» вылезает за край');hb.click();if(!hp.hidden)hp.hidden=true}}}
                const P=document.getElementById('layp');if(P){const was=P.hidden;P.hidden=false;const r=P.getBoundingClientRect(),e=document.elementFromPoint(innerWidth/2,Math.min(r.bottom,innerHeight)-12);if(r.bottom>innerHeight+1||r.left<0||r.right>innerWidth+1||!P.contains(e))o.push('«Слои» обрезаны');P.hidden=was}
                return o.join(', ')})()""")
            if r: bad.append(sk + ': ' + r)
        for v in ['robots', 'chain', 'sig']:
            await pg.evaluate(f"setView('{v}')"); await pg.wait_for_timeout(400)
            r = await pg.evaluate("""(()=>{const R=document.getElementById('rail'),q=R.getBoundingClientRect(),A=R.querySelector('.rit.on[data-rv]:not(.rlogo)'),o=[];if(getComputedStyle(R).display==='none'||q.bottom<innerHeight-2||q.height<40)o.push('нет нижней панели');
                if(!A)o.push('нет открытого раздела');else{const r=A.getBoundingClientRect();if(r.left<0||r.right>innerWidth+1)o.push('открытый раздел за краем')}const ap=document.getElementById('app').getBoundingClientRect();if(ap.bottom>q.top+2)o.push('панель закрывает экран');const sc=[...document.querySelectorAll('#sgv:not([hidden]) .sgcol')].filter(c=>c.getClientRects().length);if(sc.some(c=>c.getBoundingClientRect().width<300))o.push('колонки Ленты узкие');return o.join(', ')})()""")
            if r: bad.append(v + ': ' + r)
        for v in ['robots', 'dmap', 'chart', 'pump', 'arb']:
            await pg.evaluate(f"setView('{v}')"); await pg.wait_for_timeout(500)
            r = await pg.evaluate("""(()=>{const W=innerWidth,o=[];const sx=e=>{for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){const s=getComputedStyle(p);if(/(auto|scroll)/.test(s.overflowX)&&p.scrollWidth>p.clientWidth+1)return true}return false};
                document.querySelectorAll('#app *').forEach(e=>{if(e instanceof SVGElement)return;if(e.children.length&&!/^(BUTTON|LABEL)$/.test(e.tagName))return;const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||s.position==='fixed')return;const r=e.getBoundingClientRect();if(!r.width||!r.height||r.top>innerHeight||r.bottom<0)return;if((r.right>W+2||r.left<-2)&&!sx(e))o.push((e.textContent||e.tagName).trim().slice(0,16))});return o.slice(0,4).join(' · ')})()""")
            if r: bad.append(v + ': обрезано за краем — ' + r)
        await pg.evaluate("setView('chart')"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("""(()=>{const L=document.getElementById('login');const was=L.hidden;L.hidden=false;const e=document.elementFromPoint(innerWidth/2,innerHeight-20);const ok=L.contains(e);L.hidden=was;return ok?'':'нижняя панель поверх экрана входа'})()""")
        if r: bad.append(r)
        r = await pg.evaluate("""(async()=>{const P0=GTS.pump.pos.slice(),H0=GTS.pump.hist.slice();GTS.pump.pos=[];GTS.pump.hist=[];pmGt({s:'LINKUSDT',st:'run',sc:66,c15:3,rv:2.2},D.LINKUSDT);const d=D.LINKUSDT,p0=d.p;d.p=p0*.85;gtTick();d.p=p0;cfg.ghTab='gt';ghShow(true);gtOpenRow='pump';ghRender();
            const row=document.querySelector('[data-gtj] [data-ghm]');if(!row)return 'нет строки дневника';row.click();await new Promise(r=>setTimeout(r,900));const o=[];document.querySelectorAll('#ghm .ghmh button').forEach(b=>{const r=b.getBoundingClientRect();if(r.right>innerWidth+1||r.left<-1)o.push(b.textContent.trim().slice(0,12))});
            try{ghMClose()}catch(e){}ghShow(false);GTS.pump.pos=P0;GTS.pump.hist=H0;return o.length?'сделка призрака: кнопки за краем '+o.join(' · '):''})()""")
        if r: bad.append(r)
        r = await pg.evaluate("""(async()=>{const b=document.querySelector('#rail [data-rv=me]');if(!b)return 'нет кнопки профиля';b.click();await new Promise(r=>setTimeout(r,500));const W=innerWidth,o=[];document.querySelectorAll('#prof *').forEach(e=>{if(e.children.length&&e.tagName!=='BUTTON')return;const r=e.getBoundingClientRect();if(!r.width||r.top>innerHeight)return;let sx=false;for(let p=e.parentElement;p&&p.id!=='prof';p=p.parentElement){const s=getComputedStyle(p);if(/(auto|scroll)/.test(s.overflowX)&&p.scrollWidth>p.clientWidth+1){sx=true;break}}if((r.right>W+1||r.left<-1)&&!sx)o.push((e.textContent||e.tagName).trim().slice(0,14))});
            const P=document.getElementById('prof');if(P)P.hidden=true;cfg.pfOpen=false;return o.length?'профиль: обрезано '+o.slice(0,3).join(' · '):''})()""")
        if r: bad.append(r)
        r = await pg.evaluate("""(async()=>{const td=cfg.tourDone;tourStart();await new Promise(r=>setTimeout(r,300));const o=[];let n=0;for(let i=0;i<40;i++){const c=document.querySelector('#tour .tcard'),q=c.getBoundingClientRect();if(q.left<0||q.right>innerWidth+1)o.push('карточка обучения вылезает');n++;
            c.querySelector('[data-tr=next]').click();await new Promise(r=>setTimeout(r,60));if(document.getElementById('tour').hidden)break}if(!document.getElementById('tour').hidden)o.push('обучение не закончилось');if(document.body.classList.contains('touring'))o.push('класс touring остался');if(n<5)o.push('шагов '+n);cfg.tourDone=td;save();return [...new Set(o)].join(', ')})()""")
        if r: bad.append('обучение на телефоне: ' + r)
        r = await pg.evaluate("""(()=>{openCfg();sec='ca';cfgUI();const N=document.getElementById('nv'),C=document.getElementById('ct'),A=N.querySelector('a.on'),nr=N.getBoundingClientRect(),cr=C.getBoundingClientRect(),ar=A.getBoundingClientRect(),o=[];
            if(nr.height>70)o.push('меню настроек не в строку: '+Math.round(nr.height)+'px');if(cr.width<350)o.push('настройки узкие '+Math.round(cr.width));if(ar.right>innerWidth||ar.left<0)o.push('активный раздел за экраном');
            document.getElementById('cfg').hidden=true;sec='main';return o.join(', ')})()""")
        if r: bad.append('настройки: ' + r)
        await pg.set_viewport_size({'width': 844, 'height': 390}); await pg.evaluate("setView('chart')"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("""(()=>{const ch=document.getElementById('chart').getBoundingClientRect(),o=[];if(ch.height<180)o.push('график '+Math.round(ch.height)+'px');for(const id of ['sgst','flw','tools'])if(document.getElementById(id)&&document.getElementById(id).getClientRects().length)o.push(id+' виден');
            const CT=document.getElementById('ctoasts').getBoundingClientRect(),cw=document.getElementById('cw').getBoundingClientRect();if(CT.width&&(CT.left<cw.left-2||CT.right>cw.right+2))o.push('всплывашка вылезает за график');return o.join(', ')})()""")
        if not r:
            r = await pg.evaluate("""(async()=>{const u0=bnNoteU;bnNotice(418,Date.now()+6e4);await new Promise(r=>setTimeout(r,700));const bm=document.querySelector('#bnn .bnm');let o='';if(bm){const q=bm.getBoundingClientRect();if(q.top<0||q.bottom>innerHeight+1)o='окно бана не влезает';document.getElementById('bnn').hidden=true}bnNoteU=u0;return o})()""")
        if r: bad.append('телефон боком: ' + r)
        await pg.set_viewport_size({'width': 1600, 'height': 900}); await pg.evaluate(f"skinSet('{sk0}')"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("(()=>{const cw=document.getElementById('cw').getBoundingClientRect(),sd=document.getElementById('side').getBoundingClientRect();return (cw.width>700&&sd.left>cw.left+600&&Math.abs(sd.top-cw.top)<30)||('компьютер: график '+Math.round(cw.width)+', список x'+Math.round(sd.left))})()")
        if r is not True: bad.append(r)
    except Exception as e:
        bad.append(str(e).split('\n')[0])
    return True if not bad else '; '.join(bad)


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
        await pg.evaluate("OC.pos={};cfg.whChart=false;whMarks()"); await pg.mouse.move(5, 5)
        return ('Кит1' in t) or 'подсказка не появилась'
    except Exception as e:
        return str(e).split('\n')[0]

asyncio.run(main())
