// ===== robots
const RBT={buyer:['Покупашка','#2ebd85'],seller:['Продавашка','#f6465d'],clock:['TWAP','#fbbf24'],mm:['Маркетмейкер','#94a3b8'],mover:['Переставляшка','#a78bfa'],uptick:['Аптик','#22d3ee'],ice:['Айсберг','#60a5fa']};
const rbExN=k=>RBX[String(k).split('.')[0]]||k,rbIsSp=k=>String(k).endsWith('.s'),rbMkN=k=>rbIsSp(k)?'Спот':'Фьючерсы',RBSP={bin:1,byb:1,okx:1,bgt:1,gat:1,ast:1};
const RBX={bin:'Binance',byb:'Bybit',okx:'OKX',bgt:'Bitget',gat:'Gate',mexc:'MEXC',bgx:'BingX',hl:'Hyperliquid',ast:'Aster'};const astSy=new Set(),hlSy=new Set();
const RB=new Map(),rbTr={},rbBk={},rbWs={},rbSt={},rbAlT={},okCt={},okMap={};let rbRaf=0,rbSyms=[],rbKey='',rbF='all',rbFx='all',rbLines=[];
const rbCnt={},rbRate={};setInterval(()=>{for(const k in rbCnt){rbRate[k]=rbCnt[k]||0;rbCnt[k]=0}},1000);
// дешёвые монеты биржи продают пачками, и у каждой своя приставка: 1000PEPE, SHIB1000, 1000000MOG, 1MBABYDOGE, MBABYDOGE. kx разбирает имя: сама монета и сколько её в одной «штуке»
function kx(s){const n=String(s).replace(/USDT$/,''),x=n.match(/^(1000000|10000|1000|1M)(?=[A-Z])/);if(x)return {b:n.slice(x[1].length),m:x[1]==='1M'?1e6:+x[1]};if(n==='SHIB1000')return {b:'SHIB',m:1e3};if(n==='MBABYDOGE')return {b:'BABYDOGE',m:1e6};return {b:n,m:1}}
// под какими именами монета может быть на другой бирже, от самого похожего; первое — как на Binance
function kxN(s){const n=String(s).replace(/USDT$/,''),k=kx(s);return k.m===1?[n]:[...new Set([n,k.b,'1000'+k.b,'10000'+k.b,'1000000'+k.b,'1M'+k.b,'M'+k.b,k.b+'1000'])]}
// монета без приставки → имя на Binance: MOG → 1000000MOGUSDT
// имя монеты с другой биржи → наша: PEPE с OKX и Gate — это 1000PEPE. Сервер 24/7 часто работает по их ценам, и его ссылка «#PEPEUSDT» раньше отвечала «такой монеты нет»
function symAny(s){if(D[s])return s;const b=kx(s).b;return Object.keys(D).find(x=>kx(x).b===b)||''}
let KXI=null,KXT=0;function kxS(b){if(D[b+'USDT'])return b+'USDT';if(!KXI||Date.now()-KXT>6e4){KXT=Date.now();KXI={};for(const s in D){const k=kx(s);if(k.m>1)KXI[k.b]=s}}return KXI[b]||null}
// у 1000PEPE и подобных на OKX, Gate, MEXC и на споте торгуется сама монета: цена там в 1000 раз меньше, чем на графике
// На Bybit SATS, наоборот, в 10 раз крупнее (10000SATS). 0 — цена не сходится и с множителем: на этой бирже под тем же именем другая монета
// Множитель берём из имени, а не из цены: имя без приставки — значит, цена та же. Акция ON на OKX стоит $67.5, монета ON — $0.067, ровно в 1000 раз, и по цене акция сходила за монету с приставкой.
// Исключение — Hyperliquid: kDOGS там, DOGS у нас
const rbMul=(s,p,ex)=>{const P=D[s]&&D[s].p;if(!(P>0))return 1;const r=P/p,k=kx(s);let m=1;if(k.m===1){if(ex==='hl'&&!hlSy.has(k.b)&&hlSy.has('k'+k.b))m=.001}else{m=10**Math.round(Math.log10(r));if(![1,1e3,1e4,1e6].includes(Math.round(k.m/m)))return 0}return Math.abs(r/m-1)>.35?0:m};
// как монета Binance называется на Bybit и Bitget, если иначе
const BYN={'1000SHIBUSDT':'SHIB1000USDT','1000SATSUSDT':'10000SATSUSDT','1000CHEEMSUSDT':'1000000CHEEMSUSDT','1000WHYUSDT':'10000WHYUSDT','1MBABYDOGEUSDT':'1000000BABYDOGEUSDT',SKYAIUSDT:'SKYAI1USDT'},byN=s=>BYN[s]||s;
// MEXC и Bitget присылают пачку сделок от новых к старым. Без разворота соседние заявки одной стороны склеивались в одну большую, и робот на MEXC получал чужой размер
const oldFirst=(a,t)=>a.length>1&&+a[0][t]>+a[a.length-1][t]?a.slice().reverse():a;
function rbTrade(ex,s,side,p,q,T){if(!(p>0&&q>0))return;{const m=rbMul(s,p,ex);if(!m)return;if(m!==1){p=+(p*m).toPrecision(12);q/=m}}{const bk=rbBk[ex+'|'+s];if(bk&&bk.bk)bkFill(bk.bk,side,p,q,Date.now());const z=bk&&bk.ub&&bk.ub[side==='BUY'?'SELL':'BUY'],u=z&&(z.p===p?z.u:z.lp===p&&Date.now()-z.lt<300?z.lu:null);if(u){const f=Math.min(q,u.q);u.fill+=p*f;u.fq+=f;if(u.fq>=u.q*.9){u.rf=(u.rf||0)+1;u.fq=0}}}rbCnt[ex]=(rbCnt[ex]||0)+1;rbSt[ex]='ok';const k=ex+'|'+s,c=rbTr[k]||(rbTr[k]={cur:null,sz:new Map()});c.at=Date.now();rbIce(ex,s,side,p,q,T);
 if(c.cur&&c.cur.side===side&&Math.abs(T-c.cur.T)<=5){c.cur.q+=q;c.cur.pq+=p*q;c.cur.at=Date.now();return}
 if(c.cur)rbOrder(ex,s,c.cur,c);c.cur={side,T,q,pq:p*q,at:Date.now()}}
setInterval(()=>{const n=Date.now();for(const k in rbTr){const c=rbTr[k];if(c.cur&&n-c.cur.at>120){const [ex,s]=k.split('|');rbOrder(ex,s,c.cur,c);c.cur=null}}},100);
// Монета выпала из списка самых объёмных — её стакан и сделки больше не приходят, а место занимали до закрытия вкладки (по ~100 КБ на биржу).
// Самое длинное окно поиска — 15 минут, значит через 16 минут тишины в этих данных нет ничего нужного
function rbSweep(n){const old=n-16*6e4;for(const k in rbTr)if(!(rbTr[k].at>old))delete rbTr[k];for(const k in rbBk)if(!(rbBk[k].lt>old))delete rbBk[k]}
setInterval(()=>rbSweep(Date.now()),60000);
// ПОТОК — покупашка/продавашка, которая бьёт по рынку мелкими заявками РАЗНОГО размера почти без пауз (SKYAI 22.12: заявки по $100–170).
// По размеру и паузам её не узнать, и каждая заявка мельче rbMin. Узнаём по ленте: 4 минуты подряд почти в каждом 30-секундном отрезке одна сторона забирает от 80% объёма.
// Уже найденную держим мягче (от 70%). Порог проверен на лентах 10 монет за сутки: 0–19 коротких срабатываний на монету
const RBFW=8,RBFM=1000;
function rbFlow(ex,s,o,c){if(cfg.rbFlow===false)return;const k=Math.floor(o.T/1e4);let F=c.fl;if(!F||k-F.k>6)F=c.fl={k0:k,k,m:{}};
 if(k>F.k){F.k=k;rbFlowChk(ex,s,F,k-1);const m={};for(const q in F.m)if(+q>=k-RBFW*3-3)m[q]=F.m[q];F.m=m}
 const kk=Math.max(k,F.k),b=F.m[kk]||(F.m[kk]={BUY:[0,0,0],SELL:[0,0,0]}),z=b[o.side];z[0]+=o.pq;z[1]+=o.q;z[2]++}
function rbFlowChk(ex,s,F,e){const N=RBFW*3,a0=e-N+1;if(a0<=F.k0)return;const W=[];for(let i=0;i<RBFW;i++){const w={BUY:0,SELL:0};for(let q=0;q<3;q++){const b=F.m[a0+i*3+q];if(b){w.BUY+=b.BUY[0];w.SELL+=b.SELL[0]}}W.push(w)}
 const B=W.reduce((a,w)=>a+w.BUY,0),S=W.reduce((a,w)=>a+w.SELL,0),side=B>S?'BUY':'SELL',os=B>S?'SELL':'BUY',v=Math.max(B,S),tot=B+S;if(tot<RBFW*RBFM)return;
 const ty=side==='BUY'?'buyer':'seller',act=RB.get([ex,s,ty,side,'flow'].join('|')),hold=!!act&&Date.now()-act.last<30000,share=v/tot,dom=W.filter(w=>w[side]>w[os]*1.2).length/RBFW;
 if(share<(hold?.7:.8)||dom<(hold?.75:.87)||Math.max(...W.map(w=>w[side]))>v*.4)return;   // один крупный удар — не робот
 let n=0,q=0;const H=[];for(let i=a0;i<=e;i++){const b=F.m[i],z=b&&b[side];if(!z||!z[2])continue;n+=z[2];q+=z[1];H.push({t:i*1e4+5e3,p:z[0]/z[1],u:z[0]})}if(n<N)return;
 rbHit({ex,s,type:ty,side,flow:true,q:q/n,p:H[H.length-1].p,usd:v/n,iv:N*10/n,cv:0,n,share,dom,p30:v/RBFW,key:'flow',hist:H})}
