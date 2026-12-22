// ===== МОРГАШИ: роботы, которые ставят в стакан крупную заявку и тут же снимают. Смотрим не на сделки, а на то, как появляются и исчезают заявки.
// Проверено на полном стакане Bybit (38 монето-дней, декабрь 2026): заявка одного размера 12 раз за 3 минуты — 232 случая против 17 на случайных размерах.
// Направления моргаш НЕ даёт: цена потом идёт в его сторону в 43–52% случаев. Поэтому он не лежит в RB (там роботы с направлением), а просто помечен «не опирайтесь на эту заявку».
// «Подставляшу» (та же заявка раз за разом первой у цены) проверяли там же: 588 срабатываний против 499 случайных — от случайности не отличить, поэтому её здесь нет.
function bkNew(){return {BUY:{m:null,ep:[],ev:[]},SELL:{m:null,ep:[],ev:[]},tr:[],q:[]}}
// сделка: чтобы отличить снятую заявку от исполненной
function bkFill(K,side,p,q,t){const T=K.tr;T.push([side==='BUY'?'SELL':'BUY',p,q,t]);if(T.length>600)T.splice(0,200)}
function bkEx(K,side,e){let f=0;for(let i=K.tr.length-1;i>=0;i--){const x=K.tr[i];if(x[3]<e.t-300)break;if(x[0]===side&&x[1]===e.p)f+=x[2]}return f/e.q}
// L — уровни одной стороны от лучшего [[цена, объём]], big — порог крупной заявки в $; возвращает исчезнувшие в этом обновлении заявки
function bkStep(K,side,L,big,now){const Z=K[side],m=new Map(L),pm=Z.m;Z.m=m;if(!pm||!L.length)return [];const far=L[L.length-1][0],sg=side==='BUY'?1:-1,out=[],add=[],inR=p=>(p-far)*sg>=0,was=Z.far;Z.far=far;
 for(const [p,q] of m){const d=q-(pm.get(p)||0);if(d*p>=big&&(was==null||(p-was)*sg>=0))add.push({p,q:d,t:now})}
 Z.ep=Z.ep.filter(e=>{if(!inR(e.p))return now-e.t<6e5;   // цена ушла, заявку просто не видно — ничего не решаем
  if((m.get(e.p)||0)-e.b>=e.q*.5)return true;e.life=now-e.t;e.end=now;e.ex=bkEx(K,side,e);e.mv=add.some(a=>Math.abs(a.q/e.q-1)<=.02);out.push(e);return false});
 for(const a of add){a.b=pm.get(a.p)||0;Z.ep.push(a);Z.ev.push(a)}if(Z.ep.length>200)Z.ep.splice(0,50);
 while(Z.ev.length&&(Z.ev[0].t<now-3e5||Z.ev.length>400))Z.ev.shift();return out}
// моргаш: 12+ снятых за 3 минуты заявок одного размера (±2%) в коридоре 0.1%, каждая жила до 15 с, не исполнилась и не была переставлена на другую цену
function bkBlink(K,side,e,now){if(e.mv||e.ex>.15||e.life>15e3)return null;const A=K[side].ev.filter(x=>x.end&&x.t>=now-18e4&&Math.abs(x.q/e.q-1)<=.02&&Math.abs(x.p/e.p-1)<=.001),G=A.filter(x=>!x.mv&&x.ex<=.15&&x.life<=15e3);
 return G.length>=12&&G.length>=A.length*.7?G:null}
/*UI*/
var BKR=new Map(),bkTo={};
const bkOn=()=>cfg.blOn!==false;
// зовётся из rbBook на каждом обновлении стакана; считаем раз в 400 мс — на таком шаге правило и проверено
function bkRun(ex,s,st,B,A,now){if(!bkOn()){st.bk=null;return}if(st.bkT&&now-st.bkT<400||B.length<5||A.length<5)return;st.bkT=now;const K=st.bk||(st.bk=bkNew());
 if(!st.bkB||now-st.bkBt>3000){const us=B.concat(A).map(x=>x[0]*x[1]).sort((x,y)=>x-y);st.bkB=Math.max(1000,us[us.length>>1]*3);st.bkBt=now}
 // сделки приходят другим потоком и могут отстать от стакана, поэтому исчезнувшую заявку разбираем на следующем шаге
 const Q=K.q;K.q=[];for(const [side,e] of Q){e.ex=bkEx(K,side,e);const G=bkBlink(K,side,e,now);if(G)bkHit(ex,s,side,e,G,now)}
 for(const [side,L] of [['BUY',B],['SELL',A]])for(const e of bkStep(K,side,L,st.bkB,now))K.q.push([side,e])}
function bkHit(ex,s,side,e,G,now){if(e.q*e.p<1e4||rbMuted(s,e.q)||rbHv().has(s))return;let x=null;   // мелочь до $10K никто и не принимает за стену
 for(const y of BKR.values())if(y.ex===ex&&y.s===s&&y.side===side&&Math.abs(y.q/e.q-1)<=.03&&now-y.last<6e5){x=y;break}
 if(!x){x={id:['bk',ex,s,side,now].join('|'),ex,s,side,first:G[0].t,n:G.length};BKR.set(x.id,x)}else x.n++;
 Object.assign(x,{last:now,q:e.q,p:e.p,usd:e.q*e.p,life:G.reduce((a,z)=>a+z.life,0)/G.length});
 if(!x.al&&s===sel&&cfg.rbToast&&!document.hidden&&!(now-(bkTo[s]||0)<5*6e4)){x.al=1;bkTo[s]=now;toast(`👻 ${s.replace('USDT','')}: ${bkHow(x)}`,s,9000)}}
const bkAct=x=>Date.now()-x.last<12e4;
// живые моргаши монеты (или всего рынка), крупные сверху
function bkList(s){const L=[];if(!BKR)return L;for(const x of BKR.values())if(bkAct(x)&&(!s||x.s===s))L.push(x);return L.sort((a,b)=>b.usd-a.usd)}
function bkHow(x){return `моргает заявка $${prTxt(x.usd,2)} на ${x.side==='BUY'?'покупку':'продажу'} по ${ghP(x.p)} (${rbExN(x.ex)}${rbIsSp(x.ex)?' спот':''}) — поставили и сняли ${nP(x.n,'раз','раза','раз')}, живёт ~${Math.max(1,Math.round(x.life/1e3))} с. Не опирайтесь на неё`}
// моргает ли заявка на этой цене: для подписи плотности (side: 1 — покупка, −1 — продажа)
function bkAt(s,side,p,usd){if(!BKR)return null;for(const x of BKR.values())if(x.s===s&&bkAct(x)&&(x.side==='BUY')===(side>0)&&Math.abs(x.p/p-1)<=.001&&x.usd>=usd*.5&&x.usd<=usd*1.5)return x;return null}
setInterval(()=>{const n=Date.now();for(const [k,x] of BKR)if(n-x.last>15*6e4)BKR.delete(k)},30000);
