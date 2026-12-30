// ===== ПАМПЫ: монеты, в которые заходит объём и которые двигает крупный участник
let PMS=lsGet('pms3',{});for(const k in PMS)if(typeof PMS[k]!=='object')delete PMS[k];
const pmsSave=()=>{const n=Date.now();for(const k in PMS)if(n-PMS[k].t>24*3600e3)delete PMS[k];try{localStorage.setItem('pms3',JSON.stringify(PMS))}catch(e){erq(e)}};
const PM={};let pmWq=0,pmT=0,pmBusy=0,pmLast=0,pmOpen='';
const pmP=()=>cfg.pmP||3;
const pmCh=(d,min)=>{const hs=d.h;if(!hs||hs.length<3)return null;const n=Date.now()-min*6e4;for(const x of hs)if(x[0]>=n)return x[1]>0?(d.p/x[1]-1)*100:null;return null};
// для показа: сразу после открытия цен за 5–15 минут ещё нет — не выдаём ход за минуту за «15м»
// монеты может уже не быть в списке: листинг на Upbit без фьючерса или снятая с торгов. Один такой алерт в архиве не давал открыться «Сигналам»
const pmChD=(d,min)=>{if(!d)return null;const h=d.h;return h&&h.length&&h[0][0]<=Date.now()-min*54e3?pmCh(d,min):min===15&&d.ch15!=null?d.ch15:null};
function pmCand(){const now=Date.now(),P=pmP(),out=[];for(const s in D){const d=D[s];if(!d.p||!okS(d))continue;const c15=pmCh(d,15),t=d.tps||0,c1=d.ch1h;
 const sc=Math.max(0,c15||0)/P+(t>=3?t/3:0)+(c1>0?c1/(P*2):0);
 if((c15!=null&&c15>=P*.6)||t>=4||(c1!=null&&c1>=P*1.5)||(PM[s]&&now-PM[s].seen<20*6e4))out.push([sc,d])}
 return out.sort((a,b)=>b[0]-a[0]).slice(0,10).map(x=>x[1])}
// быстрый детектор: по живому потоку цен (раз в 4 с) — если монета резко пошла вверх, проверяем её сразу, не дожидаясь опроса раз в 20–40 с
const PMF={};let pmFastN=0;function pmFastChk(d,n){if(!(cfg.pmAl||cfg.pmView||cfg.gtOn!==false)||document.hidden&&!cfg.pmAl&&cfg.gtOn===false)return;if(PMF[d.s]&&n-PMF[d.s]<60000)return;
 const P=pmP(),c1=pmCh(d,1),c3=pmCh(d,3);if(!((c3!=null&&c3>=P*.5&&(d.tps||0)>=2)||(c1!=null&&c1>=P*.4&&(d.tps||0)>=1.5)))return;if(!okS(d))return;
 if(pmFastN>=2||(window.bnBan&&bnBan())||(window.bnBusy&&bnBusy()))return;PMF[d.s]=n;pmFastN++;pmDeep(d,true).catch(()=>{}).finally(()=>{pmFastN--;if(cfg.pmView)try{pmRender()}catch(e){erq(e)}})}
const pmMed=a=>{const b=a.filter(x=>x>0).sort((x,y)=>x-y);return b.length?b[b.length>>1]:0};
// кто покупает: один размер заявки много раз (алгоритм), крупные сделки (кит) или толпа
// «кто покупает» — только за последние 15 минут: у тихой монеты тысяча сделок — это часы, и «103 одинаковые покупки» к пампу не относились
const pmWin=T=>T.filter(x=>Date.now()-x.T<=9e5);
function pmWho(T){const buys=T.filter(x=>!x.m),sells=T.filter(x=>x.m),nv=x=>+x.p*+x.q,bv=buys.reduce((a,x)=>a+nv(x),0),sv=sells.reduce((a,x)=>a+nv(x),0);
 const r={bv,sv,delta:bv+sv>0?(bv-sv)/(bv+sv)*100:0,span:T.length>1?(T[T.length-1].T-T[0].T)/1000:0,kind:'crowd'};if(bv<=0)return r;
 const G={};for(const x of buys){const k=(+x.q).toPrecision(3);(G[k]||(G[k]={n:0,v:0,t:[]})).n++;G[k].v+=nv(x);G[k].t.push(x.T)}
 let top=null;for(const k in G){const g=G[k];if(g.n>=6&&(!top||g.v>top.v))top=Object.assign({q:k},g)}
 if(top){const iv=[];for(let i=1;i<top.t.length;i++)iv.push(top.t[i]-top.t[i-1]);const m=iv.reduce((a,x)=>a+x,0)/iv.length,sd=Math.sqrt(iv.reduce((a,x)=>a+(x-m)**2,0)/iv.length);
  r.algo={n:top.n,usd:top.v/top.n,share:top.v/bv*100,tmr:m>0&&sd/m<.6,ex:m>0&&sd/m<.3,every:m/1000};}
 const sz=buys.map(nv).sort((a,b)=>b-a),k=Math.max(1,Math.ceil(sz.length*.03)),big=sz.slice(0,k).reduce((a,x)=>a+x,0);r.big={share:big/bv*100,min:sz[k-1]};
 if(r.algo&&r.algo.share>=20)r.kind='algo';else if(r.big.share>=45&&sz.length>=20)r.kind='whale';return r}
