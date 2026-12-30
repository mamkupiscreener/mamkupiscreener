// ===== ПРИЗРАК: невидимый трейдер торгует на бумаге по сигналам скринера и сам ведёт сделку
let GH=lsGet('ghost',{pos:[],hist:[]});for(const k of ['pos','hist'])GH[k]=GH[k].filter(x=>x&&x.s);
// запись в память браузера с защитой от переполнения (лимит ~5 МБ на сайт): если не влезло — урезаем старое и пробуем снова, а не теряем всё молча
// shrink(i) урезает и возвращает false, когда резать больше нечего: после каждой урезки пробуем записать ещё раз, в том числе после последней
function lsPut(key,obj,shrink){for(let i=0;i<20;i++){try{localStorage.setItem(key,JSON.stringify(obj));return true}catch(e){if(!shrink||!shrink(i))break}}
 if(!lsPut.w){lsPut.w=1;try{toast('⚠ Память браузера переполнена — часть старой истории призраков не сохранилась. Освободить: «Архив» → «Очистить» или уберите фон графика в «Оформлении».')}catch(e){erq(e)}}return false}
const ghSave=()=>{GH.hist=GH.hist.slice(0,3000);if(GH.ah)for(let i=200;i<GH.ah.length;i++)delete GH.ah[i].ev;for(let i=300;i<GH.hist.length;i++)delete GH.hist[i].ev;
 lsPut('ghost',GH,i=>{const n=[2000,1200,700,400,200,100,50][i];if(!n)return false;GH.hist=GH.hist.slice(0,n);if(GH.ah)GH.ah=GH.ah.slice(0,Math.min(GH.ah.length,n));for(let j=n>150?100:20;j<GH.hist.length;j++)delete GH.hist[j].ev;if(n<150&&GH.ah)for(let j=20;j<GH.ah.length;j++)delete GH.ah[j].ev;return true})};
