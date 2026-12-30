// ===== секундные свечи (1с / 5с) из ленты сделок
const SEC=new Map(),SECD=new Set(),SECF={};let secDb=null,secPend=null;
function secIdb(){if(secDb)return secDb;secDb=new Promise(res=>{try{const q=indexedDB.open('mamkupi',1);q.onupgradeneeded=()=>{q.result.createObjectStore('sec')};q.onsuccess=()=>res(q.result);q.onerror=()=>res(null)}catch(e){res(null)}});return secDb}
// строка секунды: [время, открытие, макс, мин, закрытие, объём, номер первой сделки, номер последней, дельта в $ (купили по рынку минус продали)]. Биржа нумерует сделки подряд:
// номера идут без пропуска — на рынке было тихо, с пропуском — скринер эти сделки не видел (смотрели другую монету, был закрыт)
const secHole=(x,y)=>x[7]>0&&y[6]>0?y[6]>x[7]+1:y[0]-x[0]>60;
function secJoin(A,B){if(!A.length)return B;if(!B.length)return A;const m=new Map();for(const x of A)m.set(x[0],x);for(const x of B){const y=m.get(x[0]);if(!y||x[5]>=y[5])m.set(x[0],x)}return [...m.values()].sort((x,y)=>x[0]-y[0])}
// запись монеты читаем один раз. Раньше первая же сделка заводила пустой список, запись после этого не читалась, а через 30 секунд затиралась им
const SECL=new Map(),SECR=new Set();
function secLoad(s){let q=SECL.get(s);if(!q)SECL.set(s,q=secRead(s));return q.then(()=>SEC.get(s)||[])}
async function secRead(s){const db=await secIdb();let b=[];if(db)b=await new Promise(res=>{try{const q=db.transaction('sec').objectStore('sec').get(s);q.onsuccess=()=>res(q.result||[]);q.onerror=()=>res([])}catch(e){res([])}});
 const cut=Date.now()/1000-4*3600;b=(b||[]).filter(x=>x[0]>=cut);SEC.set(s,secJoin(b,SEC.get(s)||[]));SECR.add(s)}
async function secSave(){if(!SECD.size)return;const db=await secIdb();if(!db)return;try{const tx=db.transaction('sec','readwrite'),st=tx.objectStore('sec'),cut=Date.now()/1000-4*3600;SECD.forEach(s=>{const b=SEC.get(s);if(b&&!SECR.has(s))return;SECD.delete(s);if(!b)return;let i=0;while(i<b.length&&b[i][0]<cut)i++;if(i)b.splice(0,i);st.put(b,s)})}catch(e){erq(e)}}
setInterval(secSave,30000);
// записи монет, которые не открывали больше 4 часов, уже не нужны, а место в браузере занимали навсегда
async function secTrim(){const db=await secIdb();if(!db)return;await new Promise(res=>{try{const cut=Date.now()/1000-4*3600,q=db.transaction('sec','readwrite').objectStore('sec').openCursor();q.onerror=()=>res();q.onsuccess=()=>{const c=q.result;if(!c)return res();const v=c.value,L=Array.isArray(v)&&v[v.length-1];if(!L||!(L[0]>=cut))c.delete();c.continue()}}catch(e){erq(e);res()}})}
setTimeout(secTrim,90000);
// связь мигнула, пока смотрели секундный график: номера сделок перескочили — докачиваем пропущенное, но не чаще раза в минуту
let secMT=0;function secMiss(s){if(secMT)return;secMT=setTimeout(()=>{secMT=0;const t=tf;if(s!==sel||!/s$/.test(t))return;secK(s,t,1).then(k=>{if(s===sel&&t===tf)drawK(s,k,false)}).catch(()=>{})},Math.max(1500,(SECF[s]||0)+61000-Date.now()))}
function secAdd(s,p,q,T,a,sell){if(!(p>0))return;a=+a||0;const dl=sell?-p*q:p*q;let b=SEC.get(s);if(!b){b=[];SEC.set(s,b);secLoad(s)}const t=Math.floor(T/1000),L=b[b.length-1];if(L&&a>0&&a<=L[7])return;   // эту сделку уже посчитали — пришла вторым потоком
 if(L&&a>0&&L[7]>0&&a>L[7]+1&&s===sel&&/s$/.test(tf))secMiss(s);
 if(L&&L[0]===t){if(p>L[2])L[2]=p;if(p<L[3])L[3]=p;L[4]=p;L[5]+=q;if(a)L[7]=a;L[8]=(L[8]||0)+dl}else if(!L||t>L[0])b.push([t,p,p,p,p,q,a,a,dl]);else{const i=b.findIndex(x=>x[0]===t);if(i>=0){const x=b[i];x[2]=Math.max(x[2],p);x[3]=Math.min(x[3],p);x[5]+=q;x[8]=(x[8]||0)+dl}}
 if(b.length>15000)b.splice(0,b.length-14400);SECD.add(s);if(s===sel&&/s$/.test(tf)){secPend=s;if(!secRaf)secRaf=requestAnimationFrame(secFlush)}}
