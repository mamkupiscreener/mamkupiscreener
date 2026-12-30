// ===== НАБОРЫ ФИЛЬТРОВ СПИСКА (как шаблоны MetaScalp): сохранить объём, скрытие тяжей, приглушение и сортировку под именем и переключать одним кликом
const FSK=['mvc','mvs','showC','showS','dHide','dnOn','dnN','dmOn','dmV','hideHv'];
function fsGet(){const f={};FSK.forEach(k=>f[k]=cfg[k]);f.sk=sk;f.sd=sd;return f}
const fsSame=f=>FSK.every(k=>JSON.stringify(f[k])===JSON.stringify(cfg[k]))&&f.sk===sk&&f.sd===sd;
function fsRender(){const E=$('fsets');if(!E)return;const L=cfg.fsets||[];const h=L.map((o,i)=>`<button class="${fsSame(o.f)?'on':''}" data-fs="${i}" title="Применить набор: объём от ${o.f.mvc}M${o.f.hideHv?', без тяжей':''}${o.f.sk?', сортировка — '+(NAMES[o.f.sk]||o.f.sk):''}">${hx(o.name)}<i data-fsdel="${i}" title="Удалить набор">✕</i></button>`).join('')+`<button class="fsadd" data-fsadd="1" title="Сохранить текущие фильтры списка (объём, тяжи, приглушение) и сортировку как набор — потом переключать одним кликом">＋ ${L.length?'':'Набор фильтров'}</button>`;if(E._h!==h){E._h=h;E.innerHTML=h}}
function fsApply(i){const o=(cfg.fsets||[])[i];if(!o)return;FSK.forEach(k=>{if(o.f[k]!==undefined)cfg[k]=o.f[k]});if(o.f.sk){sk=o.f.sk;sd=o.f.sd}save();try{volUI();syncBtns();$('bhv').classList.toggle('off',!!cfg.hideHv)}catch(e){erq(e)}dirty=1;fsRender();toast('Набор фильтров «'+o.name+'»')}
{const E=$('fsets');if(E)E.onclick=e=>{const d=e.target.closest('[data-fsdel]');if(d){e.stopPropagation();const i=+d.dataset.fsdel,o=cfg.fsets[i];cfg.fsets.splice(i,1);save();fsRender();toast('Набор «'+o.name+'» удалён');return}
 const a=e.target.closest('[data-fs]');if(a)return fsApply(+a.dataset.fs);if(e.target.closest('[data-fsadd]')){const nm=(prompt('Название набора фильтров',`от ${cfg.mvc}M${cfg.hideHv?' без тяжей':''}`)||'').trim();if(!nm)return;(cfg.fsets=cfg.fsets||[]).push({name:nm.slice(0,24),f:fsGet()});save();fsRender();toast('Набор «'+nm+'» сохранён — переключайте одним кликом над списком')}};setInterval(fsRender,1000)}
function volFill(k){const r=$('rv'+k),v=$('mv'+k);r.style.setProperty('--f',(r.value/(VST.length-1)*100).toFixed(1)+'%');v.style.width=Math.max(1,String(v.value).length)+.3+'ch'}
function volUI(){['c','s'].forEach(k=>{$('mv'+k).value=cfg['mv'+k];$('rv'+k).value=near(cfg['mv'+k]);volFill(k)})}
['c','s'].forEach(k=>{const kk='mv'+k;$('rv'+k).max=VST.length-1;$('rv'+k).oninput=()=>{cfg[kk]=VST[+$('rv'+k).value];$('mv'+k).value=cfg[kk];volFill(k);save();dirty=1};
 $('mv'+k).oninput=()=>{cfg[kk]=parseFloat(String($('mv'+k).value).replace(',','.'))||0;$('rv'+k).value=near(cfg[kk]);volFill(k);save();dirty=1}});volUI();
