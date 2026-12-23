// ===== ИЗ-ЗА ЧЕГО ИМПУЛЬС: крупная заявка по рынку, короткий удар, ликвидации, стопы за экстремумом, разъеденная или снятая плотность.
// Пороги прикинуты по 18 импульсам на лентах Bybit (36 монето-дней): заявка от 10% объёма хода была в 12 из них, 40% объёма за 10 секунд — в 14, пробой 4-часового экстремума — в 10.
// Пробой часового экстремума был почти всегда (16 из 18), поэтому он ничего не объясняет и не показывается. Стопы биржи не публикуют — о них судим по пробою и падению ОИ и пишем «похоже».
// whyTape и whyText без изменений скопированы в worker/worker.js — менять в обоих местах
function whyTape(T,dir){let c=null,big=null,im=0,vd=0,va=0,b10=0,w=0,sum=0;const L=T.filter(x=>x.u>0&&x.p>0).sort((a,b)=>a.t-b.t),D=[];
 for(let i=0;i<L.length;i++){const x=L[i];va+=x.u;if(x.d===dir){vd+=x.u;D.push(x)}if(c&&x.d===c.d&&x.t-c.t<=2){c.u+=x.u;c.p1=x.p;c.t=x.t}else c={d:x.d,t:x.t,u:x.u,p0:i?L[i-1].p:x.p,p1:x.p};if(c.d===dir&&(!big||c.u>big.u)){big=c}}
 for(const x of D){sum+=x.u;while(x.t-D[w].t>1e4)sum-=D[w++].u;b10=Math.max(b10,sum)}
 if(big)im=Math.max(0,dir*(big.p1/big.p0-1)*100);return {big:big?big.u:0,im,b10,vd,va,t0:L.length?L[0].t:0,n:L.length}}
// x: dir, mv — ход в %, V — весь объём хода на бирже main, tape:[[биржа, whyTape]], liq — $ ликвидаций, wall:{usd,p,eat}, lvl — часов у пробитого экстремума, oi — % ОИ, rob — кто работает; m — формат суммы, pf — формат цены
function whyText(x,m,pf){const up=x.dir>0,R=[],tp=(x.tape||[]).filter(q=>q[1]&&q[1].n>=30),all=tp.reduce((a,q)=>[a[0]+q[1].vd,a[1]+q[1].va],[0,0]),sd=all[1]>0?all[0]/all[1]:null,VD=(x.V||0)*(sd==null?.6:sd),pc=v=>Math.min(99,Math.round(v*100));
 if(x.wall)R.push([x.wall.eat===1?.75:.5,(x.wall.eat===1?'разъели':x.wall.eat===0?'убрали':'прошли')+` плотность $${m(x.wall.usd)} на ${pf(x.wall.p)}`]);
 if(VD>0&&x.liq>=1e4&&x.liq/VD>=.04)R.push([Math.min(1,.45+x.liq/VD*3),`ликвидации ${up?'шортов':'лонгов'} $${m(x.liq)}`+(x.liqEx&&x.liqEx!==x.main?` на ${x.liqEx}`:` — ${pc(x.liq/VD)}% объёма хода`)]);
 if(VD>0&&tp.length){const b=tp.slice().sort((a,c)=>c[1].big-a[1].big)[0],s=b[1].big/VD,i=x.mv>0?b[1].im/x.mv:0,z=tp.slice().sort((a,c)=>c[1].b10-a[1].b10)[0],q=z[1].b10/VD;
  if(b[1].big>=5e3&&(s>=.1||s>=.04&&i>=.2))R.push([Math.min(1,.4+s*2+i*.5),`на ${b[0]} одной заявкой ${up?'купили':'продали'} $${m(b[1].big)} по рынку`+(s>=.1&&(!x.main||b[0]===x.main)?` — ${pc(s)}% объёма хода`:'')]);
  if(q>=.4)R.push([.3+q*.5,`на ${z[0]} за 10 секунд ${up?'купили':'продали'} $${m(z[1].b10)} по рынку`])}
 if(x.lvl){const w=`пробит ${up?'максимум':'минимум'} за ${x.lvl} ч`;if(x.oi!=null&&x.oi<=-.5)R.push([.62,`похоже на стопы: ${w}, открытый интерес −${Math.abs(x.oi).toFixed(1)}%`]);else R.push([.33,w])}
 if(x.rob)R.push([.35,x.rob]);R.sort((a,b)=>b[0]-a[0]);
 if(!R.some(r=>r[0]>.35)&&sd!=null){const E=[...new Set(tp.map(q=>q[0]))],w=E.length>3?`на ${E.length} биржах`:'на '+E.join(', ').replace(/, ([^,]+)$/,' и $1');R.unshift([0,sd>=.55?`крупных заявок ${w} не видно — много мелких ${up?'покупок':'продаж'} (${pc(sd)}% ленты)`:`явной причины не видно: крупных заявок ${w} нет, перевеса в ленте тоже`])}
 return R.slice(0,R[2]&&R[2][0]>=.6?3:2).map(r=>r[1]).join('; ')}
