// ===== ПОТОК НА ВЫХОД: крупные покупки и продажи по выбранной монете за последние 30 секунд.
// «Крупная» сделка — из 2% самых больших за последние ~3000 сделок этой монеты (не меньше $5K и не больше порога «Крупные»).
// Можно отметить свою позицию (шорт / лонг) — когда поток разворачивается против неё, придёт алерт.
function flOn(){return cfg.flowOn!==false}
const FL={s:'',tr:[],sz:[],thr:0,thrT:0,skew:0,ag:false,alT:0,r:null};
function flAdd(m){if(FL.s!==m.s){FL.s=m.s;FL.tr=[];FL.sz=[];FL.thr=0;FL.thrT=0;FL.ag=false}const u=+m.p*+m.q,T=+m.T||Date.now();if(!(u>0))return;
 FL.skew=FL.skew*.9+(T-Date.now())*.1;FL.sz.push(u);if(FL.sz.length>4000)FL.sz.splice(0,FL.sz.length-3000);FL.tr.push([T,m.m?-1:1,u]);
 if(FL.tr.length>6000||T-FL.tr[0][0]>95000){const cut=T-90000;let i=0;while(i<FL.tr.length&&FL.tr[i][0]<cut)i++;FL.tr.splice(0,Math.max(i,FL.tr.length-5000))}}
function flThr(){const now=Date.now();if(FL.thr&&now-FL.thrT<5000)return FL.thr;const a=FL.sz.slice(-3000).sort((x,y)=>x-y),bm=btMinFor(FL.s||sel);
 const pc=a.length>=50?a[Math.floor(a.length*.98)]:bm;FL.thr=Math.max(5000,Math.min(pc,bm));FL.thrT=now;return FL.thr}
function flCalc(win){win=win||30000;const now=Date.now()+FL.skew,thr=flThr();let B=0,S=0,nb=0,ns=0;for(let i=FL.tr.length-1;i>=0;i--){const x=FL.tr[i];if(now-x[0]>win)break;if(x[2]>=thr){if(x[1]>0){B+=x[2];nb++}else{S+=x[2];ns++}}}return {B,S,nb,ns,thr}}
function flPosOf(s){const P=(cfg.flP||{})[s];return P&&Date.now()-P.t<864e5?P.d:0}
function flCheck(){const s=FL.s;if(!s||s!==sel||!flOn())return;const r=flCalc();FL.r=r;const d=flPosOf(s);if(!d){FL.ag=false;return}
 const K=cfg.flK||3,me=d<0?r.B:r.S,them=d<0?r.S:r.B,nme=d<0?r.nb:r.ns,ag=me>=3*r.thr&&nme>=2&&me>=K*Math.max(them,r.thr*.5);
 if(ag&&!FL.ag&&Date.now()-FL.alT>60000){FL.alT=Date.now();flAlert(s,d,me,them)}
 if(ag)FL.ag=true;else if(me<1.5*Math.max(them,1))FL.ag=false}
function flAlert(s,d,me,them){const c=s.replace('USDT',''),side=d<0?'шорта':'лонга',who=d<0?'покупки':'продажи',txt=`Поток против ${side}: крупные ${who} $${fm(me)} против $${fm(them)} за 30 с`;
 arch('flow',s,txt,d<0?1:-1);toast(`⚡ ${txt}`,s,15000);sfx(cfg.sAl||'double');try{say(c+', поток против '+side)}catch(e){erq(e)}
 if(cfg.flTg!==false&&D[s]){try{const cc=tgCard(D[s],`⚡ <code>${hx(c)}</code> поток против <b>${side}</b> · ${who} $${fm(me)} / $${fm(them)} за 30 с`);tgSend(cc.text,0,cc.kb,'flow')}catch(e){erq(e)}}}
