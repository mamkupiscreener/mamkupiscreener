// ===== archive of all alerts
let ARC=lsGet('arc',[]).filter(x=>typeof x==='object');
const ARK={arb:['Арбитраж','#2dd4bf'],ru:['Ерши','#fb923c'],ca:['Свои условия','#c084fc'],mg:['Магнит','#f43f5e'],fr:['Фандинг','#e879f9'],bz:['Фьючерс/спот','#2dd4bf'],ice:['Айсберг','#38bdf8'],lst:['Листинги','#14b8a6'],lc:['Каскад ликвидаций','#ef4444'],flow:['Поток','#22c55e'],wh:['Кит Hyperliquid','#38bdf8'],dex:['DEX','#a78bfa'],cex:['Завод/вывод','#f59e0b'],sm:['Умный кошелёк','#e7b84a'],imp:['Импульс','#f0b90b'],pd:['Памп / дамп','#f97316'],ps:['Прострел','#a78bfa'],rb:['Робот','#22d3ee'],al:['Ценовой алерт','#60a5fa'],den:['Плотность','#2ebd85'],sx:['Спред BingX','#14b8a6']};
let arSave=null;const arPut=()=>{clearTimeout(arSave);arSave=null;try{localStorage.setItem('arc',JSON.stringify(ARC))}catch(e){ARC.length=Math.min(ARC.length,1000)}};addEventListener('pagehide',()=>{if(arSave)arPut()});
// автоотсев: тип алертов, который через 15 минут угадывает реже порога (от 30 случаев), не звенит, не всплывает и не идёт в Telegram — но в архив пишется и статистика считается дальше
const ALW=['imp','pd','ps','rb','den','lc','ice','mg','fr','bz'];
function alWeak(k){if(!cfg.alAuto||!ALW.includes(k))return false;const c=ALS.st[k]&&ALS.st[k][15];return !!(c&&c.n>=30&&c.w/c.n*100<(cfg.alAutoP||45))}
const alMuted=k=>!!(cfg.alMute&&cfg.alMute[k])||alWeak(k);
const muteNow=(k,s)=>{if(alMuted(k)){MUTE_S={s,t:Date.now()};weakT=Date.now()}};   // вид выключен: всплывашка и звук, которые идут до записи в архив, тоже молчат
// молчит ли сигнал целиком: вид выключен, монета без алертов или «только сильные». Раньше это решала всплывашка, и при выключенных всплывашках звук, голос и окно Windows приходили всё равно.
// Громкому сигналу возвращаем звук: заглушенный сигнал другой монеты в ту же секунду его не касается
function hush(k,s,gh){const off=k!=='al'&&alMuted(k),m=off||cmMuted(s)||!!(gh&&cfg.strong&&!sigStrong(Object.assign({s},gh)));if(off)MUTE_S={s,t:Date.now()};weakT=m?Date.now():0;return m}
function arch(k,s,txt,dir,extra){try{pfInc(k)}catch(e){erq(e)}if(alMuted(k)&&k!=='al'&&k!=='flow'){MUTE_S={s,t:Date.now()};weakT=Date.now();try{document.querySelectorAll('#ctoasts .ct:not(.al)').forEach(e=>{if(e.dataset.s===s&&Date.now()-(e._t0||0)<600)e.remove()})}catch(e){erq(e)}}const d=D[s];let st=null;try{const src={rb:'rb',imp:'imp',pd:'pm'}[k];if(src&&dir){const g=ghVerdict(src,dir,s)||(k==='pd'?ghVerdict('imp',dir,s):null);st=g&&!/мало сделок/.test(g.t)?g.v:null}}catch(e){erq(e)}
 ARC.unshift(Object.assign({t:Date.now(),k,s,txt,dir:dir||0,p:d&&d.p?d.p:null,st},extra||{}));try{feedNew()}catch(e){erq(e)}if(ARC.length>3000)ARC.length=3000;clearTimeout(arSave);arSave=setTimeout(arPut,1500);if(cfg.arView)arRender()}