const rbFlT=x=>`$${fm(x.p30)} за 30 с, ${Math.round(x.share*100)}% ленты`;
function rbOrder(ex,s,o,c){try{prAdd(ex,s,o)}catch(e){erq(e)}rbFlow(ex,s,o,c);rbSeen(ex,s,o);const usd=o.pq;if(usd<cfg.rbMin)return;const q=+o.q.toPrecision(8),pr=o.pq/o.q,tol=(cfg.rbTol||0)/100,L=c.cl||(c.cl={BUY:[],SELL:[]}),A=L[o.side];
 rbClock(ex,s,o,c,q,pr,tol);
 let b=null,bd=1e9;for(const g of A){const dv=Math.abs(q/g.q-1);if(dv<=tol+1e-9&&dv<bd){bd=dv;b=g}}
 if(!b){if(A.length>300){const cut=o.T-300000;L[o.side]=A.filter(g=>g.t[g.t.length-1]>=cut);if(L[o.side].length>300)return}b={q,qs:[],t:[],ps:[]};L[o.side].push(b)}
 b.t.push(o.T);b.qs.push(q);b.ps.push(pr);while(b.t.length&&b.t[0]<o.T-300000){b.t.shift();b.qs.shift();b.ps.shift()}if(b.t.length>40){b.t.shift();b.qs.shift();b.ps.shift()}b.q=b.qs.reduce((a,x)=>a+x,0)/b.qs.length;
 const n=b.t.length;if(n<Math.max(8,cfg.rbRep))return;
 // строгая проверка ритма. На 36 монето-днях Bybit без неё «роботов» от 60% уверенности на настоящей ленте было 566, а на перемешанной — 543 и 581, то есть почти все случайные. С ней — 50 против 4 и 3
 const H=b.t.map((t,i)=>({t,p:b.ps[i],u:b.qs[i]*b.ps[i]})),Z=prRhy(H);if(!Z||Z.sc<(b.on&&o.T-b.on<3e5?5:8))return;b.on=o.T;b.sc=Math.max(b.sc||0,Z.sc);const iv=[];for(let i=1;i<n;i++)iv.push(b.t[i]-b.t[i-1]);const si=iv.slice().sort((a,b)=>a-b),m=si[si.length>>1];if(m<200)return;const nr=iv.map(x=>{const k=Math.max(1,Math.round(x/m));return {k,e:Math.abs(x/k-m)/m}}),okI=nr.filter(z=>z.k<=3&&z.e<=.25);if(okI.length<iv.length*.75||okI.length<7)return;const es=okI.map(z=>z.e).sort((a,b)=>a-b),sd=es[es.length>>1]*m*1.4;if(m>=55000&&cfg.rbT.includes('clock')&&Math.abs(m/60000-Math.round(m/60000))<.06)return;
 if(rbTwin(ex,s,o.side,b.q,m/1e3,'clk'))return;const mn=Math.min(...b.qs),mx=Math.max(...b.qs);rbHit({ex,s,type:o.side==='BUY'?'buyer':'seller',side:o.side,q:b.q,qmin:mn,qmax:mx,p:pr,usd:b.q*pr,iv:m/1000,cv:sd/m,n,twap:sd/m<.2&&n>=8&&b.t[n-1]-b.t[0]>=120000,key:b.k||(b.k=+q.toPrecision(6)),sc:b.sc,hist:H})}
function rbClock(ex,s,o,c,q,pr,tol){const R=(c.rg||(c.rg={BUY:[],SELL:[]}))[o.side];R.push({T:o.T,q,p:pr});const cut=o.T-15*6e4;while(R.length&&(R[0].T<cut||R.length>1500))R.shift();
 const sec=x=>(x.T%60000)/1000,s0=sec(o),tl=Math.max(.01,tol/2),sim=R.filter(x=>Math.abs(x.q/q-1)<=tl);if(sim.length<4)return;
 const dd=(x,z,P)=>{const d=Math.abs(sec(x)-z)%P;return Math.min(d,P-d)},slot=(x,P,z=s0)=>Math.floor((x.T-z*1e3+P*500)/P/1e3),cnt=(L,P,z)=>{const m=new Set(L.map(x=>slot(x,P,z))),a=[...m];return [m.size,a.length?Math.max(...a)-Math.min(...a)+1:1]};
 let per=60,ins=sim.filter(x=>dd(x,s0,60)<=1.5),[ms,span]=cnt(ins,60);if(ms<4||ms/span<.7)return;
 // бьёт и через полминуты (треть, четверть), и тоже каждую минуту — это один робот с шагом 30 (20, 15) секунд, а не несколько «посекундных». Так исполняются TWAP на Hyperliquid:
 // 23.12 один такой робот на LIT пришёл двумя алертами, на ZEC — «на 2-й» и «на 32-й секунде»
 for(const k of [4,3,2]){const P=60/k;let ok=true;for(let i=1;i<k&&ok;i++){const z=(s0+P*i)%60;ok=cnt(sim.filter(x=>dd(x,z,60)<=1.5),60,z)[0]>=span*.6}if(ok){per=P;ins=sim.filter(x=>dd(x,s0,P)<=1.5);[ms,span]=cnt(ins,P);break}}
 const outR=(sim.length-ins.length)/(span*(per/3-1)),inR=ms/span;if(inR<4*outR+.3)return;
 const by=new Map();ins.forEach(x=>{const k=slot(x,per);if(!by.has(k))by.set(k,x)});const H=[...by.values()].sort((a,b)=>a.T-b.T),qs=H.map(x=>x.q),av=qs.reduce((a,x)=>a+x,0)/qs.length,ds=H.map(x=>dd(x,s0,per)),sdv=Math.sqrt(ds.reduce((a,x)=>a+x*x,0)/ds.length);
 if(rbTwin(ex,s,o.side,av,per,'ord'))return;const sc=Math.round(s0%per);
 rbHit({ex,s,type:'clock',side:o.side,q:av,qmin:Math.min(...qs),qmax:Math.max(...qs),p:pr,usd:av*pr,iv:per,per,cv:sdv/1.5,n:H.length,sec:sc,key:(()=>{for(const y of RB.values())if(y.type==='clock'&&y.ex===ex&&y.s===s&&y.side===o.side&&dd(o,y.sec,Math.min(per,y.per||60))<=2.5&&Math.abs(y.q/av-1)<=.06)return y.key;return 'c'+sc+'|'+(+av.toPrecision(4))})(),hist:H.map(x=>({t:x.T,p:x.p,u:x.q*x.p}))})}
// тот же робот уже найден по другому признаку (ровный интервал или секунда минуты) — второй карточки и второго алерта не заводим
function rbTwin(ex,s,side,q,iv,k){for(const y of RB.values())if(y.ex===ex&&y.s===s&&y.side===side&&!y.flow&&!y.stopped&&(k==='ord'?y.type==='buyer'||y.type==='seller':y.type==='clock')&&Math.abs(y.q/q-1)<=.06&&Math.abs(y.iv/iv-1)<=.1&&Date.now()-y.last<3e5)return y;return null}
const rbClk=x=>x.per<60?`раз в ${x.per} с`:`на ${x.sec}-й секунде минуты`;
// Айсберг — заявку бьют много раз, а её подливают. Одна крупная сделка по цене, где в стакане было видно мало, — не айсберг: на живых биржах за 10 минут так выглядели
// 14 находок из 18, причём с самой высокой уверенностью (на Gate это одиночные сделки по $100–150K). Поэтому самый крупный удар не считаем: без него должно остаться от трёх видимых объёмов и от половины порога в $
// Удар в 30+ раз больше видимого — сделка мимо стакана (на Gate две такие по $150K при видимых $655 подряд): их не считаем вовсе. У настоящих айсбергов удар — в несколько раз больше видимого
const iceBlk=e=>e.bl+(e.c>30*e.vis?e.c:0);
function rbIce(ex,s,side,p,q,T){const st=rbBk[ex+'|'+s];if(!st||!st.B)return;const L=side==='BUY'?st.A:st.B;if(!L||!L.length||L[0][0]!==p)return;const mk=side==='BUY'?'SELL':'BUY',key=mk+p,now=Date.now();
 const e=st.ice[key]||(st.ice[key]={x:0,vis:0,t:now,rf:0,lq:null,t0:now,k:0,mx:0,c:0,T:0,bl:0});if(!(Math.abs(T-e.T)<=5)){e.bl=iceBlk(e);e.k++;e.c=0;e.T=T}e.c+=q;e.mx=Math.max(e.mx,e.c);e.x+=q;e.vis=Math.max(e.vis,L[0][1]);e.t=now;
 const h=e.x-Math.max(e.mx,iceBlk(e));if(e.vis>0&&e.k>=4&&h>=3*e.vis&&h*p>=cfg.rbIce/2&&e.rf>=1&&e.x*p>=cfg.rbIce)rbHit({ex,s,type:'ice',side:mk,q:e.x,p,usd:e.x*p,n:Math.round(e.x/e.vis),nh:h/e.vis,rf:e.rf,key:p})}