// плотности исчезают из списка, как только цена их прошла, — помним те, что видели за последние 10 минут
function whyWalls(d,L){const n=Date.now(),W=d.wl||(d.wl={});for(const x of L){const k=x.side+':'+x.p,o=W[k];W[k]={side:x.side,p:x.p,usd:Math.max(x.usd,o?o.usd:0),t:n}}for(const k in W)if(n-W[k].t>6e5)delete W[k]}
var WLQ={};
function whyLiq(s,side,usd,t){if(!(usd>0))return;const a=WLQ[s]||(WLQ[s]=[]),n=Date.now();a.push([t||n,side,usd]);while(a.length&&(a[0][0]<n-96e4||a.length>600))a.shift()}
async function whyTapes(s,t0,tm){const lim=p=>Promise.race([p.catch(()=>null),new Promise(r=>setTimeout(r,2200,null))]),NN=kxN(s),
 bin=async()=>{let R=[],q=`&startTime=${tm}`;for(let i=0;i<3;i++){const a=await j(`${F}/fapi/v1/aggTrades?symbol=${s}${q}&limit=1000`);if(!Array.isArray(a)||!a.length)break;R=R.concat(a.map(x=>({t:x.T,d:x.m?-1:1,p:+x.p,u:+x.p*+x.q})));if(a.length<1000||a[a.length-1].T>tm+9e4)break;q=`&fromId=${a[a.length-1].a+1}`}return R},
 byb=async()=>{const r=await jx(`https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=${byN(s)}&limit=1000`);return ((r.result&&r.result.list)||[]).map(x=>({t:+x.time,d:x.side==='Buy'?1:-1,p:+x.price,u:+x.price*+x.size}))},
 okx=async()=>{await psCt('okx');const c=NN.map(x=>x+'-USDT-SWAP').find(x=>okCt[x]);if(!c)return null;const r=await jx(`https://www.okx.com/api/v5/market/trades?instId=${c}&limit=500`);if(r.data&&r.data[0]&&!pxOur(+r.data[0].px,c.replace('-USDT-SWAP','USDT'),s))return null;return (r.data||[]).map(x=>({t:+x.ts,d:x.side==='buy'?1:-1,p:+x.px,u:+x.px*+x.sz*okCt[c]}))},
 gat=async()=>{await psCt('gat');const c=NN.map(x=>x+'_USDT').find(x=>gtCt[x]);if(!c)return null;const r=await jx(`https://api.gateio.ws/api/v4/futures/usdt/trades?contract=${c}&limit=1000`);if(Array.isArray(r)&&r[0]&&!pxOur(+r[0].price,c.replace('_USDT','USDT'),s))return null;return (Array.isArray(r)?r:[]).map(x=>({t:Math.round(+x.create_time_ms*1e3)||+x.create_time*1e3,d:+x.size>0?1:-1,p:+x.price,u:Math.abs(+x.size)*+x.price*gtCt[c]}))},
 E=[['bin',bin],['byb',byb],['okx',okx],['gat',gat]];
 return (await Promise.all(E.map(async([k,f])=>{const T=await lim(f());return [k,T?T.filter(x=>x.t>=t0):[]]}))).filter(x=>x[1].length)}
