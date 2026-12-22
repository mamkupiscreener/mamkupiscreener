// ===== СЕССИИ: открытие Азии (Токио), Лондона и Нью-Йорка — вертикальными линиями (летнее/зимнее время учитывается)
const sesOn=()=>!!cfg.sesOn;
const TZF={},SESC=new Map();
function tzOff(tz,ms){try{const p=(TZF[tz]||(TZF[tz]=new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}))).formatToParts(new Date(ms)),g=t=>+p.find(x=>x.type===t).value;return Date.UTC(g('year'),g('month')-1,g('day'),g('hour'),g('minute'))-Math.floor(ms/6e4)*6e4}catch(e){return 0}}
function sesOpen(dayMs,tz,h,m){const k=dayMs+tz;let v=SESC.get(k);if(v!=null)return v;const g=dayMs+(h*60+m)*6e4;v=g-tzOff(tz,g-tzOff(tz,g));if(SESC.size>3000)SESC.clear();SESC.set(k,v);return v}   // кэш: раньше форматтер создавался заново на каждом кадре — график лагал
const SES=[['Asia/Tokyo',9,0,'Азия','#a78bfa'],['Europe/London',8,0,'Лондон','#38bdf8'],['America/New_York',9,30,'Нью-Йорк','#f59e0b']];
// ===== CVD — накопленная дельта: покупки по рынку минус продажи по рынку. Считается из свечей (taker buy), отдельно фьючерсы и спот Binance
let cvF=null,cvS=null,CV={},cvSpT='';const cvdOn=()=>!!cfg.cvdOn,CVNS=new Set(),cvdD=x=>{if(x.length>10){const q=+x[7],b=+x[10];return isFinite(q)&&isFinite(b)?2*b-q:0}const d=+x[6];return isFinite(d)?d:0};   // в кэше свечей дельта лежит седьмым числом
function cvdInit(){if(cvF)return;const o={priceScaleId:'cvd',lineWidth:2,color:'#f0b90b',lastValueVisible:true,priceLineVisible:false,priceFormat:{type:'volume'},title:'CVD фьюч',crosshairMarkerVisible:false};cvF=chart.addLineSeries(o);cvS=chart.addLineSeries(Object.assign({},o,{priceScaleId:'cvds',color:'#22d3ee',lineWidth:1.5,lineStyle:2,title:'CVD спот'}));['cvd','cvds'].forEach(k=>chart.priceScale(k).applyOptions({scaleMargins:{top:.71,bottom:.03}}))}
// с CVD свечи поднимаются выше, объём — ниже, чтобы линии не лезли на свечи
function cvdLay(){try{const on=cvdOn();chart.priceScale('right').applyOptions({scaleMargins:{top:.08,bottom:on?.31:.22}});chart.priceScale('v').applyOptions({scaleMargins:{top:on?.87:.82,bottom:0}})}catch(e){erq(e)}}
function cvdSet(s,k){cvdLay();if(!cvdOn()){if(cvF){cvF.setData([]);cvS.setData([])}CV={};return}cvdInit();const o=off();if(/s$/.test(tf)||!k||!k.length||!k.some(x=>x.length>10?+x[10]>0:isFinite(+x[6])&&+x[6]!==0)){cvF.setData([]);cvS.setData([]);CV={};return}
 let cum=0;const d=k.map(x=>{cum+=cvdD(x);return {time:x[0]/1000-o,value:cum}}),L=k[k.length-1];CV={s,tf,lt:L[0]/1000-o,ld:cvdD(L)};CV.base=cum-CV.ld;cvF.setData(d);cvdSpot(s,k)}
function cvdLive(x,t){if(!cvF||!cvdOn()||CV.s!==sel||CV.tf!==tf||x.Q==null)return;if(t>CV.lt){CV.base+=CV.ld;CV.lt=t}CV.ld=2*(+x.Q)-(+x.q);try{cvF.update({time:t,value:CV.base+CV.ld})}catch(e){erq(e)}}
async function cvdSpot(s,k){if(!cvS)return;if(!cvdOn()||cfg.cvdSp===false){cvS.setData([]);return}const my=s+tf+k.length;cvSpT=my;
 try{if(CVNS.has(s)){cvS.setData([]);return}const q=async sy=>{const r=await fetch(`https://api.binance.com/api/v3/klines?symbol=${sy}&interval=${tf}&limit=${Math.min(1000,k.length)}`);if(r.ok)return r.json();if(r.status===400)return null;throw new Error('HTTP '+r.status)};let a=await q(s);if(!Array.isArray(a)&&kx(s).m>1)a=await q(kx(s).b+'USDT');   // 400 — такой пары нет; сбой сети — не повод навсегда считать, что у монеты нет спота
 
  if(cvSpT!==my||sel!==s)return;if(!Array.isArray(a)||!a.length){CVNS.add(s);cvS.setData([]);return}const o=off(),t0=+k[0][0];let cum=0;cvS.setData(a.filter(x=>+x[0]>=t0).map(x=>{cum+=cvdD(x);return {time:x[0]/1000-o,value:cum}}))}catch(e){try{cvS.setData([])}catch(_){erq(_)}}}
setInterval(()=>{if(cvdOn()&&!document.hidden&&sel&&!/s$/.test(tf)&&CV.s===sel){const c=KC.get(sel+tf);if(c&&c.k)cvdSpot(sel,c.k)}},20000);
