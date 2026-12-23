// ===== ФЬЮЧЕРС ПРОТИВ СПОТА: фьючерс резко ушёл ниже индекса (средняя цена спота по биржам) относительно своей обычной разницы.
// Проверено на минутных данных Binance: 107 монет, 14 дней декабря 2026. Дешевле нормы на 0.7%+ — 126 случаев на 36 монетах. Вход с задержкой в минуту, как у живого сайта: через 5 минут цена выше в 56%, через 15 — в 63%, через час — в 56%.
// Дороже нормы — преимущества нет (около 50%), поэтому об этом не алертим, только показываем разницу в поле под монетой.
var BZ={},bzBusy=0;const bzThr=()=>(cfg.bzP||.7)*100;
// K — минутные свечи премии фьючерса (доля), последняя ещё не закрыта. Ответ: m — обычная разница за 2 часа, dv — отклонение от неё в б.п., hit — прошло ли правило
function bzEval(K,thr){const x=K.slice(0,-1).map(k=>+k[4]*1e4),n=x.length-1;if(n<100||x.some(v=>!isFinite(v)))return null;const md=a=>{const b=a.slice().sort((p,q)=>p-q),h=b.length>>1;return b.length%2?b[h]:(b[h-1]+b[h])/2},W=x.slice(Math.max(0,n-120),n),m=md(W),mad=md(W.map(v=>Math.abs(v-m)))*1.48,dv=x[n]-m,pv=x[n-1]-m;
 // две минуты подряд в одну сторону: одиночный прокол — это прострел, а не перекос
 return {m,dv,hit:Math.abs(dv)>=thr&&Math.abs(dv)>6*Math.max(mad,1)&&Math.abs(pv)>=thr*.6&&(pv>0)===(dv>0)}}
// L — ответ premiumIndex по всем монетам (его и так забираем раз в 20 с ради фандинга)
function bzFeed(L){if(!Array.isArray(L))return;const now=Date.now(),thr=bzThr(),C=[];for(const x of L){const d=D[x.symbol],ip=+x.indexPrice;if(!d||!(ip>0)||!d.p||isEq(x.symbol))continue;d.bz=(d.p/ip-1)*1e4;if(cfg.bzAl===false||!mkLead||!(d.vol>=5e6)||!okS(d))continue;const b=BZ[d.s];if(b&&(now-(b.al||0)<36e5||now-b.at<55e3))continue;
  const dv=d.bz-(b&&b.m||0);if(dv<=-thr*.7)C.push([dv,d])}
 if(!C.length||bzBusy||window.bnBan&&bnBan()||window.bnBusy&&bnBusy())return;C.sort((a,b)=>a[0]-b[0]);bzRun(C.slice(0,4).map(x=>x[1]))}
async function bzRun(L){bzBusy=1;for(const d of L){const o=BZ[d.s]||(BZ[d.s]={});o.at=Date.now();try{const K=await j(`${F}/fapi/v1/premiumIndexKlines?symbol=${d.s}&interval=1m&limit=123`);if(!Array.isArray(K))continue;const r=bzEval(K,bzThr());if(!r)continue;o.m=r.m;if(r.hit&&r.dv<0){o.al=Date.now();bzFire(d,r)}}catch(e){erq(e)}}bzBusy=0}
const bzPc=v=>(v>=0?'+':'−')+Math.abs(v/100).toFixed(2)+'%';
function bzFire(d,r){const c=d.s.replace('USDT',''),t=`Фьючерс дешевле спота: ${bzPc(r.m+r.dv)}, обычно ${bzPc(r.m)}`;arch('bz',d.s,t,1);if(alMuted('bz'))return;toast(`⚖️ ${c}: ${t}. Примерно в 6 случаях из 10 через 15 минут цена выше`,d.s,15000,{src:'bz',dir:1});try{sfx(cfg.sAl)}catch(e){erq(e)}
 if(cfg.bzTg===true)try{const cc=tgCard(d,`⚖️ <b>Фьючерс дешевле спота</b> <code>${hx(c)}</code>\nСейчас ${bzPc(r.m+r.dv)}, обычно ${bzPc(r.m)}\nНа истории через 15 минут цена выше примерно в 6 случаях из 10`);tgSend(cc.text,0,cc.kb,'bz')}catch(e){erq(e)}}

// ===== СМЕНА ЧАСА: в первую минуту часа объём в среднем ×1.8, размах свечи ×1.6 (140 монет из 140, 14 дней декабря 2026).
// Сторону угадать нельзя (одинаковая в 47% часов), и рывок не продолжается (42–46%). Поэтому это не сигнал, а предупреждение с цифрами самой монеты.
var HRC={};
// K — минутные свечи; сравниваем первую минуту каждого часа с десятью минутами до и после
function hrCalc(K){const md=a=>a.slice().sort((x,y)=>x-y)[a.length>>1],q=K.map(k=>+k[7]),g=K.map(k=>(k[2]-k[3])/k[1]),V=[],R=[];
 for(let i=10;i<K.length-11;i++){if(Math.round(+K[i][0]/6e4)%60)continue;const W=[];for(let z=i-10;z<=i+10;z++)if(z!==i)W.push(z);const mq=md(W.map(z=>q[z])),mg=md(W.map(z=>g[z]));if(mq>0&&mg>0){V.push(q[i]/mq);R.push(g[i]/mg)}}
 return V.length>=6?{v:md(V),r:md(R),n:V.length}:null}
function hrGet(s){const o=HRC[s],now=Date.now();if((!o||now-o.t>3*36e5)&&!(window.bnBan&&bnBan())&&!(window.bnBusy&&bnBusy())){const ks=Object.keys(HRC);if(ks.length>60)delete HRC[ks[0]];HRC[s]={t:now,r:o?o.r:null};
  j(`${F}/fapi/v1/klines?symbol=${s}&interval=1m&limit=1500`).then(K=>{if(Array.isArray(K))HRC[s]={t:Date.now(),r:hrCalc(K)}}).catch(e=>{erq(e);HRC[s]={t:Date.now()-3*36e5+6e4,r:null}})}return o&&o.r}
function hrTick(at){const C=$('chart');if(!C)return;let E=$('hrb');if(!E){E=document.createElement('div');E.id='hrb';E.hidden=true;C.appendChild(E)}
 const now=(at||Date.now())+(cdOff||0),sec=Math.floor(now%36e5/1e3),ok=cfg.hrOn!==false&&sel&&D[sel]&&!isEq(sel)&&!document.body.classList.contains('nochart');if(!ok||(sec>=60&&sec<3540)){E.hidden=true;if(ok&&sec>=3480)hrGet(sel);return}
 const r=hrGet(sel),pre=sec>=3540;E.textContent=(pre?`Смена часа через ${3600-sec} с`:'Первая минута часа')+(r?r.v>=1.2||r.r>=1.2?` · обычно объём ×${r.v.toFixed(1)}, свеча ×${r.r.toFixed(1)}`:' · эта монета обычно спокойна':'');E.title='В первую минуту часа срабатывают алгоритмы: объём и размах больше обычного. В какую сторону дёрнет — предсказать нельзя';E.classList.toggle('now',!pre);E.hidden=false}
setInterval(()=>{if(!document.hidden)try{hrTick()}catch(e){erq(e)}},1000);
