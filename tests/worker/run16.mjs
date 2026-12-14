// /cmute: монеты без алертов навсегда — сохраняются в p.mu.s, убираются из списка — снимаются; часовые глушения не трогаются
import crypto from 'crypto';
const src=(await import('fs')).readFileSync('w.mjs','utf8');
const mod=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {isMuted};').toString('base64'));
const KVs=new Map(),KV={get:async k=>KVs.get(k)??null,put:async(k,v)=>KVs.set(k,v)},env={KV,BOT_TOKEN:'123:abc'};
const auth={id:42,first_name:'T',auth_date:Math.floor(Date.now()/1000)};const chk=Object.keys(auth).sort().map(k=>`${k}=${auth[k]}`).join('\n');
auth.hash=crypto.createHmac('sha256',crypto.createHash('sha256').update(env.BOT_TOKEN).digest()).update(chk).digest('hex');
KVs.set('u:42',JSON.stringify({mu:{s:{DOGEUSDT:Date.now()+36e5},k:{}}}));
const call=async(cm)=>{const r=await mod.default.fetch(new Request('https://x/cmute',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({auth,cm})}),env);return r.json()};
const r1=await call(['NEARUSDT','bad coin']);let p=JSON.parse(KVs.get('u:42'));
const a=mod.isMuted(p,'NEARUSDT','den')&&mod.isMuted(p,'DOGEUSDT','den')&&!mod.isMuted(p,'SOLUSDT','den')&&r1.n===1;
await call([]);p=JSON.parse(KVs.get('u:42'));const b=!mod.isMuted(p,'NEARUSDT','den')&&mod.isMuted(p,'DOGEUSDT','den');
console.log(a&&b?'OK /cmute':'FAIL /cmute '+JSON.stringify({r1,p}));