function flPosApply(){const W=$('flw');if(!W||W.hidden)return;const P=W.parentElement,o=cfg.flwPos;if(!P)return;const mx=Math.max(0,P.clientWidth-W.offsetWidth-4),my=Math.max(0,P.clientHeight-W.offsetHeight-4);
 if(o){W.style.left=Math.max(4,Math.min(mx,o.l*P.clientWidth))+'px';W.style.top=Math.max(4,Math.min(my,o.t*P.clientHeight))+'px';return}
 const C=$('chart');W.style.left='58px';W.style.top=(C?Math.max(60,C.offsetTop+C.offsetHeight-W.offsetHeight-46):200)+'px'}
// при смене раздела или высоты графика (например, открылась панель ОИ) виджет «Поток» переставляется — раньше он мог остаться поверх кнопок таймфреймов
{const c=$('chart');if(c)try{let t=0;new ResizeObserver(()=>{clearTimeout(t);t=setTimeout(()=>{try{flPosApply()}catch(e){erq(e)}},120)}).observe(c)}catch(e){erq(e)}}
function flRender(){const W=$('flw');if(!W)return;const b=$('bflw');if(b)b.classList.toggle('on',flOn());const hide=!flOn()||!sel||document.body.classList.contains('nochart');if(W.hidden!==hide)W.hidden=hide;if(hide)return;
 if(FL.s!==sel){FL.s=sel;FL.tr=[];FL.sz=[];FL.thr=0;FL.ag=false}flCheck();const r=FL.r||flCalc(),c=sel.replace('USDT',''),tot=r.B+r.S,sh=tot?r.B/tot*100:50,d=flPosOf(sel);
 const st=tot<2*r.thr?'крупных сделок почти нет':r.B>=2*Math.max(r.S,1)?(r.S?`покупатели давят ×${(r.B/r.S).toFixed(1)}`:'только крупные покупки'):r.S>=2*Math.max(r.B,1)?(r.B?`продавцы давят ×${(r.S/r.B).toFixed(1)}`:'только крупные продажи'):'равновесие';
 const al=FL.ag&&d?`<div class="flal">⚡ Поток против ${d<0?'шорта':'лонга'}</div>`:'';
 const html=`<div class="flh"><b>Поток · ${hx(c)}</b><span class="mut">от $${fm(r.thr)} · 30 с</span><button type="button" data-flx="1" title="Скрыть (вернуть: «Слои» → «Поток»)">✕</button></div>`
  +`<div class="flbar">${tot?`<i style="width:${sh.toFixed(1)}%;background:${cfg.col.cu}"></i><i style="flex:1;background:${cfg.col.cdn}"></i>`:''}</div>`
  +`<div class="flv"><span class="up">Покупки $${fm(r.B)}</span><span class="dn">Продажи $${fm(r.S)}</span></div><div class="fls">${st}</div>${al}`
  +`<div class="flp"><span>Я в позиции:</span>${[[-1,'Шорт'],[1,'Лонг'],[0,'Нет']].map(([v,t])=>`<button type="button" data-flp="${v}" class="${d===v?'on':''}">${t}</button>`).join('')}</div>`;
 if(W._h!==html){W._h=html;W.innerHTML=html;flPosApply()}}
