// ===== шапка: два ряда — навигация и инструмент; переключатели слоёв в меню «Слои»
(()=>{const T=$('top');if(!T||$('topA'))return;const A=document.createElement('div'),B=document.createElement('div');A.id='topA';B.id='topB';
 const lb=document.createElement('button');lb.id='blay';lb.type='button';lb.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 8l10 5 10-5-10-5z"/><path d="m2 13 10 5 10-5"/><path d="m2 18 10 5 10-5" opacity=".5"/></svg>Слои<i id="blayn"></i><svg class="cv" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>';lb.title='Что показывать на графике и под ним';
 const P=document.createElement('div');P.id='layp';P.hidden=true;const G=[['На графике',['bden','balv','bbt','bflw','bprt','brbo']],['Под графиком',['boi','bmo']],['Панели справа',['bimp','blq']],['Режимы экрана',['bmg','bmtf']]];
 const F=$('feat');P.innerHTML=G.map(([n])=>`<div class="lyg"><span>${n}</span><div></div></div>`).join('');G.forEach(([n,ids],i)=>{const box=P.querySelectorAll('.lyg>div')[i];ids.forEach(id=>{const b=$(id);if(b)box.appendChild(b)})});
 F.querySelectorAll('.tg').forEach(b=>P.querySelector('.lyg:first-child>div').appendChild(b));F.style.display='none';
 const sp=document.createElement('span');sp.className='tsp0';const wrap=document.createElement('span');wrap.id='laywrap';wrap.append(lb,P);
 A.append($('views'),$('vmenu'),sp,wrap);const sp2=T.querySelector('.tsp');const hx0=$('hdx'),fp0=$('feedp');B.append($('sym'),$('tf'),$('tph'),$('hb'),sp2);if(hx0)B.append(hx0);B.append($('px'));T.innerHTML='';T.append(A,B);if(fp0)T.appendChild(fp0);A.appendChild(F);
 const cnt=()=>{const n=P.querySelectorAll('.tg.on').length;$('blayn').textContent=n||'';$('blayn').hidden=!n};new MutationObserver(cnt).observe(P,{subtree:true,attributes:true,attributeFilter:['class']});cnt();
 lb.onclick=e=>{e.stopPropagation();P.hidden=!P.hidden;lb.classList.toggle('on',!P.hidden)};document.addEventListener('click',e=>{if(!P.hidden&&!e.target.closest('#laywrap')){P.hidden=true;lb.classList.remove('on')}});
 P.querySelectorAll('.tg').forEach(b=>{if(!b.querySelector('.lysw')){const t=b.textContent;b.innerHTML=`<span>${t}</span><i class="lystar" title="Закрепить в шапке для быстрого доступа">★</i><i class="lysw"></i>`}});
 // звёздочка у слоя — кнопка этого слоя появляется в шапке рядом с «Слои»
 const PB=document.createElement('span');PB.id='laypin';wrap.prepend(PB);
 const pins=()=>(cfg.lyPin||[]).filter(id=>$(id)&&P.contains($(id)));
 const pinR=()=>{const L=pins();P.querySelectorAll('.tg').forEach(b=>b.classList.toggle('pin',L.includes(b.id)));const h=L.map(id=>{const b=$(id),t=(b.querySelector('span')||b).textContent.trim();return `<button type="button" class="lpc${b.classList.contains('on')?' on':''}" data-lp="${id}" title="${hx(b.title||t)}">${hx(t)}</button>`}).join('');if(PB._h!==h){PB._h=h;PB.innerHTML=h}PB.hidden=!L.length};
 P.addEventListener('click',e=>{const st=e.target.closest('.lystar');if(!st)return;e.preventDefault();e.stopPropagation();const id=st.closest('.tg').id;let L=cfg.lyPin||[];L=L.includes(id)?L.filter(x=>x!==id):[...L,id];cfg.lyPin=L;save();pinR();try{fit1()}catch(_){erq(_)}},true);
 PB.addEventListener('click',e=>{const c=e.target.closest('[data-lp]');if(!c)return;e.stopPropagation();const b=$(c.dataset.lp);if(b)b.click();setTimeout(pinR,30)});
 new MutationObserver(pinR).observe(P,{subtree:true,attributes:true,attributeFilter:['class']});pinR();
 const sh=()=>document.documentElement.style.setProperty('--toph',T.offsetHeight+'px');
 // широкий экран — всё в один ряд; если не помещается — два ряда
 const items=[$('sym'),$('tf'),$('tph'),$('hb'),sp2,$('hdx'),$('px')].filter(Boolean);let one=null,fitT=0,fitK='';
 const key=()=>T.clientWidth+'|'+[...items,wrap,$('views')].map(x=>x.hidden?'':x.textContent.length+'.'+x.childElementCount).join()+'|'+document.body.className+cfg.ff+cfg.fs;
 const fit1=()=>{const w=T.clientWidth;if(!w)return;items.forEach(x=>A.insertBefore(x,wrap));sp.style.display='none';A.classList.add('one');B.style.display='none';
  A.classList.remove('c1','c2','c3');for(const c of ['c1','c2','c3']){if(A.scrollWidth<=A.clientWidth+1)break;A.classList.add(c)}
  if(A.scrollWidth>A.clientWidth+1){items.forEach(x=>B.appendChild(x));A.insertBefore($('px'),wrap);sp.style.display='';A.classList.remove('one','c1','c2','c3');B.style.display='';one=false;
   B.classList.remove('c1','c2','c3');if(innerWidth>800)for(const c of ['c1','c2','c3']){if(B.scrollWidth<=B.clientWidth+1)break;B.classList.add(c)}/* второй ряд тоже ужимается: на 1366 кнопка «Про» уходила за край */}else one=true;sh()};
 new ResizeObserver(()=>{clearTimeout(fitT);fitT=setTimeout(fit1,120)}).observe(T);setTimeout(fit1,300);/* раз в 5 с проверяем, не изменилось ли содержимое; раньше шапка пересобиралась каждый раз, и нажатие в этот миг пропадало */setInterval(()=>{if(document.hidden)return;const k=key();if(k!==fitK){fitK=k;fit1()}},5000);try{chart.applyOptions({})}catch(e){erq(e)}dispatchEvent(new Event('resize'))})();
