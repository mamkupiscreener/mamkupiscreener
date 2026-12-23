// картинка алерта говорит то же, что и текст: минутный импульс вверх после падения — зелёный «+1.6% за минуту», а не красный «−0.5% за 5 мин»
const now=Date.now(),K=Array.from({length:240},(_,i)=>{const p=1+Math.sin(i/9)*.01;return {t:Math.round((now-(239-i)*6e4)/1e3),o:String(p),h:String(p*1.002),l:String(p*.998),c:String(p*1.001),sum:'5000'}});
globalThis.fetch=async(u)=>{u=String(u);if(u.includes('candlesticks'))return {ok:true,json:async()=>K,text:async()=>JSON.stringify(K)};return {ok:false,status:451,json:async()=>({}),text:async()=>'{}'}};
const src=(await import('fs')).readFileSync('w.mjs','utf8');
const m=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {srvCardData,srvDir,srvMv};').toString('base64'));
const bad=[],card=async x=>m.srvCardData(Object.assign({s:'AAAUSDT',p:1,rv:4.2},x),'Gate','1.0000'),chk=(n,ok,v)=>{if(!ok)bad.push(n+': '+JSON.stringify(v))};
const a=await card({k:'imp',w:1,c1:1.6,c5:-.5,c15:-3});chk('минута вверх',a&&/^Импульс \+1\.6% за минуту/.test(a.lines[0].t)&&a.badge.t==='+1.6%'&&a.badge.c==='#3ddc97',a&&[a.lines[0].t,a.badge]);
const b=await card({k:'imp',w:5,c1:.2,c5:-2.6,c15:-2});chk('5 минут вниз',b&&/^Импульс −2\.6% за 5 мин/.test(b.lines[0].t)&&b.badge.c==='#f6465d',b&&[b.lines[0].t,b.badge]);
const c=await card({k:'pd',w:15,c1:.2,c5:1,c15:4.4});chk('памп',c&&/^Памп \+4\.4% за 15 мин/.test(c.lines[0].t)&&c.badge.t==='+4.4%',c&&[c.lines[0].t,c.badge]);
console.log(bad.length?'FAIL '+bad.join('; '):'OK картинка и текст говорят одно');