setInterval(()=>{if(!document.hidden||FL.s)try{if(document.hidden)flCheck();else flRender()}catch(e){erq(e)}},1000);
document.addEventListener('click',e=>{const W=$('flw');if(!W||!W.contains(e.target))return;const p=e.target.closest('[data-flp]');
 if(p){const v=+p.dataset.flp;cfg.flP=cfg.flP||{};if(v)cfg.flP[sel]={d:v,t:Date.now()};else delete cfg.flP[sel];FL.ag=false;save();W._h='';flRender();if(v)toast(`Слежу за потоком: если крупные ${v<0?'покупки':'продажи'} перевесят — придёт алерт`);return}
 if(e.target.closest('[data-flx]')){cfg.flowOn=false;save();kSwitch();flRender();toast('«Поток» скрыт — вернуть: «Слои» → «Поток»')}});
{let dg=null;document.addEventListener('mousedown',e=>{const hd=e.target.closest('#flw .flh');if(!hd||e.target.closest('button'))return;const W=$('flw'),r=W.getBoundingClientRect(),pr=W.parentElement.getBoundingClientRect();dg={dx:e.clientX-r.left,dy:e.clientY-r.top,pr};e.preventDefault()});
 document.addEventListener('mousemove',e=>{if(!dg)return;const W=$('flw'),P=W.parentElement,l=e.clientX-dg.pr.left-dg.dx,t=e.clientY-dg.pr.top-dg.dy;cfg.flwPos={l:l/P.clientWidth,t:t/P.clientHeight};flPosApply()});
 document.addEventListener('mouseup',()=>{if(dg){dg=null;save()}});
 document.addEventListener('dblclick',e=>{if(e.target.closest('#flw .flh')&&!e.target.closest('button')){delete cfg.flwPos;save();flPosApply()}});addEventListener('resize',()=>{try{flPosApply()}catch(er){erq(er)}})}
if(cfg.sgStrip===undefined)cfg.sgStrip=true;if(cfg.lqmOn===undefined)cfg.lqmOn=true;   // включены по умолчанию — кнопка в «Слоях» должна это показывать
for(const [id,k,on,f] of [['blqm','lqmOn','Карта ликвидаций',()=>{LQM.key='';LQM.s='';lqmLoad(1)}],['bvw','vwOn','VWAP',()=>{const k=kNow(sel);vwSet(sel,k&&k.length?liveK(sel,k):null)}],['bvp','vpOn','Профиль объёма',()=>{vpT=0}],['bses','sesOn','Сессии',()=>{}],['bsgs','sgStrip','Сводка под графиком',()=>sgStrip()]]){const b=$(id);if(!b)continue;b.classList.toggle('on',!!cfg[k]);b.onclick=()=>{cfg[k]=!cfg[k];save();b.classList.toggle('on',!!cfg[k]);try{f()}catch(e){erq(e)}toast(on+(cfg[k]?' включено':' выключено'))}}
{const b=$('bice');if(b){b.classList.toggle('on',iceOn());b.onclick=()=>{cfg.iceOn=!iceOn();save();b.classList.toggle('on',iceOn());kSwitch();toast(iceOn()?`Айсберги: слежу за ${sel.replace('USDT','')} — алерт от $${fm(iceThr())} исполненного объёма`:'Поиск айсбергов выключен')}}}
{const b=$('btsnd');if(b){b.classList.toggle('on',tsOn());b.onclick=()=>{cfg.tsOn=!tsOn();save();b.classList.toggle('on',tsOn());kSwitch();if(tsOn()){try{aC()}catch(e){erq(e)}tsBeep(true,3);setTimeout(()=>tsBeep(false,3),220)}toast(tsOn()?`Звук ленты включён: от $${fm(tsThr())} по ${sel.replace('USDT','')} — высокий звук покупка, низкий продажа`:'Звук ленты выключен')}}}
{const b=$('bhm');if(b){b.classList.toggle('on',hmOn());b.onclick=()=>{cfg.hmOn=!hmOn();save();b.classList.toggle('on',hmOn());kSwitch();hmWsSync();hmReq();toast(hmOn()?'Тепловая карта включена: справа от цены и бледным слева — стакан сейчас, ярким под свечами — история (копится, пока монета открыта)':'Тепловая карта выключена')}}}
{const b=$('bcvd');if(b){b.classList.toggle('on',cvdOn());b.onclick=()=>{cfg.cvdOn=!cvdOn();save();b.classList.toggle('on',cvdOn());const k=kNow(sel);cvdSet(sel,k&&k.length?liveK(sel,k):null);toast(cvdOn()?(/s$/.test(tf)?'CVD включён: покупки минус продажи по рынку, фьючерсы':'CVD включён: сплошная — фьючерсы, пунктир — спот'):'CVD выключен')}}}
{const b=$('bflw');if(b)b.onclick=()=>{cfg.flowOn=!flOn();save();kSwitch();flRender();toast(flOn()?'«Поток» включён':'«Поток» выключен')}}
function lsPosApply(){const W=$('lsw');if(!W)return;const P=W.parentElement,o=cfg.lsPos;if(!o||!P){W.style.left='';W.style.top='';return}const mx=Math.max(0,P.clientWidth-W.offsetWidth-4),my=Math.max(0,P.clientHeight-W.offsetHeight-4);W.style.left=Math.max(4,Math.min(mx,o.l*P.clientWidth))+'px';W.style.top=Math.max(4,Math.min(my,o.t*P.clientHeight))+'px'}
{let dg=null;document.addEventListener('mousedown',e=>{const hd=e.target.closest('#lsw .lsh');if(!hd||e.target.closest('button'))return;const W=$('lsw'),r=W.getBoundingClientRect(),pr=W.parentElement.getBoundingClientRect();dg={dx:e.clientX-r.left,dy:e.clientY-r.top,pr};e.preventDefault()});
 document.addEventListener('mousemove',e=>{if(!dg)return;const W=$('lsw'),P=W.parentElement,l=e.clientX-dg.pr.left-dg.dx,t=e.clientY-dg.pr.top-dg.dy;cfg.lsPos={l:l/P.clientWidth,t:t/P.clientHeight};lsPosApply()});
 document.addEventListener('mouseup',()=>{if(dg){dg=null;save()}});
 document.addEventListener('dblclick',e=>{if(e.target.closest('#lsw .lsh')&&!e.target.closest('button')){delete cfg.lsPos;save();lsPosApply()}});addEventListener('resize',()=>{try{lsPosApply()}catch(er){erq(er)}})}
