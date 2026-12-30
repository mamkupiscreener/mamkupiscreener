// монеты с именем из одной буквы (W, S, H) и не латиницей: «монеты без алертов», «🔕 на час» и отсев повторов обязаны их узнавать, как и остальные
import crypto from 'crypto';
const src=(await import('fs')).readFileSync('w.mjs','utf8');
const mod=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {isMuted,alSym};').toString('base64'));
const KVs=new Map(),KV={get:async k=>KVs.get(k)??null,put:async(k,v)=>KVs.set(k,v)},env={KV,BOT_TOKEN:'123:abc'};
const auth={id:42,first_name:'T',auth_date:Math.floor(Date.now()/1000)};const chk=Object.keys(auth).sort().map(k=>`${k}=${auth[k]}`).join('\n');
auth.hash=crypto.createHmac('sha256',crypto.createHash('sha256').update(env.BOT_TOKEN).digest()).update(chk).digest('hex');
let sent=[];globalThis.fetch=async(u,o)=>{if(String(u).includes('api.telegram.org'))sent.push(JSON.parse(o.body));return {ok:true,json:async()=>({ok:true,result:{}})}};
const post=async(p,b)=>{const r=await mod.default.fetch(new Request('https://x'+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({auth,...b})}),env);return r.json()};
const bad=[],card=(c)=>({text:`⚡ Импульс <code>${c}</code> <b>+4%</b>`,kind:'imp',kb:{inline_keyboard:[[{text:'📈 Открыть в скринере',url:'https://x/#'+c}]]}});
for(const c of ['W','币安人生','SOL']){const s=mod.alSym(card(c).text,card(c).kb),s2=mod.alSym(card(c).text,null);if(s!==c+'USDT'||s2!==c+'USDT')bad.push(`${c}: монета «${s}»/«${s2}»`)}
if(mod.alSym('Листинг на Upbit','')!=='')bad.push('монета из ниоткуда');
const r=await post('/cmute',{cm:['WUSDT','币安人生USDT','bad coin','<b>USDT']});if(r.n!==2)bad.push('в список взято '+r.n+' из 2');
for(const c of ['W','币安人生','SOL']){sent=[];const q=await post('/notify',card(c));if((q.skipped==='muted')!==(c!=='SOL'))bad.push(c+': '+JSON.stringify(q));if(c==='SOL'&&!/SOL на час/.test(JSON.stringify(sent)))bad.push('нет кнопки «на час»')}
console.log(bad.length?'FAIL '+bad.join(' | '):'OK монеты из одной буквы и не латиницей');
