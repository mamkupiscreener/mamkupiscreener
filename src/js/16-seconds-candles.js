// ===== секундные свечи (1с / 5с) из ленты сделок
const SEC=new Map(),SECD=new Set(),SECF={};let secDb=null,secPend=null;
function secIdb(){if(secDb)return secDb;secDb=new Promise(res=>{try{const q=indexedDB.open('mamkupi',1);q.onupgradeneeded=()=>{q.result.createObjectStore('sec')};q.onsuccess=()=>res(q.result);q.onerror=()=>res(null)}catch(e){res(null)}});return secDb}
async function secLoad(s){if(SEC.has(s))return SEC.get(s);const db=await secIdb();let b=[];if(db)b=await new Promise(res=>{try{const q=db.transaction('sec').objectStore('sec').get(s);q.onsuccess=()=>res(q.result||[]);q.onerror=()=>res([])}catch(e){res([])}});
 const cut=Date.now()/1000-4*3600;b=(b||[]).filter(x=>x[0]>=cut);const cur=SEC.get(s);if(cur){const t0=cur.length?cur[0][0]:Infinity;b=b.filter(x=>x[0]<t0).concat(cur)}SEC.set(s,b);return b}
setInterval(async()=>{if(!SECD.size)return;const db=await secIdb();if(!db)return;try{const tx=db.transaction('sec','readwrite'),st=tx.objectStore('sec'),cut=Date.now()/1000-4*3600;SECD.forEach(s=>{const b=SEC.get(s);if(!b)return;while(b.length&&b[0][0]<cut)b.shift();st.put(b,s)});SECD.clear()}catch(e){erq(e)}},30000);
function secAdd(s,p,q,T){if(!(p>0))return;let b=SEC.get(s);if(!b){b=[];SEC.set(s,b);secLoad(s)}const t=Math.floor(T/1000),L=b[b.length-1];
 if(L&&L[0]===t){if(p>L[2])L[2]=p;if(p<L[3])L[3]=p;L[4]=p;L[5]+=q}else if(!L||t>L[0])b.push([t,p,p,p,p,q]);else{const i=b.findIndex(x=>x[0]===t);if(i>=0){const x=b[i];x[2]=Math.max(x[2],p);x[3]=Math.min(x[3],p);x[5]+=q}}
 if(b.length>15000)b.splice(0,b.length-14400);SECD.add(s);if(s===sel&&/s$/.test(tf)){secPend=s;if(!secRaf)secRaf=requestAnimationFrame(secFlush)}}
let secRaf=0;function secFlush(){secRaf=0;const s=secPend;if(s!==sel||!/s$/.test(tf)||!firstT)return;const b=SEC.get(s);if(!b||!b.length)return;const st=TSEC[tf],o=off(),L=b[b.length-1],t0=Math.floor(L[0]/st)*st;let O,H=-Infinity,Lo=Infinity,C,V=0;
 for(let i=b.length-1;i>=0&&b[i][0]>=t0;i--){const x=b[i];O=x[1];if(x[2]>H)H=x[2];if(x[3]<Lo)Lo=x[3];V+=x[5]}C=L[4];const t=t0-o;if(t<lastT-st)return;if(t>lastT){prevT=lastT;lastT=t}bars[t]=[O,H,Lo,C];
 try{cs.update({time:t,open:O,high:H,low:Lo,close:C});vs.update({time:t,value:V,color:vc(C,O)})}catch(e){erq(e)}}
