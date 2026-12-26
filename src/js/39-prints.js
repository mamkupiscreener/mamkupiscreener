// ===== ПРИНТЫ: лента заявок по рынку выбранного размера по открытой монете сразу со всех бирж.
// Робота видно по следам: одинаковые суммы через равное время. Задаёте размер от–до, сторону и биржу — в ленте и на графике остаётся только он.
// Данные — та же лента, что слушает поиск роботов (rbOrder склеивает куски одной заявки).
// var и function, а не const: график и роботы зовут этот файл раньше, чем он успел загрузиться
var PR={s:'',L:[],h:'',n:-1,mt:0},PXL={};
function prOn(){return !!PR&&cfg.prOn===true}
function prEx(ex){return rbExN(ex)+(rbIsSp(ex)?' спот':'')}
// СКОЛЬКО КУПИЛИ И ПРОДАЛИ В ТЕКУЩЕЙ СВЕЧЕ. Каждая сделка сразу ложится в свечу каждого таймфрейма: при смене ТФ или биржи счёт не начинается заново.
// m[монета][биржа][тф]=[начало свечи, куплено $, продано $]; at[монета] — с какого момента её слушаем; k — свеча графика: в ней Binance сам присылает покупки и продажи с самого открытия свечи
var PT={m:{},at:{},k:null,tk:0};
// после обрыва связи биржи присылают последние сделки ещё раз — второй раз их не считаем (lt — время последней учтённой)
function ptAdd(ex,s,o){const M=PT.m[s]||(PT.m[s]={}),X=M[ex]||(M[ex]={lt:0,c:{}});if(o.T<X.lt-1000)return;if(o.T>X.lt)X.lt=o.T;const d=o.side==='BUY'?1:2;for(const f in TSEC){const n=TSEC[f]*1e3,t=o.T-o.T%n,z=X.c[f];if(!z||t>z[0]){const y=X.c[f]=[t,0,0];y[d]=o.pq}else if(t===z[0])z[d]+=o.pq}}
function ptK(x){if(PT&&x.q!=null&&x.Q!=null)PT.k={s:sel,tf,t:+x.t,b:+x.Q,a:Math.max(0,x.q-x.Q)}}
// какие монеты сейчас слушаем. Монета выпала из ленты или компьютер спал — в счёте дыра, начинаем заново
function ptTick(){const n=Date.now(),L=new Set(cfg.rbOn?rbSyms:[]);if(OW.s)L.add(OW.s);if(PT.tk&&Math.abs(n-PT.tk)>18e4){PT.at={};PT.m={}}PT.tk=n;for(const s in PT.at)if(!L.has(s))delete PT.at[s];for(const s in PT.m)if(!L.has(s))delete PT.m[s];L.forEach(s=>{if(!PT.at[s])PT.at[s]=n})}
function ptSum(){const n=TSEC[tf]*1e3,ex=prF().ex,M=PT.m[sel]||{},K=PT.k&&PT.k.s===sel&&PT.k.tf===tf?PT.k:null,now=Date.now()+(cdOff||0);let t=now-now%n;
 // время берём биржевое; если сделка следующей свечи пришла чуть раньше наших часов — свеча уже новая
 const nx=t+n;if(K&&K.t===nx)t=nx;for(const k in M){const z=M[k].c[tf];if(z&&z[0]===nx)t=nx}
 const L=[];let full=false;for(const k of new Set(['bin',...Object.keys(M)])){if(ex&&k!==ex)continue;const z=M[k]&&M[k].c[tf];let b=0,a=0;if(z&&z[0]===t){b=z[1];a=z[2]}if(k==='bin'&&K&&K.t===t){full=true;if(K.b+K.a>b+a){b=K.b;a=K.a}}if(b||a)L.push({ex:k,b,a})}
 L.sort((x,y)=>y.b+y.a-x.b-x.a);return {t,L,full,b:L.reduce((q,e)=>q+e.b,0),a:L.reduce((q,e)=>q+e.a,0),at:PT.at[sel]||0,ex}}