// где толкают: объём и начало движения по биржам (1м свечи)
const PMEX={bin:'Binance F','bin.s':'Binance S',byb:'Bybit F','byb.s':'Bybit S',okx:'OKX F','okx.s':'OKX S',bgt:'Bitget F',gat:'Gate F',mexc:'MEXC F',bgx:'BingX F',ast:'Aster F','ast.s':'Aster S'};
async function pmK(k,c){const N=40,sp=k.endsWith('.s'),x=k.split('.')[0];let a=[];
 if(x==='bin')a=(sp?await jx(`https://api.binance.com/api/v3/klines?symbol=${c}USDT&interval=1m&limit=${N}`):await j(`${F}/fapi/v1/klines?symbol=${c}USDT&interval=1m&limit=${N}`)).map(z=>[+z[0],+z[4],+z[7]]);
 else if(x==='ast')a=(await jx(sp?`https://sapi.asterdex.com/api/v1/klines?symbol=${c}USDT&interval=1m&limit=${N}`:`https://fapi.asterdex.com/fapi/v1/klines?symbol=${c}USDT&interval=1m&limit=${N}`)).map(z=>[+z[0],+z[4],+z[7]]);
 else if(x==='byb')a=(await jx(`https://api.bybit.com/v5/market/kline?category=${sp?'spot':'linear'}&symbol=${c}USDT&interval=1&limit=${N}`)).result.list.map(z=>[+z[0],+z[4],+z[6]]);
 else if(x==='okx')a=(await jx(`https://www.okx.com/api/v5/market/candles?instId=${c}-USDT${sp?'':'-SWAP'}&bar=1m&limit=${N}`)).data.map(z=>[+z[0],+z[4],+z[7]]);
 else if(x==='bgt')a=(await jx(`https://api.bitget.com/api/v2/mix/market/candles?symbol=${c}USDT&productType=USDT-FUTURES&granularity=1m&limit=${N}`)).data.map(z=>[+z[0],+z[4],+z[6]]);
 else if(x==='gat')a=(await jx(`https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${c}_USDT&interval=1m&limit=${N}`)).map(z=>[+z.t*1000,+z.c,+z.sum]);
 else if(x==='mexc'){const d=(await jx(`https://contract.mexc.com/api/v1/contract/kline/${c}_USDT?interval=Min1&start=${Math.floor(Date.now()/1000)-N*60}`)).data;a=d.time.map((t,i)=>[+t*1000,+d.close[i],+d.amount[i]])}
 else if(x==='bgx')a=(await jx(`https://open-api.bingx.com/openApi/swap/v3/quote/klines?symbol=${c}-USDT&interval=1m&limit=${N}`)).data.map(z=>[+z.time,+z.close,+z.volume*+z.close]);
 return a.filter(z=>z[1]>0&&isFinite(z[2])).sort((p,q)=>p[0]-q[0])}
async function pmWhere(o){const c=o.s.replace(/USDT$/,'');const R=[];
 // 1000PEPE на OKX, Gate, Bitget и споте называется PEPE, 1000SHIB на Bybit — SHIB1000: не нашли под одним именем — пробуем второе
 const NN=kxN(o.s),c2=NN[1]||c,N2=k=>k==='byb'?[byN(o.s).replace(/USDT$/,'')]:c2===c||k==='bin'||k==='ast'?[c]:k==='mexc'?NN.slice(0,5):k==='gat'?[...new Set([c2,...NN])].filter(b=>!Object.keys(gtCt).length||gtCt[b+'_USDT']):k==='bgt'||k==='bgx'?[c,c2]:[c2];
 await Promise.all(Object.keys(PMEX).map(async k=>{try{let a=[];for(const q of N2(k)){try{a=await pmK(k,q)}catch(e){a=[]}if(a.length&&/^(okx|bgt|gat|mexc|bgx)/.test(k)&&!pxOur(a[a.length-1][1],q+'USDT',o.s))a=[];if(a.length>=25)break}if(a.length<25)return;const n=a.length,b=pmMed(a.slice(0,n-15).map(z=>z[2])),rec=a.slice(n-15).reduce((s,z)=>s+z[2],0),ref=a[n-16][1],mv=(a[n-1][1]/ref-1)*100;
  let t0=null;const thr=Math.max(.5,Math.min(1.5,mv/2));for(let i=n-15;i<n;i++)if((a[i][1]/ref-1)*100>=thr){t0=a[i][0];break}
  R.push({k,mult:b>0?rec/(b*15):null,add:Math.max(0,rec-b*15),vol:rec,mv,t0})}catch(e){erq(e)}}));
 if(!R.length)return null;const tot=R.reduce((s,r)=>s+r.add,0)||1;R.forEach(r=>r.share=r.add/tot*100);R.sort((p,q)=>q.add-p.add);
 const first=R.filter(r=>r.t0).sort((p,q)=>p.t0-q.t0)[0];const L=R[0];
 return {lead:L.k,share:L.share,mult:L.mult,first:first&&first.k,firstT:first&&first.t0,rows:R.slice(0,6),t:Date.now()}}