// АПТИК — заявка одного и того же объёма, которая встаёт ровно на тик лучше лучшей цены, когда её перебивают.
// Отличие от обычного движения цены: противоположная сторона стакана при этом стоит на месте — робот лезет внутрь спреда, а не едет вместе с ценой.
// Кандидатов на BTC набегает больше тысячи, а обновлений — сотни в секунду, поэтому ищем по указателю объёмов (соседние корзины по 0.21%, допуск ±0.2% всегда попадает в три ближайшие)
const upNew=()=>({i:0,q:new Map()}),upQ=q=>Math.floor(Math.log(q)/.0021);
function upAdd(M,k,u){const a=M.get(k);if(a)a.push(u);else M.set(k,[u])}
function upDel(M,k,u){const a=M.get(k),i=a?a.indexOf(u):-1;if(i<0)return;if(a.length>1)a.splice(i,1);else M.delete(k)}
function upFind(U,side,q){const b=upQ(q);let r=null;for(let i=b-1;i<=b+1;i++){const a=U.q.get(side+i);if(a)for(const u of a)if(Math.abs(u.q/q-1)<=.002&&(!r||u.i<r.i))r=u}return r}
function upSweep(U,cut){for(const a of [...U.q.values()])for(const u of a.slice())if(u.t<cut)upDel(U.q,u.side+upQ(u.q),u)}
// та же заявка с другой стороны стакана: там её тоже переставляют (±3%, хотя бы дважды за минуту)
function upTwin(U,side,q,now){const os=side==='BUY'?'SELL':'BUY',b=upQ(q);for(let i=b-15;i<=b+15;i++){const a=U.q.get(os+i);if(a)for(const u of a)if(u.n>=2&&now-u.t<60000&&Math.abs(u.q/q-1)<=.03)return true}return false}
// z — лучшая цена стороны: чья она (u), какой была и чья была до этого (lp, lu)
function rbUpt(ex,s,st,side,p,q,opp){const ub=st.ub||(st.ub={}),z=ub[side],now=Date.now();if(!z){ub[side]={p,q,u:null};return}
 // стоит на месте — робот жив: раньше заявка, простоявшая лучшей полторы минуты, забывалась, и счёт шагов начинался с нуля
 if(z.p===p){z.q=q;const u=z.u;if(u){if(q<u.q*.2)z.u=null;else{u.t=now;if(u.id&&now-u.hb>2000){u.hb=now;const x=RB.get(u.id);if(x){x.last=now;x.p=p}}}}return}
 const B=side==='BUY',pp=z.p;z.lp=pp;z.lu=z.u;z.lt=now;z.p=p;z.q=q;z.u=null;const st0=Math.abs(p-pp);if(!st.tick||st0<st.tick*.99)st.tick=st0;if(p*q<cfg.rbMin)return;
 const U=st.up||(st.up=upNew()),tk=st.tick,u=upFind(U,side,q);
 if(!u){const n={i:++U.i,side,q,p0:p,p,o:opp,n:0,j:0,t1:0,ins:0,rs:0,ld:0,t:now,t0:now,pm0:(D[s]&&D[s].p)||p,fill:0,fq:0,hb:0,mm:0,mp:0};upAdd(U.q,side+upQ(q),n);z.u=n;return}
 z.u=u;u.t=now;if(u.p===p)return;
 // шаг считаем от лучшей цены ДРУГИХ или от своего прежнего места: робот сперва снимает заявку, и лучшей на миг становится далёкая цена
 const ref=B?Math.max(pp,u.p):Math.min(pp,u.p),better=B?p>ref:p<ref,stp=Math.abs(p-ref),zo=ub[B?'SELL':'BUY'],/* «внутри спреда» — встречная сторона за последнюю секунду не отступала: при обычном росте продавца сперва съедают, и покупатель просто подтягивается следом */ret=!!zo&&((B?opp>zo.p:opp<zo.p)||zo.lp!=null&&(B?zo.p>zo.lp:zo.p<zo.lp)&&now-zo.lt<1000),gap=now-(u.ts||u.t0);u.ts=now;u.n++;
 if(better){if(stp<=tk*3.5)u.j++;if(stp<=tk*1.5)u.t1++;if(!ret)u.ins++;if(B?pp>u.p:pp<u.p)u.rs++;else u.ld++}/* rs — ответил на чужой перебив, ld — поднялся сам */
 {const O=B?st.A:st.B,m=O&&O.find(x=>Math.abs(x[1]/q-1)<=.01);if(m){if(u.mp&&u.mp!==m[0])u.mm++;u.mp=m[0]}}
 if(u.q!==q){upDel(U.q,side+upQ(u.q),u);u.q=q;upAdd(U.q,side+upQ(q),u)}u.p=p;u.o=opp;
 const rq=(()=>{const e=Math.pow(10,Math.floor(Math.log10(q)));return Math.abs(q/e-Math.round(q/e))<1e-6})(),nMin=Math.max(cfg.rbMv||3,rq?12:8);// 5 шагов набирались и случайно: 25 минут живого Binance, 40 монет — 12 роботов против 7 на перемешанных размерах; от 8 шагов — 4 против 0.4
 if(u.n<nMin||u.j<u.n*.7||u.t1<u.n*.6||Math.max(u.ins,u.rs)<u.n*.6)return;
 // один робот — одна карточка: размер чуть плавает, а ключ был из размера, и список заполнялся двойниками
 if(!u.id){let y=null;for(const x of RB.values())if(x.type==='uptick'&&x.ex===ex&&x.s===s&&x.side===side&&Math.abs(x.q/q-1)<=.01){y=x;break}u.k=y?y.key:+q.toPrecision(5);u.f0=y?y.first:u.t0;u.id=[ex,s,'uptick',side,u.k].join('|')}u.hb=now;
 const dp=(D[s]&&D[s].p)||p,mins=Math.max(.25,(now-u.t0)/6e4);
 rbHit({ex,s,type:'uptick',side,q,p,usd:p*q,first:u.f0,n:u.n,jumps:u.j,move:(p/u.p0-1)*100,key:u.k,push:(B?dp/u.pm0-1:1-dp/u.pm0)*100,near:B?dp>=p*(1-(cfg.rbUpNear||.25)/100):dp<=p*(1+(cfg.rbUpNear||.25)/100),gap,spm:u.n/mins,ticks:Math.round((B?p-u.p0:u.p0-p)/tk),fill:u.fill,lead:u.ld/u.n*100,ref:u.rf||0,t1r:u.t1/u.n,insr:Math.max(u.ins,u.rs)/u.n,mmv:u.mm})}
function rbBook(ex,s,B,A){if(!B.length||!A.length)return;{const m=rbMul(s,B[0][0],ex);if(!m)return;if(m!==1)B=B.map(x=>[+(x[0]*m).toPrecision(12),x[1]/m]),A=A.map(x=>[+(x[0]*m).toPrecision(12),x[1]/m])}const k=ex+'|'+s,st=rbBk[k]||(rbBk[k]={pv:null,up:upNew(),mv:{},ice:{}}),now=Date.now();rbSt[ex]='ok';
 let bb=B[0],ba=A[0];for(const x of B)if(x[0]>bb[0])bb=x;for(const x of A)if(x[0]<ba[0])ba=x;
 if(!st.tk){rbUpt(ex,s,st,'BUY',bb[0],bb[1],ba[0]);rbUpt(ex,s,st,'SELL',ba[0],ba[1],bb[0])}/* где есть тики лучшей цены (Binance, Aster), снимок стакана отстаёт от них: вместе они давали ложные шаги туда-сюда */
 for(const [sd,b] of [['BUY',bb],['SELL',ba]]){const e=st.ice[sd+b[0]];if(e){if(e.lq!=null&&b[1]>e.lq*1.05)e.rf++;e.lq=b[1]}}
 if(st.lt&&now-st.lt<250){st.B=B;st.A=A;return}st.lt=now;B=B.slice().sort((a,b)=>b[0]-a[0]).slice(0,20);A=A.slice().sort((a,b)=>a[0]-b[0]).slice(0,20);const mid=(B[0][0]+A[0][0])/2;st.B=B;st.A=A;for(const L of [B,A])for(let i=1;i<L.length;i++){const d=Math.abs(L[i][0]-L[i-1][0]);if(d>0&&!(d>=st.tick*.99))st.tick=d}/* шаг цены — по соседним строкам стакана, а не по первому сдвигу */if(BKR)bkRun(ex,s,st,B,A,now);
 if(st.pv)[[B,st.pv.B,'BUY'],[A,st.pv.A,'SELL']].forEach(([L,P,side])=>{const cnt=new Map();L.concat(P).forEach(x=>cnt.set(x[1],(cnt.get(x[1])||0)+1));const old=new Map(P.slice(1).map(x=>[x[1],x[0]]));
  // лесенка маркетмейкера: если за одно обновление сдвинулись сразу 3+ заявки — это перестановка всего стакана, а не один робот
  const MV=L.slice(1).filter(([pr,q])=>{const op=old.get(q);return cnt.get(q)===2&&op!=null&&op!==pr});if(MV.length>=3){const Q=st.mq||(st.mq=new Map());if(Q.size>400)Q.clear();for(const x of MV)Q.set(side+x[1],now);for(const kk in st.mv)if(kk.startsWith(side))delete st.mv[kk];return}
  L.slice(1).forEach(([pr,q])=>{if(cnt.get(q)!==2||pr*q<cfg.rbMin)return;const op=old.get(q);if(op==null||op===pr)return;const key=side+q,m=st.mv[key]||(st.mv[key]={n:0,t:now,ds:[],pm0:(D[s]&&D[s].p)||mid});const gap=now-(m.ts||m.t);m.ts=now;m.n++;m.t=now;m.p=pr;const dd=Math.abs(pr/mid-1)*100;m.ds.push(dd);if(m.ds.length>20)m.ds.shift();
   const av=m.ds.reduce((a,x)=>a+x,0)/m.ds.length,dcv=av?Math.sqrt(m.ds.reduce((a,x)=>a+(x-av)**2,0)/m.ds.length)/av:0;
   if(m.n>=Math.max(cfg.rbMv||3,8)){const dp=(D[s]&&D[s].p)||mid,Bs=side==='BUY';rbHit({ex,s,type:'mover',side,q,p:pr,usd:pr*q,n:m.n,dist:dd,dcv,push:(Bs?dp/m.pm0-1:1-dp/m.pm0)*100,near:dd<=(cfg.rbMvNear||1),gap})}})});
 st.pv={B,A};
 if(!st.cl||now-st.cl>10000){st.cl=now;if(st.up)upSweep(st.up,now-90000);for(const kk in st.mv)if(now-st.mv[kk].t>120000)delete st.mv[kk];for(const kk in st.ice)if(now-st.ice[kk].t>20000)delete st.ice[kk]}}
