// ===== ЛЕНТА СИГНАЛОВ — главный экран (концепт «Лента сигналов»): что происходит на рынке прямо сейчас.
// Три колонки карточек из живых данных скринера (монитор пампов, импульсы, роботы, аномальные плотности, киты, поток, каскады, фандинг)
// и превью выбранной монеты справа: мини-график, сводка и то, насколько вообще работают алерты.
const SG={sel:null,k:{},kl:{},oi:{},h1:'',h2:'',h3:'',at:0};
function sgShow(v){cfg.sgView=v;const P=$('sgv');if(P)P.hidden=!v;if(v){SG.h1=SG.h2=SG.h3='';const M=$('sgm');if(M)M._sk=0;sgRender()}vSync()}
const sgPc=v=>v==null||!isFinite(v)?'–':(v>=0?'+':'−')+Math.abs(v).toFixed(Math.abs(v)<10?1:0)+'%';
function sgSpark(s,w,h){const d=D[s],H=d&&d.h;if(!H||H.length<3)return '';const st=Math.max(1,Math.floor(H.length/48)),P=[];for(let i=0;i<H.length;i+=st)P.push(H[i][1]);if(P[P.length-1]!==H[H.length-1][1])P.push(H[H.length-1][1]);
 let mn=Math.min(...P),mx=Math.max(...P);if(!(mx>mn)){mx=mn*1.0001+1e-12;mn=mn*.9999}const n=P.length,pts=P.map((v,i)=>(i/(n-1)*w).toFixed(1)+','+(h-2-(v-mn)/(mx-mn)*(h-4)).toFixed(1)).join(' ');
 return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${P[n-1]>=P[0]?'var(--g)':'var(--r)'}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`}
function sgBig(t){const m=t.match(/\$\s?\d[\d.,]*\s?[KMBkmb]?/)||t.match(/×\s?\d+(?:[.,]\d+)?/)||t.match(/[+\-−]\s?\d+(?:[.,]\d+)?%/);return m?m[0].replace(/\s/g,''):''}
const SGK={imp:'run',pd:'run',ps:'run',lst:'run',ca:'run',rb:'rb',den:'rb',ice:'rb',mg:'rb',ru:'rb',flow:'wh',wh:'wh',lc:'wh',dex:'wh',cex:'wh',sm:'wh',fr:'wh'};
// ===== ТОП СЕЙЧАС: одна оценка 0–100 по монете из всех сигналов сразу — чтобы не читать три колонки
function sgScore(){const now=Date.now(),S={},g=s=>S[s]||(S[s]={s,v:0,dir:0,why:[]}),add=(s,v,why,dir)=>{if(!D[s]||!D[s].p||cfg.bl.includes(s))return;const o=g(s);o.v+=v;if(dir)o.dir+=dir*v;if(why&&!o.why.includes(why))o.why.push(why)};
 try{for(const s in PM){const o=PM[s];if(!o||!o.st||o.st==='watch'||now-(o.t||0)>15*6e4)continue;add(s,Math.min(35,(o.sc||0)*.4),PMST[o.st]?PMST[o.st][0].replace(/^\S+\s/,'').toLowerCase()+' '+(o.sc||0):'',o.st==='dist'?-1:1);if(o.rv)add(s,Math.min(10,o.rv*2),'объём ×'+o.rv.toFixed(1))}}catch(e){}
 const W={imp:[10,'импульс'],pd:[12,'памп'],ps:[6,'прострел'],lc:[9,'каскад'],flow:[8,'поток'],wh:[8,'кит'],dex:[6,'DEX'],cex:[5,'завод/вывод'],sm:[6,'умный кошелёк'],mg:[7,'у уровня'],ice:[6,'айсберг'],rb:[5,'робот'],den:[5,'плотность'],lst:[15,'листинг'],fr:[5,'фандинг']},cnt={};
 for(const a of ARC){if(now-a.t>30*6e4)break;const w=W[a.k];if(!w)continue;const k=a.s+a.k;cnt[k]=(cnt[k]||0)+1;if(cnt[k]>2)continue;add(a.s,w[0]*(1-(now-a.t)/(30*6e4)*.5),w[1],a.dir||0)}
 try{RB.forEach(x=>{if(rbAct(x)&&x.type!=='mm')add(x.s,Math.min(8,(x.conf||0)/12),'робот',x.side==='BUY'?1:-1)})}catch(e){}
 try{for(const a of Object.values(AN))if((a.st==='stand'||a.st==='near')&&a.dist!=null&&a.dist<=1)add(a.s,8,'плотность рядом',0)}catch(e){}
 for(const s in S){const d=D[s],m5=pmCh(d,5);if(m5!=null)add(s,Math.min(15,Math.abs(m5)*3),'',m5>0?1:-1)}
 return Object.values(S).map(o=>(o.v=Math.round(Math.min(100,o.v)),o)).filter(o=>o.v>=25).sort((a,b)=>b.v-a.v)}
function sgCards(){const now=Date.now(),O={run:[],rb:[],wh:[]},S={run:new Set(),rb:new Set(),wh:new Set()},tm=t=>new Date(t).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'});
 const add=(c,o)=>{const d=D[o.s];if(!d||!d.p||cfg.bl.includes(o.s))return;const key=o.key||o.s;if(S[c].has(key))return;S[c].add(key);if(!o.tm)o.tm=tm(o.t);O[c].push(o)};
 // разгоняются: монитор пампов (живая стадия) + импульсы и пампы из архива за час
 try{for(const s in PM){const o=PM[s];if(!o||!o.st||o.st==='watch'||now-(o.t||0)>15*6e4)continue;const P=PMST[o.st];if(!P)continue;const pr=[];
  if(o.rv)pr.push('Объём ×'+o.rv.toFixed(1));if(o.buy!=null)pr.push((o.buy>=50?'покупки ':'продажи ')+Math.round(o.buy>=50?o.buy:100-o.buy)+'%');if(o.oi!=null&&Math.abs(o.oi)>=.3)pr.push('ОИ '+sgPc(o.oi));
  add('run',{s,pc:1,t:o.t,tag:P[0].replace(/^\S+\s/,'').toLowerCase()+' · '+(o.sc||0),c:P[2],big:sgPc(o.c15!=null?o.c15:pmCh(D[s],15)),dir:o.st==='dist'?-1:1,ds:pr.join(' · ')||P[1],st:(o.sc||0)>=60})}}catch(e){}
 // роботы: живые, самые крупные
 try{const L=[];RB.forEach(x=>{if(rbAct(x)&&x.type!=='mm')L.push(x)});L.sort((a,b)=>(b.usd||0)-(a.usd||0));
  for(const x of L.slice(0,14)){const T=RBT[x.type]||[x.type,'#94a3b8'];add('rb',{s:x.s,t:x.last,tag:T[0].toLowerCase(),c:T[1],big:'$'+fm(x.usd||0)+(x.iv>0&&x.type!=='ice'?' / '+(x.iv<10?(+x.iv).toFixed(1).replace('.0',''):Math.round(x.iv))+' с':''),dir:x.side==='BUY'?1:-1,ds:`${T[0]} ${x.side==='BUY'?'на покупку':'на продажу'}, уверенность ${x.conf||0}%`+(x.ex?' · '+((typeof rbExN==='function'&&rbExN(x.ex))||x.ex):''),st:(x.conf||0)>=75})}}catch(e){}
 // аномальные плотности у цены
 try{Object.values(AN).filter(a=>(a.st==='stand'||a.st==='near')&&a.dist!=null).sort((a,b)=>b.usd-a.usd).slice(0,10).forEach(a=>{const em=typeof eatMin==='function'?eatMin(a.s,a.usd):null;
  add('rb',{s:a.s,key:a.s+'|den',t:a.t0||now,tag:'плотность',c:cfg.col.lv||'#2b59e8',big:'$'+fm(a.usd),dir:a.side>0?1:-1,ds:`${a.side>0?'Покупка':'Продажа'} по ${ghP(a.p)} — в ${(+a.dist).toFixed(2)}% от цены`+(em!=null?' · съедят за '+eatTx(em):''),st:a.dist<=1})})}catch(e){}
 // киты Hyperliquid: кто сильнее всего добавил за час
 try{whAgg().filter(o=>o.s&&D[o.s]&&Math.abs(o.d1||0)>=25e4).sort((a,b)=>Math.abs(b.d1)-Math.abs(a.d1)).slice(0,5).forEach(o=>add('wh',{s:o.s,key:o.s+'|whl',t:now-6e5,tm:'за час',tag:'киты · '+(o.d1>0?'в лонг':'в шорт'),c:o.d1>0?cfg.col.g:cfg.col.r,big:(o.d1>0?'+':'−')+'$'+fm(Math.abs(o.d1)),dir:o.d1>0?1:-1,ds:`Лонги $${fm(o.L)} · шорты $${fm(o.S)} у китов Hyperliquid`,st:Math.abs(o.d1)>=1e6}))}catch(e){}
 // всё остальное — из архива алертов за последний час
 for(const a of ARC){if(now-a.t>36e5)break;const c=SGK[a.k];if(!c||!ARK[a.k])continue;const txt=String(a.txt||'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
  add(c,{s:a.s,pc:c==='run',key:c==='run'?a.s:a.s+'|'+a.k,t:a.t,tag:ARK[a.k][0].toLowerCase(),c:ARK[a.k][1],big:sgBig(txt)||sgPc(pmCh(D[a.s],15)),dir:a.dir||0,ds:txt.slice(0,120),st:a.st!=null?a.st>0:['pd','lc','flow','wh','lst'].includes(a.k)})}
 const f=cfg.sgF||'all';for(const k in O){if(f==='st')O[k]=O[k].filter(o=>o.st);else if(f==='fav')O[k]=O[k].filter(o=>fav.includes(o.s));O[k].sort((a,b)=>b.t-a.t);O[k]=O[k].slice(0,12)}return O}
function sgCard(o){return `<div class="sgc${o.s===SG.sel?' on':''}" data-sgs="${o.s}">${sgCardIn(o)}</div>`}
function sgCardIn(o){const big=String(o.big||''),cl=o.pc&&/%$/.test(big)?(/^[−-]/.test(big)?'dn':'up'):o.dir>0?'up':o.dir<0?'dn':'';
 return `<div class="sgc1"><b>${hx(o.s.replace('USDT',''))}</b><i class="sgt" style="--c:${o.c}">${hx(o.tag)}</i><span class="sgtm">${hx(o.tm)}</span></div><div class="sgc2"><span class="sgbig ${cl}">${hx(big)}</span>${sgSpark(o.s,96,30)}</div><div class="sgds">${hx(o.ds)}</div><div class="sgc3"><button type="button" class="sgop" data-sgo="${o.s}">Открыть ›</button><button type="button" class="sgst${fav.includes(o.s)?' on':''}" data-sgf="${o.s}" title="${fav.includes(o.s)?'Убрать из избранного':'В избранное'}">★</button></div>`}
function sgRender(){const M=$('sgm');if(!M||!cfg.sgView)return;const now=Date.now(),O=sgCards(),all=[...O.run,...O.rb,...O.wh];
 if(!SG.sel||!D[SG.sel]||!SG.us&&all.length&&!all.some(o=>o.s===SG.sel))SG.sel=(all[0]&&all[0].s)||(D[sel]?sel:'BTCUSDT');
 const b=D.BTCUSDT,ls=(crowdLS('BTCUSDT'),WVC.BTCUSDT&&WVC.BTCUSDT.v),ni=ARC.filter(a=>now-a.t<36e5&&(a.k==='imp'||a.k==='pd')).length,f=cfg.sgF||'all';
 const E={run:'Тихо. Здесь появятся монеты, которые разгоняются на объёме: монитор пампов, импульсы и прострелы за последний час.',rb:'Пока никого. Здесь будут живые роботы в ленте и аномально крупные плотности рядом с ценой.',wh:'Пока тихо. Здесь будут киты Hyperliquid, поток крупных сделок, каскады ликвидаций и перекос фандинга.'};
 const CT=[['run','Разгоняются','объём и цена растут вместе'],['rb','Роботы и плотности','кто стоит в стакане и ленте'],['wh','Киты и поток','крупные позиции и сделки']];
 const hh=`<div class="sgh"><div><h1>Сейчас на рынке</h1><div class="sgsub">${(vis&&vis.length)||Object.keys(D).length} монет · объём от ${fm((cfg.mvc||0)*1e6)} · обновляется само</div></div><div class="sgpl">${b&&b.p?`<span>BTC <b class="${b.ch>=0?'up':'dn'}">${fm(b.p)} ${sgPc(b.ch)}</b></span>`:''}${ls!=null?`<span title="Доля аккаунтов Binance в лонге по BTC">Лонги <b>${Math.round(ls*100)}%</b></span>`:''}<span title="Импульсов и пампов за последний час">Импульсов за час <b>${ni}</b></span></div><div class="sgseg">${[['all','Все'],['st','Сильные'],['fav','Избранное']].map(([k,n])=>`<button type="button" class="${f===k?'on':''}" data-sgflt="${k}">${n}</button>`).join('')}</div></div>`
  +(()=>{const T=sgScore().filter(o=>f!=='fav'||fav.includes(o.s)).slice(0,5);if(!T.length)return '';return `<div class="sgtop"><span class="sgtl0">Топ сейчас</span>${T.map(o=>{const c=o.v>=70?'var(--g)':o.v>=45?'#e0a800':'var(--m)',ar=o.dir>0?'▲':o.dir<0?'▼':'•';return `<button type="button" class="sgtc${o.s===SG.sel?' on':''}" data-sgs="${o.s}" title="${hx(o.why.filter(Boolean).join(' · '))}"><i style="--sc:${o.v};--c:${c}"><b>${o.v}</b></i><span><b>${hx(o.s.replace('USDT',''))} <em class="${o.dir>0?'up':o.dir<0?'dn':''}">${ar}</em></b><small>${hx(o.why.filter(Boolean).slice(0,3).join(' · '))}</small></span></button>`}).join('')}</div>`})();
 if(!M._sk){M.innerHTML=`<div class="sghd"></div><div class="sgcols">${CT.map(([k,t,sb])=>`<div class="sgcol" data-col="${k}"><h3>${t}<i></i></h3><small>${sb}</small><div class="sgcl"></div></div>`).join('')}</div>`;M._sk=1;M._c={};SG.h1=''}
 if(hh!==SG.h1){SG.h1=hh;M.firstChild.innerHTML=hh}
 for(const [k] of CT){const C=M.querySelector(`.sgcol[data-col="${k}"]`),L=C.querySelector('.sgcl'),cnt=C.querySelector('h3 i'),n=String(O[k].length);if(cnt.textContent!==n)cnt.textContent=n;
  if(!O[k].length){const t=f==='fav'?'Среди избранных монет сигналов за час нет.':f==='st'?'Сильных сигналов сейчас нет — переключите на «Все».':E[k];if(L._emp!==t){L._emp=t;L.innerHTML=`<div class="sgemp">${t}</div>`}continue}
  if(L._emp){L._emp='';L.innerHTML=''}
  const W=O[k].map(o=>{const id=k+'|'+(o.key||o.s);let e=M._c[id];if(!e){e=M._c[id]=document.createElement('div');e.dataset.sgs=o.s}const cn='sgc'+(o.s===SG.sel?' on':'');if(e.className!==cn)e.className=cn;const x=sgCardIn(o);if(e._h!==x){e._h=x;e.innerHTML=x}return e});
  const K=L.children;for(let i=0;i<W.length;i++){if(K[i]!==W[i])L.insertBefore(W[i],K[i]||null)}while(K.length>W.length)L.lastChild.remove()}
 for(const id in M._c)if(!M._c[id].isConnected)delete M._c[id];
 sgPrev()}
function sgPrev(){const s=SG.sel,d=D[s],A=$('sgph'),B=$('sgpb');if(!A||!B||!d)return;const tf2=cfg.sgTf||'5m',c=s.replace('USDT','');
 const a=`<div class="sgp1"><b>${hx(c)}</b><button type="button" class="sgst${fav.includes(s)?' on':''}" data-sgf="${s}" style="margin:0" title="Избранное">★</button><span class="mut">USDT · Binance Futures</span><span class="sgpx">${ghP(d.p)}</span><i class="sgchg ${d.ch>=0?'up':'dn'}">${d.ch>=0?'+':'−'}${Math.abs(d.ch||0).toFixed(2)}%</i></div><div class="sgtf">${['1m','3m','5m','15m','1h','4h'].map(t=>`<button type="button" class="${t===tf2?'on':''}" data-sgtf="${t}">${t}</button>`).join('')}<button type="button" class="sgfs" data-sgo="${s}" title="Открыть большой график">⛶ График</button></div>`;
 if(a!==SG.h2){SG.h2=a;A.innerHTML=a}
 const oi=SG.oi[s],ls=(crowdLS(s),WVC[s]&&WVC[s].v),pc2=v=>v==null?'–':`<span class="${v>=0?'up':'dn'}">${v>=0?'+':'−'}${Math.abs(v).toFixed(1)}%</span>`;
 if(!oi||Date.now()-oi.t>12e4){SG.oi[s]={t:Date.now(),v:oi?oi.v:null};if(!(window.bnBan&&bnBan()))j(`${F}/futures/data/openInterestHist?symbol=${s}&period=5m&limit=13`).then(R=>{if(Array.isArray(R)&&R.length>1){const a0=+R[0].sumOpenInterest,a1=+R[R.length-1].sumOpenInterest;SG.oi[s]={t:Date.now(),v:a0>0?(a1/a0-1)*100:null};SG.h3=''}}).catch(()=>{})}
 const T=[['Объём 24ч','$'+fm(d.vol||0)],['NATR 5м',d.natr!=null?(+d.natr).toFixed(2)+'%':'–'],['Фандинг',d.fr!=null?(d.fr*100).toFixed(3)+'%':'–'],['ОИ за 1ч',pc2(SG.oi[s]&&SG.oi[s].v)],['Сделок 24ч',fm(d.n||0)],['Лонги',ls!=null?Math.round(ls*100)+'%':'–']];
 const st=[['imp','Импульс'],['rb','Робот'],['pd','Памп']].map(([k,n])=>{const x=ALS.st[k]&&ALS.st[k][15],p=x&&x.n>=5?Math.round(x.w/x.n*100):null,cl=p==null?'var(--m)':p>=58?'var(--g)':p<=45?'var(--r)':'var(--t)';
  return `<div class="sgar" title="${x&&x.n?x.n+' случаев'+(alWeak(k)?' · автоотсев: без звука и Telegram':''):'данных пока нет'}"><span>${n}</span><i><u style="width:${p||0}%;background:${cl}"></u></i><b style="color:${cl}">${p==null?(x&&x.n?'мало данных':'–'):p+'%'}</b></div>`}).join('');
 const b=`<div class="sgtl">${T.map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')}</div><div class="sgah"><b>Насколько работают алерты</b><span>цена ушла в сторону сигнала через 15 мин</span></div>${st}<div class="sgbt"><button type="button" data-sgo="${s}">📈 Открыть график</button><button type="button" data-sgtt="${s}">↗ В TigerTrade</button></div>`;
 if(b!==SG.h3){SG.h3=b;B.innerHTML=b}
 sgLoadK(s,tf2);sgDraw()}
function sgLoadK(s,t){const key=s+t,c=SG.k[key];if(c&&Date.now()-c.t<15000||SG.kl[key])return;if(window.bnBan&&bnBan())return;SG.kl[key]=1;
 j(`${F}/fapi/v1/klines?symbol=${s}&interval=${t}&limit=120`).then(R=>{if(Array.isArray(R)){SG.k[key]={t:Date.now(),k:R.map(x=>[+x[0],+x[1],+x[2],+x[3],+x[4],+x[5]])};const ks=Object.keys(SG.k);if(ks.length>24)delete SG.k[ks[0]];if(SG.sel===s)sgDraw()}}).catch(()=>{}).finally(()=>{delete SG.kl[key]})}
function sgDraw(){const C=$('sgcv');if(!C||!cfg.sgView)return;const s=SG.sel,c=SG.k[s+(cfg.sgTf||'5m')],dpr=devicePixelRatio||1,W=C.clientWidth,H=C.clientHeight;if(!W||!H)return;
 if(C.width!==Math.round(W*dpr)||C.height!==Math.round(H*dpr)){C.width=Math.round(W*dpr);C.height=Math.round(H*dpr)}const g=C.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
 const col=cfg.col,ff=getComputedStyle(document.body).fontFamily;g.font=`11px ${ff}`;if(!c||!c.k.length){g.fillStyle=col.m;g.textAlign='center';g.fillText('Загружаю свечи…',W/2,H/2);return}
 const ax=58,pw=W-ax,bw=7,n=Math.max(10,Math.min(c.k.length,Math.floor(pw/bw))),K=c.k.slice(-n).map(x=>x.slice()),d=D[s];
 if(d&&d.p){const L=K[K.length-1];L[4]=d.p;if(d.p>L[2])L[2]=d.p;if(d.p<L[3])L[3]=d.p}
 let hi=-Infinity,lo=Infinity,vm=0;for(const x of K){if(x[2]>hi)hi=x[2];if(x[3]<lo)lo=x[3];if(x[5]>vm)vm=x[5]}const pad=(hi-lo)*.08||hi*.001;hi+=pad;lo-=pad;
 const vh=H*.16,ph=H-vh-6,Y=p=>6+(hi-p)/(hi-lo)*(ph-6),step=pw/n;
 g.strokeStyle=col.l;g.lineWidth=1;g.fillStyle=col.m;g.textAlign='left';
 for(let i=0;i<=5;i++){const p=hi-(hi-lo)*(i+.5)/6,y=Math.round(Y(p))+.5;g.globalAlpha=.6;g.beginPath();g.moveTo(0,y);g.lineTo(pw,y);g.stroke();g.globalAlpha=1;g.fillText(String(ghP(+p.toPrecision(5))),pw+6,y+4)}
 K.forEach((x,i)=>{const up=x[4]>=x[1],cx=Math.round(i*step+step/2)+.5;g.strokeStyle=g.fillStyle=up?col.g:col.r;g.beginPath();g.moveTo(cx,Y(x[2]));g.lineTo(cx,Y(x[3]));g.stroke();const y0=Y(Math.max(x[1],x[4])),y1=Y(Math.min(x[1],x[4]));g.fillRect(cx-Math.max(1,step*.36),y0,Math.max(2,step*.72),Math.max(1,y1-y0));
  if(vm>0){g.globalAlpha=.35;const v=x[5]/vm*vh;g.fillRect(cx-Math.max(1,step*.36),H-v,Math.max(2,step*.72),v);g.globalAlpha=1}});
 const lp=K[K.length-1][4],y=Math.round(Y(lp))+.5;g.strokeStyle=col.t;g.setLineDash([3,3]);g.beginPath();g.moveTo(0,y);g.lineTo(pw,y);g.stroke();g.setLineDash([]);
 const tx=String(ghP(lp)),tw=g.measureText(tx).width+10;g.fillStyle=col.t;g.beginPath();g.roundRect?g.roundRect(pw+2,y-9,Math.max(tw,ax-4),18,5):g.rect(pw+2,y-9,Math.max(tw,ax-4),18);g.fill();g.fillStyle=col.p;g.fillText(tx,pw+7,y+4)}
{const V=$('sgv');if(V){V.addEventListener('click',e=>{const t=e.target,q=x=>t.closest(x);let x;
 if(x=q('[data-sgf]')){const s=x.dataset.sgf;fav=fav.includes(s)?fav.filter(y=>y!==s):[...fav,s];save();dirty=1;SG.h1=SG.h2=SG.h3='';sgRender();return}
 if(x=q('[data-sgo]')){const s=x.dataset.sgo;setView('chart');pick(s);return}
 if(x=q('[data-sgtt]')){tigerSend(x.dataset.sgtt,true);return}
 if(x=q('[data-sgflt]')){cfg.sgF=x.dataset.sgflt;save();sgRender();return}
 if(x=q('[data-sgtf]')){cfg.sgTf=x.dataset.sgtf;save();SG.h2='';sgPrev();return}
 if(q('#sgcv')){setView('chart');pick(SG.sel);return}
 if(x=q('[data-sgs]')){SG.sel=x.dataset.sgs;SG.us=1;V.querySelectorAll('.sgc.on').forEach(c=>c.classList.remove('on'));V.querySelectorAll(`.sgc[data-sgs="${SG.sel}"]`).forEach(c=>c.classList.add('on'));SG.h2=SG.h3='';sgPrev();return}});
 V.addEventListener('dblclick',e=>{const x=e.target.closest('[data-sgs]');if(x&&!e.target.closest('button')){setView('chart');pick(x.dataset.sgs)}})}
 setInterval(()=>{if(cfg.sgView&&!document.hidden)sgRender()},2000);addEventListener('resize',()=>{if(cfg.sgView)sgDraw()})}
function setView(v){if(v!=='ruff'&&cfg.ruView)ruShow(false);if(v==='ruff'){if(cfg.sgView)sgShow(false);if(cfg.rdView)rdShow(false);if(cfg.dosView)dosShow(false);if(cfg.ghView)ghShow(false);if(cfg.ocView)ocShow(false);if(cfg.pmView)pmShow(false);if(cfg.spxView)spxShow(false);if(cfg.abView)abShow(false);if(cfg.wbView)wbShow('');if(cfg.arView)arShow(false);if(cfg.rbView)rbShow(false);if(cfg.dmOn2)dmToggle(false);if(cfg.mgOn){cfg.mgOn=false;mgBuild()}ruShow(true);save();vSync();return}
if(v!=='sig'&&cfg.sgView)sgShow(false);if(v==='sig'){if(cfg.rdView)rdShow(false);if(cfg.dosView)dosShow(false);if(cfg.ghView)ghShow(false);if(cfg.ocView)ocShow(false);if(cfg.pmView)pmShow(false);if(cfg.spxView)spxShow(false);if(cfg.abView)abShow(false);if(cfg.wbView)wbShow('');if(cfg.arView)arShow(false);if(cfg.rbView)rbShow(false);if(cfg.dmOn2)dmToggle(false);if(cfg.mgOn){cfg.mgOn=false;mgBuild()}sgShow(true);save();vSync();return}
if(v!=='radar'&&cfg.rdView)rdShow(false);if(v==='radar'){if(cfg.dosView)dosShow(false);if(cfg.ghView)ghShow(false);if(cfg.ocView)ocShow(false);if(cfg.pmView)pmShow(false);if(cfg.abView)abShow(false);if(cfg.wbView)wbShow('');if(cfg.arView)arShow(false);if(cfg.rbView)rbShow(false);if(cfg.dmOn2)dmToggle(false);if(cfg.mgOn){cfg.mgOn=false;mgBuild()}rdShow(true);save();vSync();return}
if(v!=='dos'&&cfg.dosView)dosShow(false);if(v!=='ghost'&&cfg.ghView)ghShow(false);if(v!=='chain'&&cfg.ocView)ocShow(false);if(v==='dos'||v==='ghost'||v==='chain'){if(cfg.pmView)pmShow(false);if(cfg.spxView)spxShow(false);if(cfg.abView)abShow(false);if(cfg.wbView)wbShow('');if(cfg.arView)arShow(false);if(cfg.rbView)rbShow(false);if(cfg.dmOn2)dmToggle(false);if(cfg.mgOn){cfg.mgOn=false;mgBuild()}if(v==='dos')dosShow(true);else if(v==='chain')ocShow(true);else ghShow(true);save();vSync();return}
if(v!=='pump'&&cfg.pmView)pmShow(false);if(v!=='spread'&&cfg.spxView)spxShow(false);if(v==='spread'){if(cfg.abView)abShow(false);if(cfg.wbView)wbShow('');if(cfg.arView)arShow(false);if(cfg.rbView)rbShow(false);if(cfg.dmOn2)dmToggle(false);if(cfg.mgOn){cfg.mgOn=false;mgBuild()}spxShow(true);save();vSync();return}if(v==='pump'){if(cfg.abView)abShow(false);if(cfg.wbView)wbShow('');if(cfg.arView)arShow(false);if(cfg.rbView)rbShow(false);if(cfg.dmOn2)dmToggle(false);if(cfg.mgOn){cfg.mgOn=false;mgBuild()}pmShow(true);save();vSync();return}
if(v!=='arb'&&cfg.abView)abShow(false);if(v==='arb'){if(cfg.wbView)wbShow('');if(cfg.arView)arShow(false);if(cfg.rbView)rbShow(false);if(cfg.dmOn2)dmToggle(false);if(cfg.mgOn){cfg.mgOn=false;mgBuild()}abShow(true);save();vSync();return}
if(!WEB[v]&&cfg.wbView)wbShow('');if(v!=='archive'&&cfg.arView)arShow(false);if(v!=='robots'&&cfg.rbView)rbShow(false);if(v!=='dmap'&&cfg.dmOn2)dmToggle(false);if(v!=='grid'&&v!=='mtf'&&cfg.mgOn){cfg.mgOn=false;mgBuild()}
 if(v==='dmap'){if(!cfg.dmOn2)dmToggle(true)}else if(v==='robots')rbShow(true);else if(v==='archive')arShow(true);else if(WEB[v]){if(cfg.wbView!==v)wbShow(v)}else if(v==='grid'||v==='mtf'){const md=v==='grid'?'coins':'mtf';if(!cfg.mgOn||cfg.mgMode!==md){cfg.mgOn=true;cfg.mgMode=md;mgBuild(1)}}
 save();vSync()}
$('views').onclick=e=>{const x=e.target.closest('[data-vx]');if(x){e.stopPropagation();const v=x.dataset.vx;cfg.tabs=cfg.tabs.filter(t=>t!==v);const cur=cfg.ruView?'ruff':cfg.sgView?'sig':cfg.rdView?'radar':cfg.ocView?'chain':cfg.dosView?'dos':cfg.ghView?'ghost':cfg.spxView?'spread':cfg.pmView?'pump':cfg.abView?'arb':cfg.wbView?cfg.wbView:cfg.arView?'archive':cfg.rbView?'robots':cfg.dmOn2?'dmap':cfg.mgOn?(cfg.mgMode==='mtf'?'mtf':'grid'):'chart';if(cur===v)setView('chart');save();vSync();toast('Вкладка «'+VIEWS[v]+'» убрана. Вернуть — кнопка «+» в шапке');return}
 if(e.target.closest('#vadd')){const M=$('vmenu');if(!M.hidden){M.hidden=true;return}const free=Object.keys(VIEWS).filter(v=>!cfg.tabs.includes(v));M.innerHTML='<div class="vm0">Добавить вкладку</div>'+free.map(v=>`<button data-va="${v}">${VIEWS[v]}</button>`).join('');const rc=$('vadd').getBoundingClientRect(),cw=$('cw').getBoundingClientRect();M.style.position='';M.style.zIndex='';M.style.left=(rc.left-cw.left)+'px';M.style.top=(rc.bottom-cw.top+6)+'px';M.hidden=false;return}
 const b=e.target.closest('[data-v]');if(b)setView(b.dataset.v)};
$('vmenu').onclick=e=>{const b=e.target.closest('[data-va]');if(!b)return;cfg.tabs.push(b.dataset.va);$('vmenu').hidden=true;save();setView(b.dataset.va)};
addEventListener('mousedown',e=>{if(!$('vmenu').hidden&&!e.target.closest('#vmenu')&&!e.target.closest('#vadd')&&!e.target.closest('#rail .radd'))$('vmenu').hidden=true});
$('dmv').onclick=e=>{const t=e.target;
 if(t.closest('[data-dwadd]'))return dwOpen();if(t.closest('[data-dwscan]'))return dwScan();if(t.closest('[data-dwtile]'))return dwTile();if(t.closest('[data-dwset]')){const id=Date.now();[['Покупки рядом',{side:'bid',r:1}],['Продажи рядом',{side:'ask',r:1}],['Крупные от $1M',{min:1000000,r:5}],['Стоят от 10 мин',{age:600,r:3}]].forEach(([nm,o],i)=>(cfg.dw=cfg.dw||[]).push(Object.assign({},DW0,{id:id+i,name:nm},o)));save();dmRender();dwTile();dmRender();return}
 const c=t.closest('[data-dwcfg]');if(c)return dwOpen(c.dataset.dwcfg);const dl=t.closest('[data-dwdel]');if(dl){cfg.dw=cfg.dw.filter(w=>w.id!=dl.dataset.dwdel);save();dmRender();return}
 if(t.closest('#dwed')){const b=t.closest('button');if(t.id==='dwed'){$('dwed').hidden=true;return}if(!b)return;
  if(b.dataset.dk){dwEdit.w[b.dataset.dk]=b.dataset.dk==='eq'?b.dataset.dv==='true':isNaN(+b.dataset.dv)?b.dataset.dv:+b.dataset.dv;dwEd();return}
  if(b.dataset.gk){cfg[b.dataset.gk]=b.dataset.gv==='true'?true:b.dataset.gv==='false'?false:isNaN(+b.dataset.gv)?b.dataset.gv:+b.dataset.gv;save();dwScan();return}
  const x=b.dataset.dwx;if(x==='cancel'||x==='close'){$('dwed').hidden=true;return}
  if(x==='del'){cfg.dw=cfg.dw.filter(w=>w.id!=dwEdit.w.id);save();$('dwed').hidden=true;dmRender();return}
  if(x==='ok'){const w=dwEdit.w;w.name=(w.name||'').trim()||'Окно';let tile=0;if(dwEdit.isNew){const f=dwFree(w.w||380,w.h||300);tile=f.full;delete f.full;Object.assign(w,f);(cfg.dw=cfg.dw||[]).push(w)}else{const i=cfg.dw.findIndex(z=>z.id==w.id);if(i>=0){const el=$('dws').querySelector(`.dwin[data-id="${w.id}"]`);cfg.dw[i]=w}}save();$('dwed').hidden=true;dmRender();if(tile){dwTile();dmRender()}return}return}
 const row=t.closest('tr[data-s]');if(row){pick(row.dataset.s);if(cfg.tt)tigerSend(row.dataset.s)}};
$('dmv').oninput=e=>{const t=e.target;if(!dwEdit)return;if(t.dataset.dn)dwEdit.w.name=t.value;if(t.dataset.dl)dwEdit.w.list=t.value};
$('dmv').ondblclick=e=>{const n=e.target.closest('.dwn');if(n){const id=n.closest('.dwin').dataset.id,w=cfg.dw.find(z=>z.id==id),v=prompt?null:null;n.contentEditable='true';n.focus();document.getSelection().selectAllChildren(n);n.onblur=()=>{n.contentEditable='false';w.name=n.textContent.trim()||w.name;save()};n.onkeydown=k=>{if(k.key==='Enter'){k.preventDefault();n.blur()}};return}
 const row=e.target.closest('tr[data-s]');if(row){dmToggle(false);pick(row.dataset.s)}};
$('dmv').addEventListener('pointerdown',e=>{const tb=e.target.closest('.dwt');if(!tb||e.target.closest('button')||e.target.closest('[contenteditable=true]'))return;const el=tb.parentElement,w=cfg.dw.find(z=>z.id==el.dataset.id);if(!w)return;
 e.preventDefault();const sx=e.clientX-(w.x??0),sy=e.clientY-(w.y??0),S=$('dws');dwDrag=1;el.classList.add('drag');S.appendChild(el);
 const mv=ev=>{w.x=Math.max(0,Math.min(S.clientWidth-el.offsetWidth,ev.clientX-sx));w.y=Math.max(0,Math.min(S.clientHeight-el.offsetHeight,ev.clientY-sy));el.style.left=w.x+'px';el.style.top=w.y+'px';el.style.maxWidth=(S.clientWidth-w.x)+'px';el.style.maxHeight=(S.clientHeight-w.y)+'px'},up=()=>{dwDrag=0;el.classList.remove('drag');removeEventListener('pointermove',mv);removeEventListener('pointerup',up);save()};
 addEventListener('pointermove',mv);addEventListener('pointerup',up)});
$('balv').onclick=()=>{cfg.alOn=!cfg.alOn;save();$('balv').classList.toggle('on',cfg.alOn);alevLoad(sel)};
$('bmg').onclick=()=>mgToggle('coins');$('bmtf').onclick=()=>mgToggle('mtf');
$('bden').onclick=()=>{cfg.denOn=!cfg.denOn;save();$('bden').classList.toggle('on',cfg.denOn);denMain()};
$('mg').onclick=e=>{const c=e.target.closest('.mc');if(!c||cfg.mgMode==='mtf')return;pick(c.dataset.s);if(cfg.tt)tigerSend(c.dataset.s)};
$('mg').ondblclick=e=>{const c=e.target.closest('.mc');if(!c)return;if(cfg.mgMode==='mtf'&&c.dataset.t){tf=c.dataset.t;tfBtns()}cfg.mgOn=false;save();mgBuild();pick(c.dataset.s)};
setInterval(()=>{const b=$('bhv');if(!b)return;const n=hvList().size;b.title=(cfg.hideHv?'Тяжи скрыты из списка ('+n+' монет: объём от '+cfg.hvVol+'M или из вашего списка). Нажмите, чтобы показать.':'Тяжи показаны. Нажмите, чтобы скрыть '+n+' монет с объёмом от '+cfg.hvVol+'M.')+' Монеты, которые за сутки прошли больше '+(cfg.hvMove||15)+'%, тяжами не считаются.';b.textContent=cfg.hideHv?'Тяжи скрыты · '+n:'Тяжи'},2000);
$('bhv').onclick=()=>{cfg.hideHv=!cfg.hideHv;save();$('bhv').classList.toggle('off',cfg.hideHv);ord='';dirty=1;toast(cfg.hideHv?'Тяжи скрыты из списка':'Тяжи снова в списке')};$('bhv').classList.toggle('off',!!cfg.hideHv);
$('blq').onclick=()=>{cfg.lqOn=!cfg.lqOn;save();lqSync()};
$('brbo').onclick=()=>{cfg.rbOn=!cfg.rbOn;save();rbStart(1);if(!cfg.rbOn){rbMkL=[];marks()}$('brbo').classList.toggle('on',cfg.rbOn);toast(cfg.rbOn?'Поиск роботов включён':'Поиск роботов выключен')};$('brbo').classList.toggle('on',cfg.rbOn);
$('bbt').onclick=()=>{cfg.btOn=!cfg.btOn;save();kSwitch();btRender();marks()};
$('bt').onclick=e=>{if(e.target.closest('[data-pclose]')){cfg.btOn=false;save();kSwitch();btRender();marks()}};
$('hd').onclick=e=>{const k=e.target.dataset.k;if(!k)return;sd=sk===k?-sd:-1;sk=k;dirty=1};
$('tf').onclick=e=>{if(e.target.dataset.t){tf=e.target.dataset.t;tfBtns();pick(sel);if(cfg.mgOn&&cfg.mgMode!=='mtf')mgBuild()}};
$('q').oninput=e=>{q=e.target.value;dirty=1};const VST=[0,5,10,20,30,50,75,90,100,150,200,300,500,750,1000,2000,3000,5000],near=v=>VST.reduce((b,x,i)=>Math.abs(x-v)<Math.abs(VST[b]-v)?i:b,0);
