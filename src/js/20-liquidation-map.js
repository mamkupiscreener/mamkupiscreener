// ===== КАРТА ЛИКВИДАЦИЙ на графике (как у Coinglass/Hyblock): оценка, где выбьет позиции.
// Прирост ОИ в монетах за каждые 5 минут (≈40 часов истории) = новые позиции по средней цене свечи (в долларах ОИ растёт и от одной только цены — карта завышала бы в 2–5 раз). Делим на лонги/шорты по доле покупок по рынку,
// раскладываем по плечам, которые у этой монеты вообще есть (lqLv), и кладём на цену ликвидации. Падение ОИ — закрытия, уменьшаем всё пропорционально.
// Уровень, до которого цена уже доходила, считается выбитым и убирается.
const LQM={s:'',t:0,busy:0,L:new Map(),S:new Map(),st:0,key:'',h:''},LQLEV=[[10,.3],[25,.3],[50,.25],[100,.15]],LQMM=.005;   // LQMM — поддерживающая маржа: биржа закрывает не когда залог съеден весь, а когда от позиции осталось ~0.5%. Плечо 100× — это 0.5% от входа, а не 1%
const lqmOn=()=>!!cfg.lqmOn;
// Плечо у каждой монеты своё: 100× и выше на Binance есть у 11 из 300 самых торгуемых, у четверти потолок 20×, у SKYAI — 10× с маржой 5%. Раньше карта всем рисовала 50× и 100× вплотную к цене — таких позиций там нет.
// Проверка на неделе настоящих ликвидаций Gate (23.12.2026), связь карты с ними сверх самого движения цены: монеты с плечом до 25× — в среднем 0.20 → 0.31 (у 5 из 7 лучше, у 2 хуже), 50–75× — 0.21 → 0.23.
// На BTC и ETH с настоящей маржой 0.4% вышло чуть хуже (0.32 → 0.31), поэтому ниже 0.5% не опускаемся: для них расчёт прежний
const lqLv=(m,mm)=>{if(!(m>0))return [LQLEV,LQMM];let L;if(m<=5)L=[[m,1]];else if(m<=10)L=[[5,.3],[m,.7]];else if(m<=30)L=[[5,.15],[10,.3],[m,.55]];else{L=LQLEV.filter(x=>x[0]<=m).map(x=>x.slice());const lost=1-L.reduce((a,x)=>a+x[1],0),z=L[L.length-1];if(lost>.001){if(m<z[0]*1.1)z[1]+=lost;else L.push([m,lost])}}return [L,Math.max(mm||0,LQMM)]};
// таблицу Binance приносит автозадача в ветку data; храним у себя, обновляем раз в сутки. Новой монеты в ней нет — берём обычные для альта 50×
const LQTU='https://raw.githubusercontent.com/mamkupiscreener/mamkupiscreener/data/lev.json';
let LQT=lsGet('lqlev',null),LQTM=null,lqtP=null,lqtB=0;
const lqtOk=d=>!!d&&d.v===1&&Array.isArray(d.g)&&d.g.length>3&&d.g.every(x=>Array.isArray(x)&&x[0]>=1&&x[0]<=500&&x[1]>0&&x[1]<.5&&typeof x[2]==='string');
function lqLev(s){if(!LQTM&&lqtOk(LQT)){LQTM=new Map();for(const [l,m,t] of LQT.g)for(const c of t.split(' '))LQTM.set(c+'USDT',[+l,+m])}return LQTM&&LQTM.get(s)||(/^(BTC|ETH)USDT$/.test(s)?[125,.004]:[50,.015])}
function lqLoad(){const now=Date.now();if(lqtOk(LQT)&&now-LQT.at<864e5||now<lqtB)return Promise.resolve();if(lqtP)return lqtP;lqtB=now+6e5;
 const C=new AbortController(),tm=setTimeout(()=>C.abort(),6e3);
 return lqtP=fetch(LQTU,{signal:C.signal}).then(r=>r.ok?r.json():null).then(d=>{if(lqtOk(d)){LQT={v:1,at:Date.now(),g:d.g};LQTM=null;LQM.t=0;try{localStorage.setItem('lqlev',JSON.stringify(LQT))}catch(e){erq(e)}}}).catch(()=>{/* нет связи — прошлая таблица или обычные плечи, повтор через 10 минут */}).finally(()=>{clearTimeout(tm);lqtP=null})}