$('q').onkeydown=e=>{if(e.key==='Enter'&&vis[0]){pick(vis[0]);e.target.blur()}};
// окно на весь экран (сделка призрака, обучение, «Что нового», профиль, игра, вход): клавиши — ему. Раньше ← → в окне сделки листали сделки и заодно меняли таймфрейм графика под ним
const uiOver=()=>['ghm','tour','news','prof','bnn','gamev','login'].some(id=>{const e=$(id);return !!e&&!e.hidden&&e.getClientRects().length>0});
// Esc закрывает верхнее открытое окно — по одному за нажатие (раньше закрывались только настройки)
function escTop(){const V=e=>!!e&&!e.hidden&&e.getClientRects().length>0;if(V($('login')))return false;
 for(const [id,f] of [['gamev',()=>gameClose()],['bnn',e=>{e.hidden=true}],['hlp',e=>{e.hidden=true}],['news',e=>e.querySelector('[data-nwx]').click()],['prof',()=>pfClose()],['cfg',null],['feedp',()=>feedToggle(false)],['dwed',e=>{e.hidden=true}],['layp',e=>{e.hidden=true;$('blay').classList.remove('on')}],['vmenu',e=>{e.hidden=true}]]){const e=$(id);if(V(e)){if(!f)return false;f(e);return true}}return false}
const kc=e=>(e.shiftKey?'Shift+':'')+e.code;let bindSh=false,shT=null;
// сетка и карта плотностей открываются на месте графика: если сверху Лента, Ончейн или другой раздел, сначала закрываем его, иначе клавиша включала их невидимо
const hkHid=()=>['ruView','sgView','rdView','ocView','dosView','ghView','pmView','abView','arView'].some(k=>cfg[k]),hkFree=()=>{if(hkHid())setView('chart')};
function placeRay(){if(!hov)return toast('Наведите курсор на график');const t=hov.time||tOf(hov.pt);if(t==null)return;const pr=snapM(hov.time,hov.y,hov.raw,magFor('ray'));drSnap(sel);(cfg.rays[sel]=cfg.rays[sel]||[]).push({t:t+off(),p:pr});save();lines()}
document.addEventListener('keydown',e=>{
 if(bind){e.preventDefault();if(/^Shift/.test(e.code)){bindSh=true;return}else{bindSh=false;const cb=kc(e);Object.keys(cfg.hk).forEach(k=>{if(k!==bind&&cfg.hk[k]===cb){cfg.hk[k]='';toast('«'+(HKN[k]||k)+'» теперь без клавиши')}});cfg.hk[bind]=cb;toast('Назначено: '+kn(cb));bind=null;save();syncBtns()}cfgUI();return}
 if(/^Shift/.test(e.code)){if(!e.repeat&&cfg.hk.ruler==='Shift'&&cfg.rulM==='hold'&&$('cfg').hidden){clearTimeout(shT);shT=setTimeout(()=>{if(hov)rl={l:hov.l,p:hov.p}},40)}return}
 clearTimeout(shT);if(cfg.hk.ruler==='Shift'&&cfg.rulM==='hold')rl=null;
 if(e.key==='Escape'&&escTop()){e.preventDefault();return}
 const escBound=e.key==='Escape'&&!e.shiftKey&&Object.values(cfg.hk).includes('Escape');
 if(e.key==='Escape'&&!(escBound&&$('cfg').hidden&&!tool&&!rl&&document.activeElement!==$('q'))){closeCfg();tool=null;pend=null;try{rulSet(false)}catch(_){erq(_)}syncBtns();$('chart').classList.remove('arm');$('q').blur();$('q').value='';q='';dirty=1;return}
 const a=document.activeElement,typing=a&&(a.tagName==='TEXTAREA'||a.tagName==='SELECT'||a.isContentEditable||(a.tagName==='INPUT'&&!/checkbox|color|range/.test(a.type)));
 if(!typing&&$('cfg').hidden&&!uiOver()&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.code==='KeyZ'){e.preventDefault();if(!e.repeat)drUndo();return}   // Ctrl+Z — вернуть стёртую линию, уровень или алерт
 if(typing||!$('cfg').hidden||uiOver()||e.ctrlKey||e.metaKey||e.altKey)return;const c=kc(e);
 if(c===cfg.hk.next){e.preventDefault();step(1)}else if(c===cfg.hk.prev){e.preventDefault();step(-1)}
 else if(c===cfg.hk.cfg){e.preventDefault();openCfg()}
 else if(c===cfg.hk.alert){e.preventDefault();setTool('alert')}
 else if(c===cfg.hk.level){e.preventDefault();setTool('level')}
 else if(c===cfg.hk.ray){e.preventDefault();setTool('ray')}
 else if(cfg.hk.tl&&c===cfg.hk.tl){e.preventDefault();setTool('tl')}
 else if(c===cfg.hk.clr){e.preventDefault();/* графика не видно — не стираем с него линии вслепую */if(!hkHid())$('tools').querySelector('[data-tl="clr"]').click()}
 else if(c===cfg.hk.mag){e.preventDefault();$('tools').querySelector('[data-tl="mag"]').click()}
 else if(c===cfg.hk.full){e.preventDefault();$('tools').querySelector('[data-tl="fs"]').click()}
 else if(c===cfg.hk.ruler){e.preventDefault();if(!e.repeat){if(hov)rl={l:hov.l,p:hov.p};else toast('Наведите курсор на график')}}
 else if(c===cfg.hk.grid){e.preventDefault();hkFree();mgToggle('coins')}
 else if(c===cfg.hk.mtfk){e.preventDefault();hkFree();mgToggle('mtf')}
 else if(c===cfg.hk.dmk){e.preventDefault();hkFree();dmToggle()}
 else if(c===cfg.hk.srch){e.preventDefault();const Q=$('q');Q.focus();Q.select()}
 else if((c===cfg.hk.tfn||c===cfg.hk.tfp)&&!cfg.sgView){const B=[...document.querySelectorAll('#tf [data-t]')].filter(b=>b.offsetParent),i=B.findIndex(b=>b.classList.contains('on')),n=B[i+(c===cfg.hk.tfn?1:-1)];if(n){e.preventDefault();n.click()}}   // ← → — таймфрейм, как в других скринерах
 else if(c===cfg.hk.sigk){e.preventDefault();if(cfg.sgView){const s=SG.sel;setView('chart');if(s)pick(s)}else{SG.sel=sel;SG.us=1;setView('sig')}}
 else if(c===cfg.hk.favk){e.preventDefault();const s=hkSym();if(s){const on=!fav.includes(s);fav=on?[...fav,s]:fav.filter(x=>x!==s);save();dirty=1;try{SG.h1=SG.h2='';if(cfg.sgView)sgRender()}catch(_){erq(_)}toast((on?'★ В избранном: ':'Убрана из избранного: ')+s.replace('USDT',''))}}
 else if(c===cfg.hk.ttk){e.preventDefault();const s=hkSym();if(s)tigerSend(s,true)}
 else if(!e.shiftKey&&/^(Digit|Numpad)[1-8]$/.test(e.code)){tf=TFS[+e.code.slice(-1)-1];tfBtns();pick(sel);if(cfg.mgOn&&cfg.mgMode!=='mtf')mgBuild()}
 else if(cfg.typeSearch&&e.key.length===1&&/[\p{L}\p{N}]/u.test(e.key))$('q').focus()});