let arK='all',arP=24,arQ='';
function arRender(full){if(!cfg.arView)return;const H=$('arh');
 if(!H.dataset.ok){H.dataset.ok=1;H.innerHTML=`<div class="rbtop"><div><b class="tt">Архив алертов</b><div class="rbs" id="arsub"></div></div><div class="rbbtn"><button class="btn" data-arcsv="1">Скачать CSV</button><button class="btn" data-arclr="1">Очистить</button></div></div><div id="arst"></div><div class="rbbar"><input id="arq" placeholder="Монета…" autocomplete="off"><div id="arfl"></div></div>`;$('arq').oninput=e=>{arQ=qNorm(e.target.value);arRender()}}
 const now=Date.now(),inP=x=>!arP||now-x.t<=arP*3600e3,base=ARC.filter(x=>inP(x)&&(!arQ||x.s.includes(arQ))),a=base.filter(x=>arK==='all'||x.k===arK);
 $('arsub').textContent=`Хранится ${nP(ARC.length,'событие','события','событий')} в этом браузере · новые появляются сразу`;
 const cnt={};base.forEach(x=>cnt[x.k]=(cnt[x.k]||0)+1);const tc={};base.forEach(x=>tc[x.s]=(tc[x.s]||0)+1);const top=Object.entries(tc).sort((a,b)=>b[1]-a[1]).slice(0,3);
 $('arst').innerHTML=`<div class="rbk"><span>Событий за период</span><b>${base.length}</b><i>${arP?'за '+(arP<24?arP+' ч':arP/24+' д'):'за всё время'}</i></div>`+/* типы без событий не показываем: 22 нуля прятали то, что есть */Object.keys(ARK).filter(k=>cnt[k]).map(k=>`<div class="rbk"><span>${ARK[k][0]}</span><b style="color:color-mix(in srgb,${ARK[k][1]} 68%,var(--t,#888))">${cnt[k]||0}</b></div>`).join('')+(top.length?`<div class="rbk wide"><span>Чаще всего</span><b class="rbx">${top.map(([s,n])=>`<em>${s.replace('USDT','')} <b>${n}</b></em>`).join('')}</b></div>`:'');
 const chip=(a,on,t,c)=>`<button ${a} class="${on?'on':''}"${on&&c?` style="--cc:${c}"`:''}>${t}</button>`;
 $('arfl').innerHTML=`<span class="fc">${chip('data-ark="all"',arK==='all','Все <i>'+base.length+'</i>')}${Object.keys(ARK).filter(k=>cnt[k]||arK===k).map(k=>chip(`data-ark="${k}"`,arK===k,`<span class="dot" style="background:${ARK[k][1]}"></span>${ARK[k][0]} <i>${cnt[k]||0}</i>`,ARK[k][1])).join('')}</span><span class="fc">${[[1,'1 час'],[24,'24 часа'],[168,'7 дней'],[0,'Всё время']].map(([v,t])=>chip(`data-arp="${v}"`,arP===v,t)).join('')}</span>`;
 if(!a.length){$('arl').innerHTML=`<div class="emp"><div class="rbrad"><i></i><i></i><i></i><b>🗂</b></div><h4>Пока пусто</h4><p>Сюда попадают все сигналы: импульсы, пампы и дампы, прострелы, роботы, ценовые алерты и подходы к плотностям — даже если окно на сайте было выключено.</p></div>`;return}
 let day='',out='<table class="art"><tr><th>Время</th><th>Тип</th><th>Монета</th><th>Что было</th><th title="Цена в момент сигнала">Цена тогда</th><th title="Куда ушла цена относительно сигнала через 15 минут и через час. Считается через час после алерта">15 мин / 1 час</th><th title="Как изменилась цена с момента сигнала">С тех пор</th></tr>';
 a.slice(0,600).forEach(x=>{const dt=new Date(x.t),dd=dt.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});if(dd!==day){day=dd;out+=`<tr class="ard"><td colspan="7">${dd===new Date(Date.now()).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})?'Сегодня':dd}</td></tr>`}
  const d=D[x.s],ch=d&&d.p&&x.p?(d.p/x.p-1)*100:null;out+=`<tr class="rr" data-as="${hx(x.s)}"><td class="mut">${dt.toTimeString().slice(0,8)}</td><td><span class="rbt" style="--c:${(ARK[x.k]||[0,'#888'])[1]}">${(ARK[x.k]||['Другое'])[0]}</span></td><td><b>${hx(x.s.replace('USDT',''))}</b></td><td>${hx(x.txt)}</td><td>${x.p!=null?x.p.toFixed(dp(x.p)):'–'}</td><td>${(r=>{const f=v=>`<span class="${v>=0?'up':'dn'}">${v>=0?'+':'−'}${Math.abs(v).toFixed(1)}%</span>`;return r&&r[3]?f(r[5])+' / '+f(r[6]):r?`±${r[5].toFixed(1)}% / ±${r[6].toFixed(1)}%`:'<span class="mut">–</span>'})(aoRes(x))}</td><td>${ch==null?'–':`<span style="color:${ch>=0?cfg.col.g:cfg.col.r}">${pcS(ch,2)}</span>`}</td></tr>`});
 $('arl').innerHTML=out+'</table>'+(a.length>600?'<div class="lg2">Показаны последние 600. Уточните фильтр или скачайте CSV.</div>':'')}
