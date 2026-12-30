// ===== ВОДЯНОЙ ЗНАК: «mamkupiscreener» по центру графика, на заднем плане (рисуется после сетки, до свечей — свечи всегда поверх). Цвет — цвет текста текущей темы, непрозрачность cfg.wmOp (по умолчанию 5%)
if(cfg.ruD!=null&&cfg.ruD<1)cfg.ruD=1;
if(!cfg.wmMig){cfg.wmMig=1;if(cfg.wmOp===20)delete cfg.wmOp}
if(cfg.col){const MM={'#6f6f78':'#80808a','#97968f':'#a3a29b','#787b86':'#8a8d98','#7a7266':'#736b5f'};if(MM[cfg.col.m])cfg.col.m=MM[cfg.col.m];
if(cfg.skin==='light'&&cfg.col.g==='#059669')cfg.col.g='#047857'}   // «Минимал»: серый текст был слишком тусклым (контраст 3.9 → 4.9)
function wmRgba(c,a){c=String(c||'').trim();let r,g,b;const m=c.match(/^rgba?\(([^)]+)\)/i);if(m){[r,g,b]=m[1].split(',').map(x=>parseFloat(x))}else{c=c.replace('#','');if(c.length===3)c=c.split('').map(x=>x+x).join('');const n=parseInt(c.slice(0,6),16);if(isNaN(n))return 'rgba(128,128,128,'+a+')';r=n>>16&255;g=n>>8&255;b=n&255}return 'rgba('+r+','+g+','+b+','+a+')'}
var WMW=0;/* ---- сколько процентов от текущей цены до уровня под курсором — рядом с ярлыком перекрестия на шкале: «до плотности 0.84%» видно без линейки */
function xhPctShow(p){let E=$('xhp');const C=$('chart');if(!C)return;if(!E){E=document.createElement('div');E.id='xhp';C.appendChild(E)}const d=D[sel],hide=()=>{if(E._on!==0){E._on=0;E.style.display='none'}};
 if(cfg.xhPct===false||!p||!p.point||!d||!d.p||document.body.classList.contains('nochart'))return hide();let pr=null,psw=0;try{pr=cs.coordinateToPrice(p.point.y);psw=chart.priceScale('right').width()}catch(e){erq(e)}if(pr==null||!psw)return hide();
 const v=(pr/d.p-1)*100;if(Math.abs(v)<.005)return hide();const t=pcS(v,Math.abs(v)<10?2:1),c=v>0?'up':'dn';
 /* размеры не читаем: чтение после записи заставляло браузер считать раскладку на каждое движение мыши. Прижато к шкале через right, высота строки одна и та же */
 if(E._t!==t){E._t=t;E.textContent=t}if(E._c!==c){E._c=c;E.className=c}if(E._on!==1){E._on=1;E.style.display='block'}if(!E._h)E._h=E.offsetHeight;
 const r=Math.round(psw)+'px',y=Math.round(p.point.y-E._h/2)+'px';if(E._r!==r){E._r=r;E.style.right=r}if(E._y!==y){E._y=y;E.style.top=y}}