addEventListener('pointerdown',()=>{try{ac&&ac.resume()}catch(e){erq(e)}});
let orl=null,oHov=null;
// линейку тянут колёсиком (зажал, повёл, отпустил) или левой кнопкой с Shift. Какая кнопка её держит, помним числом из e.buttons: 1 — левая, 4 — колёсико
const rulGo=e=>e.button===1||e.button===0&&e.shiftKey&&cfg.hk.ruler==='Shift'&&cfg.rulM==='drag',rulUp=(e,b)=>e.button===(b===4?1:0);
function oiAt(e){const el=e.target.closest&&e.target.closest('#oip .oc');if(!el)return null;const o=Object.values(oc).find(z=>z.el===el);if(!o)return null;const rc=el.querySelector('.oh').getBoundingClientRect(),x=e.clientX-rc.left,y=e.clientY-rc.top,p=o.se.coordinateToPrice(y);if(p==null)return null;return {o,x,y,p,l:o.ch.timeScale().coordinateToLogical(x)}}
function oiRulDraw(cur){const sv=orl.o.el.querySelector('.oov'),o=orl.o,x1=o.ch.timeScale().logicalToCoordinate(orl.l),y1=o.se.priceToCoordinate(orl.p);if(x1==null||y1==null||!cur){sv.innerHTML='';return}
 const x2=cur.x,y2=cur.y,p2=cur.p,up=p2>=orl.p,c=up?cfg.col.g:cfg.col.r,n=(p2/orl.p-1)*100,a=Math.atan2(y2-y1,x2-x1),L=10,d=p2-orl.p,st=`fill="${c}" stroke="${cfg.col.cb}" stroke-width="3" paint-order="stroke"`,U=cfg.oiUsd?'$':'',W=o.el.clientWidth,tx=x2+10+120>W?x2-130:x2+10;
 sv.innerHTML=rulSvg(x1,y1,x2,y2,c,[pcS(n,2),(d>=0?'+':'−')+U+fm(Math.abs(d))+(cfg.oiUsd?'':' монет')],W,o.el.clientHeight-24)}