setInterval(()=>{if(cfg.arView)arRender()},5000);
// аналитика импульса: объём к норме, перевес покупателей/продавцов, ОИ, RSI, ликвидации; оценка силы 1–3
// тип движения по цене и ОИ. ОИ берём в контрактах, а не в долларах: в долларах он «растёт» вместе с ценой, даже если новых позиций нет
const MVT={nl:['Новые лонги','в рынок заходят новые покупатели','#2ebd85'],sq:['Шорт-сквиз','растёт на закрытии шортов — может быстро выдохнуться','#f97316'],ns:['Новые шорты','открывают новые шорты','#f6465d'],ll:['Вынос лонгов','закрываются и ликвидируются лонги — может отскочить','#a78bfa']};
function mvType(dir,oi,thr){if(oi==null||!isFinite(oi)||!dir)return null;if(Math.abs(oi)<(thr||.5))return null;return dir>0?(oi>0?'nl':'sq'):(oi>0?'ns':'ll')}
const mvTx=(k,oi)=>k&&MVT[k]?`${MVT[k][0]}: ОИ ${oi>=0?'+':'−'}${Math.abs(oi).toFixed(1)}% — ${MVT[k][1]}`:'';
// фильтр по биткоину: сигнал против рынка — монета растёт, а BTC за 5 минут упал на порог (или наоборот)
function btcMove(){const d=D.BTCUSDT;if(!d||!d.p||!d.h||!d.h.length)return null;const t0=Date.now()-5*6e4;let p0=null;for(const x of d.h){if(x[0]<=t0)p0=x[1];else break}return p0>0?(d.p/p0-1)*100:null}
function btcAgainst(s,dir){const f=cfg.btcF||'mark';if(f==='off'||s==='BTCUSDT'||!dir)return null;const m=btcMove(),thr=cfg.btcFP||1;return m!=null&&(dir>0?m<=-thr:m>=thr)?m:null}
const btcTx=m=>`⚠️ Против рынка: BTC ${m>=0?'+':'−'}${Math.abs(m).toFixed(1)}% за 5 мин`;
// звёзды — насколько движение необычно для этой монеты, а не шанс, что оно продолжится: на 28 днях импульсы с тремя звёздами шли дальше так же часто, как с одной
async function impEnrich(d,hit,W,pct){const m={kn:pct&&d.natr>0?pct/d.natr:null};try{if(!(window.bnBan&&bnBan())){const K=await j(`${F}/fapi/v1/klines?symbol=${d.s}&interval=1m&limit=60`);m._w=impWhy(d,hit,K,W,pct).catch(e=>{erq(e);return null});const n=K.length,w=Math.max(1,Math.min(W,20)),cur=K.slice(n-w),prev=K.slice(Math.max(0,n-w-30),n-w);
  const qv=x=>+x[7],tb=x=>+x[10],vC=cur.reduce((a,x)=>a+qv(x),0)/w,vP=prev.length?prev.reduce((a,x)=>a+qv(x),0)/prev.length:0;m.vr=vP>0?vC/vP:null;const tq=cur.reduce((a,x)=>a+qv(x),0);m.buy=tq>0?cur.reduce((a,x)=>a+tb(x),0)/tq*100:null;m.vol=tq;
  const cl=K.map(x=>+x[4]);let g=0,l=0;for(let i=n-14;i<n;i++){const ch=cl[i]-cl[i-1];if(ch>0)g+=ch;else l-=ch}m.rsi=l===0?100:100-100/(1+g/l)}}catch(e){erq(e)}
 try{if(!(window.bnBan&&bnBan())){const [H,o]=await Promise.all([j(`${F}/futures/data/openInterestHist?symbol=${d.s}&period=5m&limit=6`),j(`${F}/fapi/v1/openInterest?symbol=${d.s}`).catch(()=>null)]);
   const t0=Date.now()-Math.max(W,5)*6e4;let a=null;if(Array.isArray(H)){for(const x of H)if(+x.timestamp<=t0)a=+x.sumOpenInterest;if(a==null&&H.length)a=+H[0].sumOpenInterest}
   const b=o&&+o.openInterest>0?+o.openInterest:Array.isArray(H)&&H.length?+H[H.length-1].sumOpenInterest:null;m.oi=a>0&&b>0?(b/a-1)*100:null}}catch(e){erq(e)}
 try{const t0=Date.now()-W*6e4;m.liq=(typeof lqs!=='undefined'?lqs:[]).filter(e=>e.s===d.s&&e.t>=t0).reduce((a,e)=>a+(e.usd||e.v||0),0)}catch(e){erq(e)}
 ['vr','buy','oi','rsi'].forEach(k=>{if(!isFinite(m[k]))m[k]=null});m.fr=d.fr!=null?d.fr*100:null;m.mv=mvType(hit,m.oi);if(m._w){const o=await m._w;delete m._w;if(o){o.oi=m.oi;try{m.why=whyText(o,v=>fm(v),whyPf)}catch(e){erq(e)}}}let sc=1;if(m.vr>=3)sc++;if(m.kn>=2)sc++;m.sc=sc;return m}
