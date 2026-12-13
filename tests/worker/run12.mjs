const src=(await import('fs')).readFileSync('w.mjs','utf8');
const mod=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {alDevDup,alHead};').toString('base64'));
const rows=[];const DB={prepare:(sql)=>({bind:(...a)=>({all:async()=>({results:rows.filter(r=>r.uid===a[0]&&r.kind===a[1]&&r.t>a[2]&&!r.text.startsWith('🛰')).map(r=>({text:r.text}))})})})};
const env={DB};const now=Date.now();
rows.push({uid:'1',kind:'den',t:now-20e3,text:'🔥 <b>Цена подходит к аномальной плотности</b> <code>DOGE</code>\n▼ Продажа <b>$2M</b> на 0.04755 · ×421'});
rows.push({uid:'1',kind:'imp',t:now-200e3,text:'⚡ Импульс <code>SOL</code> <b>+3.1%</b> за 5м'});
const t=[
 ['тот же алерт с другого устройства (цифры чуть другие)', await mod.alDevDup(env,'1','den','🔥 <b>Цена подходит к аномальной плотности</b> <code>DOGE</code>\n▼ Продажа <b>$2.1M</b> на 0.04756'), true],
 ['другая монета', await mod.alDevDup(env,'1','den','🔥 <b>Цена подходит к аномальной плотности</b> <code>PEPE</code>\n...'), false],
 ['другой вид', await mod.alDevDup(env,'1','imp','🔥 <b>Цена подходит к аномальной плотности</b> <code>DOGE</code>'), false],
 ['старше 90 секунд', await mod.alDevDup(env,'1','imp','⚡ Импульс <code>SOL</code> <b>+3.4%</b> за 5м'), false],
 ['другой пользователь', await mod.alDevDup(env,'2','den','🔥 <b>Цена подходит к аномальной плотности</b> <code>DOGE</code>'), false],
 ['ценовой алерт не трогаем', await (async()=>{rows.push({uid:'1',kind:'al',t:Date.now()-5e3,text:'🔔 <code>USELESS</code> ⬆️ <b>0.07932</b>'});return mod.alDevDup(env,'1','al','🔔 <code>USELESS</code> ⬆️ <b>0.07950</b>')})(), false],
 ['серверный 🛰 не трогаем', await mod.alDevDup(env,'1','den','🛰 что-то <code>DOGE</code>'), false],
];
let bad=0;for(const [n,got,want] of t){const ok=got===want;bad+=!ok;console.log(ok?'OK  ':'FAIL',n,got)}
console.log('head:',mod.alHead('🐋 <b>Кит Hyperliquid</b> добавил <b>ШОРТ</b> <code>BTC</code> на <b>$5M</b>'));process.exit(bad?1:0);