const pmWhereTx=(w,full,st)=>{if(!w)return'<span class="mut">–</span>';const fs=w.first===w.lead;if(full&&st==='acc')return `Набирают позицию на <b>${PMEX[w.lead]}</b>: там ${Math.round(w.share)}% нового объёма${w.mult?` (×${w.mult.toFixed(1)} к обычному)`:''}.<br><span class="mut">${w.rows.map(r=>`${PMEX[r.k]}: +$${fm(r.add)}${r.mult?' ×'+r.mult.toFixed(1):''}`).join(' · ')}</span>`;if(!full)return `<b>${PMEX[w.lead]}</b> <span class="mut">${Math.round(w.share)}%${fs?' · первая':''}</span>`;
 return `Толкают на <b>${PMEX[w.lead]}</b>: там ${Math.round(w.share)}% нового объёма${w.mult?` (×${w.mult.toFixed(1)} к обычному)`:''}${fs?', и цена там пошла первой':w.first?`; первой цена пошла на ${PMEX[w.first]}`:''}.<br><span class="mut">${w.rows.map(r=>`${PMEX[r.k]}: +$${fm(r.add)}${r.mult?' ×'+r.mult.toFixed(1):''}${r.t0?' · с '+new Date(r.t0).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):''}`).join(' · ')}</span>`};
// начало пампа: последний раз, когда цена была у основания, перед самым высоким хаем за сутки
function pmStartCalc(K){const n=K.length;if(n<30)return null;const c=+K[n-1][4],P=pmP();let hi=0;for(let i=0;i<n;i++)if(+K[i][2]>=+K[hi][2])hi=i;
 if(n-1-hi>144)return null;const H=+K[hi][2];let lo=0;for(let i=0;i<=hi;i++)if(+K[i][3]<=+K[lo][3])lo=i;const L=+K[lo][3],rise=(H/L-1)*100;if(rise<Math.max(P*1.5,4))return null;
 const lvl=L+(H-L)*.2;let st=lo;for(let i=hi;i>=lo;i--)if(+K[i][3]<=lvl){st=i;break}let b=st;for(let i=st-1;i>=Math.max(lo,st-6);i--)if(+K[i][3]<+K[b][3]*.998)b=i;
 const sp=+K[b][3];if((c/sp-1)*100<P*.7)return null;return {t5:+K[b][0],p:sp,h:H}}
// «разгон»: свечи, где выполнились условия стадии «Разгон» с вкладки «Пампы» — рост от порога за 15 мин, объём ×2 к обычному, покупок больше 52%.
// Отмечаем первую такую свечу каждого движения — она появляется раньше, чем «старт» (тому нужен рост от 4.5%)
const PMR={};function pmRunCalc(K){const n=K.length,P=pmP(),out=[];if(n<60)return out;let last=-99;
 for(let i=Math.max(51,n-288);i<n;i++){const c15=(+K[i][4]/+K[i-3][4]-1)*100;if(c15<P)continue;const base=pmMed(K.slice(i-51,i-3).map(x=>+x[7]));if(!(base>0))continue;
  let q=0,tb=0;for(let k=i-2;k<=i;k++){q+=+K[k][7];tb+=+K[k][10]}if(q/3/base<2||tb/q<.52)continue;
  // новый «разгон» — только если прошлое движение закончилось: цена вернулась туда, где был прошлый разгон. Догоны на том же пампе не отмечаем
  if(i-last>12){const pr=out[out.length-1];let back=!pr;if(pr)for(let k=last+1;k<=i;k++)if(+K[k][3]<=pr.p){back=true;break}if(back)out.push({t:+K[i][0],p:+K[i][4],c15,rv:q/3/base})}last=i}
 return out.slice(-2)}
async function pmStartSet(s,K){try{const r=pmRunCalc(K),o=PMR[s];if(JSON.stringify(r.map(x=>x.t))!==JSON.stringify((o||[]).map(x=>x.t))){PMR[s]=r;if(s===sel)try{marks()}catch(e){erq(e)}}}catch(e){erq(e)}
 const z=pmStartCalc(K),old=PMS[s];if(!z){if(old){delete PMS[s];pmsSave();if(s===sel)try{marks()}catch(e){erq(e)}}return}
 if(old&&old.t5===z.t5)return;let t=z.t5,pp=z.p;try{const M=await j(`${F}/fapi/v1/klines?symbol=${s}&interval=1m&startTime=${t}&limit=5`);M.forEach(x=>{if(+x[3]<=pp){pp=+x[3];t=+x[0]}})}catch(e){erq(e)}
 PMS[s]={t,p:pp,t5:z.t5,h:z.h};pmsSave();if(s===sel)try{marks()}catch(e){erq(e)}}