const rbMuted=(s,q)=>(cfg.rbMute||[]).some(m=>m.s===s&&Math.abs(q/m.q-1)<=Math.max(.05,(cfg.rbTol||0)/100));
function rbConf(x){if(x.type==='uptick'){const cl=v=>Math.max(0,Math.min(1,v));const sc=.2*cl((x.n||0)/12)+.15*cl((x.jumps||0)/Math.max(1,x.n||1))+.2*cl(((x.insr||0)-.5)/.4)+.15*cl(((x.t1r||0)-.5)/.4)+.1*cl((x.fill||0)/Math.max(1,(x.usd||1)*3))+.1*cl(Math.abs(x.push||0)/1)+.1*cl(((x.last-x.first)||0)/120000);return Math.round(sc*100)}if(x.flow)return Math.round(100*(.45*Math.max(0,Math.min(1,(x.share-.6)/.35))+.25*x.dom+.3*Math.min(1,(x.last-x.first)/180000)));if(x.sc)return Math.round(Math.min(99,x.sc<14?60+(x.sc-8)*2.5:75+(x.sc-14)*1.4));const cl=v=>Math.max(0,Math.min(1,v)),dur=cl((x.last-x.first)/180000),rnd=q=>{if(!(q>0))return false;const e=Math.pow(10,Math.floor(Math.log10(q)));return Math.abs(q/e-Math.round(q/e))<1e-6};let s;
 if(x.type==='buyer'||x.type==='seller'||x.type==='clock'){const reg=cl(1-(x.cv||0)/.5),sp=x.qmin!=null&&x.q?(x.qmax-x.qmin)/x.q:0,sz=cl(1-sp/(2*(cfg.rbTol||0)/100+.03)),rep=cl((x.n-2)/10);s=.35*reg+.2*sz+.3*rep+.15*dur;if(rnd(x.q))s*=.8}
 else if(x.type==='ice')s=.45*cl(((x.nh??x.n)-2)/10)+.25*cl((x.rf||0)/4)+.15*cl(x.usd/(cfg.rbIce*5))+.15*dur;
 else{s=.45*cl((x.n-1)/8)+.25*cl(1-(x.dcv||0)/.6)+.2*dur+.1*(rnd(x.q)?0:1)}
 return Math.round(s*100)}
let rbVer=0;
function rbIsMM(r){if(r.type!=='uptick'&&r.type!=='mover')return false;const st=rbBk[r.ex+'|'+r.s],now=Date.now(),os=r.side==='BUY'?'SELL':'BUY';
 // аптик: маркетмейкер — это та же заявка, которую переставляют и с другой стороны, или строка его лесенки. Прежние признаки (похожая ±7% заявка среди 20 строк напротив, ±35% по кандидатам, любая лесенка на монете за 2 минуты) срабатывали почти всегда
 if(r.type==='uptick'){if(!st)return false;const t=st.mq&&st.mq.get(r.side+r.q);return now-(t||0)<120000||(r.mmv||0)>=2||!!st.up&&upTwin(st.up,r.side,r.q,now)}
 // переставляшка: строка лесенки или та же заявка (±3%), которую переставляют и с другой стороны. Однажды увидели пару — помним 10 минут.
 // Раньше хватало похожей (±7%) заявки среди 20 строк напротив или любой лесенки на монете за 2 минуты — так отсеивались почти все. 20–25 минут стаканов Binance, Bybit, Bitget и Gate, 40 монет:
 // в списке было 24 робота, а на перемешанных размерах — 19–21, то есть почти все случайные. С этой проверкой и от 8 перестановок — 8 против 1–2. Правило подбирали на этих же записях, поэтому проверили на новой (30.12, Gate и Bitget, 12 минут, 40 монет, 22 из них новые): было 12 против 6–12, стало 13 против 2–3
 if(!st)return false;const m=st.mv[r.side+r.q],O=os==='BUY'?st.B:st.A,tw=x=>Math.abs(x/r.q-1)<=.03;if(m&&now-(m.mm||0)<6e5)return true;
 if(now-(st.mq&&st.mq.get(r.side+r.q)||0)<120000||!!O&&O.some(x=>x[1]===r.q)||!!st.up&&upTwin(st.up,r.side,r.q,now)||Object.keys(st.mv).some(k=>k.startsWith(os)&&now-st.mv[k].t<120000&&tw(+k.slice(os.length)))){if(m)m.mm=now;return true}return false}
function rbHit(r){if((r.type==='uptick'||r.type==='mover')&&rbIsMM(r)){for(const [k,y] of RB)if(y.ex===r.ex&&y.s===r.s&&(y.type==='uptick'||y.type==='mover')&&Math.abs(y.q/r.q-1)<=.03)RB.delete(k);r=Object.assign({},r,{type:'mm',side:'BUY',key:'mm'+(+(+r.q).toPrecision(2))})}
 if(!cfg.rbT.includes(r.type)||rbMuted(r.s,r.q)||rbHv().has(r.s))return;const id=[r.ex,r.s,r.type,r.side,r.key!=null?r.key:+(+r.q).toPrecision(6)].join('|'),now=Date.now();let x=RB.get(id);const H=r.hist;delete r.hist;
 if(x){Object.assign(x,r,{last:now});if(H){const lt=x.tr.length?x.tr[x.tr.length-1].t:0;H.filter(e=>e.t>lt).forEach(e=>{x.tr.push(e);x.vol+=e.u});if(x.tr.length>200)x.tr.splice(0,x.tr.length-200)}else if(x.type==='ice')x.vol=x.usd}
 else{x=Object.assign({id,first:now,last:now,p0:D[r.s]&&D[r.s].p?D[r.s].p:r.p,tr:H?H.slice():[],al:0},r);x.vol=H?H.reduce((a,e)=>a+e.u,0):x.type==='ice'?x.usd:0;if(H&&H.length)x.first=Math.min(now,H[0].t);RB.set(id,x);rbsAdd(x);if(cfg.rbView&&!rbRaf)rbRaf=requestAnimationFrame(()=>{rbRaf=0;rbRender()})}
 x.conf=rbConf(x);if(r.s===sel)rbVer++;
 if(!x.al&&x.conf>=cfg.rbConf&&rbwAl(x)&&rbGate(x)){/* аптик и двигатель меняют размер заявки на ходу — для скринера это каждый раз новый робот: по SOXL один и тот же прислал 4 алерта за 9 минут. Напоминаем раз в 15 минут */const ak=r.s+r.type+r.side,gap=r.type==='uptick'||r.type==='mover'?9e5:6e4;if(!(rbAlT[ak]>now-gap)&&!(rbAlT._g>now-8000)){x.al=1;rbAlT[ak]=rbAlT._g=now;rbAlert(x)}}}
// поток — просто перевес мелких заявок: 24 монеты за 3 дня на Bybit — 92% всех алертов, а цена идёт в его сторону в 46% случаев. В списке он остаётся, оповещение — только если включить самому
function rbGate(x){if(x.flow&&cfg.rbFlAl!==true)return false;const pushOk=th=>!(th>0)||((x.push||0)>=th&&x.near&&(x.gap||0)<=20000);
 if(x.type==='uptick')return !(Math.abs(x.move||0)<cfg.rbUpP||x.usd<cfg.rbUpV)&&pushOk(cfg.rbUpPu)&&(!cfg.rbUpLead||(x.lead||0)>=50);
 if(x.type==='mover')return pushOk(cfg.rbMvPu);return true}
// перевес видимого стакана (20 уровней с каждой стороны): как у Warden в алерте аптика — кто сильнее в стакане
function rbImb(x){const st=rbBk[x.ex+'|'+x.s];if(!st||!st.B||!st.A)return '';const sm=L=>L.slice(0,20).reduce((a,q)=>a+q[0]*q[1],0),b=sm(st.B),a=sm(st.A);if(!(a>0&&b>0))return '';const r=b/a;return r>=1.3?`стакан: покупатели ×${r.toFixed(1)}`:r<=1/1.3?`стакан: продавцы ×${(1/r).toFixed(1)}`:'стакан ровный'}
// поток — это перевес одной стороны, а не заявки одного размера через равные паузы; называем его отдельно
// размер: у потока заявки разные — говорим, сколько он проливает за 30 с; у остальных размер одной заявки
const rbUs=x=>x.flow?'$'+fm(x.p30||0)+' за 30 с':'$'+prTxt(x.usd||0,2);
const rbTn=x=>x.flow?(x.side==='BUY'?'Поток покупок':'Поток продаж'):RBT[x.type][0];
function rbAlert(x){try{ghOpen('rb',x.s,x.side==='BUY'?1:-1,`${rbTn(x)} ${x.side==='BUY'?'покупает':'продаёт'} на ${rbExN(x.ex)}, заявка $${fm(x.usd)}`,x.conf,{rid:x.id})}catch(e){erq(e)}arch('rb',x.s,`${rbTn(x)} ${x.side==='BUY'?'покупает':'продаёт'} · ${rbExN(x.ex)} ${rbIsSp(x.ex)?'спот':'фьючерсы'} · заявка $${fm(x.usd)}`+(x.type==='clock'?' '+rbClk(x):x.flow?' без закономерности, потоком: '+rbFlT(x):x.iv?` каждые ${x.iv<10?x.iv.toFixed(1):Math.round(x.iv)} с`:'')+` · ${x.conf}%`,x.side==='BUY'?1:-1);const c=x.s.replace('USDT',''),nm=rbTn(x),sd=x.side==='BUY'?'▲':'▼',t=`🤖 ${nm} ${sd} ${c} · ${rbExN(x.ex)} ${rbIsSp(x.ex)?'СПОТ':'ФЬЮЧ'} · $${fm(x.usd)}`+(x.type==='clock'?' '+rbClk(x):x.flow?' без закономерности, потоком: '+rbFlT(x):x.iv?` каждые ${x.iv<10?x.iv.toFixed(1):Math.round(x.iv)}с`:'')+(x.type==='uptick'?` · ${nP(x.n,'шаг','шага','шагов')}${x.ticks>0?', сдвинулся на '+x.ticks+' тик.':''}${x.spm?', '+(x.spm<10?x.spm.toFixed(1):Math.round(x.spm))+'/мин':''}${x.fill?', налили $'+fm(x.fill):''}${x.lead!=null?', '+(x.lead>=50?'толкает':'догоняет'):''}${(()=>{const m=rbImb(x);return m?', '+m:''})()}`:'')+` · ${x.conf}%`;
 hush('rb',x.s,{src:'rb',dir:x.side==='BUY'?1:-1});if(cfg.rbToast)toast(t,D[x.s]?x.s:null,10000,{src:'rb',dir:x.side==='BUY'?1:-1});if(cfg.rbSnd)sfx(cfg.sRb);if(cfg.rbVoice)speak(`${nm}, ${c}, ${rbExN(x.ex)}, ${rbIsSp(x.ex)?'спот':'фьючерсы'}, ${vMoney(x.usd)} долларов`);
 if(cfg.rbTg&&D[x.s]){const im=x.type==='uptick'?rbImb(x):'',cc=tgCard(D[x.s],`🤖 <b>${nm}</b> ${sd} <code>${hx(c)}</code> · ${rbExN(x.ex)} ${rbIsSp(x.ex)?'спот':'фьючерсы'} · $${fm(x.usd)}${rbPatT(x)?' · '+rbPatT(x):''}`+(x.type==='uptick'?`\n${nP(x.n,'шаг','шага','шагов')}${x.ticks>0?' · сдвинулся на '+x.ticks+' тик.':''}${x.spm?' · '+(x.spm<10?x.spm.toFixed(1):Math.round(x.spm))+'/мин':''}${im?' · '+hx(im):''}`:''));tgSend(cc.text,0,cc.kb,'rb',{src:'rb',dir:x.side==='BUY'?1:-1,s:x.s})}}
