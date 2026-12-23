// ===== АЙСБЕРГИ: по цене исполнили в разы больше, чем было видно в стакане, а уровень держится — заявку всё время пополняют
const ICE={},iceMk=[];const iceOn=()=>!!cfg.iceOn,iceThr=()=>Math.max(3e4,btMinFor(sel)*(cfg.iceK||2));
function iceAdd(m){if(!iceOn()||m.s!==sel||!HM.ready||HM.s!==sel)return;const p=+m.p,q=+m.q,bid=!!m.m,B=bid?HM.bids:HM.asks,vis=B.get(p)||0,k=(bid?'b':'a')+p,now=Date.now();let r=ICE[k];
 if(!r||now-r.t0>9e4)r=ICE[k]={t0:now,ex:0,vis:0,k:0,mx:0,c:0,T:0,bl:0,al:r&&r.al||0};if(!(Math.abs(m.T-r.T)<=5)){r.bl=iceBlk(r);r.k++;r.c=0;r.T=m.T}r.c+=q;r.mx=Math.max(r.mx,r.c);r.ex+=q;r.vis=Math.max(r.vis,vis);const d=D[sel],cur=d&&d.p||p,hold=bid?cur>=p*.9995:cur<=p*1.0005,h=r.ex-Math.max(r.mx,iceBlk(r));
 /* самый крупный удар не считаем — см. rbIce */if(hold&&r.ex*p>=iceThr()&&r.vis>0&&r.k>=4&&h>=3*r.vis&&h*p>=iceThr()/2&&now-r.al>10*6e4){r.al=now;iceAlert(sel,bid,p,r.ex*p,r.vis*p,now)}}
function iceAlert(s,bid,p,ex,vis,t){const c=s.replace('USDT',''),sd=bid?'покупку':'продажу',txt=`Айсберг на ${sd} по ${ghP(p)}: исполнили $${fm(ex)} при видимых $${fm(vis)} — заявку пополняют`;
 iceMk.unshift({s,p,bid,t,ex});if(iceMk.length>20)iceMk.pop();try{arch('ice',s,txt,bid?1:-1)}catch(e){erq(e)}toast(`🧊 ${c}: ${txt}`,s,15000);try{sfx(cfg.sAl)}catch(e){erq(e)}
 if(cfg.iceTg!==false&&D[s]&&!(cfg.alMute&&cfg.alMute.ice)){try{const cc=tgCard(D[s],`🧊 <b>Айсберг</b> <code>${hx(c)}</code> на ${sd} по ${ghP(p)}\nИсполнили <b>$${fm(ex)}</b>, а в стакане было видно $${fm(vis)} — заявку всё время пополняют, уровень держится`);tgSend(cc.text,0,cc.kb,'ice')}catch(e){erq(e)}}}
setInterval(()=>{const now=Date.now();for(const k in ICE)if(now-ICE[k].t0>9e4&&now-(ICE[k].al||0)>10*6e4)delete ICE[k];while(iceMk.length&&now-iceMk[iceMk.length-1].t>40*6e4)iceMk.pop()},30000);
// ===== ЗВУК ЛЕНТЫ (как aggr.trade): крупные сделки выбранной монеты слышно — покупки высоким звуком, продажи низким, чем крупнее — тем громче и дольше
const tsOn=()=>!!cfg.tsOn,TSQ={b:0,s:0,tm:0};const tsThr=()=>Math.max(1000,btMinFor(sel)*(cfg.tsK||.5));
function tsAdd(m){if(!tsOn()||m.s!==sel)return;const u=+m.p*+m.q;if(!(u>=tsThr()))return;TSQ[m.m?'s':'b']+=u;if(!TSQ.tm)TSQ.tm=setTimeout(tsFlush,90)}
function tsFlush(){TSQ.tm=0;const thr=tsThr();for(const sd of ['b','s']){const u=TSQ[sd];TSQ[sd]=0;if(u>0)tsBeep(sd==='b',u/thr)}}
function tsBeep(buy,k){if(!cfg.snd||weakNow())return;try{const a=aC(),t=a.currentTime+.005,L=Math.log10(Math.max(1,k)),v=Math.max(cfg.vol,.01)*Math.min(1,.3+L*.4),d=Math.min(.35,.07+L*.09);
 if(buy){tn(t,1047,d,'sine',v,1319);if(k>=10)tn(t+.05,1568,d*.8,'sine',v*.5)}else{tn(t,392,d,'triangle',v*1.2,294);if(k>=10)tn(t+.05,262,d*.8,'triangle',v*.6)}}catch(e){erq(e)}}