function oiRulStart(h,b){oiRulEnd();orl={o:h.o,l:h.l,p:h.p,b:b||0};h.o.ch.applyOptions({handleScroll:false,handleScale:false});oiRulDraw(h)}
function oiRulEnd(){if(!orl)return;orl.o.el.querySelector('.oov').innerHTML='';orl.o.ch.applyOptions({handleScroll:true,handleScale:true});orl=null}
$('oip').addEventListener('mousedown',e=>{if(!rulGo(e))return;const hh=oiAt(e);if(!hh)return;e.preventDefault();e.stopPropagation();oiRulStart(hh,e.button===1?4:1)},true);
addEventListener('mousemove',e=>{const hh=oiAt(e);oHov=hh;if(!orl)return;if(orl.b&&!(e.buttons&orl.b))return oiRulEnd();if(hh&&hh.o===orl.o)oiRulDraw(hh)},true);
addEventListener('mouseup',e=>{if(orl&&orl.b&&rulUp(e,orl.b))oiRulEnd()},true);
addEventListener('keydown',e=>{if(e.key==='Shift'&&!e.repeat&&cfg.hk.ruler==='Shift'&&cfg.rulM==='hold'&&oHov&&!orl)oiRulStart(oHov)});
addEventListener('keyup',e=>{if(e.key==='Shift'&&cfg.rulM==='hold')oiRulEnd()});addEventListener('blur',oiRulEnd);
// та же линейка на маленьких графиках — окна роботов и сделка призрака: зажал колёсико, повёл, отпустил. get() отдаёт [график, свечи]
function whRul(el,get){if(el._whr)return;el._whr=1;let a=null;const sv=document.createElementNS('http://www.w3.org/2000/svg','svg');sv.setAttribute('class','abrul');
 const at=e=>{const [c,s]=get(),r=el.getBoundingClientRect(),ts=c.timeScale(),W=ts.width(),H=r.height-ts.height(),x=Math.max(0,Math.min(W,e.clientX-r.left)),y=Math.max(0,Math.min(H,e.clientY-r.top));return {x,y,W,H,p:s.coordinateToPrice(y),l:ts.coordinateToLogical(x)}};
 const show=e=>{const [c,s]=get(),b=at(e),x1=c.timeScale().logicalToCoordinate(a.l),y1=s.priceToCoordinate(a.p);sv.innerHTML=[x1,y1,b.p].some(v=>v==null)?'':rulSvg(x1,y1,b.x,b.y,b.p>=a.p?cfg.col.g:cfg.col.r,rulTx(a.p,b.p,b.l-a.l,a.st,dp(a.p)),b.W,b.H)};
 const mv=e=>{if(!(e.buttons&4)||!el.isConnected)return end();try{show(e)}catch(_){end()}},up=e=>{if(e.button===1)end()};
 const end=()=>{a=null;sv.innerHTML='';removeEventListener('mousemove',mv,true);removeEventListener('mouseup',up,true);removeEventListener('blur',end);removeEventListener('wheel',whHeld,{capture:true})};
 el.addEventListener('mousedown',e=>{if(e.button!==1)return;e.preventDefault();e.stopPropagation();end();try{const b=at(e),K=get()[1].data(),n=K.length;if(b.p==null||b.l==null||n<2)return;b.st=1/0;/* длина свечи — наименьший шаг: перед живой свечой бывает пропуск */for(let i=Math.max(1,n-20);i<n;i++)b.st=Math.min(b.st,K[i].time-K[i-1].time);a=b;el.appendChild(sv);show(e)}catch(_){return end()}
  addEventListener('mousemove',mv,true);addEventListener('mouseup',up,true);addEventListener('blur',end);addEventListener('wheel',whHeld,{passive:false,capture:true})},true)}