// Пометки «чаще откатывают» убраны 22.12: на новых данных (август–23 ноября, 19 тыс. импульсов) не подтвердились — в ноябре 54% и 45% откатов через 15 минут при обычных 54%
const impBtc=(s,hit)=>{const b=s==='BTCUSDT'?null:btcMove();return b!=null&&b*hit>=.5?b:null};
// ТИХИЙ ЧАС: если монета час до импульса ходила меньше 0.6 своего обычного часа (медиана за сутки), движение чаще гаснет — алерт не шлём, в панели импульсов он остаётся с пометкой.
// Август–23 ноября, 27 тыс. импульсов: таких 14%, шире обычного потом ходят 38–42% против 74–76% у остальных, и на них приходится 4% сильных движений. Памп от 10% шлём всегда: он ходит широко и после тихого часа.
// Данные заранее готовит natrLoop, поэтому алерт не ждёт; нет свежих данных — шлём как обычно
const IQ=.6;
function impCalm(d,n){if(cfg.scQ===false||!(d.hM>0)||!d.k5||!(n-d.hT<3*36e5))return null;const a=d.k5.filter(x=>x[0]>=n-65*6e4&&x[0]+3e5<=n-5*6e4);if(a.length<10||d.k5T<a[a.length-1][0]+3e5||n-a[a.length-1][0]>15*6e4)return null;
 let h=0,l=Infinity;for(const x of a){if(x[1]>h)h=x[1];if(x[2]<l)l=x[2]}const r=(h/l-1)*100/d.hM;return r<IQ?r:null}