function kWant(){if(!sel)return [];const s=sel.toLowerCase(),hm=[];if(/s$/.test(tf))return [s+'@aggTrade'].concat(hm);return [s+'@kline_'+tf].concat(cfg.btOn||cfg.tpH||flOn()||tsOn()||iceOn()?[s+'@aggTrade']:[],hm)}
/* Binance рвёт сокет, если клиент шлёт больше 10 сообщений в секунду, а частые обрывы ведут к бану IP.
   Зажатый пробел или стрелка листают монеты ~30 раз в секунду — подписки шлём не чаще раза в 300 мс (последнюю обязательно) */
let kswT=0,kswP=0;
function kSwitch(){const now=Date.now();if(now-kswT<300){if(!kswP)kswP=setTimeout(()=>{kswP=0;kSwitch()},300-(now-kswT));return}kswT=now;const nw=kWant(),old=kSubs;kSub=nw[0]||'';if(!(kw&&kw.readyState===1))return;const rm=old.filter(x=>!nw.includes(x)),ad=nw.filter(x=>!old.includes(x));kSubs=nw;try{if(rm.length)kw.send(JSON.stringify({method:'UNSUBSCRIBE',params:rm,id:2}));if(ad.length)kw.send(JSON.stringify({method:'SUBSCRIBE',params:ad,id:3}))}catch(e){erq(e)}}
// ---- big trades
const BT={};let btCur=null,btTm=null,btDirty=0;
const btMinFor=s=>cfg.btMin||Math.max(10000,Math.round(((D[s]&&D[s].vol)||0)*2e-5/5000)*5000);
// ===== tape speed histogram (header)
let TPB=new Map(),tpSym='';
function tpReset(){TPB=new Map();tpSym=sel;tpDraw()}
function tpAdd(m){if(tpSym!==m.s){TPB=new Map();tpSym=m.s}const sec=Math.floor(m.T/1000),n=(m.l-m.f+1)||1;let b=TPB.get(sec);if(!b){b=[0,0];TPB.set(sec,b);if(TPB.size>90){const cut=sec-80;for(const k of TPB.keys())if(k<cut)TPB.delete(k)}}b[m.m?1:0]+=n}
function tpDraw(){const el=$('tph');if(!el)return;el.hidden=!cfg.tpH;if(!cfg.tpH)return;const cv=el.querySelector('canvas'),dpr=devicePixelRatio||1;if(cv.width!==90*dpr){cv.width=90*dpr;cv.height=22*dpr}const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,90,22);
 const now=Math.floor(Date.now()/1000),N=45,a=[];let mx=1,s10=0;for(let i=N;i>=1;i--){const b=TPB.get(now-i)||[0,0];a.push(b);mx=Math.max(mx,b[0]+b[1]);if(i<=10)s10+=b[0]+b[1]}
 const w=90/N;a.forEach((b,i)=>{const hb=b[0]/mx*21,hs=b[1]/mx*21;g.fillStyle=cfg.col.cu;g.fillRect(i*w,22-hb,w-.6,hb);g.fillStyle=cfg.col.cdn;g.fillRect(i*w,22-hb-hs,w-.6,hs)});
 const d=D[sel],rate=s10/10,avg=d&&d.n?d.n/86400:0,k=avg?rate/avg:0,B=el.querySelector('b');B.textContent=tpSym===sel&&TPB.size?(rate<10?rate.toFixed(1):Math.round(rate))+'/с'+(avg?' ×'+k.toFixed(1):''):'—';B.classList.toggle('hi',k>=3)}
setInterval(()=>{if(!document.hidden)tpDraw()},250);