let rDrag=0,rulArm=false;const cEl=$('chart');function rulSet(v){rulArm=v;const b=$('tools').querySelector('[data-tl="ruler"]');if(b)b.classList.toggle('on',v);cEl.classList.toggle('arm',v)}
function rawHov(e){const rc=cEl.getBoundingClientRect(),x=e.clientX-rc.left,y=e.clientY-rc.top,pr=cs.coordinateToPrice(y);if(pr==null)return;const ts=chart.timeScale(),l=ts.coordinateToLogical(x);
 hov=Object.assign(hov||{},{x,y,raw:pr,p:snapM(hov&&hov.time,y,pr,cfg.mag),l})}
// ПАЛЕЦ: линейка (раньше на телефоне кнопка включалась, а мерить было нечем) и удаление одной линии долгим нажатием — на айфоне правой кнопки нет вовсе.
// Замер остаётся на графике после отпускания: под пальцем цифр не видно. Убирает его следующее касание
let tRul=0,lpT=0,lpX=0,lpY=0;const tPt=e=>{const t=e.touches[0]||e.changedTouches[0];return {clientX:t.clientX,clientY:t.clientY}};
cEl.addEventListener('touchstart',e=>{tchAt=Date.now();clearTimeout(lpT);if(tRul===2)tRulOff();if(e.touches.length!==1){if(tRul===1)tRulEnd();return}const q=tPt(e);
 if(rulArm){rawHov(q);if(!hov||hov.l==null)return;e.preventDefault();e.stopPropagation();rulSet(false);rl={l:hov.l,p:hov.p,e:{l:hov.l,p:hov.p},k:sel+tf};tRul=1;document.body.classList.add('rulon');return}
 if(tool)return;const rc=cEl.getBoundingClientRect(),x=q.clientX-rc.left,y=q.clientY-rc.top;lpX=q.clientX;lpY=q.clientY;if(drHit(x,y))lpT=setTimeout(()=>{tchAt=Date.now();const h=drHit(x,y);if(h)drAsk(h)},550)},{capture:true,passive:false});
cEl.addEventListener('touchmove',e=>{tchAt=Date.now();const q=tPt(e);if(tRul===1){e.preventDefault();e.stopPropagation();rawHov(q);if(hov&&hov.l!=null&&rl)rl.e={l:hov.l,p:hov.p};return}if(Math.hypot(q.clientX-lpX,q.clientY-lpY)>8)clearTimeout(lpT)},{capture:true,passive:false});
function tRulEnd(){tRul=rl&&rl.e&&Math.abs(rl.e.l-rl.l)+Math.abs(rl.e.p/rl.p-1)*1e3>.5?2:0;if(!tRul)tRulOff()}
function tRulOff(){tRul=0;rl=null;document.body.classList.remove('rulon')}
for(const t of ['touchend','touchcancel'])cEl.addEventListener(t,e=>{tchAt=Date.now();clearTimeout(lpT);if(tRul===1){e.preventDefault();e.stopPropagation();tRulEnd()}},{capture:true,passive:false});
// удаляем не сразу, а по кнопке: палец на графике держат и просто чтобы посмотреть свечу
function drAsk(h){const L=drL(h[0]),it=L[h[1]],id=JSON.stringify(it),pr=v=>ghP(v),t={tl:()=>'Наклонный уровень',lv:()=>'Уровень '+pr(it),ry:()=>'Луч '+pr(it.p),al:()=>'Алерт на '+pr(it.p)}[h[0]]();try{navigator.vibrate&&navigator.vibrate(15)}catch(e){erq(e)}
 document.querySelectorAll('#toasts .drq').forEach(b=>b.closest('.ts').remove());toast(t,null,6000);const T=$('toasts').lastChild;if(!T)return;const b=document.createElement('button');b.type='button';b.className='tsu blu drq';b.textContent='Удалить';
 b.onclick=e=>{e.stopPropagation();T.remove();const i=drL(h[0]).findIndex(x=>JSON.stringify(x)===id);if(i>=0)drDel([h[0],i])};T.classList.add('tsf');T.appendChild(b)}