// K — минутки монеты (как их отдаёт биржа), W — окно импульса в минутах
// на обвале рынка импульсы идут пачкой: разбираем не больше пяти за полминуты, чтобы не упереться в лимит биржи
var WHYT=[];
async function impWhy(d,hit,K,W,pct){const nw=Date.now();WHYT=WHYT.filter(t=>nw-t<3e4);if(WHYT.length>=5||window.bnBusy&&bnBusy())return null;WHYT.push(nw);const n=K.length,w=Math.min(n-1,Math.max(1,Math.min(W,20))+1),X=K.slice(n-w);let i0=0,im=0,bm=-1;for(let i=0;i<X.length;i++)if(hit>0?+X[i][3]<+X[i0][3]:+X[i][2]>+X[i0][2])i0=i;
 for(let i=i0;i<X.length;i++){const v=hit*(+X[i][4]/+X[i][1]-1);if(v>bm){bm=v;im=i}}
 const t0=+X[i0][0],p0=hit>0?+X[i0][3]:+X[i0][2],V=X.slice(i0).reduce((a,x)=>a+ +x[7],0),[TP,K15]=await Promise.all([whyTapes(d.s,t0,+X[im][0]),j(`${F}/fapi/v1/klines?symbol=${d.s}&interval=15m&limit=97`).catch(()=>null)]);
 const o={dir:hit,main:rbExN('bin'),mv:pct||Math.abs(d.p/p0-1)*100,V,tape:TP.map(([k,T])=>[rbExN(k),whyTape(T,hit)])};
 o.liq=(WLQ[d.s]||[]).filter(x=>x[0]>=t0&&x[1]===(hit>0?'BUY':'SELL')).reduce((a,x)=>a+x[2],0);
 if(Array.isArray(K15)&&d.p)for(const h of [24,12,4]){const L=K15.filter(x=>+x[0]+9e5<=t0&&+x[0]>=t0-h*36e5);if(L.length<h*4-2)continue;if(hit>0?d.p>Math.max(...L.map(x=>+x[2])):d.p<Math.min(...L.map(x=>+x[3]))){o.lvl=h;break}}
 // самая крупная плотность, которую цена прошла за этот ход
 const in_=p=>hit>0?p>=p0&&p<d.p:p<=p0&&p>d.p,Q=Object.values(d.wl||{}).filter(x=>x.side===-hit&&x.t>=t0-6e4&&in_(x.p)).sort((a,b)=>b.usd-a.usd)[0];
 if(Q&&Q.usd>=Math.max(3e4,V*.05)){const B=(TP.find(x=>x[0]==='bin')||[0,[]])[1],f=B.filter(x=>x.d===hit&&Math.abs(x.p/Q.p-1)<=.0004).reduce((a,x)=>a+x.u,0),seen=B.length&&(hit>0?B[0].p<Q.p:B[0].p>Q.p)&&B.some(x=>hit>0?x.p>Q.p:x.p<Q.p);o.wall={usd:Q.usd,p:Q.p,eat:f>=Q.usd*.4?1:seen?0:null}}
 const r=[...RB.values()].filter(x=>x.s===d.s&&x.side===(hit>0?'BUY':'SELL')&&x.type!=='mm'&&rbAct(x)&&x.conf>=60).sort((a,b)=>b.conf-a.conf)[0];if(r)o.rob=`работает ${rbTn(r).toLowerCase()} на ${rbExN(r.ex)}`;
 return o}
const whyPf=p=>(+p).toFixed(dp(+p));
// причина готова через секунду-две — дописываем её в уже показанный алерт, в архив и в панель
function impWhyPut(e){const w=e.m&&e.m.why;if(!w||e.wOk)return;e.wOk=1;if(e.el&&e.el.isConnected){const b=e.el.querySelector('.cb'),q=document.createElement('em');q.className='cwhy';q.textContent='Из-за чего: '+w;b.insertBefore(q,b.querySelector('.cbt'))}
 if(e.arc){e.arc.txt+=' · '+w;e.arc.why=w;try{localStorage.setItem('arc',JSON.stringify(ARC))}catch(er){erq(er)}}impDirty=1}
