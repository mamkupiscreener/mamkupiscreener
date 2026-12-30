// ===== ЧЕСТНАЯ СТАТИСТИКА АЛЕРТОВ: через час после каждого алерта берём минутные свечи Binance и смотрим, куда ушла цена через 5 / 15 / 60 минут.
// Считаем по свечам, а не по цене «сейчас»: так результат верный, даже если скринер закрыли сразу после алерта и открыли назавтра.
// Вход — открытие следующей минуты после алерта (раньше человек всё равно не успеет). «Угадал» — цена ушла в сторону сигнала.
// Алерты берутся из архива (он в браузере) и с бота (/sig — то, что он нашёл, пока скринер был закрыт). Записи без направления («Робот остановился») не считаются.
var ALH=[5,15,60],MUTE_S=null,ALND=['wh','dex','cex','sm','sx'],ALSV={spd:['Памп · бот','#f97316'],simp:['Импульс · бот','#f0b90b']};
var ALS={st:{},cs:{}};
// строка результата: [время, тип, монета, направление, ход за 5, 15, 60 минут, дальше всего в сторону сигнала, дальше всего против] — всё в %
var AO={R:[],K:new Map(),srv:[],bad:{},Q:new Map(),qT:0,busy:false};
const aoK=(t,k,s)=>t+k+s,AODAY=7,AOCAP=600;
AO.R=lsGet('alOut',[]).filter(r=>Array.isArray(r)&&r.length===9);
AO.R.forEach(r=>AO.K.set(aoK(r[0],r[1],r[2]),r));
try{localStorage.removeItem('alStat')}catch(e){erq(e)}
function aoEval(K,i,dir){const p=+K[i][1];if(!(p>0)||!K[i+59])return null;const mv=x=>(x/p-1)*100,r2=v=>Math.round(v*1000)/1000;let up=0,dn=0;for(let n=i;n<i+60;n++){up=Math.max(up,mv(+K[n][2]));dn=Math.min(dn,mv(+K[n][3]))}
 const r=ALH.map(h=>mv(+K[i+h-1][4])).map(v=>r2(dir?v*dir:Math.abs(v)));return [...r,r2(dir>0?up:dir<0?-dn:Math.max(up,-dn)),r2(dir>0?-dn:dir<0?up:0)]}
// сводим результаты: один и тот же сигнал по монете чаще раза в 15 минут — одно движение, считаем один раз
function aoStat(){const st={},cs={},last={},from=Date.now()-30*864e5,md=a=>a.length?a.sort((x,y)=>x-y)[a.length>>1]:0;
 for(const r of AO.R){if(r[0]<from)continue;const [t,k,s,d]=r,q=s+k+d;if(t-(last[q]||0)<9e5)continue;last[q]=t;const S=st[k]||(st[k]={f:[],a:[]});
  ALH.forEach((h,i)=>{const v=r[4+i];if(!v&&d)return;const add=c=>{c.n++;if(d&&v>0)c.w++;c.sum+=v};add(S[h]||(S[h]={n:0,w:0,sum:0}));if(h===15)add(cs[s+'|'+k]||(cs[s+'|'+k]={n:0,w:0,sum:0}))});S.f.push(r[7]);S.a.push(r[8])}
 for(const k in st)st[k].m=[md(st[k].f),md(st[k].a)];ALS.st=st;ALS.cs=cs}
function aoSave(){AO.R.sort((a,b)=>a[0]-b[0]);const n={},keep=[];for(let i=AO.R.length-1;i>=0;i--){const r=AO.R[i];n[r[1]]=(n[r[1]]||0)+1;if(n[r[1]]<=AOCAP)keep.push(r)}AO.R=keep.reverse();aoStat();clearTimeout(AO.sv);AO.sv=setTimeout(()=>{try{localStorage.setItem('alOut',JSON.stringify(AO.R))}catch(e){erq(e)}},1500)}
// вторая вкладка скринера не считает заново, а подхватывает готовое
addEventListener('storage',e=>{if(e.key!=='alOut'||!e.newValue)return;try{let c=0;for(const r of JSON.parse(e.newValue)){const k=aoK(r[0],r[1],r[2]);if(!AO.K.has(k)){AO.K.set(k,r);AO.R.push(r);c=1}}if(c){AO.R.sort((a,b)=>a[0]-b[0]);aoStat()}}catch(er){erq(er)}});
const aoSym=s=>D[s]?s:kxS(kx(s).b);
function aoFill(){const now=Date.now(),Q=new Map(),add=(t,k,s,dir)=>{const a=now-t;if(a<61*6e4||a>AODAY*864e5||(!dir&&!ALND.includes(k))||AO.K.has(aoK(t,k,s)))return;const y=aoSym(s);if(!y||now-(AO.bad[y]||0)<36e5)return;(Q.get(y)||Q.set(y,[]).get(y)).push({t,k,s,dir})};
 for(const x of ARC)if(x.k!=='al'&&ARK[x.k])add(x.t,x.k,x.s,x.dir>0?1:x.dir<0?-1:0);for(const x of AO.srv)add(x.t,x.k,x.s,x.dir);
 for(const L of Q.values())L.sort((a,b)=>a.t-b.t);AO.Q=Q;AO.qT=now}
// по одной монете за раз: один запрос (вес 1–2 из 2400) закрывает все её алерты за 8 часов; уступаем графику и другим загрузкам
async function aoTick(){if(AO.busy||!mkLead||(window.bnBg&&bnBg()))return;if(!AO.Q.size){if(Date.now()-AO.qT<6e4)return;aoFill();if(!AO.Q.size)return}
 const [y,L]=AO.Q.entries().next().value,m0=Math.floor(L[0].t/6e4)+1,at=x=>Math.floor(x.t/6e4)+1-m0,B=L.filter(x=>at(x)+60<=499),lim=at(B[B.length-1])+60;AO.busy=true;
 try{const K=await j(`${F}/fapi/v1/klines?symbol=${y}&interval=1m&startTime=${m0*6e4}&limit=${lim}`);if(!Array.isArray(K)||!K.length||+K[0][0]!==m0*6e4)throw 0;let c=0;
  for(const x of B){const r=aoEval0(K,at(x),x.dir);if(!r)continue;const R=[x.t,x.k,x.s,x.dir,...r];AO.K.set(aoK(x.t,x.k,x.s),R);AO.R.push(R);c++}
  if(!c)throw 0;const left=L.filter(x=>!B.includes(x));if(left.length)AO.Q.set(y,left);else AO.Q.delete(y);aoSave()}catch(e){AO.bad[y]=Date.now();AO.Q.delete(y);if(e)erq(e)}finally{AO.busy=false}}