const impM=m=>!m?'':(['vr','buy','oi','rsi','fr'].forEach(k=>{if(!isFinite(m[k]))m[k]=null}),[m.kn!=null&&isFinite(m.kn)?'ход ×'+m.kn.toFixed(1)+' к обычной свече':'',m.vr!=null?'объём ×'+m.vr.toFixed(1):'',m.buy!=null?(m.buy>=50?'покупки '+Math.round(m.buy)+'%':'продажи '+Math.round(100-m.buy)+'%'):'',m.oi!=null?'ОИ '+pcS(m.oi,1):'',m.rsi!=null?'RSI '+Math.round(m.rsi):'',m.liq?'ликв. $'+fm(m.liq):'',m.fr!=null?'фанд. '+pcS(m.fr,3):''].filter(Boolean).join(' · '));
const impStars=m=>m&&m.sc?'★'.repeat(m.sc)+'☆'.repeat(3-m.sc):'';
// что было после сигнала: через 5/15/60 минут (в сторону сигнала — продолжение)
setInterval(()=>{const now=Date.now();imps.forEach(e=>{const d=D[e.s];if(!d||!d.p||!e.p)return;const r=(d.p/e.p-1)*100*e.dir;[[5,'r5'],[15,'r15'],[60,'r60']].forEach(([mn,k])=>{if(e[k]==null&&lateOk(now-e.t,mn))e[k]=r});e.rn=r});impDirty=1},10000);
function impStat(){const L=imps.filter(e=>e.r15!=null);if(L.length<3)return '';const ok=L.filter(e=>e.r15>0).length;return `продолжение через 15 мин: ${Math.round(ok/L.length*100)}% из ${L.length}`}
function fireImp(d,hit,pct,n){try{ghOpen('imp',d.s,hit>0?1:-1,`${hit>0?'Импульс ▲':'Импульс ▼'} ${pct.toFixed(1)}% за ${cfg.scW}м`,40+Math.min(40,pct/(cfg.scP||2)*15))}catch(e){erq(e)}const big=pct>=cfg.pdP;d.hot=(n||Date.now())+10*6e4;d.hdir=hit;d.hlv=big?'pd':'imp';const c=d.s.replace('USDT',''),t=(big?(hit>0?'🔥 Памп ':'❄ Дамп '):(hit>0?'⚡ Импульс ▲ ':'⚡ Импульс ▼ '))+c+' '+pcS(hit>0?pct:-pct,1)+' за '+cfg.scW+'м';
 if(cfg.scStrong||cfg.oiOnly){const e0={t:Date.now(),s:d.s,dir:hit,pct,p:d.p,kind:big?'pd':'imp'};imps.unshift(e0);if(imps.length>50)imps.pop();impDirty=1;impEnrich(d,hit,cfg.scW,pct).then(m=>{e0.m=m;impDirty=1;if((!cfg.scStrong||m.sc>=2)&&(!cfg.oiOnly||m.oi>=.5))fireImp2(d,hit,pct,big,c,t,e0)});return}
 const e1={t:Date.now(),s:d.s,dir:hit,pct,p:d.p,kind:big?'pd':'imp'};imps.unshift(e1);if(imps.length>50)imps.pop();/* алерт уходит сразу, причину и пометку об откате дописываем в него через секунду-две */fireImp2(d,hit,pct,big,c,t,e1);impEnrich(d,hit,cfg.scW,pct).then(m=>{e1.m=m;impDirty=1;impWhyPut(e1)})}