const ptN=v=>'$'+(v>=1e9?fm(v):v>=.5?prTxt(v,3):'0');
function prTot(){const W=$('prw');if(!W||W.hidden||cfg.prMin)return;const P=W.querySelector('.prt');if(!P)return;const r=ptSum(),v=r.b+r.a,p=v?Math.round(r.b/v*100):50,hm=x=>new Date(x).toTimeString().slice(0,8);
 const nt=r.ex==='bin'&&r.full?'':!r.at?(cfg.rbOn&&!isEq(sel)?'Биржи подключаются…':r.ex&&r.ex!=='bin'?'Сделки этой биржи не приходят':'Только Binance'):r.at>r.t?(!r.ex&&r.full?'Кроме Binance — с ':'Считаем с ')+hm(r.at):'';
 const h=`<div><b class="up">▲ ${ptN(r.b)}</b><i>${v?p+'%':''}</i><i>${v?100-p+'%':''}</i><b class="dn">${ptN(r.a)} ▼</b></div><s${v?'':' class="no"'}><u style="width:${p}%"></u></s>${nt?`<p>${nt}</p>`:''}`;
 const q=P.querySelector('.ptf'),f='Свеча '+tf;if(q.textContent!==f)q.textContent=f;if(PR.th!==h){PR.th=h;P.querySelector('.ptv').innerHTML=h}
 if(!P.matches(':hover'))P.title='Все покупки и продажи по рынку в текущей свече, любого размера'+(r.L.length?':\n'+r.L.map(e=>`${prEx(e.ex)} ▲ ${ptN(e.b)} ▼ ${ptN(e.a)}`).join('\n'):'')}
function prAdd(ex,s,o){if(!PR)return;ptAdd(ex,s,o);const p=o.pq/o.q;PXL[ex+'|'+s]=p;if(s!==sel)return;if(PR.s!==s){PR.s=s;PR.L=[];PR.n=-1}if(o.pq<50)return;PR.L.push({t:o.T,ex,d:o.side==='BUY'?1:-1,p,u:o.pq});if(PR.L.length>12000)PR.L.splice(0,3000)}
function prF(){return Object.assign({lo:1000,hi:0,d:0,ex:''},(cfg.prS||{})[sel])}
function prSet(s,f){const S=Object.assign({},cfg.prS);delete S[s];S[s]=f;const k=Object.keys(S);if(k.length>40)delete S[k[0]];cfg.prS=S;save();PR.n=-1;PR.h=''}
function prList(){if(PR.s!==sel)return [];const f=prF(),from=Date.now()-20*6e4;return PR.L.filter(e=>e.t>=from&&e.u>=f.lo&&(!f.hi||e.u<=f.hi)&&(!f.d||e.d===f.d)&&(!f.ex||e.ex===f.ex))}
// ритм: у робота паузы между заявками почти одинаковые (или ровно двойные, тройные — если заявку пропустили).
// sc — насколько это не похоже на случайность: у случайных заявок в допуск попадает около 15% пауз. Порог PRT подобран на настоящей ленте Binance:
// (8 монет, сутки, 1144 проверки): 46 находок, а на тех же заявках с перемешанными размерами — ни одной
var PRT=14;
function prRhy(L){if(L.length<8)return null;const iv=[];for(let i=1;i<L.length;i++)iv.push(L[i].t-L[i-1].t);const a=iv.slice().sort((x,y)=>x-y),m=a[a.length>>1];if(m<200)return null;let g=0;for(const x of iv){const k=Math.max(1,Math.round(x/m));if(k<=3&&Math.abs(x-k*m)<=.12*m)g++}
 const n=iv.length,ok=g/n,sc=ok<=.15?0:n*(ok*Math.log(ok/.15)+(ok<1?(1-ok)*Math.log((1-ok)/.85):0));return {m,ok,sc}}
// закономерность в заявках одной биржи и стороны: одна и та же секунда минуты либо ровные паузы. null — закономерности нет.
// Для 5–7 заявок все паузы обязаны совпасть в пределах 8%: на случайных заявках так выходит в 0.014% случаев и реже, от восьми работает prRhy
function prSc(m){return m<1e4?(m/1e3).toFixed(1).replace('.0',''):String(Math.round(m/1e3))}
function prPat(L){const n=L.length;if(n<5)return null;const u=L.map(e=>e.u).sort((a,b)=>a-b)[n>>1],last=L[n-1].t;
 const sc=e=>(e.t%6e4)/1e3,s0=sc(L[n-1]),df=L.map(e=>{const d=((sc(e)-s0)%60+60)%60;return d>30?d-60:d}),md=df.slice().sort((a,b)=>a-b)[n>>1],mins=new Set(L.map(e=>Math.floor((e.t-(s0+md)*1e3+3e4)/6e4)));
 if(mins.size===n&&df.every(d=>Math.abs(d-md)<=1.5))return {m:6e4,u,n,last,how:`на ${Math.round((s0+md+60)%60)%60}-й секунде минуты`};
 const r=prRhy(L);let m=r&&r.sc>=PRT&&r.ok>=.5?r.m:0;if(!m&&n<8){const iv=[];for(let i=1;i<n;i++)iv.push(L[i].t-L[i-1].t);const a=iv.slice().sort((x,y)=>x-y)[iv.length>>1];if(a>=200&&iv.every(x=>Math.abs(x-a)<=.08*a))m=a}
 return m?{m,u,n,last,how:`каждые ${prSc(m)} с`}:null}