const PMSC={};
async function pmStartSel(){const s=sel;if(!s||!D[s]||document.hidden)return;if(window.bnBan&&bnBan()||window.bnBusy&&bnBusy())return;if(PMSC[s]&&Date.now()-PMSC[s]<120000)return;PMSC[s]=Date.now();
 try{const K=await j(`${F}/fapi/v1/klines?symbol=${s}&interval=5m&limit=288`);if(Array.isArray(K))await pmStartSet(s,K)}catch(e){erq(e)}}
{let ls='';setInterval(()=>{if(sel!==ls){ls=sel;setTimeout(pmStartSel,1500)}},1000);setInterval(pmStartSel,60000)}
async function pmDeep(d,withT){const o=PM[d.s]||(PM[d.s]={s:d.s,t0:Date.now()});o.seen=Date.now();
 try{const KK=await j(`${F}/fapi/v1/klines?symbol=${d.s}&interval=5m&limit=288`),K=KK.slice(-60),n=K.length;if(n<20)return;const cl=K.map(x=>+x[4]),qv=K.map(x=>+x[7]),tb=K.map(x=>+x[10]),c=cl[n-1];
  const fr=Math.max(.15,Math.min(1,(Date.now()-+K[n-1][0])/3e5)),vNow=qv[n-1]/fr;   // текущая свеча не закрыта — её объём досчитываем по прошедшему времени, иначе начало пампа занижено
  const base=pmMed(qv.slice(0,n-3)),v3=(qv[n-3]+qv[n-2]+vNow)/3,v12=qv.slice(n-12).reduce((a,x)=>a+x,0)/12;
  o.rv=base>0?v3/base:null;o.rv1=base>0?v12/base:null;o.v15=v3*3;
  const q3=qv.slice(n-3).reduce((a,x)=>a+x,0);o.buy=q3>0?tb.slice(n-3).reduce((a,x)=>a+x,0)/q3*100:null;
  if(!isFinite(o.buy))o.buy=null;if(!isFinite(o.rv))o.rv=null;o.c15=(c/cl[n-4]-1)*100;o.c1=(c/cl[Math.max(0,n-13)]-1)*100;o.c4=(c/cl[Math.max(0,n-49)]-1)*100;
  let g=0;for(let i=n-12;i<n;i++)if(cl[i]>cl[i-1])g++;o.smooth=g/12;
  const hi=Math.max(...K.slice(n-12).map(x=>+x[2]));o.fromHi=(1-c/hi)*100;o.spark=cl.slice(n-36);
  await pmStartSet(d.s,KK);if(PMS[d.s])o.rise=(d.p/PMS[d.s].p-1)*100;
 }catch(e){o.err=1;return}
 try{const H=await j(`${F}/futures/data/openInterestHist?symbol=${d.s}&period=5m&limit=13`);if(H.length>=2){const a=+H[0].sumOpenInterest,b=+H[H.length-1].sumOpenInterest;o.oi=a>0?(b/a-1)*100:null;o.oiUsd=+H[H.length-1].sumOpenInterestValue||b*d.p||null}}catch(e){erq(e)}
 if(d.fr!=null)o.fr=d.fr;else try{o.fr=+(await j(`${F}/fapi/v1/premiumIndex?symbol=${d.s}`)).lastFundingRate}catch(e){erq(e)}if(!isFinite(o.fr))o.fr=null;
 if(withT)try{const T=await j(`${F}/fapi/v1/aggTrades?symbol=${d.s}&limit=1000`);if(Array.isArray(T)){const W=pmWin(T);o.who=W.length>=30?pmWho(W):null}}catch(e){erq(e)}
 pmClass(o,d,1);if(o.st!=='watch'&&pmWq<5&&(!o.where||Date.now()-o.where.t>60000)){pmWq++;try{const w=await pmWhere(o);if(w)o.where=w}catch(e){erq(e)}}
 pmAlert(o,d);pmGt(o,d)}
// Пампер из турнира призраков берёт монеты со вкладки «Пампы» сам — даже если оповещения о пампах выключены
const PMGT={};function pmGt(o,d){if(cfg.gtOn===false||!(o.st==='run'||o.st==='sq')||(o.sc||0)<50)return;const now=Date.now();if(PMGT[o.s]&&now-PMGT[o.s]<30*6e4)return;PMGT[o.s]=now;
 try{gtOpen('pm',o.s,1,`${PMST[o.st][0].replace(/^\S+\s/,'')}: ${pmSg(o.c15)} за 15м, объём ×${(o.rv||0).toFixed(1)}, оценка ${o.sc}`,o.sc)}catch(e){erq(e)}}
function pmClass(o,d,noAl){const P=pmP(),rv=o.rv||0,b=o.buy??50,oi=o.oi??0,w=o.who;let st='watch';
 if(o.c15>=P&&rv>=2&&b>=52)st=oi<=-2&&(o.fr??0)<0?'sq':'run';
 else if(o.c1>=P*2&&o.c15<P*.3&&(o.rv1||0)>=1.5&&b<50)st='dist';
 else if((o.rv1||0)>=2&&Math.abs(o.c1)<P*.8&&oi>=3)st='acc';
 else if(o.c15>=P*.6&&rv>=1.5)st='run';
 o.st=st;let sc=Math.min(30,rv*6)+Math.max(0,Math.min(20,(b-50)*1.2))+Math.max(0,Math.min(20,(o.c15||0)/P*10))+Math.max(0,Math.min(15,oi*1.5))+(o.smooth||0)*5;
 if(w&&w.kind!=='crowd')sc+=15;if(w&&w.delta>20)sc+=5;if(st==='dist')sc=Math.min(sc,55);if(st==='watch')sc=Math.min(sc,40);/* «признаков мало» и оценка 71 рядом спорили между собой */o.sc=isFinite(sc)?Math.round(Math.min(100,sc)):0;o.p=d.p;o.t=Date.now();if(!noAl)pmAlert(o,d)}
