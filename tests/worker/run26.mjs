// монета под разными именами: 1000PEPE в скринере (Binance) и PEPE на сервере (OKX, Gate) — одна и та же. «Заглушить» и защита от повторов видят её под любым именем
globalThis.fetch=async()=>({ok:false,status:451,json:async()=>({}),text:async()=>''});
const src=(await import('fs')).readFileSync('w.mjs','utf8');
const m=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {isMuted,cBase,cLike,cArgs,onUpdate};').toString('base64'));
const later=Date.now()+6e4,bad=[],eq=(n,a,b)=>{if(a!==b)bad.push(`${n}: ${a}, ждали ${b}`)};
eq('имя 1000PEPE',m.cBase('1000PEPEUSDT'),'PEPE');eq('имя 1MBABYDOGE',m.cBase('1MBABYDOGEUSDT'),'BABYDOGE');eq('имя 1000000MOG',m.cBase('1000000MOGUSDT'),'MOG');eq('имя 1INCH',m.cBase('1INCHUSDT'),'1INCH');eq('имя SOL',m.cBase('SOLUSDT'),'SOL');
const p={mu:{s:{'1000PEPEUSDT':later,SHIBUSDT:later,DOGEUSDT:Date.now()-1},k:{}}};
eq('PEPE заглушён',m.isMuted(p,'PEPEUSDT','imp'),true);eq('1000SHIB заглушён',m.isMuted(p,'1000SHIBUSDT','imp'),true);eq('SOL слышно',m.isMuted(p,'SOLUSDT','imp'),false);eq('срок вышел',m.isMuted(p,'DOGEUSDT','imp'),false);
// условие для базы: столько же мест, сколько значений, и находит обе записи
const like=(t,q)=>new RegExp('^'+q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/%/g,'[\\s\\S]*')+'$').test(t),any=(t,s)=>m.cArgs(s).some(q=>like(t,q));
eq('мест в условии',(m.cLike.match(/\?/g)||[]).length,m.cArgs('PEPEUSDT').length);
eq('скринер → сервер',any('⚡ <b>Импульс</b> <code>1000PEPE</code> ▲','PEPEUSDT'),true);eq('сервер → скринер',any('🛰⚡ <b>Импульс</b> <code>PEPE</code> ▲','1000PEPEUSDT'),true);eq('чужая монета',any('🛰 <code>PEPE2</code>','1000PEPEUSDT'),false);
// «Вернуть» на сообщении сервера снимает тишину, которую поставили на алерте скринера
const KVs=new Map([['u:7',JSON.stringify(p)]]),env={BOT_TOKEN:'x',KV:{get:async k=>KVs.get(k)??null,put:async(k,v)=>{KVs.set(k,v)}}};
await m.onUpdate(env,{callback_query:{id:'1',from:{id:7},data:'um:s:PEPEUSDT',message:{chat:{id:7},message_id:5}}});const q=JSON.parse(KVs.get('u:7'));
eq('PEPE вернули',m.isMuted(q,'1000PEPEUSDT','imp'),false);eq('SHIB всё ещё молчит',m.isMuted(q,'SHIBUSDT','imp'),true);
console.log(bad.length?'FAIL '+bad.join('; '):'OK имена монет');