// строка для окна «Принты»: что делает каждая сторона на каждой бирже. Сначала смотрим последние 6 минут, потом все 20
function prPatT(L){if(!L.length)return '';const G={},now=Date.now();for(const e of L)(G[e.ex+'|'+e.d]||(G[e.ex+'|'+e.d]=[])).push(e);const one=new Set(L.map(e=>e.ex)).size<2,o=[];
 for(const k in G){const A=G[k],p=prPat(A.filter(e=>e.t>=now-6*6e4))||prPat(A);if(p)o.push({p,ex:A[0].ex,d:A[0].d,on:now-p.last<Math.max(3e4,p.m*4)})}
 o.sort((a,b)=>b.on-a.on||b.p.n-a.p.n);if(o.length)return o.slice(0,2).map(({p,ex,d,on})=>`<b class="${d>0?'up':'dn'}">${d>0?'▲':'▼'} ${one?'':prEx(ex)+' '}${on?(d>0?'покупает':'продаёт'):(d>0?'покупал':'продавал')} ${p.how} по $${prTxt(p.u,2)}</b>`).join('');
 const b=L.some(e=>e.d>0),s=L.some(e=>e.d<0);return `<span>${b&&s?'Покупают и продают':b?'Покупает':'Продаёт'} без закономерности</span>`}
// то же для найденного робота: покупашка и продавашка уже прошли проверку ритма, у потока ритма нет
function rbPatT(x){const v=x.side==='BUY'?'покупает':'продаёт';if(x.flow)return v+' без закономерности';if(x.type==='clock')return v+' '+rbClk(x);if(x.type!=='buyer'&&x.type!=='seller')return '';if(x.sc&&x.iv)return `${v} каждые ${prSc(x.iv*1e3)} с`;const p=prPat(x.tr||[]);return v+(p?' '+p.how:' без закономерности')}
// самый похожий на робота набор заявок: одна биржа, одна сторона, близкий размер (сначала ищем в пределах 1.5%, потом 8%), ровные паузы
function prFind(L){const G={},from=Date.now()-6*6e4;let best=null;for(const e of L)if(e.t>=from)(G[e.ex+'|'+e.d]||(G[e.ex+'|'+e.d]=[])).push(e);
 for(const k in G){const A=G[k].sort((a,b)=>a.u-b.u);for(const w of [1.015,1.08]){let j=0,j0=0;for(let i=0;i<A.length;i++){while(j<A.length&&A[j].u<=A[i].u*w)j++;const n=j-i;if(j===j0||n<8||n*1.9<Math.max(PRT,best?best.sc:0))continue;j0=j;const W=A.slice(i,j).sort((a,b)=>a.t-b.t),r=prRhy(W);if(!r||r.ok<.5||r.sc<PRT||(best&&r.sc<=best.sc))continue;best={sc:r.sc,n,lo:A[i].u,hi:A[j-1].u,ex:W[0].ex,d:W[0].d,m:r.m,ok:r.ok}}}}
 return best}
const prNice=(v,up)=>{const e=Math.pow(10,Math.floor(Math.log10(v))-1);return up?Math.ceil(v/e)*e:Math.floor(v/e)*e};
// показать следы конкретного робота: диапазон его заявок, биржа и сторона; то, что он уже сделал, берём из поиска роботов
function prRobot(id){const x=RB.get(id);if(!x)return;if(x.s!==sel||document.body.classList.contains('nochart'))setView('chart');if(x.s!==sel)pick(x.s);const T=x.tr||[],u=T.map(e=>e.u).filter(v=>v>0),lo=x.flow||!u.length?0:prNice(Math.min(...u)*.97),hi=x.flow||!u.length?0:prNice(Math.max(...u)*1.03,1);
 if(PR.s!==x.s){PR.s=x.s;PR.L=[]}if(!x.flow){const H=new Set(PR.L.filter(e=>e.ex===x.ex).map(e=>e.t)),d=x.side==='BUY'?1:-1;for(const e of T)if(!H.has(e.t))PR.L.push({t:e.t,ex:x.ex,d,p:e.p,u:e.u});PR.L.sort((a,b)=>a.t-b.t)}
 prSet(x.s,{lo,hi,d:x.side==='BUY'?1:-1,ex:x.ex});cfg.prOn=true;save();prShell(1);prRender()}
