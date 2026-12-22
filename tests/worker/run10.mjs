const sent=[];let okxP={};
globalThis.fetch=async(u,o)=>{u=String(u);
 if(u.includes('api.telegram.org')){try{sent.push(JSON.parse(o.body))}catch(e){sent.push({text:'(photo)'})}return {ok:true,json:async()=>({ok:true,result:{}})}}
 if(u.includes('okx.com/api/v5/market/tickers'))return {ok:true,json:async()=>({data:Object.entries(okxP).map(([s,[p,v]])=>({instId:s.replace('USDT','-USDT-SWAP'),last:String(p),volCcy24h:String(v/p)}))})};
 return {ok:false,status:451,json:async()=>({}),text:async()=>''}};
const seen=new Map(),log=[],PX=new Map();
class St{constructor(sql,a=[]){this.sql=sql;this.a=a}bind(...a){return new St(this.sql,a)}
 async run(){if(this.sql.startsWith('INSERT OR REPLACE INTO srvd'))for(let i=0;i+1<this.a.length;i+=2)seen.set(this.a[i],this.a[i+1]);if(this.sql.startsWith('INSERT OR REPLACE INTO px'))PX.set(this.a[0],{m:this.a[0],ex:this.a[1],data:this.a[2]});if(this.sql.startsWith('INSERT INTO srvlog'))log.push(this.a);return {meta:{changes:1}}}
 async first(){if(this.sql.startsWith('SELECT t FROM srvd'))return seen.has(this.a[0])?{t:seen.get(this.a[0])}:null;return null}
 async all(){if(this.sql.startsWith('SELECT m,ex,data FROM px'))return {results:this.a.map(m=>PX.get(m)).filter(Boolean)};return {results:[]}}}
const DB={prepare:s=>new St(s),batch:async()=>[]},KVs=new Map([['cardTest','44'],['srvU','["1"]']]),KV={get:async k=>KVs.get(k)??null,put:async(k,v)=>KVs.set(k,v)};
const src=(await import('fs')).readFileSync('w.mjs','utf8');
const mod=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {srvScan};').toString('base64'));
const m=Math.floor(Date.now()/6e4);
// история: 16 минут назад и 6 минут назад (5 и 15 пропущены cron'ом), минуту назад нет — есть 2 минуты назад
// AT 13.12: 15 мин назад 0.1545, 5 мин назад 0.152, минуту назад 0.1277 (пролив), сейчас 0.1364 — +6.8% за минуту на фоне −11.7% за 15 мин
PX.set(m-16,{m:m-16,ex:'OKX',data:JSON.stringify({AAAUSDT:[0.1545,1e8],BBBUSDT:[10,5e7]})});PX.set(m-6,{m:m-6,ex:'OKX',data:JSON.stringify({AAAUSDT:[0.152,(1e8+2e6)*0.152/0.1545],BBBUSDT:[10,5e7]})});PX.set(m-2,{m:m-2,ex:'OKX',data:JSON.stringify({AAAUSDT:[0.1277,(1e8+4e6)*0.1277/0.1545],BBBUSDT:[10,5e7]})});
okxP={AAAUSDT:[0.1364,(1e8+6e6)*0.1364/0.1545],BBBUSDT:[10.01,5e7*1.001]};
await mod.srvScan({DB,KV,BOT_TOKEN:'x'});
console.log('отправлено',sent.length);sent.forEach(s=>console.log('---\n'+(s.text||s.caption)));console.log(log.map(x=>x.join(' ')).join('\n'));