const PMST={run:['🚀 Разгон','Цена растёт на объёме, покупают по рынку','#2ebd85'],sq:['💥 Шорт-сквиз','Растёт, а ОИ падает и фандинг минусовой — выбивают шортистов','#f97316'],acc:['🧲 Набор','Объём и ОИ растут, а цена почти стоит — кто-то набирает позицию','#60a5fa'],dist:['⚠ Раздача','Был сильный рост, сейчас объём большой, но покупатели слабеют — могут сливать','#f6465d'],watch:['👀 Наблюдение','Пока только присматриваем: признаков пампа мало','var(--m)']};
// слова не должны спорить с цифрами рядом: «покупают по рынку» стояло и при 37% покупок, «в 0.5 раза больше обычного» — при объёме вдвое меньше обычного
const pmDs=o=>{const b=o.buy;return o.st!=='run'||b==null||b>=52?PMST[o.st][1]:b<48?'Цена растёт, но по рынку больше продают, чем покупают — рост может не удержаться':'Цена растёт на объёме, покупают и продают почти поровну'};
const pmRv=v=>v>=1.15?`в ${v.toFixed(1)} раза больше обычного`:v<.87?`меньше обычного (×${v.toFixed(1)})`:'как обычно';
const pmAt=t=>{const d=new Date(t);return (d.toDateString()===new Date(Date.now()).toDateString()?'':'вчера ')+'в '+d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})};
function pmWhoTx(w,full){if(!w)return w===null&&full?'Сделок мало — за 15 минут меньше 30, кто покупает, не понять':'<span class="mut">–</span>';if(w.kind==='algo'){const a=w.algo;return full?`Алгоритм: одинаковые покупки по ~$${fm(a.usd)} × ${nP(a.n,'раз','раза','раз')}, это ${Math.round(a.share)}% всех покупок${w.span>0?' за '+rbDur(w.span*1e3):''}${a.tmr?`, ${a.ex?'ровно':'примерно'} каждые ~${a.every<10?a.every.toFixed(1):Math.round(a.every)}с`:''}`:`🤖 алго ${Math.round(a.share)}%`}
 if(w.kind==='whale')return full?`Крупный игрок: самые большие 3% сделок дают ${Math.round(w.big.share)}% покупок${w.span>0?' за '+rbDur(w.span*1e3):''} (от $${fm(w.big.min)})`:`🐋 кит ${Math.round(w.big.share)}%`;return full?(w.delta<-10?'Крупного покупателя не видно, толпа больше продала, чем купила'+(w.span>0?' — за '+rbDur(w.span*1e3):''):'Покупает толпа — крупного участника не видно'):'толпа'}
const PMAL={},pmSg=v=>(v<0?'−':'+')+Math.abs(v||0).toFixed(1)+'%';   // «Набор» бывает и при небольшом минусе: раньше выходило «+-0.3%»
function pmAlert(o,d){const th=cfg.pmAl||0;if(!th||o.sc<th||o.st==='dist'||o.st==='watch')return;if(cfg.pmWho&&!(o.who&&o.who.kind!=='crowd'))return;const now=Date.now();if(PMAL[o.s]&&now-PMAL[o.s]<30*6e4)return;const bag=btcAgainst(o.s,1);if(bag!=null&&(cfg.btcF||'mark')==='mute')return;PMAL[o.s]=now;
 const c=o.s.replace('USDT',''),t=`${PMST[o.st][0]} ${c} ${pmSg(o.c15)} за 15м · объём ×${(o.rv||0).toFixed(1)} · покупки ${Math.round(o.buy||0)}%`+(o.who&&o.who.kind!=='crowd'?' · '+pmWhoTx(o.who).replace(/<[^>]+>/g,''):'')+(o.where?(o.st==='acc'?` · набирают на ${PMEX[o.where.lead]}`:` · толкают на ${PMEX[o.where.lead]}`):'')+` · ${o.sc}/100`+(bag!=null?' · ⚠ против BTC':'');
 try{ghOpen('pm',o.s,1,`${PMST[o.st][0].replace(/^\S+\s/,'')}: ${pmSg(o.c15)} за 15м, объём ×${(o.rv||0).toFixed(1)}, оценка ${o.sc}`,o.sc)}catch(e){erq(e)}hush('pd',o.s,{src:'pm',dir:1});toast(t,o.s,15000,{src:'pm',dir:1});try{sfx(cfg.sUp)}catch(e){erq(e)}say('Памп '+c+', '+PMST[o.st][0].replace(/^\S+\s/,''));
 if(cfg.pmTg){const cc=tgCard(d,`${PMST[o.st][0]} <code>${hx(c)}</code> <b>${pmSg(o.c15)}</b> за 15м · оценка ${o.sc}/100\nОбъём ×${(o.rv||0).toFixed(1)} к обычному · покупки ${Math.round(o.buy||0)}%`+(o.oi!=null?` · ОИ ${pcS(o.oi,1)} за 1ч`:'')+(mvType(1,o.oi)?`\n↻ ${mvTx(mvType(1,o.oi),o.oi)}`:'')+(o.where?`\n${o.st==='acc'?'Набирают':'Толкают'} на ${PMEX[o.where.lead]} (${Math.round(o.where.share)}% нового объёма${o.where.first===o.where.lead?', пошла первой':''})`:'')+(o.who?`\n${pmWhoTx(o.who,1).replace(/<[^>]+>/g,'')}`:'')+(bag!=null?'\n'+btcTx(bag):''));tgSend(cc.text,0,cc.kb,'pd',{src:'pm',dir:1,s:o.s})}
 arch('pd',o.s,`${PMST[o.st][0].replace(/^\S+\s/,'')}: ${pmSg(o.c15)} за 15м, объём ×${(o.rv||0).toFixed(1)}, оценка ${o.sc}`,1)}
async function pmPoll(){if(pmBusy||(!mkLead&&!(cfg.pmView&&!document.hidden))||document.hidden&&!cfg.pmAl&&cfg.gtOn===false)return;if(window.bnBan&&bnBan())return;if(window.bnBusy&&bnBusy())return;pmBusy=1;
 pmWq=0;try{const C=pmCand();for(let i=0;i<C.length;i++){if(window.bnBusy&&bnBusy())break;await pmDeep(C[i],i<5);if(cfg.pmView)pmRender();await sleep(150)}
  const now=Date.now();for(const s in PM)if(now-PM[s].seen>30*6e4)delete PM[s]}finally{pmBusy=0;pmLast=Date.now()}if(cfg.pmView)pmRender()}