// цена на шкале. После пампа шкала уходит ниже нуля, и на ней стояли «−0.0000» и «−0.0200» — таких цен не бывает, оставляем пусто
const pFmt=p=>({type:'custom',minMove:Math.pow(10,-p),formatter:v=>v<0?'':v.toFixed(p)});
/* ---- таймер до закрытия свечи (как в TradingView): под ярлыком последней цены на шкале. Часы — по времени событий Binance, а не по часам компьютера */
let cdOff=null;
function cdFmt(ms){const s=Math.max(0,Math.ceil(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60,p=v=>String(v).padStart(2,'0');return h?`${h}:${p(m)}:${p(x)}`:`${p(m)}:${p(x)}`}
function cdTick(){let E=$('cdn');const C=$('chart');if(!C)return;if(!E){E=document.createElement('div');E.id='cdn';C.appendChild(E)}
 const sec=TSEC[tf],d=D[sel];if(cfg.cdOn===false||document.hidden||document.body.classList.contains('nochart')||!sec||sec<60||!d||!d.p||typeof cs==='undefined'||!cs||typeof chart==='undefined'||!chart){E.style.display='none';return}
 let y=null,psw=0;try{y=cs.priceToCoordinate(d.p);psw=chart.priceScale('right').width()}catch(e){erq(e)}const H=C.clientHeight;if(y==null||!psw||y<8||y>H-40){E.style.display='none';return}
 const now=Date.now()+(cdOff||0),ms=sec*1000,t0=Math.floor(now/ms)*ms,left=t0+ms-now,b=typeof bars!=='undefined'&&bars?bars[t0/1000-off()]:null,up=b?d.p>=b[0]:true;
 E.textContent=cdFmt(left);E.style.display='block';E.style.background=up?cfg.col.g:cfg.col.r;E.classList.toggle('cdsoon',left<1e4);
 /* слева вплотную к ярлыку цены — [02:55][100.00]: так он не закрывает ярлыки уровней на шкале */
 E._w=E.offsetWidth;E._h=E.offsetHeight;E.style.left=Math.round(C.clientWidth-psw-E._w)+'px';E.style.top=Math.round(y-E._h/2)+'px'}
setInterval(cdTick,1000);
/* таймер едет вместе с графиком: раньше место пересчитывалось раз в секунду и при прокрутке/масштабе таймер «залипал» на месте (жалоба 14.12).
   Теперь каждый кадр — только координата (без пересчёта текста и размеров), и только пока таймер показан */
const CDS={w:0,h:0};{const C=$('chart');if(C)try{new ResizeObserver(()=>{CDS.w=C.clientWidth;CDS.h=C.clientHeight}).observe(C)}catch(e){erq(e)}}
(function cdFollow(){try{const E=$('cdn'),C=$('chart'),d=D[sel];if(E&&C&&E.style.display==='block'&&d&&d.p&&cs&&chart){const y=cs.priceToCoordinate(d.p),psw=chart.priceScale('right').width(),H=CDS.h||C.clientHeight;
 if(y==null||y<8||y>H-40)E.style.display='none';else{const t=Math.round(y-(E._h||16)/2)+'px',l=Math.round((CDS.w||C.clientWidth)-psw-(E._w||40))+'px';if(E.style.top!==t)E.style.top=t;if(E.style.left!==l)E.style.left=l}}
 else if(E&&C&&E.style.display==='none'&&cfg.cdOn!==false&&d&&d.p&&cs&&TSEC[tf]>=60&&!document.body.classList.contains('nochart')){const y=cs.priceToCoordinate(d.p);if(y!=null&&y>=8&&y<=(CDS.h||C.clientHeight)-40&&E.textContent)cdTick()}}catch(e){erq(e)}requestAnimationFrame(cdFollow)})();
function wmApply(force){if(typeof chart==='undefined'||!chart)return;const el=$('chart'),w=(el&&el.clientWidth)||900;if(!force&&Math.abs(w-WMW)<30)return;WMW=w;let t='';try{t=getComputedStyle(document.body).getPropertyValue('--t').trim()}catch(e){erq(e)}t=t||cfg.col.t||'#d9dce3';const fs=Math.round(Math.max(20,Math.min(96,w/13)));
 chart.applyOptions({watermark:{visible:cfg.wmOn!==false,text:'mamkupiscreener',color:wmRgba(t,(cfg.wmOp||5)/100),fontSize:fs,fontFamily:(FF[cfg.ff]||FF.inter||[0,'sans-serif'])[1],fontStyle:'700',horzAlign:'center',vertAlign:'center'}})}
{const el=$('chart');if(el)try{new ResizeObserver(()=>{try{wmApply()}catch(e){erq(e)}}).observe(el)}catch(e){erq(e)}}
function theme(){const c=cfg.col,xl=k=>({color:c.xh,style:cfg.xs,labelBackgroundColor:c.xh}),BG=bgApply(),o=f=>({layout:{background:{color:BG||document.body.classList.contains('sk-glass')?'rgba(0,0,0,0)':c.cb},textColor:c.m,fontSize:f,fontFamily:FF[cfg.ff][1]},grid:{vertLines:{visible:cfg.gv,color:c.gr,style:cfg.gs},horzLines:{visible:cfg.gh,color:c.gr,style:cfg.gs}},rightPriceScale:{borderColor:c.l},timeScale:{borderColor:c.l,rightOffset:cfg.rOff},crosshair:{mode:0,vertLine:xl(),horzLine:xl()}});
 chart.applyOptions(o(cfg.cfs));try{wmApply(1)}catch(e){erq(e)}cs.applyOptions({upColor:c.cu,downColor:c.cdn,wickUpColor:c.cu,wickDownColor:c.cdn});
 for(const k in oc){oc[k].ch.applyOptions(o(cfg.ofs));if(BG&&!cfg.bgOi)oc[k].ch.applyOptions({layout:{background:{color:c.cb}}});oc[k].se.applyOptions(oc[k].cd?{upColor:c.cu,downColor:c.cdn,wickUpColor:c.cu,wickDownColor:c.cdn}:{color:c.oil})}}
const SNDS={beep:'Бип',double:'Двойной',chime:'Колокольчик',bell:'Колокол',coin:'Монетка',alarm:'Сирена',drop:'Падение',rise:'Подъём',sonar:'Сонар',click:'Щелчок',pluck:'Струна',none:'Без звука'};
function aC(){ac=ac||new(window.AudioContext||window.webkitAudioContext)();ac.resume();return ac}
function tn(t,f,d,type,v,f2){const a=aC(),o=a.createOscillator(),g=a.createGain();o.type=type||'sine';o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d);o.connect(g);g.connect(a.destination);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.start(t);o.stop(t+d+.02)}
function sfx(name,force){if(!name||name==='none'||(!cfg.snd&&!force)||(!force&&weakNow()))return;try{const a=aC(),v=Math.max(cfg.vol,.01);let t=a.currentTime+.01;
 for(let k=0;k<(cfg.sRep||1);k++){let L=.3;
  if(name==='beep')tn(t,880,.18,'sine',v);
  else if(name==='double'){tn(t,880,.12,'square',v*.5);tn(t+.16,880,.12,'square',v*.5);L=.32}
  else if(name==='chime'){tn(t,660,.25,'sine',v);tn(t+.14,990,.35,'sine',v);L=.5}
  else if(name==='bell'){tn(t,1320,1.2,'sine',v);tn(t,2640,.6,'sine',v*.25);tn(t,660,1,'sine',v*.3);L=1}
  else if(name==='coin'){tn(t,988,.08,'square',v*.45);tn(t+.08,1319,.35,'square',v*.45);L=.45}
  else if(name==='alarm'){for(let i=0;i<3;i++)tn(t+i*.25,600,.24,'sawtooth',v*.35,1200);L=.8}
  else if(name==='drop'){tn(t,900,.35,'triangle',v,250);L=.4}
  else if(name==='rise'){tn(t,300,.35,'triangle',v,1000);L=.4}
  else if(name==='sonar'){tn(t,520,.9,'sine',v);L=.9}
  else if(name==='click')tn(t,2200,.03,'square',v*.4);
  else if(name==='pluck'){tn(t,440,.5,'triangle',v);tn(t,880,.2,'sine',v*.3);L=.5}
  t+=L+.08}}catch(e){erq(e)}}
// импульсы, алерты, листинги — тем же голосом, что выбран в «Голос озвучки» (раньше всегда звучал стандартный голос браузера)
function say(txt){if(cfg.voice)speak(txt)}
function beep(n=1,f=880){if(!cfg.snd)return;try{ac=ac||new(window.AudioContext||window.webkitAudioContext)();ac.resume();const v=Math.max(cfg.vol,.01);
 for(let i=0;i<n;i++){const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+i*.22;o.frequency.value=f;o.connect(g);g.connect(ac.destination);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+.18);o.start(t);o.stop(t+.2)}}catch(e){erq(e)}}