// последние заявки робота строкой: время, размер, куда с тех пор ушла цена на той же бирже
function rbPrt(x,n){const T=(x.flow?[]:x.tr||[]).slice(-n).reverse(),q=PXL&&PXL[x.ex+'|'+x.s];if(!T.length)return '';return `<div class="rbprt" title="Последние заявки робота: время, размер и куда с тех пор ушла цена">${T.map(e=>{const v=q&&e.p?(q/e.p-1)*100:null;return `<div><time>${new Date(e.t).toTimeString().slice(0,8)}</time><b style="color:${x.side==='BUY'?cfg.col.g:cfg.col.r}">$${prTxt(e.u,2)}</b><em>${v==null?'':`<span class="${v>=0?'up':'dn'}">${v>=0?'+':'−'}${Math.abs(v).toFixed(2)}%</span>`}</em></div>`}).join('')}</div>`}
const prNum=v=>{const m=String(v||'').replace(',','.').replace(/[\s$]/g,'').match(/^([\d.]+)([kкmм]?)/i);if(!m)return 0;return Math.max(0,+m[1]*(/[kк]/i.test(m[2])?1e3:/[mм]/i.test(m[2])?1e6:1)||0)};
function prTxt(v,n){return v?(v>=1e6?+(v/1e6).toPrecision(n||4)+'M':v>=1e3?+(v/1e3).toPrecision(n||4)+'K':String(+v.toPrecision(n||3))):''}
// Окно живёт в углу графика: слева снизу — старые свечи и объём, новым свечам справа оно не мешает. cfg.prAt: {c:'lb'} — угол, {l,t} — своё место.
// Панель инструментов и «Поток» обходим сбоку. Высота окна меняется вместе с лентой, поэтому у нижних углов держим низ
var prDg=null;
function prBox(){const W=$('prw'),P=W.parentElement,q=P.getBoundingClientRect(),c=$('chart').getBoundingClientRect();let ax=66,tx=28;try{ax=chart.priceScale('right').width()||ax;tx=chart.timeScale().height()||tx}catch(e){erq(e)}
 return {w:W.offsetWidth,h:W.offsetHeight,x0:c.left-q.left+8,y0:c.top-q.top+8,x1:c.right-q.left-ax-8,y1:c.bottom-q.top-tx-8,q}}
function prCor(c,b){const L=c[0]==='l',y=c[1]==='t'?b.y0:Math.max(b.y0,b.y1-b.h);let x=L?b.x0:b.x1-b.w;for(let n=0;n<2;n++)for(const id of ['tools','flw']){const e=$(id);if(!e||!e.getClientRects().length)continue;const r=e.getBoundingClientRect(),l=r.left-b.q.left,t=r.top-b.q.top;
  if(x<l+r.width+6&&x+b.w>l-6&&y<t+r.height+6&&y+b.h>t-6){const v=L?l+r.width+8:l-b.w-8;if(v>=b.x0&&v+b.w<=b.x1)x=v}}
 return [Math.max(4,x),y]}
function prPos(){const W=$('prw');if(!W||W.hidden||prDg||!W.parentElement)return;const b=prBox();if(!(b.w>0))return;const o=cfg.prAt||{};let x,y;
 if(o.l!=null){x=Math.max(4,Math.min(b.x1-b.w,o.l*b.q.width));y=Math.max(b.y0-4,Math.min(b.y1-b.h,o.t*b.q.height))}else [x,y]=prCor(/^[lr][tb]$/.test(o.c)?o.c:'lb',b);
 x=Math.round(x)+'px';y=Math.round(y)+'px';if(W.style.left!==x)W.style.left=x;if(W.style.top!==y)W.style.top=y}