// пальцем двигается то же, что и мышью: перегородка под графиком и окошки «Поток», «Лонги и шорты», «Принты» (планшет). Слушаем сам элемент под пальцем: окошко перерисовывается каждую секунду, и касание иначе терялось
document.addEventListener('touchstart',e=>{const T=e.target,h=e.touches.length===1&&T.closest&&T.closest('#hs,#flw .flh,#lsw .lsh,#prw .flh');if(!h||T.closest('button'))return;
 const go=(t,ev,to)=>{const q=tPt(ev);to.dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true,button:0,buttons:t==='mouseup'?0:1,clientX:q.clientX,clientY:q.clientY}))},mv=ev=>{ev.preventDefault();go('mousemove',ev,document.body)},up=ev=>{T.removeEventListener('touchmove',mv);T.removeEventListener('touchend',up);T.removeEventListener('touchcancel',up);go('mouseup',ev,document.body)};
 T.addEventListener('touchmove',mv,{passive:false});T.addEventListener('touchend',up);T.addEventListener('touchcancel',up);go('mousedown',e,h)},{passive:true});
// ===== АЛЕРТ НА ЦЕНУ ТЯНУТ МЫШЬЮ: взяли линию (или её ценник на шкале) левой кнопкой — цена едет за курсором, отпустили — алерт стоит на новой цене. Esc — вернуть, Ctrl+Z — отменить
const alDrO=()=>({price:ALD.p,color:cfg.col.a,lineVisible:true,lineWidth:2,lineStyle:2});
function alNear(e){if(!alPL.size||tool||rulArm||rDrag)return null;const rc=cEl.getBoundingClientRect(),x=e.clientX-rc.left,y=e.clientY-rc.top;let W=0,h=0;try{W=chart.timeScale().width();h=chart.timeScale().height()}catch(er){erq(er);return null}
 if(x<0||y<0||x>rc.width||y>rc.height-h)return null;const ax=x>W;let b=null,bd=ax?9:5;if(!ax&&cfg.alSt==='axis')return null;for(const a of alPL.keys()){const c=cs.priceToCoordinate(a.p);if(c!=null&&Math.abs(c-y)<=bd){bd=Math.abs(c-y);b=a}}return b}
const alCur=v=>{if(cEl.classList.contains('alh')!==v)cEl.classList.toggle('alh',v)},alWh=e=>{e.preventDefault();e.stopPropagation()};
function alDrEnd(ok){const g=ALD;if(!g)return;ALD=null;removeEventListener('wheel',alWh,true);document.body.classList.remove('aldr');alCur(false);let i=cfg.al.indexOf(g.a);if(i<0)i=cfg.al.findIndex(a=>a.s===g.a.s&&a.p===g.a.p);if(i<0)return lines();const a=cfg.al[i],d=D[a.s];
 if(ok&&g.mv&&g.p!==a.p){drSnap(a.s);const c=d?d.p:g.p;a.p=g.p;a.dir=g.p>c?'up':'dn';ALF.delete(a.s+'|'+a.p);save();lines();toastUndo('Алерт '+a.s.replace('USDT','')+' теперь на '+a.p.toFixed(dp(c)));return}
 /* вернули на место, а цена успела пройти уровень, пока алерт держали */if(d&&(a.dir==='up'?d.p>=a.p:a.dir==='dn'&&d.p<=a.p)){cfg.al.splice(i,1);alHit(a,d,'');save()}lines()}
cEl.addEventListener('mousedown',e=>{if(e.button!==0||rulGo(e))return;const a=alNear(e);if(!a)return;e.preventDefault();e.stopPropagation();ALD={a,p:a.p,y:e.clientY,mv:0};addEventListener('wheel',alWh,{capture:true,passive:false})},true);
addEventListener('mousemove',e=>{if(!ALD){if(!e.buttons)alCur(cEl.contains(e.target)&&!!alNear(e));return}if(!(e.buttons&1)||ALD.a.s!==sel)return alDrEnd(false);if(!ALD.mv&&Math.abs(e.clientY-ALD.y)<3)return;
 const rc=cEl.getBoundingClientRect(),p=cs.coordinateToPrice(Math.max(2,Math.min(rc.height-chart.timeScale().height()-2,e.clientY-rc.top)));if(!(p>0))return;ALD.mv=1;ALD.p=+p.toFixed(dp(D[sel]?D[sel].p:p));document.body.classList.add('aldr');const l=alPL.get(ALD.a);if(l)l.applyOptions(alDrO())},true);
