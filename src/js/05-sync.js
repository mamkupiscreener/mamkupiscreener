// ===== СИНХРОНИЗАЦИЯ через сервер: призрак, турнир, досье, архив, избранное и настройки — сжатым снимком в базу.
// Раньше побеждал тот, кто сохранил последним: поставили алерт или линию на телефоне — открытый на компьютере скринер через 3 минуты затирал их своим снимком.
// Теперь снимки сливаются: помним отпечатки (syB) последней общей версии и видим, что поменяли здесь, а что — на другом устройстве
const SYK=['cfg','fav','ghost','ghT','dos','arc','pf','ruR','gtEvo'],SYKEEP=['auth','tgT','user','bk','bs'];   // ключи Binance (bk, bs) и токен бота живут только в этом браузере
const SYSET=['al','bl','coinMute','dosSub','rbMute','fsets','ca'],SYMAX=['arcC','ghC'],SYLIN=['rays','tls','lv'];   // наборы, где важен каждый элемент · отметки «история очищена» · линии и уровни: у каждой монеты свой набор
const SYDEV=/View$|[pP]os$|^(mgOn|dmOn2|sw|dw|wbW|lsW|oh|lz|railX|swFix1|pfOpen|syncOff|own|gf)$/;   // открытая вкладка, ширины и места окон — у каждого экрана свои
let syLast='',syBusy=0,syErr='',syT=+(localStorage.getItem('syncT')||0),sySeen=0,syOld=[];
async function syZip(str){const cs=new CompressionStream('gzip'),b=await new Response(new Blob([str]).stream().pipeThrough(cs)).arrayBuffer();let s='';const u=new Uint8Array(b);for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)}
async function syUnzip(b64){const bin=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),ds=new DecompressionStream('gzip');return await new Response(new Blob([bin]).stream().pipeThrough(ds)).text()}
function sySnap(cut){const o={v:1};for(const k of SYK){let v=localStorage.getItem(k);if(v==null)continue;if(k==='cfg'){try{const c=JSON.parse(v);SYKEEP.forEach(x=>delete c[x]);v=JSON.stringify(c)}catch(e){erq(e)}}if(k==='ghost'&&cut){try{const g=JSON.parse(v);g.hist=(g.hist||[]).slice(0,cut);g.hist.forEach((x,i)=>{if(i>=60)delete x.ev});(g.ah||[]).forEach((x,i)=>{if(i>=30)delete x.ev});g.ah=(g.ah||[]).slice(0,500);v=JSON.stringify(g)}catch(e){erq(e)}}if(k==='arc'&&cut){try{v=JSON.stringify(JSON.parse(v).slice(0,cut))}catch(e){erq(e)}}o[k]=v}return JSON.stringify(o)}
async function syPost(p,body){const r=await fetch(WORKER_URL+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({auth:cfg.auth},body||{})),signal:AbortSignal.timeout?AbortSignal.timeout(3e4):undefined});return r.json()}
/* ---- слияние. L — здесь, R — на сервере, B — отпечатки последней общей версии (null — это устройство ещё не сохранялось) */
const syObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const syS=v=>v&&typeof v==='object'?Array.isArray(v)?'['+v.map(syS).join()+']':'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+syS(v[k])).join()+'}':JSON.stringify(v)??'null';
function syH(v){if(v===undefined)return;const s=syS(v);let a=0xdeadbeef,b=0x41c6ce57;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}a^=b>>>15;b^=a>>>13;return (a>>>0).toString(36)+(b>>>0).toString(36)}
function syBase(c,f){const o={};for(const k in c){const v=c[k];if(v===undefined||SYKEEP.includes(k)||SYDEV.test(k)||SYMAX.includes(k))continue;o[k]=SYSET.includes(k)&&Array.isArray(v)?v.map(syH):syObj(v)?Object.fromEntries(Object.entries(v).map(([q,x])=>[q,SYLIN.includes(k)&&Array.isArray(x)?x.map(syH):syH(x)])):syH(v)}return {c:o,f:(f||[]).map(syH)}}
// поменяли только там — берём оттуда; поменяли здесь (или и там, и здесь) — остаётся здешнее; общей версии нет — верим серверу
const syPick=(l,r,h,nb)=>{const a=syH(l),b=syH(r);return a===b?l:nb?(r===undefined?l:r):b!==h&&a===h?r:l};
// набор: добавленное на любом устройстве остаётся, удалённое на любом — пропадает
function sySet(l,r,bh){const L=new Map(l.map(x=>[syH(x),x])),R=new Map(r.map(x=>[syH(x),x])),B=new Set(bh),o=[];for(const [h,x] of L)if(R.has(h)||!B.has(h))o.push(x);for(const [h,x] of R)if(!L.has(h)&&!B.has(h))o.push(x);return o}
function syCfg(L,R,B){const o={},ch=[],nb=!B,bc=B&&B.c||{};for(const k of new Set([...Object.keys(L),...Object.keys(R)])){const l=L[k],r=R[k];if(SYKEEP.includes(k)||SYDEV.test(k)&&(l!==undefined||!nb)){if(l!==undefined)o[k]=l;continue}
  let m;if(SYMAX.includes(k))m=Math.max(+l||0,+r||0);else if(SYSET.includes(k)&&Array.isArray(l||[])&&Array.isArray(r||[]))m=sySet(l||[],r||[],Array.isArray(bc[k])?bc[k]:[]);
  else if(syObj(l)&&syObj(r)){m={};const b=syObj(bc[k])?bc[k]:{};for(const q of new Set([...Object.keys(l),...Object.keys(r)])){const ln=SYLIN.includes(k)&&Array.isArray(l[q]||[])&&Array.isArray(r[q]||[]),x=ln?sySet(l[q]||[],r[q]||[],Array.isArray(b[q])?b[q]:[]):syPick(l[q],r[q],b[q],nb);if(ln?x.length:x!==undefined)m[q]=x}}
  else m=r===undefined?l:syPick(l,r,syObj(bc[k])||Array.isArray(bc[k])?0:bc[k],nb);   // настройки нет в чужом снимке — там старая версия скринера, а не удаление
  if(m!==undefined)o[k]=m;if(syH(m)!==syH(l))ch.push(k)}return {o,ch}}
