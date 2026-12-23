// ===== ЛИСТИНГИ И ДЕЛИСТИНГИ: анонсы Binance, Bybit, OKX и Upbit собирает сервер 24/7 (в Telegram шлёт сам), скринер показывает их всплывашкой;
// новые фьючерсы Binance скринер видит сам — по списку контрактов (в том числе ещё не начавшие торговаться)
const LSTK={new:['🆕','Листинг'],del:['⛔','Делистинг'],warn:['⚠️','Предупреждение о делистинге'],ok:['✅','Снято предупреждение о делистинге'],fut:['🆕','Новый фьючерс']};
function lstAlert(a){const K=LSTK[a.kind]||LSTK.new,cs=a.coins||[],c=cs[0]||'',s=c&&D[c+'USDT']?c+'USDT':'',txt=`${K[1]} на ${a.ex}${cs.length?': '+cs.slice(0,8).join(', ')+(cs.length>8?' и ещё '+(cs.length-8):''):''}`;
 for(const x of a.L||[a])try{const q=x.coins||[],c1=q[0]||'';arch('lst',c1&&D[c1+'USDT']?c1+'USDT':'',`${K[1]} на ${x.ex}${q.length?': '+q.join(', '):''} — ${x.title}`,a.kind==='del'||a.kind==='warn'?-1:1)}catch(e){erq(e)}toast(`${K[0]} ${txt}${a.kind==='fut'?' · '+a.title:''}`,s||undefined,20000);try{sfx(cfg.sAl)}catch(e){erq(e)}if(cfg.lstVoice!==false)try{say(K[1]+' на '+a.ex.replace(' Futures','')+(c?', '+c:''))}catch(e){erq(e)}}
const LSM={a:{},b:{}};   // запас в памяти: если память браузера заполнена, один листинг не должен звенеть каждую минуту
async function lstPoll(){if(!WORKER_URL||cfg.lstOn===false||!mkLead)return;try{const r=await(await fetch(WORKER_URL+'/lst',{cache:'no-store'})).json();HLT.srv=Date.now();const L=(r&&r.items)||[];const S=Object.assign(lsGet('lsts',{}),LSM.a);const first=!Object.keys(S).length;const now=Date.now(),G=[];
 for(const a of L.slice().reverse()){if(S[a.id])continue;S[a.id]=now;if(!first&&+a.t>0&&now-a.t<3*3600e3&&(a.coins||[]).length){const g=G.find(x=>x.ex===a.ex&&x.kind===a.kind);if(g){g.L.push(a);g.coins=[...new Set(g.coins.concat(a.coins))]}else G.push({...a,L:[a]})}}/* 7 монет одной биржи — одна всплывашка и одна фраза, в архиве все по отдельности */G.forEach(lstAlert);for(const k in S)if(now-S[k]>40*864e5)delete S[k];LSM.a=S;localStorage.setItem('lsts',JSON.stringify(S))}catch(e){erq(e)}}
async function lstFut(){if(cfg.lstOn===false||!mkLead||window.bnBan&&bnBan())return;try{const r=await j(F+'/fapi/v1/exchangeInfo'),now=Date.now();if(!r||!Array.isArray(r.symbols)||r.symbols.length<100)return;const S=Object.assign(lsGet('lstf',{}),LSM.b);const first=!Object.keys(S).length;
 for(const x of r.symbols){if(x.quoteAsset!=='USDT'||x.contractType!=='PERPETUAL'||S[x.symbol])continue;const ob=+x.onboardDate||0,pend=x.status==='PENDING_TRADING',fresh=x.status==='TRADING'&&now-ob<24*3600e3;S[x.symbol]=1;
  if(!first&&(pend||fresh))lstAlert({ex:'Binance Futures',kind:'fut',coins:[x.baseAsset],title:pend?(ob>now?'торги с '+new Date(ob).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'скоро начнутся торги'):'уже торгуется'})}
 LSM.b=S;localStorage.setItem('lstf',JSON.stringify(S))}catch(e){erq(e)}}
setTimeout(lstPoll,9000);setInterval(lstPoll,60000);setTimeout(lstFut,20000);setInterval(lstFut,10*6e4);
// ===== КАСКАД ЛИКВИДАЦИЙ: по монете за короткое время выбило лонгов или шортов больше порога
const LC={},LCAL={};const lcNeed=()=>cfg.lqOn||cfg.lcOn!==false;
function lcThr(s){const d=D[s];return Math.max(cfg.lcUsd||250000,d&&d.vol?d.vol*.0003:0)}
function lcAdd(s,side,usd,t){if(cfg.lcOn===false||!(usd>0)||!D[s])return;const a=LC[s]||(LC[s]=[]),now=Date.now(),w=(cfg.lcW||30)*1000;a.push([t||now,side,usd]);while(a.length&&a[0][0]<now-w)a.shift();
 let sum=0,n=0;for(const x of a)if(x[1]===side){sum+=x[2];n++}if(sum<lcThr(s))return;const k=s+side;if(LCAL[k]&&now-LCAL[k]<10*6e4)return;if(Object.values(LCAL).filter(t=>now-t<6e4).length>=3)return;LCAL[k]=now;lcAlert(s,side,sum,n)}   // на обвале рынка — не больше трёх каскадов в минуту