/* импульс против того, что было перед ним (+6.8% за минуту после −17%) — это отскок после пролива, а не начало пампа: пишем это прямо в алерте */
function impBack(d,hit,pct){const hs=d.h;if(!hs||hs.length<10)return 0;const n=Date.now(),w=cfg.scW*6e4;if(hs[0][0]>n-w-5*6e4)return 0;let pw=null,p0=null;for(const x of hs){if(p0==null&&x[0]>=n-w-15*6e4)p0=x[1];if(x[0]<=n-w)pw=x[1];else break}if(!p0||!pw)return 0;const pr=(pw/p0-1)*100;return Math.sign(pr)!==Math.sign(hit)&&Math.abs(pr)>=Math.max(2.5,.8*pct)?Math.abs(pr):0}
function fireImp2(d,hit,pct,big,c,t,e){const bag=btcAgainst(d.s,hit);if(bag!=null){e.bag=bag;impDirty=1;if((cfg.btcF||'mark')==='mute')return;t+=' · ⚠ против BTC'}
 if(!big){const q=impCalm(d,Date.now());if(q!=null){e.q=q;impDirty=1;return}}
 const bx=impBack(d,hit,pct);if(bx){e.bx=bx;t+=` · ↩ ${hit>0?'отскок после −':'откат после +'}${bx.toFixed(1)}%`}
 const wb=impBtc(d.s,hit);if(e.m&&e.m.why){t+=' · из-за чего: '+e.m.why;e.wOk=1}if(wb!=null){e.wb=wb;t+=` · вместе с BTC ${wb>0?'+':'−'}${Math.abs(wb).toFixed(1)}%`}
 /* монета идёт волнами: сколько импульсов/пампов по ней уже было за 2 часа (как «🔁» у сервера) */
 const rp=ARC.filter(x=>x.s===d.s&&(x.k==='imp'||x.k==='pd')&&Date.now()-x.t<2*36e5).length;if(rp)t+=` · 🔁 ${rp+1}-й за 2 ч`;
 const mu=hush(big?'pd':'imp',d.s,{src:'imp',dir:hit>0?1:-1});if(cfg.iToast){toast(t,d.s,15000,{src:'imp',dir:hit>0?1:-1});const x=$('ctoasts').firstElementChild;if(x&&x.dataset.s===d.s&&Date.now()-x._t0<200)e.el=x}if(cfg.iSnd){sfx(big?(hit>0?cfg.sUp:cfg.sDn):cfg.sImp);say((big?(hit>0?'Памп ':'Дамп '):(hit>0?'Импульс вверх ':'Импульс вниз '))+c+' '+vPct(pct))}
 if(cfg.iSys&&!mu)sysN(t,'Цена '+d.p+(d.natr!=null?' · NATR '+d.natr.toFixed(2):''),d.s);if(cfg.tgSc){const go=()=>{const cc=tgCard(d,`${big?(hit>0?'🔥 Памп':'❄️ Дамп'):'⚡ Импульс'} <code>${hx(c)}</code> <b>${pcS(hit>0?pct:-pct,1)}</b> за ${cfg.scW}м`+(e.m?`  ${impStars(e.m)}\n${impM(e.m)}`+(e.m.why?`\n🧩 Из-за чего: ${hx(e.m.why)}`:'')+(e.m.mv?`\n↻ ${mvTx(e.m.mv,e.m.oi)}`:''):'')+(bag!=null?'\n'+btcTx(bag):'')+(wb!=null?`\nВместе с BTC (${wb>0?'+':'−'}${Math.abs(wb).toFixed(1)}% за 5 мин)`:'')+(bx?`\n↩️ ${hit>0?'Отскок: перед этим упала':'Откат: перед этим выросла'} на ${bx.toFixed(1)}%`:'')+(rp?`\n🔁 ${rp+1}-й сигнал по ${hx(c)} за 2 часа — монета идёт волнами`:''));tgSend(cc.text,0,cc.kb,big?'pd':'imp',{src:'imp',dir:hit>0?1:-1,s:d.s})};if(e.m)go();else{let dn=0;const t0=Date.now(),iv=setInterval(()=>{if(dn)return;if(e.m||Date.now()-t0>5000){dn=1;clearInterval(iv);go()}},200)}}
 arch(big?'pd':'imp',d.s,(big?(hit>0?'Памп ':'Дамп '):(hit>0?'Импульс вверх ':'Импульс вниз '))+pcS(hit>0?pct:-pct,1)+' за '+cfg.scW+' мин'+(e.m&&e.m.why?' · '+e.m.why:''),hit);if(ARC[0]&&ARC[0].s===d.s)e.arc=ARC[0];impDirty=1;dirty=1;if(cfg.tt&&cfg.tImp)tigerSend(d.s)}
