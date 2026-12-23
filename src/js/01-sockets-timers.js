// браузер запретил сайтам хранить данные — работаем с памятью вкладки: настройки проживут до её закрытия (раньше вместо скринера была пустая страница)
try{localStorage.length}catch(e){const m=new Map();try{Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>m.has(k+'')?m.get(k+''):null,setItem:(k,v)=>{m.set(k+'',v+'')},removeItem:k=>{m.delete(k+'')},clear:()=>m.clear(),key:i=>[...m.keys()][i]??null,get length(){return m.size}}})}catch(_){}}
// скринер внутри чужой страницы не запускаем: поверх него могли бы нарисовать кнопки-обманки
if(self!==top){let own=false;try{own=top.location.origin===location.origin}catch(e){}if(!own){document.body.innerHTML='<p style="padding:24px"><a href="'+location.pathname+'" target="_blank" rel="noopener" style="color:#f7931a">Открыть скринер в отдельной вкладке</a></p>';throw new Error('скринер открыт внутри чужой страницы')}}
// ОКНО ВХОДА открыто — скринер под ним не должен видеть ни мышь, ни клавиши: раньше сквозь него всплывали подсказки графика и срабатывали горячие клавиши.
// Стоит первым, поэтому срабатывает раньше остальных обработчиков. Набор текста, Tab и нажатие кнопок в самом окне это не ломает
(()=>{const L=document.getElementById('login');if(!L)return;const stop=e=>{if(!L.hidden)e.stopImmediatePropagation()};
 for(const t of ['mousemove','mouseover','mouseout','mousedown','mouseup','dblclick','contextmenu','wheel','pointermove','pointerdown','pointerup','pointerover','pointerout','touchstart','touchmove','touchend','keydown','keyup','keypress'])addEventListener(t,stop,{capture:true,passive:true});
 L.addEventListener('click',e=>e.stopPropagation())})();