// pre — более старая история по часам ([ОИ 1ч, свечи 1ч], ~20 дней): из неё берём всё, что было до начала 5-минутной
function lqmCalc(oi,k,pre,lev){const [LV,MM]=lqLv(...(lev||[])),L=new Map(),S=new Map(),LB=new Map();if(!Array.isArray(oi)||!Array.isArray(k)||oi.length<3||k.length<3)return {L,S,LB,st:0};
 const p0=+k[k.length-1][4],st=p0*.0025,key=p=>Math.round(p/st);
 const cut=x=>{const h=+x[2],l=+x[3];for(const q of [...L.keys()])if(q*st>=l){L.delete(q);LB.delete('L'+q)}for(const q of [...S.keys()])if(q*st<=h){S.delete(q);LB.delete('S'+q)}};
 const put=(M,sd,q,a,lv,t)=>{M.set(q,(M.get(q)||0)+a);const b=LB.get(sd+q)||{l:{},t0:t,t1:t};b.l[lv]=(b.l[lv]||0)+a;b.t1=t;LB.set(sd+q,b)};
 let prev=null;const run=(oi,k,iv,until)=>{const K={};for(const x of k)K[Math.floor(+x[0]/iv)]=x;let lastI=0;
  for(const o of oi.slice().sort((a,b)=>a.timestamp-b.timestamp)){if(+o.timestamp>=until)break;const ti=Math.floor(+o.timestamp/iv),v=+o.sumOpenInterest,x=K[ti-1];
   if(x){cut(x);lastI=ti-1}
   if(prev!=null&&x&&v>0){const d=v-prev,P=(+x[2]+ +x[3]+ +x[4])/3,qv=+x[7],sh=qv>0?Math.min(.8,Math.max(.2,+x[10]/qv)):.5,t=+x[0];
    if(d>0)for(const [lv,w] of LV){const a=d*P*w;put(L,'L',key(P*(1-1/lv+MM)),a*sh,lv,t);put(S,'S',key(P*(1+1/lv-MM)),a*(1-sh),lv,t)}
    else if(d<0&&prev>0){const f=Math.max(0,1+d/prev);for(const M of [L,S])for(const [q,u] of M)M.set(q,u*f);for(const b of LB.values())for(const z in b.l)b.l[z]*=f}}
   if(v>0)prev=v}
  return {K,lastI}};
 const t5=Math.min(...oi.map(o=>+o.timestamp));
 if(pre&&Array.isArray(pre[0])&&Array.isArray(pre[1])&&pre[0].length>2){const r=run(pre[0],pre[1],36e5,t5);for(const ti in r.K)if(+ti>r.lastI&&(+ti+1)*36e5<=t5)cut(r.K[ti])}
 const r=run(oi,k,3e5,Infinity);for(const ti in r.K)if(+ti>r.lastI)cut(r.K[ti]);return {L,S,LB,st}}

async function lqmLoad(force){const s=sel;if(!lqmOn()||!s||LQM.busy)return;if(!force&&(LQM.s===s&&Date.now()-LQM.t<12e4||LQM.bad&&LQM.bad.s===s&&Date.now()-LQM.bad.t<6e4))return;if(window.bnBan&&bnBan())return;LQM.busy=1;
 try{await lqLoad();const H=LQM.h1&&LQM.h1.s===s&&Date.now()-LQM.h1.t<9e5?LQM.h1:null;   // часовая история меняется медленно — раз в 15 минут
  const [oi,k,o1,k1]=await Promise.all([j(`${F}/futures/data/openInterestHist?symbol=${s}&period=5m&limit=500`),j(`${F}/fapi/v1/klines?symbol=${s}&interval=5m&limit=500`),H?H.oi:j(`${F}/futures/data/openInterestHist?symbol=${s}&period=1h&limit=500`).catch(()=>null),H?H.k:j(`${F}/fapi/v1/klines?symbol=${s}&interval=1h&limit=500`).catch(()=>null)]);if(s!==sel)return;
  if(!H&&Array.isArray(o1)&&Array.isArray(k1))LQM.h1={s,t:Date.now(),oi:o1,k:k1};Object.assign(LQM,lqmCalc(oi,k,[o1,k1],lqLev(s)),{s,t:Date.now(),key:''})}catch(e){LQM.t=Date.now()-9e4;LQM.bad={s,t:Date.now()}/* монета без истории ОИ (новая, снятая): раньше 4 запроса повторялись каждые 3 секунды */}finally{LQM.busy=0}}
