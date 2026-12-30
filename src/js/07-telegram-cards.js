// ===== алерт-карточка картинкой для Telegram
function tgStrip(s){return String(s).replace(/<[^>]+>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')}
// mamkupi: карточка алерта для Telegram в стиле карточек вкладки «Пампы». Чистый Canvas 2D, без внешних библиотек —
// один и тот же код рисует карточку в браузере (скринер) и на сервере (QuickChart, плагин Chart.js).
function mkCardDraw(g, W, H, d) {
  var FF = d.ff || 'Inter, "Segoe UI", "DejaVu Sans", sans-serif', P = d.bleed ? 24 : 22, R = d.bleed ? 0 : 20;
  var rr = function (x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  var fit = function (t, w) { t = String(t); if (g.measureText(t).width <= w) return t; while (t.length > 1 && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
  var wrap = function (t, w, max) { var words = String(t).split(' '), out = [], cur = ''; for (var i = 0; i < words.length; i++) { var s = cur ? cur + ' ' + words[i] : words[i]; if (g.measureText(s).width > w && cur) { out.push(cur); cur = words[i]; } else cur = s; } if (cur) out.push(cur); if (out.length > max) { out = out.slice(0, max); out[max - 1] = fit(out[max - 1] + ' …', w); } return out; };
  // фон и сама карточка
  g.fillStyle = d.bleed ? '#17181d' : '#0d0e11'; g.fillRect(0, 0, W, H);
  var m = d.bleed ? 0 : 14, cx = m, cy = m, cw = W - 2 * m, ch = H - 2 * m;
  if (!d.bleed) { g.fillStyle = '#17181d'; rr(cx, cy, cw, ch, R); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 1.5; rr(cx + .75, cy + .75, cw - 1.5, ch - 1.5, R); g.stroke(); }
  if (d.accent) { g.save(); rr(cx, cy, cw, ch, R); g.clip(); g.fillStyle = d.accent; g.fillRect(cx, cy, 5, ch); g.restore(); }
  var x0 = cx + P, x1 = cx + cw - P, y = cy + P;
  // шапка: плашка стадии · монета · оценка
  g.textBaseline = 'middle'; g.font = '600 16px ' + FF;
  var tg = d.tag || { t: '', c: '#9aa0ac' }, tw = g.measureText(tg.t).width + 34;
  g.fillStyle = 'rgba(255,255,255,0.07)'; rr(x0, y, tw, 34, 9); g.fill();
  g.fillStyle = tg.c; g.beginPath(); g.arc(x0 + 14, y + 17, 5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d6d9e0'; g.fillText(tg.t, x0 + 25, y + 18);
  g.font = '800 30px ' + FF; g.fillStyle = '#ffffff'; var cn = fit(d.coin, x1 - x0 - tw - 120); g.fillText(cn, x0 + tw + 14, y + 18);
  if (d.badge) { g.font = '800 18px ' + FF; var bw = Math.max(44, g.measureText(d.badge.t).width + 20); g.fillStyle = d.badge.bg || 'rgba(231,184,74,0.18)'; rr(x1 - bw, y + 2, bw, 30, 8); g.fill(); g.fillStyle = d.badge.c || '#e7b84a'; g.textAlign = 'center'; g.fillText(d.badge.t, x1 - bw / 2, y + 18); g.textAlign = 'left'; }
  y += 50;
  // мини-график
  var sh = 112; g.fillStyle = 'rgba(255,255,255,0.035)'; rr(x0, y, x1 - x0, sh, 14); g.fill();
  var S = d.spark || [];
  if (S.length > 1) {
    var lo = Math.min.apply(null, S), hi = Math.max.apply(null, S), sp = (hi - lo) || hi * 0.002 || 1, gx0 = x0 + 10, gx1 = x1 - 10, gy0 = y + 34, gy1 = y + sh - 12;
    var px = function (i) { return gx0 + (gx1 - gx0) * i / (S.length - 1); }, py = function (v) { return gy1 - (v - lo) / sp * (gy1 - gy0); };
    var grd = g.createLinearGradient(0, gy0, 0, gy1); grd.addColorStop(0, (d.sparkFill || 'rgba(46,189,133,0.22)')); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.beginPath(); g.moveTo(px(0), gy1); for (var i = 0; i < S.length; i++) g.lineTo(px(i), py(S[i])); g.lineTo(px(S.length - 1), gy1); g.closePath(); g.fillStyle = grd; g.fill();
    g.beginPath(); for (var j = 0; j < S.length; j++) { if (j) g.lineTo(px(j), py(S[j])); else g.moveTo(px(j), py(S[j])); } g.strokeStyle = d.sparkCol || '#8d877b'; g.lineWidth = 3; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.arc(px(S.length - 1), py(S[S.length - 1]), 4.5, 0, Math.PI * 2); g.fillStyle = d.sparkCol || '#8d877b'; g.fill();
  }
  if (d.sparkLbl) { g.textAlign = 'right'; g.font = '500 15px ' + FF; var sub = d.sparkSub || '', sw = g.measureText(sub).width; g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillText(sub, x1 - 12, y + 20); g.font = '800 17px ' + FF; g.fillStyle = d.sparkLblC || '#2ebd85'; g.fillText(d.sparkLbl, x1 - 16 - sw, y + 20); g.textAlign = 'left'; }
  if (d.price) { g.font = '700 15px ' + FF; g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillText(d.price, x0 + 12, y + 20); }
  y += sh + 12;
  // плитки метрик 3×2
  var T = d.tiles || [], cols = 3, gap = 10, tw2 = (x1 - x0 - gap * (cols - 1)) / cols, th = 62;
  for (var k = 0; k < T.length; k++) { var tx = x0 + (k % cols) * (tw2 + gap), ty = y + Math.floor(k / cols) * (th + gap); g.fillStyle = 'rgba(255,255,255,0.045)'; rr(tx, ty, tw2, th, 12); g.fill();
    g.font = '500 14px ' + FF; g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillText(fit(T[k][0], tw2 - 24), tx + 12, ty + 20);
    g.font = '800 19px ' + FF; g.fillStyle = T[k][2] || '#ffffff'; g.fillText(fit(T[k][1], tw2 - 24), tx + 12, ty + 44); }
  y += Math.ceil(T.length / cols) * (th + gap) + 6;
  // строки: кто покупает, подробности
  var L = d.lines || [];
  for (var m = 0; m < L.length; m++) { var it = L[m]; g.font = (it.b ? '600 ' : '500 ') + '16px ' + FF; var rows = wrap(it.t, x1 - x0 - 34, it.max || 2);
    var ic = it.ic || 'dot', icx = x0 + 9, icy = y + 12, icc = it.ic === 'info' ? 'rgba(255,255,255,0.4)' : (it.c || '#a78bfa');
    g.fillStyle = icc; g.strokeStyle = icc; g.lineWidth = 2;
    if (ic === 'who') { g.beginPath(); g.arc(icx, icy - 4, 4.5, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(icx, icy + 9, 8, Math.PI * 1.12, Math.PI * 1.88); g.fill(); }
    else if (ic === 'info') { g.beginPath(); g.arc(icx, icy, 8, 0, Math.PI * 2); g.stroke(); g.fillRect(icx - 1.2, icy - 1, 2.4, 6); g.fillRect(icx - 1.2, icy - 5.5, 2.4, 2.4); }
    else { g.beginPath(); g.arc(icx, icy, 5, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = it.ic === 'info' ? 'rgba(255,255,255,0.55)' : (it.tc || '#e9ebf0');
    for (var q = 0; q < rows.length; q++) g.fillText(rows[q], x0 + 26, y + 12 + q * 22);
    y += rows.length * 22 + 10; }
  // подвал
  g.font = '700 12.5px ' + FF; g.fillStyle = 'rgba(231,184,74,0.6)'; g.fillText('MAMKUPI SCREENER', x0, cy + ch - P + 4);
  if (d.foot) { g.textAlign = 'right'; g.font = '500 12.5px ' + FF; g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillText(fit(d.foot, x1 - x0 - 170), x1, cy + ch - P + 4); g.textAlign = 'left'; }
  return y;
}

// карточка алерта для Telegram — как карточки вкладки «Пампы»: стадия, монета, оценка, мини-график, 6 плиток, кто покупает, подробности
async function tgImg(t,s,kind){const K0=await j(`${F}/fapi/v1/klines?symbol=${s}&interval=1m&limit=240`);if(!K0||K0.length<20)throw 0;
 const k=K0.map(x=>({t:+x[0],o:+x[1],c:+x[4],q:+x[7],tb:+x[10]})),last=k[k.length-1].c,at=n=>k[Math.max(0,k.length-1-n)].c,d=D[s]||{},coin=s.replace('USDT','');
 const pc=v=>v==null||!isFinite(v)?'–':pcS(+v,1),G='#3ddc97',Rd='#f6465d',M='#9aa0ac',cc=v=>v==null||!isFinite(v)?M:v>0?G:v<0?Rd:M,
  clean=x=>String(x||'').replace(/<[^>]+>/g,'').replace(/[^\p{L}\p{N}%+\-−.,:;·×$€()\/▲▼→—–!@«»"' ]/gu,'').replace(/\s+/g,' ').trim(),noCoin=x=>x.replace(new RegExp('(^|\\s)'+coin+':?(?=\\s|$)'),' ').replace(/\s+/g,' ').trim();
 const L=tgStrip(t).split('\n').filter(Boolean),hd0=L[0]||'',hd=clean(hd0),
  // у каскадов, фандинга и айсбергов слова «лонг/шорт» значат обратное направлению цены — для них направление задаём явно
  dir=kind==='lc'?(/лонгов/.test(hd0)?-1:/шортов/.test(hd0)?1:0):kind==='fr'?(/шорты платят/i.test(t)?1:/лонги платят/i.test(t)?-1:0):kind==='ice'?(/на покупку/.test(hd0)?1:/на продажу/.test(hd0)?-1:0):kind==='flow'?(/против шорта/.test(hd0)?1:/против лонга/.test(hd0)?-1:0):/появился на/.test(hd0)?(/покупает/.test(t)?1:/продаёт/.test(t)?-1:0):
   /▼|⬇|[Дд]амп|вниз|продаёт|продаваш|шорт|[-−]\d+(?:[.,]\d+)?%/.test(hd0)?-1:/▲|⬆|[Пп]амп|вверх|покупа|аптик|лонг|\+\d/.test(hd0)?1:0,col=dir>0?G:dir<0?Rd:'#e7b84a';
 const o=typeof PM!=='undefined'&&PM[s]&&Date.now()-(PM[s].t||0)<20*6e4?PM[s]:null,S=o&&o.st&&PMST[o.st]?PMST[o.st]:null,isP=kind==='pd'||(!kind&&S);
 let oi=o&&o.oi!=null?o.oi:null;if(oi==null)try{const a=await j(`${F}/futures/data/openInterestHist?symbol=${s}&period=5m&limit=13`);if(Array.isArray(a)&&a.length>2)oi=(+a[a.length-1].sumOpenInterest/+a[0].sumOpenInterest-1)*100}catch(e){erq(e)}
 const c15=o&&o.c15!=null?o.c15:(last/at(15)-1)*100,c1h=o&&o.c1!=null?o.c1:(last/at(60)-1)*100,c4h=o&&o.c4!=null?o.c4:(last/k[0].o-1)*100,q15=k.slice(-15).reduce((a,x)=>a+x.q,0),qAvg=k.reduce((a,x)=>a+x.q,0)/k.length*15,rv=o&&o.rv!=null?o.rv:qAvg>0?q15/qAvg:null,buy=o&&o.buy!=null?o.buy:q15>0&&k.some(x=>x.tb>0)?k.slice(-15).reduce((a,x)=>a+x.tb,0)/q15*100:null;
 // плашка: для пампов — стадия и оценка, как на вкладке «Пампы»; для остальных — тип алерта и процент
 const EM=[['🧱','Плотность'],['🐋','Кит'],['💧','DEX'],['🏦','Биржа'],['🧠','Умный кошелёк'],['🔔','Ценовой алерт'],['🤖','Робот'],['🌊','Поток'],['⤒','Прострел'],['⚡','Импульс']],em=EM.find(x=>hd0.includes(x[0]));
 const tag=isP?(S?{t:clean(S[0]),c:S[2]}:{t:dir<0?'Дамп':'Памп',c:col}):{t:(kind&&typeof ARK!=='undefined'&&ARK[kind]?ARK[kind][0]:em?em[1]:'Алерт'),c:dir?col:(kind&&ARK[kind]?ARK[kind][1]:'#e7b84a')};
 const hp=/[+\-−]\d+(?:[.,]\d+)?%/.exec(hd),neg=hp&&/^[\-−]/.test(hp[0]),badge=isP&&S&&o.sc!=null?{t:String(o.sc),c:'#e7b84a',bg:'rgba(231,184,74,0.18)'}:hp?{t:hp[0].replace('-','−'),c:neg?Rd:G,bg:neg?'rgba(246,70,93,0.16)':'rgba(61,220,151,0.16)'}:{t:pc(c15).replace('-','−'),c:cc(c15),bg:'rgba(255,255,255,0.08)'};
 // главная строка — по-человечески, без значков
 let main=noCoin(hd);const dm=/([▲▼])\s*\$([\d.,]+\s*[KMBTkmb]?)\s*@\s*([\d.,]+)\s*·\s*([\d.,]+)%/.exec(hd),lv=/(\d+(?:[.,]\d+)?)\s*$/.exec(main);
 if(kind==='den'&&dm)main=`Плотность на ${dm[1]==='▲'?'покупку':'продажу'} $${dm[2]} по ${dm[3]} — до цены ${dm[4]}%`;
 else if(kind==='al'&&lv&&main.replace(/[▲▼\s]/g,'')===lv[1])main=`Цена ${dir<0?'опустилась':dir>0?'поднялась':'дошла'} до ${lv[1]}`;
 main=main.replace(/\s+на$/,'');   /* «появился на BTC»: монета уже в заголовке карточки */if(main)main=main[0].toUpperCase()+main.slice(1);
 const lines=[{ic:'dot',c:col,b:true,t:main||hd,max:2}];
 if(o&&o.who)lines.push({ic:'who',c:'#a78bfa',t:clean(pmWhoTx(o.who,1)),max:2});
 const mvl=L.find(x=>x.startsWith('↻'));let mvk=mvl?Object.keys(MVT).find(k=>mvl.includes(MVT[k][0])):null;if(!mvl&&isP&&o)mvk=mvType(dir||1,oi);
 if(mvk)lines.push({ic:'dot',c:MVT[mvk][2],t:clean(mvl?mvl.replace(/^↻\s*/,''):mvTx(mvk,oi)),max:2});
 const bl=L.find(x=>x.startsWith('⚠️ Против рынка'));if(bl)lines.push({ic:'dot',c:'#f59e0b',t:clean(bl),max:1});
 const det=L.slice(1).find(x=>!/^(\d[\d.,]* · 24ч|NATR|V \$|F |ОИ |BTC |🧱|👻|↻|⚠️ Против)/.test(x));if(det&&clean(det))lines.push({ic:'info',t:clean(det),max:2});
 const gl=L.find(x=>x.startsWith('👻'));if(gl)lines.push({ic:'dot',c:/✅/.test(gl)?G:/❌/.test(gl)?Rd:'#e7b84a',t:clean(gl),max:2});
 const data={tag,coin,badge,spark:k.slice(-90).map(x=>x.c),sparkCol:dir<0?Rd:dir>0?G:'#9a9488',sparkFill:dir<0?'rgba(246,70,93,0.2)':dir>0?'rgba(61,220,151,0.2)':'rgba(154,148,136,0.25)',sparkLbl:pc(c15),sparkSub:'· 15м',sparkLblC:cc(c15),price:String(+last.toPrecision(6)),
  tiles:[['1ч',pc(c1h),cc(c1h)],['4ч',pc(c4h),cc(c4h)],['Объём',rv!=null?'×'+rv.toFixed(1):'–'],['Покупки',buy!=null?Math.round(buy)+'%':'–',buy==null?M:buy>=55?G:buy<45?Rd:'#ffffff'],['ОИ 1ч',pc(oi),cc(oi)],['Фандинг',d.fr!=null?pcS(d.fr*100,3):'–',d.fr!=null&&d.fr<0?Rd:M]],
  lines:lines.slice(0,4),bleed:true,foot:new Date(Date.now()).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})+' · Binance Futures'};
 const W=640,c0=document.createElement('canvas');c0.width=W;c0.height=1400;const H=Math.ceil(mkCardDraw(c0.getContext('2d'),W,1400,data)+36);
 const c=document.createElement('canvas');c.width=W*2;c.height=H*2;const g=c.getContext('2d');g.scale(2,2);mkCardDraw(g,W,H,data);return c.toDataURL('image/jpeg',.9)}
// журнал доставки в Telegram: что отправилось, что нет и почему (последние 60, хранится в этом браузере)
let TGL=lsGet('tgl',[]).filter(x=>typeof x==='object');
// два окна скринера ловят один и тот же сигнал. Бот скринера повтор отсекает сам, а свой бот присылал его дважды. Сигналы из одного окна не трогаем: два подряд — это два разных
const TGID=Math.random().toString(36).slice(2);
function tgTwin(t,kind){try{const n=Date.now(),m=JSON.parse(localStorage.getItem('tgx')||'{}'),k=kind+'|'+String(t).split('\n')[0].replace(/<[^>]+>/g,'').replace(/[\d.,$%×+\-−]+/g,'#').slice(0,90),o=m[k];if(o&&n-o[0]<9e4&&o[1]!==TGID)return true;for(const x in m)if(n-m[x][0]>9e4)delete m[x];m[k]=[n,TGID];localStorage.setItem('tgx',JSON.stringify(m))}catch(e){erq(e)}return false}
async function tgSend(t,force,kb,kind,gh){const t0=Date.now();let ok=false,why='';if(!cfg.tgOn&&!force)why='«Отправлять в Telegram» выключено';
 else if(!force&&gh&&cfg.strong&&!sigStrong(gh))why='не сильный сигнал — включено «Только сильные»';
 else if(!force&&kind&&alMuted(kind==='pm'?'pd':kind))why='этот тип выключен в «Насколько работают алерты»';
 else if(!force&&kind!=='test'&&cmMuted(cmSym(t,kb)))why='монета в списке «Не присылать алерты по монетам»';
 else if(!force&&kind&&kind!=='test'&&kind!=='al'&&kind!=='ca'&&tgTwin(t,kind))why='такой же алерт уже отправило второе окно скринера';
 else{try{ok=await tgSend0(t,force,kb,kind,gh)}catch(e){why=e.message||'ошибка'}if(!ok&&!why)why=tgErr||(cfg.tgMode==='own'?'нет токена или chat id':'не отправлено')}
 try{TGL.unshift({t:t0,k:kind||'',x:String(t).replace(/<[^>]+>/g,'').split('\n')[0].slice(0,100),ok,why,ms:Date.now()-t0});if(TGL.length>60)TGL.length=60;localStorage.setItem('tgl',JSON.stringify(TGL))}catch(e){erq(e)}
 return ok}
async function tgSend0(t,force,kb,kind,gh){if(!cfg.tgOn&&!force)return false;
 if(gh){try{const g=ghVerdict(gh.src,gh.dir,gh.s);if(g&&!/мало сделок/.test(g.t)){const L=t.split('\n');L.splice(1,0,hx(g.t));t=L.join('\n')}}catch(e){erq(e)}}
 let img='',cap=t;if(cfg.tgImg!==false&&kb&&kind!=='test'){try{const m=cmSym('',kb);if(m){img=await tgImg(t,m,kind);const L0=t.split('\n');cap=L0[0]+(L0[1]&&L0[1].startsWith('👻')?'\n'+L0[1]:'')}}catch(e){img=''}}
 if(cfg.tgMode!=='own'){if(!(WORKER_URL&&cfg.auth)){tgErr='войдите через Telegram';return false}try{const r=await(await fetch(WORKER_URL+'/notify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({auth:cfg.auth,text:t,kb,kind:kind||(force?'test':undefined),img:img||undefined,cap:img?cap:undefined})})).json();tgErr=r.ok?'':(r.error||'ошибка');if(r.ok&&r.skipped){const KN={pause:'бот на паузе',quiet:'тихие часы в боте','app-only':'в боте включено «только в приложении»',muted:'монета или вид алертов заглушены в боте',server:'такой же алерт уже прислал сервер 24/7',dup:'такой же алерт только что ушёл с другого устройства или окна'};tgErr=KN[r.skipped]||('в боте выключены уведомления «'+((ARK[r.skipped]||[])[0]||r.skipped)+'»');return false}if(!r.ok){if(/chat not found|blocked|initiate|forbidden/i.test(tgErr))tgErr='откройте бота'+(botUn?' @'+botUn:'')+' в Telegram и нажмите «Старт»';toast('Telegram: '+tgErr)}return !!r.ok}catch(e){tgErr=e.message;return false}}
 if(!tgTok()||!tgChat())return false;
 if(img){try{const f=new FormData(),b=await(await fetch(img)).blob();f.append('chat_id',tgChat());f.append('photo',b,'alert.jpg');f.append('caption',cap.slice(0,1024));f.append('parse_mode','HTML');if(kb)f.append('reply_markup',JSON.stringify(kb));const r=await(await fetch(`https://api.telegram.org/bot${tgTok()}/sendPhoto`,{method:'POST',body:f})).json();if(r.ok){tgErr='';return true}}catch(e){erq(e)}}
 const u=`https://api.telegram.org/bot${tgTok()}/sendMessage?chat_id=${encodeURIComponent(tgChat())}&parse_mode=HTML&disable_web_page_preview=true&text=${encodeURIComponent(t)}`+(kb?'&reply_markup='+encodeURIComponent(JSON.stringify(kb)):'');
 try{const r=await(await fetch(u)).json();if(!r.ok){tgErr=r.description||'ошибка';toast('Telegram: '+tgErr);return false}tgErr='';return true}
 catch(e){try{await fetch(u,{mode:'no-cors'});tgErr='браузер не показал ответ Telegram, сообщение отправлено вслепую';return true}catch(e2){tgErr=e2.message;toast('Telegram: '+e2.message);return false}}}
async function tgFind(){if(!tgTok())return toast('Сначала вставьте токен бота');try{const r=await(await fetch(`https://api.telegram.org/bot${tgTok()}/getUpdates`)).json();
 if(!r.ok)return toast('Telegram: '+(r.description||'ошибка'));const m=[...r.result].reverse().map(u=>(u.message||u.channel_post||u.my_chat_member||{}).chat).find(Boolean);
 if(!m)return toast('Напишите боту любое сообщение в Telegram и нажмите ещё раз');cfg.tgC=String(m.id);cfg.tgOn=true;save();cfgUI();toast('Chat id найден: '+m.id)}catch(e){toast('Не удалось связаться с Telegram: '+e.message)}}
let ttFail=0,ttWarn=0;
function tigerSend(s,combo){if(!cfg.tt)return toast('Включите связь с TigerTrade: настройки → Терминал');pfInc('term');
 const L=[{type:'setLinkSymbol',e:cfg.te,m:'FUTURES',symbol:s,linkGroup:String(cfg.tgr)}];if(combo??cfg.tCombo)(cfg.tCL||[]).forEach(x=>{if(x.on&&x.e&&x.g)L.push({type:'setLinkSymbol',e:x.e,m:x.m||'FUTURES',symbol:x.m==='SPOT'?kx(s).b+'USDT':s,linkGroup:String(x.g)})});const m=L.map(x=>JSON.stringify(x));
 if(tws&&tws.readyState===1){try{m.forEach(x=>tws.send(x))}catch(e){erq(e)}return}if(tws&&tws.readyState===0){tws.last=m;return}
 if(Date.now()-ttFail<30000)return;
 try{tws=new WebSocket('ws://127.0.0.1:'+cfg.tp)}catch(e){return toast('TigerTrade: '+e.message)}
 tws.last=m;tws.onopen=()=>{try{[].concat(tws.last).forEach(x=>tws.send(x))}catch(e){erq(e)}};tws.onerror=()=>{const n=Date.now();ttFail=n;if(n-ttWarn>10*6e4){ttWarn=n;toast('Нет связи с TigerTrade (порт '+cfg.tp+'): терминал не запущен или не включён сервер сигналов. Монеты в терминал не передаются. Отключить: настройки → Терминал','',9000)}};tws.onclose=()=>{tws=null};
 tws.onmessage=e=>{try{const r=JSON.parse(e.data);if(r&&(r.error||r.status==='error'||r.type==='error'))toast('TigerTrade: '+(r.message||r.error||'ошибка'))}catch(_){erq(_)}}}
function impRender(){$('imp').hidden=!(cfg.scOn&&cfg.impOn&&imps.length);$('bimp').classList.toggle('on',cfg.scOn&&cfg.impOn);if($('imp').hidden)return;const f=t=>new Date(t).toTimeString().slice(0,5);
 const st=impStat();$('imp').innerHTML='<div class="lh">Импульсы<button class="px" data-pclose="imp" title="Скрыть панель">✕</button></div>'+(st?`<div class="lh dim2" style="font-size:10.5px" title="Сколько импульсов продолжились в свою сторону через 15 минут">${st}</div>`:'')+(imps.slice(0,14).map(e=>`<div class="lr" data-s="${e.s}" style="color:${e.dir>0?cfg.col.g:cfg.col.r}" title="${hx((e.m&&e.m.why?'Из-за чего: '+e.m.why+'\n':'')+(e.m&&e.m.mv?mvTx(e.m.mv,e.m.oi)+'\n':'')+(impM(e.m)||'считаю аналитику…'))}${e.q!=null?'\nТихий час: перед этим монета ходила в '+(1/Math.max(.1,e.q)).toFixed(1)+' раза меньше обычного. Такие движения чаще гаснут, поэтому алерта не было':''}${e.wb!=null?'\nДвижется вместе с BTC ('+pcS(e.wb,1)+' за 5 мин)':''}${e.r5!=null?'\nЧерез 5 мин: '+pcS(e.r5,2)+' в сторону сигнала':''}${e.r15!=null?'\nЧерез 15 мин: '+pcS(e.r15,2):''}${e.r60!=null?'\nЧерез 1 час: '+pcS(e.r60,2):''}"><span>${f(e.t)}</span><b>${e.s.replace('USDT','')}<i class="ist">${impStars(e.m)}</i></b><span><i class="ik">${e.kind==='pd'?(e.dir>0?'памп':'дамп'):e.kind==='ps'?'прострел':''}${e.m&&e.m.mv?`<span style="color:${MVT[e.m.mv][2]}"> ${{nl:'лонги',sq:'сквиз',ns:'шорты',ll:'вынос'}[e.m.mv]}</span>`:''}${e.bag!=null?'<span style="color:#f59e0b" title="Против рынка: BTC '+pcS(e.bag,1)+' за 5 мин"> ⚠</span>':''}</i>${e.q!=null?'<span class="mut" title="Перед этим монета стояла тише обычного — алерта не было">тихо </span>':''}${pcS(e.dir>0?e.pct:-e.pct,1)}${e.rn!=null&&Date.now()-e.t>6e4?`<i class="iout ${e.rn>=0?'g':'r'}">${e.rn>=0?'↗':'↘'}${Math.abs(e.rn).toFixed(1)}</i>`:''}</span></div>`).join('')||`<div class="lh dim2">${!cfg.scOn?'Сканер выключен':scReady()?'Ждём движения… следим за '+scReady()+' монетами':'Набираем историю цен — сканер включится через '+Math.ceil(cfg.scW*.7)+' мин после открытия страницы'}</div>`)}
function lqRender(){const a=(cfg.lqSel?lqs.filter(e=>e.s===sel):lqs).slice(0,14),f=t=>new Date(t).toTimeString().slice(0,8);
 $('lq').innerHTML='<div class="lh">Ликвидации от $'+fm(cfg.lqMin)+'<button class="px" data-pclose="lq" title="Скрыть панель">✕</button></div>'+(a.map(e=>`<div class="lr" data-s="${e.s}" style="color:${e.side==='SELL'?cfg.col.r:cfg.col.g}"><span>${f(e.t)}</span><b>${e.s.replace('USDT','')}</b><span>${e.side==='SELL'?'лонг':'шорт'}</span><span>$${fm(e.usd)}</span></div>`).join('')||'<div class="lh">Пока пусто…</div>')}
function bk(ms){const s=TSEC[tf],t=ms/1000-off();return firstT?firstT+Math.floor((t-firstT)/s)*s:Math.floor(t/s)*s}
let rbFocus=null;
// подписи сумм на соседних свечах налезали друг на друга: в пределах ширины подписи остаётся самая крупная, у остальных — только метка (сумма видна при наведении)
function mkThin(L){let bs=6;try{bs=chart.timeScale().options().barSpacing||6}catch(e){erq(e)}const w=Math.min(40,Math.max(1,Math.ceil(38/bs)-1)),ts=TSEC[tf]||60,K={};
 L.slice().sort((a,b)=>b.usd-a.usd||b.t-a.t).forEach(x=>{const i=Math.round(x.t/ts),S=K[x.side]||(K[x.side]=new Set());for(let q=-w;q<=w;q++)if(S.has(i+q))return;S.add(i);x.tx='$'+fm(x.usd)});return L}
function marks(){if(!cs)return;const out=[];
 if(cfg.lqOn&&cfg.lqMk){const m=new Map();(LQ[sel]||[]).forEach(e=>{const t=bk(e.t),k=t+e.side,v=m.get(k);m.set(k,{t,side:e.side,usd:(v?v.usd:0)+e.usd})});
  mkThin([...m.values()]).forEach(x=>out.push({time:x.t,position:x.side==='SELL'?'belowBar':'aboveBar',color:x.side==='SELL'?cfg.col.cdn:cfg.col.cu,shape:'circle',text:x.tx||''}))}
 if(cfg.trOn&&MT[sel]){const m=new Map();MT[sel].forEach(T=>T.fills.forEach(f=>{const t=bk(f.time),k=t+f.side,v=m.get(k);m.set(k,{t,side:f.side,q:(v?v.q:0)+ +f.qty})}));
  m.forEach(x=>out.push({time:x.t,position:x.side==='BUY'?'belowBar':'aboveBar',color:x.side==='BUY'?cfg.col.g:cfg.col.r,shape:x.side==='BUY'?'arrowUp':'arrowDown',text:x.side==='BUY'?'B':'S'}))}
 if(cfg.btOn&&cfg.btMk&&BT[sel]){const m=new Map(),mn=btMinFor(sel);BT[sel].forEach(e=>{const t=bk(e.t),k=t+e.side,v=m.get(k);m.set(k,{t,side:e.side,usd:(v?v.usd:0)+e.usd})});
  mkThin([...m.values()]).forEach(x=>out.push({time:x.t,position:x.side==='BUY'?'belowBar':'aboveBar',color:(x.side==='BUY'?cfg.col.cu:cfg.col.cdn),shape:'square',size:x.usd>=mn*5?2:1,text:x.tx||''}))}
 if(typeof RB!=='undefined'&&rbFocus){const F=RB.get(rbFocus);if(F&&F.s===sel){const B=F.side==='BUY',m=new Map();(F.tr&&F.tr.length?F.tr:[{t:F.last,u:F.usd}]).forEach(e=>{const t=bk(e.t),v=m.get(t)||{n:0,u:0};v.n++;v.u+=e.u||F.usd;m.set(t,v)});
  m.forEach((v,t)=>out.push({time:t,position:B?'belowBar':'aboveBar',color:B?cfg.col.g:cfg.col.r,shape:B?'arrowUp':'arrowDown',size:1.3,text:(v.n>1?v.n+'× ':'')+'$'+fm(v.u)}))}}
 if(typeof prMarks==='function'&&!(rbFocus&&RB.get(rbFocus)&&RB.get(rbFocus).s===sel))prMarks(out,bk);
 if(cfg.rbMk&&cfg.rbOn&&typeof RB!=='undefined'){
  // одна метка на робота — на свече, где он появился (а не на каждой его сделке); роботы одной стороны в пределах 3 свечей склеиваются в «🤖3»;
  // по каждой стороне — не больше 6 последних меток. Подробности по свече — в подсказке при наведении
  const G=[],L=[],ts=TSEC[tf]||300;RB.forEach(x=>{if(x.id===rbFocus||x.s!==sel||!x.tr||!x.tr.length||x.conf<(cfg.rbConf||50))return;L.push({t:bk(x.tr[0].t),side:x.side,c:RBT[x.type][1]})});
  L.sort((a,b)=>a.t-b.t).forEach(o=>{const g=G.slice().reverse().find(g=>g.side===o.side);if(g&&o.t-g.t0<=3*ts){g.n++}else G.push({t:o.t,t0:o.t,side:o.side,c:o.c,n:1})});
  ['BUY','SELL'].forEach(sd=>G.filter(g=>g.side===sd).slice(-6).forEach(v=>out.push({time:v.t,position:sd==='BUY'?'belowBar':'aboveBar',color:v.c,shape:'circle',size:.6,text:v.n>1?'🤖'+v.n:'🤖'})))}
 if(typeof PMR!=='undefined'&&PMR[sel]&&cfg.pmMk!==false){const st=PMS&&PMS[sel],ts=TSEC[tf]||300;PMR[sel].forEach(z=>{const near=st&&Math.abs(bk(z.t)-bk(st.t))<=4*ts;out.push({time:bk(z.t),position:near?'aboveBar':'belowBar',color:'#2ebd85',shape:'arrowUp',size:.8,text:'разгон'})})}   // рядом со «стартом» подписи налезали друг на друга — тогда «разгон» ставим над свечой
 if(typeof PMS!=='undefined'&&PMS[sel]&&cfg.pmMk!==false&&!(D[sel]&&D[sel].p<=PMS[sel].p)){const z=PMS[sel],d=D[sel];out.push({time:bk(z.t),position:'belowBar',color:'#f0b90b',shape:'arrowUp',size:.8,text:'старт'+(d&&d.p?' +'+((d.p/z.p-1)*100).toFixed((d.p/z.p-1)*100<10?1:0)+'%':'')})}
 try{ghMarks(out)}catch(e){erq(e)}
 // событие старше первой свечи: библиотека рисовала его на самой первой, и у левого края росла стопка чужих меток. Догрузится история — встанет на своё место
 try{cs.setMarkers(out.filter(x=>x.time>=firstT).sort((x,y)=>x.time-y.time))}catch(e){erq(e)}}
async function sgn(q){const e=new TextEncoder(),k=await crypto.subtle.importKey('raw',e.encode(cfg.bs),{name:'HMAC',hash:'SHA-256'},false,['sign']),s=await crypto.subtle.sign('HMAC',k,e.encode(q));return [...new Uint8Array(s)].map(b=>b.toString(16).padStart(2,'0')).join('')}
async function priv(path,params,again){if(srvOff==null){try{const t=await j(F+'/fapi/v1/time');srvOff=t.serverTime-Date.now()}catch(e){srvOff=0}}
 const q=new URLSearchParams({...params,recvWindow:10000,timestamp:Date.now()+srvOff}).toString();let r;
 try{r=await fetch(`${F}${path}?${q}&signature=${await sgn(q)}`,{headers:{'X-MBX-APIKEY':cfg.bk}})}catch(e){throw new Error('браузер не пустил запрос к Binance ('+e.message+')')}
 const d=await r.json().catch(()=>({}));if(!r.ok){if(d.code===-1021&&!again){srvOff=null;return priv(path,params,1)}throw new Error(d.msg||('HTTP '+r.status))}return d}   // −1021: часы компьютера ушли (сон, перевод времени) — сверяемся заново
// исполнения → сделки. В режиме хеджа лонг и шорт живут отдельно, поэтому считаем каждую сторону сама по себе
function groupTr(fl){const G={};fl.forEach(f=>{const k=f.positionSide||'BOTH';(G[k]||(G[k]=[])).push(f)});return Object.values(G).flatMap(groupTr1).sort((a,b)=>a.start-b.start)}
function groupTr1(fl){fl=fl.slice().sort((a,b)=>a.time-b.time||a.id-b.id);const out=[];let pos=0,cur=null;
 const fee=f=>{const c=+f.commission||0;return /^(USDT|USDC|FDUSD|BUSD)$/.test(f.commissionAsset)?c:f.commissionAsset==='BNB'&&D.BNBUSDT?c*D.BNBUSDT.p:0};   // комиссию в BNB переводим в доллары по текущей цене
 const fin=T=>{const L=T.side==='L',en=T.fills.filter(f=>(f.side==='BUY')===L),ex=T.fills.filter(f=>(f.side==='BUY')!==L),s=(a,k)=>a.reduce((z,f)=>z+ +f[k],0),av=a=>s(a,'quoteQty')/(s(a,'qty')||1);
  T.qIn=s(en,'qty');T.usdIn=s(en,'quoteQty');T.avgIn=av(en);T.avgOut=ex.length?av(ex):null;T.nIn=en.length;T.nOut=ex.length;T.pnl=s(T.fills,'realizedPnl');T.fee=T.fills.reduce((z,f)=>z+fee(f),0);T.net=T.pnl-T.fee;
  T.pct=T.avgOut?(T.avgOut/T.avgIn-1)*100*(L?1:-1):null;T.start=T.fills[0].time;T.last=T.fills[T.fills.length-1].time;return T};
 for(const f of fl){const q=+f.qty*(f.side==='BUY'?1:-1);
  // закрытие позиции, открытой раньше выбранного срока: входа мы не видели — это не новая сделка в другую сторону
  if(!cur&&(+f.realizedPnl||f.positionSide==='LONG'&&q<0||f.positionSide==='SHORT'&&q>0))continue;
  if(!cur)cur={side:q>0?'L':'S',fills:[],open:true};const before=pos;pos=Math.round((pos+q)*1e9)/1e9;
  if(before!==0&&pos!==0&&Math.sign(pos)!==Math.sign(before)){const k=Math.abs(before/q),cut=(m,qty,pn)=>Object.assign({},f,{qty,quoteQty:+f.quoteQty*m,commission:+f.commission*m,realizedPnl:pn});   // переворот одной заявкой: часть закрыла старую сделку, остаток открыл новую
   cur.fills.push(cut(k,Math.abs(before),f.realizedPnl));cur.open=false;out.push(fin(cur));cur={side:pos>0?'L':'S',fills:[cut(1-k,Math.abs(pos),0)],open:true};continue}
  cur.fills.push(f);if(pos===0){cur.open=false;out.push(fin(cur));cur=null}}
 if(cur)out.push(fin(cur));return out}
const MTF={};let trNext='';
async function loadTr(s,quiet){if(!cfg.trOn||!cfg.bk||!cfg.bs)return;if(trBusy){trNext=s;return}trBusy=1;try{const end=Date.now(),days=Math.min(cfg.trDays,30),from=end-days*864e5,key=days+cfg.bk,O=MTF[s],o=O&&O.key===key?O:{key,m:new Map(),t:0};
  // первый раз — весь срок по неделям, дальше только новое; 1000 исполнений — предел одного ответа, остаток той же недели добираем
  for(let st=o.t?Math.max(from,o.t-3e5):from;st<end;){const to=Math.min(st+7*864e5-1,end),fl=await priv('/fapi/v1/userTrades',{symbol:s,startTime:Math.floor(st),endTime:Math.floor(to),limit:1000});fl.forEach(f=>o.m.set(f.id,f));
   if(fl.length>=1000){const l=Math.max(...fl.map(f=>+f.time));st=l>st?l:l+1}else st=to+1}
  o.t=end;MTF[s]=o;const was=MT[s]&&MT[s].n,L=groupTr([...o.m.values()].filter(f=>f.time>=from));L.n=o.m.size;MT[s]=L;trErr='';if(s===sel&&was!==L.n)marks();if(!quiet)toast(s.replace('USDT','')+': сделок за '+days+' дн. — '+L.length)}
 catch(e){trErr=e.message;if(!quiet)toast('Мои сделки: '+e.message)}trBusy=0;if(trNext){const n=trNext;trNext='';if(n===sel&&!MT[n])loadTr(n,1)}}
// новые сделки сами появляются на графике: раньше для этого нужно было перезагрузить страницу
setInterval(()=>{if(cfg.trOn&&!document.hidden&&sel&&MT[sel])loadTr(sel,1)},60000);
const dur=ms=>{const s=Math.round(ms/1000);return s<60?s+'с':s<3600?Math.floor(s/60)+'м '+(s%60)+'с':Math.floor(s/3600)+'ч '+Math.floor(s%3600/60)+'м'},usd=v=>(v<0?'−':'')+'$'+Math.abs(v).toFixed(Math.abs(v)<100?2:0);
function mkTip(p){if(!p||!p.time)return '';const t0=p.time,pr=dp(D[sel]?D[sel].p:1),row=(a,b,c)=>`<div><span>${a}</span><b${c?` class="${c}"`:''}>${b}</b></div>`,tm=t=>new Date(t).toTimeString().slice(0,8);let out='';
 if(cfg.rbMk&&cfg.rbOn&&typeof RB!=='undefined'){RB.forEach(x=>{if(x.s!==sel||!x.tr)return;const hits=x.tr.filter(e=>bk(e.t)===t0);if(!hits.length)return;const u=hits.reduce((a,e)=>a+e.u,0);
  out+=`<h5 style="color:color-mix(in srgb,${RBT[x.type][1]} var(--km,100%),var(--t))">🤖 ${rbTn(x)} ${x.side==='BUY'?'▲ покупает':'▼ продаёт'}<i>${rbExN(x.ex)} ${rbIsSp(x.ex)?'спот':'фьючерсы'}</i></h5>`+row('На этой свече',nP(hits.length,'сделка','сделки','сделок')+' · $'+fm(u))+row('Цена',hits.map(e=>e.p).filter((v,i,a)=>a.indexOf(v)===i).slice(0,3).map(v=>v.toFixed(pr)).join(', '))+row(x.flow?'Скорость':'Заявка',x.flow?rbUs(x):(+(+x.q).toPrecision(5))+' · $'+fm(x.usd))+row('Как работает',rbPatT(x)||(x.iv?`каждые ${prSc(x.iv*1e3)} с`:nP(x.n,'раз','раза','раз')))+row('Набрал всего','$'+fm(x.vol||0)+' за '+rbDur(x.last-x.first))+row('Уверенность',x.conf+'%')+row('Время',hits.map(e=>tm(e.t)).slice(-3).join(', '))+'<hr>'})}
 if(cfg.btOn&&cfg.btMk&&BT[sel]){const a=BT[sel].filter(e=>bk(e.t)===t0);if(a.length){const b=a.filter(e=>e.side==='BUY'),s=a.filter(e=>e.side==='SELL'),sum=z=>z.reduce((q,e)=>q+e.usd,0);out+=`<h5>Крупные сделки<i>${a.length} шт.</i></h5>`+row('Покупки',b.length+' · $'+fm(sum(b)),'up')+row('Продажи',s.length+' · $'+fm(sum(s)),'dn')+row('Самая крупная','$'+fm(Math.max(...a.map(e=>e.usd)))+' по '+a.reduce((m,e)=>e.usd>m.usd?e:m).p.toFixed(pr))+'<hr>'}}
 if(cfg.lqOn&&cfg.lqMk&&LQ[sel]){const a=LQ[sel].filter(e=>bk(e.t)===t0);if(a.length){const l=a.filter(e=>e.side==='SELL'),s=a.filter(e=>e.side==='BUY'),sum=z=>z.reduce((q,e)=>q+e.usd,0);out+=`<h5>Ликвидации<i>${a.length} шт.</i></h5>`+row('Лонгов','$'+fm(sum(l)),'dn')+row('Шортов','$'+fm(sum(s)),'up')+'<hr>'}}
 return out.replace(/<hr>$/,'')}
function tipPlace(el,p){el.hidden=false;const W=$('chart').clientWidth,x=p.point.x+18,y=Math.max(8,p.point.y-40);el.style.left=(x+el.offsetWidth>W?p.point.x-el.offsetWidth-18:x)+'px';el.style.top=y+'px'}
function tip(p){const el=$('ttp');const mh=p&&p.point?mkTip(p):'';
 if(!cfg.trOn||!p||!p.point||!p.time||!MT[sel]){if(mh){el.innerHTML=mh;tipPlace(el,p)}else el.hidden=true;return}
 const T=MT[sel].filter(T=>T.fills.some(f=>bk(f.time)===p.time));if(!T.length){if(mh){el.innerHTML=mh;tipPlace(el,p)}else el.hidden=true;return}
 const pr=dp(D[sel]?D[sel].p:1),tm=t=>new Date(t).toTimeString().slice(0,8),row=(a,b,c)=>`<div><span>${a}</span><b${c?` class="${c}"`:''}>${b}</b></div>`;
 el.innerHTML=T.slice(0,2).map(T=>{let net=T.net,pct=T.pct;if(T.open&&D[sel]){const L=T.side==='L',q=T.fills.reduce((z,f)=>z+ +f.qty*(f.side==='BUY'?1:-1),0);net=T.pnl-T.fee+(D[sel].p-T.avgIn)*q;pct=(D[sel].p/T.avgIn-1)*100*(L?1:-1)}
  return `<h5 class="${T.side==='L'?'up':'dn'}">${T.side==='L'?'Лонг':'Шорт'} ${sel.replace('USDT','')}<i>${T.open?'открыта':'закрыта'}</i></h5>`+row('Вход',T.avgIn.toFixed(pr)+` · ${T.nIn} исп.`)+row('Выход',T.avgOut?T.avgOut.toFixed(pr)+` · ${T.nOut} исп.`:'—')+row('Объём',usd(T.usdIn)+' · '+(+T.qIn.toFixed(6)))+row('Движение',pct==null?'—':pcS(pct,2),pct>=0?'up':'dn')+row('PnL',usd(T.pnl),T.pnl>=0?'up':'dn')+row('Комиссия',usd(T.fee))+row(T.open?'Сейчас чистыми':'Чистыми',usd(net),net>=0?'up':'dn')+row('Время',tm(T.start)+' → '+(T.open?'сейчас':tm(T.last))+' · '+dur((T.open?Date.now():T.last)-T.start))}).join('<hr>')+(mh?'<hr>'+mh:'');
 el.hidden=false;const W=$('chart').clientWidth,x=p.point.x+18,y=Math.max(8,p.point.y-40);el.style.left=(x+el.offsetWidth>W?p.point.x-el.offsetWidth-18:x)+'px';el.style.top=y+'px'}