function secAgg(b,st){const out=[];let cur=null;for(const x of b){const t=Math.floor(x[0]/st)*st;if(!cur||cur[0]!==t*1000){cur=[t*1000,x[1],x[2],x[3],x[4],x[5]];out.push(cur)}else{if(x[2]>cur[2])cur[2]=x[2];if(x[3]<cur[3])cur[3]=x[3];cur[4]=x[4];cur[5]+=x[5]}}return out}
async function secK(s,t){let b=await secLoad(s);const now=Date.now()/1000,need=!b.length||b[0][0]>now-90;
 if(need&&!(SECF[s]>Date.now()-300000)&&!(window.bnBan&&bnBan())&&!(window.bnBusy&&bnBusy())){SECF[s]=Date.now();try{const a=await j(`${F}/fapi/v1/aggTrades?symbol=${s}&limit=1000`);const tmp=new Map();
   a.forEach(x=>{const t1=Math.floor(x.T/1000),p=+x.p,q=+x.q;const c=tmp.get(t1);if(c){c[2]=Math.max(c[2],p);c[3]=Math.min(c[3],p);c[4]=p;c[5]+=q}else tmp.set(t1,[t1,p,p,p,p,q])});
   const old=[...tmp.values()].sort((x,y)=>x[0]-y[0]);b=SEC.get(s)||[];const t0=b.length?b[0][0]:Infinity;b=old.filter(x=>x[0]<t0).concat(b);SEC.set(s,b);SECD.add(s)}catch(e){erq(e)}}
 // пустые секунды заполняем ценой закрытия, чтобы график шёл ровно
 const st=TSEC[t]||1,ag=secAgg(b,st);if(!ag.length){const p=D[s]&&D[s].p;return p?[[Math.floor(now/st)*st*1000,p,p,p,p,0]]:[]}const out=[];for(let i=0;i<ag.length;i++){out.push(ag[i]);const nx=ag[i+1];if(nx){let tt=ag[i][0]+st*1000;let g=0;while(tt<nx[0]&&g<600){const c=ag[i][4];out.push([tt,c,c,c,c,0]);tt+=st*1000;g++}}}return out}
// сбор истории по избранным монетам, пока скринер открыт
let secW=null,secWK='',secRL=[],secRT=0;const SECQ=[];
// монеты из списка ершей (первые 12): сделки пишутся заранее, поэтому 5-секундный график открывается сразу с историей
function secRu(){const now=Date.now();if(cfg.lsMode!=='ruff'||cfg.ruSec===false){secRL=[];return}const n=(RU.lst||[]).filter(s=>D[s]).slice(0,8);if(!n.length)return;const add=n.filter(s=>!secRL.includes(s));if(!add.length)return;
 if(secRL.length+add.length<=8)secRL=secRL.concat(add);else{if(now-secRT<6e4)return;secRL=n}   // новые монеты добавляем сразу, а замену набора (переподключение) — не чаще раза в минуту
 secRT=now;add.forEach(s=>{if(secRL.includes(s)&&!SECQ.includes(s))SECQ.push(s)})}
setInterval(async()=>{if(!SECQ.length||document.hidden||(window.bnBg&&bnBg()))return;const s=SECQ.shift();if(!D[s]||s===sel||!secRL.includes(s))return;try{await secK(s,'5s')}catch(e){erq(e)}},15000);   // история сделок весит 20 — не чаще раза в 15 с; дальше сделки пишутся по сокету бесплатно
function secColl(){secRu();const L=[...new Set((cfg.secColl===false?[]:fav.filter(s=>D[s]).slice(0,15)).concat(secRL))],k=L.slice().sort().join();if(k===secWK&&(secW||!L.length))return;if(!secW&&L.length&&!wsOk('sec'))return;secWK=k;if(secW){secW.onclose=null;try{secW.close()}catch(e){erq(e)}secW=null}if(!L.length)return;
 secW=new WebSocket(W+'/stream?streams='+L.map(s=>s.toLowerCase()+'@aggTrade').join('/'));secW.onmessage=e=>{try{const m=JSON.parse(e.data).data;if(m&&m.e==='aggTrade'&&m.s!==sel)secAdd(m.s,+m.p,+m.q,m.T)}catch(_){erq(_)}};secW.onclose=e=>{secW=null;secWK='';setTimeout(secColl,wsBack('sec',3000,e))}}
