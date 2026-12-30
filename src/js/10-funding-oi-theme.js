// ===== ПЕРЕКОС ФАНДИНГА ПЕРЕД ВЫПЛАТОЙ: большой фандинг и до выплаты меньше 10 минут — перед выплатой цену часто двигают против переплачивающей стороны
const FRAL={};
let FRC=lsGet('frc',{});
function frAlChk(){if(cfg.frAl===false||!mkLead)return;const thr=(cfg.frAlP||.1)/100,now=Date.now();
 // за один проход — не больше трёх самых перекошенных, остальные помечаем, чтобы не капали по одному
 const L=Object.values(D).filter(d=>d.fr!=null&&d.nf&&Math.abs(d.fr)>=thr&&okS(d)&&d.nf-now>0&&d.nf-now<=10*6e4&&!FRAL[d.s+d.nf]).sort((a,b)=>Math.abs(b.fr)-Math.abs(a.fr));L.forEach(d=>FRAL[d.s+d.nf]=now);
 // по одной монете — не чаще раза в 4 часа, если перекос не вырос в полтора раза (у монет с часовым фандингом алерт шёл каждую выплату)
 const L2=L.filter(d=>{const c=FRC[d.s];return !(c&&now-c.t<4*36e5&&Math.abs(d.fr)<c.a*1.5)});L2.slice(0,3).forEach(d=>FRC[d.s]={t:now,a:Math.abs(d.fr)});try{localStorage.setItem('frc',JSON.stringify(FRC))}catch(e){erq(e)}
 for(const d of L2.slice(0,3)){const left=d.nf-now;
  const c=d.s.replace('USDT',''),neg=d.fr<0,m=Math.max(1,Math.round(left/6e4)),txt=`Фандинг ${pcS(d.fr*100,3)} — выплата через ${m} мин: ${neg?'шорты платят лонгам':'лонги платят шортам'}`;
  try{arch('fr',d.s,txt,neg?1:-1)}catch(e){erq(e)}toast(`💸 ${c}: ${txt}`,d.s,15000);try{sfx(cfg.sAl)}catch(e){erq(e)}
  if(cfg.frTg===true){try{const cc=tgCard(d,`💸 <b>Перекос фандинга</b> <code>${hx(c)}</code> ${pcS(d.fr*100,3)} — выплата через ${m} мин\n${neg?'Шорты платят лонгам: перед выплатой шорты часто закрывают — возможен вынос вверх':'Лонги платят шортам: перед выплатой лонги часто закрывают — возможен пролив'}`);tgSend(cc.text,0,cc.kb,'fr')}catch(e){erq(e)}}}
 for(const k in FRAL)if(now-FRAL[k]>12*36e5)delete FRAL[k]}
const arr=r=>{if(!Array.isArray(r))throw new Error(r.msg||'ошибка');return r};
let oiAcc=lsGet('oiacc',{});for(const k in oiAcc)if(!k.startsWith('astnh')&&!Array.isArray(oiAcc[k])||k.startsWith('bgx')&&oiAcc[k].some(z=>!z||z[1]>5e6))delete oiAcc[k];let oiAccT=0;
for(const k of Object.keys(oiAcc))if(/^(bgt|hl)[^a-z]/.test(k)){oiAcc['1'+k]=oiAcc[k].map(z=>[z[0],z[1]/2]);delete oiAcc[k]}   // накоплено до поправки «одна сторона» — чтобы на графике не было ступеньки вниз вдвое
function oiAccSave(){if(Date.now()-oiAccT<20000)return;oiAccT=Date.now();const lim=Date.now()-24*36e5;for(const k in oiAcc){oiAcc[k]=oiAcc[k].filter(x=>x[0]>lim);if(!oiAcc[k].length)delete oiAcc[k]}try{localStorage.setItem('oiacc',JSON.stringify(oiAcc))}catch(e){erq(e)}}
// запрос к бирже: сначала напрямую, при запрете браузера — через воркер. У воркера дневной лимит запросов общий с ботом, поэтому зря его не тратим:
// «такой монеты нет» (400/404) — ответ окончательный; раздел биржи, который трижды подряд не пустил напрямую, а через воркер ответил, 10 минут идёт сразу через воркер.
// Считаем по разделам, а не по бирже целиком: у OKX браузеру закрыта только история ОИ, и раньше за ней в воркер на 10 минут уходили и цены, и стаканы. Воркер трижды не смог — пауза от 30 с до 5 минут
const JXH={};let jxW=0;const jxK=u=>{try{const x=new URL(u);return x.host+x.pathname.split('/').slice(0,4).join('/')}catch(e){return ''}},jxVia=u=>(JXH[jxK(u)]||{skip:0}).skip>Date.now();
async function jx(u,opt){const k=jxK(u),H=JXH[k]||(JXH[k]={n:0,skip:0,pn:0,wait:0});let er=null,shut=false;
 if(H.skip<=Date.now()){let r=null;try{r=await fetch(u,opt)}catch(e){er=e;shut=true}
  if(r){H.n=0;if(r.ok)return await r.json();er=new Error('HTTP '+r.status);if(r.status===400||r.status===404)throw er}}
 if(!WORKER_URL)throw er||new Error('нет связи');if(Math.max(H.wait,jxW)>Date.now())throw new Error('биржа не отвечает');
 let r=null;try{r=await fetch(WORKER_URL+'/px?u='+encodeURIComponent(u),opt&&opt.method==='POST'?{method:'POST',headers:{'Content-Type':'application/json'},body:opt.body}:undefined)}catch(e){er=e}
 if(r&&r.ok){H.pn=0;if(shut&&++H.n>=3){H.n=0;H.skip=Date.now()+6e5}return r.json()}
 if(r&&r.status===429)jxW=Date.now()+6e4;else if(!r||r.status!==400&&r.status!==404){if(++H.pn>=3)H.wait=Date.now()+Math.min(3e5,3e4*2**(H.pn-3))}throw new Error('прокси '+(r?r.status:'недоступен'))}
const OIC=new Map();let oiLayT=0;
function oiLay(){if(oiLayT)return;oiLayT=requestAnimationFrame(()=>{oiLayT=0;try{const N=$('oin');if(N&&Object.values(oc).some(o=>o.a))N.textContent='';layoutOI();syncR();oiWaitNote()}catch(e){erq(e)}})}
function oiGetC(e,s,ttl){const k=e+'|'+s,c=OIC.get(k),now=Date.now();if(c&&c.a&&(c.p||now-c.t<(ttl||25000)))return Promise.resolve(c.a);if(c&&c.p)return c.p;
 const p=Promise.race([oiGet(e,s),new Promise((_,rj)=>setTimeout(()=>rj(new Error('биржа долго отвечает')),7000))]).then(a=>{OIC.set(k,{t:Date.now(),a});if(OIC.size>400)OIC.delete(OIC.keys().next().value);return a},er=>{if(c&&c.a){OIC.set(k,c);delete c.p;return c.a}OIC.delete(k);throw er});
 if(c&&c.a){c.p=p;return Promise.resolve(c.a)}OIC.set(k,{t:0,p});return p}