const aoEval0=(K,i,d)=>K[i]&&K[i+59]?aoEval(K,i,d):null;
async function aoSrv(){if(!WORKER_URL||!mkLead)return;try{const r=await(await fetch(WORKER_URL+'/sig',{cache:'no-store'})).json();if(r&&Array.isArray(r.items))AO.srv=r.items.map(x=>({t:+x.t,k:'s'+x.k,s:symAny(String(x.s))||String(x.s),dir:x.d>0?1:-1})).filter(x=>ALSV[x.k]&&x.t>0)}catch(e){erq(e)}}
aoStat();setInterval(aoTick,3000);setTimeout(aoSrv,12000);setInterval(aoSrv,6e5);
// отличается ли доля угаданных от монетки сильнее, чем бывает случайно
function aoSure(c){if(!c||c.n<30)return 0;const z=(c.w/c.n-.5)*2*Math.sqrt(c.n);return z>=2.5?1:z<=-2.5?-1:0}
// словами: 55% из тысячи случаев — не случайность, но и не «работает»
const aoWord=c=>{const v=aoSure(c),p=c&&c.n?c.w/c.n:0;return v>0?(p>=.58?'работает':'чуть лучше монетки'):v<0?(p<=.42?'чаще наоборот':'чуть хуже монетки'):'как монетка'};
const aoRes=x=>AO.K.get(aoK(x.t,x.k,x.s));
const ciPct=(c,min)=>{if(!c||!c.n)return '<td class="mut">–</td>';const v=aoSure(c),p=Math.round(c.w/c.n*100);return `<td class="${c.n<(min||30)?'mut':v>0?'up':v<0?'dn':''}">${p}%</td>`};
const ciOn=(c,s)=>c&&c.n?`${Math.round(c.w/c.n*100)}% <i>из ${c.n}</i>`:'–';
const ciHead=(id,t,sub,tip)=>`<h4><span class="cit">${t}</span><span title="${hx(tip)}">${sub} <u class="ciq">?</u></span><button type="button" class="cib" data-cicol="${id}" title="${(cfg.ciCol||{})[id]?'Развернуть':'Свернуть'}" aria-label="${(cfg.ciCol||{})[id]?'Развернуть':'Свернуть'}">${(cfg.ciCol||{})[id]?'▸':'▾'}</button></h4>`;
function ciAlTypes(s){const pos=['imp','pd','ps','rb','den','lc','ice','mg','fr','bz','flow','ru','ca','lst','spd','simp',...ALND],c0=s.replace('USDT','');
 const ks=pos.filter(k=>(ARK[k]||ALSV[k])&&(ALS.st[k]||(cfg.alMute&&cfg.alMute[k])||['imp','pd','rb','den'].includes(k)));
 const rows=ks.map(k=>{const S=ALS.st[k]||{},c=S[15],h=S[60],A=ARK[k]||ALSV[k],dirK=!ALND.includes(k),sv=!!ALSV[k],mut=!!(cfg.alMute&&cfg.alMute[k]),aw=!mut&&!sv&&alWeak(k),v=aoSure(c),v2=aoSure(h);
  const w=!c||!c.n?'ещё нет данных':!dirK?'без направления':c.n<30?'мало данных':v?aoWord(c):v2<0?'за час откатывает':v2>0?'за час доходит':'как монетка',cl=/работ|доход|лучше/.test(w)?'up':/наоб|откат|хуже/.test(w)?'dn':'mut';
  const cell=x=>dirK?ciPct(x):x&&x.n?`<td class="mut">±${(x.sum/x.n).toFixed(1)}%</td>`:'<td class="mut">–</td>';
  return `<tr class="${mut||aw?'off':''}"><td><b style="color:color-mix(in srgb,${A[1]} 68%,var(--t,#888))">${A[0]}</b></td>${ALH.map(m=>cell(S[m])).join('')}<td class="cio">${S.m&&dirK?`<span class="up">+${S.m[0].toFixed(1)}</span> / <span class="dn">−${S.m[1].toFixed(1)}</span>`:'–'}</td><td class="mut">${c?c.n:0}</td><td class="cio cih5 mut">${dirK?ciOn(ALS.cs[s+'|'+k]):'–'}</td><td class="${cl}">${aw?'тишина':w}</td><td>${sv?'':`<button type="button" class="cib" data-almute="${k}" title="${mut?'Выключен. Нажмите, чтобы снова показывать всплывашки, звук и Telegram':'Нажмите, чтобы убрать всплывашки, звук и Telegram для этого типа. Статистика продолжит считаться'}" aria-label="${mut?'Включить':'Выключить'} ${A[0]}">${mut?'🔕':'🔔'}</button>`}</td></tr>`}).join('');
 const q=[...AO.Q.values()].reduce((a,L)=>a+L.length,0),tip='Через час после алерта берём минутные свечи и смотрим, ушла ли цена в сторону сигнала через 5, 15 и 60 минут. 50% — как монетка. Цветом отмечено только то, что вряд ли случайно (от 30 случаев). «Ход» — как далеко цена обычно уходит за час в сторону сигнала и против.';
 return `<div class="cic ciw">${ciHead('al','📊 Насколько работают алерты',q?`досчитываю ${q}`:'все монеты, 30 дней',tip)}${(cfg.ciCol||{}).al?'':`<table class="cita"><thead><tr><th>Тип</th><th>5 мин</th><th>15 мин</th><th>1 час</th><th class="cio" title="Обычный ход за час: в сторону сигнала / против">Ход, %</th><th title="Сколько случаев посчитано">Случаев</th><th class="cio cih5" title="Угадано через 15 минут на этой монете">${hx(c0)}</th><th>Вывод</th><th></th></tr></thead><tbody>${rows}</tbody></table><div class="ciaw"><span>Не звенеть типами, которые угадывают реже ${cfg.alAutoP||45}%</span><button type="button" class="btn${cfg.alAuto?' pri':''}" data-alauto="1">${cfg.alAuto?'Включено':'Выключено'}</button></div>`}</div>`}
