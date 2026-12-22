// САМОЛЁТИК в окне входа: множитель растёт, пока самолёт летит; забрать надо до того, как он улетит. Только демо-монеты, настоящих денег и вывода нет.
// Шанс долететь до X равен 0,97/X. Состояние целиком в AV; окно входа закрылось — цикл останавливается
var AV,avRaf;// без «=»: окно входа открывается раньше, чем выполнится этот файл
function avFmt(v){return Math.floor(v).toLocaleString('ru-RU')}
function avX(m){return (Math.floor(m*100+1e-6)/100).toFixed(2)}
function avCrash(){const u=crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;return Math.min(1000,Math.max(1,Math.floor(97/(1-u))/100))}
function avInit(){let s={};try{s=JSON.parse(localStorage.getItem('avg')||'{}')||{}}catch(e){}
 const n=(v,d,a,b)=>Number.isFinite(+v)&&v!=null?Math.min(b,Math.max(a,+v)):d;
 // ph: wait — приём ставок, fly — полёт, gone — улетел; q — ставка на ближайший взлёт, bet — ставка в этом полёте
 return AV={b:n(s.b,1000,0,1e12),st:Math.round(n(s.st,100,1,1e9)),am:n(s.am,2,1.01,1000),ac:!!s.ac,ap:false,ph:'wait',t:0,m:1,cr:avCrash(),q:false,bet:null,h:[]}}
function avSave(){try{localStorage.setItem('avg',JSON.stringify({b:AV.b,st:AV.st,am:AV.am,ac:AV.ac}))}catch(e){}}
const AVW=5,AVK=.15;// секунд на ставки; скорость роста: 2x примерно на 5-й секунде, 10x — на 15-й
function avOut(m){const b=AV.bet;if(!b||b.out)return;b.out=m;b.win=Math.floor(b.st*m);b.t=AV.t;AV.b+=b.win;avSave()}
function avTick(dt){const A=AV;A.t+=dt;
 if(A.ph==='wait'){if(A.t<AVW)return;A.bet=null;if(A.ap)A.q=true;if(A.q){A.q=false;if(A.b>=A.st){A.b-=A.st;A.bet={st:A.st,out:0,win:0,t:0};avSave()}else A.ap=false}A.ph='fly';A.t=0;A.m=1}
 else if(A.ph==='fly'){const m=Math.exp(AVK*A.t),top=Math.min(m,A.cr);if(A.ac&&A.bet&&!A.bet.out&&top>=A.am&&A.am<A.cr)avOut(A.am);if(m>=A.cr){A.m=A.cr;A.ph='gone';A.t=0;A.h.unshift(A.cr);A.h.length=Math.min(A.h.length,8)}else A.m=m}
 else if(A.t>2.6){A.ph='wait';A.t=0;A.m=1;A.bet=null;A.cr=avCrash()}}
function avBtn(){const A=AV;
 if(A.ph==='fly'&&A.bet&&!A.bet.out){avOut(Math.floor(A.m*100)/100)}
 else if(A.q){A.q=false;A.ap=false}
 else if(A.b<1){A.b=1000;avSave()}
 else{if(A.st>A.b)A.st=Math.floor(A.b);A.q=true;avSave()}
 avUi()}
function avUi(){const A=AV,R=$('lgav'),set=(e,v)=>{if(e.textContent!==v)e.textContent=v},B=$('avgo');let c='bet',t='Ставка',v=avFmt(A.st);
 if(A.ph==='fly'&&A.bet&&!A.bet.out){c='out';t='Забрать';v=avFmt(A.bet.st*Math.floor(A.m*100)/100)}else if(A.q){c='off';t='Отменить';v=A.ph==='wait'?'ставка принята':'на следующий взлёт'}else if(A.b<1&&!A.bet){t='Взять ещё';v='1 000'}
 if(B.className!==c)B.className=c;set(B.firstChild,t);set(B.lastChild,v);set($('avbal'),avFmt(A.b));
 const I=$('avst');if(document.activeElement!==I&&I.value!==String(A.st))I.value=A.st;const M=$('avam');if(document.activeElement!==M&&M.value!==A.am.toFixed(2))M.value=A.am.toFixed(2);
 for(const [id,on] of [['avap',A.ap],['avac',A.ac]]){const e=$(id),s=String(on);if(e.getAttribute('aria-pressed')!==s)e.setAttribute('aria-pressed',s)}
 R.dataset.ph=A.ph}