function prShell(force){const W=$('prw');if(!W)return;const f=prF(),k=sel+JSON.stringify(f)+cfg.rbEx.join()+cfg.rbMkt.join();if(!force&&W._k===k)return;if(!force&&W._s===sel&&W.contains(document.activeElement)&&/INPUT|SELECT/.test(document.activeElement.tagName))return;W._k=k;W._s=sel;
 const E=(cfg.rbMkt.includes('fut')?cfg.rbEx:[]).concat(cfg.rbMkt.includes('spot')?cfg.rbEx.filter(x=>RBSP[x]).map(x=>x+'.s'):[]);if(!E.includes('bin'))E.unshift('bin');if(f.ex&&!E.includes(f.ex))E.push(f.ex);
 const rg=(f.hi?(f.lo?prTxt(f.lo,2)+'–':'до $')+prTxt(f.hi,2):f.lo?'от $'+prTxt(f.lo,2):'любой размер'),fl=!!cfg.prFl,mn=!!cfg.prMin;W.classList.toggle('mn',mn);
 W.innerHTML=`<div class="flh"><b title="Тяните, чтобы переместить: у края окно само встанет в угол. Двойной клик — обратно в левый нижний угол">Принты</b><button type="button" class="prr${fl&&!mn?' on':''}" data-prflt="1" aria-expanded="${fl&&!mn}" title="Размер заявок, сторона и поиск робота">${f.d?`<i class="${f.d>0?'up':'dn'}">${f.d>0?'▲':'▼'}</i>`:''}${rg} <s>▾</s></button><span class="prn"></span><button type="button" data-prmin="1" title="${mn?'Развернуть':'Свернуть в одну строку'}" aria-label="${mn?'Развернуть':'Свернуть'}">${mn?'▴':'–'}</button><button type="button" data-prx="1" title="Скрыть (вернуть: «Слои» → «Принты»)" aria-label="Скрыть">✕</button></div>
 <div class="prf"${fl?'':' hidden'}><input data-prl="lo" inputmode="decimal" value="${prTxt(f.lo)}" placeholder="от $" title="Размер заявки от, $ — можно 1.5K" aria-label="Размер от, долларов"><i>–</i><input data-prl="hi" inputmode="decimal" value="${prTxt(f.hi)}" placeholder="до $" title="Размер заявки до, $. Пусто — без верхней границы" aria-label="Размер до, долларов"><button type="button" data-prd="1" class="up${f.d===1?' on':''}" title="Только покупки">▲</button><button type="button" data-prd="-1" class="dn${f.d===-1?' on':''}" title="Только продажи">▼</button><button type="button" class="prfind" data-prfind="1" title="Найти повторяющиеся заявки за последние 6 минут и поставить фильтр на них">Найти робота</button></div><div class="prl"></div><div class="prs"></div><div class="prt"><div class="pth"><span class="ptf"></span><select data-prex="1" aria-label="Биржа"><option value="">Все биржи</option>${E.map(x=>`<option value="${x}"${f.ex===x?' selected':''}>${prEx(x)}</option>`).join('')}</select></div><div class="ptv"></div></div>`;PR.h=PR.th='';prPos()}
function prRender(){const W=$('prw');if(!W)return;const b=$('bprt');if(b)b.classList.toggle('on',prOn());const hide=!prOn()||!sel||document.body.classList.contains('nochart');if(W.hidden!==hide){W.hidden=hide;W._k=''}if(hide){if(PR.n>0){PR.n=-1;marks()}return}prShell();
 const L=prList(),R=L.slice(-5).reverse(),pt=prPatT(L),sum=L.reduce((a,e)=>a+e.u,0);
 const ls=R.length?R.map(e=>{const q=PXL[e.ex+'|'+sel],v=q?(q/e.p-1)*100:null;return `<div><time>${new Date(e.t).toTimeString().slice(0,8)}</time><span>${prEx(e.ex)}</span><b class="${e.d>0?'up':'dn'}">$${prTxt(e.u,2)}</b><em>${v==null?'–':`<span class="${v>=0?'up':'dn'}">${v>=0?'+':'−'}${Math.abs(v).toFixed(2)}%</span>`}</em></div>`}).join(''):`<p>${!cfg.rbOn?'Включите поиск роботов: принты берутся из его ленты.':'Пока нет заявок такого размера. Нажмите на размер вверху, чтобы его изменить.'}</p>`;
 const n=L.length?`${L.length} шт. · $${fm(sum)}`:'',ss=L.length?`<div class="prpat">${pt}</div>${n}`:'';
 const h=ls+'|'+ss;if(PR.h!==h){PR.h=h;W.querySelector('.prl').innerHTML=ls;W.querySelector('.prs').innerHTML=ss;W.querySelector('.prn').textContent=n}prTot();prPos();
 if(L.length!==PR.n&&Date.now()-PR.mt>1500){PR.n=L.length;PR.mt=Date.now();marks()}}