const scReady=()=>Object.values(D).filter(d=>okS(d)&&d.h&&d.h.length&&d.h[0][0]<=Date.now()-cfg.scW*6e4*.7).length;
const SITE='https://mamkupiscreener.github.io/mamkupiscreener/';
const hx=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const sg2=v=>(v>0?'+':'')+v;
function tgCard(d,head){const pr=dp(d.p),pct=v=>pcS(v,1),L=[head],a=[],b=[],c=[];
 a.push(`<code>${d.p.toFixed(pr)}</code>`);if(d.ch!=null)a.push('24ч '+pct(d.ch));if(d.ch1h!=null)a.push('1ч '+pct(d.ch1h));if(d.ch15!=null)a.push('15м '+pct(d.ch15));
 if(d.natr!=null)b.push('NATR '+d.natr.toFixed(2));if(d.vol!=null)b.push('V $'+fm(d.vol));if(d.v5!=null&&d.vavg>0)b.push('5м $'+fm(d.v5)+' ×'+(d.v5/d.vavg).toFixed(1));
 if(d.fr!=null)c.push('F '+(d.fr*100).toFixed(3)+'%');if(d.oi!=null&&isFinite(d.oi))c.push('ОИ '+pct(d.oi));if(d.cor!=null)c.push('BTC '+d.cor.toFixed(2));if(d.den)c.push('🧱'+(d.den.side>0?'▲':'▼')+'$'+fm(d.den.usd)+' '+d.den.dist.toFixed(1)+'%');
 [a,b,c].forEach(x=>{if(x.length)L.push(x.join(' · '))});
 const kb={inline_keyboard:[[{text:'📈 Открыть в скринере',url:SITE+'#'+d.s.replace('USDT','')}]]};
 return {text:L.join('\n'),kb}}
let botUn='';setTimeout(()=>{if(WORKER_URL)fetch(WORKER_URL+'/botinfo').then(r=>r.json()).then(r=>{if(r&&r.username)botUn=r.username}).catch(()=>{})},0);

// ===== мнение призрака об алерте: как такие сигналы отрабатывали у него на бумаге
function ghVerdict(src,dir,s){if(typeof GH==='undefined'||cfg.ghVerd===false)return null;const from=Date.now()-30*864e5;
 // кто из призраков сейчас лучший (за 30 дней) и торгует этот сигнал — его мнение и берём
 const pool=gtPool().filter(g=>!g.inv).map(g=>{const L=g.hist.filter(x=>x.t1>=from);return {g,L,sum:L.reduce((a,x)=>a+x.r,0)}}).filter(o=>o.L.length>=10).sort((a,b)=>b.sum-a.sum);
 let who=null,A=[];for(const o of pool){const B=o.L.filter(x=>x.src===src&&(x.sd??x.dir)===dir);if(B.length>=5){who=o.g;A=B;break}}
 if(!who){who={n:'Призрак',ic:'👻',main:1};A=GH.hist.filter(x=>x.t1>=from&&x.src===src&&x.dir===dir)}
 const nm=(GHK[src]||src)+(dir>0?' лонг':' шорт'),st=L=>{const w=L.filter(x=>x.r>0),gw=w.reduce((a,x)=>a+x.r,0),gl=-L.filter(x=>x.r<=0).reduce((a,x)=>a+x.r,0);return {n:L.length,wr:L.length?w.length/L.length*100:0,pf:gl?gw/gl:(gw>0?9:0),avg:L.length?(gw-gl)/L.length:0}};
 const a=st(A),C=st(A.filter(x=>x.s===s)),c=s.replace('USDT',''),wn=who.main?'👻 Призрак':`${who.ic} ${who.n} (лучший призрак)`;
 if(a.n<5)return {v:0,t:`👻 Призрак: по «${nm}» пока мало сделок (${a.n} из 5) — оценки нет`};
 const v=a.pf>=1.3&&a.avg>0?1:a.pf>=.9?0:-1,lab=v>0?'✅ хороший':v<0?'❌ плохой':'➖ средний';
 let t=`${wn}: ${lab} · ${nm.toLowerCase()}: ${a.n} сд. за 30 дн., в плюс ${Math.round(a.wr)}%, ср. ${pcS(a.avg,2)}`;
 if(C.n>=3)t+=` · на ${c}: ${C.n} сд., ср. ${pcS(C.avg,2)}${C.avg<0&&v>=0?' ⚠ тут сливает':C.avg>0&&v<0?' — тут в плюсе':''}`;
 return {v,t}}