function lqmInfo(b,pp){const lb=LQM.LB&&LQM.LB.get((b.sd>0?'L':'S')+b.q),tot=lb?Object.values(lb.l).reduce((a,x)=>a+x,0):0,ago=t=>{const m=Math.round((Date.now()-t)/6e4);return m<60?m+' мин':m<1440?Math.round(m/60)+' ч':Math.round(m/1440)+' дн'};
 return `<b style="color:${b.sd>0?'#f7931a':'#3d8bfd'}">${b.sd>0?'Ликвидации лонгов':'Ликвидации шортов'} ≈ $${fm(b.u)}</b><br>Цена ${ghP(b.p)} — ${b.sd>0?'ниже':'выше'} текущей на ${Math.abs((b.p/pp-1)*100).toFixed(2)}%`+(lb&&tot>0?`<br><span class="mut">Плечи:</span> ${Object.entries(lb.l).sort((a,b)=>b[0]-a[0]).map(([lv,a])=>`${lv}× ${Math.round(a/tot*100)}%`).join(' · ')}<br><span class="mut">Набирали:</span> ${lb.t0===lb.t1?ago(lb.t0)+' назад':ago(lb.t1)+' – '+ago(lb.t0)+' назад'}`:'')+`<br><span class="mut" style="font-size:11px">Оценка по приросту открытого интереса Binance · плечо по монете до ${lqLev(LQM.s)[0]}×${LQACC.n?` · карта попадала ${LQACC.w} из ${LQACC.n} (${Math.round(LQACC.w/LQACC.n*100)}%)`:''}</span>`}
function lqmSvg(W2,H2,pp){const st=LQM.st,MW=Math.min(170,W2*.18),B=[];let mx=0;LQM.B=B;LQM.mx=0;LQM.MW=MW;
 for(const [M,sd] of [[LQM.L,1],[LQM.S,-1]])for(const [q,u] of M){const p=q*st;if(!(u>0)||(sd>0?p>=pp:p<=pp))continue;const y0=cs.priceToCoordinate(p+st/2),y1=cs.priceToCoordinate(p-st/2);if(y0==null||y1==null)continue;const ya=Math.min(y0,y1),yb=Math.max(y0,y1);if(yb<0||ya>H2)continue;const yc=(ya+yb)/2,th=Math.max(1,Math.min(2,yb-ya-1));B.push({p,u,sd,q,ya:yc-th/2,hh:th,yc,bh:yb-ya});if(u>mx)mx=u}
 LQM.mx=mx;if(!mx)return '';const C=sd=>sd>0?'#f7931a':'#3d8bfd',top=sd=>B.filter(b=>b.sd===sd).sort((a,b)=>b.u-a.u);let o='';const TL=top(1),TS=top(-1);
 for(const b of [...TL.slice(0,3),...TS.slice(0,3)])if(b.u>=mx*.3)o+=`<rect x="0" y="${b.yc-Math.min(b.bh,6)/2}" width="${W2}" height="${Math.min(b.bh,6)}" fill="${C(b.sd)}" fill-opacity=".06"/>`;
 for(const b of B){const w=Math.max(1,b.u/mx*MW);o+=`<rect x="${(W2-w).toFixed(1)}" y="${b.ya.toFixed(1)}" width="${w.toFixed(1)}" height="${b.hh.toFixed(1)}" fill="${C(b.sd)}" fill-opacity=".5"/>`}
 const used=[];for(const T of [TL,TS]){let n=0;for(const b of T){if(n>=2||b.u<mx*.2)break;const y=b.ya+b.hh/2,yt=Math.max(8,Math.min(H2-8,y));if(used.some(u=>Math.abs(u-yt)<18))continue;used.push(yt);n++;const w=Math.max(1,b.u/mx*MW),c=C(b.sd);o+=`<line x1="${W2-w-64}" y1="${y}" x2="${W2-w-3}" y2="${y}" stroke="${c}" stroke-width="1" stroke-opacity=".6"/><text class="lqt" x="${W2-w-68}" y="${yt+4}" text-anchor="end" fill="${c}" font-size="11" font-weight="700" paint-order="stroke" stroke="${cfg.col.bg||'#000'}" stroke-opacity=".85" stroke-width="3">${b.sd>0?'Л':'Ш'} $${fm(b.u)}</text>`}}
 for(const m of LQM.mk||[]){if(m.s!==sel)continue;const y=cs.priceToCoordinate(m.p);if(y==null||y<0||y>H2)continue;const c=m.ok?'#2ebd85':'#8a8f98',t=m.ok?`✓ выбило ${m.sd>0?'лонги':'шорты'} $${fm(m.sum)}`:'✗ пусто — ликвидаций не было',tw=t.length*6.2+14,x=W2-MW-tw-90;o+=`<rect x="${x}" y="${y-9}" width="${tw}" height="17" rx="8" fill="${c}" fill-opacity=".9"/><text x="${x+7}" y="${y+4}" fill="#fff" font-size="10.5" font-weight="700">${t}</text>`}
 return `<g class="lqm">${o}</g>`}