function pmLoop(){clearInterval(pmT);if(cfg.pmView||cfg.pmAl||cfg.gtOn!==false)pmT=setInterval(pmPoll,cfg.pmView?20000:40000)}
function pmGo(s){setView('chart');if(sel!==s)pick(s);[300,1200,2500].forEach(ms=>setTimeout(()=>{try{marks()}catch(e){erq(e)}},ms))}
// ===== РАДАР: всё по монете в одной строке, самое горячее сверху
let rdT=0;const RDK={imp:'⚡',pd:'🔥',ps:'⤒',rb:'🤖',den:'🧱',wh:'🐋',dex:'💧',cex:'🏦',sm:'🧠',al:'🔔',lq:'💧',bt:'▤'};
function rdShow(v){cfg.rdView=v;$('rdv').hidden=!v;clearInterval(rdT);if(v){rdRender(1);rdT=setInterval(()=>{if(!document.hidden)rdRender()},2000)}vSync()}
function rdData(){const now=Date.now(),out=[],RBm={},ANm={},ARm={},WHm={};
 if(typeof RB!=='undefined')RB.forEach(x=>{if(!rbAct(x)||x.conf<(cfg.rbConf||50))return;const o=RBm[x.s]||(RBm[x.s]={b:0,s:0,u:0,c:0});x.side==='BUY'?o.b++:o.s++;o.u+=x.usd||0;o.c=Math.max(o.c,x.conf)});
 for(const k in AN){const a=AN[k];if(!anLive(a))continue;const o=ANm[a.s];if(!o||a.dist<o.dist)ANm[a.s]=a}
 for(const a of ARC){if(now-a.t>15*6e4)break;if(!a.s)continue;const o=ARm[a.s]||(ARm[a.s]={n:0,k:{},last:null});o.n++;o.k[a.k]=(o.k[a.k]||0)+1;if(!o.last&&a.dir)o.last=a}
 try{for(const w of whAgg())if(w.s)WHm[w.s]=w}catch(e){erq(e)}
 for(const s in D){const d=D[s];if(!d||!d.p||!okS(d))continue;const m1=pmCh(d,1),m5=pmCh(d,5),m15=pmCh(d,15),pm=typeof PM!=='undefined'?PM[s]:null,rb=RBm[s],an=ANm[s],ar=ARm[s],wh=WHm[s];
  const mv=Math.min(25,Math.abs(m5||0)*5+Math.abs(m15||0)*1.5),sp=Math.min(15,Math.max(0,((d.tps||1)-1)*5)),
   pu=pm&&pm.st&&pm.st!=='watch'&&now-(pm.t||0)<10*6e4?(pm.st==='run'||pm.st==='sq'?Math.min(25,(pm.sc||0)*.3):pm.st==='acc'?10:5):0,
   rbs=rb?Math.min(15,(rb.b+rb.s)*4+rb.u/2e4):0,whs=wh?Math.min(10,Math.abs(wh.d1||0)/1e5*2):0,ans=an&&an.dist<1?5:0,als=ar?Math.min(10,ar.n*2.5):0;
  const sc=Math.round(mv+sp+pu+rbs+whs+ans+als);if(sc<8)continue;
  const dir=pm&&(pm.st==='run'||pm.st==='sq')?1:Math.sign(m5||m15||0);let gv=null;if(ar&&ar.last){try{const src={rb:'rb',imp:'imp',pd:'pm'}[ar.last.k];if(src){const g=ghVerdict(src,ar.last.dir,s);if(g&&!/мало сделок/.test(g.t))gv=g.v}}catch(e){erq(e)}}
  out.push({s,d,sc,dir,m1,m5,m15,pm,rb,an,ar,wh,gv})}
 return out.sort((a,b)=>b.sc-a.sc)}