// стрелки на графике: только когда задан верхний размер — иначе это просто вся лента
function prMarks(out,bk){if(!prOn()||!prF().hi)return;const m=new Map();for(const e of prList()){const t=bk(e.t),k=t+'|'+e.d,v=m.get(k)||{t,d:e.d,n:0,u:0};v.n++;v.u+=e.u;m.set(k,v)}m.forEach(v=>out.push({time:v.t,position:v.d>0?'belowBar':'aboveBar',color:v.d>0?cfg.col.g:cfg.col.r,shape:v.d>0?'arrowUp':'arrowDown',size:1,text:(v.n>1?v.n+'× ':'')+'$'+fm(v.u)}))}
setInterval(()=>{if(!document.hidden)try{prRender()}catch(e){erq(e)}},1000);setInterval(()=>{if(!document.hidden&&prOn())try{prTot()}catch(e){erq(e)}},400);
document.addEventListener('click',e=>{const t=e.target,rb=t.closest('[data-rbmute]')?null:t.closest('[data-prr]');if(rb){e.stopPropagation();e.preventDefault();prRobot(rb.dataset.prr);return}if(!t.closest('#prw'))return;
 if(t.closest('[data-prx]')){cfg.prOn=false;save();prRender();toast('«Принты» скрыты — вернуть: «Слои» → «Принты»');return}
 if(t.closest('[data-prflt]')){if(cfg.prMin){cfg.prMin=false;cfg.prFl=true}else cfg.prFl=!cfg.prFl;save();prShell(1);prRender();return}
 if(t.closest('[data-prmin]')){cfg.prMin=!cfg.prMin;save();prShell(1);prRender();return}
 const d=t.closest('[data-prd]');if(d){const f=prF(),v=+d.dataset.prd;f.d=f.d===v?0:v;prSet(sel,f);prShell(1);prRender();return}
 if(t.closest('[data-prfind]')){const b=prFind(PR.s===sel?PR.L:[]);if(!b){toast('За последние 6 минут повторяющихся заявок с ровным ритмом не видно');return}prSet(sel,{lo:prNice(b.lo*.98),hi:prNice(b.hi*1.02,1),d:b.d,ex:b.ex});prShell(1);prRender();toast(`Похоже на робота: ${prEx(b.ex)}, ${b.d>0?'покупает':'продаёт'} по $${prTxt(b.lo,2)}–${prTxt(b.hi,2)} каждые ${(b.m/1e3).toFixed(1)} с`)}},true);
document.addEventListener('change',e=>{const t=e.target;if(!t.closest||!t.closest('#prw'))return;const f=prF();if(t.dataset.prl)f[t.dataset.prl]=prNum(t.value);else if(t.dataset.prex)f.ex=t.value;else return;if(f.hi&&f.lo>f.hi)[f.lo,f.hi]=[f.hi,f.lo];prSet(sel,f);prShell(1);prRender()});
{document.addEventListener('mousedown',e=>{const hd=e.target.closest('#prw .flh');if(!hd||e.target.closest('button'))return;const W=$('prw'),r=W.getBoundingClientRect();prDg={dx:e.clientX-r.left,dy:e.clientY-r.top,b:prBox(),mv:0};e.preventDefault()});
 document.addEventListener('mousemove',e=>{if(!prDg)return;const W=$('prw'),b=prDg.b,x=Math.max(4,Math.min(b.x1-b.w,e.clientX-b.q.left-prDg.dx)),y=Math.max(b.y0-4,Math.min(b.y1-b.h,e.clientY-b.q.top-prDg.dy));prDg.mv=1;prDg.x=x;prDg.y=y;W.style.left=x+'px';W.style.top=y+'px'});
 document.addEventListener('mouseup',()=>{if(!prDg)return;const g=prDg;prDg=null;if(!g.mv)return;let m=90,c='';for(const k of ['lt','lb','rt','rb']){const q=prCor(k,g.b),d=Math.hypot(q[0]-g.x,q[1]-g.y);if(d<m){m=d;c=k}}cfg.prAt=c?{c}:{l:g.x/g.b.q.width,t:g.y/g.b.q.height};save();prPos()});
 document.addEventListener('dblclick',e=>{if(e.target.closest('#prw .flh')&&!e.target.closest('button')){delete cfg.prAt;save();prPos()}});
 const c=$('chart');if(c)try{let t=0;new ResizeObserver(()=>{clearTimeout(t);t=setTimeout(()=>{try{prPos()}catch(e){erq(e)}},120)}).observe(c)}catch(e){erq(e)}
 if(cfg.prPos)delete cfg.prPos;addEventListener('resize',()=>{try{prPos()}catch(er){erq(er)}})}
{const b=$('bprt');if(b){b.classList.toggle('on',prOn());b.onclick=()=>{cfg.prOn=!prOn();save();prShell(1);prRender();toast(prOn()?'«Принты» включены: лента заявок выбранного размера со всех бирж':'«Принты» выключены')}}}
// ===== ЛЕНТА ОТКРЫТОЙ МОНЕТЫ: поиск роботов слушает самые объёмные монеты. Если открыта другая — слушаем и её, пока она открыта.
// Все биржи, выбранные в поиске роботов: только сделки, без стаканов. id — номер запуска: соединение, которое просили для прошлой монеты, не должно открыться второй раз и удвоить сделки
const OW={s:'',w:[],want:'',at:0,id:0};
function owStop(){for(const w of OW.w){w.onclose=null;clearInterval(w._pi);try{w.close()}catch(e){erq(e)}}OW.w=[];OW.s='';OW.id++}
function owOpen(s,url,on,onopen,raw){const id=OW.id;let w;try{w=wsBg(url)}catch(e){erq(e);return}OW.w.push(w);w.onmessage=e=>{try{if(raw)on(e.data,w);else if(e.data!=='pong')on(JSON.parse(e.data))}catch(_){erq(_)}};w.onopen=()=>{if(onopen)onopen(w)};
 w.onclose=()=>{clearInterval(w._pi);OW.w=OW.w.filter(x=>x!==w);setTimeout(()=>{if(OW.id===id)owOpen(s,url,on,onopen,raw)},15000)}}
