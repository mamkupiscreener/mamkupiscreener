// перекос фандинга сразу у одной монеты и у трёх (одно сообщение), повтор не шлётся
const sent=[];
globalThis.fetch=async(u,o)=>{u=String(u);if(u.includes('api.telegram.org')){sent.push(JSON.parse(o.body));return {ok:true,json:async()=>({ok:true})}}return {ok:false,json:async()=>({})}};
const seen=new Map(),log=[];
class St{constructor(sql,a=[]){this.sql=sql;this.a=a}bind(...a){return new St(this.sql,a)}async run(){if(this.sql.startsWith('INSERT OR REPLACE INTO srvd'))for(let i=0;i+1<this.a.length;i+=2)seen.set(this.a[i],this.a[i+1]);if(this.sql.startsWith('INSERT INTO srvlog'))log.push(this.a);return {meta:{changes:1}}}
 async first(){if(this.sql.startsWith('SELECT t FROM srvd'))return seen.has(this.a[0])?{t:seen.get(this.a[0])}:null;return null}async all(){return {results:[]}}}
const DB={prepare:s=>new St(s),batch:async()=>[]},KVs=new Map(),KV={get:async k=>KVs.get(k)??null,put:async(k,v)=>KVs.set(k,v)};
const src=(await import('fs')).readFileSync('w.mjs','utf8');
const mod=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {srvFunding};').toString('base64'));
const now=Date.now(),nft=now+9*6e4;
await mod.srvFunding({DB,KV,BOT_TOKEN:'x'},{ex:'OKX',F:[['CFXUSDT',-0.00892,nft,1e8],['EULUSDT',-0.00529,nft,1e8],['ARKUSDT',-0.00436,nft,1e8]]},['1']);
await mod.srvFunding({DB,KV,BOT_TOKEN:'x'},{ex:'OKX',F:[['CFXUSDT',-0.00892,nft,1e8],['EULUSDT',-0.00529,nft,1e8],['ARKUSDT',-0.00436,nft,1e8]]},['1']);
await mod.srvFunding({DB,KV,BOT_TOKEN:'x'},{ex:'OKX',F:[['XXXUSDT',0.004,nft+6e4,1e8],['YYYUSDT',-0.003,nft,1e8]]},['1']);
await mod.srvFunding({DB,KV,BOT_TOKEN:'x'},{ex:'OKX',F:[['ZZZUSDT',0.004,nft,1e8]]},['1']);
console.log('отправлено',sent.length);sent.forEach(s=>console.log('---\n'+s.text+'\n'+JSON.stringify(s.reply_markup&&s.reply_markup.inline_keyboard&&s.reply_markup.inline_keyboard.map(r=>r.map(b=>b.text)))));