// история: одна и та же запись узнаётся по id; один сигнал, увиденный двумя устройствами (та же монета, вид и сторона в пределах полутора минут), — одна запись, а не две
function syHist(l,r,id,near,cut,cap,tk){const ok=x=>x&&typeof x==='object'&&(x.t||0)>=cut,N=new Map(),I=new Map();l=l.filter(ok);for(const x of l){I.set(id(x),x);const k=near(x);(N.get(k)||N.set(k,[]).get(k)).push(x.t)}
 const add=[];for(const x of Array.isArray(r)?r:[]){if(!ok(x)||I.has(id(x)))continue;const T=N.get(near(x));if(T&&T.some(t=>Math.abs(t-x.t)<9e4))continue;I.set(id(x),x);add.push(x)}
 return add.length?l.concat(add).sort((a,b)=>b[tk]-a[tk]).slice(0,cap):l}
// открытые сделки призрака: закрытую на другом устройстве убираем, чужие открытые берём только при запуске (o.pos) — у каждой помним, до какого момента по ней уже смотрели цену
function syPos(l,r,H,near,cut,o){const I=new Set(H.map(x=>x.id)),L=l.filter(p=>!I.has(p.id)&&p.t>=cut);if(!o.pos)return L;const J=new Set(L.map(p=>p.id)),N=new Map();for(const x of L.concat(H)){const k=near(x);(N.get(k)||N.set(k,[]).get(k)).push(x.t)}
 return L.map(p=>Object.assign(p,{gf:Math.max(p.gf||0,o.lt)})).concat((Array.isArray(r)?r:[]).filter(p=>p&&p.s&&p.t>=cut&&!I.has(p.id)&&!J.has(p.id)&&!(N.get(near(p))||[]).some(t=>Math.abs(t-p.t)<9e4)).map(p=>Object.assign(p,{gf:o.rt})))}
