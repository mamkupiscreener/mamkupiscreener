const sent=[];
globalThis.fetch=async(u,o)=>{u=String(u);if(u.includes('api.telegram.org')){sent.push(JSON.parse(o.body));return {ok:true,json:async()=>({ok:true})}}return {ok:false,json:async()=>({})}};
const seen=new Map(),log=[];
class St{constructor(sql,a=[]){this.sql=sql;this.a=a}bind(...a){return new St(this.sql,a)}async run(){if(this.sql.startsWith('INSERT OR REPLACE INTO srvd'))for(let i=0;i+1<this.a.length;i+=2)seen.set(this.a[i],this.a[i+1]);if(this.sql.startsWith('INSERT INTO srvlog'))log.push(this.a);return {meta:{changes:1}}}async first(){if(this.sql.startsWith('SELECT t FROM srvd'))return seen.has(this.a[0])?{t:seen.get(this.a[0])}:null;return null}async all(){return {results:[]}}}
const DB={prepare:s=>new St(s)},KVs=new Map(),KV={get:async k=>KVs.get(k)??null,put:async(k,v)=>KVs.set(k,v)};
const src=(await import('fs')).readFileSync('w.mjs','utf8');
const mod=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {srvFunding};').toString('base64'));
const now=Date.now(),T={ex:'Bybit',F:[['AAAUSDT',-0.004,now+5*6e4,1e8],['BBBUSDT',0.002,now+3*6e4,1e8],['CCCUSDT',0.0005,now+3*6e4,1e8],['DDDUSDT',-0.003,now+40*6e4,1e8],['EEEUSDT',0.0015,now+6e4,1e8],['FFFUSDT',0.003,now+2e5,1e8],['GGGUSDT',-0.01,now+2e5,1e3]]};
await mod.srvFunding({DB,KV,BOT_TOKEN:'x'},T,['1']);await mod.srvFunding({DB,KV,BOT_TOKEN:'x'},T,['1']);
console.log('отправлено',sent.length);sent.forEach(s=>console.log('---\n'+s.text));