let secRaf=0;function secFlush(){secRaf=0;const s=secPend;if(s!==sel||!/s$/.test(tf)||!firstT||DK!==s+tf)return;const b=SEC.get(s);if(!b||!b.length)return;const o=off(),t0=lastT+o;let i=b.length-1;while(i>0&&b[i-1][0]>=t0)i--;
 // рисуем всё, что накопилось после последней свечи: тихие секунды и секунды, пока вкладка была в фоне, раньше выпадали с живого графика
 try{for(const x of secRows(s,tf,b.slice(i))){const t=x[0]/1000-o;if(t<lastT)continue;if(t>lastT){prevT=lastT;lastT=t;nBars++}bars[t]=[x[1],x[2],x[3],x[4]];
  cs.update({time:t,open:x[1],high:x[2],low:x[3],close:x[4]});vs.update({time:t,value:x[5],color:vc(x[4],x[1])});vwLive({t:x[0],h:x[2],l:x[3],c:x[4],v:x[5]},t);cvdLive({Q:(x[6]||0)/2,q:0},t)}}catch(e){erq(e)}}
// свечи, по которым считать слои графика: у секундных они не в общем кэше, а в записи сделок
const kNow=s=>/s$/.test(tf)?secRows(s,tf):(KC.get(s+tf)||{}).k;
function secAgg(b,st,H){const out=[];let cur=null,pr=null;for(const x of b){const t=Math.floor(x[0]/st)*st;if(H&&pr&&secHole(pr,x))H.add(t*1000);pr=x;if(!cur||cur[0]!==t*1000){cur=[t*1000,x[1],x[2],x[3],x[4],x[5],x[8]||0];out.push(cur)}else{if(x[2]>cur[2])cur[2]=x[2];if(x[3]<cur[3])cur[3]=x[3];cur[4]=x[4];cur[5]+=x[5];cur[6]+=x[8]||0}}return out}
// докачать нужно, если истории почти нет или последняя сделка старая, а поток по монете не шёл (вернулись к ней с другой монеты)
const secOld=(s,b,now)=>b[b.length-1][0]<now-5&&!(secW&&secWK.split(',').includes(s));
async function secK(s,t,miss){let b=await secLoad(s);const now=Date.now()/1000,need=!b.length||b[0][0]>now-90,old=!need&&(!!miss||secOld(s,b,now));
 if((need||old)&&!(SECF[s]>Date.now()-(old?6e4:300000))&&!(window.bnBan&&bnBan())&&!(window.bnBusy&&bnBusy())){SECF[s]=Date.now();try{const a=await j(`${F}/fapi/v1/aggTrades?symbol=${s}&limit=1000`);const tmp=new Map();
   a.forEach(x=>{const t1=Math.floor(x.T/1000),p=+x.p,q=+x.q,a=+x.a||0,dl=x.m?-p*q:p*q;const c=tmp.get(t1);if(c){c[2]=Math.max(c[2],p);c[3]=Math.min(c[3],p);c[4]=p;c[5]+=q;c[7]=a;c[8]+=dl}else tmp.set(t1,[t1,p,p,p,p,q,a,a,dl])});
   b=secJoin([...tmp.values()].sort((x,y)=>x[0]-y[0]),SEC.get(s)||[]);SEC.set(s,b);SECD.add(s)}catch(e){erq(e)}}
 return secRows(s,t)}