const GHK={imp:'Импульсы',rb:'Роботы',pm:'Пампы',dos:'Досье'};
const ghTM=()=>cfg.ghTM??15,ghSZ=()=>cfg.ghSZ??1000,ghSmart=()=>cfg.ghMode!=='fix',ghTP=()=>cfg.ghTP??1,ghSL=()=>cfg.ghSL??.7;
let ghSel='';
// волатильность монеты: средний размах 5-минутки в %, отсюда стоп
function ghVol(d){if(d.natr>0&&isFinite(d.natr))return d.natr;const H=d.h||[];if(H.length>10){let s=0,n=0;for(let i=1;i<H.length;i++){s+=Math.abs(H[i][1]/H[i-1][1]-1);n++}return Math.max(.15,s/n*100*Math.sqrt(75)*1.3)}return .6}
const ghT=t=>new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
// час и минута, а если сделка не сегодняшняя — ещё и дата: «14:20» позавчерашней сделки читалось как сегодняшнее
const ghTd=t=>{const d=new Date(t);return (d.toDateString()===new Date(Date.now()).toDateString()?'':d.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit'})+' ')+ghT(t).slice(0,5)};
const ghP=v=>+(+v).toPrecision(6);
// объём по статистике: какие сигналы у призрака реально зарабатывают
const GHAN=(src,dir)=>(GHK[src]||src)+(dir>0?' · лонг':' · шорт');
// ===== обучение призрака =====
let GHL=lsGet('ghL',{cnt:{},skip:[]});
const ghLSave=()=>{try{localStorage.setItem('ghL',JSON.stringify(GHL))}catch(e){erq(e)}};
const GHSS=[[0,7,'Азия'],[7,13,'Европа'],[13,21,'США'],[21,24,'ночь']];
function ghSess(t){const h=new Date(t).getUTCHours();return GHSS.find(x=>h>=x[0]&&h<x[1])[2]}
function ghSt(L){const w=L.filter(x=>x.r>0),gw=w.reduce((a,x)=>a+x.r,0),gl=-L.filter(x=>x.r<=0).reduce((a,x)=>a+x.r,0);return {n:L.length,pf:gl?gw/gl:(gw>0?9:0),avg:L.length?(gw-gl)/L.length:0,wr:L.length?w.length/L.length*100:0}}
// 1) фильтр: сигнал стабильно в минусе — не брать (отдельно по сессиям: Азия / Европа / США / ночь)
function ghBlock(src,dir,t){if(cfg.ghLearn===false||!ghSmart())return {block:false};t=t||Date.now();const from=t-30*864e5,L=GH.hist.filter(x=>x.t1>=from&&x.src===src&&x.dir===dir),ss=ghSess(t),L2=L.filter(x=>ghSess(x.t)===ss);
 const a=ghSt(L),b=ghSt(L2),nm=GHAN(src,dir);
 if(b.n>=12&&b.pf<.8&&b.avg<0)return {block:true,key:src+dir+ss,txt:`«${nm}» в сессию «${ss}» сливает: ${nP(b.n,'сделка','сделки','сделок')}, профит-фактор ${b.pf.toFixed(2)}, в среднем ${pcS(b.avg,2)}`};
 if(a.n>=15&&a.pf<.75&&a.avg<0)return {block:true,key:src+dir,txt:`«${nm}» сливает: ${nP(a.n,'сделка','сделки','сделок')} за 30 дней, профит-фактор ${a.pf.toFixed(2)}, в среднем ${pcS(a.avg,2)}`};
 return {block:false}}
// 2) подбор стопа и тейка: по каждой прошлой сделке знаем, куда цена ходила максимум «за» (pk) и «против» (mn) —
// прогоняем сетку вариантов и берём лучший, но только если он сдал экзамен: подобранное на одной половине сделок обязано сработать на другой
// (на чистом шуме «улучшение» раньше находилось в 35–76% случаев, с экзаменом — в 8–14%). Если цена задела и стоп, и тейк — считаем, что сначала стоп (осторожно)
const GHTC={};function ghTune(src,dir){if(cfg.ghLearn===false||!ghSmart())return null;const key=src+dir,c=GHTC[key];if(c&&Date.now()-c.t<10*6e4)return c.v;
 const L=GH.hist.filter(x=>x.t1>=Date.now()-30*864e5&&x.src===src&&x.dir===dir&&x.pk!=null&&x.mn!=null&&x.sl>0).slice(0,150);let v=null;
 if(L.length>=20){const one=(x,b)=>{const s=x.sl*b.slK,tk=s*b.tpR,mae=-x.mn,mfe=x.pk;return (mae>=s?-s:mfe>=tk?tk:Math.max(-s,Math.min(tk,x.r+.08)))-.08},pick=M=>{let q=null;for(const slK of [.7,.85,1,1.2,1.4])for(const tpR of [1,1.3,1.6,2,2.5,3]){const b={slK,tpR},e=M.reduce((a,x)=>a+one(x,b),0)/M.length;if(!q||e>q.e)q={slK,tpR,e}}return q};
  const e0=L.reduce((a,x)=>a+x.r,0)/L.length;const A=L.filter((_,i)=>i%2),B=L.filter((_,i)=>!(i%2)),a=pick(A),b=pick(B),G=[...B.map(x=>one(x,a)-x.r),...A.map(x=>one(x,b)-x.r)],m=G.reduce((q,z)=>q+z,0)/G.length,se=Math.sqrt(G.reduce((q,z)=>q+(z-m)**2,0)/(G.length-1)/G.length);
  /* показываем результат экзамена, а не подгонки */if(m>Math.max(.03,1.6*se))v=Object.assign(pick(L),{e:e0+m,e0,n:L.length})}
 GHTC[key]={t:Date.now(),v};return v}
// что призрак выучил — для вкладки
function ghLearnHTML(){if(cfg.ghLearn===false)return '<div class="ghnote">🎓 Обучение выключено.</div>';const rows=[];
 for(const src of Object.keys(GHK))for(const dir of [1,-1]){const nm=GHAN(src,dir),tu=ghTune(src,dir),bAll=ghBlock(src,dir),bs=GHSS.map(s=>({s:s[2],b:ghBlock(src,dir,Date.UTC(2026,0,1,s[0]+1))})).filter(o=>o.b.block&&o.b.key!==bAll.key);
  if(tu||bAll.block||bs.length)rows.push(`<div class="ghlr"><b>${hx(nm)}</b>${bAll.block?` · <span class="dn">⛔ не беру: ${hx(bAll.txt)}</span>`:''}${bs.map(o=>` · <span class="dn">⛔ не беру в «${o.s}»</span>`).join('')}${tu?` · <span class="up">🎯 стоп ×${tu.slK}, тейк 1:${tu.tpR}</span> <span class="mut">(${pcS(tu.e,2)} на сделку вместо ${pcS(tu.e0,2)}, по ${tu.n} сделкам)</span>`:''}</div>`)}
 const sk=GHL.skip.filter(x=>Date.now()-x.t<864e5);
 return `<div class="ghnote"><b>🎓 Чему научился призрак</b> (обновляется сам, по сделкам за 30 дней)<br>${rows.length?rows.join(''):'<span class="mut">Пока нечему: по каждому сигналу нужно от 12–20 закрытых сделок. Призрак торгует по стандартным правилам и копит статистику.</span>'}${sk.length?`<div class="mut" style="margin-top:6px">За сутки пропустил ${nP(sk.length,'сигнал','сигнала','сигналов')} как слабые (каждый 4-й берёт разведкой на ¼ объёма). Последний: ${hx(sk[0].s.replace('USDT',''))} — ${hx(sk[0].txt)}</div>`:''}</div>`}
function ghAdapt(src,dir,s){if(cfg.ghAdapt===false||!ghSmart())return {k:1,txt:''};const from=Date.now()-30*864e5,L=GH.hist.filter(x=>x.t1>=from&&x.src===src&&x.dir===dir).slice(0,60);
 let k=1,txt='';if(L.length>=5){const w=L.filter(x=>x.r>0),gw=w.reduce((a,x)=>a+x.r,0),gl=-L.filter(x=>x.r<=0).reduce((a,x)=>a+x.r,0),pf=gl?gw/gl:9,avg=(gw-gl)/L.length,wr=w.length/L.length*100,sure=Math.min(1,L.length/15);
  const t=pf>=2&&avg>0?1.6:pf>=1.4&&avg>0?1.35:pf>=1.1?1.15:pf>=.9?1:pf>=.6?.7:.45;k=1+(t-1)*sure;
  txt=`Статистика «${GHAN(src,dir)}» за 30 дней: ${nP(L.length,'сделка','сделки','сделок')}, в плюс ${Math.round(wr)}%, профит-фактор ${gl?pf.toFixed(2):'∞'}, в среднем ${pcS(avg,2)} → объём ×${k.toFixed(2)}`}
 else txt=`По «${GHAN(src,dir)}» пока мало сделок (${L.length} из 5) — объём по статистике не меняю`;
 const C=GH.hist.filter(x=>x.s===s).slice(0,3);if(C.length===3&&C.every(x=>x.r<=0)&&Date.now()-C[0].t1<6*36e5){k*=.6;txt+=`; на ${s.replace('USDT','')} 3 убытка подряд → ещё ×0.6`}
 return {k:Math.max(.3,Math.min(1.8,k)),txt}}
function ghOpen(src,s,dir,why,conf,ex){if(cfg.ghOff)return;try{gtOpen(src,s,dir,why,conf)}catch(e){erq(e)}const d=D[s];if(!d||!d.p)return;{const k=gtKey(src,dir,s),o=GTA.B[k];if(cfg.gtFlt!==false&&o&&o.n>=40&&o.s/o.n<=-.05&&GTF[k]%5!==0)return}const now=Date.now();if(GH.pos.some(p=>p.s===s&&p.src===src))return;if(GH.pos.length>=30)return;
 conf=Math.max(5,Math.min(99,Math.round(conf??55)));
 // обучение: сигнал, который стабильно сливает (в целом или в эту сессию), не берём — только каждый 4-й как разведку малым объёмом
 const bl=ghBlock(src,dir);let scout=0;if(bl.block){const K=GHL.cnt[bl.key]=(GHL.cnt[bl.key]||0)+1;if(K%4!==1){GHL.skip.unshift({t:now,s,src,dir,why:String(why||'').slice(0,80),txt:bl.txt});GHL.skip.length=Math.min(GHL.skip.length,80);ghLSave();if(cfg.ghView)ghRender();return}scout=1}
 const k0=conf>=85?2:conf>=70?1.5:conf>=50?1:.5,ad=ghAdapt(src,dir,s),k=k0*ad.k*(scout?.25:1),sz=Math.max(1,Math.round(ghSZ()*k));
 let sl,tp,note;if(ghSmart()){const v=ghVol(d);sl=Math.max(.25,Math.min(3,v*1.2));let rr=Math.max(1.2,Math.min(2.6,1.4+(conf-50)/40));const tu=ghTune(src,dir);if(tu){sl=Math.max(.2,Math.min(4,sl*tu.slK));rr=tu.tpR}tp=sl*rr;note=`волатильность ${v.toFixed(2)}% на 5м → стоп ${sl.toFixed(2)}%, тейк ${tp.toFixed(2)}% (риск/прибыль 1:${rr.toFixed(1)})${tu?`. Стоп и тейк подобраны по ${tu.n} прошлым сделкам «${GHAN(src,dir)}»: стоп ×${tu.slK}, тейк 1:${tu.tpR} — так было бы ${pcS(tu.e,2)} на сделку вместо ${pcS(tu.e0,2)}`:''}`;if(scout)note+=`. ⚠ Разведка: ${bl.txt} — вхожу на четверть объёма, чтобы проверить, не начал ли сигнал работать`}else{sl=ghSL();tp=ghTP();note=`фиксированные стоп ${sl}% и тейк ${tp}%`}
 const p={id:String(now)+Math.floor(Math.random()*1e4),src,s,dir,p0:d.p,t:now,why:String(why||'').slice(0,100),conf,sz,sc:scout,ka:+ad.k.toFixed(2),sl,tp,stop:-sl,pk:0,pkT:now,tm:ghTM(),ev:[],m:{n:d.natr,v:d.vol,c:d.ch},rid:ex&&ex.rid||''};
 p.ev.push({t:now,p:d.p,k:'in',st:-sl,tk:tp,x:`Вход ${dir>0?'в лонг':'в шорт'} по ${ghP(d.p)}: ${p.why}. Уверенность ${conf}% → ×${k0}${ad.txt?`. ${ad.txt}`:''}. Итого объём $${sz}${Math.abs(k-1)>.01?` (×${k.toFixed(2)} от базового)`:''}. ${note[0].toUpperCase()+note.slice(1)}.`});
 GH.pos.push(p);ghSave();if(cfg.ghView)ghRender()}
// результат позиции с учётом уже закрытых частей: rl — зафиксировано (в % от всей позиции), rem — сколько ещё открыто (доля 0..1)
function ghR(p,px){return (p.rl||0)+(p.rem??1)*(px/p.p0-1)*100*p.dir}
function ghPart(p,d,frac,txt){const rem=p.rem??1,cl=Math.min(frac,rem);if(cl<=.001)return 0;const r=(d.p/p.p0-1)*100*p.dir;p.rl=(p.rl||0)+cl*r;p.rem=+(rem-cl).toFixed(4);p.pt=(p.pt||0)+1;
 p.ev.push({t:ghNow(),p:d.p,k:'part',fr:cl,x:`Частичное закрытие ${Math.round(cl*100)}% позиции по ${ghP(d.p)} (${pcS(r,2)}): ${txt}. В позиции осталось ${Math.round(p.rem*100)}% ($${Math.round(p.sz*p.rem)}).`});
 if(p.rem<=.001)ghClose(p,d,'частями','позиция закрыта частями полностью');return 1}
function ghClose(p,d,why,txt){const fee=.08,r=ghR(p,d.p);p.done=1;p.ev.push({t:ghNow(),p:d.p,k:'out',x:`Выход${p.pt&&(p.rem??1)>.001?` остатка ${Math.round((p.rem??1)*100)}%`:''} по ${ghP(d.p)}: ${txt}. Итог ${pcS(r-fee,2)} с комиссией${p.pt?` (с учётом ${p.pt} частичн${p.pt>1?'ых закрытий':'ого закрытия'})`:''}.`});
 GH.hist.unshift({id:p.id,src:p.src,s:p.s,dir:p.dir,p0:p.p0,p1:d.p,t:p.t,t1:ghNow(),r:r-fee,ex:why,why:p.why,sz:p.sz,conf:p.conf,sl:p.sl,tp:p.tp,ev:p.ev,m:p.m,ka:p.ka,pt:p.pt||0,pk:+(p.pk||0).toFixed(3),mn:+(p.mn||0).toFixed(3),sc:p.sc?1:0})}
// время сделки: обычно «сейчас», а когда доигрываем пропуск — время свечи
let GHT=0;const ghNow=()=>GHT||Date.now(),GHB=Date.now();
// скринер только что открыли — роботов он ещё не нашёл заново: это не значит, что робот ушёл
const ghB0=p=>!GHT&&p.t<GHB?GHB+6e4:0;
function ghStep(p,d,now){let ch=0;const r=(d.p/p.p0-1)*100*p.dir,age=(now-p.t)/6e4;if(r>p.pk){p.pk=r;p.pkT=now}if(r<(p.mn??0))p.mn=r;
  if(!ghSmart()){if(r>=p.tp)ghClose(p,d,'тейк',`тейк +${p.tp}%`);else if(r<=-p.sl)ghClose(p,d,'стоп',`стоп −${p.sl}%`);else if(age>=p.tm)ghClose(p,d,'время',`прошло ${p.tm} мин`);return p.done?1:0}
  // 0) частичные закрытия — когда это нужно
  if(cfg.ghPart!==0&&(p.rem??1)>.001){const rem=p.rem??1,gone=(()=>{if(!((p.src==='rb'||p.src==='dos')&&typeof RB!=='undefined'))return 0;const R0=p.rid&&RB.get(p.rid);let last=R0&&R0.last||0;if(!R0)RB.forEach(x=>{if(x.s===p.s&&(x.side==='BUY'?1:-1)===p.dir)last=Math.max(last,x.last||0)});return (now-Math.max(last,p.t,ghB0(p)))/1000})();
   if(!p.pa&&r>=p.sl){p.pa=1;ch|=ghPart(p,d,p.conf>=85?.25:1/3,`цена прошла 1 риск (+${r.toFixed(2)}%) — фиксирую часть, остаток едет без риска`)}
   else if(!p.pd&&p.pk>=p.sl*.8&&r>.1&&r<p.pk*.45&&rem>.5){p.pd=1;ch|=ghPart(p,d,rem/2,`цена откатила от максимума +${p.pk.toFixed(2)}% больше чем наполовину — забираю половину, пока прибыль есть`)}
   else if(!p.pg&&cfg.ghGone!==0&&gone>=(cfg.ghGone||90)*.5&&r>.15&&rem>.4){p.pg=1;ch|=ghPart(p,d,rem/2,`робот, по которому вошёл, пропал ${Math.round(gone)} с назад — сигнал слабеет, половину забираю в плюсе`)}
   else if(!p.pp&&!GHT&&p.src==='pm'&&PM[p.s]&&PM[p.s].st==='dist'&&r>.1&&rem>.4){p.pp=1;ch|=ghPart(p,d,rem/2,'памп перешёл в раздачу — фиксирую половину')}
   else if(!p.pl&&age>=p.tm*.6&&r<0&&r>-p.sl*.7&&p.pk<p.sl*.3&&rem>.5){p.pl=1;ch|=ghPart(p,d,rem/2,`за ${Math.round(age)} мин цена так и не пошла, сейчас ${pcS(r,2)} — сокращаю риск вдвое`)}
   if(p.done)return ch}
  // 1) безубыток и трейлинг
  if(p.pk>=p.sl&&p.stop<.1){p.stop=.1;p.ev.push({t:now,p:d.p,k:'be',st:.1,x:`Цена прошла +${p.pk.toFixed(2)}% — стоп переставлен в безубыток (${ghP(p.p0*(1+.001*p.dir))}).`});ch=1}
  if(p.pk>=p.sl*1.5){const ns=p.pk-p.sl*.8;if(ns>p.stop+.1){p.stop=ns;p.ev.push({t:now,p:d.p,k:'tr',st:ns,x:`Трейлинг: стоп подтянут до +${ns.toFixed(2)}% (${ghP(p.p0*(1+ns/100*p.dir))}), фиксирую прибыль.`});ch=1}}
  // 2) тейк: если движение ещё идёт — не выходить, а сдвинуть тейк
  if(r>=p.tp){const fresh=now-p.pkT<15000;if(fresh&&(p.ext||0)<3){p.ext=(p.ext||0)+1;if(cfg.ghPart!==0&&(p.rem??1)>.4){ghPart(p,d,.25,`тейк +${p.tp.toFixed(2)}% взят частью, остальное держу — движение продолжается`);if(p.done){return 1}}p.tp+=p.sl*.6;p.stop=Math.max(p.stop,r-p.sl*.5);p.ev.push({t:now,p:d.p,k:'ext',st:p.stop,tk:p.tp,x:`Тейк достигнут, но цена всё ещё обновляет максимумы — тейк сдвинут до +${p.tp.toFixed(2)}%, стоп подтянут до +${p.stop.toFixed(2)}%.`});ch=1}else{ghClose(p,d,'тейк',`тейк +${p.tp.toFixed(2)}%${p.ext?` (после ${p.ext} ${p.ext===1?"сдвига":"сдвигов"})`:''}`);return 1}}
  // 3) стоп / безубыток / трейлинг
  if(r<=p.stop){ghClose(p,d,p.stop<0?'стоп':p.stop<.2?'безубыток':'трейлинг',p.stop<0?`стоп −${(-p.stop).toFixed(2)}%`:p.stop<.2?'стоп в безубытке':`трейлинг-стоп на +${p.stop.toFixed(2)}%`);return 1}
  // 4) сигнал пропал: робот, по которому вошёл, давно не появлялся — выходим, не дожидаясь стопа
  if((p.src==='rb'||p.src==='dos')&&typeof RB!=='undefined'&&cfg.ghGone!==0){const R0=p.rid&&RB.get(p.rid);let last=R0&&R0.last||0;if(!R0)RB.forEach(x=>{if(x.s===p.s&&(x.side==='BUY'?1:-1)===p.dir)last=Math.max(last,x.last||0)});const gone=(now-Math.max(last,p.t,ghB0(p)))/1000,lim=cfg.ghGone||90;
   if(gone>=lim){ghClose(p,d,'робот ушёл',`робот, по которому вошёл, не появлялся ${gone<120?Math.round(gone)+' с':Math.round(gone/60)+' мин'} — выхожу${r>.08?' с прибылью':r<0?' с убытком':''}, не дожидаясь стопа`);return 1}}
  if(age>2&&r<0){
   if(!GHT&&p.src==='pm'&&PM[p.s]&&PM[p.s].st==='dist'){ghClose(p,d,'сигнал','памп перешёл в раздачу');return 1}}
  // 5) время: нет движения — выйти; совсем долго — закрыть
  if(age>=p.tm&&p.pk<p.sl*.4){ghClose(p,d,'время',`за ${p.tm} мин цена так и не пошла (максимум +${p.pk.toFixed(2)}%)`);return 1}
  if(age>=p.tm*3){ghClose(p,d,'время',`позиция открыта ${Math.round(age)} мин — закрываю`);return 1} return ch}
// ===== ПРОПУСК: скринер был закрыт или компьютер спал. Раньше открытые сделки закрывались по цене в момент возвращения: стоп −0.7% мог записаться как −6%.
// Теперь берём свечи за это время и проходим сделку по ним: стоп и тейк срабатывают на своих уровнях и в своё время. Внутри свечи считаем, что сначала цена шла против сделки
let GAPT=0,gapT1=0,gapBusy=0,gapN=0,gapTry=0;try{GAPT=+localStorage.getItem('ghLt')||0}catch(e){erq(e)}
// шли ли цены всё это время (вкладка просто в фоне) или компьютер спал и за пропуск ничего не известно
function gapFed(from,now){let a=from;for(const x of D.BTCUSDT&&D.BTCUSDT.h||[]){if(x[0]<=from)continue;if(x[0]-a>15e3)return false;a=x[0]}return now-a<=15e3}
const ghHas=()=>GH.pos.length>0||GTD.some(g=>GTS[g.id].pos.length>0),gapTf=ms=>ms<1400*6e4?['1m',6e4]:ms<7000*6e4?['5m',3e5]:['1h',36e5];
function ghGap(){const now=Date.now();if(gapBusy)return true;if(!GAPT||GAPT>now)GAPT=now;
 // интернет пропал: страница работает, а цена старая. Ждём, не сверяясь с ней; когда цены вернутся — доиграем по свечам
 const fr=Math.max(lastTk||0,lastTkP||0);if(fr&&now-fr>25e3){GAPT=Math.min(GAPT,fr);return true}

 if((now-GAPT>9e4||now-GAPT>2e4&&!gapFed(GAPT,now))&&gapN<5&&(ghHas()||cfg.al.length)){if(now>=gapTry&&Object.keys(D).length&&!(window.bnBan&&bnBan())){gapBusy=1;(async()=>{const f=GAPT;if(ghHas())await ghGapRun(f);await alGap(f);GAPT=Date.now();gapN=0})().catch(e=>{erq(e);gapN++;gapTry=Date.now()+8000}).finally(()=>{gapBusy=0})}return true}
 gapN=0;if(now-GAPT>7e3&&now-GAPT<=9e4)try{ghGapH(GAPT)}catch(e){erq(e)}GAPT=now;if(now-gapT1>1e4){gapT1=now;try{localStorage.setItem('ghLt',String(now))}catch(e){erq(e)}}return false}
// K — свечи, from — с какого момента не смотрели, iv — длина свечи; go(цена, время) возвращает true, когда сделка закрыта
function ghWalk(p,K,from,iv,go){from=Math.max(from,p.t||0,p.gf||0);/* сделку могли открыть уже после пропуска, пока грузились свечи */const R=x=>(x/p.p0-1)*100*p.dir,X=r=>p.p0*(1+r/100*p.dir);let was=1e9;
 const st=(x,t,gap)=>{let r=R(x);if(!gap&&r<=p.stop&&was>p.stop){x=X(p.stop-1e-6);r=p.stop}was=r;return go(x,t)};
 for(const k of K){const t=+k[0],o=+k[1],h=+k[2],l=+k[3],c=+k[4];if(!(c>0)||t+iv<=from)continue;if(t<from){if(st(c,t+iv-1))return;continue}
  const ad=p.dir>0?l:h,fa=p.dir>0?h:l;if(st(o,t,1)||st(ad,t+iv*.3))return;for(let q=0;q<5&&p.tp&&R(fa)>=p.tp;q++)if(st(X(p.tp+1e-6),t+iv*.6))return;if(st(fa,t+iv*.6)||st(c,Math.min(Date.now(),t+iv-1)))return}}
function ghGapQ(from,iv){const Q=new Map(),add=(s,f)=>(Q.get(s)||Q.set(s,[]).get(s)).push(f);
 for(const p of GH.pos)add(p.s,K=>{const d=D[p.s]||{};ghWalk(p,K,from,iv,(x,t)=>{GHT=t;try{ghStep(p,Object.assign({},d,{p:x}),t)}finally{GHT=0}return !!p.done})});
 if(cfg.gtOn!==false)for(const g of GTD){const S=GTS[g.id];for(const p of S.pos)add(p.s,K=>ghWalk(p,K,from,iv,(x,t)=>{if(gtOne(g,S,p,{p:x},t))return false;p.done=1;return true}))}return Q}
function ghGapEnd(){GH.pos=GH.pos.filter(p=>!p.done);GH.hist.sort((a,b)=>b.t1-a.t1);ghSave();for(const g of GTD){const S=GTS[g.id];S.pos=S.pos.filter(p=>!p.done);S.hist.sort((a,b)=>b.t1-a.t1)}gtDirty=1;if(cfg.ghView)ghRender()}
// вкладка в фоне: браузер будит нас раз в минуту, но цены приходили — проходим по ним, без запросов к бирже
function ghGapH(from){const Q=ghGapQ(from,1),n=()=>GH.hist.length+GH.pos.reduce((a,p)=>a+p.ev.length,0)+GTD.reduce((a,g)=>a+GTS[g.id].hist.length,0),a=n();for(const [s,F] of Q){const K=(D[s]&&D[s].h||[]).filter(x=>x[0]>from).map(([t,p])=>[t,p,p,p,p]);if(K.length)for(const f of F)f(K)}if(n()!==a)ghGapEnd()}
async function ghGapRun(from){const now=Date.now(),[tfq,iv]=gapTf(now-from),Q=ghGapQ(from,iv),L=[...Q.keys()].filter(s=>D[s]),KK={};for(let i=0;i<L.length;i+=4)await Promise.all(L.slice(i,i+4).map(async s=>{const K=await j(`${F}/fapi/v1/klines?symbol=${s}&interval=${tfq}&startTime=${Math.floor(from/iv)*iv}&limit=${Math.min(1500,Math.ceil((now-from)/iv)+2)}`);if(!Array.isArray(K))throw new Error('нет свечей '+s);KK[s]=K}));
 for(const s of L)for(const f of Q.get(s))f(KK[s]);ghGapEnd();return true}
addEventListener('pagehide',()=>{if(mkLead&&GH.pos.length)ghSave()});   // лучшая цена сделки меняется чаще, чем её события
function ghTick(){if(ghGap())return;const now=Date.now();let ch=0;for(const p of GH.pos){const d=D[p.s];if(d&&d.p)ch|=ghStep(p,d,now)}
 if(ch){GH.pos=GH.pos.filter(p=>!p.done);ghSave();if(cfg.ghView)ghRender();try{if(ghSel)marks()}catch(e){erq(e)}}else if(cfg.ghView&&GH.pos.length)ghRender()}
function ghStat(list){const n=list.length;if(!n)return {n:0,sum:0,win:0};const sum=list.reduce((a,x)=>a+x.r,0);return {n,sum,win:list.filter(x=>x.r>0).length/n*100,avg:sum/n}}
function ghShow(v){cfg.ghView=v;$('ghv').hidden=!v;if(v)ghRender(1);vSync()}
function ghFind(id){const x=GH.pos.find(p=>p.id===id)||GH.hist.find(x=>x.id===id);if(x)return x;
 // сделки призраков турнира — тот же журнал и график
 if(typeof GTS!=='undefined')for(const k in GTS){const S=GTS[k],y=S.pos.find(p=>p.id===id)||S.hist.find(p=>p.id===id);if(y){if(!y.ev)y.ev=[{t:y.t,p:y.p0,k:'in',x:`Вход по ${ghP(y.p0)}: ${y.why||''}`}].concat(y.p1?[{t:y.t1,p:y.p1,k:'out',x:`Выход по ${ghP(y.p1)}: ${y.ex}. Итог ${pcS(y.r,2)}.`}]:[]);return y}}
 return null}
// маркеры на графике выбранной сделки
let ghPL=[];
let ghRays=[];
function ghMarks(out){ghPL.forEach(l=>{try{cs.removePriceLine(l)}catch(e){erq(e)}});ghPL=[];ghRays=[];try{whMarks()}catch(e){erq(e)}const x=ghSel&&ghFind(ghSel);if(!x||x.s!==sel)return;
 const ev=x.ev||[];for(const e of ev){const c=e.k==='in'?'#e7b84a':e.k==='out'?((x.r??0)>=0?'#4fd18b':'#f0616d'):'#8d877b';out.push({time:bk(e.t),position:e.k==='in'?(x.dir>0?'belowBar':'aboveBar'):(x.dir>0?'aboveBar':'belowBar'),color:c,shape:e.k==='in'?(x.dir>0?'arrowUp':'arrowDown'):e.k==='out'?'circle':'square',size:e.k==='in'||e.k==='out'?1.2:.7,text:e.k==='in'?`👻 вход ${x.dir>0?'лонг':'шорт'}`:e.k==='out'?`выход ${pcS(x.r,2)}`:e.k==='be'?'безубыток':e.k==='tr'?'трейлинг':e.k==='ext'?'тейк дальше':e.k==='part'?`✂ ${Math.round((e.fr||0)*100)}%`:''})}
 const open=!x.p1,L=(p,c,t,dash,t0,t1)=>{ghPL.push(cs.createPriceLine({price:p,color:c,lineVisible:false,axisLabelVisible:true,title:''}));ghRays.push({p,c,dash,t0,t1,lab:t})};try{L(x.p0,'#e7b84a','👻 вход',0,x.t,open?0:x.t1);if(open){L(x.p0*(1+x.tp/100*x.dir),'#4fd18b','тейк',1,x.t,0);L(x.p0*(1+x.stop/100*x.dir),'#f0616d','стоп',1,x.t,0)}else L(x.p1,x.r>=0?'#4fd18b':'#f0616d','выход',1,x.t,x.t1)}catch(e){erq(e)}}
function ghGo(id){const x=ghFind(id);if(!x||!D[x.s])return;ghSel=id;setView('chart');if(sel!==x.s)pick(x.s);[200,900,2000].forEach(ms=>setTimeout(()=>{try{marks()}catch(e){erq(e)}},ms));toast('👻 Сделка призрака на графике: жёлтая стрелка — вход, кружок — выход, квадратики — что он делал по ходу. Подробности — во вкладке «Призрак».',x.s,7000)}