document.addEventListener('click',e=>{const b=e.target.closest('[data-cicol]');if(!b)return;const k=b.dataset.cicol;cfg.ciCol=Object.assign({},cfg.ciCol);if(cfg.ciCol[k])delete cfg.ciCol[k];else cfg.ciCol[k]=1;save();const C=$('cinfo');if(C)C._h='';ciRender(1)});
document.addEventListener('click',e=>{if(e.target.closest('[data-alauto]')){cfg.alAuto=!cfg.alAuto;save();try{const C=$('cinfo');if(C)C._h='';ciRender(1)}catch(er){erq(er)}const W=ALW.filter(alWeak).map(k=>ARK[k]?ARK[k][0]:k);toast(cfg.alAuto?'Автоотсев включён'+(W.length?': без звука и Telegram — '+W.join(', '):' — пока все типы угадывают выше порога'):'Автоотсев выключен');return}const b=e.target.closest('[data-almute]');if(!b)return;const k=b.dataset.almute;cfg.alMute=cfg.alMute||{};if(cfg.alMute[k])delete cfg.alMute[k];else cfg.alMute[k]=1;save();try{const C=$('cinfo');if(C)C._h='';ciRender(1)}catch(er){erq(er)}toast(`${ARK[k]?ARK[k][0]:k}: ${cfg.alMute[k]?'без всплывашек, звука и Telegram':'снова показываются'}`)});
function ciRender(force){const C=$('cinfo'),W=$('cw');if(!C||!W||document.body.classList.contains('nochart'))return;if(!force&&W.scrollTop<40)return;const s=sel,d=D[s];if(!s||!d){C.innerHTML='';return}
 const c=s.replace('USDT',''),now=Date.now(),pc=v=>v==null||!isFinite(v)?'<span class="mut">–</span>':`<span class="${v>=0?'up':'dn'}">${pcS(v,Math.abs(v)<10?2:1)}</span>`,row=(a,b)=>`<div class="cr"><span>${a}</span><span>${b}</span></div>`,emp=t=>`<div class="cie">${t}</div>`,card=(t,sub,body)=>`<div class="cic"><h4>${t}<span>${sub||''}</span></h4>${body}</div>`;
 let AH='';const out=[],T=[],no=[],tile=(a,b,t)=>T.push(`<div${t?` title="${hx(t)}"`:''}><small>${a}</small><b>${b}</b></div>`);
 // цифры по монете — плитками в одну-две строки
 {const pm=typeof PM!=='undefined'&&PM[s]&&now-(PM[s].t||0)<15*6e4?PM[s]:null,P=pm&&pm.st&&pm.st!=='watch'&&PMST[pm.st],st=typeof PMS!=='undefined'&&PMS[s],rz=typeof PMR!=='undefined'&&PMR[s]&&PMR[s].length?PMR[s][PMR[s].length-1]:null,hm=t=>new Date(t).toLocaleString('ru',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  // VWAP за сутки (UTC) и дельта покупок/продаж по рынку за последний час — из свечей графика
  let vw=null,cd=0,cdn=0;try{const kk=(KC.get(s+tf)||{}).k;if(kk&&kk.length&&!/s$/.test(tf)&&TSEC[tf]<86400){const day=Math.floor(now/864e5),f0=kk[0][0],cut=f0%864e5&&Math.floor(f0/864e5)===day;let [pv,vv]=cut?vwPre(s,day,f0):[0,0];const ok=!cut||vv>0;for(const x of kk){if(Math.floor(x[0]/864e5)!==day)continue;pv+=(+x[2]+ +x[3]+ +x[4])/3*(+x[5]||0);vv+=+x[5]||0}vw=ok&&vv>0?pv/vv:null;
   for(const x of kk.slice(-Math.max(1,Math.round(3600/TSEC[tf])))){const q=+x[6];if(isFinite(q)){cd+=q;cdn++}}}}catch(e){erq(e)}
  tile('Цена',ghP(d.p));tile('1 мин',pc(pmChD(d,1)));tile('5 мин',pc(pmChD(d,5)));tile('15 мин',pc(pmChD(d,15)));tile('24 часа',pc(d.ch));tile('Объём 24ч','$'+fm(d.vol||0));tile('Сделок 24ч',fm(d.n||0));tile('NATR 5м',d.natr!=null?(+d.natr).toFixed(2)+'%':'–','Обычный размер 5-минутной свечи');tile('Фандинг',d.fr!=null?pcS(d.fr*100,4):'–');
  if(d.bz!=null&&isFinite(d.bz))tile('К споту',pc(d.bz/100),'Насколько фьючерс дороже (+) или дешевле (−) индекса — средней цены спота по биржам'+(BZ[s]&&BZ[s].m!=null?'. Обычно '+bzPc(BZ[s].m):''));{const h=HRC&&HRC[s]&&HRC[s].r;if(h)tile('Смена часа','×'+h.v.toFixed(1),`Первая минута часа за сутки: объём ×${h.v.toFixed(1)}, размах свечи ×${h.r.toFixed(1)} к соседним минутам. Сторону предсказать нельзя`)}if(d.spr!=null)tile('Спред',(+d.spr).toFixed(3)+'%');if(vw)tile('До VWAP',pc((d.p/vw-1)*100),'Средняя цена за сутки с учётом объёма: '+ghP(vw));if(cdn)tile(TSEC[tf]>=3600?'CVD свечи '+tf:'CVD за час',`<span class="${cd>=0?'up':'dn'}">${cd>=0?'+':'−'}$${fm(Math.abs(cd))}</span>`,cd>=0?'По рынку больше покупали':'По рынку больше продавали');if(d.tps>0)tile('Лента','×'+d.tps.toFixed(1),'Скорость сделок к обычной');
  if(P)tile('Памп',`<span style="color:${P[2]}">${P[0]}</span> ${pm.sc}`,'Стадия и оценка силы');if(st)tile('От старта',pc((d.p/st.p-1)*100),`Старт пампа ${ghP(st.p)} в ${hm(st.t)}`);if(rz)tile('Разгон',hm(rz.t),'Когда был последний разгон')}
 // роботы
 {const L=[];if(typeof RB!=='undefined')RB.forEach(x=>{if(x.s===s&&rbAct(x))L.push(x)});L.sort((a,b)=>(b.usd||0)-(a.usd||0));
  if(!L.length)no.push('роботов');else out.push(card('🤖 Роботы',L.length?`${L.filter(x=>x.side==='BUY').length} ▲ · ${L.filter(x=>x.side!=='BUY').length} ▼`:'',L.length?L.slice(0,6).map(x=>`<div data-prr="${hx(x.id)}" title="Показать все заявки этого робота">${row(`<span style="color:color-mix(in srgb,${(RBT[x.type]||['','#888'])[1]} var(--km,100%),var(--t))">${hx(RBT[x.type]?rbTn(x):x.type)}</span> ${x.side==='BUY'?'▲':'▼'}`,`${rbUs(x)}${x.ex?' · '+(rbExN(x.ex)||x.ex)+(rbIsSp(x.ex)?' спот':''):''} · ${x.conf}%`)}${rbPrt(x,3)}</div>`).join(''):emp('Активных роботов на этой монете сейчас нет.')))}
 // моргаши: не роботы с направлением, а предупреждение
 {const L=bkList(s);if(L.length)out.push(card('👻 Моргают в стакане','не опирайтесь',L.slice(0,4).map(x=>`<div title="${hx(bkHow(x))}">${row(`<span class="${x.side==='BUY'?'up':'dn'}">${x.side==='BUY'?'покупка':'продажа'}</span>`,`$${fm(x.usd)} по ${ghP(x.p)} · ×${x.n} · ${rbExN(x.ex)}`)}</div>`).join('')))}
 // плотности
 {const A=Object.values(AN).filter(a=>a.s===s&&anLive(a)).sort((a,b)=>a.dist-b.dist),Dn=denNear(s).slice(0,6);
  if(!A.length&&!Dn.length)no.push('крупных заявок рядом');else out.push(card('🧱 Плотности',A.length?`${A.length} аномальн.`:'',(A.length?A.slice(0,3).map(a=>row(`<b class="${a.side>0?'up':'dn'}">⚠ ${a.side>0?'покупка':'продажа'}</b>`,`$${fm(a.usd)} по ${ghP(a.p)} · ${a.st==='eat'?'съели '+Math.round((a.eat||0)*100)+'%':a.dist.toFixed(2)+'%'}`)).join(''):'')+(Dn.length?Dn.map(x=>row(`<span class="${x.side>0||x.side==='bid'?'up':'dn'}">${x.side>0||x.side==='bid'?'покупка':'продажа'}</span>`,`$${fm(x.usd)} по ${ghP(x.p)} · ${(+x.dist).toFixed(2)}%`)).join(''):(A.length?'':emp('Крупных заявок рядом с ценой нет (или монета ещё не сканировалась).')))))}
 // киты
 {let w=null;try{w=whAgg().find(o=>o.s===s)}catch(e){erq(e)}const top=[];try{for(const x of OC.wl){const Pp=whP(x.a);if(!Pp)continue;for(const k in Pp.p)if(ocFut(k)===s&&Pp.p[k].v>=1e4)top.push({x,p:Pp.p[k]})}}catch(e){erq(e)}top.sort((a,b)=>b.p.v-a.p.v);
  const vc=w?wvc(w,(crowdLS(s),WVC[s]&&WVC[s].v)):null;
  if(!w)no.push('китов Hyperliquid');else out.push(card('🐋 Киты Hyperliquid',w?`L $${fm(w.L)} / S $${fm(w.S)}`:'',w?(vc?row('Киты против толпы',`<span class="${vc.c}">${Math.round(vc.wl)}% денег китов в лонге · ${Math.round(vc.cl)}% аккаунтов Binance — ${vc.t}</span>`):'')+row('Лонги',`$${fm(w.L)} · ${w.nL} кит. · вход ${w.eL?ghP(w.eL):'–'}`)+row('Шорты',`$${fm(w.S)} · ${w.nS} кит. · вход ${w.eS?ghP(w.eS):'–'}`)+row('За час',w.d1?`<span class="${w.d1>0?'up':'dn'}">${w.d1>0?'+':'−'}$${fm(Math.abs(w.d1))}</span>`:'без изменений')+top.slice(0,4).map(o=>row(hx(o.x.n||ocShort(o.x.a)),`<span class="${o.p.sz>0?'up':'dn'}">${o.p.sz>0?'лонг':'шорт'} $${fm(o.p.v)}</span>${o.p.lev?' ×'+o.p.lev:''}${o.p.liq?' · ликв. '+ghP(o.p.liq):''}`)).join(''):emp(OC&&OC.wl&&OC.wl.length?'Киты эту монету сейчас не держат.':'Данные о китах появятся, если открыть вкладку «Ончейн» хотя бы раз.')))}
 // алерты
 {const L=ARC.filter(a=>a.s===s),N=cfg.ciAll?30:7;if(!L.length)no.push('алертов');else AH=`<div class="cic cia"><h4><span class="cit">🔔 Алерты по монете</span><span title="Через 15 минут после алерта: куда ушла цена относительно сигнала">результат через 15 мин</span></h4>${L.slice(0,N).map(a=>{const tx=String(a.txt||'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').replace(/^[^\p{L}\p{N}$]+/u,'').trim(),r=aoRes(a),dt=new Date(a.t),td=dt.toDateString()===new Date(Date.now()).toDateString();return `<div class="ciar" title="${hx(tx)}"><time>${dt.toLocaleString('ru',td?{hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time><b style="color:color-mix(in srgb,${(ARK[a.k]||['','var(--t)'])[1]} 70%,var(--t))">${hx((ARK[a.k]||[a.k])[0])}</b><span>${hx(tx.slice(0,240))}</span><em>${r&&r[3]?pc(r[5]):''}</em></div>`}).join('')}${L.length>7?`<button type="button" class="cib cim" data-ciall="1">${cfg.ciAll?'Свернуть':'Показать ещё '+Math.min(23,L.length-7)}</button>`:''}</div>`}
 // призрак
 {const L=GH.hist.filter(x=>x.s===s),op=GH.pos.filter(x=>x.s===s),w=L.filter(x=>x.r>0).length,sum=L.reduce((a,x)=>a+x.r,0);
  if(!L.length&&!op.length)no.push('сделок призрака');else out.push(card('👻 Призрак на этой монете',L.length?`${nP(L.length,'сделка','сделки','сделок')}`:'',(L.length?row('В плюс',Math.round(w/L.length*100)+'%')+row('Итог',pc(sum)):'')+op.map(x=>`<div class="cr" data-cim="${x.id}"><span>● открыта ${x.dir>0?'лонг':'шорт'}</span><span>${pc(ghR(x,d.p)-.08)}</span></div>`).join('')+L.slice(0,5).map(x=>`<div class="cr" data-cim="${x.id}"><span>${new Date(x.t).toLocaleString('ru',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})} · ${x.dir>0?'лонг':'шорт'} · ${hx(GHK[x.src]||x.src)}</span><span>${pc(x.r)}</span></div>`).join('')+(!L.length&&!op.length?emp('Призрак по этой монете ещё не торговал.'):'')))}
 const html=`<div class="cih"><b>${c}</b><span class="mut">всё, что скринер знает о монете · обновляется само</span><button class="btn" data-ciup="1">⌃ К графику</button></div><div class="citl">${T.join('')}</div>${out.length||AH?`<div class="cig">${out.length?`<div class="cil">${out.join('')}</div>`:''}${AH}</div>`:''}${no.length?`<div class="cie cino">Сейчас по монете нет: ${no.join(', ')}.</div>`:''}<div class="cig2">${ciAlTypes(s)}${ciRbTypes(s)}</div>`;if(C._h!==html){C._h=html;C.innerHTML=html}}
{const W=$('cw');if(W){W.addEventListener('scroll',()=>{const g=$('cigo');if(g)g.style.display=W.scrollTop>40?'none':'';if(W.scrollTop>40&&!W._ci){W._ci=1;ciRender(1)}if(W.scrollTop<=40)W._ci=0},{passive:true});
 W.addEventListener('click',e=>{const t=e.target;if(t.closest('#cigo')){ciRender(1);$('cinfo').scrollIntoView({behavior:'smooth'});return}if(t.closest('[data-ciall]')){cfg.ciAll=!cfg.ciAll;save();$('cinfo')._h='';ciRender(1);return}if(t.closest('[data-ciup]')){W.scrollTo({top:0,behavior:'smooth'});return}const m=t.closest('[data-cim]');if(m){ghML=[...$('cinfo').querySelectorAll('[data-cim]')].map(e=>e.dataset.cim);ghModal(m.dataset.cim)}})}
 setInterval(()=>{if(!document.hidden)ciRender()},2500);let ls='';setInterval(()=>{if(sel!==ls){ls=sel;const W2=$('cw');if(W2&&W2.scrollTop>40)ciRender(1)}},500)}
new MutationObserver(()=>{if(document.body.classList.contains('nochart')){const W=$('cw');if(W)W.scrollTop=0}}).observe(document.body,{attributes:true,attributeFilter:['class']});
function pmShow(v){cfg.pmView=v;$('pmv').hidden=!v;if(v){pmRender(1);pmPoll()}pmLoop();vSync()}
function pmSpark(a,col){if(!a||a.length<2)return'';const mn=Math.min(...a),mx=Math.max(...a),r=mx-mn||1;return`<svg width="70" height="20" viewBox="0 0 70 20"><polyline fill="none" stroke="${col}" stroke-width="1.4" points="${a.map((v,i)=>(i/(a.length-1)*70).toFixed(1)+','+(18-(v-mn)/r*16).toFixed(1)).join(' ')}"/></svg>`}
const pmPc=v=>v==null||!isFinite(v)?'<span class="mut">–</span>':`<span class="${v>=0?'up':'dn'}">${pcS(v,Math.abs(v)<10?1:0)}</span>`;
function pmRender(full){const V=$('pmv');if(!V||!cfg.pmView)return;
 if(full||!V.querySelector('.abh')){const f=cfg.pmF||'all';
  V.innerHTML=`<div class="abh"><div class="abt"><b>🚀 Пампы <sup class="beta">бета</sup></b></div>
  <div class="abhow">Монеты, в которые сейчас заходит объём. Скринер смотрит, <b>как</b> растёт цена (объём к обычному, кто покупает по рынку, открытый интерес, фандинг) и <b>кто</b> покупает: алгоритм одинаковыми заявками, крупный игрок или толпа. <span class="mut">Нажмите на строку — подробности.</span></div>
  <div class="abmodes">${[['all','Все'],['run','🚀 Разгон'],['acc','🧲 Набор'],['sq','💥 Шорт-сквиз'],['dist','⚠ Раздача']].map(([k,n])=>`<button class="${f===k?'on':''}" data-pmf="${k}">${n}</button>`).join('')}</div>
  <div class="abf"><div class="abg"><label>Рост за 15 минут от</label>${abSeg('pmp',[[2,'2%'],[3,'3%'],[5,'5%'],[10,'10%']],pmP())}</div><div class="abg"><label>Оповещение от оценки</label>${abSeg('pmal',[[0,'Выкл'],[60,'60'],[70,'70'],[80,'80']],cfg.pmAl||0)}</div><button class="chip ${cfg.pmTg?'on':''}" data-pmtg="1">✈ в Telegram</button><button class="chip ${cfg.pmCards!==false?'on':''}" data-pmcards="1" title="Карточки или таблица">${cfg.pmCards!==false?'▦ Карточки':'☰ Таблица'}</button><button class="chip ${cfg.pmWho?'on':''}" data-pmwho="1" title="Оповещать, только если видно алгоритм или кита">Только с участником</button><span class="mut" id="pmst" style="font-size:11.5px;margin-left:6px"></span></div></div><div class="abl"></div>`}
 const f=cfg.pmF||'all',L=Object.values(PM).filter(o=>o.st&&(f==='all'||o.st===f)).sort((a,b)=>b.sc-a.sc);
 const st=$('pmst');if(st)st.textContent=pmLast?`обновлено ${Math.round((Date.now()-pmLast)/1000)}с назад · следим за ${nP(Object.keys(PM).length,'монетой','монетами','монетами')}`:'ищу…';
 const B=V.querySelector('.abl');if(B.matches(':active'))return;
 if(!L.length){B.innerHTML=`<div class="emp">${pmLast?'Сейчас пампов не видно. Как только в монету начнёт заходить объём, она появится здесь.':'Смотрю рынок…'}</div>`;return}
 if(cfg.pmCards!==false){B.innerHTML=`<div class="pmcg">${L.map(o=>{const S=PMST[o.st],col=S[2].startsWith('#')?S[2]:'#8d877b',z=PMS[o.s],w=o.where,c=o.s.replace('USDT',''),mt=(n,v)=>`<div class="pmm"><span>${n}</span><b>${v}</b></div>`;
  return `<div class="pmc" style="--k:${col}"><div class="pmch"><span class="pmst">${S[0]}</span><b class="pmcn">${c}</b><span class="pmsc2" style="--w:${o.sc}%">${o.sc}</span></div>
   <div class="pmsp">${pmSpark(o.spark,col).replace('width="70" height="20"','width="100%" height="54" preserveAspectRatio="none"')}<span>${pmPc(o.c15)} <i>· 15м</i></span></div>
   <div class="pmmg">${mt('1ч',pmPc(o.c1))}${mt('4ч',pmPc(o.c4))}${mt('Объём',o.rv!=null?'×'+o.rv.toFixed(1):'–')}${mt('Покупки 15м',o.buy!=null?`<span class="${o.buy>=55?'up':o.buy<45?'dn':''}">${Math.round(o.buy)}%</span>`:'–')}${mt('ОИ 1ч',pmPc(o.oi))}${mt('Фандинг',o.fr!=null?`<span class="${o.fr<0?'dn':''}">${pcS(o.fr*100,3)}</span>`:'–')}</div>
   <div class="pmcl"><span>👤</span><span>${pmWhoTx(o.who,1)}</span></div>    ${mvType(1,o.oi)?`<div class="pmcl"><span style="color:${MVT[mvType(1,o.oi)][2]}">↻</span><span>${mvTx(mvType(1,o.oi),o.oi)} (за 1 час)</span></div>`:''}
   ${w?`<div class="pmcl"><span>🏦</span><span>${o.st==='acc'?'Набирают':'Толкают'} на <b>${PMEX[w.lead]}</b> — ${Math.round(w.share)}% нового объёма${w.first===w.lead?', пошла первой':''}</span></div>`:''}
   ${z?`<div class="pmcl"><span>🚀</span><span>Старт <b>${pmAt(z.t)}</b> от ${+z.p.toPrecision(6)} — с тех пор <b>${pmPc((o.p||(D[o.s]||{}).p||NaN)/z.p*100-100)}</b></span></div>`:''}
   <div class="pmcl mut"><span>ℹ</span><span>${pmDs(o)}. В списке ${abDur(Date.now()-o.t0)}.</span></div>
   <button class="pmgo2" data-pmch="${o.s}">📈 Открыть график${z?' с началом пампа':''}</button></div>`}).join('')}</div>`;return}
 B.innerHTML=`<table class="pmtb"><thead><tr><th>Монета</th><th>Что происходит</th><th>Кто покупает</th><th>Где толкают / набирают</th><th>15м</th><th>1ч</th><th>4ч</th><th>Объём ×</th><th>Покупки</th><th>ОИ 1ч</th><th>Фандинг</th><th>Оценка</th><th>В списке</th></tr></thead><tbody>${L.map(o=>{const S=PMST[o.st],op=pmOpen===o.s;
  return `<tr data-pms="${o.s}" class="${op?'op':''}"><td><button class="pmgo" data-pmch="${o.s}" title="Открыть график — начало пампа будет отмечено">📈</button><b>${o.s.replace('USDT','')}</b> ${pmSpark(o.spark,S[2].startsWith('#')?S[2]:'#888')}</td><td style="color:${S[2]}">${S[0]}</td><td>${pmWhoTx(o.who)}</td><td>${pmWhereTx(o.where)}</td><td>${pmPc(o.c15)}</td><td>${pmPc(o.c1)}</td><td>${pmPc(o.c4)}</td><td>${o.rv!=null?'×'+o.rv.toFixed(1):'–'}</td><td class="${(o.buy??50)>=55?'up':(o.buy??50)<45?'dn':''}">${o.buy!=null?Math.round(o.buy)+'%':'–'}</td><td>${pmPc(o.oi)}</td><td class="${(o.fr??0)<0?'dn':''}">${o.fr!=null?pcS(o.fr*100,3):'–'}</td><td><span class="pmsc" style="--w:${o.sc}%">${o.sc}</span></td><td class="mut">${abDur(Date.now()-o.t0)}</td></tr>`+
  (op?`<tr class="pmd"><td colspan="13"><b>${S[0]}:</b> ${pmDs(o)}.<br>${o.where?pmWhereTx(o.where,1,o.st)+'<br>':''}${pmWhoTx(o.who,1)}.${o.who?` Дельта покупок/продаж в последних сделках: <b class="${o.who.delta>=0?'up':'dn'}">${pcS(o.who.delta,0)}</b> за ${rbDur(o.who.span*1e3)}.`:''}<br>Объём за 15 минут $${fm(o.v15||0)} — ${pmRv(o.rv||0)}. Свечей вверх за час: ${Math.round((o.smooth||0)*12)} из 12${o.fromHi>0.3?`, сейчас ${o.fromHi.toFixed(1)}% ниже хая часа`:', цена у хая часа'}.${o.oiUsd?` Открытый интерес $${fm(o.oiUsd)}${d0(o)}.`:''}${PMS[o.s]?`<br>Начало пампа: <b>${pmAt(PMS[o.s].t)}</b> от цены ${+PMS[o.s].p.toPrecision(6)} — с тех пор <b>${pmPc((o.p||(D[o.s]||{}).p||NaN)/PMS[o.s].p*100-100)}</b>.`:''}<br><button class="btn pmbig" data-pmch="${o.s}">📈 Открыть график${PMS[o.s]?' с началом пампа':''}</button></td></tr>`:'')}).join('')}</tbody></table>`}
const d0=o=>{const d=D[o.s];return d&&d.vol&&o.oiUsd/d.vol>.5?' — <b class="dn">большой относительно оборота, памп держится на плечах и может резко сложиться</b>':''};

$('pmv').addEventListener('click',e=>{const t=e.target,x=t.closest('[data-pmf],[data-pmp],[data-pmal],[data-pmtg],[data-pmwho],[data-pmch],[data-pmcards]');
 if(x){const k=x.dataset;if(k.pmch){pmGo(k.pmch);return}if(k.pmf)cfg.pmF=k.pmf;else if(k.pmp){cfg.pmP=+k.pmp;Object.values(PM).forEach(o=>{const d=D[o.s];if(d&&o.rv!=null)pmClass(o,d)})}else if(k.pmal!=null){cfg.pmAl=+k.pmal;pmLoop()}else if(k.pmtg)cfg.pmTg=!cfg.pmTg;else if(k.pmwho)cfg.pmWho=!cfg.pmWho;else if(k.pmcards)cfg.pmCards=cfg.pmCards===false;save();pmRender(1);return}
 const tr=t.closest('[data-pms]');if(tr){pmOpen=pmOpen===tr.dataset.pms?'':tr.dataset.pms;pmRender()}});
setInterval(()=>{if(cfg.pmView&&!document.hidden){const st=$('pmst');if(st&&pmLast)st.textContent=`обновлено ${Math.round((Date.now()-pmLast)/1000)}с назад · следим за ${nP(Object.keys(PM).length,'монетой','монетами','монетами')}`}},1000);
// редизайн «Лента сигналов»: один раз добавляем вкладку «Лента», открываем её и включаем стиль «Лента» (вернуть: Настройки → Стиль интерфейса)
if(Array.isArray(cfg.tabs)&&cfg.tabs.includes('ruff'))cfg.tabs=cfg.tabs.filter(x=>x!=='ruff');if(cfg.ruView){cfg.ruView=false;cfg.lsMode='ruff'}   // ерши — только в списке справа, отдельной вкладки нет
if(!cfg.sgMig){cfg.sgMig=1;if(Array.isArray(cfg.cols)&&!cfg.cols.includes('spk'))cfg.cols.unshift('spk');if(cfg.tabs&&!cfg.tabs.includes('sig'))cfg.tabs.unshift('sig');cfg.sgView=!cfg.clean0;try{cfg.skin='feed';cfg.col=Object.assign({},COL0,SK.feed[2]||PRE['Графит и золото']);if(FF[SK.feed[3]])cfg.ff=SK.feed[3]}catch(e){erq(e)}setTimeout(()=>{try{if(cfg.skin==='feed')skinSet('feed')}catch(e){erq(e)}},300);try{save()}catch(e){erq(e)}}
if(cfg.sgView)setTimeout(()=>{if(cfg.sgView)setView('sig')},60);
if(cfg.pmView){setTimeout(()=>{if(cfg.pmView)pmShow(true)},60);setTimeout(()=>{if(cfg.pmView)pmPoll()},1600)}else if(cfg.pmAl||cfg.gtOn!==false)setTimeout(pmLoop,6000);
if(!cfg.pmTab){cfg.pmTab=1;if(cfg.tabs&&!cfg.tabs.includes('pump'))cfg.tabs.splice(Math.max(0,cfg.tabs.indexOf('arb')+1),0,'pump')}

// ===== сохранение пампов, роботов и крупных сделок между перезагрузками
function keepSave(){try{const n=Date.now(),bt={};
 Object.entries(BT).map(([s,a])=>[s,a]).filter(([s,a])=>a.length&&n-a[a.length-1].t<24*3600e3).sort((x,y)=>y[1][y[1].length-1].t-x[1][x[1].length-1].t).slice(0,60).forEach(([s,a])=>bt[s]=a.slice(-150).filter(x=>n-x.t<24*3600e3).map(x=>[x.t,x.side==='BUY'?1:0,+(+x.p).toPrecision(7),Math.round(x.usd)]));
 const rb=[];for(const [k,x] of RB)if(n-x.last<15*6e4)rb.push([k,x]);rb.sort((a,b)=>b[1].last-a[1].last);
 const rbo=rb.slice(0,250).map(([k,x])=>{const o={};for(const f in x){const v=x[f];if(v==null||typeof v!=='object')o[f]=v}o.tr=(x.tr||[]).slice(-20);return [k,o]});
 const pm=Object.values(PM).filter(o=>n-o.seen<30*6e4).map(o=>Object.assign({},o,{spark:(o.spark||[]).slice(-36)}));
 localStorage.setItem('keep',JSON.stringify({t:n,bt,rb:rbo,pm,al:PMAL,ra:rbAlT,mg:MGAL,mh:MGH,hot:Object.values(D).filter(d=>d.hot>n).map(d=>[d.s,d.hot,d.hdir,d.hlv])}))}catch(e){try{localStorage.removeItem('keep')}catch(_){erq(_)}}}
(function keepLoad(){try{const K=lsGet('keep',{bt:{},rb:[],pm:[],al:{},ra:{}});const n=Date.now();
 for(const s in K.bt||{}){const a=K.bt[s].filter(x=>n-x[0]<24*3600e3).map(x=>({t:x[0],side:x[1]?'BUY':'SELL',p:x[2],usd:x[3]}));if(a.length)BT[s]=a.concat(BT[s]||[]).slice(-400)}
 (K.rb||[]).forEach(([k,x])=>{if(n-x.last<15*6e4&&!RB.has(k))RB.set(k,x)});
 (K.pm||[]).forEach(o=>{if(n-o.seen<30*6e4&&!PM[o.s])PM[o.s]=o});
 Object.assign(PMAL,K.al||{});Object.assign(rbAlT,K.ra||{});Object.assign(MGAL,K.mg||{});for(const s in K.mh||{})if(Array.isArray(K.mh[s]))MGH[s]=K.mh[s];(K.hot||[]).forEach(([s,hot,hdir,hlv])=>{if(hot>n)HOT0[s]={hot,hdir,hlv}});
 if(typeof rbVer!=='undefined')rbVer++;btDirty=1;setTimeout(()=>{try{marks();btRender();if(cfg.pmView)pmRender();if(cfg.rbView)rbRender()}catch(e){erq(e)}},2500)}catch(e){erq(e)}})();
setInterval(()=>{if(window.requestIdleCallback)requestIdleCallback(keepSave,{timeout:8000});else keepSave()},30000);addEventListener('pagehide',keepSave);addEventListener('beforeunload',keepSave);
// ===== виджет «Лонги» на графике монеты, которая пампится
const LSW={s:'',t:0,d:null,busy:0};let lsHide={};
function lsActive(s){return !!(s&&((typeof PMS!=='undefined'&&PMS[s])||(PM[s]&&PM[s].st&&PM[s].st!=='watch')))}
// Всё считаем в МОНЕТАХ, а в доллары переводим по средней цене шага. В долларах открытый интерес меняется и от одной только цены:
// цена выросла — и казалось, что «набирают лонги», упала — что «закрывают», хотя позиций не прибавилось и не убавилось.
function lsCalc(H,P,A,K,z,live){const oi=(H||[]).map(x=>({t:+x.timestamp,q:+x.sumOpenInterest})).filter(x=>x.q>0).sort((a,b)=>a.t-b.t);if(oi.length<2)return null;
 const km=new Map((Array.isArray(K)?K:[]).map(x=>[+x[0],x])),cl=t=>{const x=km.get(t-3e5);return x?+x[4]:null},end=oi[oi.length-1];
 if(live&&live.q>0&&live.p>0&&live.t-end.t>3e4&&live.t-end.t<18e5)oi.push({t:live.t,q:live.q,p:live.p});   // Binance публикует ОИ раз в 5 минут — последний шаг дополняем тем, что есть прямо сейчас
 const pl=(live&&live.p)||(km.size?+[...km.values()].pop()[4]:0),steps=[];
 for(let i=1;i<oi.length;i++){const a=oi[i-1],b=oi[i],x=km.get(b.t-3e5),p0=cl(a.t),p1=b.p||cl(b.t),dq=b.q-a.q;let up=null;
  if(p0!=null&&p1!=null)up=p1!==p0?p1>p0:x&&+x[5]>0&&isFinite(+x[9])?+x[9]*2>=+x[5]:null;   // цена не изменилась — решает, кого по рынку было больше: покупателей или продавцов
  steps.push({t:b.t,t0:a.t,p0,p1,dv:dq*(p0!=null&&p1!=null?(p0+p1)/2:p1||p0||pl),k:!dq||up==null?'':dq>0?(up?'lo':'so'):up?'sc':'lc'})}
 const last=oi[oi.length-1],sums=L=>{const r={lo:0,lc:0,so:0,sc:0};for(const x of L)if(x.k)r[x.k]+=Math.abs(x.dv);return r},la=X=>Array.isArray(X)&&X.length&&+X[X.length-1].longAccount>0?+X[X.length-1].longAccount:null;
 const st=z&&z.t>steps[0].t0?z:null,h=Math.round((last.t-oi[0].t)/36e5);
 return {oi:last.q*pl,ch:(last.q/oi[0].q-1)*100,h,L:la(P),L0:P&&P.length&&+P[0].longAccount>0?+P[0].longAccount:null,acc:la(A),all:steps,steps:steps.slice(-24),
  m15:sums(steps.filter(x=>x.t0>=last.t-17*6e4)),sum:sums(st?steps.filter(x=>x.t>st.t):z?steps:steps.slice(-24)),per:st?'С начала пампа':z?`За ${h} ч`:'За 2 часа'}}
// что происходит последние 15 минут: сторона, у которой позиций прибавилось или убавилось сильнее всего (меньше 0.3% от ОИ — считаем, что ничего)
function lsLead(d){const l=d.m15.lo-d.m15.lc,s=d.m15.so-d.m15.sc,a=Math.abs(l),b=Math.abs(s),mn=d.oi*.003;if(Math.max(a,b)<mn)return {k:'',v:0};
 if(l*s>0&&Math.min(a,b)>=Math.max(a,b)*.7)return {k:l>0?'bo':'bc',v:l+s};return a>=b?{k:l>0?'lo':'lc',v:l}:{k:s>0?'so':'sc',v:s}}
async function lsLoad(){const s=sel;if(!lsActive(s)||lsHide[s]||cfg.lsW===false||LSW.busy)return lsDraw();if(window.bnBan&&bnBan()||window.bnBusy&&bnBusy())return;
 if(LSW.s===s&&Date.now()-LSW.t<25000)return lsDraw();LSW.busy=1;try{const fd=`${F}/futures/data/`,q=`?symbol=${s}&period=5m&limit=`;
  const [H,P,A,K,O]=await Promise.all([j(fd+'openInterestHist'+q+288),j(fd+'topLongShortPositionRatio'+q+288).catch(()=>[]),j(fd+'globalLongShortAccountRatio'+q+2).catch(()=>[]),j(`${F}/fapi/v1/klines?symbol=${s}&interval=5m&limit=290`).catch(()=>[]),j(`${F}/fapi/v1/openInterest?symbol=${s}`).catch(()=>null)]);
  if(!Array.isArray(H)||H.length<2)return;
  // ОИ «сейчас» берём, только если он с той же биржи, что и история (запасной источник — Bybit, там свои числа)
  const same=O&&(O.time!=null)===(H[0].sumOpenInterestValue!=null),d=lsCalc(H,P,A,K,PMS[s],same&&D[s]?{t:Date.now(),q:+O.openInterest,p:D[s].p}:null);
  if(d){d.s=s;LSW.d=d;LSW.s=s;LSW.t=Date.now()}}catch(e){erq(e)}finally{LSW.busy=0}lsDraw()}
let LSQ=[];const LSWHO={};
// кто открывал/закрывал: сделки за этот промежуток (тейкеры нужной стороны)
function lsWhoSide(T,buy){const S=T.filter(x=>buy?!x.m:x.m),nv=x=>+x.p*+x.q,v=S.reduce((a,x)=>a+nv(x),0),all=T.reduce((a,x)=>a+nv(x),0);const r={n:S.length,v,all,avg:S.length?v/S.length:0,kind:'crowd'};if(v<=0)return r;
 const G={};for(const x of S){const k=(+x.q).toPrecision(3);(G[k]||(G[k]={n:0,v:0})).n++;G[k].v+=nv(x)}let top=null;for(const k in G){const g=G[k];if(g.n>=6&&(!top||g.v>top.v))top=g}
 const sz=S.map(nv).sort((a,b)=>b-a),k=Math.max(1,Math.ceil(sz.length*.03)),big=sz.slice(0,k).reduce((a,x)=>a+x,0);r.big={n:k,share:big/v*100,min:sz[k-1],max:sz[0]};
 if(top&&top.v/v>=.2){r.kind='algo';r.algo={n:top.n,usd:top.v/top.n,share:top.v/v*100}}else if(sz[0]/v>=.25||(r.big.share>=45&&sz.length>=20))r.kind='whale';return r}
async function lsWho(s,t0,t1,buy){const key=s+'|'+t0+'|'+t1+'|'+buy;if(LSWHO[key])return LSWHO[key];if(window.bnBan&&bnBan())return null;
 const T=await j(`${F}/fapi/v1/aggTrades?symbol=${s}&startTime=${t0}&endTime=${t1-1}&limit=1000`);if(!Array.isArray(T)||!T.length)return null;const r=lsWhoSide(T,buy);r.cut=T.length>=1000;LSWHO[key]=r;return r}
const lsM=n=>n>=1e7?fm(n):n>=1e6?(n/1e6).toFixed(1)+'M':fm(n);
const LSN={lo:['Открыли лонги','#2ebd85',1],lc:['Закрыли лонги','#f6465d',0],so:['Открыли шорты','#a78bfa',0],sc:['Закрыли шорты','#f0b90b',1]};
let lsTipT=0,lsTipK='';
function lsTipShow(e){const C=$('lsc'),tip=$('lstip');if(!C||C.hidden){tip.hidden=true;return}const r=C.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
 const q=y>=0&&y<=r.height+2?LSQ.find(b=>x>=b.x0&&x<=b.x1):null;if(!q){tip.hidden=true;lsTipK='';return}
 const st=q.st,t0=Math.min(...st.map(z=>z.t0)),t1=Math.max(...st.map(z=>z.t)),key=t0+'|'+t1;tip.style.left=(e.clientX+340>innerWidth?e.clientX-324:e.clientX+14)+'px';tip.style.top=(e.clientY+16)+'px';tip.hidden=false;if(lsTipK===key)return;lsTipK=key;
 const tm=t=>new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}),agg={};st.forEach(z=>{if(z.k)agg[z.k]=(agg[z.k]||0)+Math.abs(z.dv)});
 const main=Object.keys(agg).sort((a,b)=>agg[b]-agg[a])[0],p0=st[0].p0,p1=st[st.length-1].p1,pc=p0&&p1?(p1/p0-1)*100:null,dv=st.reduce((a,z)=>a+z.dv,0);
 const head=`<div class="lth">${tm(t0)}–${tm(t1)}${pc!=null?` · цена <b class="${pc>=0?'up':'dn'}">${pcS(pc,2)}</b>`:''}</div>`+Object.keys(agg).sort((a,b)=>agg[b]-agg[a]).map(k=>`<div class="ltr"><i style="background:${LSN[k][1]}"></i>${LSN[k][0]}<b>≈ $${lsM(agg[k])}</b></div>`).join('')+`<div class="ltm">Открытый интерес ${dv>=0?'+':'−'}$${lsM(Math.abs(dv))}</div>`;
 tip.innerHTML=head+`<div class="ltw">Кто: смотрю сделки…</div>`;clearTimeout(lsTipT);
 lsTipT=setTimeout(async()=>{if(!main)return;const buy=LSN[main][2];let w=null;try{w=await lsWho(sel,t0,t1,buy)}catch(e){erq(e)}if(lsTipK!==key)return;const sd=buy?'покупок':'продаж';
  const txt=!w?'Кто: не удалось загрузить сделки':w.kind==='algo'?`🤖 <b>Один участник (алгоритм)</b>: одинаковые ${buy?'покупки':'продажи'} по ~$${fm(w.algo.usd)} × ${w.algo.n} — ${Math.round(w.algo.share)}% всех ${sd}`
   :w.kind==='whale'?`🐋 <b>Крупный игрок</b>: на крупнейшие сделки (${w.big.n} шт.) пришлось ${Math.round(w.big.share)}% ${sd}, самая большая — $${fm(w.big.max)}`
   :`👥 <b>Толпа</b>: ${w.n} ${sd} по рынку, в среднем $${fm(w.avg)}, крупного участника не видно`;
  const el=tip.querySelector('.ltw');if(el)el.innerHTML=txt+(w&&w.cut?'<div class="mut">по первым 1000 сделкам промежутка</div>':'')},250)}
addEventListener('mousemove',e=>{if(!LSQ.length)return;const c=$('lsc');if(!c||c.hidden)return;const r=c.getBoundingClientRect();if(e.clientY>r.bottom+40||e.clientY<r.top-10){if(!$('lstip').hidden)$('lstip').hidden=true;lsTipK='';return}lsTipShow(e)},{passive:true});
function lsStrip(){let C=$('lsc');const d=LSW.d,s=sel,on=d&&d.s===s&&d.all&&!$('lsw').hidden&&cfg.lsStrip!==false;
 if(!C){if(!on)return;C=document.createElement('canvas');C.id='lsc';$('chart').appendChild(C);try{chart.timeScale().subscribeVisibleLogicalRangeChange(()=>requestAnimationFrame(lsStrip))}catch(e){erq(e)}}
 C.hidden=!on;if(!on)return;let ts;try{ts=chart.timeScale()}catch(e){return}const W=ts.width(),H=36,dpr=devicePixelRatio||1;if(C.width!==Math.round(W*dpr)){C.width=Math.round(W*dpr);C.height=H*dpr;C.style.width=W+'px';C.style.height=H+'px'}
 const g=C.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);const COL={lo:'#2ebd85',lc:'#f6465d',so:'#a78bfa',sc:'#f0b90b'},TX={lo:'Л+',lc:'Л−',so:'Ш+',sc:'Ш−'};
 const step=TSEC[tf]*1000,B=new Map();for(const x of d.all){if(!x.k)continue;if(step>=3e5){const b=bk(x.t0);const v=B.get(b)||{st:[]};v[x.k]=(v[x.k]||0)+Math.abs(x.dv);v.st.push(x);B.set(b,v)}}
 const sp=(()=>{try{const r=ts.getVisibleLogicalRange();return r?W/Math.max(1,r.to-r.from):6}catch(e){return 6}})(),all=d.all.filter(x=>x.k);const mx=Math.max(...all.map(x=>Math.abs(x.dv)),1);
 const Q=[],box=(x0,x1,k,v,st)=>{if(x1<-20||x0>W+20)return;Q.push([x0,x1,k,v,st])},flush=()=>{const vm=Math.max(...Q.map(q=>q[3]),1);LSQ=[];for(const [x0,x1,k,v,st] of Q){const w=Math.max(2,x1-x0-1),bh=Math.max(3,Math.round(v/vm*30)),y=H-2-bh;LSQ.push({x0,x1,st});g.globalAlpha=.9;g.fillStyle=COL[k];g.beginPath();g.roundRect?g.roundRect(x0+.5,y,w,bh,2):g.rect(x0+.5,y,w,bh);g.fill();g.globalAlpha=1;if(w>=18&&bh>=12){g.fillStyle='#0b0b0b';g.font='bold 9px system-ui';g.textAlign='center';g.fillText(TX[k],x0+.5+w/2,y+bh/2+3)}}};
 if(step>=3e5){for(const [b,v] of B){const k=Object.keys(v).filter(z=>z!=='st').sort((p,q)=>v[q]-v[p])[0],x=ts.timeToCoordinate(b);if(x==null)continue;box(x-sp/2,x+sp/2,k,v[k],v.st)}}
 else for(const x of all){const a=ts.timeToCoordinate(bk(x.t0)),b=ts.timeToCoordinate(bk(x.t-1));if(a==null||b==null)continue;box(a-sp/2,b+sp/2,x.k,Math.abs(x.dv),[x])}flush()}
// виджет «Лонги/Шорты» можно перетаскивать за заголовок (позиция запоминается), двойной клик по заголовку — на место

