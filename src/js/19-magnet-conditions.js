// ===== АЛЕРТ «МАГНИТ»: цена подходит к сильному уровню — одно сообщение со всем, что там стоит.
// Уровни: крупные плотности, кластеры карты ликвидаций, хай/лой сегодняшнего и вчерашнего дня (UTC), круглые числа.
// Следим за открытой монетой, избранным и монетами с алертами за последние 30 минут (до 20 монет).
const MGC={},MGAL={};let mgN=[];
const mgOn=()=>cfg.mgAl!==false;   // на 12 монетах 20–21.12 вышло 4–5 алертов в час, дальше цена шла в обе стороны поровну — поэтому звук и Telegram включает сам пользователь
function mgCoins(){const S=new Set(),now=Date.now();if(sel)S.add(sel);(fav||[]).slice(0,10).forEach(s=>S.add(s));for(const a of ARC){if(now-a.t>30*6e4)break;if(a.k!=='mg')S.add(a.s)}return [...S].filter(s=>D[s]&&D[s].p).slice(0,20)}
async function mgnLoad(){if(!mgOn()||!mkLead||(window.bnBan&&bnBan())||(window.bnBusy&&bnBusy()))return;const now=Date.now(),s=mgCoins().find(x=>!MGC[x]||now-MGC[x].t>3e5);if(!s)return;MGC[s]=Object.assign(MGC[s]||{},{t:now});
 try{const [oi,k]=await Promise.all([j(`${F}/futures/data/openInterestHist?symbol=${s}&period=5m&limit=500`),j(`${F}/fapi/v1/klines?symbol=${s}&interval=5m&limit=600`)]);if(!Array.isArray(k)||!k.length)return;
  await lqLoad();const r=lqmCalc(oi,k,null,lqLev(s)),day=Math.floor(now/864e5)*864e5,T=k.filter(x=>+x[0]>=day),Y=k.filter(x=>+x[0]>=day-864e5&&+x[0]<day),hi=A=>A.length?Math.max(...A.map(x=>+x[2])):null,lo=A=>A.length?Math.min(...A.map(x=>+x[3])):null;
  Object.assign(MGC[s],{L:r.L,S:r.S,st:r.st,hod:hi(T),lod:lo(T),pdh:Y.length>=200?hi(Y):null,pdl:Y.length>=200?lo(Y):null})}catch(e){erq(e)}}
function mgLevels(s){const d=D[s],c=MGC[s],p=d&&d.p,out=[];if(!p)return out;
 for(const x of d.dens||[])if(x.usd>=Math.max(1.5e5,(d.vol||0)*4e-4))out.push({p:x.p,k:'den',w:x.usd,t:`плотность ${x.side>0?'покупки':'продажи'} $${fm(x.usd)}`});
 if(c&&c.st){let mx=0;for(const M of [c.L,c.S])for(const u of M.values())if(u>mx)mx=u;
  for(const [M,sd] of [[c.L,1],[c.S,-1]])for(const [q,u] of M){const lp=q*c.st;if(u<Math.max(1e5,mx*.4)||(sd>0?lp>=p:lp<=p))continue;out.push({p:lp,k:'lq',w:u,t:`ликвидации ${sd>0?'лонгов':'шортов'} $${fm(u)}`})}}
 if(c)for(const [v,n] of [[c.hod,'хай дня'],[c.lod,'лой дня'],[c.pdh,'хай вчера'],[c.pdl,'лой вчера']])if(v)out.push({p:v,k:'hl',w:0,t:`${n} ${ghP(v)}`});
 const e=Math.pow(10,Math.floor(Math.log10(p)));for(const st of [e,e/2]){const a=Math.floor(p/st)*st;for(const v of [a,a+st])if(v>0)out.push({p:+v.toPrecision(6),k:'rd',w:0,t:`круглое ${ghP(+v.toPrecision(6))}`})}
 return out}
// ===== СВОИ УСЛОВИЯ: алерт, когда монета подходит под все условия правила сразу (у топ-скринеров — «несколько условий по метрикам и окнам в одном алерте»).
// Приходит в момент, когда монета начала подходить (а не всё время, пока подходит), повтор по той же монете — не раньше паузы правила.
const CAM={ch1:['Изменение за 1 мин, %',d=>pmCh(d,1)],ch5:['Изменение за 5 мин, %',d=>pmCh(d,5)],ch15:['Изменение за 15 мин, %',d=>d.ch15],ch1h:['Изменение за 1 час, %',d=>d.ch1h],ch:['Изменение за 24 ч, %',d=>d.ch],
 natr:['NATR 5м, %',d=>d.natr],vb:['Объём 5 мин к обычному, ×',d=>d.v5!=null&&d.vavg?d.v5/d.vavg:null],tps:['Сделок в секунду к обычному, ×',d=>d.tps],vol:['Объём за 24 ч, $M',d=>d.vol!=null?d.vol/1e6:null],
 oi:['Открытый интерес за 24 ч, %',d=>d.oi],fr:['Фандинг, %',d=>d.fr!=null?d.fr*100:null],cor:['Корреляция с BTC',d=>d.cor],den:['До крупной плотности, %',d=>d.den?d.den.dist:null],spr:['Спред, %',d=>d.spr]};