function syGhost(l,r,cut,o){const id=x=>x.id,nr=x=>x.src+'|'+x.s+'|'+x.dir;let hist=syHist(l.hist||[],r&&r.hist,id,nr,cut,3000,'t1');
 // сделка, которая здесь ещё открыта, закроется здесь сама — такую же с другого устройства не дублируем
 const P=new Map();for(const p of l.pos||[])(P.get(nr(p))||P.set(nr(p),[]).get(nr(p))).push(p);const own=new Set((l.hist||[]).map(id));hist=hist.filter(x=>own.has(x.id)||!(P.get(nr(x))||[]).some(p=>p.id!==x.id&&Math.abs(p.t-x.t)<9e4));
 return {hist,pos:syPos(l.pos||[],r&&r.pos,hist,nr,cut,o)}}
function syDos(L,R){const o={};for(const k of new Set([...Object.keys(L),...Object.keys(R)])){const a=L[k],b=R[k];if(!syObj(b)||!Array.isArray(b.hits)){if(a)o[k]=a;continue}if(!a){o[k]=b;continue}const n=(b.last||0)>(a.last||0)?b:a,f=(b.first||1e15)<(a.first||1e15)?b:a,H=(a.hits||[]).slice();
  for(const h of b.hits){if(!h)continue;const q=H.find(x=>x.s===h.s&&Math.abs(x.t-h.t)<18e5);if(!q)H.push(h);else if(q.r15==null&&h.r15!=null)Object.assign(q,{r5:h.r5,r15:h.r15})}
  const act=Object.assign({},b.act);for(const s in a.act||{})act[s]=Math.max(act[s]||0,a.act[s]);o[k]=Object.assign({},n,{n:f.n,first:f.first,last:Math.max(a.last||0,b.last||0),hits:H.sort((x,y)=>y.t-x.t).slice(0,60),act})}
 // у двух разных роботов не должно оказаться одного имени: младший получает номер
 const U=new Set();for(const d of Object.values(o).sort((x,y)=>(x.first||0)-(y.first||0))){if(U.has(d.n)){const b=String(d.n).replace(/-\d+$/,'');let i=2;while(U.has(b+'-'+i))i++;d.n=b+'-'+i}U.add(d.n)}return o}
function syPf(l,r){if(!syObj(r))return l;const mx=(a,b)=>{const o=Object.assign({},b);for(const k in a||{})o[k]=typeof a[k]==='number'&&typeof o[k]==='number'?Math.max(o[k],a[k]):a[k];return o},un=(a,b)=>[...new Set([...(a||[]),...(Array.isArray(b)?b:[])])],d=(r.day||'')>(l.day||'')?r:l,ach=Object.assign({},r.ach);for(const k in l.ach||{})ach[k]=Math.min(ach[k]||1e15,l.ach[k]);
 return {sec:Math.max(l.sec||0,+r.sec||0),day:d.day||'',daySec:l.day===r.day?Math.max(l.daySec||0,+r.daySec||0):d.daySec||0,days:un(l.days,r.days).sort().slice(-60),st:mx(l.st,r.st),ach,coins:un(l.coins,r.coins),maxL:Math.max(l.maxL||1,+r.maxL||1)}}
const syEvT=(E,id)=>{const o=E.ov[id];if(!o)return 0;if(o.t)return o.t;const g=(E.log||[]).find(x=>x.nn===o.n);return g&&g.t||0};
function syEvo(l,r){if(!syObj(r)||!syObj(r.ov))return l;const o={t:Math.max(l.t||0,+r.t||0),ov:Object.assign({},l.ov),log:l.log||[]};for(const id in r.ov)if(syObj(r.ov[id])&&(!o.ov[id]||(+r.ov[id].gen||0)>(o.ov[id].gen||0)))o.ov[id]=r.ov[id];
 const T=new Set(o.log.map(x=>x.t));o.log=o.log.concat((Array.isArray(r.log)?r.log:[]).filter(x=>x&&!T.has(x.t))).sort((a,b)=>b.t-a.t).slice(0,20);return o}