// самолёт: нос вправо, центр в начале координат
function avPlane(x,px,py,ang,k,spin){x.save();x.translate(px,py);x.rotate(ang);x.scale(k,k);x.fillStyle='#ff3b3b';x.strokeStyle='#5c0a0f';x.lineWidth=1.2;x.lineJoin='round';
 const P=(f,s)=>{x.beginPath();f();x.fill();if(s)x.stroke()};
 P(()=>{x.moveTo(-30,-3);x.lineTo(-37,-17);x.lineTo(-29,-17);x.lineTo(-18,-5);x.closePath()},1);
 P(()=>{x.moveTo(-34,-3);x.quadraticCurveTo(-10,-9,8,-9);x.quadraticCurveTo(26,-9,31,-2);x.quadraticCurveTo(31,6,22,7);x.quadraticCurveTo(-8,9,-34,1);x.closePath()},1);
 x.fillStyle='#ffd0c8';P(()=>{x.moveTo(-5,-9);x.quadraticCurveTo(1,-17,10,-15);x.quadraticCurveTo(15,-13,16,-8);x.closePath()},1);
 x.fillStyle='#d3202b';P(()=>{x.moveTo(12,1);x.lineTo(-4,1);x.lineTo(-20,15);x.lineTo(-9,16);x.closePath()},1);P(()=>{x.moveTo(-26,-2);x.lineTo(-35,4);x.lineTo(-40,4);x.lineTo(-34,-3);x.closePath()},1);
 x.fillStyle='#5c0a0f';P(()=>{x.arc(32,1.5,2.6,0,7)});x.fillStyle='rgba(255,190,180,.55)';P(()=>{x.ellipse(35,1.5,1.6,3+13*Math.abs(Math.cos(spin)),0,0,7)});x.restore()}
function avDraw(cv,x,W,H,S,F){const A=AV,L=14,B=H-12,tw=Math.min((W-L)*.76,W-L-64),th=B-52;x.clearRect(0,0,W,H);
 const fly=A.ph==='fly',tf=fly?A.t:Math.log(Math.max(1,A.m))/AVK;
 x.fillStyle='#fff';for(const s of S){const q=((s[0]-(A.sky||0)*s[2])%1+1)%1;x.globalAlpha=.15+s[2]*.5;x.fillRect(q*W,s[1]*H,1.4,1.4)}x.globalAlpha=1;
 x.strokeStyle='#23262f';x.lineWidth=1;x.beginPath();x.moveTo(L,B+.5);x.lineTo(W-10,B+.5);x.stroke();
 const T=Math.max(tf,6),My=Math.max(A.m,2),X=t=>L+t/T*tw,Y=t=>B-(Math.exp(AVK*t)-1)/(My-1)*th,bob=fly?Math.sin(A.t*2.4)*2:0;
 if(A.ph!=='wait'){x.beginPath();x.moveTo(L,B);for(let i=1;i<=40;i++)x.lineTo(X(tf*i/40),Y(tf*i/40));const gone=A.ph==='gone',al=gone?Math.max(0,1-A.t/1.2):1;x.globalAlpha=al;x.strokeStyle='#ff2d2d';x.lineWidth=2.5;x.lineJoin='round';x.stroke();x.lineTo(X(tf),B);x.closePath();x.fillStyle='rgba(190,14,20,.55)';x.fill();x.globalAlpha=1;
  const px=X(tf),py=Y(tf),b=A.bet;
  if(b&&b.out){const bx=X(Math.log(b.out)/AVK),by=Y(Math.log(b.out)/AVK);x.fillStyle='#2ebd85';x.beginPath();x.arc(bx,by,4,0,7);x.fill()}
  const e=gone?A.t*A.t*W*1.1:0;avPlane(x,px+22+e,py-6+bob-e*.45,-.16,.92,(A.sky||0)*90)}
 else avPlane(x,L+38,B-15,0,.92,(A.sky||0)*90);
 x.textAlign='center';x.textBaseline='middle';const cx=W*.42,cy=H*.46,fs=Math.max(30,Math.min(54,H*.32));
 if(A.ph==='wait'){const l=Math.max(0,AVW-A.t);x.fillStyle='#c6cad3';x.font=`600 14px ${F}`;x.fillText(A.hold?'Сделай ставку, и самолёт взлетит':'Взлёт через '+Math.ceil(l)+' с',W/2,cy-4);if(!A.hold){x.fillStyle='#23262f';x.fillRect(W/2-70,cy+14,140,4);x.fillStyle='#ff3b3b';x.fillRect(W/2-70,cy+14,140*l/AVW,4)}}
 else{const gone=A.ph==='gone',b=A.bet;if(gone){x.fillStyle='#c6cad3';x.font=`600 13px ${F}`;x.fillText('Улетел',cx,cy-fs*.72)}x.fillStyle=gone?'#ff5a5a':'#fff';x.font=`700 ${fs}px ${F}`;x.fillText(avX(A.m)+'x',cx,cy);
  if(b&&(b.out||gone)){x.font=`600 14px ${F}`;x.fillStyle=b.out?'#4fdda5':'#ff8a8a';x.fillText(b.out?`Забрал ${avFmt(b.win)} на ${avX(b.out)}x`:`Ставка ${avFmt(b.st)} сгорела`,cx,cy+fs*.72)}}
 x.font=`600 11.5px ${F}`;x.textAlign='left';let hx=L;for(const c of A.h){const s=avX(c)+'x',w=x.measureText(s).width;if(hx+w>W-8)break;x.fillStyle=c>=10?'#ffa21f':c>=2?'#4fdda5':'#8a8f9b';x.fillText(s,hx,14);hx+=w+12}}