addEventListener('mouseup',e=>{if(ALD&&e.button===0)alDrEnd(true)},true);addEventListener('blur',()=>alDrEnd(false));
addEventListener('keydown',e=>{if(ALD&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();alDrEnd(false)}},true);
// ===== ВСПЛЫВАЮЩИЕ АЛЕРТЫ ТОЖЕ МОЖНО ПЕРЕТАЩИТЬ: место общее для всех карточек. cfg.ctAt={x — середина в долях окна, v: 't'|'b' — от какого края держим, y}. Отпустили у обычного места — вернулись туда
let ctDg=null;const ctBig=()=>innerWidth>800&&innerHeight>500,CTD=['left','top','bottom','transform'];
function ctPlace(at){const C=$('ctoasts'),o=at||cfg.ctAt;if(!C)return;if(!o||!ctBig()){CTD.forEach(k=>C.style.removeProperty(k));return}const w=C.offsetWidth,h=C.offsetHeight,set=(k,v)=>C.style.setProperty(k,v,'important'),y=Math.round(Math.max(8,Math.min(innerHeight-h-8,o.y*innerHeight)))+'px';
 set('left',Math.round(Math.max(w/2+8,Math.min(innerWidth-w/2-8,o.x*innerWidth)))+'px');set('transform','translateX(-50%)');set('top',o.v==='b'?'auto':y);set('bottom',o.v==='b'?y:'auto')}
{const C=$('ctoasts');new MutationObserver(()=>{for(const e of C.children)if(!e.title)e.title='Тяните, чтобы переместить';if(cfg.ctAt)ctPlace()}).observe(C,{childList:true});addEventListener('resize',()=>ctPlace());
 C.addEventListener('mousedown',e=>{if(e.button||!e.target.closest('.ct')||e.target.closest('button,a')||!ctBig())return;e.preventDefault();const r=C.getBoundingClientRect();ctDg={x:e.clientX,y:e.clientY,l:r.left+r.width/2,t:r.top,b:r.bottom,mv:0}});
 addEventListener('mousemove',e=>{const g=ctDg;if(!g)return;if(!(e.buttons&1))return ctEnd();const dx=e.clientX-g.x,dy=e.clientY-g.y;if(!g.mv&&Math.hypot(dx,dy)<5)return;g.mv=1;document.body.classList.add('ctdr');const x=(g.l+dx)/innerWidth,lo=g.t+dy+(g.b-g.t)/2>innerHeight/2;g.at={x,v:lo?'b':'t',y:(lo?innerHeight-g.b-dy:g.t+dy)/innerHeight};ctPlace(g.at)},true);
 function ctEnd(){const g=ctDg;ctDg=null;if(!g||!g.mv)return;document.body.classList.remove('ctdr');const r=C.getBoundingClientRect();ctPlaceDef();const q=C.getBoundingClientRect();if(Math.hypot(r.left+r.width/2-q.left-q.width/2,r.top-q.top)<40)delete cfg.ctAt;else cfg.ctAt=g.at;ctPlace();save()}
 function ctPlaceDef(){CTD.forEach(k=>C.style.removeProperty(k))}
 addEventListener('mouseup',()=>{if(!ctDg)return;if(ctDg.mv){/* это было перетаскивание, а не клик по карточке: монету не открываем */const st=e=>{e.stopPropagation();e.preventDefault()};addEventListener('click',st,{capture:true,once:true});setTimeout(()=>removeEventListener('click',st,true),50)}ctEnd()},true);if(cfg.ctAt)ctPlace()}