function syRu(l,r){const K=new Map(l.map(x=>[x.s+x.t,x])),done=x=>x.st!=='w'&&x.st!=='i';for(const x of Array.isArray(r)?r:[]){if(!x||!x.s)continue;const q=K.get(x.s+x.t);if(!q||!done(q)&&done(x))K.set(x.s+x.t,x)}return [...K.values()].sort((a,b)=>a.t-b.t).slice(-500)}
// всё вместе. o: {pos — брать открытые сделки, lt — до какого момента здесь смотрели цену, rt — когда сохранён снимок сервера}
function syMrg(L,R,B,o){const C=R.cfg?syCfg(L.cfg,R.cfg,B):{o:L.cfg,ch:[]},M={cfg:C.o,ch:C.ch,fav:Array.isArray(R.fav)?sySet(L.fav,R.fav.filter(x=>typeof x==='string'),B?B.f:[]):L.fav},gc=M.cfg.ghC||0;
 M.arc=syHist(L.arc,R.arc,x=>x.t+'|'+x.k+'|'+x.s,x=>x.k+'|'+x.s+'|'+x.dir,M.cfg.arcC||0,3000,'t');const g=syObj(R.ghost)?R.ghost:{};M.ghost=Object.assign({},L.ghost,syGhost(L.ghost,g,gc,o));
 if(L.ghost.ah||g.ah)M.ghost.ah=syHist(L.ghost.ah||[],g.ah,x=>x.id,x=>x.s+'|'+x.bu+'|'+x.se,gc,1500,'t1');if(L.ghost.ap||g.ap&&o.pos)M.ghost.ap=(L.ghost.ap||[]).length||!o.pos?L.ghost.ap||[]:g.ap;
 M.gtEvo=syEvo(L.gtEvo,R.gtEvo);M.ghT={};const T=syObj(R.ghT)?R.ghT:{};for(const id of new Set([...Object.keys(L.ghT),...Object.keys(T)])){const x=syGhost(L.ghT[id]||{pos:[],hist:[]},syObj(T[id])?T[id]:null,Math.max(gc,syEvT(M.gtEvo,id)),o);x.hist=x.hist.slice(0,1500);M.ghT[id]=x}
 M.dos=syObj(R.dos)?syDos(L.dos,R.dos):L.dos;M.pf=syPf(L.pf,R.pf);M.ruR=syRu(L.ruR,R.ruR);return M}
const syHere=()=>({cfg:JSON.parse(JSON.stringify(cfg)),fav,ghost:GH,ghT:GTS,dos:DOS,arc:ARC,gtEvo:GTE,ruR:RST.L,pf:{sec:PF.sec,day:PF.day,daySec:PF.daySec,days:PF.days||[],st:PF.st||{},ach:PF.ach||{},coins:PF.coins||[],maxL:PF.maxL||1}});
function syRead(o){const R={};for(const k of SYK)if(typeof o[k]==='string')try{R[k]=JSON.parse(o[k])}catch(e){erq(e)}if(R.cfg)R.cfg=syObj(R.cfg)?cfgFit(R.cfg):undefined;return R}
const syBGet=()=>{try{const b=JSON.parse(localStorage.getItem('syB')||'null');return b&&syObj(b.c)&&Array.isArray(b.f)?b:null}catch(e){return null}};
function syMark(t,R){syT=t;localStorage.setItem('syncT',String(t));localStorage.setItem('syB',JSON.stringify(syBase(R.cfg||{},R.fav)))}
function syPut(M){for(const k of M.ch)if(M.cfg[k]===undefined)delete cfg[k];else cfg[k]=M.cfg[k];fav=M.fav;GH=Object.assign(GH,M.ghost);for(const id in M.ghT)GTS[id]=Object.assign(GTS[id]||{},M.ghT[id]);ARC=M.arc;RST.L=M.ruR;Object.assign(PF,M.pf);Object.assign(DOS,M.dos);
 for(const g of GTD){const a=M.gtEvo.ov[g.id];if(a&&a!==GTE.ov[g.id]&&!g.fixed){GTP.forEach(k=>delete g[k]);Object.assign(g,a)}}GTE=M.gtEvo;
 save();ghSave();gtSave();dosSave();pfSave();lsPut('arc',ARC,i=>{const n=[1500,700,300,100][i];if(!n)return false;ARC.length=Math.min(ARC.length,n);return true});lsPut('ruR',RST.L);lsPut('gtEvo',GTE)}