// строки секундного графика из записи: тихие секунды заполняем ценой закрытия, чтобы график шёл ровно. Пропуск, когда скринер сделок не видел, ровной линией не рисуем: цена в это время ходила
function secRows(s,t,part){const b=part||SEC.get(s)||[],now=Date.now()/1000,st=TSEC[t]||1,H=new Set(),ag=secAgg(b,st,H);if(!ag.length){const p=D[s]&&D[s].p;return p?[[Math.floor(now/st)*st*1000,p,p,p,p,0]]:[]}const out=[];for(let i=0;i<ag.length;i++){out.push(ag[i]);const nx=ag[i+1];if(nx&&!H.has(nx[0])){let tt=ag[i][0]+st*1000;let g=0;while(tt<nx[0]&&g<600){const c=ag[i][4];out.push([tt,c,c,c,c,0]);tt+=st*1000;g++}}}return out}
// сбор истории по избранным монетам, пока скринер открыт
let secW=null,secWK='',secRL=[],secRT=0;const SECQ=[];
// монеты из списка ершей (первые 12): сделки пишутся заранее, поэтому 5-секундный график открывается сразу с историей
function secRu(){const now=Date.now();if(cfg.lsMode!=='ruff'||cfg.ruSec===false){secRL=[];return}const n=(RU.lst||[]).filter(s=>D[s]).slice(0,8);if(!n.length)return;const add=n.filter(s=>!secRL.includes(s));if(!add.length)return;
 if(secRL.length+add.length<=8)secRL=secRL.concat(add);else{if(now-secRT<6e4)return;secRL=n}   // новые монеты добавляем сразу, а замену набора (переподключение) — не чаще раза в минуту
 secRT=now;add.forEach(s=>{if(secRL.includes(s)&&!SECQ.includes(s))SECQ.push(s)})}
setInterval(async()=>{if(!SECQ.length||document.hidden||(window.bnBg&&bnBg()))return;const s=SECQ.shift();if(!D[s]||s===sel||!secRL.includes(s))return;try{await secK(s,'5s')}catch(e){erq(e)}},15000);   // история сделок весит 20 — не чаще раза в 15 с; дальше сделки пишутся по сокету бесплатно
function secColl(){secRu();const L=[...new Set((cfg.secColl===false?[]:fav.filter(s=>D[s]).slice(0,15)).concat(secRL))],k=L.slice().sort().join();if(k===secWK&&(secW||!L.length))return;if(!secW&&L.length&&!wsOk('sec'))return;secWK=k;if(secW){secW.onclose=null;try{secW.close()}catch(e){erq(e)}secW=null}if(!L.length)return;
 secW=new WebSocket(W+'/stream?streams='+L.map(s=>s.toLowerCase()+'@aggTrade').join('/'));secW.onmessage=e=>{try{const m=JSON.parse(e.data).data;if(m&&m.e==='aggTrade'&&m.s!==sel)secAdd(m.s,+m.p,+m.q,m.T,m.a,m.m)}catch(_){erq(_)}};secW.onclose=e=>{secW=null;secWK='';setTimeout(secColl,wsBack('sec',3000,e))}}