const LSST={lo:['up','🟢 Лонги набирают'],lc:['dn','🔴 Лонги закрывают'],so:['lsv','🟣 Шорты набирают'],sc:['lsy','🟡 Шорты закрывают'],bo:['','🔵 Набирают обе стороны'],bc:['','⚪ Закрывают обе стороны'],'':['','⚪ Новых позиций почти нет']};
// ликвидации этой стороны за 15 минут: SELL — выбило лонги, BUY — выбило шорты
function lsLiq(s,side){const t=Date.now()-9e5;return (WLQ[s]||[]).reduce((a,x)=>a+(x[1]===side&&x[0]>=t?x[2]:0),0)}
function lsHtml(s,d){const c=hx(s.replace('USDT','')),r=lsLead(d),X=LSST[r.k],ql=lsLiq(s,'SELL'),qs=lsLiq(s,'BUY'),mn=Math.max(1e3,d.oi*2e-4),pc=v=>Math.round(v*100)+'%',C=k=>LSN[k][1];
 const lq=[ql>=mn&&(r.k===''||r.k[1]==='c')&&r.k!=='sc'?`лонгов $${lsM(ql)}`:'',qs>=mn&&(r.k===''||r.k[1]==='c')&&r.k!=='lc'?`шортов $${lsM(qs)}`:''].filter(Boolean).join(', ');
 const row=(h,a,k1,k2)=>`<span>${h}</span><b><i class="mut">${a}</i> <i style="color:${C(k1)}">+$${lsM(d.sum[k1])}</i> / <i style="color:${C(k2)}">−$${lsM(d.sum[k2])}</i></b>`,mx=Math.max(...d.steps.map(x=>Math.abs(x.dv)),1);
 return `<div class="lsh" title="Тяните, чтобы переместить · двойной клик — на место"><b>Лонги и шорты · ${c}</b><button data-lsx="1" title="Скрыть для этой монеты">✕</button></div>
 <div class="lsst ${X[0]}" title="Оценка по Binance. Позиций стало больше и цена растёт — давят новые лонги, цена падает — новые шорты. Позиций стало меньше и цена падает — закрывают лонги, растёт — закрывают шорты">${X[1]}${r.v?`: <span><b>${r.v>0?'+':'−'}$${lsM(Math.abs(r.v))}</b> за 15 мин</span>`:''}${lq?`<small>ликвидировало ${lq}</small>`:''}</div>
 <div class="lsg"><span title="Сколько всего открыто контрактов. Процент — в контрактах, а не в долларах, чтобы рост цены не выглядел как новые позиции">Открытый интерес</span><b>$${lsM(d.oi)} <i class="${d.ch>=0?'up':'dn'}">${d.ch>=0?'+':'−'}${Math.abs(d.ch).toFixed(1)}%</i> <i class="mut">за ${d.h} ч</i></b>
 ${d.L!=null?`<span title="Какая часть позиций 20% крупнейших счетов — лонги. Всего на бирже лонгов и шортов всегда поровну, поэтому смотрим, на чьей стороне крупные. В скобках — сутки назад">Крупные в лонг</span><b>${pc(d.L)}${d.L0!=null&&pc(d.L)!==pc(d.L0)?` <i class="mut">(было ${pc(d.L0)})</i>`:''}</b>`:''}
 ${d.acc!=null?`<span title="Какая часть всех счетов на Binance держит лонг">Все счета в лонг</span><b>${pc(d.acc)}</b>`:''}
 ${row(d.per,'лонги','lo','lc')}${row('','шорты','so','sc')}</div>
 <div class="lsb" title="Последние 2 часа, столбик — 5 минут. Вверх — позиций прибавилось, вниз — убавилось">${d.steps.map(x=>{const hh=Math.max(2,Math.abs(x.dv)/mx*25);return `<i style="height:${hh.toFixed(1)}px;background:${x.k?C(x.k):'#666'};transform:translateY(${((x.dv>=0?-1:1)*hh/2).toFixed(1)}px)"></i>`}).join('')}</div>
 <div class="lsl">${[['lo','лонги +'],['lc','лонги −'],['so','шорты +'],['sc','шорты −']].map(([k,t])=>`<span><i style="background:${C(k)}"></i>${t}</span>`).join('')}</div>`}