function owStart(s){owStop();OW.s=s;const l=s.toLowerCase(),b2=rbB2(s)+'USDT',E=k=>cfg.rbEx.includes(k),F=cfg.rbMkt.includes('fut'),S=cfg.rbMkt.includes('spot'),bin=ex=>m=>{const x=m.data;if(x&&x.e==='aggTrade')rbTrade(ex,s,x.m?'SELL':'BUY',+x.p,+x.q,x.T)};
 if(E('bin')&&F)owOpen(s,W+'/stream?streams='+l+'@aggTrade',bin('bin'));
 if(E('bin')&&S)owOpen(s,'wss://stream.binance.com:9443/stream?streams='+b2.toLowerCase()+'@aggTrade',bin('bin.s'));
 const by=(ex,y,u)=>owOpen(s,u,m=>{if(m.topic&&m.topic.startsWith('publicTrade.'))m.data.forEach(t=>rbTrade(ex,s,t.S==='Buy'?'BUY':'SELL',+t.p,+t.v,+t.T))},w=>{w.send(JSON.stringify({op:'subscribe',args:['publicTrade.'+y]}));w._pi=setInterval(()=>{try{w.send('{"op":"ping"}')}catch(e){erq(e)}},20000)});
 if(E('byb')&&F)by('byb',byN(s),'wss://stream.bybit.com/v5/public/linear');if(E('byb')&&S)by('byb.s',b2,'wss://stream.bybit.com/v5/public/spot');
 if(E('bgt')&&(F||S))owOpen(s,'wss://ws.bitget.com/v2/ws/public',m=>{if(m.arg&&m.action==='update'&&Array.isArray(m.data)){const ex=m.arg.instType==='SPOT'?'bgt.s':'bgt';oldFirst(m.data,'ts').forEach(t=>rbTrade(ex,s,t.side==='buy'?'BUY':'SELL',+t.price,+t.size,+t.ts))}},w=>{w.send(JSON.stringify({op:'subscribe',args:[...(F?[...new Set([s,b2])].map(i=>({instType:'USDT-FUTURES',channel:'trade',instId:i})):[]),...(S?[{instType:'SPOT',channel:'trade',instId:b2}]:[])]}));w._pi=setInterval(()=>{try{w.send('ping')}catch(e){erq(e)}},25000)});
 // остальные биржи: у OKX, Gate и MEXC объём в контрактах, поэтому сначала их размер
 const id=OW.id,J=x=>JSON.stringify(x),sd=b=>b?'BUY':'SELL',pg=(w,m,t)=>{w._pi=setInterval(()=>{try{w.send(typeof m==='function'?m():m)}catch(e){erq(e)}},t)},ct=async(k,C,z,go)=>{await psCt(k);const c=kxN(s).map(b=>b+z).find(x=>C[x]);if(c&&OW.id===id)go(c,C[c])},b1=rbB2(s),sec=()=>Math.floor(Date.now()/1000);
 const okx=(ex,i,x)=>owOpen(s,'wss://ws.okx.com:8443/ws/v5/public',m=>{if(m.arg&&m.data)m.data.forEach(t=>rbTrade(ex,s,sd(t.side==='buy'),+t.px,+(+t.sz*x).toPrecision(10),+t.ts))},w=>{w.send(J({op:'subscribe',args:[{channel:'trades',instId:i}]}));pg(w,'ping',25000)});
 if(E('okx')&&F)ct('okx',okCt,'-USDT-SWAP',(c,x)=>okx('okx',c,x)).catch(erq);if(E('okx')&&S)okx('okx.s',b1+'-USDT',1);
 if(E('gat')&&F)ct('gat',gtCt,'_USDT',(c,x)=>owOpen(s,'wss://fx-ws.gateio.ws/v4/ws/usdt',m=>{if(m.event==='update'&&m.channel==='futures.trades')(m.result||[]).forEach(t=>rbTrade('gat',s,sd(t.size>0),+t.price,+(Math.abs(t.size)*x).toPrecision(10),+t.create_time_ms||t.create_time*1000))},w=>{w.send(J({time:sec(),channel:'futures.trades',event:'subscribe',payload:[c]}));pg(w,()=>J({time:sec(),channel:'futures.ping'}),20000)})).catch(erq);
 if(E('gat')&&S)owOpen(s,'wss://api.gateio.ws/ws/v4/',m=>{const t=m.result;if(m.event==='update'&&m.channel==='spot.trades'&&t)rbTrade('gat.s',s,sd(t.side==='buy'),+t.price,+t.amount,+t.create_time_ms||t.create_time*1000)},w=>{w.send(J({time:sec(),channel:'spot.trades',event:'subscribe',payload:[b1+'_USDT']}));pg(w,()=>J({time:sec(),channel:'spot.ping'}),20000)});
 if(E('mexc')&&F)ct('mexc',mxCt,'_USDT',(c,x)=>owOpen(s,'wss://contract.mexc.com/edge',m=>{if(m.channel==='push.deal')oldFirst((Array.isArray(m.data)?m.data:[m.data]).filter(Boolean),'t').forEach(t=>rbTrade('mexc',s,sd(t.T===1),+t.p,+(t.v*x).toPrecision(10),+t.t))},w=>{w.send(J({method:'sub.deal',param:{symbol:c}}));pg(w,'{"method":"ping"}',15000)})).catch(erq);
 if(E('hl')&&F)psCt('hl').then(()=>{const c=['k'+b1,b1,rbBase(s)].find(x=>hlSy.has(x));if(c&&OW.id===id)owOpen(s,'wss://api.hyperliquid.xyz/ws',m=>{if(m.channel==='trades')(m.data||[]).forEach(t=>{if(Date.now()-t.time<6e4)rbTrade('hl',s,sd(t.side==='B'),+t.px,+t.sz,+t.time)})},w=>{w.send(J({method:'subscribe',subscription:{type:'trades',coin:c}}));pg(w,'{"method":"ping"}',50000)})}).catch(erq);
 if(E('ast')&&F)psCt('ast').then(()=>{if((!astSy.size||astSy.has(s))&&OW.id===id)owOpen(s,'wss://fstream.asterdex.com/stream?streams='+l+'@aggTrade',bin('ast'))}).catch(erq);
 if(E('ast')&&S)owOpen(s,'wss://sstream.asterdex.com/stream?streams='+b2.toLowerCase()+'@aggTrade',bin('ast.s'));
 if(E('bgx')&&F&&window.DecompressionStream)owOpen(s,'wss://open-api-swap.bingx.com/swap-market',async(d,w)=>{const t=typeof d==='string'?d:await gunz(d);if(t==='Ping'){w.send('Pong');return}const m=JSON.parse(t);if(m.dataType&&m.data)oldFirst(Array.isArray(m.data)?m.data:[m.data],'T').forEach(x=>rbTrade('bgx',s,sd(!x.m),+x.p,+x.q,+x.T))},w=>w.send(J({id:'t',reqType:'sub',dataType:rbBase(s)+'-USDT@trade'})),1)}
// ждём 2 с после переключения: при быстром листании списка соединения не дёргаем
function owTick(){const want=cfg.rbOn&&sel&&D[sel]&&!isEq(sel)&&!eco()&&rbSyms.length&&!rbSyms.includes(sel)&&!document.body.classList.contains('nochart')?sel:'';if(want!==OW.want){OW.want=want;OW.at=Date.now();if(OW.s&&OW.s!==want)owStop();return}if(want&&OW.s!==want&&Date.now()-OW.at>=2000)owStart(want)}
setInterval(()=>{try{owTick();ptTick()}catch(e){erq(e)}},1000);