const CAO={ge:'≥',le:'≤',ab:'по модулю ≥',al:'по модулю ≤'};
const CAP=[['Разгон с объёмом',[['ch5','ab',2],['vb','ge',3]]],['Объём без движения',[['vb','ge',4],['ch15','al',.5]]],['Перекос фандинга',[['fr','ab',.1]]],['Волатильная и ликвидная',[['natr','ge',1],['vol','ge',100]]],['Разгон к плотности',[['ch5','ab',1],['den','le',.3]]]];
const CAS={},CAI={};
function caVal(m,d){try{const f=CAM[m],v=f?f[1](d):null;return v==null||!isFinite(v)?null:+v}catch(e){return null}}
// данных ещё нет (скринер только открыли, монета не дошла по очереди) — это не «не подходит»: иначе после каждой загрузки, как только цифры появлялись, приходила пачка алертов. Плотности рядом может не быть и по-настоящему
const caWait=(c,d)=>caVal(c.m,d)==null&&!(c.m==='den'&&d.dScan);
function caOk(c,d){const v=caVal(c.m,d);if(v==null)return false;const x=+c.v;return c.o==='ge'?v>=x:c.o==='le'?v<=x:c.o==='ab'?Math.abs(v)>=x:c.o==='al'?Math.abs(v)<=x:false}
function caFmt(m,v){if(v==null)return '–';if(m==='vb'||m==='tps')return '×'+v.toFixed(1);if(m==='vol')return '$'+fm(v*1e6);if(m==='cor')return v.toFixed(2);if(m==='fr')return pcS(v,3);if(m==='natr'||m==='den'||m==='spr')return v.toFixed(2)+'%';return pcS(v,Math.abs(v)<10?2:1)}
const caPool=r=>Object.values(D).filter(d=>d.p&&!isEq(d.s)&&(!r.flt||okS(d)));
function caNow(r){return (r.c&&r.c.length)?caPool(r).filter(d=>r.c.every(c=>caOk(c,d))).map(d=>d.s):[]}
function caCheck(){const R=(cfg.ca||[]).filter(r=>r.on!==false&&r.c&&r.c.length);if(!R.length||!mkLead)return;const now=Date.now();
 for(const r of R){const first=!CAI[r.id],hits=[];for(const d of caPool(r)){if(r.c.some(c=>caWait(c,d)))continue;const k=r.id+'|'+d.s,m=r.c.every(c=>caOk(c,d)),nw=!CAS[k],st=CAS[k]||(CAS[k]={m:false,t:0});if(m&&!st.m&&!first&&!nw&&now-st.t>=(r.cd||30)*6e4){st.t=now;hits.push(d)}st.m=m}
  CAI[r.id]=1;if(hits.length)caFire(r,hits)}}   // первый проход после загрузки или правки правила — только запоминаем, кто уже подходит: без пачки алертов разом
setInterval(()=>{try{caCheck()}catch(e){erq(e)}},3000);
function caReset(r){if(!r)return;delete CAI[r.id];for(const k in CAS)if(k.startsWith(r.id+'|'))delete CAS[k]}
function caFire(r,H){const nm=r.n||'Своё условие',off=alMuted('ca'),Q=off?H:H.filter(d=>!cmMuted(d.s)),desc=d=>r.c.map(c=>`${CAM[c.m]?CAM[c.m][0].replace(/,[^,]*$/,''):c.m} ${caFmt(c.m,caVal(c.m,d))}`).join(' · '),top=Q.slice(0,3),rest=Q.slice(3);H.forEach(d=>{if(!Q.includes(d))try{arch('ca',d.s,nm+': '+desc(d),0)}catch(e){erq(e)}});
 for(const d of top){const c=d.s.replace('USDT',''),t=`✱ ${nm}: ${c} — ${desc(d)}`;hush('ca',d.s);toast(t,d.s,14000);try{arch('ca',d.s,nm+': '+desc(d),0)}catch(e){erq(e)}
  if(r.tg!==false){try{const cc=tgCard(d,`✱ <b>${hx(nm)}</b> <code>${hx(c)}</code>\n${hx(desc(d))}`);tgSend(cc.text,0,cc.kb,'ca')}catch(e){erq(e)}}}
 if(r.snd!==false&&!off&&Q.length)try{weakT=0;sfx(cfg.sAl)}catch(e){erq(e)}
 if(rest.length){const L=rest.map(d=>d.s.replace('USDT','')).join(', '),t=`✱ ${nm}: ещё ${rest.length} — ${L}`;if(!off)toast(t,null,14000);rest.forEach(d=>{try{arch('ca',d.s,nm+': '+desc(d),0)}catch(e){erq(e)}});if(r.tg!==false)try{tgSend(`✱ <b>${hx(nm)}</b>: ещё ${rest.length} — ${hx(L)}`,0,null,'ca')}catch(e){erq(e)}}}