setInterval(secColl,5000);
const WQ=[];let wBusy=0;
function warm(list,front,maxAge){list.forEach(([s,t])=>{if(!s||/s$/.test(t))return;const c=KC.get(s+t);if(c&&Date.now()-c.at<(maxAge||60000))return;if(WQ.some(x=>x[0]===s&&x[1]===t))return;front?WQ.unshift([s,t]):WQ.push([s,t])});if(WQ.length>80)WQ.length=80;wRun()}
async function wRun(){if(wBusy)return;wBusy=1;while(WQ.length){if(document.hidden||(window.bnBan&&bnBan())||(window.bnBusy&&bnBusy())||!mkLead)break;const [s,t]=WQ.shift();try{await getK(s,t)}catch(e){erq(e)}await new Promise(r=>setTimeout(r,90))}wBusy=0}
const kEnd={};let kMoreBusy=0;
async function kMore(){const s=sel,t=tf,key=s+t;let c=KC.get(key);if(/s$/.test(t))return;if(kMoreBusy||!c||!c.k.length||kEnd[key]||c.k.length>=30000)return;kMoreBusy=1;
 try{const first=c.k[0][0],r=await fetch(`${F}/fapi/v1/klines?symbol=${s}&interval=${t}&endTime=${first-1}&limit=1000`);if(!r.ok)throw 0;const raw=await r.json();
  if(s!==sel||t!==tf){kMoreBusy=0;return}c=KC.get(key)||c;/* пока качали историю, свечи могли обновиться: дописываем к новым, а не к выброшенным */if(!raw.length){kEnd[key]=1;kMoreBusy=0;return}const add=raw.map(x=>[+x[0],+x[1],+x[2],+x[3],+x[4],+x[5],x[10]!=null?2*(+x[10])-(+x[7]):NaN]).filter(x=>x[0]<c.k[0][0]);if(!add.length){kEnd[key]=1;kMoreBusy=0;return}
  const ts=chart.timeScale(),lr=ts.getVisibleLogicalRange();c.k=add.concat(c.k);drawK(s,c.k,false);if(lr)ts.setVisibleLogicalRange({from:lr.from+add.length,to:lr.to+add.length});if(raw.length<1000)kEnd[key]=1}catch(e){erq(e)}
 setTimeout(()=>{kMoreBusy=0},300)}
function liveK(s,k){const d=D[s];if(!d||!d.p||!k.length)return k;const L=k[k.length-1];if(Date.now()-L[0]>TSEC[tf]*1000)return k;const p=d.p;return k.slice(0,-1).concat([[L[0],L[1],Math.max(L[2],p),Math.min(L[3],p),p,L[5]].concat(L.slice(6))])}
let zoomW=0,DK='';   // DK — для какой монеты и таймфрейма нарисован график: живые свечи других на него не попадают
function drawK(s,k,reset){if(reset&&firstT){try{const r=chart.timeScale().getVisibleLogicalRange();if(r)zoomW=Math.max(20,Math.min(1500,r.to-r.from))}catch(e){erq(e)}}if(!k||!k.length)return;const p=dp(D[s]?D[s].p:+k[k.length-1][4]),o=off();bars={};if(DK!==s+tf){laClr();DK=s+tf}
 const cd=new Array(k.length),vd=new Array(k.length);for(let i=0;i<k.length;i++){const x=k[i],t=x[0]/1000-o;bars[t]=[+x[1],+x[2],+x[3],+x[4]];cd[i]={time:t,open:+x[1],high:+x[2],low:+x[3],close:+x[4]};vd[i]={time:t,value:+x[5],color:vc(x[4],x[1])}}
 const f0=firstT;let sh=0;if(!reset&&f0)while(sh<cd.length&&cd[sh].time<f0)sh++;
 nBars=cd.length;firstT=cd[0].time;lastT=cd[cd.length-1].time;prevT=(cd[cd.length-2]||cd[0]).time;
 cs.applyOptions({priceFormat:pFmt(p)});cs.setData(cd);vs.setData(vd);{const C=$('chart');if(reset)C._swStop&&C._swStop();else if(sh&&sh<cd.length)C._swSh&&C._swSh(sh)}
 if(reset){const ts=chart.timeScale(),w=zoomW;ts.applyOptions({rightOffset:cfg.rOff});if(w){const L=cd.length-1+cfg.rOff;ts.setVisibleLogicalRange({from:L-w,to:L})}else{ts.resetTimeScale();ts.scrollToRealTime()}chart.priceScale('right').applyOptions({autoScale:true})}lines();marks();
 if(s===lastOI){for(const m in oc)oiDraw(oc[m]);syncR()}try{cvdSet(s,k)}catch(e){erq(e)}try{vwSet(s,k)}catch(e){erq(e)}vpT=0;}