function rdRender(full){const V=$('rdv');if(!V||!cfg.rdView)return;const f=cfg.rdF||'all';
 if(full||!V.querySelector('.rdl')){V.innerHTML=`<div class="abh"><div class="abt"><b>📡 Радар</b></div><div class="abhow">Всё, что происходит с монетой прямо сейчас, в одной строке: как движется цена, стадия пампа, роботы, киты, плотность рядом, алерты за 15 минут и как такие сигналы отрабатывал призрак. <b>Сила</b> — сумма всего этого, самое горячее всегда сверху. <span class="mut">Клик по строке — открыть монету на графике.</span></div>
  <div class="abmodes">${[['all','Все'],['up','▲ Растут'],['dn','▼ Падают']].map(([k,n])=>`<button class="${f===k?'on':''}" data-rdf="${k}">${n}</button>`).join('')}<span class="mut" id="rdst" style="margin-left:10px;align-self:center"></span></div></div><div class="rdl"></div>`}
 const L=rdData().filter(o=>f==='all'||(f==='up'?o.dir>0:o.dir<0)).slice(0,50),B=V.querySelector('.rdl');if(B.matches(':hover')&&!full&&B._t&&Date.now()-B._t<6000)return;B._t=Date.now();
 $('rdst').textContent=`${nP(L.length,'монета','монеты','монет')} в движении · обновляется каждые 2 с`;
 const pc=v=>v==null||!isFinite(v)?'<span class="mut">–</span>':`<span class="${v>=0?'up':'dn'}">${pcS(v,Math.abs(v)<10?2:1)}</span>`;
 if(!L.length){B.innerHTML='<div class="emp">Пока тихо: ни одна монета не набрала силы. Как только где-то пойдёт движение, объём, роботы или алерты — она появится здесь.</div>';return}
 B.innerHTML=`<table class="pmtb"><thead><tr><th style="text-align:left">Монета</th><th style="text-align:left">Сила</th><th>1м</th><th>5м</th><th>15м</th><th>Сделки</th><th style="text-align:left">Памп</th><th style="text-align:left">Роботы</th><th style="text-align:left">Киты</th><th style="text-align:left">Плотность</th><th style="text-align:left">Алерты 15м</th><th>Призрак</th></tr></thead><tbody>${L.map(o=>{const c=o.s.replace('USDT',''),col=o.sc>=60?'#f0b90b':o.sc>=35?'#2ebd85':'#8a8f98',pm=o.pm,P=pm&&pm.st&&pm.st!=='watch'&&PMST[pm.st];
  return `<tr data-rd="${o.s}" class="${o.sc>=60?'hot':''}"><td class="rdc"><b>${c}</b> <span class="mut">${ghP(o.d.p)}</span></td>
  <td class="rdc"><span class="rdbar"><i style="width:${Math.min(100,o.sc)}%;background:${col}"></i></span><b>${o.sc}</b>${o.dir?` <span class="${o.dir>0?'up':'dn'}">${o.dir>0?'▲':'▼'}</span>`:''}</td>
  <td>${pc(o.m1)}</td><td>${pc(o.m5)}</td><td>${pc(o.m15)}</td><td>${o.d.tps>1.3?`<span class="${o.d.tps>=3?'up':''}">×${o.d.tps.toFixed(1)}</span>`:'<span class="mut">–</span>'}</td>
  <td class="rdc">${P?`<span class="rdch" style="background:color-mix(in srgb,${P[2]} 18%,transparent);color:${P[2]}">${P[0]}</span> <span class="mut">${pm.sc}</span>`:'<span class="mut">–</span>'}</td>
  <td class="rdc">${o.rb?`${o.rb.b?`<span class="up">▲${o.rb.b}</span> `:''}${o.rb.s?`<span class="dn">▼${o.rb.s}</span> `:''}<span class="mut">$${fm(o.rb.u)}</span>`:'<span class="mut">–</span>'}</td>
  <td class="rdc">${o.wh?`<span class="up">L $${fm(o.wh.L)}</span> / <span class="dn">S $${fm(o.wh.S)}</span>${o.wh.d1?` <span class="${o.wh.d1>0?'up':'dn'}">${o.wh.d1>0?'+':'−'}$${fm(Math.abs(o.wh.d1))}/ч</span>`:''}`:'<span class="mut">–</span>'}</td>
  <td class="rdc">${o.an?`<span class="${o.an.side>0?'up':'dn'}">${o.an.side>0?'покупка':'продажа'} $${fm(o.an.usd)}</span> <span class="mut">в ${o.an.dist.toFixed(2)}%</span>`:'<span class="mut">–</span>'}</td>
  <td class="rdc">${o.ar?Object.entries(o.ar.k).map(([k,n])=>`<span class="rdi" title="${hx((ARK[k]||[k])[0])}">${RDK[k]||'•'}${n>1?n:''}</span>`).join(''):'<span class="mut">–</span>'}</td>
  <td>${o.gv==null?'<span class="mut">–</span>':o.gv>0?'<span title="такие сигналы у призрака в плюсе">✅</span>':o.gv<0?'<span title="такие сигналы у призрака в минусе">❌</span>':'<span title="средне">➖</span>'}</td></tr>`}).join('')}</tbody></table>`}