let oiHvT=0;$('tb').addEventListener('mouseover',e=>{const tr=e.target.closest('tr[data-s]');if(!tr)return;clearTimeout(oiHvT);oiHvT=setTimeout(()=>oiPre(tr.dataset.s),180)});
let oiPreT=0;function oiPre(s){if(!cfg.oi||!D[s]||Date.now()-oiPreT<2500||(window.bnBan&&bnBan()))return;oiPreT=Date.now();Object.keys(oc).filter(k=>k!=='bin'&&k!=='ast').forEach(k=>oiGetC(k,s,60000).catch(()=>{}))}
// ===== ИСТОРИЯ ОИ У KUCOIN И BITGET: отдают ряд по 5 минут. Единицы сверяем с текущим ОИ той же биржи (лоты, монеты, одна или обе стороны) — не сошлось, значит истории нет и точки копятся сами
const OIH=new Map();
function oiHistLoad(e,s,mult){const k=e+s,c=OIH.get(k),now=Date.now();if(c&&c.p)return c.p;if(c&&now-c.t<(c.r?15e4:6e5))return Promise.resolve(c.r);
 const b=s.replace('USDT',''),p=(e==='bgt'?jx(`https://api.bitget.com/api/v3/market/open-interest-history?symbol=${s}&period=5m`).then(r=>r.data.list.map(x=>[+x.timestamp,+x.openInterest,+x.oneSideOpenInterest]))
  :jx(`https://api.kucoin.com/api/ua/v1/market/open-interest?symbol=${b==='BTC'?'XBT':b}USDTM&interval=5min&pageSize=200`).then(r=>r.data.map(x=>[+x.ts,+x.openInterest*mult,+x.openInterest])))
  .then(r=>{r=r.filter(x=>x[0]>0&&x[1]>0).map(x=>x[0]<1e12?[x[0]*1000,x[1],x[2]]:x).sort((x,y)=>x[0]-y[0]);if(r.length<12)throw new Error('мало точек');OIH.set(k,{t:Date.now(),r});return r})
  .catch(()=>{const r=c&&c.r&&now-c.r[c.r.length-1][0]<18e5?c.r:null;OIH.set(k,{t:Date.now(),r});return r});
 if(OIH.size>300)OIH.delete(OIH.keys().next().value);OIH.set(k,{t:c?c.t:0,r:c&&c.r,p});return p}
async function oiHist(e,s,v,mult){const r=await Promise.race([oiHistLoad(e,s,mult),new Promise(z=>setTimeout(()=>z(null),4000))]);if(!r||!(v>0))return null;const l=r[r.length-1];if(Date.now()-l[0]>36e5)return null;
 const i=[1,2].filter(i=>l[i]>0&&Math.abs(l[i]/v-1)<.3).sort((x,y)=>Math.abs(l[x]/v-1)-Math.abs(l[y]/v-1))[0];if(!i)return null;const a=r.map(x=>[x[0],x[i]]),now=Date.now();if(now>l[0])a.push([now,v]);return a}
// 1000PEPE: на OKX, Gate, Bitget и других контракт на саму монету — имя без «1000», а ОИ в 1000 раз больше. Какое имя подошло — запоминаем
const OIN={};
async function oiGet(e,s){const L=kxN(s),k=e+s;if(L.length<2||e==='bin'||e==='byb'||e==='hl'||e==='ast')return oiGet1(e,s);
 if(!OIN[k]&&(e==='okx'||e==='gat'||e==='mexc')){await psCt(e);const C=CTO[e](),z=e==='okx'?'-USDT-SWAP':'_USDT';if(Object.keys(C).length){const n=L.find(b=>C[b+z]);if(!n)throw new Error('нет монеты');OIN[k]=n}}
 const M=kx(s).m;for(const n of OIN[k]?[OIN[k]]:L.slice(0,2))try{const a=await oiGet1(e,n+'USDT',s);OIN[k]=n;const d=M/kx(n).m;return d===1?a:Object.assign(a.map(x=>[x[0],x[1]/d]),{hist:a.hist})}catch(er){if(OIN[k]||n!==L[0]||!/нет монеты|нет данных| 40[04]/.test(er.message))throw er}}
