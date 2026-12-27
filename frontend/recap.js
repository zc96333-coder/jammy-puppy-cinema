/* The review is a read-only snapshot of the current viewer's data. */
(function(){
'use strict';
const gift=`<svg aria-hidden="true" viewBox="0 0 100 100" fill="none">
 <g class="parcel"><rect x="14" y="43" width="72" height="48" rx="7" fill="#c8343c"/><path d="M14 50h72v8H14z" fill="#a52232"/><path fill="#ffcb68" d="M42 48h16v43H42z"/><path d="M24 69h10m-5-5v10m35 3h9m-4-5v10" stroke="#ffe7ad" stroke-width="3" stroke-linecap="round"/></g>
 <g class="ribbon"><path d="M50 34C46 8 19 3 23 20Q25 32 50 34C54 8 81 3 77 20Q75 32 50 34Z" stroke="#e99830" stroke-width="8" stroke-linejoin="round"/><path d="M24 17Q28 4 49 30Q69 4 76 17" stroke="#ffcf60" stroke-width="5" stroke-linecap="round"/><rect x="8" y="31" width="84" height="21" rx="5" fill="#ed4a42"/><path d="M41 31h18v21H41z" fill="#ffda77"/><path stroke="#ff9980" stroke-width="3" stroke-linecap="round" d="M16 36h17"/></g></svg>`;
const people=['puppy','jammy'];
const names={movie:'影视',game:'游戏',book:'图书',other:'日常',punishment:'惩罚'};
const safe=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const count=(n)=>`<strong data-total="${n}">${n}</strong>`;
const sum=(a)=>a.reduce((n,x)=>n+x,0);
function recapData(data,year){
 const {works,events,person,demands}=data;
 const catalog=new Map(works.map(w=>[w.id,w]));
 const done=events.filter(e=>!e.deleted&&e.state==='done'&&e.date?.startsWith(year+'-')&&!catalog.get(e.workId)?.deleted).sort((a,b)=>a.date.localeCompare(b.date));
 const months=Array.from({length:12},()=>[]),titles=new Map(),photos=[],reviews=[],seen=new Set();
 const totals={movie:0,game:0,book:0,other:0};
 for(const e of done){
  months[Number(e.date.slice(5,7))-1].push(e);
  if(Object.hasOwn(totals,e.kind))totals[e.kind]++;
  const w=catalog.get(e.workId);
  const pictures=e.kind==='game'&&w?data.gameImagesForEvent(w,e,events):e.images||[];
  for(const image of pictures)if(image.url)photos.push({url:image.url,title:e.title,date:e.date});
  if(!w)continue;
  const art=w.kind==='movie'?(data.personPoster(w,person,e.episode)||data.personPoster(w,people.find(p=>p!==person),e.episode))?.url:pictures[0]?.url;
  const item=titles.get(w.id)||{name:w.title,kind:w.kind,count:0};
  item.count++;item.art=art||item.art;titles.set(w.id,item);
  const pair=people.map(p=>{
   const r=e.reviews?.[p];
   if(!r||r.hidden)return {};
   return {score:Number.isFinite(r.score)?r.score:null,note:r.note||''};
  });
  if(pair.some(r=>r.note||r.score!=null))reviews.push({title:e.title,pair,art});
 }
 // Older unnumbered works can have a single work-level review.
 for(const [id,item] of titles){
  const w=catalog.get(id);
  if(done.some(e=>e.workId===id&&(e.episode||people.some(p=>{const r=e.reviews?.[p];return r?.hidden||r?.note||r?.score!=null}))))continue;
  const pair=people.map(p=>{const r=w.reviews?.[p];return !r||r.hidden?{}:{score:Number.isFinite(r.score)?r.score:null,note:r.note||''}});
  if(pair.some(r=>r.note||r.score!=null))reviews.push({title:w.title,pair,art:item.art});
 }
 const ranked=[...titles.values()].sort((a,b)=>b.count-a.count);
 const paired=reviews.filter(r=>r.pair.every(p=>p.score!=null));
 const gap=r=>Math.abs(r.pair[0].score-r.pair[1].score);
 const best=paired.slice().sort((a,b)=>sum(b.pair.map(p=>p.score))-sum(a.pair.map(p=>p.score)))[0];
 const split=paired.filter(r=>gap(r)>0).sort((a,b)=>gap(b)-gap(a))[0];
 const grades=people.map((_,i)=>reviews.map(r=>r.pair[i].score).filter(Number.isFinite));
 const images=photos.concat(ranked.filter(t=>t.art).map(t=>({url:t.art,title:t.name}))).filter(p=>!seen.has(p.url)&&seen.add(p.url));
 return {year,done,months,totals,ranked,photos,images,best,split,grades,reviews,paired,
  together:done.filter(e=>e.participants===3).length,days:new Set(done.map(e=>e.date)).size,
  demands:demands.filter(d=>d.state==='done'&&d.completedAt?.startsWith(year+'-')).length};
}
if(typeof module!=='undefined'){module.exports={recapData};return;}
const trigger=document.getElementById('year-gift');
if(trigger)trigger.innerHTML=gift;
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const loop=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const snow=()=>`<div class="y-snow" aria-hidden="true">${loop(3,i=>`<i style="background-image:${loop(22,j=>`radial-gradient(circle at ${(j*47+i*23)%101}% ${(j*j*13+i*29+j*3)%101}%,#fff ${.6+i*.5}px,transparent ${1.1+i*.6}px),`).slice(0,-1)}"></i>`)}</div>`;
const picture=(src,alt='')=>src?`<img loading="lazy" src="${safe(src)}" alt="${safe(alt)}" referrerpolicy="no-referrer">`:'';
const hat=`<svg class="y-hat" aria-hidden="true" viewBox="0 0 156 105"><path d="M12 77C27 31 43 4 75 9Q106 12 142 66L105 52L105 76Z" fill="#cc3343"/><path d="M19 60Q58 -32 106 26Q57 -5 61 63" fill="#f64e4b"/><path d="M89 33L106 54L104 72L96 67Z" fill="#972035"/><g fill="#fff6df"><circle cx="139" cy="69" r="15"/><rect x="4" y="64" width="111" height="31" rx="14"/></g><path d="M5 82Q19 93 114 81Q114 95 99 95H18Q6 94 5 82" fill="#ebd9bb"/></svg>`;
function hero(d){
 return `<section class="y-hero" data-label="开场">
  <div class="y-sky" aria-hidden="true">${loop(40,i=>`<i style="left:${(i*71)%101}%;top:${(i*i*37+11)%77}%;animation-delay:-${i*.3}s">${i%5?'·':'✦'}</i>`)}<b></b></div>
  <div class="y-land" aria-hidden="true">${window.winterScene?.()||''}</div>
  <div class="y-copy"><div class="y-kicker">JAMMY <em>✦</em> PUPPY</div>
  <h1 aria-label="${d.year} 年度回顾">${loop(4,i=>`<span style="--i:${i}">${d.year[i]}${i===3?hat:''}</span>`)}</h1>
  <h2>${d.done.length?'咱俩今年，挺会玩啊！':'今年的片场还没开工'}</h2>
  <p>${d.done.length?`出勤 ${d.days} 天，干了 ${d.done.length} 件大大小小的事`:'先去记一笔，回来再拆礼物吧'}</p></div>
  ${snow()}${d.done.length?'<button class="y-down" data-next aria-label="向下翻页">往下翻翻<svg viewBox="0 0 24 12"><path d="M2 1l10 9L22 1" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>':''}
 </section>`;
}
function monthHTML(d,m){
 const records=d.months[m];
 return `<h3>${m+1} 月 · ${records.length} 件事</h3><div>${records.map(e=>`<p><time>${e.date.slice(5).replace('-','.')}</time>${safe(e.title)}</p>`).join('')||'<p>本月潜水，查无记录。</p>'}</div>`;
}
function gradesHTML(d){
 const match=(r,label)=>r?`<article><small>${label}</small><h3>${safe(r.title)}</h3>${r.pair.map((p,i)=>`<div><b>${people[i]}　${p.score?.toFixed(1)??''}</b>${p.note?`<p>${safe(p.note)}</p>`:''}</div>`).join('')}</article>`:'';
 return `<section data-label="打分" class="y-grades"><div class="y-inner"><div class="y-kicker">THE JURY</div><h2>请两位评委亮分</h2>
 <div class="y-averages">${d.grades.map((g,i)=>`<div><span>${people[i]}</span><strong>${g.length?(sum(g)/g.length).toFixed(1):'—'}</strong><small>${g.length} 次打分 · 平均分</small></div>`).join('')}</div>
 ${d.paired.length?`<p class="y-sync">共同打分 ${d.paired.length} 次，${d.paired.filter(r=>r.pair[0].score===r.pair[1].score).length} 次一模一样</p>`:''}
 <div class="y-pairs">${match(d.best,'双人均分最高')||match(d.reviews.find(r=>r.pair.some(p=>p.note)),'翻到一条现场发言')}${d.split===d.best?'':match(d.split,'这次没对好口供')}</div></div></section>`;
}
function chapters(d){
 if(!d.done.length)return hero(d);
 const max=Math.max(...d.months.map(m=>m.length)),peak=d.months.findIndex(m=>m.length===max);
 const top=d.ranked.slice(0,3);
 return hero(d)+`<section class="y-ticket" data-label="查票"><div class="y-inner">
 <div class="y-kicker">ADMIT TWO　/　${d.year}</div><h2>查票啦，两位！</h2>
 <div class="y-stub"><div class="y-ticket-top"><b>双人通票</b><span>JAMMY　+　PUPPY</span></div>
 <div class="y-totals">${Object.entries(d.totals).map(([k,v])=>`<div>${count(v)}<span>${names[k]}记录</span></div>`).join('')}</div>
 <div class="y-tear"></div><div class="y-ticket-end"><span>一起完成 ${d.together} 件事 · 解锁 ${d.ranked.length} 部作品<br>拍下 ${d.photos.length} 张照片 · 完成 ${d.demands} 次惩罚</span><i></i></div></div></div></section>
 ${top.length?`<section data-label="常客" class="y-faves"><div class="y-inner"><div class="y-kicker">ON REPEAT</div><h2>${top[0].count>1?'怎么又是你！':'本年度抢镜选手'}</h2>
 <div class="y-top">${top.map((t,i)=>`<article style="--i:${i}"><div><span>${safe(t.name)}</span>${picture(t.art)}<b>0${i+1}</b></div><h3>${safe(t.name)}</h3><small>${names[t.kind]} · 出场 ${t.count} 次</small></article>`).join('')}</div></div></section>`:''}
 ${d.reviews.length?gradesHTML(d):''}
 <section class="y-months" data-label="按月看"><div class="y-inner"><div class="y-kicker">BUSY BUSY</div><h2>${peak+1} 月，挺忙啊</h2>
 <div class="y-chart">${d.months.map((list,i)=>`<button data-month="${i}" aria-label="${i+1} 月，${list.length} 件事" aria-pressed="${i===peak}"><b>${list.length}</b><i style="height:${Math.max(2,76*list.length/max)}%;--i:${i}"></i>${i+1}</button>`).join('')}</div>
 <div class="y-list" aria-live="polite">${monthHTML(d,peak)}</div></div></section>
 <section class="y-end" data-label="片尾"><div class="y-inner"><div class="y-kicker">THAT’S A WRAP</div><h2>散场？明年续杯！</h2>
 ${d.images.length?`<div class="y-snaps">${d.images.slice(0,12).map(p=>`<figure>${picture(p.url,p.title)}<figcaption>${safe(p.title)}</figcaption></figure>`).join('')}</div>`:''}
 <div class="y-actions"><button data-save>生成年度海报</button><button data-again>再拆一次</button></div></div></section>`;
}
async function savePrint(d,button){
 button.disabled=true;
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1440;
 const c=canvas.getContext('2d'),sky=c.createLinearGradient(0,0,0,1440);
 sky.addColorStop(0,'#091a34');sky.addColorStop(1,'#28646c');c.fillStyle=sky;c.fillRect(0,0,1080,1440);
 c.fillStyle='#fff3cb';c.textAlign='center';
 for(let i=1;i<140;i++){c.globalAlpha=(i%6+1)/9;c.beginPath();c.arc(i*149%1080,i*i*37%1440,i%4+1,0,Math.PI*2);c.fill()}
 c.globalAlpha=1;c.strokeStyle='#eaca8e';c.lineWidth=2;c.strokeRect(45,45,990,1350);
 function line(text,y,size,font='sans-serif'){c.font='bold '+size+'px '+font;c.fillText(text,540,y,890)}
 line('J A M M Y    ✦    P U P P Y',180,34);line(d.year,490,330,'Georgia');line('咱俩今年，挺会玩啊！',620,68);
 line('出勤 '+d.days+' 天　·　完成 '+d.done.length+' 件事',725,38);
 Object.keys(d.totals).forEach((k,i)=>line(names[k]+'　 '+d.totals[k]+' 次',845+i*76,44));
 line(d.ranked.length?'常驻嘉宾　'+d.ranked[0].name:'双人通票',1210,38);
 const illustration=new Image();
 illustration.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(window.winterScene().replace('width="100%" height="100%"','width="1080" height="280"'));
 try{await illustration.decode();c.drawImage(illustration,0,1160,1080,280)}
 catch{line('✦　明年续杯　✦',1330,32)}
 if(!button.isConnected)return;
 const anchor=document.createElement('a');
 anchor.download='jammy-puppy-'+d.year+'.png';anchor.href=canvas.toDataURL();anchor.textContent='下载海报';
 const img=new Image();img.src=anchor.href;img.alt=d.year+' 年度海报，长按图片保存';img.className='y-print';
 const end=button.closest('.y-inner');
 end.querySelector('.y-snaps')?.remove();
 end.querySelector('.y-kicker').remove();
 end.querySelector('h2').replaceWith(img);
 button.replaceWith(anchor);anchor.focus({preventScroll:true});
}
function open(data){
 if(document.getElementById('year-book'))return;
 const box=document.createElement('dialog');
 box.id='year-book';box.setAttribute('aria-label','年度回顾');
 const years=[...new Set([String(new Date().getFullYear()),...data.events.filter(e=>e.state==='done'&&e.date).map(e=>e.date.slice(0,4))])].sort().reverse();
 box.innerHTML=`<header><select aria-label="回顾年份">${years.map(y=>`<option>${safe(y)}</option>`).join('')}</select><button data-close aria-label="关闭年度回顾" autofocus>×</button></header>
 <div class="y-scroll" tabindex="0"></div><nav aria-label="章节"></nav><div class="y-unbox" aria-hidden="true">${gift}${loop(24,i=>`<i style="--angle:${i*15}deg;--dist:${12+i%4*5}vmin">${i%2?'✦':'·'}</i>`)}</div>`;
 const scroll=box.querySelector('.y-scroll'),nav=box.querySelector('nav'),select=box.querySelector('select');
 let d,observer,frame,sections,closing=false;
 function enter(section){
  if(section.classList.contains('y-in'))return;
  section.classList.add('y-in');
  if(reduced())return;
  const nums=section.querySelectorAll('[data-total]');
  if(!nums.length)return;
  const start=performance.now();
  function tick(t){
   const f=Math.min(1,Math.max(0,(t-start)/900));
   nums.forEach(el=>el.textContent=Math.round(Number(el.dataset.total)*(1-(1-f)**4)));
   if(f<1&&section.isConnected)frame=requestAnimationFrame(tick);
  }
  tick(start);
 }
 function show(year){
  observer?.disconnect();cancelAnimationFrame(frame);
  d=recapData(data,year);
  scroll.innerHTML=chapters(d);scroll.scrollTop=0;
  const strip=scroll.querySelector('.y-snaps');
  if(strip)strip.addEventListener('wheel',e=>{
   if(e.ctrlKey||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
   const end=strip.scrollWidth-strip.clientWidth;
   if(e.deltaY<0?strip.scrollLeft<=1:strip.scrollLeft>=end-1)return;
   e.preventDefault();
   strip.scrollBy({left:Math.sign(e.deltaY)*(strip.firstElementChild.offsetWidth+20),behavior:reduced()?'instant':'smooth'});
  },{passive:false});
  sections=[...scroll.querySelectorAll('section[data-label]')];
  nav.innerHTML=sections.length===1?'':sections.map((s,i)=>`<button aria-label="${s.dataset.label}" title="${s.dataset.label}" data-go="${i}" aria-current="${i===0}"></button>`).join('');
  observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)enter(entry.target)},{root:scroll,rootMargin:'0px 0px -15% 0px'});
  sections.forEach(s=>observer.observe(s));
 }
 function unwrap(){
  const rect=trigger.getBoundingClientRect();
  const art=box.querySelector('.y-unbox svg');
  art.style.setProperty('--dx',rect.left+rect.width/2-innerWidth/2+'px');
  art.style.setProperty('--dy',rect.top+rect.height/2-innerHeight/2+'px');
  box.classList.remove('y-opening');void box.offsetWidth;box.classList.add('y-opening');
 }
 function close(){
  if(closing)return;
  closing=true;
  if(reduced()){box.close();return}
  box.classList.add('y-leave');
  setTimeout(()=>box.close(),260);
 }
 box.oncancel=e=>{e.preventDefault();close()};
 box.onclose=()=>{observer?.disconnect();cancelAnimationFrame(frame);box.remove()};
 select.onchange=()=>{box.classList.remove('y-opening');show(select.value)};
 box.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.remove()},true);
 box.onclick=e=>{
  e.stopPropagation();
  const b=e.target.closest('button');if(!b||closing)return;
  if(b.hasAttribute('data-close'))return close();
  if(b.hasAttribute('data-save'))return savePrint(d,b).catch(()=>{b.disabled=false;b.textContent='重新生成海报'});
  if(b.hasAttribute('data-again')){show(d.year);unwrap();return}
  if(b.dataset.month!=null){
   box.querySelectorAll('[data-month]').forEach(m=>m.setAttribute('aria-pressed',String(m===b)));
   const list=box.querySelector('.y-list');
   list.innerHTML=monthHTML(d,Number(b.dataset.month));list.scrollTop=0;
   if(!reduced())list.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:250,easing:'cubic-bezier(.23,1,.32,1)'});
   return;
  }
  const target=sections[Number(b.dataset.go??1)];
  if(target)scroll.scrollTo({top:target.offsetTop,behavior:reduced()?'instant':'smooth'});
 };
 scroll.onscroll=()=>{
  const focus=scroll.scrollTop+scroll.clientHeight*.48;
  const current=sections.findLastIndex(s=>s.offsetTop<=focus);
  for(const b of nav.children)b.setAttribute('aria-current',String(Number(b.dataset.go)===current));
 };
 document.body.append(box);box.showModal();
 show(select.value);unwrap();
}
window.YearGift={open};
})();
