// проверка листингов воркера: фейковые D1, KV, биржи и Telegram
const sent=[];let round=0;
const ANN={bn:[{code:'a1',title:'Binance Will List Zama (ZAMA)',releaseDate:Date.now()-60000}],bb:[{title:'New listing: STRNUSDT Perpetual Contract',url:'https://x/1',publishTime:Date.now()-60000}],ok:[],up:[{id:5,title:'해달프로토콜(HAEDAL) KRW 마켓 디지털 자산 추가',listed_at:new Date().toISOString()}]};
globalThis.fetch=async(u,o)=>{u=String(u);const J=x=>({ok:true,status:200,headers:new Map([['content-type','application/json']]),json:async()=>x,text:async()=>JSON.stringify(x)});
 if(u.includes('api.telegram.org')){sent.push(JSON.parse(o.body));return J({ok:true,result:{}})}
 if(u.includes('cms/article'))return J({data:{catalogs:[{catalogId:48,articles:ANN.bn.concat(round?[{code:'a2',title:'Binance Will List Kite (KITE)',releaseDate:Date.now()}]:[])},{catalogId:161,articles:round?[{code:'d1',title:'Binance Will Delist PNUT on 2026-12-16',releaseDate:Date.now()},{code:'d2',title:'Binance Margin Will Delist INIT on 2026-12-22',releaseDate:Date.now()},{code:'d3',title:'Notice of Removal of Spot Trading Pairs - 2026-12-18',releaseDate:Date.now()}]:[]}]}});
 if(u.includes('announcements/index')){const ty=u.includes('new_crypto');return J({retCode:0,result:{list:ty?(round?['ABC','AB2','AB3','AB4','AB5','AB6','AB7'].map((c,i)=>({title:'New listing: '+c+'USDT Perpetual Contract',url:'https://x/2'+(i||''),publishTime:Date.now()})):[]).concat(ANN.bb):[{title:'Delisting of SNTUSDT Perpetual Contract',url:'https://x/3',publishTime:Date.now()-9e6}]}})}
 if(u.includes('support/announcements'))return J({code:'0',data:[{details:u.includes('delistings')?[...(round?[{title:'OKX to delist ZKJ, NAVX, J and RVN spot trading pairs ',url:'https://o/2',pTime:Date.now()}]:[]),{title:'OKX to delist ACE spot trading pairs',url:'https://o/1',pTime:Date.now()-9e8}]:[]}]});
 if(u.includes('upbit'))return J({success:true,data:{notices:(round?[{id:6,title:'에이피아이쓰리(API3) KRW, USDT 마켓 디지털 자산 추가',listed_at:new Date().toISOString()},{id:7,title:'제로지(0G) 거래 유의 종목 지정 안내',listed_at:new Date().toISOString()},{id:8,title:'멀티버스엑스(EGLD) 거래 유의 종목 지정 해제 안내',listed_at:new Date().toISOString()}]:[]).concat(ANN.up)}});
 return J({})};
class St{constructor(db,sql){this.db=db;this.sql=sql;this.a=[]}bind(...a){const s=new St(this.db,this.sql);s.a=a;return s}
 async run(){return this.db.exec(this.sql,this.a)}async first(){const r=this.db.exec(this.sql,this.a);return r.results?r.results[0]:null}async all(){return this.db.exec(this.sql,this.a)}}
const T={lst2:new Map(),srvlog:[]};
const DB={prepare:sql=>new St(DB,sql),batch:async L=>Promise.all(L.map(s=>s.run())),exec(sql,a){
 if(/^CREATE|^DROP/.test(sql))return {meta:{changes:0}};
 if(sql.startsWith('INSERT OR IGNORE INTO lst2')){if(T.lst2.has(a[0]))return {meta:{changes:0}};T.lst2.set(a[0],{id:a[0],seen:a[1],al:a[2],ex:a[3],kind:a[4],title:a[5],coins:a[6],url:a[7]});return {meta:{changes:1}}}
 if(sql.startsWith('SELECT ex, COUNT(*)')){const c={};for(const r of T.lst2.values())c[r.ex]=(c[r.ex]||0)+1;return {results:Object.entries(c).map(([ex,n])=>({ex,n}))}}
 if(sql.startsWith('INSERT INTO srvlog')){T.srvlog.push(a);return {meta:{changes:1}}}
 if(sql.startsWith('DELETE'))return {meta:{changes:0}};
 if(sql.startsWith('SELECT id,seen'))return {results:[...T.lst2.values()].sort((x,y)=>y.seen-x.seen)};
 throw new Error('SQL? '+sql)}};
const KVs=new Map();const KV={get:async k=>KVs.get(k)??null,put:async(k,v)=>KVs.set(k,v)};
const src=(await import('fs')).readFileSync('w.mjs','utf8');
const mod=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {srvListings, lstCoins};').toString('base64'));
const env={DB,KV,BOT_TOKEN:'x',OWNER_ID:'1'};
await mod.srvListings(env,['1']);console.log('проход 1 (тихий): в базе',T.lst2.size,'отправлено',sent.length);
round=1;await mod.srvListings(env,['1']);console.log('проход 2: отправлено',sent.length);for(const s of sent)console.log('---\n'+s.text+'\n'+JSON.stringify(s.reply_markup));
console.log('журнал',T.srvlog.map(x=>x[1]+' '+x[3]).join(' | '));