const rbHv=()=>cfg.rbNoHv?hvList():new Set();
// «самые объёмные» с запасом. Порядок по объёму меняется всё время, и раз в 10 минут из-за одной перестановки рвались и открывались заново потоки всех бирж.
// Монета остаётся, пока не выпала из первых n·1.25; новая входит сразу, как только поднялась в первые 80%
function stickTop(A,n,old){const far=new Set(A.slice(0,Math.ceil(n*1.25))),K=new Set(A.slice(0,Math.ceil(n*.8)));for(const s of old)if(K.size<n&&far.has(s))K.add(s);for(const s of A)if(K.size<n)K.add(s);return A.filter(s=>K.has(s))}
function rbList(){const hv=rbHv();return stickTop(Object.values(D).filter(okS).filter(d=>!isEq(d.s)&&!hv.has(d.s)).sort((a,b)=>b.vol-a.vol).map(d=>d.s),cfg.rbN,rbSyms)}
function rbStop(){for(const k in rbWs){const w=rbWs[k];if(w){w.onclose=null;clearInterval(w._pi);try{w.close()}catch(e){erq(e)}}delete rbWs[k]}for(const k in RBX)rbSt[k]=''}
function rbStart(force){const L=cfg.rbOn?rbList():[],RX=eco()?cfg.rbEx.filter(k=>k==='bin'):cfg.rbEx,key=L.slice().sort().join()+'|'+RX.join()+(eco()?'|eco':'');if(!force&&key===rbKey)return;rbKey=key;rbSyms=L;rbStop();if(!L.length)return;
 const FN={bin:rbBin,byb:rbByb,okx:rbOkx,bgt:rbBgt,gat:rbGat,mexc:rbMexc,bgx:rbBgx,hl:rbHl,ast:rbAst};if(cfg.rbMkt.includes('fut'))RX.forEach(k=>{try{FN[k]&&FN[k]()}catch(e){rbSt[k]='err'}});if(cfg.rbMkt.includes('spot')&&!eco())RX.filter(k=>RBSP[k]).forEach(k=>{try{rbSpot(k)}catch(e){rbSt[k+'.s']='err'}});rbRender()}
const rbFail=k=>{rbSt[k]='err';setTimeout(()=>{if(cfg.rbOn&&rbSt[k]==='err')rbRe(k)},6e4)};
function rbOpen(name,url,on,onopen){const o=rbWs[name];if(o){o.onclose=null;o.onmessage=null;clearInterval(o._pi);try{o.close()}catch(e){erq(e)}}/* второй такой же поток удвоил бы каждую сделку */const w=wsBg(url);rbWs[name]=w;w.onmessage=e=>{w._got=1;try{on(e.data)}catch(_){erq(_)}};w.onopen=()=>{w._op=Date.now();if(onopen)onopen(w)};w.onclose=e=>{clearInterval(w._pi);if(rbWs[name]===w){delete rbWs[name];setTimeout(()=>{if(cfg.rbOn&&!rbWs[name])rbRe(name)},wsBack('rb'+name,5000,e))}};return w}
/* оборвался один поток роботов — переподключаем только его биржу (раньше перезапускались все девять бирж и оба потока Binance) */
function rbRe(name){const sp=name[0]==='s'&&!!RBSP[name.slice(1)],k=sp?name.slice(1):({bint:'bin',bind:'bin',astt:'ast',astd:'ast'})[name]||name;
 if(!rbSyms.length||!cfg.rbEx.includes(k)||!cfg.rbMkt.includes(sp?'spot':'fut')||(eco()&&(sp||k!=='bin')))return;
 (sp?[name]:({bin:['bint','bind'],ast:['astt','astd']})[k]||[k]).forEach(n=>{const w=rbWs[n];if(w){w.onclose=null;clearInterval(w._pi);try{w.close()}catch(e){erq(e)}delete rbWs[n]}});
 const FN={bin:rbBin,byb:rbByb,okx:rbOkx,bgt:rbBgt,gat:rbGat,mexc:rbMexc,bgx:rbBgx,hl:rbHl,ast:rbAst};try{if(sp)rbSpot(k);else if(FN[k])FN[k]()}catch(e){rbSt[sp?k+'.s':k]='err'}try{rbRender()}catch(e){erq(e)}}
function rbBin(){const ss=rbSyms.map(s=>s.toLowerCase());rbSt.bin='…';
 rbOpen('bint',W+'/stream?streams='+ss.map(s=>s+'@aggTrade').join('/'),d=>{const m=JSON.parse(d).data;if(m){rbSt.bin='ok';rbTrade('bin',m.s,m.m?'SELL':'BUY',+m.p,+m.q,m.T)}});
 const dep=(base,fb)=>{const w=rbOpen('bind',base+'/stream?streams='+ss.map(s=>s+'@depth20@500ms').concat(ss.map(s=>s+'@bookTicker')).join('/'),d=>{const m=JSON.parse(d).data;if(!m)return;if(m.e==='bookTicker'){const st=rbBk['bin|'+m.s];if(st){st.tk=1;rbUpt('bin',m.s,st,'BUY',+m.b,+m.B,+m.a);rbUpt('bin',m.s,st,'SELL',+m.a,+m.A,+m.b)}return}if(m.b)rbBook('bin',m.s,m.b.map(x=>[+x[0],+x[1]]),m.a.map(x=>[+x[0],+x[1]]))});
  if(!fb)setTimeout(()=>{if(rbWs.bind===w&&!w._got){w.onclose=null;try{w.close()}catch(e){erq(e)}delete rbWs.bind;dep(W.replace(/\/market$/,'/public'),1)}},4000);return w};dep(W)}
// Bybit отклоняет подписку ЦЕЛИКОМ, если в ней есть хоть одна незнакомая монета (так же Gate, а Hyperliquid и вовсе рвёт связь). Поэтому на каждую монету — своё сообщение
const bySub=(w,L)=>L.forEach(s=>w.send(JSON.stringify({op:'subscribe',args:['publicTrade.'+s,'orderbook.50.'+s]})));
function rbByb(){const mp={},bk={},thr={};rbSyms.forEach(s=>mp[byN(s)]=s);const ss=Object.keys(mp);rbSt.byb='…';
 rbOpen('byb','wss://stream.bybit.com/v5/public/linear',d=>{const m=JSON.parse(d);if(!m.topic)return;rbSt.byb='ok';
  if(m.topic.startsWith('publicTrade.'))m.data.forEach(t=>rbTrade('byb',mp[t.s]||t.s,t.S==='Buy'?'BUY':'SELL',+t.p,+t.v,+t.T));
  else if(m.topic.startsWith('orderbook.')){const x=m.data,s=mp[x.s]||x.s;let b=bk[s];if(m.type==='snapshot'||!b)b=bk[s]={b:new Map(),a:new Map()};x.b.forEach(([p,q])=>{+q?b.b.set(+p,+q):b.b.delete(+p)});x.a.forEach(([p,q])=>{+q?b.a.set(+p,+q):b.a.delete(+p)});
   const n=Date.now();if(n-(thr[s]||0)<300)return;thr[s]=n;rbBook('byb',s,[...b.b].sort((u,v)=>v[0]-u[0]).slice(0,20),[...b.a].sort((u,v)=>u[0]-v[0]).slice(0,20))}},
  w=>{bySub(w,ss);w._pi=setInterval(()=>{try{w.send('{"op":"ping"}')}catch(e){erq(e)}},20000)})}
async function rbOkx(){rbSt.okx='…';await psCt('okx');if(!Object.keys(okCt).length)return rbFail('okx');
 const args=[];rbSyms.forEach(s=>{const c=kxN(s).map(b=>b+'-USDT-SWAP').find(i=>okCt[i]);if(!c)return;okMap[c]=s;args.push({channel:'trades',instId:c},{channel:'books5',instId:c})});if(!args.length)return;
 rbOpen('okx','wss://ws.okx.com:8443/ws/v5/public',d=>{if(d==='pong')return;const m=JSON.parse(d);if(!m.arg||!m.data)return;rbSt.okx='ok';const inst=m.arg.instId,ct=okCt[inst],s=okMap[inst];if(!ct||!s)return;
  if(m.arg.channel==='trades')m.data.forEach(t=>rbTrade('okx',s,t.side==='buy'?'BUY':'SELL',+t.px,+(+t.sz*ct).toPrecision(10),+t.ts));
  else{const x=m.data[0];if(x)rbBook('okx',s,x.bids.map(v=>[+v[0],+(+v[1]*ct).toPrecision(10)]),x.asks.map(v=>[+v[0],+(+v[1]*ct).toPrecision(10)]))}},
  w=>{for(let i=0;i<args.length;i+=40)w.send(JSON.stringify({op:'subscribe',args:args.slice(i,i+40)}));w._pi=setInterval(()=>{try{w.send('ping')}catch(e){erq(e)}},25000)})}