$('rdv').addEventListener('click',e=>{const t=e.target,fb=t.closest('[data-rdf]');if(fb){cfg.rdF=fb.dataset.rdf;save();rdRender(1);return}const r=t.closest('[data-rd]');if(r){const s=r.dataset.rd;setView('chart');try{pick(s)}catch(er){erq(er)}}});
// вкладка «Радар» убрана (11 дек.) — вместо неё «Всё о монете» под графиком
if(cfg.rdView||(cfg.tabs&&cfg.tabs.includes('radar'))){cfg.rdView=false;if(cfg.tabs)cfg.tabs=cfg.tabs.filter(t=>t!=='radar');try{save()}catch(e){erq(e)}}
// ---- насколько хорошо работают роботы: после появления робота смотрим, куда пошла цена через 5/15/60 мин
const RBH=[5,15,60],RBD={buyer:'Много раз подряд покупает одинаковым объёмом по рынку — кто-то набирает позицию.',seller:'То же, но продаёт — кто-то разгружается.',clock:'Покупает/продаёт по расписанию: в одну и ту же секунду каждой минуты или ровно раз в 15, 20, 30 с (TWAP — алгоритм крупного игрока).',mm:'Стоит заявками с обеих сторон и зарабатывает на спреде — направления не даёт.',mover:'Держит крупную заявку и переставляет её за ценой — двигает/держит цену.',uptick:'Стоит лучшей ценой в стакане и перебивает на тик, когда его обходят, — ведёт цену за собой.',ice:'Айсберг: показывает маленькую заявку, а исполняет крупный объём частями.'};
let RBS=lsGet('rbStat',{q:[],st:{},last:{}});
function rbsAdd(x){try{const d=D[x.s];if(!d||!d.p||!RBT[x.type])return;const k=x.s+x.type+x.side,now=Date.now();if(now-(RBS.last[k]||0)<15*6e4)return;RBS.last[k]=now;RBS.q.push({s:x.s,ty:x.type,dir:x.side==='BUY'?1:-1,p:d.p,t:now,h:0});if(RBS.q.length>600)RBS.q.splice(0,RBS.q.length-600);rbsN=1}catch(e){erq(e)}}
let rbsN=0,rbsFB=0;
function rbsCnt(o,h,r){const add=c=>{c.n++;if(r>0)c.w++;c.sum+=r},S=RBS.st[o.ty]||(RBS.st[o.ty]={});add(S[h]||(S[h]={n:0,w:0,sum:0}));if(h===15){const C=RBS.cs||(RBS.cs={}),k=o.s+'|'+o.ty;add(C[k]||(C[k]={n:0,w:0,sum:0}))}}
function rbsSave(){try{localStorage.setItem('rbStat',JSON.stringify(RBS))}catch(e){erq(e)}}
function rbsTick(){const now=Date.now();let ch=rbsN;rbsN=0;for(const o of RBS.q){while(o.h<RBH.length&&now-o.t>=RBH[o.h]*6e4){const h=RBH[o.h];if(now-o.t>h*6e4+9e4){(o.m=o.m||[]).push(h);o.h++;ch=1;continue}const d=D[o.s];if(!d||!d.p){o.h=9;break}rbsCnt(o,h,(d.p/o.p-1)*100*o.dir);o.h++;ch=1}}
 if(ch){/* результат пропущен, потому что скринер был закрыт, — в очередь, его посчитает rbsFill по свечам */const M=RBS.q.filter(o=>o.h>=RBH.length&&o.m&&o.m.length&&now-o.t<2*864e5);if(M.length)RBS.ms=(Array.isArray(RBS.ms)?RBS.ms:[]).concat(M).slice(-300);RBS.q=RBS.q.filter(o=>o.h<RBH.length&&now-o.t<3*3600e3);for(const k in RBS.last)if(now-RBS.last[k]>3600e3)delete RBS.last[k];const ks=Object.keys(RBS.cs||{});if(ks.length>800)ks.slice(0,ks.length-800).forEach(k=>delete RBS.cs[k]);rbsSave()}}
setInterval(rbsTick,20000);
// один лёгкий запрос раз в 7 с: минутные свечи от появления робота, из них — цена через 5, 15 и 60 минут
async function rbsFill(){if(rbsFB||!mkLead||!Array.isArray(RBS.ms)||!RBS.ms.length||!Object.keys(D).length||(window.bnBan&&bnBan())||(window.bnBusy&&bnBusy()))return;const o=RBS.ms.pop();if(!o||!D[o.s]||!(o.p>0)||!RBT[o.ty]||!Array.isArray(o.m)||Date.now()-o.t>2*864e5)return rbsSave();
 rbsFB=1;try{const T0=Math.floor(o.t/6e4)*6e4,K=await j(`${F}/fapi/v1/klines?symbol=${o.s}&interval=1m&startTime=${T0}&limit=62`);if(Array.isArray(K))for(const h of o.m){const x=RBH.includes(h)&&K.find(q=>+q[0]===T0+(Math.round((o.t+h*6e4-T0)/6e4)-1)*6e4);if(x&&+x[4]>0)rbsCnt(o,h,(+x[4]/o.p-1)*100*o.dir)}}
 catch(e){erq(e);o.f=(o.f||0)+1;if(o.f<3)RBS.ms.unshift(o)}finally{rbsFB=0;rbsSave()}}
setInterval(rbsFill,7000);
function ciRbTypes(s){const c0=s.replace('USDT',''),off=(cfg.ciCol||{}).rb;
 const rows=Object.keys(RBT).map(ty=>{const S=(RBS.st||{})[ty]||{},c=S[15],m=ty==='mm',v=aoSure(c),w=m?'без направления':!c||!c.n?'ещё нет данных':c.n<30?'мало данных':aoWord(c),a=c&&c.n?c.sum/c.n:0;
  return `<tr title="${hx(RBD[ty])}"><td><b style="color:color-mix(in srgb,${RBT[ty][1]} var(--km,100%),var(--t))">${RBT[ty][0]}</b></td>${RBH.map(k=>m?'<td class="mut">–</td>':ciPct(S[k])).join('')}<td class="cio">${c&&c.n&&!m?`<span class="${a>=0?'up':'dn'}">${a>=0?'+':'−'}${Math.abs(a).toFixed(2)}</span>`:'–'}</td><td class="mut">${c&&!m?c.n:'–'}</td><td class="cio mut">${m?'–':ciOn((RBS.cs||{})[s+'|'+ty])}</td><td class="${v>0?'up':v<0?'dn':'mut'}">${w}</td></tr>`}).join('');
 return `<div class="cic ciw">${ciHead('rb','🧭 Роботы по видам','кто это — наведите на строку','После появления робота смотрим, ушла ли цена в его сторону через 5, 15 и 60 минут: покупашка — вверх, продавашка — вниз. 50% — как монетка.')}${off?'':`<table class="cita"><thead><tr><th>Вид</th><th>5 мин</th><th>15 мин</th><th>1 час</th><th class="cio" title="Средний ход за 15 минут в сторону робота">Средний, %</th><th>Случаев</th><th class="cio" title="Угадано через 15 минут на этой монете">${hx(c0)}</th><th>Вывод</th></tr></thead><tbody>${rows}</tbody></table>`}</div>`}