function avPlay(){if(!AV)avInit();const R=$('lgav'),cv=$('avcv'),x=cv.getContext('2d'),F=getComputedStyle(document.body).fontFamily,rm=matchMedia('(prefers-reduced-motion: reduce)').matches,S=Array.from({length:34},()=>[Math.random(),Math.random(),Math.random()]);let W=0,H=0,last=0;
 const num=s=>parseFloat(String(s).replace(/\s/g,'').replace(',','.')),stake=v=>{AV.st=Math.max(1,Math.min(1e9,Math.round(v)||1));avSave();avUi()};
 if(!R.dataset.on){R.dataset.on=1;
  R.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='avgo')return avBtn();if(b.dataset.av){const s=AV.st,g=s<20?1:s<100?10:s<1000?50:500;return stake(b.dataset.av==='+'?s+g:s-(s<=20?1:s<=100?10:s<=1000?50:500))}if(b.dataset.avs)return stake(+b.dataset.avs);
   if(b.id==='avap'){AV.ap=!AV.ap;if(AV.ap&&AV.b<AV.st)AV.ap=false;if(!AV.ap)AV.q=false}if(b.id==='avac')AV.ac=!AV.ac;avSave();avUi()};
  $('avst').onchange=e=>stake(num(e.target.value));$('avam').onchange=e=>{const v=num(e.target.value);AV.am=Math.max(1.01,Math.min(1000,Math.round((v||2)*100)/100));AV.ac=true;avSave();e.target.value=AV.am.toFixed(2);avUi()};
  for(const id of ['avst','avam'])$(id).onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')e.target.blur()}}
 const loop=now=>{if($('login').hidden){W=0;cv.width=cv.height=1;return}avRaf=requestAnimationFrame(loop);const dt=Math.min(.1,(now-(last||now))/1000);last=now;
  const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(2,devicePixelRatio||1);if(!w||!h)return;if(w!==W||h!==H||cv.width!==Math.round(w*d)){W=w;H=h;cv.width=Math.round(w*d);cv.height=Math.round(h*d);x.setTransform(d,0,0,d,0,0)}
  // просили поменьше движения — сам не взлетает, ждёт ставки
  AV.hold=rm&&AV.ph==='wait'&&!AV.q&&!AV.ap;if(!AV.hold)avTick(dt);if(AV.ph==='fly')AV.sky=(AV.sky||0)+dt*.12;avDraw(cv,x,W,H,S,F);avUi()};
 cancelAnimationFrame(avRaf);avRaf=requestAnimationFrame(loop)}