setInterval(()=>{if(lqmOn()&&!document.hidden&&!document.body.classList.contains('nochart'))lqmLoad()},3000);
// ===== СВЕРКА КАРТЫ С РЕАЛЬНЫМИ ЛИКВИДАЦИЯМИ: цена прошла крупный кластер — были ли в эту минуту настоящие ликвидации этой стороны на Binance.
// На графике у уровня — «✓ выбило $X» или «✗ пусто» (10 минут), в подсказке — сколько раз карта попала (копится по всем монетам).
LQM.rl=[];LQM.chk=[];LQM.mk=[];
let LQACC=lsGet('lqmAcc',{n:0,w:0});
function lqmLiq(s,side,usd,t){if(s!==LQM.s)return;LQM.rl.push([t||Date.now(),side,usd,s]);const lim=Date.now()-6e5;while(LQM.rl.length&&LQM.rl[0][0]<lim)LQM.rl.shift()}
function lqmTick(){if(!lqmOn()||!LQM.st||LQM.s!==sel||!D[sel]||!D[sel].p)return;const p=D[sel].p,pp=LQM.pp,now=Date.now();LQM.pp=p;
 if(pp&&pp!==p&&LQM.s===sel){let mx=0;for(const M of [LQM.L,LQM.S])for(const u of M.values())if(u>mx)mx=u;const lo=Math.min(p,pp),hi=Math.max(p,pp);
  for(const [M,sd] of [[LQM.L,1],[LQM.S,-1]]){if(sd>0?p>pp:p<pp)continue;for(const [q,u] of [...M]){const lp=q*LQM.st;if(lp<lo||lp>hi)continue;M.delete(q);LQM.key='';if(u>=Math.max(5e4,mx*.3))LQM.chk.push({s:sel,p:lp,sd,u,t:now})}}}
 for(const c of LQM.chk.slice()){if(now-c.t<6e4)continue;LQM.chk.splice(LQM.chk.indexOf(c),1);if(c.s!==LQM.s)continue;const side=c.sd>0?'SELL':'BUY';let sum=0;for(const x of LQM.rl)if(x[3]===c.s&&x[1]===side&&x[0]>=c.t-15e3&&x[0]<=c.t+6e4)sum+=x[2];
  const ok=sum>=2e3;LQACC.n++;if(ok)LQACC.w++;try{localStorage.setItem('lqmAcc',JSON.stringify(LQACC))}catch(e){erq(e)}LQM.mk.push({s:c.s,p:c.p,sd:c.sd,ok,sum,u:c.u,t:now});LQM.key=''}
 LQM.mk=LQM.mk.filter(m=>now-m.t<6e5)}
setInterval(()=>{try{lqmTick()}catch(e){erq(e)}},1000);