function mgCheck(){if(!mgOn()||!mkLead)return;const now=Date.now(),thr=(cfg.mgP||.4)/100;mgN=mgN.filter(t=>now-t<3e5);
 for(const s of mgCoins()){if(mgN.length>=3)break;const d=D[s],p=d.p,m5=pmCh(d,5);if(m5==null||Math.abs(m5)<.15)continue;const up=m5>0,LV=mgLevels(s);
  const L=LV.filter(l=>up?l.p>p:l.p<p).map(l=>Object.assign({},l,{dist:Math.abs(l.p/p-1)})).filter(l=>l.dist<=thr).sort((a,b)=>a.dist-b.dist);if(!L.length)continue;
  const z=L[0].p,Z=LV.filter(l=>Math.abs(l.p/z-1)<=.003&&(up?l.p>p:l.p<p));
  if(!Z.some(l=>l.k!=='rd'))continue;   // одно круглое число — не повод: нужен настоящий уровень рядом
  if(!mgStrong(Z,d))continue;
  // антиспам (по реальным алертам: NEAR в боковике присылал 17 магнитов за 2.5 часа — уровень чуть сдвигался, и ключ «цена до 3 знаков» каждый раз был новым):
  // по монете в одну сторону — раз в 30 мин, один и тот же уровень (±0.4%) — раз в 90 мин, по монете всего — не больше 3 за 2 часа
  const kd=s+'|'+(up?1:-1),kl=s+'|L'+Math.round(Math.log(z)/Math.log(1.004)),H=(MGH[s]||[]).filter(t=>now-t<2*36e5);
  if((MGAL[kd]&&now-MGAL[kd]<30*6e4)||(MGAL[kl]&&now-MGAL[kl]<90*6e4)||H.length>=3)continue;MGAL[kd]=MGAL[kl]=now;MGH[s]=H.concat(now);mgN.push(now);mgAlert(s,up,L[0],Z)}
 for(const k in MGAL)if(now-MGAL[k]>6*36e5)delete MGAL[k];for(const k in MGH)if(!MGH[k].some(t=>now-t<2*36e5))delete MGH[k]}
// сильный уровень: разные виды рядом (плотность + ликвидации, + хай/лой), или крупные плотности в сумме, или крупный кластер ликвидаций, или хай/лой вчерашнего дня.
// Одна обычная плотность или лой текущего дня сами по себе — не магнит (их касаются постоянно)
const MGH={};
function mgStrong(Z,d){const kinds=new Set(Z.filter(l=>l.k!=='rd').map(l=>l.k)),big=Math.max(4.5e5,((d&&d.vol)||0)*1.2e-3),den=Z.filter(l=>l.k==='den').reduce((a,l)=>a+l.w,0),lq=Math.max(0,...Z.filter(l=>l.k==='lq').map(l=>l.w));
 return kinds.size>=2||den>=big||lq>=Math.max(2.5e5,big*.6)||Z.some(l=>l.k==='hl'&&/вчера/.test(l.t))}
// две плотности рядом — одной фразой: «плотности покупки $659K и $504K», а не «плотность покупки … · плотность покупки …»
function mgWhat(U){const G=new Map();for(const z of U){const m=z.t.match(/^(плотность \S+|ликвидации \S+) (\$.+)$/),k=m?m[1]:z.t;(G.get(k)||G.set(k,[]).get(k)).push(m?m[2]:'')}
 return [...G].map(([k,L])=>!L[0]?k:(L.length>1?k.replace('плотность','плотности'):k)+' '+(L.length>1?L.slice(0,-1).join(', ')+' и '+L[L.length-1]:L[0])).join(' · ')}
function mgAlert(s,up,l0,Z){const c=s.replace('USDT',''),d=D[s],dist=(l0.dist*100).toFixed(2),seen=new Set(),U=Z.slice().sort((a,b)=>(b.k!=='rd')-(a.k!=='rd')||b.w-a.w).filter(z=>!seen.has(z.t)&&seen.add(z.t)).slice(0,4),what=mgWhat(U);
 const txt=`${up?'Подходит снизу':'Подходит сверху'} к ${ghP(l0.p)} (${dist}%): ${what}`;
 try{arch('mg',s,txt,up?1:-1)}catch(e){erq(e)}toast(`🧲 ${c} — ${txt}`,s,15000);if(cfg.mgSnd===true){try{sfx(cfg.sAl);say(c+', подходит к уровню')}catch(e){erq(e)}}
 if(cfg.mgTg===true&&d){try{const cc=tgCard(d,`🧲 <b>Магнит</b> <code>${hx(c)}</code> ${up?'▲ снизу':'▼ сверху'} — ${dist}% до <b>${ghP(l0.p)}</b>\nТам стоит: ${hx(what)}\n<i>У сильного уровня цену часто либо выбивает за него, либо разворачивает — смотрите реакцию</i>`);tgSend(cc.text,0,cc.kb,'mg')}catch(e){erq(e)}}}
setInterval(()=>{try{mgnLoad()}catch(e){erq(e)}},8000);   // магнит: своё имя — раньше совпадало с mgLoad мульти-графика и ломало сетку
setInterval(()=>{try{mgCheck()}catch(e){erq(e)}},2000);