// под тем же именем на бирже может торговаться акция: CAT на Gate — Caterpillar по $577, RTX — Raytheon, ON и BB на OKX — тоже акции. Цена не похожа — это не наша монета
// p — цена на бирже, s — имя там (с USDT), S — имя у нас
function pxOur(p,s,S){const q=D[S]&&D[S].p*kx(s).m/kx(S).m;return !(p>0&&q>0&&Math.abs(Math.log(p/q))>.92)}
function oiSame(p,s,S){if(!pxOur(p,s,S))throw new Error('нет монеты')}
// Gate, Bitget и Hyperliquid складывают лонги и шорты вместе, остальные считают одну сторону: их ОИ выглядел вдвое больше, чем есть. Делим пополам.
// Проверено 30.12: у Gate total_size ровно вдвое больше position_size на всех 1028 контрактах, Bitget сам отдаёт oneSideOpenInterest, у Hyperliquid все 177 чисел чётные в минимальных лотах (у OKX, MEXC и Aster — как попало)
async function oiGet1(e,s,S=s){   // S — имя на Binance, по нему берём цену
 const b=s.replace('USDT','');let a,hist=true,mult=1;
 if(e==='bin')a=arr(await j(`${F}/futures/data/openInterestHist?symbol=${s}&period=5m&limit=500`)).map(x=>[+x.timestamp,+x.sumOpenInterest]);
 else if(e==='byb')a=(await jx(`https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${byN(s)}&intervalTime=5min&limit=200`)).result.list.map(x=>[+x.timestamp,+x.openInterest]);
 else if(e==='okx'){const r=await jx(`https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=${b}-USDT-SWAP&period=5m&limit=100`);if(!r.data||!r.data.length)throw new Error('нет монеты');oiSame(r.data[0][3]/r.data[0][2],s,S);a=r.data.map(x=>[+x[0],+x[2]])}
 else if(e==='gat'){const c=b+'_USDT';if(Object.keys(gtCt).length&&!gtCt[c])throw new Error('нет монеты');const [st,ct]=await Promise.all([jx(`https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=${c}&interval=5m&limit=200`),jx(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${c}`)]);oiSame(+ct.last_price,s,S);a=st.map(x=>[x.time*1000,x.open_interest*(+ct.quanto_multiplier||1)/2])}
 else if(e==='htx'){const r=await jx(`https://api.hbdm.com/linear-swap-api/v1/swap_his_open_interest?contract_code=${b}-USDT&period=5min&amount_type=2&size=200`);if(!r.data||!r.data.tick||!r.data.tick.length)throw new Error('нет монеты');a=r.data.tick.map(x=>[+x.ts,+x.volume])}
 else if(e==='ast'&&!acc.astnh){try{const r=await jx(`https://fapi.asterdex.com/futures/data/openInterestHist?symbol=${s}&period=5m&limit=500`);if(Array.isArray(r)&&r.length)a=r.map(x=>[+x.timestamp,+x.sumOpenInterest]);else acc.astnh=1}catch(er){acc.astnh=1}}
 if(!a){hist=false;let v;
  if(e==='bgt')v=+(await jx(`https://api.bitget.com/api/v2/mix/market/open-interest?symbol=${s}&productType=USDT-FUTURES`)).data.openInterestList[0].size/2;
  else if(e==='bgx'){const r=await jx(`https://open-api.bingx.com/openApi/swap/v2/quote/openInterest?symbol=${b}-USDT`);if(!r.data)throw new Error('нет монеты');const pr=D[S]&&D[S].p*kx(s).m/kx(S).m;if(!pr)throw new Error('нет цены');v=+r.data.openInterest/pr}
  else if(e==='mexc'){const c=b+'_USDT',[t,dd]=await Promise.all([jx(`https://contract.mexc.com/api/v1/contract/ticker?symbol=${c}`),acc['mx'+c]?Promise.resolve(acc['mx'+c]):jx(`https://contract.mexc.com/api/v1/contract/detail?symbol=${c}`)]);acc['mx'+c]=dd;if(!t.data||!dd.data)throw new Error('нет монеты');oiSame(+t.data.lastPrice,s,S);v=+t.data.holdVol*(+dd.data.contractSize||1)}
  else if(e==='kuc'){const r=await jx(`https://api-futures.kucoin.com/api/v1/contracts/${b==='BTC'?'XBT':b}USDTM`);if(!r.data)throw new Error('нет монеты');oiSame(+r.data.markPrice,s,S);mult=+r.data.multiplier||1;v=+r.data.openInterest*mult}
  else if(e==='ast')v=+(await jx(`https://fapi.asterdex.com/fapi/v1/openInterest?symbol=${s}`)).openInterest;
  else if(e==='krk'){const now=Date.now();if(!acc._krk||now-acc._krk.t>20000)acc._krk={t:now,d:(await jx('https://futures.kraken.com/derivatives/api/v3/tickers')).tickers};const k=(b==='BTC'?'XBT':b),x=acc._krk.d.find(z=>z.symbol==='PF_'+k+'USD');if(!x)throw new Error('нет монеты');oiSame(+x.markPrice,b,S);v=+x.openInterest}
  else if(e==='hl'){const now=Date.now();if(!acc._hl||now-acc._hl.t>15000)acc._hl={t:now,d:await jx('https://api.hyperliquid.xyz/info',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"type":"metaAndAssetCtxs"}'})};const r=acc._hl.d,i=r[0].universe.findIndex(u=>u.name===b||kx(s).m===1e3&&u.name==='k'+kx(s).b);if(i<0)throw new Error('нет монеты');oiSame(+r[1][i].markPx,s,S);v=+r[1][i].openInterest/2}
  else throw new Error('нет данных');
  if(!(v>=0))throw new Error('нет монеты');if(e==='bgt'||e==='kuc'){const h=await oiHist(e,s,v,mult);if(h){h.hist=true;return h}}const key=(e==='bgt'||e==='hl'?'1':'')+e+s,z=oiAcc[key]=oiAcc[key]||[],now=Date.now();if(!z.length||now-z[z.length-1][0]>=25000)z.push([now,v]);else z[z.length-1]=[now,v];oiAccSave();a=z.slice()}
 a.sort((x,y)=>x[0]-y[0]);if(!a.length)throw new Error('нет данных');a.hist=hist;return a}
const uq=a=>[...new Map(a.map(d=>[d.time,d])).values()];
function agg(a,sec){const bk=new Map(),out=[];let pc=null;for(const x of a){const k=Math.floor(x[0]/1000/sec)*sec;if(!bk.has(k))bk.set(k,[]);bk.get(k).push(x[1])}
 [...bk.keys()].sort((x,y)=>x-y).forEach(k=>{const v=bk.get(k),o=pc==null?v[0]:pc,c=v[v.length-1];out.push({k,o,h:Math.max(o,...v),l:Math.min(o,...v),c});pc=c});return out}
function oiPx(ms){const b=bars[bk(ms)];return b?b[3]:(D[sel]?D[sel].p:1)}
// у бирж без истории ОИ точки копятся, пока скринер открыт; после перерыва (закрытая вкладка, сон) старый кусок не склеиваем со свежим — берём только последний непрерывный
function oiSeg(a){if(a.hist!==false)return a;let i=a.length-1;while(i>0&&a[i][0]-a[i-1][0]<=10*6e4)i--;return i>0?Object.assign(a.slice(i),{hist:false}):a}
// биржи без своей истории ОИ показываем, когда накопился хотя бы час подряд; до этого — только строкой «копят данные: …»
const OIMIN=36e5,oiYoung=a=>a.hist===false&&(a.length<3||a[a.length-1][0]-a[0][0]<OIMIN);
function oiWaitNote(){const N=$('oin');if(!N)return;const w=Object.keys(oc).filter(k=>oc[k].wait);const has=Object.values(oc).some(o=>o.a&&!o.wait);if(w.length)N.textContent='⏳ копят данные (появятся, когда наберётся час): '+w.map(k=>EXS[k]).join(', ');N.classList.toggle('oiw',!!w.length&&has)}
// ОИ почти не меняется — на шкале стояло «4.08M, 4.08M, 4.07M, 4.07M»: добавляем третий знак
function oiPrec(sd){let a=Infinity,b=-Infinity;for(const x of sd.slice(-200)){const v=x.value??x.close;if(v<a)a=v;if(v>b)b=v}const u=b>=1e9?1e9:b>=1e6?1e6:b>=1e3?1e3:1;return b>a&&(b-a)/8/u<.01?3:2}
// ===== ДЛИННАЯ ИСТОРИЯ ОИ: пятиминуток биржи дают на 2–40 часов, поэтому на 1h было видно огрызок, а на 4h и 1d — одну чёрточку.
// На 15m и крупнее старую часть берём с шагом самого графика, свежий хвост остаётся пятиминутным. Порядок: Binance, Bybit, OKX, Gate, Bitget
const OIP={900:['15m','15min','15m','15m','15m'],1800:['30m','30min','30m','30m','30m'],3600:['1h','1h','1H','1h','1H'],14400:['4h','4h','4H','4h','4H'],86400:['1d','1d','1Dutc','1d','1D']},OIL=new Map();
async function oiLong(e,s,t){const P=OIP[t],n=OIN[e+s],b=n||s.replace('USDT',''),d=n?kx(s).m/kx(n).m:1;let r=null;
 if(e==='bin'){if(window.bnBan&&bnBan())throw new Error('пауза Binance');r=arr(await j(`${F}/futures/data/openInterestHist?symbol=${s}&period=${P[0]}&limit=500`)).map(x=>[+x.timestamp,+x.sumOpenInterest])}
 else if(e==='byb')r=(await jx(`https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${byN(s)}&intervalTime=${P[1]}&limit=200`)).result.list.map(x=>[+x.timestamp,+x.openInterest]);
 else if(e==='okx')r=(await jx(`https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=${b}-USDT-SWAP&period=${P[2]}&limit=100`)).data.map(x=>[+x[0],+x[2]]);
 else if(e==='gat'){const c=b+'_USDT',[st,ct]=await Promise.all([jx(`https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=${c}&interval=${P[3]}&limit=200`),jx(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${c}`)]);r=st.map(x=>[x.time*1000,x.open_interest*(+ct.quanto_multiplier||1)/2])}
 else if(e==='bgt')r=(await jx(`https://api.bitget.com/api/v3/market/open-interest-history?symbol=${b}USDT&period=${P[4]}`)).data.list.map(x=>[+x.timestamp,+x.openInterest,+x.oneSideOpenInterest]);
 return r&&r.filter(x=>x[0]>0&&x[1]>0).map(x=>d===1?x:[x[0],x[1]/d,x[2]/d]).sort((x,y)=>x[0]-y[0])}
function oiFull(e,s,a){const t=TSEC[tf],now=Date.now();if(!e||!OIP[t]||a.hist===false||!a.length||!/^(bin|byb|okx|gat|bgt)$/.test(e))return a;const k=e+'|'+s+'|'+t;let c=OIL.get(k);
 if(!c){c={t:0,r:null,p:null};OIL.set(k,c);if(OIL.size>120)OIL.delete(OIL.keys().next().value)}
 if(!c.p&&now-c.t>(c.r?6e5:6e4))c.p=oiLong(e,s,t).then(r=>{if(r&&r.length>2)c.r=r}).catch(()=>{}).then(()=>{c.t=Date.now();c.p=null;const o=oc[e];if(c.r&&s===lastOI&&s===sel&&TSEC[tf]===t&&o&&o.a)try{oiDraw(o);syncR()}catch(er){erq(er)}});
 if(!c.r)return a;const v=a[a.length-1][1],l=c.r[c.r.length-1],i=l[2]>0&&Math.abs(Math.log(l[2]/v))<Math.abs(Math.log(l[1]/v))?2:1,A=c.r.filter(x=>x[0]<a[0][0]).map(x=>[x[0],x[i]]);
 return A.length?Object.assign(A.concat(a),{hist:a.hist,long:1}):a}
function oiDraw(o){let a=o.a;if(!a)return;a=oiFull(Object.keys(oc).find(k=>oc[k]===o),lastOI,oiSeg(a));{const w=oiYoung(a),dsp=w?'none':'';if(!!o.wait!==w||o.el.style.display!==dsp){o.wait=w;o.el.style.display=dsp;layoutOI();setTimeout(oiWaitNote,0)}if(w)return}const f=off(),U=cfg.oiUsd;if(U)a=Object.assign(a.map(x=>[x[0],x[1]*oiPx(x[0])]),{hist:a.hist,long:a.long});
 const shortA=a.hist===false&&a.length<40;if(o.sl){o.sl.applyOptions({color:cfg.col.oil});o.sl.setData(o.cd&&shortA?uq(a.map(x=>({time:Math.floor(x[0]/1000)-f,value:x[1]}))):[])}o.per=o.cd||a.long?Math.max(300,TSEC[tf]):(a.length>2?Math.max(60,(a[a.length-1][0]-a[Math.max(0,a.length-11)][0])/1000/Math.min(10,a.length-1)):300);const sd=o.cd?(shortA?[]:uq(agg(a,Math.max(300,TSEC[tf])).map(x=>({time:x.k-f,open:x.o,high:x.h,low:x.l,close:x.c})))):uq(a.long?agg(a,TSEC[tf]).map(x=>({time:x.k-f,value:x.c})):a.map(x=>({time:Math.floor(x[0]/1000)-f,value:x[1]})));o.T=sd.map(x=>x.time);o.D=sd;o.se.setData(sd);{const p=oiPrec(sd);if(o.pr!==p){o.pr=p;o.se.applyOptions({priceFormat:{type:'volume',precision:p}})}}
 const v=a[a.length-1][1];o.t.textContent=(U?'$'+fm(v):fm(v)+' монет')+(a.hist===false?` · ${a.length<3?'копится — только начал':`копится ${(m=>m<60?m+' мин':Math.floor(m/60)+' ч '+(m%60)+' мин')(Math.max(1,Math.round((a[a.length-1][0]-a[0][0])/6e4)))}`}`:'')}
function layoutOI(){const P=$('oip');if(!cfg.oi)return;const N0=$('oin'),none=!!(N0&&N0.textContent&&/Нет данных/.test(N0.textContent))||(Object.values(oc).some(o=>o.wait)&&!Object.values(oc).some(o=>o.a&&!o.wait));P.style.height=none?'38px':cfg.oh+'%';P.classList.toggle('oinone',none);   // нет ОИ по монете — панель сжимается до строки, график получает место
 const v=Object.values(oc).filter(o=>o.el.style.display!=='none').length||1,sh=cfg.oiShape||'rect';let c;
 P.classList.toggle('strip',sh==='strip');
 if(sh==='strip'){c=1}else if(sh==='sq'){c=Math.ceil(v/Math.min(cfg.oiRows||2,v))}else c=cfg.oc||Math.min(v,4);
 P.style.gridTemplateColumns=`repeat(${c},minmax(0,1fr))`;P.style.gridTemplateRows=sh==='strip'?`repeat(${v},minmax(110px,1fr))`:'';
 const ub=P.querySelector('.oiu');if(ub)ub.querySelectorAll('[data-osh]').forEach(b=>b.classList.toggle('on',b.dataset.osh===sh))}
const oiShort=o=>!o.a||(o.a.hist===false&&oiSeg(o.a).length<40);
let prevS='';
async function oiLoad(){const s=sel;lastOI=s;if(s!==prevS){prevS=s;for(const k in oc){oc[k].se.setData([]);oc[k].a=null;oc[k].wait=false;oc[k].el.style.display=''}}
 await Promise.all(Object.keys(oc).map(async k=>{const o=oc[k];try{const a=await oiGetC(k,s);if(s!==sel||oc[k]!==o)return;o.a=a;o.err='';o.el.style.display='';oiDraw(o);oiLay()}catch(e){if(oc[k]!==o)return;o.a=null;o.wait=false;o.err=e.message;o.se.setData([]);o.el.style.display='none'}}));
 if(s!==sel)return;const n=Object.values(oc).filter(o=>o.a).length,N=$('oin');if(N)N.textContent=n||!Object.keys(oc).length?'':'Нет данных ОИ по этой монете';oiWaitNote();if(N)N.title=n?'':Object.keys(oc).map(k=>EXS[k]+': '+oc[k].err).join('\n');layoutOI();   // панель ОИ могли убрать, пока шёл запрос (переход на 1m выключает ОИ) — раньше тут падало «Cannot set properties of null»
syncR();setTimeout(()=>{const i=vis.indexOf(s);if(vis[i+1])oiPre(vis[i+1])},3000)}
let nBars=0;
function oiIdx(T,t){if(!T.length)return 0;if(t<=T[0])return (t-T[0])/((T[1]-T[0])||1);const n=T.length-1;if(t>=T[n])return n+(t-T[n])/((T[n]-T[n-1])||1);let lo=0,hi=n;while(hi-lo>1){const m=(lo+hi)>>1;if(T[m]<=t)lo=m;else hi=m}return lo+(t-T[lo])/((T[hi]-T[lo])||1)}
let xhLock=0,xhProg=0,xhMain=0;try{$('chart').addEventListener('pointerenter',()=>xhMain=1);$('chart').addEventListener('pointerleave',()=>{xhMain=0;xhSync(null,null)})}catch(e){erq(e)}
function xhAt(T,t){if(!T||!T.length||t==null||t<T[0]-1)return -1;let lo=0,hi=T.length-1;if(t>=T[hi])return hi;while(hi-lo>1){const m=(lo+hi)>>1;if(T[m]<=t)lo=m;else hi=m}return lo}
// синхронизация перекрестия с окнами ОИ: только когда курсор перешёл на другую свечу и не чаще ~30 раз в секунду
let xhLT,xhLS,xhAt0=0,xhTm=0,xhPend=null;
function xhSync(t,src){if(xhLock)return;if(t===xhLT&&src===xhLS)return;const n=performance.now();if(n-xhAt0<33){xhPend=[t,src];if(!xhTm)xhTm=setTimeout(()=>{xhTm=0;const p=xhPend;xhPend=null;if(p)xhSync(p[0],p[1])},34-(n-xhAt0));return}xhAt0=n;xhLT=t;xhLS=src;xhSync0(t,src)}
// время свечей графика по порядку: 30 тысяч ключей сортировались заново на каждое движение мыши над окном ОИ
let xhBK='',xhBT=[];function xhBars(){const k=[sel,tf,firstT,lastT].join();if(k!==xhBK){xhBK=k;xhBT=Object.keys(bars).map(Number).sort((a,b)=>a-b)}return xhBT}
function xhSync0(t,src){if(xhLock)return;xhLock=1;xhProg=Date.now();try{for(const k in oc){const o=oc[k];if(o===src)continue;try{const i=xhAt(o.T,t);if(i<0||!o.D){o.ch.clearCrosshairPosition();continue}const d=o.D[i];o.ch.setCrosshairPosition(d.value!=null?d.value:d.close,o.T[i],o.se)}catch(e){erq(e)}}
 if(src&&chart&&cs){try{if(t==null)chart.clearCrosshairPosition();else{const T=xhBars(),i=xhAt(T,t);if(i<0)chart.clearCrosshairPosition();else chart.setCrosshairPosition(bars[T[i]][3],T[i],cs)}}catch(e){erq(e)}}}finally{xhLock=0}}
function oiFollow(o){try{const T=o.T;if(!T||T.length<2||!nBars)return;const lr=chart.timeScale().getVisibleLogicalRange();if(!lr)return;const ts=TSEC[tf],tAt=l=>lastT+(l-(nBars-1))*ts;
 o.ch.timeScale().setVisibleLogicalRange({from:oiIdx(T,tAt(lr.from)),to:oiIdx(T,tAt(lr.to))})}catch(e){erq(e)}}
// Окна ОИ едут за графиком по очереди, половина за кадр: дюжина окон разом съедала кадр при прокрутке и зуме. Последнее положение доводится всегда; окна за краем экрана ждут, пока их увидят
let oiFQ=0;const oiFD=new Set();
function oiSeen(o){const P=$('oip');if(!P||P.hidden)return false;if(!oiSeen.io)oiSeen.io=new IntersectionObserver(E=>{for(const e of E){e.target._vis=e.isIntersecting;if(e.isIntersecting&&oiFD.size)oiFollowQ(1)}});if(!o.el._io){o.el._io=1;oiSeen.io.observe(o.el)}return o.el._vis!==false}
function oiFollowQ(keep){if(!keep)for(const k in oc)oiFD.add(k);if(!oiFQ)oiFQ=requestAnimationFrame(oiFStep)}
function oiFStep(){oiFQ=0;let n=Math.max(2,Math.ceil(Object.keys(oc).length/2)),more=0;for(const k of [...oiFD]){const o=oc[k];if(!o||oiShort(o)){oiFD.delete(k);continue}if(!oiSeen(o))continue;if(n--<=0){more=1;break}oiFD.delete(k);oiFollow(o)}if(more)oiFQ=requestAnimationFrame(oiFStep)}
function syncR(){for(const k in oc){const o=oc[k];try{if(oiShort(o)){o.ch.timeScale().applyOptions({barSpacing:6,rightOffset:Math.max(4,cfg.rOff)});o.ch.timeScale().scrollToRealTime()}else oiFollow(o)}catch(e){erq(e)}}}
function oiBuild(load){const P=$('oip');for(const k in oc){try{oc[k].ch.remove()}catch(e){erq(e)}delete oc[k]}P.innerHTML='';P.hidden=!cfg.oi;$('hs').hidden=!cfg.oi;if(!cfg.oi)return;prevS='';
 (cfg.moi?cfg.ex:['bin']).forEach(k=>{const el=document.createElement('div');el.className='oc';el.innerHTML=`<div class="ot"><b>${EXS[k]}</b> <span></span></div><div class="oh"></div><svg class="oov"></svg>`;P.appendChild(el);
  const ch=LightweightCharts.createChart(el.querySelector('.oh'),{autoSize:true,timeScale:{timeVisible:true,secondsVisible:false}}),cd=cfg.ost==='candle';oiWheelScroll(el.querySelector('.oh'));
  ch.subscribeCrosshairMove(p=>{if(xhLock||!ch._hov)return;xhSync(p.time??null,oc[k])});ch._hov=0;el.addEventListener('pointerenter',()=>ch._hov=1);el.addEventListener('pointerleave',()=>{ch._hov=0;try{chart.clearCrosshairPosition()}catch(e){erq(e)}});oc[k]={ch,el,cd,se:cd?ch.addCandlestickSeries({borderVisible:false,priceFormat:{type:'volume'}}):ch.addLineSeries({lineWidth:2,priceFormat:{type:'volume'}}),sl:cd?ch.addLineSeries({lineWidth:2,priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false}):null,t:el.querySelector('span')}});
 const n=document.createElement('div');n.id='oin';n.className='oin';P.appendChild(n);const u=document.createElement('div');u.className='oiu';u.title='Вид окон и единицы';u.innerHTML=`<span class="oig">⚙</span><button data-osh="rect" title="Прямоугольные окна"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="10" rx="2"/></svg></button><button data-osh="sq" title="Квадратные окна"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="5" width="14" height="14" rx="2"/></svg></button><button data-osh="strip" title="Полосы одна под другой"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/></svg></button><i class="oisep"></i><button data-oiu="c" class="${cfg.oiUsd?'':'on'}">Монеты</button><button data-oiu="u" class="${cfg.oiUsd?'on':''}">Доллары</button>`;u.onclick=e=>{const sb=e.target.closest('[data-osh]');if(sb){cfg.oiShape=sb.dataset.osh;save();layoutOI();setTimeout(syncR,50);return}const b=e.target.closest('[data-oiu]');if(!b)return;cfg.oiUsd=b.dataset.oiu==='u';save();u.querySelectorAll('[data-oiu]').forEach(x=>x.classList.toggle('on',x===b));for(const k in oc)oiDraw(oc[k])};P.appendChild(u);theme();layoutOI();if(load)oiLoad()}
function syncBtns(){const TT={ruler:'Линейка: зажмите колёсико мыши и тяните · '+(cfg.hk.ruler==='Shift'&&cfg.rulM==='drag'?'Shift + левая кнопка':'держать '+kn(cfg.hk.ruler)),level:'Уровень · '+kn(cfg.hk.level),ray:'Горизонтальный луч · '+kn(cfg.hk.ray),tl:'Наклонный уровень: два клика — две точки'+(cfg.hk.tl?' · '+kn(cfg.hk.tl):''),alert:'Алерт · '+kn(cfg.hk.alert),mag:'Магнит · '+kn(cfg.hk.mag),clr:'Очистить · '+kn(cfg.hk.clr),fs:'Весь экран · '+kn(cfg.hk.full)};document.querySelectorAll('#tools [data-tl]').forEach(b=>{if(TT[b.dataset.tl])b.title=TT[b.dataset.tl]});$('boi').classList.toggle('on',cfg.oi);$('bmo').classList.toggle('on',cfg.moi&&cfg.oi);$('bc').classList.toggle('on',cfg.showC);$('bs').classList.toggle('on',cfg.showS);
 document.querySelectorAll('#tools [data-tl]').forEach(b=>b.classList.toggle('on',b.dataset.tl===tool||(b.dataset.tl==='mag'&&cfg.mag!=='off')))}
function snapM(t,y,pr,mode){if(mode==='off'||t==null)return pr;const b=bars[t];if(!b)return pr;let best=pr,bd=1e9;b.forEach(v=>{const yy=cs.priceToCoordinate(v);if(yy==null)return;const d=Math.abs(yy-y);if(d<bd){bd=d;best=v}});return mode==='strong'||bd<=14?best:pr}
const magFor=tl=>tl==='ray'&&cfg.rayMag?'strong':cfg.mag;
function snap(p,pr){return snapM(p.time,p.point.y,pr,magFor(tool))}
/* хаи запампленной монеты: памп — рост от 20% за сутки. Берём вершину и следующие за ней хаи, которые цена потом не перебила (до 4 штук, 15-минутки, последние 3 дня).
   Вершина считается, когда после неё прошло хотя бы 3 свечи */
function alPk(K,now){const n=K.length,W=3,H=K.map(x=>+x[2]),L=K.map(x=>+x[3]),T=K.map(x=>+x[0]),st=[];let mx=0;
 for(let i=n-1;i>=1&&T[i]>now-3*864e5;i--){if(H[i]>mx){let ok=i<=n-1-W;for(let q=Math.max(0,i-W);ok&&q<i;q++)if(H[q]>H[i])ok=false;if(ok)st.push(i);mx=H[i]}}
 st.reverse();const k=st.findIndex(i=>{let lo=L[i];for(let q=i;q>=0&&T[q]>=T[i]-864e5;q--)lo=Math.min(lo,L[q]);return H[i]/lo>=1.2});if(k<0)return [];
 const out=[];for(const i of st.slice(k)){if(out.length>=4)break;if(out.length&&out[out.length-1].p/H[i]-1<.015)continue;out.push({p:H[i],kind:'pk',str:true,lab:out.length?'Хай':'Хай пампа',dir:'h',rec:T[i],ts:T[i],t0:T[i]})}return out}
setInterval(()=>{if(cfg.alOn&&!document.hidden&&sel)alevLoad(sel)},6e4);   // уровни открытой монеты обновляются сами (запрос не чаще раза в 10 минут)
async function alevLoad(s,force){if(!cfg.alOn)return alevDraw();const c=ALC[s];if(c&&c.v===ALV&&!force&&Date.now()-c.t<10*6e4)return alevDraw();
 try{const [k1,kd,k15]=await Promise.all([j(`${F}/fapi/v1/klines?symbol=${s}&interval=1h&limit=500`),j(`${F}/fapi/v1/klines?symbol=${s}&interval=1d&limit=15`),j(`${F}/fapi/v1/klines?symbol=${s}&interval=15m&limit=500`)]);
  const H=k1.map(x=>+x[2]),L=k1.map(x=>+x[3]),T=k1.map(x=>+x[0]),C=k1.map(x=>+x[4]),N=5,piv=[];
  let atr=0;for(let i=1;i<k1.length;i++)atr+=Math.max(H[i]-L[i],Math.abs(H[i]-C[i-1]),Math.abs(L[i]-C[i-1]));atr/=Math.max(1,k1.length-1);
  const pv=(K,N,w)=>{const H2=K.map(x=>+x[2]),L2=K.map(x=>+x[3]);for(let i=N;i<K.length-N;i++){let ph=true,pl=true;for(let q=i-N;q<=i+N;q++){if(H2[q]>H2[i])ph=false;if(L2[q]<L2[i])pl=false}if(ph)piv.push({p:H2[i],t:+K[i][0],w,d:'h'});if(pl)piv.push({p:L2[i],t:+K[i][0],w,d:'l'})}};pv(k1,N,1);pv(k15,6,.5);
  piv.sort((a,b)=>a.p-b.p);const last=C[C.length-1],tol=Math.max(last*.0015,atr*.35),cl=[];
  piv.forEach(x=>{const g=cl[cl.length-1];if(g&&x.p-g.hi<=tol){g.ps.push(x);g.hi=x.p}else cl.push({ps:[x],hi:x.p})});
  const sw=cl.map(g=>{const p=g.ps.reduce((a,b)=>a+b.p,0)/g.ps.length,tc=g.ps.length,sc=g.ps.reduce((a,b)=>a+b.w,0),rec=Math.max(...g.ps.map(z=>z.t)),t0=Math.min(...g.ps.map(z=>z.t)),lp=g.ps.find(z=>z.t===rec);let tch=0;for(let i=0;i<k1.length;i++)if(L[i]-tol<=p&&H[i]+tol>=p)tch++;return {p,kind:'sw',n:tc,sc,tch,str:sc>=2||(tc>=3),lab:'×'+tc,rec,t0,ts:t0,dir:lp.d}});
  const D=kd.map(x=>({o:+x[1],h:+x[2],l:+x[3],c:+x[4]})),lv=[...sw];
  const td=+kd[kd.length-1][0],dT0=i=>+kd[i][0],xT=(p,a,b,hl)=>{for(const K of [k15,k1]){const f=K.find(x=>+x[0]>=a&&+x[0]<b&&Math.abs(+x[hl?2:3]-p)<=p*1e-9);if(f)return +f[0]}return a};if(D.length>=2){const pd=D[D.length-2];lv.push({p:pd.h,kind:'d',str:true,lab:'PDH',dir:'h',rec:td-1,ts:xT(pd.h,dT0(kd.length-2),td,1)},{p:pd.l,kind:'d',str:true,lab:'PDL',dir:'l',rec:td-1,ts:xT(pd.l,dT0(kd.length-2),td,0)},{p:D[D.length-1].o,kind:'d',str:false,lab:'Open',ts:td})}
  if(D.length>=8){const wk=D.slice(-8,-1),hi=Math.max(...wk.map(z=>z.h)),lo=Math.min(...wk.map(z=>z.l)),b0=D.length-8;{const ih=b0+wk.findIndex(z=>z.h===hi),il=b0+wk.findIndex(z=>z.l===lo);lv.push({p:hi,kind:'w',str:true,lab:'7D H',dir:'h',rec:td-1,ts:xT(hi,dT0(ih),dT0(ih)+864e5,1)},{p:lo,kind:'w',str:true,lab:'7D L',dir:'l',rec:td-1,ts:xT(lo,dT0(il),dT0(il)+864e5,0)})}}
  {const t15=+k15[0][0],cc=k1.filter(x=>+x[0]<t15).concat(k15).slice(0,-1).map(x=>[+x[0],+x[4]]);const nowT=Date.now();lv.forEach(x=>{const e=x.p*.0008,t1=Math.min(x.kind==='sw'?x.t0:x.kind==='r'?nowT-864e5:td,nowT-(cfg.alBrkH||24)*36e5);x.t1=t1;x.ab=cc.some(([t,c])=>t>=t1&&c>x.p+e);x.bl=cc.some(([t,c])=>t>=t1&&c<x.p-e);x.brk=(x.ab&&x.bl)||(!!x.dir&&cc.some(([t,c])=>t>x.rec&&(x.dir==='h'?c>x.p+x.p*.001:c<x.p-x.p*.001)))})}
  {const mag=Math.pow(10,Math.floor(Math.log10(last))),stp=[1,2,5].map(m=>m*mag/10).find(x=>last*.004<=x)||mag/10;for(let q=-6;q<=6;q++){const p=(Math.round(last/stp)+q)*stp;if(p>0)lv.push({p,kind:'r',str:p%(stp*5)<1e-9,lab:''})}}
  lv.push(...alPk(k15,Date.now()));
  ALC[s]={t:Date.now(),lv,v:ALV}}catch(e){erq(e)}alevDraw()}
function alevLive(){const c=ALC[sel];if(!c||!cfg.alOn||!firstT)return;const o=off(),t0=c.t/1000-o;let ch=0;
 const lp=D[sel]&&D[sel].p;const chk=(cl,x)=>{const e=x.p*.0008;if(cl>x.p+e)x.ab=true;if(cl<x.p-e)x.bl=true};if(lp)c.lv.forEach(x=>{if(!x.brk){chk(lp,x);if(x.ab&&x.bl){x.brk=true;ch=1}}});
 /* идём с конца по шагу свечи: перебор всех 15–30 тысяч загруженных свечей раз в секунду давал рывок */const LB=(cfg.alBrkH||24)*3600,st=TSEC[tf]||60;for(let t=lastT;t>=lastT-LB&&t>=firstT;t-=st){const b=bars[t];if(!b)continue;const cl=b[3];c.lv.forEach(x=>{if(x.brk||(x.kind==='pk'&&+t<=x.ts/1000-o))return;/* хай пампа пробивают только свечи после него */const e=x.p*.0008;if(cl>x.p+e)x.ab=true;if(cl<x.p-e)x.bl=true;if((x.ab&&x.bl)||(+t>t0&&x.dir&&(x.dir==='h'?cl>x.p+x.p*.001:cl<x.p-x.p*.001))){x.brk=true;ch=1}})}if(ch)alevDraw()}
setInterval(alevLive,1000);
let alRays=[];
function alevDraw(){alLines.forEach(l=>{try{cs.removePriceLine(l)}catch(e){erq(e)}});alLines=[];alRays=[];if(!cfg.alOn)return;const c=ALC[sel],d=D[sel];if(!c||!d)return;
 const R=cfg.alRange/100,ok=x=>!(x.brk&&cfg.alBrk==='hide')&&(x.kind==='pk'||Math.abs(x.p/d.p-1)<=R)&&((x.kind==='pk'&&cfg.alPump!==false)||(x.kind==='d'&&cfg.alDay)||(x.kind==='w'&&cfg.alWeek)||(x.kind==='sw'&&cfg.alSwing)||(x.kind==='r'&&cfg.alRound))&&(cfg.alMode==='all'||x.str);
 let a=c.lv.filter(ok);if(cfg.alMode==='strong'&&cfg.alSwing){const rest=c.lv.filter(x=>x.kind==='sw'&&!x.str&&!x.brk&&Math.abs(x.p/d.p-1)<=R);[1,-1].forEach(sd=>{const have=a.filter(x=>x.kind==='sw'&&!x.brk&&(x.p-d.p)*sd>0).length;if(have<3)rest.filter(x=>(x.p-d.p)*sd>0).sort((x,y)=>(y.sc-x.sc)||(Math.abs(x.p-d.p)-Math.abs(y.p-d.p))).slice(0,3-have).forEach(x=>a.push(Object.assign({},x,{str:true})))})}{const mt=.0025,pr=x=>x.kind==='pk'?3:x.kind==='d'||x.kind==='w'?2:x.kind==='sw'?1:0,S=a.slice().sort((x,y)=>x.p-y.p),M=[];for(const x of S){const g=M[M.length-1];if(g&&x.kind!=='r'&&g.kind!=='r'&&!!x.brk===!!g.brk&&Math.abs(x.p/g.p-1)<=mt){const m=Object.assign({},pr(x)>pr(g)?x:g);m.lab=[...new Set([g.lab,x.lab].join(' · ').split(' · ').filter(Boolean))].join(' · ');m.ts=Math.min(g.ts||Infinity,x.ts||Infinity);if(!isFinite(m.ts))m.ts=0;m.str=g.str||x.str;M[M.length-1]=m}else M.push(x)}a=M}
 a=a.sort((x,y)=>(y.kind==='pk')-(x.kind==='pk')).slice(0,40);const col=cfg.col.alv||'#ff9f1c';
 alRays=a.map(x=>({p:x.p,ts:x.ts||0,str:x.str,brk:x.brk,lab:cfg.alLbl?(x.brk?(x.lab+' пробит').trim():x.lab):'',w:x.str&&x.kind!=='r'?2:1}));a.forEach(x=>{if(!x.brk)alLines.push(cs.createPriceLine({price:x.p,color:col+(x.str?'':'99'),lineVisible:false,axisLabelVisible:true,title:''}))})}
const alPL=new Map();   // алерт → его линия на графике
function lines(){alPL.clear();pl.forEach(l=>{try{cs.removePriceLine(l)}catch(e){erq(e)}});pl=[];
 (cfg.lv[sel]||[]).forEach(p=>pl.push(cs.createPriceLine({price:p,color:cfg.col.lv,lineWidth:1,lineStyle:0,axisLabelVisible:true,title:''})));
 cfg.al.filter(a=>a.s===sel).forEach(a=>{const st=cfg.alSt||'min',l=cs.createPriceLine(st==='bold'?{price:a.p,color:cfg.col.a,lineWidth:2,lineStyle:2,axisLabelVisible:true,title:'АЛЕРТ'}:st==='line'?{price:a.p,color:cfg.col.a+'b0',lineWidth:1,lineStyle:0,axisLabelVisible:true,title:''}:st==='axis'?{price:a.p,color:cfg.col.a,lineVisible:false,axisLabelVisible:true,title:''}:{price:a.p,color:cfg.col.a+'80',lineWidth:1,lineStyle:1,axisLabelVisible:true,title:''});pl.push(l);alPL.set(a,l);if(ALD&&ALD.a===a&&ALD.mv)l.applyOptions(alDrO())});(cfg.rays[sel]||[]).forEach(r=>pl.push(cs.createPriceLine({price:r.p,color:cfg.col.lv,lineVisible:false,axisLabelVisible:true,title:''})))}
function lum(c){c=String(c).replace('#','');if(c.length===3)c=c.split('').map(x=>x+x).join('');const n=parseInt(c.slice(0,6),16);if(isNaN(n))return 0;const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(n>>16&255)+.7152*f(n>>8&255)+.0722*f(n&255)}
let BGI=null;try{BGI=localStorage.getItem('bgimg');if(BGI&&!BAKIMG.test(BGI))BGI=null}catch(e){erq(e)}
function bgApply(){const on=!!(cfg.bgOn&&BGI),c=cfg.col.cb||'#000',n=parseInt(String(c).replace('#','').slice(0,6),16)||0,rgb=`${n>>16&255},${n>>8&255},${n&255}`,d=(cfg.bgDim||0)/100;
 let st=document.getElementById('bgst');if(!st){st=document.createElement('style');st.id='bgst';document.head.appendChild(st)}
 st.textContent=on?(()=>{const S=['#chart'].concat(cfg.bgMg!==false?['#mg .mh']:[],cfg.bgOi?['#oip .oh']:[]);return `${S.join(',')}{position:relative}${S.map(x=>x+'::before').join(',')}{content:'';position:absolute;inset:0;z-index:0;pointer-events:none;background:linear-gradient(rgba(${rgb},${d}),rgba(${rgb},${d})),url(${BGI}) center/cover no-repeat;filter:blur(${cfg.bgBlur||0}px);transform:scale(${cfg.bgBlur?1.04:1})}${S.map(x=>x+'>*').join(',')}{position:relative;z-index:1}#chart>#ov{position:absolute}`})():'';return on}
function bgLoad(file){if(!file)return;const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,2200/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);let q=.85,u=cv.toDataURL('image/jpeg',q);while(u.length>3.5e6&&q>.4){q-=.1;u=cv.toDataURL('image/jpeg',q)}
  try{localStorage.setItem('bgimg',u)}catch(e){toast('Картинка слишком большая для сохранения — возьмите поменьше');return}BGI=u;cfg.bgOn=true;save();theme();if(cfg.mgOn)mgBuild(1);cfgUI()};im.src=fr.result};fr.readAsDataURL(file)}
document.addEventListener('change',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.bgf&&t.files&&t.files[0])bgLoad(t.files[0])});
addEventListener('change',e=>{const t=e.target;if(t&&t.id==='vsel'){cfg.vName=t.value;save();speak('Импульс вверх, Биткоин, два и пять процента',true)}});
// подписи линейки: проценты и разница в цене, сколько свечей и времени, от какой цены к какой
function rulTx(p1,p2,nb,st,pr){const n=(p2/p1-1)*100,d=p2-p1,k=Math.abs(Math.round(nb)),sec=k*st,tm=sec>=86400?Math.floor(sec/86400)+'д '+Math.floor(sec%86400/3600)+'ч':sec>=3600?Math.floor(sec/3600)+'ч '+Math.floor(sec%3600/60)+'м':sec>=60||!(sec>0)?Math.floor(sec/60)+'м'+(sec%60?' '+Math.round(sec%60)+'с':''):Math.round(sec)+'с';
 return [pcS(n,2)+'   '+(d>=0?'+':'−')+Math.abs(d).toFixed(pr),k+' свеч. · '+tm,p1.toFixed(pr)+' → '+p2.toFixed(pr)]}
function rulSvg(x1,y1,x2,y2,c,L,W,H){const tc=(()=>{const m=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c||'');if(!m)return'#fff';const [r,g,b]=[1,2,3].map(i=>parseInt(m[i],16)/255);return .2126*r+.7152*g+.0722*b>.6?'#111':'#fff'})();const xa=Math.min(x1,x2),ya=Math.min(y1,y2),w=Math.abs(x2-x1),hh=Math.abs(y2-y1),up=y2<=y1,a=Math.atan2(y2-y1,x2-x1),A=9,mx=(x1+x2)/2;
 const cw=Math.max(...L.map((s,i)=>s.length*(i?6.2:7.4)))+22,chh=12+L.length*16,cx=Math.max(4,Math.min(W-cw-4,mx-cw/2)),cy0=up?ya-chh-8:ya+hh+8,cy=Math.max(4,Math.min(H-chh-4,cy0));
 return `<rect x="${xa}" y="${ya}" width="${w}" height="${hh}" fill="${c}" fill-opacity=".1" rx="3"/><line x1="${x1}" y1="${y1}" x2="${x1}" y2="${y2}" stroke="${c}" stroke-opacity=".45" stroke-dasharray="3 3"/><line x1="${x1}" y1="${y2}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-opacity=".45" stroke-dasharray="3 3"/>`
 +`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="1.6"/><circle cx="${x1}" cy="${y1}" r="3" fill="${c}"/><polygon points="${x2},${y2} ${x2-A*Math.cos(a-.42)},${y2-A*Math.sin(a-.42)} ${x2-A*Math.cos(a+.42)},${y2-A*Math.sin(a+.42)}" fill="${c}"/>`
 +`<g style="filter:drop-shadow(0 6px 14px rgba(0,0,0,.35))"><rect x="${cx}" y="${cy}" width="${cw}" height="${chh}" rx="9" fill="${c}"/></g>`+L.map((s,i)=>`<text x="${cx+11}" y="${cy+20+i*16}" fill="${tc}" font-size="${i?11:13}" font-weight="${i?500:700}" opacity="${i?.88:1}" style="font-variant-numeric:tabular-nums">${s}</text>`).join('')}