const SYQUIET=/^(rsF|rdF|sgF|pmF|pmTab|dosF|ocTab0?|gmTab0|dgTab|abTab|abMode|abQ|abMore|ghTab|ghJv|ghPer|gtPer|ghjS|ghjD|ruStO|mgMode|lsMode|easy|seenV|cv|clean0|ui2|tourDone|ghArbCl1|sgMig|wmMig|whChM|astOn|user|botName|botId)$/;   // мелочи вроде открытой подвкладки сливаем молча
const syWhat=(M,fv)=>{const n={al:'алерты',rays:'линии',tls:'линии',lv:'уровни',bl:'чёрный список',fsets:'фильтры',ca:'свои условия',coinMute:'монеты без алертов'},s=new Set(M.ch.filter(k=>!SYMAX.includes(k)&&!SYQUIET.test(k)).map(k=>n[k]||'настройки'));if(fv)s.add('избранное');return [...s]};
// настройки поменялись не здесь (другое устройство или другое окно) — показать их, не перезагружая страницу
function syShow(oi=1){try{volUI();if(oi)oiBuild(1);lines()}catch(e){erq(e)}dirty=1;ord='';hh='';try{hdr();applyTheme();theme();syncBtns();vSync();easyApply()}catch(e){erq(e)}if(!$('cfg').hidden)cfgUI(1)}
// сервер новее: другое устройство сохранило своё. Сливаем прямо на ходу, без перезагрузки
async function syJoin(){const r=await syPost('/sync/get');if(!r.ok||!r.data)throw new Error(r.error||'нет снимка');const R=syRead(JSON.parse(await syUnzip(r.data)));if(gapBusy)return false;const f0=syS(fav),M=syMrg(syHere(),R,syBGet(),{pos:0});syPut(M);syMark(+r.t,R);const w=syWhat(M,syS(fav)!==f0);
 if(w.length){syShow();toast('☁ С другого устройства: '+w.join(', '))}return true}
async function syPush(force){if(!force&&!syT&&cfg.auth&&!cfg.syncOff)return syPull();   // в этом браузере ещё ничего не загружали — сначала смотрим, нет ли настроек на сервере, чтобы не затереть их чистыми
 if(!WORKER_URL||!cfg.auth||cfg.syncOff||syBusy||typeof CompressionStream==='undefined')return;syBusy=1;syT=Math.max(syT,+(localStorage.getItem('syncT')||0));
 try{for(let n=0;n<3;n++){let s=sySnap(),z=await syZip(s);if(z.length>1.8e6){z=await syZip(sySnap(1500));if(z.length>1.8e6)z=await syZip(sySnap(500))}
  if(!force&&!n&&z===syLast)break;const r=await syPost('/sync/put',{data:z,base:syT});if(r.ok){syLast=z;const o=JSON.parse(s);syMark(r.t,{cfg:JSON.parse(o.cfg||'{}'),fav:JSON.parse(o.fav||'[]')});syErr='';sySeen=Date.now();break}
  if(r.error!=='newer'){syErr=r.error==='not found'?'обновите воркер до версии 18':(r.error||'ошибка');break}if(!await syJoin())break}}catch(e){erq(e);syErr='нет связи с сервером'}finally{syBusy=0}syUI()}