const rbBase=s=>s.replace(/USDT$/,''),rbB2=s=>kx(s).b;
function rbBgt(){const mp={};rbSyms.forEach(s=>{mp[s]=s;const b=rbB2(s)+'USDT';if(!mp[b])mp[b]=s});const ss=Object.keys(mp);/* PEPE, SHIB, FLOKI там без «1000», а BONK и SATS — с ним; незнакомое имя Bitget просто пропускает */rbSt.bgt='…';rbOpen('bgt','wss://ws.bitget.com/v2/ws/public',d=>{if(d==='pong')return;const m=JSON.parse(d);if(!m.arg||!m.data)return;const s=mp[m.arg.instId];if(!s)return;
  if(m.arg.channel==='trade')oldFirst(m.data,'ts').forEach(t=>rbTrade('bgt',s,t.side==='buy'?'BUY':'SELL',+t.price,+t.size,+t.ts));
  else{const x=m.data[0];if(x)rbBook('bgt',s,x.bids.map(v=>[+v[0],+v[1]]),x.asks.map(v=>[+v[0],+v[1]]))}},
 w=>{const a=[];ss.forEach(s=>a.push({instType:'USDT-FUTURES',channel:'trade',instId:s},{instType:'USDT-FUTURES',channel:'books15',instId:s}));for(let i=0;i<a.length;i+=40)w.send(JSON.stringify({op:'subscribe',args:a.slice(i,i+40)}));w._pi=setInterval(()=>{try{w.send('ping')}catch(e){erq(e)}},25000)})}
const gtCt={},mxCt={};
async function rbGat(){rbSt.gat='…';await psCt('gat');if(!Object.keys(gtCt).length)return rbFail('gat');
 const map={};rbSyms.forEach(s=>{const c=kxN(s).map(b=>b+'_USDT').find(x=>gtCt[x]);if(c)map[c]=s});const cs=Object.keys(map);if(!cs.length)return;
 rbOpen('gat','wss://fx-ws.gateio.ws/v4/ws/usdt',d=>{const m=JSON.parse(d);if(m.event!=='update'&&m.event!=='all')return;
  if(m.channel==='futures.trades')(m.result||[]).forEach(t=>{const s=map[t.contract],ct=gtCt[t.contract];if(s&&ct)rbTrade('gat',s,t.size>0?'BUY':'SELL',+t.price,+(Math.abs(t.size)*ct).toPrecision(10),+t.create_time_ms||t.create_time*1000)});
  else if(m.channel==='futures.order_book'){const x=m.result,s=x&&map[x.contract],ct=x&&gtCt[x.contract];if(s&&ct)rbBook('gat',s,(x.bids||[]).map(v=>[+v.p,+(v.s*ct).toPrecision(10)]),(x.asks||[]).map(v=>[+v.p,+(v.s*ct).toPrecision(10)]))}},
  w=>{const T=()=>Math.floor(Date.now()/1000);cs.forEach(c=>{w.send(JSON.stringify({time:T(),channel:'futures.trades',event:'subscribe',payload:[c]}));w.send(JSON.stringify({time:T(),channel:'futures.order_book',event:'subscribe',payload:[c,'20','0']}))});w._pi=setInterval(()=>{try{w.send(JSON.stringify({time:T(),channel:'futures.ping'}))}catch(e){erq(e)}},20000)})}
async function rbMexc(){rbSt.mexc='…';await psCt('mexc');if(!Object.keys(mxCt).length)return rbFail('mexc');
 const map={};rbSyms.forEach(s=>{const c=kxN(s).map(b=>b+'_USDT').find(x=>mxCt[x]);if(c)map[c]=s});const cs=Object.keys(map);if(!cs.length)return;
 rbOpen('mexc','wss://contract.mexc.com/edge',d=>{const m=JSON.parse(d);const s=map[m.symbol],ct=mxCt[m.symbol];if(!s||!ct)return;
  if(m.channel==='push.deal'){const a=Array.isArray(m.data)?m.data:[m.data];oldFirst(a.filter(Boolean),'t').forEach(t=>rbTrade('mexc',s,t.T===1?'BUY':'SELL',+t.p,+(t.v*ct).toPrecision(10),+t.t))}
  else if(m.channel==='push.depth.full'&&m.data)rbBook('mexc',s,(m.data.bids||[]).map(v=>[+v[0],+(v[1]*ct).toPrecision(10)]),(m.data.asks||[]).map(v=>[+v[0],+(v[1]*ct).toPrecision(10)]))},
  w=>{cs.forEach(c=>{w.send(JSON.stringify({method:'sub.deal',param:{symbol:c}}));w.send(JSON.stringify({method:'sub.depth.full',param:{symbol:c,limit:20}}))});w._pi=setInterval(()=>{try{w.send('{"method":"ping"}')}catch(e){erq(e)}},15000)})}
async function gunz(b){const st=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));return await new Response(st).text()}
function rbBgx(){if(!window.DecompressionStream){rbSt.bgx='err';return}rbSt.bgx='…';const map={};rbSyms.forEach(s=>map[rbBase(s)+'-USDT']=s);
 const w=rbOpen('bgx','wss://open-api-swap.bingx.com/swap-market',async d=>{const t=typeof d==='string'?d:await gunz(d);if(t==='Ping'){try{w.send('Pong')}catch(e){erq(e)}return}const m=JSON.parse(t);if(!m.dataType||!m.data)return;const [sym,ch]=m.dataType.split('@'),s=map[sym];if(!s)return;
  if(ch==='trade')oldFirst(Array.isArray(m.data)?m.data:[m.data],'T').forEach(x=>rbTrade('bgx',s,x.m?'SELL':'BUY',+x.p,+x.q,+x.T));
  else if(ch.startsWith('depth'))rbBook('bgx',s,(m.data.bids||[]).map(v=>[+v[0],+v[1]]),(m.data.asks||[]).map(v=>[+v[0],+v[1]]))},
  w=>{Object.keys(map).forEach((c,i)=>{w.send(JSON.stringify({id:'t'+i,reqType:'sub',dataType:c+'@trade'}));w.send(JSON.stringify({id:'d'+i,reqType:'sub',dataType:c+'@depth20@500ms'}))})})}
// Hyperliquid при каждой подписке присылает последние 30 сделок заново — уже посчитанные пропускаем, иначе после обрыва объём удваивается
const HLD=new Set(),hlNew=t=>{const k=t.coin+t.time+'|'+t.tid;if(Date.now()-t.time>=6e4||t.tid!=null&&HLD.has(k))return false;HLD.add(k);if(HLD.size>6000)HLD.delete(HLD.values().next().value);return true};
async function rbHl(){rbSt.hl='…';await psCt('hl');if(!hlSy.size)return rbFail('hl');const map={};rbSyms.forEach(s=>{map[rbBase(s)]=s;map[rbB2(s)]=s;if(rbBase(s)!==rbB2(s))map['k'+rbB2(s)]=s;else if(!hlSy.has(rbBase(s))&&hlSy.has('k'+rbBase(s)))map['k'+rbBase(s)]=s});const coins=[...new Set(rbSyms.map(s=>['k'+rbB2(s),rbB2(s),rbBase(s)].find(c=>hlSy.has(c)&&map[c]===s)))].filter(c=>hlSy.has(c));if(!coins.length){rbSt.hl='нет монет';return}
 rbOpen('hl','wss://api.hyperliquid.xyz/ws',d=>{const m=JSON.parse(d);if(m.channel==='trades')(m.data||[]).forEach(t=>{const s=map[t.coin];if(s&&hlNew(t))rbTrade('hl',s,t.side==='B'?'BUY':'SELL',+t.px,+t.sz,+t.time)});
  else if(m.channel==='l2Book'&&m.data){const s=map[m.data.coin],L=m.data.levels;if(s&&L)rbBook('hl',s,L[0].map(v=>[+v.px,+v.sz]),L[1].map(v=>[+v.px,+v.sz]))}},
  w=>{coins.forEach(c=>{w.send(JSON.stringify({method:'subscribe',subscription:{type:'trades',coin:c}}));w.send(JSON.stringify({method:'subscribe',subscription:{type:'l2Book',coin:c}}))});w._pi=setInterval(()=>{try{w.send('{"method":"ping"}')}catch(e){erq(e)}},50000)})}
async function rbAst(){rbSt.ast='…';await psCt('ast');const ss=(astSy.size?rbSyms.filter(s=>astSy.has(s)):rbSyms).map(s=>s.toLowerCase());if(!ss.length){rbSt.ast='нет монет';return}
 rbOpen('astt','wss://fstream.asterdex.com/stream?streams='+ss.map(s=>s+'@aggTrade').join('/'),d=>{const m=JSON.parse(d).data;if(m){rbSt.ast='ok';rbTrade('ast',m.s,m.m?'SELL':'BUY',+m.p,+m.q,m.T)}});
 rbOpen('astd','wss://fstream.asterdex.com/stream?streams='+ss.map(s=>s+'@depth20@500ms').concat(ss.map(s=>s+'@bookTicker')).join('/'),d=>{const m=JSON.parse(d).data;if(!m)return;if(m.e==='bookTicker'){const st=rbBk['ast|'+m.s];if(st){st.tk=1;rbUpt('ast',m.s,st,'BUY',+m.b,+m.B,+m.a);rbUpt('ast',m.s,st,'SELL',+m.a,+m.A,+m.b)}return}if(m.b)rbBook('ast',m.s,m.b.map(x=>[+x[0],+x[1]]),m.a.map(x=>[+x[0],+x[1]]))})}