function lcAlert(s,side,sum,n){const c=s.replace('USDT',''),lg=side==='SELL',who=lg?'лонгов':'шортов',dir=lg?-1:1,w=cfg.lcW||30,txt=`Каскад ликвидаций ${who}: $${fm(sum)} за ${w} с`;
 arch('lc',s,txt,dir);toast(`💥 ${c} — ${txt}`,s,15000);if(cfg.lcSnd!==false){try{sfx(lg?cfg.sDn:cfg.sUp);say(c+', каскад ликвидаций '+who)}catch(e){erq(e)}}
 if(cfg.lcTg!==false&&D[s]){try{const cc=tgCard(D[s],`💥 <code>${hx(c)}</code> каскад ликвидаций <b>${who}</b> — $${fm(sum)} за ${w} с\n${lg?'Цену продавливают вниз и выбивают лонги — после каскада часто бывает отскок':'Цену выносят вверх и выбивают шорты — после каскада часто бывает откат'}`);tgSend(cc.text,0,cc.kb,'lc')}catch(e){erq(e)}}}
function lqSync(){$('lq').hidden=!cfg.lqOn;$('blq').classList.toggle('on',cfg.lqOn);
 if(lcNeed()&&!lw&&wsOk('lq')){lw=new WebSocket(W+'/ws/!forceOrder@arr');lw.onmessage=e=>{HLT.lq=Date.now();try{const o=JSON.parse(e.data).o,u=+o.ap*+o.z||+o.p*+o.q;if(o.s&&!D[o.s]){const m=/^([A-Z0-9]+)USD_?(PERP|\d{6})?$/.exec(o.s);if(m&&D[m[1]+'USDT'])o.s=m[1]+'USDT';else return}   // монет-маржинальные контракты (BTCUSD_PERP) — к обычной монете; чего нет в списке — пропускаем
try{lcAdd(o.s,o.S,u,o.T)}catch(_){erq(_)}try{whyLiq(o.s,o.S,u,o.T)}catch(_){erq(_)}try{lqmLiq(o.s,o.S,u,o.T)}catch(_){erq(_)}if(!cfg.lqOn||!(u>=cfg.lqMin))return;const ev={t:o.T,s:o.s,side:o.S,usd:u};lqs.unshift(ev);if(o.s===sel&&cfg.sLq!=='none')sfx(cfg.sLq);if(lqs.length>200)lqs.pop();(LQ[o.s]=LQ[o.s]||[]).push(ev);if(LQ[o.s].length>300)LQ[o.s].shift();lqDirty=1}catch(_){erq(_)}};lw.onclose=e=>{lw=null;if(lcNeed())setTimeout(lqSync,wsBack('lq',2000,e))}}
 else if(!lcNeed()&&lw){const w=lw;lw=null;w.onclose=null;w.close()}
 lqRender();marks()}
function spc(){const ts=chart.timeScale(),a=ts.timeToCoordinate(lastT),b=ts.timeToCoordinate(prevT);return a!=null&&b!=null&&a!==b?a-b:null}
function xOf(t){const ts=chart.timeScale(),x=ts.timeToCoordinate(t);if(x!=null)return x;if(t<firstT)return 0;const a=ts.timeToCoordinate(lastT),s=spc();return a!=null&&s?a+(t-lastT)/TSEC[tf]*s:null}
function tOf(p){if(p.time)return p.time;const a=chart.timeScale().timeToCoordinate(lastT),s=spc();return a!=null&&s?lastT+Math.max(1,Math.round((p.point.x-a)/s))*TSEC[tf]:null}
const RUKB={'Й':'Q','Ц':'W','У':'E','К':'R','Е':'T','Н':'Y','Г':'U','Ш':'I','Щ':'O','З':'P','Ф':'A','Ы':'S','В':'D','А':'F','П':'G','Р':'H','О':'J','Л':'K','Д':'L','Я':'Z','Ч':'X','С':'C','М':'V','И':'B','Т':'N','Ь':'M'};
const qNorm=s=>String(s||'').toUpperCase().replace(/[А-ЯЁ]/g,c=>RUKB[c]||'').replace(/[^A-Z0-9]/g,'');
function chMode(){return cfg.chMode||(cfg.absSort===false?'plain':'split')}
function rows(){const u=qNorm(q),HVL=cfg.hideHv&&!u?hvList():null;
 let a=Object.values(D).filter(d=>u?d.s.replace('USDT','').includes(u):(fav.includes(d.s)||(d.vol>=(isEq(d.s)?cfg.mvs:cfg.mvc)*1e6&&!cfg.bl.includes(d.s)&&(isEq(d.s)?cfg.showS:cfg.showC)&&!(HVL&&HVL.has(d.s)))));
 const chm=chMode(),sv=d=>{const v=d[sk];if(v==null||!isFinite(v))return -1e9;return chm==='abs'&&/^ch/.test(sk)?Math.abs(v):v};
 /* «рост сверху, падение снизу» (просьба 21.12): сначала выросшие — от самого сильного роста, ниже упавшие — от самого сильного падения. Повторный клик — наоборот */
 if(chm==='split'&&/^ch/.test(sk)){const gv=d=>{const v=d[sk];return v==null||!isFinite(v)?null:v},up=sd<0;a.sort((x,y)=>{const p=gv(x),q2=gv(y);if(p==null||q2==null)return (p==null)-(q2==null);const gx=(p>=0)===up?0:1,gy=(q2>=0)===up?0:1;if(gx!==gy)return gx-gy;return (p>=0?q2-p:p-q2)})}
 else a.sort((x,y)=>sk==='s'?x.s.localeCompare(y.s)*-sd:(sv(x)-sv(y))*sd);
 a=[...a.filter(d=>fav.includes(d.s)),...a.filter(d=>!fav.includes(d.s))];if(u){const pr=d=>{const c=d.s.replace('USDT','');return c===u?0:c.startsWith(u)?1:kx(c).b.startsWith(u)?2:3};a.sort((x,y)=>pr(x)-pr(y))}return a}