// old — номер старой копии с сервера (1 — вчерашняя, 2 — ещё раньше): она заменяет всё целиком
async function syPull(ask,old){if(!WORKER_URL||!cfg.auth||syBusy||typeof DecompressionStream==='undefined')return;try{const info=await syPost('/sync/info');if(!info.ok){syErr=info.error==='not found'?'обновите воркер до версии 18':(info.error||'ошибка');syUI();return}syOld=Array.isArray(info.old)?info.old:[];sySeen=Date.now();if(info.none){syPush(1);return}
  if(!ask&&info.t<=syT){syUI();return}const when=old?syOld[old-1]:info.t;if(ask&&!confirm('Загрузить данные с сервера (сохранены '+new Date(when).toLocaleString('ru-RU')+')? Данные в этом браузере заменятся.'))return;
  // другое устройство работает прямо сейчас — свои сделки оно ведёт само: берём правки и историю на ходу, без перезагрузки
  if(!ask&&syBGet()&&Date.now()-info.t<27e4){syBusy=1;try{await syJoin();syErr=''}finally{syBusy=0}syUI();return}
  const r=await syPost('/sync/get',old?{old}:{});if(!r.ok||!r.data)return;const o=JSON.parse(await syUnzip(r.data)),R=syRead(o),put={};
  if(ask)for(const k of SYK){if(o[k]==null)continue;let v=o[k];if(k==='cfg'){const c=R.cfg;if(!c)continue;SYKEEP.forEach(x=>{if(cfg[x]!=null)c[x]=cfg[x];else delete c[x]});v=JSON.stringify(c)}put[k]=v}
  else{const M=syMrg(syHere(),R,syBGet(),{pos:1,lt:GAPT||Date.now(),rt:+r.t});for(const k of SYK)if(M[k])put[k]=JSON.stringify(M[k])}
  for(const k in put)localStorage.setItem(k,put[k]);
  if(+r.t)localStorage.setItem('ghLt',String(ask?r.t:Math.min(+r.t,GAPT||+r.t)));   // сделки призрака пришли такими, какими были в момент сохранения, — с него и доигрываем
  syMark(+info.t,R);Storage.prototype.setItem=function(){};toast('☁ Данные загружены с сервера — перезагружаю скринер');setTimeout(()=>location.reload(),600)}catch(e){erq(e);syErr='не удалось загрузить: '+e.message;syUI()}}
// поменяли настройку, алерт, линию или избранное с последнего сохранения?
function syDirty(){const b=syBGet();return !b||syS(syBase(JSON.parse(JSON.stringify(cfg)),fav))!==syS({c:b.c,f:b.f})}
function syUI(){const el=$('systat');if(el)el.textContent=cfg.syncOff?'выключено':syErr?'⚠ '+syErr:syT?'сохранено '+new Date(syT).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'ещё не сохранялось';
 const c=$('syold');if(c)c.innerHTML=syOld.map((t,i)=>`<button class="btn" data-sypull="${i+2}">${new Date(+t).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</button>`).join(' ')||'<span class="mut">появятся через сутки</span>'}
const syCan=()=>!!(cfg.auth&&!cfg.syncOff&&WORKER_URL);
setTimeout(()=>{if(syCan())syPull()},1200);setInterval(()=>{if(!document.hidden)syPush()},3*6e4);setTimeout(()=>syPush(),90000);
// правку сохраняем быстро (через 20–40 с, когда человек перестал менять), а не через 3 минуты: иначе закрыли вкладку — и на другом устройстве её нет
let syQ='',syQL='',syQT=0;setInterval(()=>{if(document.hidden||!syCan()||!syT||syBusy||Date.now()-syQT<6e4)return;try{if(!syDirty()){syQ='';return}const h=syH([JSON.parse(JSON.stringify(cfg)),fav]);if(h===syQL)return;if(h!==syQ){syQ=h;return}syQ='';syQL=h;syQT=Date.now();syPush()}catch(e){erq(e)}},20000);
document.addEventListener('visibilitychange',()=>{if(!syCan()||!syT)return;try{if(document.hidden){if(syDirty())syPush()}else if(Date.now()-sySeen>6e4)syLook()}catch(e){erq(e)}});
// вернулись к вкладке — смотрим, не сохранило ли что-то другое устройство
async function syLook(){if(syBusy)return;sySeen=Date.now();try{const i=await syPost('/sync/info');if(!i.ok||i.none)return;syT=Math.max(syT,+(localStorage.getItem('syncT')||0));if(i.t<=syT||syBusy)return;syBusy=1;try{await syJoin()}finally{syBusy=0}syUI()}catch(e){erq(e)}}