function lsDraw(){const W=$('lsw');if(!W)return;const s=sel,d=LSW.d,hide=!lsActive(s)||lsHide[s]||cfg.lsW===false||cfg.dosView||cfg.ghView||cfg.ocView||cfg.spxView||cfg.pmView||cfg.abView||cfg.rbView||cfg.arView||cfg.dmOn2||cfg.mgOn||cfg.wbView||!d||d.s!==s;
 W.hidden=hide;try{lsStrip()}catch(e){erq(e)}if(hide)return;const h=lsHtml(s,d);if(LSW.h!==h||!W.firstChild)W.innerHTML=LSW.h=h}   // перерисовываем, только когда что-то изменилось: иначе подсказки гаснут каждую секунду
{let ls='';setInterval(()=>{if(sel!==ls){ls=sel;LSW.d=null;lsDraw();setTimeout(lsLoad,2500)}else lsDraw();if(cfg.lsPos)lsPosApply()},1000);setInterval(()=>{if(!document.hidden)lsLoad()},30000)}

$('lsw').addEventListener('click',e=>{if(e.target.dataset.lsx){lsHide[sel]=1;lsDraw()}});
// ===== СПРЕД BingX спот: монеты, на которых можно собирать спред (покупать по биду, продавать по аску)
// Вкладка «Спред BingX» удалена (8 декабря). Заглушки — чтобы старые ссылки на неё ничего не ломали; настройки чистим
function spxShow(v){cfg.spxView=false;const e=$('spv');if(e)e.hidden=true}function spxRender(){}function spxPoll(){}function spxLoop(){}
if(cfg.spxView||cfg.spxAl||(cfg.tabs&&cfg.tabs.includes('spread'))){cfg.spxView=false;cfg.spxAl=0;cfg.spxTg=false;if(cfg.tabs)cfg.tabs=cfg.tabs.filter(t=>t!=='spread');try{save()}catch(e){erq(e)}}
