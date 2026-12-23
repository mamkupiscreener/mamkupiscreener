// ===== VWAP: средняя цена с учётом объёма от начала суток (UTC). Цена выше VWAP — сегодня перевес у покупателей, ниже — у продавцов
let vwS=null,VW={};const vwOn=()=>!!cfg.vwOn;
// первая свеча стоит посреди дня (минутный график вечером, секунды) — начало суток добираем пятиминутками: раньше VWAP считался не от 00:00, а от края графика
const VWB={};
function vwPre(s,day,t0){const c=VWB[s];if(!c||c.day!==day||c.to<t0){vwLoad(s,day,t0);return [0,0]}let pv=0,v=0;for(const x of c.k){const w=Math.min(1,(t0-x[0])/3e5);if(!(w>0))break;const q=(+x[5]||0)*w;pv+=(+x[2]+ +x[3]+ +x[4])/3*q;v+=q}return [pv,v]}
async function vwLoad(s,day,t0){const o=VWB[s];if(o&&(o.busy||o.bad&&Date.now()-o.bad<6e4)||window.bnBan&&bnBan())return;VWB[s]=Object.assign({},o,{busy:1});let r={bad:Date.now()};
 try{const K=await j(`${F}/fapi/v1/klines?symbol=${s}&interval=5m&startTime=${day*864e5}&endTime=${t0-1}&limit=300`);if(Array.isArray(K))r={day,to:t0,k:K}}catch(e){erq(e)}VWB[s]=r;if(r.k&&sel===s){const k=kNow(s);if(k&&k.length)vwSet(s,k)}}
function vwSet(s,k){if(!vwOn()||!k||!k.length||TSEC[tf]>=86400){if(vwS)vwS.setData([]);VW={};return}if(!vwS)vwS=chart.addLineSeries({color:'#e7b84a',lineWidth:2,priceLineVisible:false,lastValueVisible:true,title:'VWAP',crosshairMarkerVisible:false,lineStyle:0});
 // секунды: до последнего пропуска в записи объём неизвестен — считаем от начала сплошного куска, а до него берём пятиминутки
 if(/s$/.test(tf)){let i0=0;for(let i=1;i<k.length;i++)if(k[i][0]-k[i-1][0]>TSEC[tf]*1e3)i0=i;if(i0)k=k.slice(i0)}
 // на смене суток линия разрывается (первая свеча дня — без точки), а не тянется отвесно
 const o=off(),D0=Math.floor(k[0][0]/864e5);let day=-1,pv=0,v=0,d0t=0;const out=[],pre=k[0][0]%864e5&&D0===Math.floor(k[k.length-1][0]/864e5)?vwPre(s,D0,+k[0][0]):null;for(const x of k){const d=Math.floor(x[0]/864e5),tp=(+x[2]+ +x[3]+ +x[4])/3,q=+x[5]||0,t=x[0]/1000-o;let gap=false;if(d!==day){gap=day!==-1;day=d;pv=pre&&!gap?pre[0]:0;v=pre&&!gap?pre[1]:0;d0t=t}pv+=tp*q;v+=q;if(gap&&out.length&&out[out.length-1].value!=null)out[out.length-1].color='rgba(0,0,0,0)';out.push(v>0?{time:t,value:pv/v}:{time:t})}
 const L=k[k.length-1],tp=(+L[2]+ +L[3]+ +L[4])/3,q=+L[5]||0;VW={s,tf,lt:L[0]/1000-o,day,pv:pv-tp*q,v:v-q,lpv:tp*q,lv:q,lastV:v>0?pv/v:null};vwS.setData(out)}
function vwLive(x,t){if(!vwS||!vwOn()||VW.s!==sel||VW.tf!==tf)return;const d=Math.floor(x.t/864e5);if(t>VW.lt){if(d!==VW.day){if(VW.lastV!=null)try{vwS.update({time:VW.lt,value:VW.lastV,color:'rgba(0,0,0,0)'})}catch(e){erq(e)}VW.day=d;VW.pv=0;VW.v=0}else{VW.pv+=VW.lpv;VW.v+=VW.lv}VW.lt=t}
 const tp=(+x.h+ +x.l+ +x.c)/3,q=+x.v||0;VW.lpv=tp*q;VW.lv=q;const v=VW.v+q;if(!(v>0))return;VW.lastV=(VW.pv+tp*q)/v;try{vwS.update({time:t,value:VW.lastV})}catch(e){erq(e)}}
// ===== ПРОФИЛЬ ОБЪЁМА видимого участка (как VPVR в TradingView): где торговали больше всего; POC — цена с наибольшим объёмом
let VP=null,vpT=0;const vpOn=()=>!!cfg.vpOn;
// секундный график: берём ровно те свечи, что на экране
const vpSec=()=>{const V=vs.data();return cs.data().map((x,i)=>[x.time*1e3,x.open,x.high,x.low,x.close,(V[i]&&V[i].value)||0])};
function vpCalc(){VP=null;if(!vpOn()||!cs)return;const k=/s$/.test(tf)?vpSec():(KC.get(sel+tf)||{}).k;if(!k||!k.length)return;const lr=chart.timeScale().getVisibleLogicalRange();if(!lr)return;const i0=Math.max(0,Math.floor(lr.from)),i1=Math.min(k.length-1,Math.ceil(lr.to));if(i1-i0<5)return;
 let lo=Infinity,hi=0;for(let i=i0;i<=i1;i++){lo=Math.min(lo,+k[i][3]);hi=Math.max(hi,+k[i][2])}if(!(hi>lo))return;const N=48,st=(hi-lo)/N,B=new Float64Array(N),Bb=new Float64Array(N);
 for(let i=i0;i<=i1;i++){const x=k[i],h=+x[2],l=+x[3],v=(+x[5]||0)*(+x[4]),up=+x[4]>=+x[1];const a=Math.max(0,Math.floor((l-lo)/st)),b=Math.min(N-1,Math.floor((h-lo)/st)),n=b-a+1;for(let j=a;j<=b;j++){B[j]+=v/n;if(up)Bb[j]+=v/n}}
 let poc=0;for(let j=1;j<N;j++)if(B[j]>B[poc])poc=j;VP={lo,st,B,Bb,poc,s:sel,tf}}
function vpTick(){const now=Date.now();if(now-vpT<400)return;vpT=now;try{vpCalc()}catch(e){VP=null}}