function rulEnd(){if(!rDrag)return;rDrag=0;rl=null;chart.applyOptions({handleScroll:true,handleScale:true})}
cEl.addEventListener('mousedown',e=>{const arm=rulArm&&e.button===0;if(tool&&e.button===0||!arm&&!rulGo(e))return;rawHov(e);if(!hov)return;e.preventDefault();e.stopPropagation();if(arm)rulSet(false);
 rDrag=e.button===1?4:1;rl={l:hov.l,p:hov.p};chart.applyOptions({handleScroll:false,handleScale:false})},true);
addEventListener('mousemove',e=>{if(!rDrag)return;/* кнопку отпустили за окном браузера */if(!(e.buttons&rDrag))return rulEnd();rawHov(e)},true);
addEventListener('mouseup',e=>{if(rDrag&&rulUp(e,rDrag))rulEnd()},true);addEventListener('beforeunload',save);addEventListener('keyup',e=>{if(bind&&bindSh&&/^Shift/.test(e.code)){Object.keys(cfg.hk).forEach(k=>{if(k!==bind&&cfg.hk[k]==='Shift')cfg.hk[k]=''});cfg.hk[bind]='Shift';toast('Назначено: Shift');bind=null;bindSh=false;save();cfgUI();return}
 if(/^Shift/.test(e.code)){clearTimeout(shT);if(cfg.hk.ruler==='Shift'&&cfg.rulM==='hold')rl=null}
 if(rl&&e.code===cfg.hk.ruler.replace('Shift+',''))rl=null});addEventListener('blur',()=>{rl=null;rulEnd()});
const BOT_NAME='';const WORKER_URL='https://mamkupi.maxim-d6.workers.dev';
const BOT_ID='9226149047';
async function botName(){if(BOT_NAME&&BOT_ID)return BOT_NAME;if(cfg.botName&&cfg.botId)return cfg.botName;if(!tgTok())return BOT_NAME||'';try{const r=await(await fetch(`https://api.telegram.org/bot${tgTok()}/getMe`)).json();if(r.ok){cfg.botName=r.result.username;cfg.botId=r.result.id;save();return cfg.botName}}catch(e){erq(e)}return BOT_NAME||''}
const botId=()=>BOT_ID||cfg.botId||(tgTok().split(':')[0]||'');
async function tgCheck(u){if(!tgTok()||!u.hash)return true;try{const e=new TextEncoder(),key=await crypto.subtle.digest('SHA-256',e.encode(tgTok())),k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const dc=Object.keys(u).filter(x=>x!=='hash').sort().map(x=>x+'='+u[x]).join('\n'),s=await crypto.subtle.sign('HMAC',k,e.encode(dc)),hx2=[...new Uint8Array(s)].map(b=>b.toString(16).padStart(2,'0')).join('');return hx2===u.hash}catch(e){return true}}
window.onTelegramAuth=async u=>{if(!(await tgCheck(u))){$('lgmsg').textContent='Подпись Telegram не сошлась. Попробуйте ещё раз.';return}
 cfg.auth=u;if(WORKER_URL){fetch(WORKER_URL+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({auth:u})}).catch(()=>{});cfg.tgOn=true;cfg.tgMode='bot'}cfg.user={id:u.id,name:[u.first_name,u.last_name].filter(Boolean).join(' '),un:u.username||'',ph:u.photo_url||'',at:u.auth_date};if(!cfg.tgC)cfg.tgC=String(u.id);if(tgTok()&&tgChat())cfg.tgOn=true;save();meUI();$('login').hidden=true;toast('Вы вошли как '+cfg.user.name)};
function meUI(){const u=cfg.user,b=$('me');if(!u){b.hidden=true;return}b.hidden=false;const L=pfLevel();b.innerHTML=frameHTML(frSel(L),avHTML(36),36)+`<span class="melv">${L}</span>`;b.title=u.name+(u.un?' (@'+u.un+')':'')+' · уровень '+L+' — нажмите, чтобы открыть профиль'}
// перевели часы (осенью время идёт назад на час) или ноутбук сменил пояс: новые свечи оказывались «раньше» последней и график замирал — загружаем его заново
let offW=off();function offChk(){const o=off();if(o===offW)return;offW=o;lastOI='';if(sel)pick(sel);if(cfg.mgOn)mgBuild(1)}setInterval(offChk,5000);