setInterval(secColl,5000);
const WQ=[];let wBusy=0;
function warm(list,front,maxAge){list.forEach(([s,t])=>{if(!s||/s$/.test(t))return;const c=KC.get(s+t);if(c&&Date.now()-c.at<(maxAge||60000))return;if(WQ.some(x=>x[0]===s&&x[1]===t))return;front?WQ.unshift([s,t]):WQ.push([s,t])});if(WQ.length>80)WQ.length=80;wRun()}
async function wRun(){if(wBusy)return;wBusy=1;while(WQ.length){if(document.hidden||(window.bnBan&&bnBan())||(window.bnBusy&&bnBusy())||!mkLead)break;const [s,t]=WQ.shift();try{await getK(s,t)}catch(e){erq(e)}await new Promise(r=>setTimeout(r,90))}wBusy=0}
const kEnd={};let kMoreBusy=0;
async function kMore(){const s=sel,t=tf,key=s+t,c=KC.get(key);if(/s$/.test(t))return;if(kMoreBusy||!c||!c.k.length||kEnd[key]||c.k.length>=30000)return;kMoreBusy=1;
 try{const first=c.k[0][0],r=await fetch(`${F}/fapi/v1/klines?symbol=${s}&interval=${t}&endTime=${first-1}&limit=1000`);if(!r.ok)throw 0;const raw=await r.json();
  if(s!==sel||t!==tf){kMoreBusy=0;return}if(!raw.length){kEnd[key]=1;kMoreBusy=0;return}const add=raw.map(x=>[+x[0],+x[1],+x[2],+x[3],+x[4],+x[5],x[10]!=null?2*(+x[10])-(+x[7]):NaN]).filter(x=>x[0]<first);if(!add.length){kEnd[key]=1;kMoreBusy=0;return}
  const ts=chart.timeScale(),lr=ts.getVisibleLogicalRange();c.k=add.concat(c.k);drawK(s,c.k,false);if(lr)ts.setVisibleLogicalRange({from:lr.from+add.length,to:lr.to+add.length});if(raw.length<1000)kEnd[key]=1}catch(e){erq(e)}
 setTimeout(()=>{kMoreBusy=0},300)}
function liveK(s,k){const d=D[s];if(!d||!d.p||!k.length)return k;const L=k[k.length-1];if(Date.now()-L[0]>TSEC[tf]*1000)return k;const p=d.p;return k.slice(0,-1).concat([[L[0],L[1],Math.max(L[2],p),Math.min(L[3],p),p,L[5]].concat(L.slice(6))])}
let zoomW=0;
function drawK(s,k,reset){if(reset&&firstT){try{const r=chart.timeScale().getVisibleLogicalRange();if(r)zoomW=Math.max(20,Math.min(1500,r.to-r.from))}catch(e){erq(e)}}if(!k||!k.length)return;const p=dp(D[s]?D[s].p:+k[k.length-1][4]),o=off();bars={};
 const cd=new Array(k.length),vd=new Array(k.length);for(let i=0;i<k.length;i++){const x=k[i],t=x[0]/1000-o;bars[t]=[+x[1],+x[2],+x[3],+x[4]];cd[i]={time:t,open:+x[1],high:+x[2],low:+x[3],close:+x[4]};vd[i]={time:t,value:+x[5],color:vc(x[4],x[1])}}
 const f0=firstT;let sh=0;if(!reset&&f0)while(sh<cd.length&&cd[sh].time<f0)sh++;
 nBars=cd.length;firstT=cd[0].time;lastT=cd[cd.length-1].time;prevT=(cd[cd.length-2]||cd[0]).time;
 cs.applyOptions({priceFormat:{type:'price',precision:p,minMove:Math.pow(10,-p)}});cs.setData(cd);vs.setData(vd);{const C=$('chart');if(reset)C._swStop&&C._swStop();else if(sh&&sh<cd.length)C._swSh&&C._swSh(sh)}
 if(reset){const ts=chart.timeScale(),w=zoomW;ts.applyOptions({rightOffset:cfg.rOff});if(w){const L=cd.length-1+cfg.rOff;ts.setVisibleLogicalRange({from:L-w,to:L})}else{ts.resetTimeScale();ts.scrollToRealTime()}chart.priceScale('right').applyOptions({autoScale:true})}lines();marks();
 if(s===lastOI){for(const m in oc)oiDraw(oc[m]);syncR()}try{cvdSet(s,k)}catch(e){erq(e)}try{vwSet(s,k)}catch(e){erq(e)}vpT=0;}