function rbSpot(k){const ex=k+'.s',map={};rbSyms.forEach(s=>{map[rbB2(s)+'USDT']=s});const sp=Object.keys(map);rbSt[ex]='…';
 if(k==='bin'){const L=sp.map(x=>x.toLowerCase());rbOpen('sbin','wss://stream.binance.com:9443/stream?streams='+L.map(x=>x+'@aggTrade').concat(L.map(x=>x+'@depth20@100ms')).join('/'),d=>{const M=JSON.parse(d),m=M.data;if(!m)return;
   if(m.e==='aggTrade'){const s=map[m.s];if(s)rbTrade(ex,s,m.m?'SELL':'BUY',+m.p,+m.q,m.T)}else if(m.bids){const s=map[M.stream.split('@')[0].toUpperCase()];if(s)rbBook(ex,s,m.bids.map(v=>[+v[0],+v[1]]),m.asks.map(v=>[+v[0],+v[1]]))}})}
 else if(k==='ast'){const L=sp.map(x=>x.toLowerCase());rbOpen('sast','wss://sstream.asterdex.com/stream?streams='+L.map(x=>x+'@aggTrade').concat(L.map(x=>x+'@depth20@100ms')).join('/'),d=>{const M=JSON.parse(d),m=M.data;if(!m)return;
   if(m.e==='aggTrade'){const s=map[m.s];if(s)rbTrade(ex,s,m.m?'SELL':'BUY',+m.p,+m.q,m.T)}else if(m.bids||m.b){const s=map[(m.s||M.stream.split('@')[0]).toUpperCase()];if(s)rbBook(ex,s,(m.bids||m.b).map(v=>[+v[0],+v[1]]),(m.asks||m.a).map(v=>[+v[0],+v[1]]))}})}
 else if(k==='byb'){const bk={},thr={};rbOpen('sbyb','wss://stream.bybit.com/v5/public/spot',d=>{const m=JSON.parse(d);if(!m.topic)return;
   if(m.topic.startsWith('publicTrade.'))m.data.forEach(t=>{const s=map[t.s];if(s)rbTrade(ex,s,t.S==='Buy'?'BUY':'SELL',+t.p,+t.v,+t.T)});
   else if(m.topic.startsWith('orderbook.')){const x=m.data,s=map[x.s];if(!s)return;let b=bk[x.s];if(m.type==='snapshot'||!b)b=bk[x.s]={b:new Map(),a:new Map()};x.b.forEach(([p,q])=>{+q?b.b.set(+p,+q):b.b.delete(+p)});x.a.forEach(([p,q])=>{+q?b.a.set(+p,+q):b.a.delete(+p)});const n=Date.now();if(n-(thr[x.s]||0)<300)return;thr[x.s]=n;rbBook(ex,s,[...b.b],[...b.a])}},
  w=>{bySub(w,sp);w._pi=setInterval(()=>{try{w.send('{"op":"ping"}')}catch(e){erq(e)}},20000)})}
 else if(k==='okx'){const im={};sp.forEach(x=>im[x.replace(/USDT$/,'')+'-USDT']=map[x]);rbOpen('sokx','wss://ws.okx.com:8443/ws/v5/public',d=>{if(d==='pong')return;const m=JSON.parse(d);if(!m.arg||!m.data)return;const s=im[m.arg.instId];if(!s)return;
   if(m.arg.channel==='trades')m.data.forEach(t=>rbTrade(ex,s,t.side==='buy'?'BUY':'SELL',+t.px,+t.sz,+t.ts));else{const x=m.data[0];if(x)rbBook(ex,s,x.bids.map(v=>[+v[0],+v[1]]),x.asks.map(v=>[+v[0],+v[1]]))}},
  w=>{const a=[];Object.keys(im).forEach(i=>a.push({channel:'trades',instId:i},{channel:'books5',instId:i}));for(let i=0;i<a.length;i+=40)w.send(JSON.stringify({op:'subscribe',args:a.slice(i,i+40)}));w._pi=setInterval(()=>{try{w.send('ping')}catch(e){erq(e)}},25000)})}
 else if(k==='bgt'){rbOpen('sbgt','wss://ws.bitget.com/v2/ws/public',d=>{if(d==='pong')return;const m=JSON.parse(d);if(!m.arg||!m.data)return;const s=map[m.arg.instId];if(!s)return;
   if(m.arg.channel==='trade')oldFirst(m.data,'ts').forEach(t=>rbTrade(ex,s,t.side==='buy'?'BUY':'SELL',+t.price,+t.size,+t.ts));else{const x=m.data[0];if(x)rbBook(ex,s,x.bids.map(v=>[+v[0],+v[1]]),x.asks.map(v=>[+v[0],+v[1]]))}},
  w=>{const a=[];sp.forEach(x=>a.push({instType:'SPOT',channel:'trade',instId:x},{instType:'SPOT',channel:'books15',instId:x}));for(let i=0;i<a.length;i+=40)w.send(JSON.stringify({op:'subscribe',args:a.slice(i,i+40)}));w._pi=setInterval(()=>{try{w.send('ping')}catch(e){erq(e)}},25000)})}
 else if(k==='gat'){const gm={};sp.forEach(x=>gm[x.replace(/USDT$/,'')+'_USDT']=map[x]);const cs=Object.keys(gm);rbOpen('sgat','wss://api.gateio.ws/ws/v4/',d=>{const m=JSON.parse(d);if(m.event!=='update'&&m.event!=='all')return;
   if(m.channel==='spot.trades'){const t=m.result,s=t&&gm[t.currency_pair];if(s)rbTrade(ex,s,t.side==='buy'?'BUY':'SELL',+t.price,+t.amount,+t.create_time_ms||t.create_time*1000)}
   else if(m.channel==='spot.order_book'){const x=m.result,s=x&&gm[x.s];if(s)rbBook(ex,s,(x.bids||[]).map(v=>[+v[0],+v[1]]),(x.asks||[]).map(v=>[+v[0],+v[1]]))}},
  w=>{const T=()=>Math.floor(Date.now()/1000);cs.forEach(c=>{w.send(JSON.stringify({time:T(),channel:'spot.trades',event:'subscribe',payload:[c]}));w.send(JSON.stringify({time:T(),channel:'spot.order_book',event:'subscribe',payload:[c,'20','100ms']}))});w._pi=setInterval(()=>{try{w.send(JSON.stringify({time:T(),channel:'spot.ping'}))}catch(e){erq(e)}},20000)})}}
const rbAct=x=>Date.now()-x.last<Math.max(30000,(x.iv||0)*4000);
// доля робота в объёме монеты и активность по минутам
const rbShare=x=>{const d=D[x.s];if(!d||!d.vol||!x.vol)return null;const mins=Math.max(1,(x.last-x.first)/6e4);return x.vol/mins/(d.vol/1440)*100};
function rbSpark(x){const now=Date.now(),b=new Array(10).fill(0);(x.tr||[]).forEach(e=>{const i=9-Math.floor((now-e.t)/6e4);if(i>=0&&i<10)b[i]+=e.u||1});const mx=Math.max(...b);if(!mx)return '';return `<svg class="rbsp" viewBox="0 0 40 12" title="Активность за 10 минут">${b.map((v,i)=>`<rect x="${i*4}" y="${12-Math.max(1,v/mx*12)}" width="3" height="${Math.max(1,v/mx*12)}" rx="1"/>`).join('')}</svg>`}
// ===== РОБОТ ОСТАНОВИЛСЯ. Ждём от его ПОСЛЕДНЕЙ заявки в ленте столько, сколько он в среднем делал между заявками, с запасом в половину паузы и не меньше cfg.rbStopMn секунд (по умолчанию 60; 0 — ровно средняя пауза).
// На 51 монето-дне лент ровно одна средняя пауза ошибалась в 50–75% случаев: робот бьёт сериями и через минуту-другую продолжает
function rbSeen(ex,s,o){for(const x of RB.values()){if(!x.al||x.stopped||x.flow||x.ex!==ex||x.s!==s||x.side!==o.side||(x.type!=='buyer'&&x.type!=='seller'&&x.type!=='clock')||Math.abs(o.q/x.q-1)>Math.max(.02,(cfg.rbTol||0)/100))continue;
 if(x.type==='clock'){const P=x.per||60,d=Math.abs((o.T%6e4)/1e3-x.sec)%P;if(Math.min(d,P-d)>2.5)continue}
 if(!x.pz){x.pz=rbPz(x);x.pt=x.tr.length?x.tr[x.tr.length-1].t:o.T}if(o.T>x.pt){x.pz.push(o.T-x.pt);if(x.pz.length>60)x.pz.shift();x.pt=o.T}x.sa=Date.now()}}
function rbPz(x){const a=[],t=x.tr||[];for(let i=Math.max(1,t.length-60);i<t.length;i++)a.push(t[i].t-t[i-1].t);return a}
// средняя пауза робота, мс
function rbAvg(x){const a=x.pz||rbPz(x);return a.length?a.reduce((q,w)=>q+w,0)/a.length:Math.max(0,x.last-x.first)/Math.max(1,(x.n||2)-1)}
function rbWait(x){const a=rbAvg(x),m=cfg.rbStopMn==null?60:+cfg.rbStopMn;return m?Math.max(m*1e3,a*1.5):Math.max(1e3,a)}
// связь с лентой биржи: нет связи — тишина ничего не значит, после переподключения отсчёт начинается заново
// у Binance и Aster сделки и стакан идут разными соединениями: аптика и переставляшку видно только по стакану
function rbLink(ex,ty){const k=String(ex).split('.')[0],n=rbIsSp(ex)?'s'+k:(ty==='uptick'||ty==='mover'?{bin:'bind',ast:'astd'}:{bin:'bint',ast:'astt'})[k]||k,w=rbWs[n];return w&&w.readyState===1?w._op||1:0}
function rbStopTick(){if(!cfg.rbStopAl)return;const now=Date.now();RB.forEach(x=>{if(x.al!==1||x.stopped||!rbwAl(x))return;const up=rbLink(x.ex,x.type);if(!up||!rbSyms.includes(x.s))return;const la=Math.max(x.last,x.sa||0),w=rbWait(x);if(now-Math.max(la,up)<=w)return;x.stopped=1;
 const a=rbAvg(x)/1e3,v=x.side==='BUY'?'покупал':'продавал',sec=z=>z<10?z.toFixed(1):Math.round(z),t=`🤖 Робот остановился: ${rbTn(x)} ${x.s.replace('USDT','')} · ${rbExN(x.ex)} · ${x.type==='uptick'||x.type==='mover'?`заявка $${fm(x.usd)}${x.fill?', налили $'+fm(x.fill):''}, работал`:`набрал $${fm(x.vol||x.usd)} за`} ${rbDur(la-x.first)}${x.type==='buyer'||x.type==='seller'||x.type==='clock'?x.flow?` · тишина ${rbDur(now-la)}`:` · ${v} в среднем раз в ${sec(a)} с, молчит ${rbDur(now-la)}`:''}`;toast(t,x.s,12000);arch('rb',x.s,t);if(cfg.rbTg)tgSend(t,0,null,'rb')})}