// ===== ЖУРНАЛ ОШИБОК: раньше сотни мест молча глотали любую ошибку, и поломка была видна только по «почему-то не работает».
// erq(e) стоит в каждом таком catch: сетевые сбои и прочее ожидаемое пропускает, а ошибки в коде (TypeError, ReferenceError, RangeError) считает
// и показывает в «Здоровье скринера». Никуда не отправляет. Стек читаем только у первых 20 одинаковых — это дорого, а catch бывает и в отрисовке
function erq(e,un){try{if(!e||!e.message)return;const n=e.name||'';if(!un&&n!=='TypeError'&&n!=='ReferenceError'&&n!=='RangeError')return;const m=String(e.message);if(/fetch|network|load failed|aborted/i.test(m))return;
 const M=erq.m||(erq.m=new Map()),q=erq.q||(erq.q={});q[m]=(q[m]||0)+1;let k;if(q[m]<=20){const w=(/at (?:async )?(?:new )?([\w$.]+) \(/.exec(String(e.stack||''))||/^([\w$.]+)@/m.exec(String(e.stack||''))||[])[1]||'?';k=w+': '+m}else k='… '+m;
 const o=M.get(k)||{n:0,t0:Date.now(),un:0};o.n++;o.t=Date.now();if(un)o.un++;M.set(k,o);if(M.size>60)M.delete(M.keys().next().value)}catch(_){}}
addEventListener('error',e=>{if(e.error)erq(e.error,1)});addEventListener('unhandledrejection',e=>erq(e.reason,1));
// ===== ЧАСЫ КОМПЬЮТЕРА могут спешить или отставать, а время сделок приходит с биржи. Когда они спешили на 3 минуты, все сделки выглядели старыми:
// роботы Hyperliquid пропадали совсем, «Поток» показывал нули. Сверяемся по времени событий Binance и дальше весь скринер считает по часам биржи.
// Берём самое свежее событие за окно и верим двум окнам подряд: после сна компьютера приходят старые сообщения, это не сбитые часы
const ckNow=Date.now.bind(Date),CK={t0:0,mx:-Infinity,n:0,prev:null,ok:0};let ckOff=0;try{const o=+localStorage.getItem('ckOff');if(Math.abs(o)>3e3&&Math.abs(o)<1e10)ckOff=o}catch(e){}
Date.now=()=>ckNow()+ckOff;
const ckTx=o=>{const s=Math.round(Math.abs(o)/1000),t=s<90?s+' с':s<5400?Math.round(s/60)+' мин':(s/3600).toFixed(1).replace('.0','')+' ч';return (o<0?'спешат на ':'отстают на ')+t};
function ckSee(E){if(!(E>16e11))return;const d=E-ckNow(),p=performance.now();if(!CK.n)CK.t0=p;CK.n++;if(d>CK.mx)CK.mx=d;if(CK.n<3||p-CK.t0<(CK.ok?6000:1500))return;
 const m=Math.round(CK.mx),pv=CK.prev;CK.prev=m;CK.n=0;CK.mx=-Infinity;if(Math.abs(m-ckOff)<3e3){CK.ok=1;return}if(pv==null||Math.abs(m-pv)>1500)return;
 const o=m>-15e3&&m<3e3?0:m;/* до 15 с «спешат» — это может быть и задержка самой биржи на резком рынке */if(o===ckOff){CK.ok=1;return}const L=$('login'),A=document.activeElement;if(L&&!L.hidden||A&&/^(INPUT|TEXTAREA|SELECT)$/.test(A.tagName))return;   /* человек входит или печатает — поправим в следующем окне */
 ckSet(o)}
function ckSet(o){const back=o-ckOff<-6e4;ckOff=o;CK.ok=1;let kept=false;try{o?localStorage.setItem('ckOff',o):localStorage.removeItem('ckOff');kept=(+localStorage.getItem('ckOff')||0)===o&&sessionStorage.getItem('ckR')!==String(o)}catch(e){}
 // время прыгнуло назад: всё, что уже проверено «в будущем», молчало бы до этого часа. Начинаем с чистого листа, один раз
 if(back&&kept){try{sessionStorage.setItem('ckR',o);sessionStorage.setItem('ckT','1')}catch(e){}ckGo();return}
 cdOff=null;FL.skew=0;if(o)toast('Часы компьютера '+ckTx(o)+' — считаю время по бирже')}
let ckGo=()=>location.reload();
setTimeout(()=>{try{if(sessionStorage.getItem('ckT')){sessionStorage.removeItem('ckT');if(ckOff)toast('Часы компьютера '+ckTx(ckOff)+' — считаю время по бирже')}}catch(e){}},2500);
// ===== НАЖАТИЕ НЕ ТЕРЯЕТСЯ. Списки, шапки и панели перерисовываются раз в секунду. Если это случалось, пока кнопка мыши зажата, старая кнопка исчезала и браузер
// не присылал click вовсе — на вкладках «Поиск роботов» и «Арбитраж» пропадало примерно каждое десятое нажатие.
// Запоминаем, на что нажали. Если за время нажатия этот элемент заменили таким же новым — отдаём click ему (той же монете и той же кнопке, даже если список успел пересортироваться)
(()=>{let P=null,O=null;const ds=e=>{const d=Object.assign({},e.dataset);delete d.tip;return Object.keys(d).length?JSON.stringify(d):''};
 const isB=e=>/^(BUTTON|A|LABEL|SUMMARY|INPUT)$/i.test(e.tagName),own=e=>{for(let x=e;x&&x!==document.body;x=x.parentElement)if(isB(x)||x.id||x.onclick||ds(x))return x;return null};
 // подпись: вид элемента, id и data-атрибуты; у кнопки без них — её текст. Плюс ближайший внешний элемент с данными: «✕» в строке SOL и «✕» в строке BTC — разные кнопки
 const one=e=>e.tagName+'|'+(e.id||'')+'|'+ds(e)+(e.id||ds(e)?'':'|'+(e.textContent||'').trim().slice(0,60)),sig=(e,box)=>{let s=one(e);for(let x=e.parentElement;x&&x!==box;x=x.parentElement)if(ds(x)||x.id){s+=' < '+one(x);break}return s};
 const same=(box,tag,s)=>[...box.getElementsByTagName(tag)].filter(x=>sig(x,box)===s);
 const seen=L=>{if(P&&!P.rm)for(const r of L)for(const n of r.removedNodes)if(n.contains(P.el)){P.rm=true;return}},stop=()=>{if(O){O.disconnect();O=null}P=null};
 const find=p=>{let M=p.M;if(!M.isConnected){const box=p.boxes.find(x=>x.isConnected);if(!box)return null;const L=same(box,p.tag,p.s0===box?p.s:sig2(p,box));if(!L.length)return null;const h=document.elementFromPoint(p.x,p.y);M=L.find(x=>h&&x.contains(h))||L[Math.min(L.length-1,Math.max(0,p.i))]}
  let t=M;for(const i of p.path){const c=t.children[i];if(!c)break;t=c}
  if(p.path.length&&!isB(M)&&!ds(M)&&!M.onclick&&(t.tagName!==p.el.tagName||t.textContent!==p.txt))return null;return t.getClientRects().length&&!t.closest(':disabled')?{M,t}:null};
 const sig2=(p,box)=>p.sg.get(box)||p.s;
 addEventListener('mousedown',e=>{stop();const el=e.target;if(e.button||!(el instanceof Element)||/^(SELECT|OPTION|CANVAS|TEXTAREA|HTML|BODY|IFRAME)$/i.test(el.tagName)||el.tagName==='INPUT'&&!/^(checkbox|radio|button|submit)$/.test(el.type))return;
  const M=own(el);if(!M)return;const path=[];for(let x=el;x!==M;x=x.parentElement)path.unshift([].indexOf.call(x.parentElement.children,x));
  const boxes=[],sg=new Map();for(let x=M.parentElement;x;x=x.parentElement)if(x.id||x===document.body){boxes.push(x);if(sg.size<4||x===document.body)sg.set(x,sig(M,x))}if(!boxes.length)return;
  const s0=boxes[0],s=sg.get(s0);P={el,M,path,boxes,sg,s0,s,tag:M.tagName,i:same(s0,M.tagName,s).indexOf(M),x:e.clientX,y:e.clientY,n:e.detail,rm:false,got:null,txt:el.textContent};
  O=new MutationObserver(seen);O.observe(document.body,{childList:true,subtree:true})},true);
 addEventListener('click',e=>{if(P)P.got=e.target},true);
 addEventListener('mouseup',e=>{const p=P;if(!p||e.button)return;seen(O.takeRecords());if(!p.rm||Math.hypot(e.clientX-p.x,e.clientY-p.y)>12)return stop();O.disconnect();O=null;
  setTimeout(()=>{if(P===p)P=null;try{const r=find(p);if(!r||p.got&&(r.M.contains(p.got)||!p.got.contains(r.M)))return;const o={bubbles:true,cancelable:true,composed:true,view:window,detail:p.n||1,clientX:e.clientX,clientY:e.clientY,ctrlKey:e.ctrlKey,shiftKey:e.shiftKey,altKey:e.altKey,metaKey:e.metaKey};
   r.t.dispatchEvent(new MouseEvent('click',o));if(p.n===2&&r.t.isConnected)r.t.dispatchEvent(new MouseEvent('dblclick',o))}catch(er){erq(er)}},0)},true);
 addEventListener('blur',stop);addEventListener('dragstart',stop,true)})();
// 1 сделка, 3 сделки, 5 сделок
const nP=(n,a,b,c)=>{const x=Math.abs(n)%100,y=x%10;return n+' '+(x>10&&x<20?c:y===1?a:y>1&&y<5?b:c)};
const erqTx=()=>[...(erq.m||new Map())].sort((a,b)=>b[1].t-a[1].t).map(([k,o])=>`${new Date(o.t).toLocaleTimeString('ru')} ×${o.n}${o.un?' (не перехвачена)':''} ${k}`);
/* ---- сокеты: повторное подключение с нарастающей паузой. Binance пускает не больше 300 подключений за 5 минут с одного IP,
   а при обрыве сети каждый поток переподключался каждые 1,5–5 с — десятки подключений в минуту на один поток.
   Теперь: сокет, проживший меньше 30 с, ждёт вдвое дольше (до минуты); если подключений к Binance за 5 минут уже много — пауза больше. */
const WSA=[],WSB={};
let wsNat=null;
(()=>{const W0=window.WebSocket;if(!W0||W0.__mk)return;const nat=/\[native code\]/.test(Function.prototype.toString.call(W0));class WSX extends W0{constructor(u,p){super(u,p);this._t0=Date.now();if(/binance\.com/.test(String(u)))WSA.push(this._t0)}}WSX.__mk=1;window.WebSocket=WSX;if(nat)wsNat=WSX})();
function wsN(){const now=Date.now();while(WSA.length&&now-WSA[0]>3e5)WSA.shift();return WSA.length}
function wsBack(k,base,e){const now=Date.now(),w=e&&e.target,st=WSB[k]||(WSB[k]={n:0,u:0}),life=w&&w._t0?now-w._t0:0;st.n=life&&life<3e4?Math.min(st.n+1,6):0;let d=base*Math.pow(2,st.n);const n=wsN();if(n>220)d=Math.max(d,3e4);else if(n>150)d=Math.max(d,1e4);d=Math.min(d,6e4)+Math.random()*400;st.u=now+d;return d}
function wsOk(k){const st=WSB[k];return !st||Date.now()>=st.u-60}
/* телефон: роботы на девяти биржах и сканер стаканов по 80 монетам — это мегабайты мобильного трафика в минуту. На телефоне по умолчанию экономим: роботы и прострелы — только Binance, плотности — 25 самых ликвидных монет */
// последнее касание пальцем и «управляют пальцем» — для подсказок
let tchAt=0;const tchUI=()=>{try{return Date.now()-tchAt<6e4||matchMedia('(hover:none) and (pointer:coarse)').matches}catch(e){return false}};
const isPhone=()=>{if(window.__phone!=null)return !!window.__phone;try{return matchMedia('(max-width:760px) and (pointer:coarse)').matches}catch(e){return false}},eco=()=>cfg.phoneEco!==false&&isPhone();
addEventListener('online',()=>{for(const k in WSB){WSB[k].n=0;WSB[k].u=0}});
// ---- фоновые таймеры. Когда вкладка свёрнута или в фоне дольше 5 минут, Chrome запускает обычные таймеры страницы раз в минуту —
// проверки и алерты начинали опаздывать. Таймеры внутри Web Worker браузер так не тормозит, поэтому все setInterval и
// setTimeout от 100 мс тикают из отдельного фонового потока. Если Worker создать нельзя — остаются обычные таймеры.
(function(){if(window.WT)return;let w=null;try{w=new Worker(URL.createObjectURL(new Blob(["const T={};onmessage=e=>{const d=e.data;if(d.c==='s'){T[d.i]=d.r?setInterval(()=>postMessage(d.i),d.ms):setTimeout(()=>{delete T[d.i];postMessage(d.i)},d.ms)}else{clearInterval(T[d.i]);clearTimeout(T[d.i]);delete T[d.i]}}"],{type:'text/javascript'})))}catch(e){w=null}
 const nS=window.setTimeout.bind(window),nI=window.setInterval.bind(window),nCT=window.clearTimeout.bind(window),nCI=window.clearInterval.bind(window),CB=new Map();let id=1e9,ok=!!w;
 window.WT={on:()=>ok,n:()=>CB.size,native:{setTimeout:nS,setInterval:nI}};if(!w)return;
 // фоновый поток не запустился или упал: всё, что он отсчитывал, переносим на обычные таймеры — иначе скринер замер бы целиком
 let got=0;const run=i=>{const o=CB.get(i);if(!o)return;if(!o.r)CB.delete(i);try{typeof o.f==='function'?o.f.apply(window,o.a):(0,eval)(String(o.f))}catch(er){nS(()=>{throw er},0)}};
 let dead=0;const fail=late=>{if(late!==1){dead=1;try{w.terminate()}catch(e){}}if(!ok)return;ok=false;for(const [i,o] of CB)o.nt=o.r?nI(run,o.ms,i):nS(run,o.ms,i)};window.WT.fail=fail;
 // на перегруженном компьютере поток стартует дольше 6 секунд: пока ждём, считают обычные таймеры, ответил — повторяющиеся возвращаем ему (он помнит их все)
 const back=()=>{ok=true;for(const o of CB.values())if(o.r&&o.nt!=null){nCI(o.nt);o.nt=null}};
 w.onerror=fail;w.onmessage=e=>{got=1;if(dead)return;if(!ok)back();run(e.data)};w.postMessage({c:'s',i:0,ms:1});nS(()=>{if(!got)fail(1)},6000);
 const put=(f,ms,a,r)=>{const i=++id;CB.set(i,{f,a,r,ms:Math.max(r?4:0,+ms||0)});w.postMessage({c:'s',i,ms:Math.max(0,+ms||0),r});return i};
 window.setInterval=function(f,ms,...a){return ok?put(f,Math.max(4,+ms||0),a,true):nI(f,ms,...a)};
 window.setTimeout=function(f,ms,...a){return ok&&(+ms>=100||document.hidden)?put(f,ms,a,false):nS(f,ms,...a)};
 const clr=i=>{if(CB.has(i)){const o=CB.get(i);CB.delete(i);if(o.nt!=null){nCT(o.nt);nCI(o.nt);return true}try{w.postMessage({c:'c',i})}catch(e){erq(e)}return true}return false};
 window.clearTimeout=function(i){if(!clr(i))nCT(i)};window.clearInterval=function(i){if(!clr(i))nCI(i)}})();
// ---- «Всё о монете»: график можно пролистать вниз — под ним карточки со всем, что скринер знает о выбранной монете
(function(){const W=document.getElementById('cw');if(!W||document.getElementById('cwin'))return;const inn=document.createElement('div');inn.id='cwin';while(W.firstChild)inn.appendChild(W.firstChild);W.appendChild(inn);
 const go=document.createElement('button');go.id='cigo';go.type='button';go.title='Листать вниз — всё о монете';go.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';(document.getElementById('chart')||inn).appendChild(go);const ci=document.createElement('div');ci.id='cinfo';W.appendChild(ci)})();
// ---- замер нагрузки (Ctrl+Shift+L): что занимает процессор
const PERF={on:localStorage.getItem('perf')==='1'||location.hash==='#perf',m:{},t0:performance.now(),lt:{n:0,ms:0},fr:0};
if(PERF.on){(()=>{const add=(k,ms,b)=>{const e=PERF.m[k]||(PERF.m[k]={ms:0,n:0,b:0,mx:0});e.ms+=ms;e.n++;if(ms>e.mx)e.mx=ms;if(b)e.b+=b};
 const lab=f=>(f.name&&f.name!=='bound '?f.name:String(f).replace(/\s+/g,' ').slice(0,60));
 const wrap=(f,k)=>function(){const t=performance.now();try{return f.apply(this,arguments)}finally{add(k,performance.now()-t)}};
 const si=window.setInterval.bind(window),st=window.setTimeout.bind(window),raf=window.requestAnimationFrame.bind(window);
 window.setInterval=(f,ms,...a)=>typeof f==='function'?si(wrap(f,'⏱ каждые '+(ms||0)+'мс: '+lab(f)),ms,...a):si(f,ms,...a);
 window.setTimeout=(f,ms,...a)=>typeof f==='function'?st(wrap(f,'⏲ '+lab(f)),ms,...a):st(f,ms,...a);
 window.requestAnimationFrame=f=>raf(wrap(f,'🎞 кадр: '+lab(f)));
 const WS=window.WebSocket,D=Object.getOwnPropertyDescriptor(WS.prototype,'onmessage');
 function W2(u,p){const w=p?new WS(u,p):new WS(u),k='🔌 '+String(u).replace(/^wss?:\/\//,'').replace(/\?.*$/,'').slice(0,70);let h=null;
  Object.defineProperty(w,'onmessage',{configurable:true,get:()=>h,set:f=>{h=f;D.set.call(w,f?function(e){const t=performance.now();try{return f.call(this,e)}finally{add(k,performance.now()-t,e.data&&(e.data.length||e.data.byteLength)||0)}}:null)}});return w}
 W2.prototype=WS.prototype;Object.assign(W2,{CONNECTING:0,OPEN:1,CLOSING:2,CLOSED:3});window.WebSocket=W2;
 try{new PerformanceObserver(l=>l.getEntries().forEach(e=>{PERF.lt.n++;PERF.lt.ms+=e.duration})).observe({type:'longtask',buffered:true})}catch(e){erq(e)}
 const fr=()=>{PERF.fr++;raf(fr)};raf(fr)})()}
// ===== БОЛЬШИЕ ПОТОКИ — В ФОНЕ (роботы, лента монеты, прострелы, живые цены арбитража). Роботы слушают до девяти бирж: от 2000 сообщений в секунду, и на каждое браузер отдельно будил страницу — на слабом компьютере это заметная часть всей нагрузки.
// Соединения держит фоновый поток и отдаёт накопленное пачкой раз в 40 мс: порядок и содержимое те же. Снаружи — тот же WebSocket: send, close, readyState, onopen, onmessage, onclose.
// Фоновый поток не запустился или упал — все соединения закрываются, и переподключение идёт уже обычным способом
const WSF={w:null,m:new Map(),id:0,ok:null,got:0,
 src:"const S=new Map();let Q=[],t=0;const put=x=>{Q.push(x);if(!t)t=setTimeout(()=>{t=0;const q=Q;Q=[];postMessage(q)},40)};postMessage([]);onmessage=e=>{const [i,k,a]=e.data;if(k==='o'){let w;try{w=new WebSocket(a)}catch(_){put([i,'c',1006,'']);return}w.binaryType='arraybuffer';S.set(i,w);w.onopen=()=>put([i,'o']);w.onmessage=m=>put([i,'m',m.data]);w.onclose=c=>{S.delete(i);put([i,'c',c.code,c.reason])};return}const w=S.get(i);if(!w)return;if(k==='s'){if(w.readyState===1)w.send(a)}else w.close()}",
 fail(){if(!WSF.ok)return;WSF.ok=false;try{WSF.w.terminate()}catch(e){}WSF.w=null;const L=[...WSF.m.values()];WSF.m.clear();for(const p of L)p._end(1006,'')},
 // WebSocket подменён (замер нагрузки, проверки) — идём через него, фоновый поток подмену не видит
 on(){if(!window.__wsf&&(!wsNat||window.WebSocket!==wsNat)||PERF.on)return false;if(WSF.ok!=null)return WSF.ok;WSF.ok=false;
  try{const w=WSF.w=new Worker(URL.createObjectURL(new Blob([WSF.src],{type:'text/javascript'})));WSF.ok=true;w.onerror=e=>{if(e&&e.preventDefault)e.preventDefault();WSF.fail()};w.onmessage=WSF.recv;setTimeout(()=>{if(!WSF.got)WSF.fail()},6000)}catch(e){WSF.ok=false}return WSF.ok},
 recv(e){WSF.got=1;for(const x of e.data){const p=WSF.m.get(x[0]);if(!p)continue;try{if(x[1]==='m'){if(p.readyState===1&&p.onmessage)p.onmessage({type:'message',data:x[2],target:p})}else if(x[1]==='o'){if(p.readyState===0){p.readyState=1;if(p.onopen)p.onopen({type:'open',target:p})}}else{WSF.m.delete(x[0]);p._end(x[2],x[3])}}catch(er){erq(er)}}}};
class WSP{constructor(u){this.url=String(u);this.readyState=0;this._t0=Date.now();this.onopen=this.onmessage=this.onclose=this.onerror=null;this._i=++WSF.id;WSF.m.set(this._i,this);if(/binance\.com/.test(this.url))WSA.push(this._t0);WSF.w.postMessage([this._i,'o',this.url])}
 send(d){if(this.readyState===0)throw new DOMException('соединение ещё не открыто','InvalidStateError');if(this.readyState===1&&WSF.w)WSF.w.postMessage([this._i,'s',d])}
 close(){if(this.readyState>1)return;this.readyState=2;if(WSF.w)WSF.w.postMessage([this._i,'x'])}
 _end(code,reason){this.readyState=3;if(this.onclose)this.onclose({type:'close',code,reason,target:this,wasClean:code===1000})}}
const wsBg=u=>WSF.on()?new WSP(u):new WebSocket(u);
function perfReset(){PERF.m={};PERF.t0=performance.now();PERF.lt={n:0,ms:0};PERF.fr=0}
function perfText(){const s=(performance.now()-PERF.t0)/1000,E=Object.entries(PERF.m).sort((a,b)=>b[1].ms-a[1].ms),tot=E.reduce((a,x)=>a+x[1].ms,0);
 return {s,tot,E,fps:PERF.fr/s,txt:`Замер ${Math.round(s)}с · занято ${(tot/s/10).toFixed(1)}% процессора · кадров ${(PERF.fr/s).toFixed(0)}/с · подвисаний ${PERF.lt.n} (${Math.round(PERF.lt.ms)}мс)\n`+E.slice(0,25).map(([k,e])=>`${(e.ms/s/10).toFixed(2)}% · ${(e.n/s).toFixed(1)}/с · макс ${Math.round(e.mx)}мс${e.b?` · ${(e.b/s/1024).toFixed(0)}КБ/с`:''} · ${k}`).join('\n')}}
function perfShow(){let P=document.getElementById('perfp');if(!PERF.on){if(confirm('Включить замер нагрузки? Страница перезагрузится, через 30–60 секунд будет видно, что тормозит.')){localStorage.setItem('perf','1');location.reload()}return}
 if(P){P.remove();return}P=document.createElement('div');P.id='perfp';P.style.cssText='position:fixed;left:12px;bottom:12px;z-index:9999;width:min(760px,95vw);max-height:60vh;overflow:auto;background:#111;color:#ddd;border:1px solid #444;border-radius:12px;padding:10px 12px;font:11.5px/1.5 ui-monospace,monospace;box-shadow:0 20px 50px rgba(0,0,0,.6)';
 P.innerHTML='<div style="display:flex;gap:6px;margin-bottom:6px;font-family:system-ui"><b style="flex:1">🩺 Нагрузка скринера</b><button data-pf="cp">Скопировать</button><button data-pf="rs">Сбросить</button><button data-pf="off">Выключить замер</button><button data-pf="x">✕</button></div><pre style="margin:0;white-space:pre-wrap"></pre>';document.body.appendChild(P);
 P.onclick=e=>{const k=e.target.dataset.pf;if(k==='cp'){navigator.clipboard.writeText(perfText().txt);e.target.textContent='Скопировано'}else if(k==='rs')perfReset();else if(k==='off'){localStorage.removeItem('perf');location.reload()}else if(k==='x')P.remove()};
 const up=()=>{if(!document.getElementById('perfp'))return;P.querySelector('pre').textContent=perfText().txt;PERF._t=window.setTimeout(up,1000)};up()}
addEventListener('keydown',e=>{if(e.ctrlKey&&e.shiftKey&&(e.code==='KeyL'))
{e.preventDefault();perfShow()}});
if(PERF.on)addEventListener('load',()=>setTimeout(perfShow,1500));

