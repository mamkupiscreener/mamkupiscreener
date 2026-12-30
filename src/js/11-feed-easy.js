// ===== лента всех алертов (🔔 в шапке графика) и режим для новичков =====
let feedSeen=+(localStorage.getItem('feedSeen')||0);
function feedNew(){const n=ARC.filter(x=>x.t>feedSeen&&!(cfg.strong&&x.st!=null&&x.st<=0)).length,e=$('feedn');if(!e)return;e.hidden=!n;e.textContent=n>99?'99+':n;if(!$('feedp').hidden)feedRender()}
function feedRender(){const P=$('feedp');if(!P)return;const L=ARC.slice(0,300).filter(x=>!(cfg.strong&&x.st!=null&&x.st<=0)).slice(0,80);
 P.innerHTML=`<div class="fh"><b>🔔 Все алерты</b><button class="hdb ${cfg.strong?'on':''}" data-fstrong="1" title="Показывать, озвучивать и слать в Telegram только сигналы, которые лучший призрак за 30 дней считает хорошими (✅). Ценовые алерты, киты, плотности и ончейн не фильтруются">⚡ Только сильные</button><button class="hdb" data-farc="1">Архив →</button></div>
 <div class="fl">${L.length?L.map(x=>{const K=ARK[x.k]||[x.k,'#888'];return `<div class="fr ${x.st!=null&&x.st<=0?'weak':''}" data-fs="${hx(x.s||'')}"><span class="ft">${new Date(x.t).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})}</span><span class="fk" style="background:color-mix(in srgb,${K[1]} 22%,transparent);color:color-mix(in srgb,${K[1]} 68%,var(--t,#888))">${hx(K[0])}</span><span class="fx">${x.st>0?'✅ ':x.st<0?'❌ ':''}${x.s?`<b>${hx(x.s.replace('USDT',''))}</b> · `:''}${hx(String(x.txt||'').replace(/<[^>]+>/g,''))}</span></div>`}).join(''):'<div class="fn">Алертов пока нет.</div>'}</div>
 <div class="fn">${cfg.strong?'⚡ Включено «Только сильные»: слабые сигналы не всплывают, не звучат и не уходят в Telegram — но в Архиве сохраняются.':'✅/❌ — как такие сигналы отрабатывали у лучшего призрака за 30 дней. Клик по строке — открыть монету.'}</div>`}
function feedToggle(v){const P=$('feedp');P.hidden=v===undefined?!P.hidden:!v;$('bfeed').classList.toggle('on',!P.hidden);if(!P.hidden){const r=$('bfeed').getBoundingClientRect(),w=Math.min(460,innerWidth-24);P.style.top=Math.round(r.bottom+8)+'px';P.style.right='auto';P.style.left=Math.round(Math.max(12,Math.min(innerWidth-w-12,r.right-w)))+'px';feedRender();feedSeen=Date.now();try{localStorage.setItem('feedSeen',feedSeen)}catch(e){erq(e)}feedNew()}}
function easyApply(){document.body.classList.toggle('easy',!!cfg.easy);const b=$('beasy');if(b){b.classList.toggle('on',!!cfg.easy);b.textContent=cfg.easy?'🎓 Просто':'🎓 Про';b.title=cfg.easy?'Простой вид: только главное. Нажмите, чтобы открыть все функции':'Все функции. Нажмите, чтобы оставить только главное'}SG.h1=''}
document.addEventListener('click',e=>{const t=e.target;
 if(t.closest('#bfeed')){feedToggle();return}
 if(t.closest('#beasy,[data-easy]')){cfg.easy=!cfg.easy;save();easyApply();if(cfg.easy)setView('sig');else if(cfg.sgView)sgRender();toast(cfg.easy?'🎓 Простой вид: на главном экране — монеты, на которые стоит посмотреть. Ещё остались график, пампы, призрак и архив. Все функции — той же кнопкой':'🎓 Про: видно всё');return}
 const P=$('feedp');if(!P||P.hidden)return;
 if(t.closest('[data-fstrong]')){cfg.strong=!cfg.strong;save();feedRender();feedNew();toast(cfg.strong?'⚡ Только сильные: слабые сигналы больше не всплывают, не звучат и не уходят в Telegram':'⚡ Показываю все сигналы');return}
 if(t.closest('[data-farc]')){feedToggle(false);try{arShow(true)}catch(er){erq(er)}return}
 const r=t.closest('[data-fs]');if(r){if(r.dataset.fs&&D[r.dataset.fs]){feedToggle(false);try{pick(r.dataset.fs)}catch(er){erq(er)}}return}
 if(!t.closest('#feedp'))feedToggle(false)},true);
// первый вход: ни обучения, ни «Что нового» ещё не видел — начинаем с простого вида. У тех, кто уже пользуется, ничего не меняется
if(cfg.easy==null&&!cfg.tourDone&&!cfg.seenV)cfg.easy=true;
setTimeout(()=>{easyApply();feedNew()},500);
// подсказка при наведении на луч кита: кто, сколько, вход, плечо, ликвидация, PnL
function rTip(t){let e=$('rtip');if(!t){if(e&&!e.hidden)e.hidden=true;return}const ch=$('chart');if(!ch)return;if(!e){e=document.createElement('div');e.id='rtip';ch.appendChild(e)}
 if(e._i!==t.info){e.innerHTML=t.info;e._i=t.info}e.hidden=false;const W=ch.clientWidth,H=ch.clientHeight,w=e.offsetWidth,hh=e.offsetHeight;let x=t.x-w-14,y=t.y+14;if(x<6)x=t.x+14;if(y+hh>H-6)y=Math.max(6,t.y-hh-14);e.style.left=Math.min(W-w-6,x)+'px';e.style.top=y+'px'}
// высота графика из кэша: чтение clientHeight на каждом кадре заставляло браузер пересчитывать раскладку всей страницы — с сессиями график лагал
var TRC={t:-1e9,v:[]},CHH=0,CHRO=null,SESK={k:'',h:''};function ovObst(){const n=performance.now();if(n-TRC.t>700){TRC.t=n;const c=$('chart').getBoundingClientRect();TRC.v=['tools','flw','lsw','prw','imp','lq','bt'].map($).filter(e=>e&&!e.hidden&&!e.classList.contains('gone')).map(e=>[e.id,e.getBoundingClientRect()]).filter(([,r])=>r.width>0&&r.height>0).map(([i,r])=>[r.left-c.left,r.top-c.top,r.width,r.height,i==='tools'&&r.height>r.width]).sort((a,b)=>a[0]-b[0])}return TRC.v||[]}   // панель рисования и окошки поверх графика: подписи плотностей встают правее них   // раз в 0.7 с, а не на каждом кадре
function chH(){if(!CHRO){try{CHRO=new ResizeObserver(()=>{CHH=$('chart').clientHeight});CHRO.observe($('chart'))}catch(e){CHRO=1}}return CHH||(CHH=$('chart').clientHeight)}