setInterval(()=>{try{rbStopTick()}catch(e){erq(e)}},2000);
const rbDur=ms=>{const s=Math.round(ms/1000);return s<60?s+' с':s<3600?Math.floor(s/60)+' мин':Math.floor(s/3600)+' ч '+Math.floor(s%3600/60)+' мин'};
const rbPm=s=>{try{const o=PM[s];if(o&&(o.st==='run'||o.st==='sq'))return 3;if(o&&o.st==='acc')return 2;if(PMS[s]&&D[s]&&D[s].p>PMS[s].p)return 1}catch(e){erq(e)}return 0},rbPmB=s=>{const v=rbPm(s);return v>=3?' <span class="rbpm" title="Монета пампится">🚀</span>':v===2?' <span class="rbpm" title="В монете набирают позицию">🧲</span>':v===1?' <span class="rbpm" title="Был памп — монета выше старта">↗</span>':''};
// кому звенеть: по каждому виду — от какой уверенности (0 — без отдельного порога). Раньше это задавали окна с 🔔 на старой вкладке; переносим их выбор как был
if(!cfg.rbAlM){cfg.rbAlM=1;const A=(cfg.rbw||[]).filter(w=>w.al!==false);cfg.rbAl=A.length>0;cfg.rbAlT={};for(const w of A)for(const t of (w.types&&w.types.length?w.types:Object.keys(RBT))){const c=+w.conf||0;cfg.rbAlT[t]=cfg.rbAlT[t]==null?c:Math.min(cfg.rbAlT[t],c)}if(!A.length)for(const t of ['buyer','seller','clock','mover','uptick','ice'])cfg.rbAlT[t]=0;save()}
function rbwAl(x){return !!cfg.rbAl&&cfg.rbAlT[x.type]!=null&&x.conf>=cfg.rbAlT[x.type]&&!rbHv().has(x.s)}
let rbMkL=[];
function rbChart(){rbMkL=cfg.rbOn&&cfg.rbMk&&sel?[...RB.values()].filter(x=>x.s===sel&&rbAct(x)&&(x.type==='mover'||x.type==='ice'||x.type==='uptick')).sort((a,b)=>b.conf-a.conf).slice(0,6):[]}
let rbMV=-1;
setInterval(()=>{const n=Date.now();for(const [k,x] of RB)if(n-x.last>15*6e4){RB.delete(k);if(x.s===sel)rbVer++}rbRender();rbChart();if(rbVer!==rbMV){rbMV=rbVer;if(cfg.rbMk)marks()}},1000);
// таблица для Excel. Русский и немецкий Excel ждут «;» между колонками и запятую в дробях — иначе всё попадало в одну колонку. Текст, который начинается с + или −, Excel считает формулой: ставим перед ним пробел
function arCsv(L,cm){if(cm==null)cm=(1.5).toLocaleString().includes(',');const p2=n=>String(n).padStart(2,'0'),dt=t=>{const d=new Date(t);return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`},
 q=v=>'"'+String(v??'').replace(/^(?=[=+\-@\t])/,' ').replace(/"/g,'""')+'"',n=v=>v==null||!isFinite(v)?'':cm?String(v).replace('.',','):String(v);
 return [['Время','Вид','Монета','Событие','Цена'].map(q)].concat(L.map(x=>[dt(x.t),q((ARK[x.k]||[x.k])[0]),q(x.s),q(x.txt),n(x.p)])).map(r=>r.join(cm?';':',')).join('\r\n')}
$('arv').onclick=e=>{const t=e.target,k=t.closest('[data-ark]');if(k){arK=k.dataset.ark;arRender();return}const pp=t.closest('[data-arp]');if(pp){arP=+pp.dataset.arp;arRender();return}
 if(t.closest('[data-arclr]')){if(confirm('Удалить весь архив алертов?')){ARC=[];localStorage.removeItem('arc');cfg.arcC=Date.now();save();arRender()}return}
 if(t.closest('[data-arcsv]')){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+arCsv(ARC)],{type:'text/csv'}));a.download='mamkupiscreener-alerts.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);return}
 const tr=t.closest('[data-as]');if(tr&&D[tr.dataset.as]){setView('chart');pick(tr.dataset.as)}};
function rbGo(s,id){rbFocus=id||null;setView('chart');if(sel!==s)pick(s);marks();[400,1200,2500].forEach(ms=>setTimeout(marks,ms));const x=id&&RB.get(id);if(x)toast(`${rbTn(x)} ${x.s.replace('USDT','')}: ${x.side==='BUY'?'зелёные ▲ — покупки':'красные ▼ — продажи'} робота на графике`)}
(function boot(){if(Object.values(D).filter(okS).length>=10){rbStart();psStart()}else setTimeout(boot,300)})();setInterval(()=>{rbStart();psStart()},10*6e4);
// panels: collapse on header click, drag by header
(()=>{const P=$('pans');let st=null;const place=()=>{if(cfg.ppos){P.style.left=cfg.ppos.x+'px';P.style.top=cfg.ppos.y+'px';P.style.right='auto';P.classList.add('mv')}else{P.style.left='';P.style.top='';P.style.right='';P.classList.remove('mv')}};place();
 ['imp','lq','bt'].forEach(id=>$(id).classList.toggle('pc',!!cfg.pcol[id]));
 P.addEventListener('pointerdown',e=>{const lh=e.target.closest('.lh');if(!lh||e.target.closest('.px')||e.button)return;const rc=$('cw').getBoundingClientRect(),pr=P.getBoundingClientRect();st={x:e.clientX,y:e.clientY,dx:e.clientX-pr.left,dy:e.clientY-pr.top,rc,mv:0,id:lh.parentElement.id};P.setPointerCapture(e.pointerId)});
 P.addEventListener('pointermove',e=>{if(!st)return;if(!st.mv&&Math.hypot(e.clientX-st.x,e.clientY-st.y)<5)return;st.mv=1;cfg.ppos={x:Math.max(0,Math.min(st.rc.width-60,e.clientX-st.rc.left-st.dx)),y:Math.max(40,Math.min(st.rc.height-40,e.clientY-st.rc.top-st.dy))};place()});
 P.addEventListener('pointerup',()=>{if(!st)return;if(!st.mv&&st.id){cfg.pcol[st.id]=!cfg.pcol[st.id];$(st.id).classList.toggle('pc',cfg.pcol[st.id])}st=null;save()});
 P.addEventListener('pointercancel',()=>{if(st&&st.mv)save();st=null});
 P.addEventListener('dblclick',e=>{if(e.target.closest('.lh')){delete cfg.ppos;place();save()}})})();
function btFlush(){const c=btCur;btCur=null;if(!c||c.usd<btMinFor(c.s))return;const a=BT[c.s]||(BT[c.s]=[]);a.push({t:c.t,side:c.side,p:c.pq/c.q,usd:c.usd});if(a.length>400)a.shift();btDirty=1;if(c.s===sel&&cfg.sBt!=='none')sfx(cfg.sBt)}
function btAdd(m){const side=m.m?'SELL':'BUY',p=+m.p,q=+m.q,T=m.T;
 if(btCur&&(btCur.side!==side||btCur.s!==m.s||!cfg.btMerge||T-btCur.t1>100))btFlush();
 if(!btCur)btCur={s:m.s,side,t:T,t1:T,usd:0,pq:0,q:0};btCur.usd+=p*q;btCur.pq+=p*q;btCur.q+=q;btCur.t1=T;
 clearTimeout(btTm);btTm=setTimeout(btFlush,cfg.btMerge?150:0)}
function btRender(){const el=$('bt');el.hidden=!cfg.btOn;$('bbt').classList.toggle('on',cfg.btOn);if(!cfg.btOn)return;const a=(BT[sel]||[]).slice(-16).reverse(),mx=Math.max(...a.map(x=>x.usd),1),f=t=>new Date(t).toTimeString().slice(0,8),pr=dp(D[sel]?D[sel].p:1);
 el.innerHTML=`<div class="lh" title="Рыночные сделки по ${sel.replace('USDT','')} крупнее порога">Крупные сделки от $${fm(btMinFor(sel))}<button class="px" data-pclose="bt" title="Скрыть панель">✕</button></div>`+(a.map(x=>{const c=x.side==='BUY'?cfg.col.cu:cfg.col.cdn;return `<div class="lr" style="color:${c};background:linear-gradient(90deg,${c}22 ${x.usd/mx*100}%,transparent 0)"><span>${f(x.t)}</span><b>${x.p.toFixed(pr)}</b><span>$${fm(x.usd)}</span></div>`}).join('')||'<div class="lh dim2">Ждём крупных сделок…</div>')}
const INF={};
function getK(s,t){if(/s$/.test(t))return secK(s,t);const key=s+t;if(INF[key])return INF[key];
 /* 1000 свечей весят 5 из 2400 в минуту, 1500 — уже 10. 1000 хватает везде, кроме 1m: там VWAP за сутки считается из свечей графика, нужно 1440+ */
 const pr=INF[key]=fetch(`${F}/fapi/v1/klines?symbol=${s}&interval=${t}&limit=${t==='1m'?1500:1000}`).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(raw=>{let k=raw.map(x=>[+x[0],+x[1],+x[2],+x[3],+x[4],+x[5],x[10]!=null?2*(+x[10])-(+x[7]):NaN]);{const old=KC.get(key);if(old&&old.k.length&&k.length&&old.k[0][0]<k[0][0]){const a=old.k.filter(x=>x[0]<k[0][0]);/* старое клеим только вплотную: после долгого перерыва между ними дыра, её догрузит прокрутка */if(a[a.length-1][0]>=k[0][0]-TSEC[t]*1e3)k=a.concat(k);else delete kEnd[key]}}
  KC.delete(key);KC.set(key,{k,at:Date.now()});if(KC.size>250)KC.delete(KC.keys().next().value);return k}).finally(()=>{delete INF[key]});return pr}