function openImp(s){if(cfg.ruView){setView('chart');pick(s);return}if(s&&!D[s]){const m=/^([A-Z0-9]+)USD_?(PERP|\d{6})?$/.exec(s);if(m&&D[m[1]+'USDT'])s=m[1]+'USDT'}if(cfg.sgView||cfg.dosView||cfg.ghView||cfg.ocView||cfg.spxView||cfg.pmView||cfg.rbView||cfg.arView||cfg.dmOn2||cfg.abView||cfg.wbView||cfg.mgOn)setView('chart');pick(s);if(cfg.tt)tigerSend(s)}
// одна и та же ошибка (биржа недоступна, терминал не подключён…) — не чаще раза в 30 с, даже если прошлую уже закрыли
// процент со знаком: настоящий минус, а ноль — без знака (раньше бывало «−0.0%»)
function pcS(v,k){const a=Math.abs(v).toFixed(k);return (+a===0?'':v>0?'+':'−')+a+'%'}
// «Только сильные»: сигнал сильный, если лучший призрак за 30 дней считает такие сигналы хорошими (✅).
// Сигналы без оценки призрака (ценовые алерты, киты, плотности, ончейн) не фильтруются
let weakT=0;function sigStrong(gh){if(!gh||!gh.src)return true;try{const g=ghVerdict(gh.src,gh.dir,gh.s);if(!g||/мало сделок/.test(g.t))return true;return g.v>0}catch(e){return true}}   // пока у призрака мало статистики — не режем
function weakNow(){return Date.now()-weakT<150}
const TSE={};/* монеты без алертов (просьба 14.12: NEAR весь день спамил) — всплывашки, звук и Telegram по ним молчат; список уходит на сервер 24/7 */
const cmList=()=>Array.isArray(cfg.coinMute)?cfg.coinMute:[];/* монета под любым именем: написали PEPE — молчит и 1000PEPE, как на сервере */const cmMuted=s=>{const L=s?cmList():[];if(!L.length)return false;const b=kx(s).b;return L.some(x=>kx(x).b===b)};
/* имя бывает из одной буквы (W, S, H) и не латиницей (币安人生) */function cmSym(t,kb){let m=null;try{m=/#([\p{L}\p{N}]{1,20})"/u.exec(JSON.stringify(kb||{}))}catch(e){erq(e)}m=m||/<code>([\p{Lu}\p{Lo}\p{N}]{1,20})<\/code>/u.exec(String(t||''));return m?(/USDT$/.test(m[1])?m[1]:m[1]+'USDT'):''}
function cmSync(){if(!(WORKER_URL&&cfg.auth))return;try{fetch(WORKER_URL+'/cmute',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({auth:cfg.auth,cm:cmList()})}).catch(()=>{})}catch(e){erq(e)}}
// монета уже стоит в заголовке карточки — из текста убираем её (и двоеточие или тире после неё), знаки «+» и «-» перед числом остаются
function toastMsg(t,s){const c=s.replace('USDT','').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return t.replace(/^[^\p{L}\p{N}]+/u,'').replace(new RegExp('(^|\\s)'+c+'(:?)(?=\\s)'),(m,a,b)=>a?b:'').replace(/^[\s:—–·,]+/,'').replace(/\s+/g,' ').trim()}
// key — о чём карточка: новое сообщение о том же (той же плотности) заменяет прошлую карточку, а не ложится рядом
function toast(t,s,ms,gh,key){if(s&&cmMuted(s)){weakT=Date.now();return}if(s&&!/^🔔/.test(t)&&MUTE_S&&MUTE_S.s===s&&Date.now()-MUTE_S.t<600){weakT=Date.now();return}if(gh&&cfg.strong&&!sigStrong(Object.assign({s},gh))){weakT=Date.now();return}if(s)weakT=0;if(!s){const T=$('toasts');for(const o of T.children)if(o.textContent===t){clearTimeout(o._t);o._t=setTimeout(()=>o.remove(),ms||3500);return}
 if(/ошибк|не подключ|недоступ|не удалось|не отвеча|error|failed|лимит|бан |ban/i.test(t)){const n=Date.now();if(TSE[t]&&n-TSE[t]<30000)return;TSE[t]=n}while(T.children.length>=3)T.firstChild.remove();const e=document.createElement('div');e.className='ts';e.textContent=t;e.title='Клик — закрыть';e.onclick=()=>e.remove();T.appendChild(e);e._t=setTimeout(()=>e.remove(),ms||3500);return}
 const C2=$('ctoasts'),d=D[s],e=document.createElement('div'),kind=/^🔔/.test(t)?'al':/Дамп|❄/.test(t)?'dn':/Памп|🔥/.test(t)?'up':'in';e.className='ct '+kind;e._t0=Date.now();e.dataset.s=s;if(key){e.dataset.k=key;for(const o of [...C2.children])if(o.dataset.k===key)o.remove()}
 const ic={al:'<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',up:'<path d="M4 17 10 11l4 4 6-7"/><path d="M15 8h5v5"/>',dn:'<path d="M4 7l6 6 4-4 6 7"/><path d="M15 16h5v-5"/>',in:'<circle cx="12" cy="12" r="8"/><path d="M12 8v5M12 16h.01"/>'}[kind];
 let msg=toastMsg(t,s);msg=msg.charAt(0).toUpperCase()+msg.slice(1);e.innerHTML=`<span class="ci"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ic}</svg></span><span class="cb"><b>${hx(s.replace('USDT',''))}</b><span>${hx(msg)}</span>${d?`<em>Цена ${d.p.toFixed(dp(d.p))}</em>`:''}${(()=>{try{const g=gh&&ghVerdict(gh.src,gh.dir,s);return g&&!/мало сделок/.test(g.t)?`<em class="ctg ${g.v>0?'up':g.v<0?'dn':''}">${hx(g.t.replace(/^👻 /,'👻 '))}</em>`:''}catch(e){return ''}})()}<span class="cbt"><button data-cg="1">График</button>${cfg.tt?'<button data-ctm="1" title="Открыть монету в TigerTrade">Открыть в терминале</button>':''}${cfg.tt&&(cfg.tCL||[]).some(x=>x.on)?'<button data-ctc="1" title="Открыть сразу на всех биржах из комбо-окна (настройки → Терминал)">Все биржи</button>':''}</span></span><button class="cx" title="Закрыть">✕</button><i class="cbar" style="animation-duration:${ms||12000}ms"></i>`;
 e.onclick=ev=>{if(ev.target.closest('.cx')){e.remove();return}if(ev.target.closest('[data-ctc]')){tigerSend(s,true);ev.target.closest('[data-ctc]').textContent='Открыто ✓';return}if(ev.target.closest('[data-ctm]')){if(!cfg.tt){toast('Терминал не подключён: настройки → Терминал → TigerTrade');openCfg('term');return}tigerSend(s);ev.target.closest('[data-ctm]').textContent='Открыто ✓';return}{const vb=document.querySelector('#views button.on');if(!vb||vb.dataset.v!=='chart')setView('chart')}pick(s);e.remove()};C2.prepend(e);while(C2.children.length>3)C2.lastChild.remove();setTimeout(()=>{e.classList.add('out');setTimeout(()=>e.remove(),300)},ms||12000)}
// цена дошла до алерта. o пустая — это первая цена после открытия страницы: если уровень прошли, пока скринер был закрыт, тоже сообщаем (раньше такой алерт молча оставался висеть)
let ALD=null;   // алерт, который сейчас тянут мышью: {a, p — новая цена}. Пока его держат, по старой цене он не срабатывает
function chkAl(d,o){let hit=0;cfg.al=cfg.al.filter(a=>{if(a.s!==d.s||ALD&&ALD.a===a)return true;if(!(o==null?(a.dir==='up'?d.p>=a.p:a.dir==='dn'&&d.p<=a.p):(o<a.p&&d.p>=a.p)||(o>a.p&&d.p<=a.p)))return true;alHit(a,d,o==null?', пока скринер был закрыт':'');hit=1;return false});if(hit){save();lines()}}
function alHit(a,d,late){ALF.add(d.s+'|'+a.p);const v=(+a.p).toFixed(dp(d.p)),c=d.s.replace('USDT',''),tx='🔔 '+c+' достиг '+v+late;arch('al',d.s,'Цена достигла '+v+late,a.dir==='up'?1:-1);const mu=hush('al',d.s);if(cfg.aToast)toast(tx,d.s,15000);if(cfg.aSnd){sfx(cfg.sAl);say('Алерт '+c)}if(cfg.aSys&&!mu)sysN(tx,'Цена '+d.p,d.s);
 if(cfg.tgAl&&alFirst(d.s+a.p)){const cc=tgCard(d,`🔔 <code>${hx(c)}</code> ${a.dir==='up'?'⬆️':'⬇️'} <b>${v}</b>${late}`);tgSend(cc.text,0,cc.kb,'al')}}
// цена задела уровень и ушла обратно, пока скринер был закрыт или компьютер спал: по текущей цене этого не видно, поэтому смотрим свечи за пропуск
async function alGap(from){const now=Date.now(),[tfq,iv]=gapTf(now-from),t0=Math.ceil(from/iv)*iv,S=[...new Set(cfg.al.map(a=>a.s))].filter(s=>D[s]&&D[s].p).slice(0,20);if(t0>=now)return;
 for(const s of S){const K=await j(`${F}/fapi/v1/klines?symbol=${s}&interval=${tfq}&startTime=${t0}&limit=${Math.min(1500,Math.ceil((now-t0)/iv)+1)}`);if(!Array.isArray(K))throw new Error('нет свечей '+s);let hit=0;
  cfg.al=cfg.al.filter(a=>{if(a.s!==s)return true;const k=K.find(k=>+k[3]<=a.p&&+k[2]>=a.p);if(!k)return true;const t=new Date(+k[0]);alHit(a,D[s],` в ${t.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})}${now-t>72e6?' '+t.toLocaleDateString('ru',{day:'numeric',month:'long'}):''}, пока скринер не работал`);hit=1;return false});if(hit){save();lines()}}}
// скринер открыт в двух окнах — алерт сработает в обоих, а в Telegram уйдёт один раз
function alFirst(k){try{const n=Date.now(),m=JSON.parse(localStorage.getItem('alx')||'{}');if(n-m[k]<6e4)return false;for(const x in m)if(n-m[x]>6e4)delete m[x];m[k]=n;localStorage.setItem('alx',JSON.stringify(m))}catch(e){erq(e)}return true}
// скринер открыт в двух окнах: что поменяли в одном (алерт, звезда, линия, любая настройка), подхватывает и другое.
// Раньше второе окно держало старую копию и при первом же сохранении — даже просто при закрытии — стирало сделанное в первом. Вкладка и размеры панелей у каждого окна свои
let wsyT=0,wsyN=0;
addEventListener('storage',e=>{if(!e.newValue||!['cfg','fav','arc'].includes(e.key))return;try{const R=JSON.parse(e.newValue);
 if(e.key==='arc'){if(Array.isArray(R))ARC=syHist(ARC,R,x=>x.t+'|'+x.k+'|'+x.s,x=>x.k+'|'+x.s+'|'+x.dir,cfg.arcC||0,3000,'t');return}
 if(e.key==='fav'){if(Array.isArray(R)){fav=R.filter(x=>typeof x==='string');dirty=1}return}
 let L=R.al;if(Array.isArray(L)&&JSON.stringify(L)!==JSON.stringify(cfg.al)){cfg.al=L;lines()}
 const O=JSON.parse(e.oldValue||'{}'),N=cfgFit(JSON.parse(e.newValue)),J=JSON.stringify;for(const k of new Set([...Object.keys(O),...Object.keys(N)])){if(k==='al'||SYDEV.test(k)&&k!=='dw'&&k!=='syncOff'||J(O[k])===J(N[k])||J(cfg[k])===J(N[k]))continue;if(k in N)cfg[k]=N[k];else if(k in R||k in CFGT||!R.cv)continue;else delete cfg[k];/* cv есть в любых целых настройках: пустые или обрезанные ничего здесь не стирают */if(k==='arcC')ARC=ARC.filter(x=>x.t>=cfg.arcC);if(k==='ghC')for(const g of [GH,...Object.values(GTS)])for(const q of ['hist','pos','ah','ap'])if(g[q])g[q]=g[q].filter(x=>x.t>=cfg.ghC);if(!SYQUIET.test(k))wsyN|=/^(oi|ex$|ost$|ofs$|moi|col$|tz$)/.test(k)?3:1}
 if(wsyN&&!wsyT)wsyT=setTimeout(()=>{const o=wsyN&2;wsyT=wsyN=0;try{syShow(o)}catch(er){erq(er)}},300)}catch(er){erq(er)}});
// ===== ОТМЕНА: перед каждой правкой рисунков и ценовых алертов монеты запоминаем, как было. Корзина стирала всё разом — без вопроса и без возврата
const DRU=[],ALF=new Set();   // ALF — уже сработавшие алерты: отмена их не воскрешает
function drSnap(s){DRU.push({s,d:JSON.stringify([cfg.lv[s]||[],cfg.rays[s]||[],(cfg.tls||{})[s]||[],cfg.al.filter(a=>a.s===s)])});if(DRU.length>40)DRU.shift()}
function drUndo(){const u=DRU.pop();document.querySelectorAll('#toasts .tsu:not(.blu)').forEach(b=>b.closest('.ts').remove());if(!u){toast('Отменять нечего');return}const L=JSON.parse(u.d);['lv','rays','tls'].forEach((k,i)=>{cfg[k]=cfg[k]||{};if(L[i].length)cfg[k][u.s]=L[i];else delete cfg[k][u.s]});
 cfg.al=cfg.al.filter(a=>a.s!==u.s).concat(L[3].filter(a=>!ALF.has(a.s+'|'+a.p)));save();lines();toast('↩ Вернул как было: рисунки и алерты '+u.s.replace('USDT',''))}
function toastUndo(t){document.querySelectorAll('#toasts .tsu:not(.blu)').forEach(b=>b.closest('.ts').remove());toast(t,null,9000);const T=$('toasts').lastChild;if(!T)return;const b=document.createElement('button');b.type='button';b.className='tsu';b.textContent='Вернуть';b.title='Ctrl+Z';b.onclick=e=>{e.stopPropagation();drUndo()};T.classList.add('tsf');T.appendChild(b)}
function addAl(s,p){drSnap(s);ALF.delete(s+'|'+p);const c=D[s]?D[s].p:p;cfg.al.push({s,p,dir:p>c?'up':'dn'});save();lines();toast('Алерт '+s.replace('USDT','')+' на '+p.toFixed(dp(c)))}
// Снятые с торгов монеты биржа отдаёт в общем списке наравне с живыми: цена и объём в них замерли в день делистинга. На Aster таких 71 из 649.
// Живая монета без единой сделки двое суток не бывает; точный ответ даёт статус из exchangeInfo — раз в 10 минут, так что монету, снятую при открытом скринере, тоже убираем
// «импульс уже был» (10 минут) переживает перезагрузку: историю цены скринер достраивает по свечам, и тот же импульс приходил второй раз
const HOT0={};
const DEAD=new Set(),tkOld=x=>+x.closeTime>0&&Date.now()-x.closeTime>1728e5;
function deadSet(L){for(const x of L||[]){const s=x.symbol,d=D[s];if(/^(SETTLING|CLOSE|DELIVERING|DELIVERED)$/.test(x.status)){DEAD.add(s);if(d&&!d.dead){d.dead=1;d.vol=0;d.den=null;d.dens=null;dirty=1}}else if(DEAD.delete(s)&&d)d.dead=0}}
function upd(x){if(!x.s.endsWith('USDT')||x.s.includes('_')||DEAD.has(x.s))return;
 if(!D[x.s]&&/[<>"'`&\\\s]/.test(x.s))return;   // имя монеты попадает в разметку страницы: с такими знаками настоящих монет не бывает
 const d=D[x.s]||(D[x.s]=Object.assign({s:x.s},HOT0[x.s])),o=d.p;d.ch=+x.P;d.vol=+x.q;d.n=+x.n;d.p=+x.c;dirty=1;if(x.L!=null&&x.L!==d.tl){if(d.tl!=null)d.tt=Date.now();d.tl=x.L}if(cfg.al.length)chkAl(d,o);
 const n=Date.now(),hs=d.h||(d.h=[]);{const nh=d.nh||(d.nh=[]);if(!nh.length||n-nh[nh.length-1][0]>=2000){nh.push([n,d.n]);while(nh.length>2&&nh[1][0]<=n-60000)nh.shift();const a0=nh[0],dt=(n-a0[0])/1000;if(dt>=30){const avg=d.n/86400;d.tpsN=Math.max(0,(d.n-a0[1])/dt+avg);d.tps=avg>0?d.tpsN/avg:null}}}if(!hs.length||n-hs[hs.length-1][0]>=4000){hs.push([n,d.p]);while(hs[0][0]<n-20*6e4)hs.shift();chLive(d,n);try{pmFastChk(d,n)}catch(e){erq(e)}}if(cfg.scOn&&hs.length)scan(d,n)}
const okS=d=>!d.dead&&d.vol>=(isEq(d.s)?cfg.mvs:cfg.mvc)*1e6&&!cfg.bl.includes(d.s)&&!(cfg.dHide&&dimmed(d))&&(isEq(d.s)?cfg.showS:cfg.showC);
const dimmed=d=>!(d.hot>Date.now())&&((cfg.dnOn&&d.natr!=null&&d.natr<cfg.dnN)||(cfg.dmOn&&d.ch!=null&&Math.abs(d.ch)<cfg.dmV));
// порог у каждой монеты свой: не меньше заданного и не меньше scK её обычных 5-минутных свечей (NATR). На 28 днях по всему рынку при 1.5 алертов вдвое меньше (около 165 в день вместо 330),
// а самая шумная монета даёт 10–14 вместо 42–74; доля продолжений та же
const impTh=d=>Math.max(cfg.scP,d.natr>0&&cfg.scK>0?Math.min(cfg.pdP>cfg.scP?cfg.pdP:1e9,cfg.scK*d.natr):0);
function scan(d,n){if(!okS(d))return;let th=impTh(d);if(d.hot>n){if(d.hlv!=='imp'||cfg.pdP<=th)return;th=cfg.pdP}const w=cfg.scW*6e4,hs=d.h;if(hs[0][0]>n-w*.7)return;let mn=d.p,mx=d.p;
 for(let i=hs.length-1;i>=0&&hs[i][0]>=n-w;i--){if(hs[i][1]<mn)mn=hs[i][1];if(hs[i][1]>mx)mx=hs[i][1]}
 const up=(d.p/mn-1)*100,dn=(1-d.p/mx)*100,hit=(cfg.scD!=='down'&&up>=th)?1:(cfg.scD!=='up'&&dn>=th)?-1:0;if(!hit)return;
 if(cfg.scV&&!(d.v5!=null&&d.vavg&&d.v5>=cfg.scV*d.vavg))return;
 fireImp(d,hit,hit>0?up:dn,n)}
let tgErr='';
const tgTok=()=>String(cfg.tgT||'').replace(/\s+/g,'').replace(/^bot/i,''),tgChat=()=>String(cfg.tgC||'').replace(/\s+/g,'');
function sysN(title,body,s){if(!('Notification'in window)||Notification.permission!=='granted')return;try{const n=new Notification(title,{body,icon:'favicon.png',tag:s||title});n.onclick=()=>{window.focus();if(s)openImp(s);n.close()}}catch(e){erq(e)}}