$('list').addEventListener('scroll',e=>{const L=e.currentTarget;L.style.setProperty('--sl',L.scrollLeft+'px');dirty=1},{passive:true});
let swMin=300,swMT=0;
function swNeed(){const L=$('list'),S=$('side'),T=L.querySelector('table');if(!T||!S.offsetWidth||!L.clientWidth||L.style.display==='none')return swMin;/* список скрыт (режим «Ерши») — мерить нечего, иначе панель раздувалась бы с каждым замером */const w0=T.style.width;T.style.width='max-content';const tw=T.offsetWidth;T.style.width=w0;const cs=getComputedStyle(L),pd=parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight);const z=+L.style.zoom||1;swMin=Math.max(300,Math.min(innerWidth-300,Math.ceil((tw+pd)*z+(S.offsetWidth-L.clientWidth*z)+4)));return swMin}
// файлом с настройками часто делятся, поэтому вход в аккаунт, ключи бирж и токен бота в него не попадают
const BAKK=['cfg','fav','pf','arc','bgimg','oiacc'],BAKNO=SYKEEP.concat('esKey'),BAKIMG=/^data:image\/(png|jpe?g|webp|gif|avif);base64,[\w+/=]+$/;
// настройки наружу — всегда без входа в Telegram, токена бота и ключей бирж
const cfgOut=()=>{const c=Object.assign({},cfg);BAKNO.forEach(k=>delete c[k]);return c};
function bakObj(){try{save()}catch(e){erq(e)}const o={app:'mamkupiscreener',v:1,t:Date.now(),ls:{}};BAKK.forEach(k=>{let v=localStorage.getItem(k);if(v==null)return;if(k==='cfg'){const c=JSON.parse(v);BAKNO.forEach(x=>delete c[x]);v=JSON.stringify(c)}o.ls[k]=v});return o}
async function b64z(s){const st=new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'));const b=new Uint8Array(await new Response(st).arrayBuffer());let r='';for(let i=0;i<b.length;i+=8192)r+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(r).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function unb64z(t){const s=atob(t.replace(/-/g,'+').replace(/_/g,'/')),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text()}
async function bakLink(){try{const o=bakObj();let z=await b64z(JSON.stringify(o));if(z.length>1.5e6&&o.ls.bgimg){delete o.ls.bgimg;z=await b64z(JSON.stringify(o));toast('Фон слишком большой для переноса — загрузите его заново')}location.href=SITE+'#bak='+z}catch(e){toast('Не получилось: '+e.message+'. Используйте «Скачать файл настроек»')}}
// ссылку с настройками мог прислать кто угодно — без согласия ничего не меняем
async function bakHash(){const m=location.hash.match(/^#bak=([A-Za-z0-9_-]+)/);if(!m)return;history.replaceState(null,'',location.pathname);let o;try{o=JSON.parse(await unb64z(m[1]))}catch(e){toast('Не удалось перенести настройки');return}
 if(confirm('Эта ссылка заменит ваши настройки, избранное, уровни и архив алертов.\n\nСоглашайтесь, только если вы сами сейчас нажали «Перенести на новый адрес». Если ссылку вам прислали — нажмите «Отмена».'))bakApply(o)}
document.addEventListener('click',e=>{const t=e.target;if(t.closest('[data-bakx]')){e.stopPropagation();bakExport()}else if(t.closest('[data-baki]')){e.stopPropagation();let f=$('bakf2');if(!f){f=document.createElement('input');f.type='file';f.id='bakf2';f.accept='.json,application/json';f.hidden=true;document.body.appendChild(f);f.onchange=()=>{bakImport(f.files[0]);f.value=''}}f.click()}else if(t.closest('[data-bakl]')){e.stopPropagation();bakLink()}},true);
function bakExport(){const o=bakObj();const b=new Blob([JSON.stringify(o)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='mamkupi-settings-'+new Date(Date.now()).toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);toast('Файл настроек сохранён в «Загрузки»')}
function bakImport(f){if(!f)return;const rd=new FileReader();rd.onload=()=>{try{bakApply(JSON.parse(rd.result))}catch(e){toast('Это не файл настроек скринера')}};rd.readAsText(f)}
// файл мог быть подделан: знаки разметки в текстах заменяем похожими, фон берём, только если это правда картинка, вход и ключи всегда остаются свои
const bakTxt=v=>typeof v==='string'?v.replace(/</g,'‹').replace(/>/g,'›').replace(/"/g,'”'):Array.isArray(v)?v.map(bakTxt):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>k!=='__proto__').map(([k,x])=>[bakTxt(k),bakTxt(x)])):v;
function bakPick(o){if(!o||o.app!=='mamkupiscreener'||!o.ls||!o.ls.cfg)throw new Error('не файл настроек');const put={};const cur=lsGet('pf',{});
 for(const k of BAKK){const v=o.ls[k];if(typeof v!=='string')continue;if(k==='bgimg'){if(BAKIMG.test(v))put[k]=v;continue}
  let x=null;try{x=bakTxt(JSON.parse(v))}catch(e){erq(e)}if(!x||typeof x!=='object'||Array.isArray(x)!==(k==='fav'||k==='arc')){if(k==='cfg')throw new Error('не файл настроек');continue}
  if(k==='cfg'){BAKNO.forEach(n=>{if(cfg[n]!=null)x[n]=cfg[n];else delete x[n]});x.seenV=APPV}if(k==='pf'&&(cur.sec||0)>(x.sec||0))continue;put[k]=JSON.stringify(x)}
 return put}
function bakApply(o){let put;try{put=bakPick(o)}catch(e){toast('Это не файл настроек скринера');return}
 try{for(const k in put)localStorage.setItem(k,put[k])}catch(e){erq(e)}Storage.prototype.setItem=function(){};   // до перезагрузки ничего больше не пишем, иначе старые настройки легли бы поверх новых
 toast('Настройки перенесены — перезагружаю…');setTimeout(()=>location.reload(),900)}
setTimeout(bakHash,300);addEventListener('hashchange',bakHash);
if(location.hostname==='imam222322.github.io')setTimeout(()=>{const b=document.createElement('div');b.id='updb';b.innerHTML='<b>✦ Скринер переехал на новый адрес</b><span>Нажмите — все ваши настройки, избранное и уровни перенесутся туда сами</span><button>Перенести</button>';b.onclick=bakLink;document.body.appendChild(b)},1500);
function lzApply(){const z=Math.max(.6,Math.min(1.6,cfg.lz||1));$('list').style.zoom=z;$('list')._rh=0;const v=$('lzv');if(v)v.textContent=Math.round(z*100)+'%';swMT=0;try{fit(1)}catch(e){erq(e)}}
function lzSet(z){cfg.lz=Math.round(Math.max(.6,Math.min(1.6,z))*20)/20;save();lzApply()}
$('lzc').addEventListener('click',e=>{const b=e.target.closest('[data-lz]');if(b)lzSet((cfg.lz||1)+(b.dataset.lz==='+'?.05:-.05));else if(e.target.id==='lzv')lzSet(1)});
$('list').addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();lzSet((cfg.lz||1)+(e.deltaY<0?.05:-.05))},{passive:false});
setTimeout(lzApply,0);
// ширину списка пересчитываем только когда что-то поменялось (колонки, масштаб, число строк, окно) или раз в 15 с:
// пересчёт заставляет браузер заново раскладывать всю таблицу — на 400+ монетах это была главная нагрузка
let swSig='';// подгонка ширины списка заставляет браузер заново раскладывать всю таблицу (400+ строк — десятки мс). Раньше — на каждом обновлении списка, теперь — когда что-то поменялось или раз в 5 с
let fitSig='',fitT=0;
function fit(force){const L=$('list'),S=$('side');if(L.style.display==='none')return;const nw=Date.now(),sig=cfg.cols.join()+'|'+(cfg.lz||1)+'|'+vis.length+'|'+innerWidth+'|'+cfg.sw+'|'+(cfg.skin||'')+'|'+(cfg.fs||'')+'|'+(cfg.ff||'');if(!force&&sig===fitSig&&nw-fitT<5000&&!(nw-fitT>800&&L.scrollWidth>L.clientWidth+1&&Math.abs(L.scrollWidth-(L._sw||0))>1))return;fitSig=sig;fitT=nw;/* таблица стала шире панели (подгрузились NATR, сделки) — расширяем сразу, а не через 5 с */const sl=L.scrollLeft;S.classList.remove('cmp','cmp2');
 if(sig!==swSig||nw-swMT>15000||(L.scrollWidth>L.clientWidth+1&&nw-swMT>800&&Math.abs(L.scrollWidth-(L._sw0||0))>1)){L._sw0=L.scrollWidth;swSig=sig;swMT=nw;swNeed();if(cfg.sw<swMin){cfg.sw=swMin;applyTheme();swSig=''}}
 {const T0=L.querySelector('table');if(T0){const w=T0.offsetWidth+'px';if(L._rw!==w){L._rw=w;L.style.setProperty('--rw',w)}}}if(L.scrollWidth>L.clientWidth+1)S.classList.add('cmp');if(L.scrollWidth>L.clientWidth+1)S.classList.add('cmp2');L._sw=L.scrollWidth;L.scrollLeft=sl}
let LIW=[0,0];const SPT=document.createElement('tr'),SPB=document.createElement('tr');for(const e of [SPT,SPB]){e.className='vsp';e.innerHTML='<td><div></div></td>'}
{const LL=$('list');if(LL){let rq=0;LL.addEventListener('scroll',()=>{LL._st=LL.scrollTop;const rh=LL._rh||26,z=+LL.style.zoom||1,a=Math.floor(LL._st/rh),b=Math.ceil((LL._st+(LL._ch||LL.clientHeight)/z)/rh);if((a<LIW[0]+8&&LIW[0]>0)||b>LIW[1]-8){if(!rq){rq=1;requestAnimationFrame(()=>{rq=0;render()})}}},{passive:true});try{new ResizeObserver(()=>{LL._ch=LL.clientHeight;dirty=1}).observe(LL)}catch(e){erq(e)}}}
// открыть монету в списке: если её строки сейчас нет в странице — прокручиваем к ней по номеру
function listShow(s){const L=$('list');if(!L)return;const tr=RW[s];if(tr&&tr.isConnected){tr.scrollIntoView({block:'nearest'});return}const i=vis.indexOf(s);if(i<0)return;const rh=L._rh||26,z=+L.style.zoom||1,y=i*rh,st=L.scrollTop,ch=L.clientHeight/z;if(y<st||y+rh>st+ch){L.scrollTop=Math.max(0,y-ch/2);L._st=L.scrollTop;render()}}
function render(){const a=rows();vis=a.map(d=>d.s);
 const h='<th data-k="s">Монета</th>'+cfg.cols.map(k=>`<th data-k="${k}" title="${COLT[k]||''}">${NAMES[k]}${sk===k?(sd<0?' ↓':' ↑'):''}</th>`).join('');
 const hc=h!==hh;if(hc){hh=h;$('hd').innerHTML=h}
 // в странице держим только видимые строки списка и по 25 сверху и снизу — остальное заменяют две пустые строки нужной высоты.
 // Раньше все 400+ строк переставлялись и пересчитывались на каждом тике: ~70 мс на обновление, график подёргивался.
 const LL=$('list'),rh=(LL&&LL._rh)||26,z=+(LL&&LL.style.zoom)||1,stp=LL?(LL._st!=null?LL._st:LL.scrollTop):0,chh=LL?(LL._ch||LL.clientHeight):900,n=a.length,
  i0=Math.max(0,Math.floor(stp/rh)-25),i1=Math.min(n,Math.ceil((stp+chh/z)/rh)+25);LIW=[i0,i1];
 const trs=a.slice(i0,i1).map((d,j)=>{const i=i0+j;let tr=RW[d.s];if(!tr){tr=RW[d.s]=document.createElement('tr');tr.dataset.s=d.s}
  const fv=fav.includes(d.s),chs=chMode()==='split'&&/^ch/.test(sk)&&!fv&&a[i-1]&&!fav.includes(a[i-1].s)&&d[sk]!=null&&a[i-1][sk]!=null&&(d[sk]>=0)!==(a[i-1][sk]>=0),cn=(fv?'fv ':'')+(chs?'chsp ':'')+(fv&&a[i+1]&&!fav.includes(a[i+1].s)?'fvl ':'')+(d.s===sel?'sel ':'')+(cfg.iHl&&d.hot>Date.now()?(d.hdir<0?'hot hdn ':'hot '):'')+(dimmed(d)?'dim':'');if(tr.className!==cn)tr.className=cn;
  const t=`<td><span class="rac"><b class="rbn" data-bl="1" title="В чёрный список"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.2"/><path d="M6.3 6.3l11.4 11.4"/></svg></b><b class="star ${fav.includes(d.s)?'on':''}" data-f="1" title="${fav.includes(d.s)?'Убрать из избранного':'В избранное'}"><svg viewBox="0 0 24 24"><path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.6l-5.3 2.9 1.1-5.9L3.4 9.5l6-.8z"/></svg></b></span><i class="av" style="--h:${[...d.s].reduce((a,c)=>a*31+c.charCodeAt(0)&1023,7)%360}">${d.s[0]}</i><span class="nm ${isEq(d.s)?'eq':''} ${cfg.nhOn&&d.natr!=null&&d.natr>=cfg.nhV?'nhn':''}">${d.hot>Date.now()?(d.hdir>0?'🔥':'❄'):''}${d.s.replace('USDT','')}</span>${cfg.denList&&d.den?`<i class="dm ${d.den.side>0?'b':'a'}" title="Плотность $${fm(d.den.usd)} в ${d.den.dist.toFixed(2)}% от цены"></i>`:''}</td>`+cfg.cols.map(k=>{const r=C[k](d);return `<td class="${r[1]||''}">${r[0]}</td>`}).join('');
  if(tr._h!==t){tr._h=t;tr.innerHTML=t}return tr});
 // порядок меняем точечно: переставляем только сдвинувшиеся строки (раньше все 400+ строк выдёргивались и вставлялись заново на каждом тике — ~90 мс)
 const ncol=cfg.cols.length+1,spH=(e,hh)=>{const td=e.firstChild,dv=td.firstChild;if(td.colSpan!==ncol)td.colSpan=ncol;const v=hh+'px';if(dv.style.height!==v)dv.style.height=v;e.hidden=!hh};spH(SPT,i0*rh);spH(SPB,(n-i1)*rh);
 const o=i0+'|'+i1+'|'+vis.slice(i0,i1).join();if(o!==ord){ord=o;const TB=$('tb'),K=TB.children,W=[SPT,...trs,SPB];for(let i=0;i<W.length;i++){const c=K[i];if(c!==W[i])TB.insertBefore(W[i],c||null)}while(K.length>W.length)TB.lastChild.remove()}
 if(LL&&!LL._rh&&trs[1]&&trs[1].offsetHeight)LL._rh=trs[1].offsetHeight;
 fit();$('st').textContent=(window.bnBan&&bnBan()?'⚠ Binance ограничил запросы — данные с Bybit · ':'Binance Futures · ')+`${nP(a.length,'монета','монеты','монет')}`+(oiErr?' · ОИ: '+oiErr:'')}
function hdr(){const d=D[sel];if(!d)return;$('px').textContent=d.p.toFixed(dp(d.p));
 $('hb').innerHTML=cfg.hb.map(k=>{const r=HB[k](d);return r?`<span class="bd ${r[1]||''}" title="${HBT[k]||''}">${r[0]}</span>`:''}).join('')}
const HBT={ch:'Изменение цены за 24 часа',natr:'NATR — средний размах 5-минутной свечи за последние 14 свечей, в % от цены. Чем больше, тем сильнее монета ходит',vol:'Объём торгов за 24 часа в долларах',fr:'Фандинг: ставка и время до следующего начисления. Плюс — лонги платят шортам, минус — шорты платят лонгам'};
const COLT={spk:'Мини-график цены за последние 20 минут: зелёный — выросла, красный — упала',ch15:'Изменение цены за 15 минут',ch1h:'Изменение цены за 1 час',ch:'Изменение цены за 24 часа',natr:'Средний размах 5-минутной свечи за 14 свечей, в % от цены',v5:'Объём за последние 5 минут',v1h:'Объём за последний час',vol:'Объём торгов за 24 часа в долларах',n:'Количество сделок за 24 часа',fr:'Текущая ставка фандинга',oi:'Изменение открытого интереса за 24 часа',cor:'Насколько монета повторяет движения BTC (1 — полностью, 0 — сама по себе)',den:'Самая крупная плотность рядом с ценой',tps:'Сделок в секунду сейчас и во сколько раз это быстрее обычного',spr:'Спред — разница между лучшей покупкой и продажей, в % от цены'};
let lastTk=0;
/* поток цен молчит — подтягиваем цены запросом. Он весит 40 из 2400 в минуту: не чаще раза в 8 с, а когда лимит почти съеден — раз в 20 с */
// цены — лёгким запросом /ticker/price (вес 2) раз в 3 с, а объёмы и изменение за сутки — полным 24hr (вес 40) раз в минуту:
// так цены свежее (3 с вместо 8) и лимит тратится в ~4 раза меньше (~80 вместо ~300 в минуту), пока поток не вернётся
let tkPoll=0,lastTkP=0,tk24=0;const TKO={};setInterval(async()=>{const n=Date.now(),busy=window.bnBusy&&bnBusy();if(n-lastTk<=8000||n-tkPoll<(busy?6e3:3e3))return;tkPoll=n;
 try{if(n-tk24>=(busy?12e4:6e4)){(await j(F+'/fapi/v1/ticker/24hr')).forEach(x=>{TKO[x.symbol]=+x.openPrice;upd({s:x.symbol,P:x.priceChangePercent,q:x.quoteVolume,n:x.count,c:x.lastPrice})});tk24=Date.now()}
  else (await j(F+'/fapi/v2/ticker/price')).forEach(x=>{const d=D[x.symbol],o=TKO[x.symbol],p=+x.price;if(!d||!(p>0))return;upd({s:x.symbol,P:o>0?(p/o-1)*100:d.ch,q:d.vol,n:d.n,c:p})});lastTkP=Date.now()}catch(e){erq(e)}},1000);
let sprT=0;setInterval(async()=>{if(!cfg.cols.includes('spr')||document.hidden)return;try{(await j(F+'/fapi/v1/ticker/bookTicker')).forEach(x=>{const d=D[x.symbol];if(!d)return;const b=+x.bidPrice,a=+x.askPrice;if(b>0&&a>0)d.spr=(a-b)/((a+b)/2)*100});dirty=1}catch(e){erq(e)}},3000);
function stream(){const w=new WebSocket(W+'/ws/!ticker@arr');w.onmessage=e=>{const A=JSON.parse(e.data);let E=0;for(const x of A)if(x.E>E)E=x.E;ckSee(E);lastTk=Date.now();A.forEach(upd)};w.onclose=e=>setTimeout(stream,wsBack('tk',2000,e))}
async function loadInfo(){try{(await j(F+'/fapi/v1/exchangeInfo')).symbols.forEach(x=>{if(['EQUITY','COMMODITY','FOREX'].includes(x.underlyingType)||/tradfi|stock|equity|commodit|metal/i.test((x.underlyingSubType||[]).join(' ')))EQ.add(x.symbol)});dirty=1}catch(e){erq(e)}}
function corr(K){if(!btcK||K.length<20)return null;const bm=new Map(btcK.map(x=>[x[0],+x[4]])),a=[],b=[];
 for(let i=1;i<K.length;i++){const b0=bm.get(K[i-1][0]),b1=bm.get(K[i][0]);if(b0&&b1){a.push(Math.log(+K[i][4]/+K[i-1][4]));b.push(Math.log(b1/b0))}}
 const n=a.length;if(n<15)return null;const ma=a.reduce((x,y)=>x+y,0)/n,mb=b.reduce((x,y)=>x+y,0)/n;let sab=0,saa=0,sbb=0;
 for(let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb;sab+=x*y;saa+=x*x;sbb+=y*y}return saa&&sbb?sab/Math.sqrt(saa*sbb):null}
function findDenP(bk,price,mn,mu){const lv=[...((bk&&bk.bids)||[]).map(x=>[+x[0],+x[1],1]),...((bk&&bk.asks)||[]).map(x=>[+x[0],+x[1],-1])].map(x=>({p:x[0],usd:x[0]*x[1],side:x[2],dist:Math.abs(x[0]/price-1)*100}));
 if(!lv.length)return [];const s=lv.map(x=>x.usd).sort((x,y)=>x-y),med=s[Math.floor(s.length/2)]||1;lv.forEach(x=>x.k=x.usd/med);
 return lv.filter(x=>x.usd>=mn&&x.k>=mu).sort((x,y)=>y.usd-x.usd)}
function findDen(bk,price){const lv=[...((bk&&bk.bids)||[]).map(x=>[+x[0],+x[1],1]),...((bk&&bk.asks)||[]).map(x=>[+x[0],+x[1],-1])].map(x=>({p:x[0],usd:x[0]*x[1],side:x[2],dist:Math.abs(x[0]/price-1)*100}));
 if(!lv.length)return [];const s=lv.map(x=>x.usd).sort((x,y)=>x-y),med=s[Math.floor(s.length/2)]||1;
 return lv.filter(x=>x.usd>=cfg.denMin&&x.usd>=cfg.denMult*med).sort((x,y)=>y.usd-x.usd)}
const DAG=lsGet('dage',{});let dagT=0;
function dagGet(s,key,now){const k=s+'|'+key,v=DAG[k];let t0;if(v&&now-v[1]<180000)t0=v[0];else t0=now;DAG[k]=[t0,now];if(now-dagT>30000){dagT=now;for(const q in DAG)if(now-DAG[q][1]>180000)delete DAG[q];try{localStorage.setItem('dage',JSON.stringify(DAG))}catch(e){erq(e)}}return t0}
addEventListener('pagehide',()=>{try{localStorage.setItem('dage',JSON.stringify(DAG))}catch(e){erq(e)}});
// плотности открытой монеты рисуются на графике: если графика не видно (вкладка скрыта, открыта «Лента», карта плотностей, сетка) — стакан на 1000 уровней (вес 20, раз в 3 с ≈ 400 из 2400 в минуту) не качаем
function denVis(){const C=$('chart');return !document.hidden&&!document.body.classList.contains('nochart')&&!!C&&!C.classList.contains('gone')&&!!C.offsetParent}
async function denMain(){if(cfg.denOn&&!denBusy&&D[sel]&&!denVis())return;if(cfg.denOn&&!denBusy&&D[sel]){denBusy=1;const s=sel;try{const bk=await j(`${F}/fapi/v1/depth?symbol=${s}&limit=1000`);if(s===sel){
  const a=findDen(bk,D[s].p);denLines.forEach(l=>{try{cs.removePriceLine(l)}catch(e){erq(e)}});denLines=[];
  const a2=a.filter(x=>x.dist<=cfg.denR),top=[...a2.filter(x=>x.side>0).slice(0,cfg.denK),...a2.filter(x=>x.side<0).slice(0,cfg.denK)],mx=Math.max(...top.map(x=>x.usd),1);
  {const now=Date.now(),old=D[s].dAge||{},na=Object.keys(old).length>300?{}:Object.assign({},old);/* на одной монете за сутки копились бы тысячи старых цен */D[s].denS={t:now,L:top};top.forEach(x=>{const k=x.side+':'+x.p;na[k]=Math.min(na[k]||now,dagGet(s,k,now));x.t0=na[k]});D[s].dAge=na}denOv=cfg.denSt==='axis'?[]:top.map(x=>Object.assign({mx},x));top.forEach(x=>{const c=(x.side>0?cfg.col.cu:cfg.col.cdn);denLines.push(cs.createPriceLine({price:x.p,color:c,lineVisible:false,axisLabelVisible:true,title:cfg.denSt==='axis'&&cfg.denLbl?'$'+fm(x.usd):''}))});
  const nb=a.filter(x=>x.dist<=cfg.denDist)[0];D[s].den=nb?{side:nb.side,usd:nb.usd,dist:nb.dist}:null;dirty=1}}catch(e){erq(e)}denBusy=0}
 else if(!cfg.denOn&&denLines.length){denLines.forEach(l=>{try{cs.removePriceLine(l)}catch(e){erq(e)}});denLines=[];denOv=[]}}
let denOv=[];
// крупные заявки монеты для подписей под графиком, от ближней к дальней. У открытой монеты есть свежий стакан (каждые 3 с) — берём ровно те, что подписаны на графике, иначе — последний проход по рынку.
// Раньше брали только проход по рынку: на графике плотности подписаны, а карточка под ним пишет «нет». Расстояние — от цены сейчас; то, что цена уже прошла, не показываем
function denNear(s){const d=D[s];if(!d||!d.p)return [];const S=d.denS&&Date.now()-d.denS.t<15e3?d.denS.L:null,M=new Map();((S&&S.length?S:d.dens)||[]).forEach(x=>M.set(x.side+':'+x.p,x));
 return [...M.values()].map(x=>Object.assign({},x,{dist:Math.abs(x.p/d.p-1)*100})).filter(x=>x.side>0?x.p<=d.p*1.0003:x.p>=d.p*.9997).sort((a,b)=>a.dist-b.dist)}
let dmAlerted={};
async function denLoop(){const need=cfg.denList||cfg.cols.includes('den')||cfg.dmOn2||cfg.dmAl||anOn();if(need){HLT.den=Date.now();const N0=cfg.dmOn2||cfg.dmAl?cfg.dmN:80,N=eco()?Math.min(N0,25):N0,gap=(eco()?2:1)*(N>100?450:N>60?600:700);
 const HV=cfg.denNoHv?hvList():new Set();Object.values(D).forEach(d=>{if(HV.has(d.s)&&(d.den||d.dens)){d.den=null;d.dens=null;dirty=1}});const L0=Object.values(D).filter(d=>okS(d)&&!HV.has(d.s)).sort((a,b)=>b.vol-a.vol).slice(0,N);
 for(const d of L0){while((window.bnBan&&bnBan())||(window.bnBusy&&bnBusy()))await sleep(5000);if(!mkLead)await sleep(gap*3);try{const bk=await j(`${F}/fapi/v1/depth?symbol=${d.s}&limit=500`);if(!d.p)continue;
  const all=findDenP(bk,d.p,Math.min(cfg.denMin,cfg.dmMin,...(cfg.dw||[]).map(w=>w.min)),Math.min(cfg.denMult,cfg.dmMult,...(cfg.dw||[]).map(w=>w.mult))).filter(x=>x.dist<=10),now=Date.now(),old=d.dAge||{},na={};
  all.forEach(x=>{const key=x.side+':'+x.p;na[key]=Math.min(old[key]||now,dagGet(d.s,key,now));x.t0=na[key]});d.dAge=na;d.dens=all;d.dScan=now;whyWalls(d,all);
  const nb=all.filter(x=>x.usd>=cfg.denMin&&x.k>=cfg.denMult&&x.dist<=cfg.denDist)[0];d.den=nb?{side:nb.side,usd:nb.usd,dist:nb.dist}:null;
  if(cfg.dmAl)dmCheck(d);try{anScan(d)}catch(e){erq(e)}dirty=1;dmDirty=1}catch(e){erq(e)}await sleep(gap)}}
 setTimeout(denLoop,need?1500:3000)}
let dmDirty=0;
function dmList(){const now=Date.now(),out=[];Object.values(D).forEach(d=>{if(!d.dens||!okS(d))return;if(!cfg.dmEq&&isEq(d.s))return;if(cfg.dmFav&&!fav.includes(d.s))return;
 d.dens.filter(x=>x.usd>=cfg.dmMin&&x.k>=cfg.dmMult&&x.dist<=cfg.dmR&&(cfg.dmSide==='both'||(cfg.dmSide==='bid')===(x.side>0))&&(now-x.t0)/1000>=cfg.dmAge).slice(0,cfg.dmK).forEach(x=>out.push(Object.assign({s:d.s,cur:d.p},x)))});
 const S={usd:(a,b)=>b.usd-a.usd,dist:(a,b)=>a.dist-b.dist,age:(a,b)=>a.t0-b.t0,k:(a,b)=>b.k-a.k};return out.sort(S[cfg.dmSort]||S.usd)}
function dmCheck(d){(d.dens||[]).forEach(x=>{if(x.usd<cfg.dmMin||x.k<cfg.dmMult||x.dist>cfg.dmAlD)return;const key=d.s+x.side+x.p;if(dmAlerted[key]&&Date.now()-dmAlerted[key]<15*6e4)return;dmAlerted[key]=Date.now();
 const c=d.s.replace('USDT',''),t=`🧱 ${c}: цена в ${x.dist.toFixed(2)}% от плотности $${fm(x.usd)} (${x.side>0?'покупка':'продажа'}) · съесть ${eatFr(eatMin(d.s,x.usd))}`;arch('den',d.s,`Цена в ${x.dist.toFixed(2)}% от плотности $${fm(x.usd)} (${x.side>0?'покупка':'продажа'}) на ${x.p}`,x.side);toast(t,d.s,12000);sfx(cfg.sAl);
 if(cfg.dmTg){const cc=tgCard(d,`🧱 <code>${hx(c)}</code> ${x.side>0?'▲':'▼'} <b>$${fm(x.usd)}</b> @ ${x.p} · ${x.dist.toFixed(2)}%\n⏱ Съесть ${eatFr(eatMin(d.s,x.usd))}${x.t0?' · стоит '+ago(Date.now()-x.t0):''}`);tgSend(cc.text,0,cc.kb,'den')}})}

