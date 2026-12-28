const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={movie:'影视',book:'图书',game:'游戏',other:'日常',punishment:'惩罚'},colors={movie:'#6d5acb',book:'#469470',game:'#cb8c2e',other:'#74808e',punishment:'#b57780'};
const workStatuses=kind=>kind==='movie'?['want','done']:['want','active','done'];
const statusLabel=(kind,s)=>s==='want'?kind==='game'?'想玩':'想看':s==='active'?kind==='book'?'在读':kind==='game'?'在玩':'想看':kind==='book'?'已读':kind==='game'?'已玩':'看过';
const localDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const today=()=>localDate(new Date()),shift=(date,n)=>{const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+n);return localDate(d);};
const routes=['schedule','movie','movie/posters','movie/board','daily','book','game','punishment','punishment/evidence','stats'];
const pageRoute=hash=>hash==='posters'?'movie/posters':routes.includes(hash)?hash:({home:'schedule',want:'movie',watched:'movie'})[hash];
let page=pageRoute(location.hash.slice(1))||'schedule';
let state={works:[],events:[],chances:[],demands:[]},person='puppy',preview=false,identityLogin=false,libraryFilter='all',librarySearch='',libraryYear='all',libraryGenre='all',libraryType='',libraryScore='all',sort='default',selected=new Set(),selectMode=false,showTrash=false,showColumns=false,busy=false;
let libraryRefinementsOpen=false,libraryManagementOpen=false;
let hiddenColumns=new Set(['type','language','year']),quickKind='movie',quickPeople=3,quickDate=today(),quickState='done',candidateSource=null,candidates=[],searchAbort=null,searchSequence=0,requestId=null,selectedDouban=null;
try{const prefs=localStorage.getItem('life.hiddenColumns.v2'),stored=JSON.parse(prefs??localStorage.getItem('life.hiddenColumns'));if(Array.isArray(stored))hiddenColumns=new Set(prefs?stored:[...stored,'year']);}catch{}
async function api(path,method='GET',body){const r=await fetch(path,{method,headers:{...(method!=='GET'?{'Content-Type':'application/json'}:{}),...(preview?{'X-Preview-Person':person}:{})},credentials:'same-origin',...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok){if(r.status===401){person=null;renderLogin();}throw Error(data.error||'请求失败');}return data;}
const previewPersonKey='cinema.previewPerson';
async function enterAccount(session){
 person=session.person;
 if(!person)return renderLogin();
 const localPreview=preview;
 if(localPreview)try{sessionStorage.setItem(previewPersonKey,person);}catch{}
 return refresh();
}
function toast(message){
 const node=$('#toast');
 node.textContent=message;
 node.classList.add('visible');
 clearTimeout(toast.timer);
 toast.timer=setTimeout(()=>node.classList.remove('visible'),3500);
}
async function refresh(renderPage=true,background=false){
 const owner=person,updated=await api('/api/state');
 if(owner!==person)return;
 state=updated;updateSidebarUnread();$('#sync-status').textContent='已连接共享服务';
 if(background&&(busy||$('#modal').open||$('#year-book')?.open||$('.cell-note[open]')?.open))return;
 if(renderPage&&document.activeElement?.id!=='library-search'&&!activeCell?.box.isConnected&&!planDrag&&!axisPan&&!nativeAxisScroll&&!motionFrame&&!zoomFrame&&!pinnedDay&&!selectedDetailId&&!LifeComposer.isOpen())render();
}
async function mutate(path,method,body,close=true){if(busy)return;busy=true;document.querySelectorAll('#modal [type=submit]').forEach(b=>b.disabled=true);try{const result=await api(path,method,body);if(close)$('#modal').close();
 try{await refresh();}catch(error){
  if(close||!LifeComposer.isOpen())throw error;
  toast('已保存，请刷新查看。');
 }
 return result;}catch(error){const node=LifeComposer.isOpen()?$('#quick-form .form-error'):$('#modal')?.open?$('#modal .form-error'):null;if(node)node.textContent=error.message;else toast(error.message);}finally{busy=false;document.querySelectorAll('#modal [type=submit]').forEach(b=>b.disabled=false);}}
function accountAvatar(owner){
 const v=state.avatars?.[owner];
 return `<span class="avatar ${owner==='jammy'?'j':''}" aria-hidden="true">${v?`<img alt="" src="/api/avatar/${owner}?v=${v}">`:owner==='jammy'?'J':'P'}</span>`;
}
async function uploadAvatar(input){
 const owner=person,file=input.files?.[0];
 if(!file||busy)return;
 input.value='';
 busy=true;
 try{
  input.disabled=true;
  const jpeg=await imageToJpeg(file,true);
  if(person!==owner)return;
  const saved=await api('/api/avatar','PATCH',{person:owner,jpeg});
  if(person!==owner)return;
  state.avatars={...state.avatars,[owner]:saved.version};
  navigation();
  $('#account-menu').open=true;
  paintNotes();
 }catch(error){input.closest('.avatar-upload').querySelector('[role=status]').textContent=imageUploadError(error);}
 finally{busy=false;input.disabled=false;}
}
function axisNotes(start,days,compact=mobileAxisLayout?.matches){
 const day=today(),groups=[],current=[];
 for(const n of [...(state.dayNotes||[])].sort((a,b)=>a.date.localeCompare(b.date)||a.person.localeCompare(b.person))){
  const i=T.index(n.date)-start;
  if(i<0||i>=days)continue;
  if(n.date===day&&!compact){current.push(n);continue;}
  let group=groups.at(-1);
  // Leave a 6px gap between 44px history bubbles.
  if(!group||(i-group.i)*visualScale>=50){
   group={i,notes:[]};groups.push(group);
  }
  group.notes.push(n);
 }
 const pos=i=>'left:calc(80px + '+(i+.5)+' * var(--time-scale))';
 const old=groups.map(({i,notes})=>{
  const dates=[...new Set(notes.map(n=>n.date))];
  const todayNote=compact&&notes.find(note=>note.date===day);
  const name=todayNote?'包含今日留言，共 '+notes.length+' 条':dates[0]+' 起的 '+notes.length+' 条留言';
  return `<button type="button" class="past-note" style="${pos(i)}" data-note-dates="${dates.join(',')}" aria-label="${name}">${accountAvatar((todayNote||notes[0]).person)}${notes.length>1?'<small>'+notes.length+'</small>':''}</button>`;
 }).join('');
 if(!current.length)return old;
 return old+`<div class="today-notes" style="${pos(T.index(day)-start)}">${current.map(n=>`<button type="button" class="today-note" data-note-owner="${n.person}" data-note-dates="${day}">${accountAvatar(n.person)}<span><b>${n.person}</b><span>${esc(n.message)}</span></span></button>`).join('')}</div>`;
}
// Only animate a new visit or a changed message. Zoom and polling also rebuild the track.
let shownNotes=new Map();
function popTodayNotes(){
 const previous=shownNotes;
 shownNotes=new Map();
 let sequence=0;
 for(const node of document.querySelectorAll('.today-note')){
  const owner=node.dataset.noteOwner;
  const note=state.dayNotes?.find(n=>n.person===owner&&n.date===today());
  if(!note)continue;
  const key=note.date+':'+note.version;
  shownNotes.set(owner,key);
  if(previous.get(owner)===key||reducedMotion()||!node.animate)continue;
  node.animate([
   {offset:0,opacity:0,transform:'translateY(20px) scale(.36,.28)'},
   {offset:.17,opacity:1,transform:'translateY(7px) scale(.86,.72)'},
   {offset:.36,transform:'translateY(-3px) scale(.97,1.075)'},
   {offset:.52,transform:'translateY(2px) scale(1.045,.93)'},
   {offset:.69,transform:'translateY(-1px) scale(.985,1.035)'},
   {offset:.84,transform:'translateY(1px) scale(1.012,.984)'},
   {offset:1,opacity:1,transform:'none'}
  ].map(frame=>({...frame,easing:'ease-in-out'})),{duration:730,delay:sequence++*115,fill:'backwards'});
 }
}
function paintNotes(){
 const track=$('.visual-track'),layer=track?.querySelector?.('.axis-notes');
 if(layer)layer.innerHTML=axisNotes(T.index(track.dataset.start),Number(track.dataset.days));
}
function conversationMarkup(notes){
 const dates=[...new Set(notes.map(note=>note.date))].sort();
 return dates.map(date=>{
  const messages=notes.filter(note=>note.date===date).map(note=>
   `<article class="axis-chat-message" data-side="${note.person===person?'mine':'other'}">
    <b>${esc(note.person)}</b><p>${esc(note.message)}</p></article>`).join('');
  return `<section><time>${esc(date)}</time>${messages}</section>`;
 }).join('');
}
function chatBubbleFrame(rect, target){
 const x=rect.left-target.left, y=rect.top-target.top;
 return 'translate('+x+'px,'+y+'px) scale('+rect.width/target.width+','+rect.height/target.height+')';
}
function closeAxisChat(restoreFocus=false,immediate=false){
 const chat=$('.axis-chat');
 if(!chat)return;
 if(immediate||reducedMotion()){chat.restoreBubble(restoreFocus);return;}
 if(chat.inert)return;
 chat.inert=true;
 const bubble=chat.bubble;
 const home=chat.homeMarker.getBoundingClientRect();
 const current=bubble.getBoundingClientRect();
 chat.motion?.cancel();
 chat.classList.remove('is-settled');
 const target=bubble.getBoundingClientRect();
 if(!home.width||!target.width){chat.restoreBubble(restoreFocus);return;}
 for(const node of chat.querySelectorAll('time,[data-chat-close],.axis-chat-message:not(.morph-bubble),.morph-bubble > *')){
  node.animate([{opacity:1},{opacity:0}],{duration:115,fill:'forwards'});
 }
 chat.motion=bubble.animate([{transform:chatBubbleFrame(current,target)},{transform:chatBubbleFrame(home,target)}],
  {duration:360,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});
 chat.motion.onfinish=()=>chat.restoreBubble(restoreFocus);
}
function showAxisChat(source){
 closeAxisChat(false,true);
 const schedule=source.closest('.visual-schedule');
 const scroll=schedule.querySelector('.visual-scroll');
 const dates=source.dataset.noteDates.split(',');
 const notes=(state.dayNotes||[]).filter(note=>dates.includes(note.date));
 if(!notes.length)return;
 const origin=source.getBoundingClientRect();
 const slot=source.cloneNode(true);
 slot.inert=true;
 slot.style.visibility='hidden';
 source.replaceWith(slot);
 const chat=document.createElement('aside');
 chat.className='axis-chat';
 chat.setAttribute('aria-label','时间轴留言');
 chat.style.top=(scroll.getBoundingClientRect().top-schedule.getBoundingClientRect().top+6)+'px';
 chat.innerHTML='<button type="button" data-chat-close aria-label="收起留言">×</button>'+conversationMarkup(notes);
 schedule.append(chat);
 const first=chat.querySelector('.axis-chat-message');
 const original=Array.from(source.attributes,attr=>[attr.name,attr.value]);
 const contents=Array.from(source.childNodes);
 for(const [name] of original)source.removeAttribute(name);
 source.type='button';
 source.className='axis-chat-message morph-bubble';
 source.dataset.side=first.dataset.side;
 source.setAttribute('aria-label','收起留言');
 source.replaceChildren(...first.childNodes);
 first.replaceWith(source);
 chat.homeMarker=slot;
 chat.bubble=source;
 chat.restoreBubble=focus=>{
  chat.motion?.cancel();
  source.replaceChildren(...contents);
  for(const attr of Array.from(source.attributes))source.removeAttribute(attr.name);
  for(const [name,value] of original)source.setAttribute(name,value);
  slot.replaceWith(source);
  chat.remove();
  if(focus&&source.isConnected)source.focus({preventScroll:true});
 };
 chat.querySelector('[data-chat-close]').focus({preventScroll:true});
 if(reducedMotion()||!source.animate){chat.classList.add('is-settled');return;}
 const target=source.getBoundingClientRect();
 const arrival={left:target.left,top:target.top,width:origin.width,height:origin.height};
 chat.motion=source.animate([{transform:chatBubbleFrame(origin,target)},
  {offset:.52,transform:chatBubbleFrame(arrival,target)},
  {offset:.85,transform:'scale(1.02,1.04)'},{transform:'none'}],
  {duration:540,easing:'ease-in-out'});
 chat.motion.onfinish=()=>chat.classList.add('is-settled');
 for(const node of chat.querySelectorAll('time,[data-chat-close],.axis-chat-message:not(.morph-bubble),.morph-bubble > *')){
  node.animate([{opacity:0},{opacity:1}],{duration:170,delay:295,fill:'backwards'});
 }
}
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&$('.axis-chat'))closeAxisChat(true);
});
document.addEventListener('click',event=>{
 if(event.target.closest('.axis-chat-message')&&!window.getSelection()?.toString())return closeAxisChat(true);
 if(!event.target.closest('.axis-chat,[data-note-dates]'))closeAxisChat();
});
function openNotes(dates=today()){
 const days=dates.split(','),current=dates===today();
 const notes=(state.dayNotes||[]).filter(n=>days.includes(n.date)).sort((a,b)=>b.date.localeCompare(a.date));
 const mine=current&&notes.find(n=>n.person===person);
 const list=notes.filter(n=>n!==mine).map(n=>`<article class="note-entry">${accountAvatar(n.person)}<div><strong>${n.person}</strong> <time>${n.date}</time><p>${esc(n.message)}</p></div></article>`).join('');
 modal(`<h2>${current?'今日留言':'时间轴留言'}</h2>${list}${current?`<form id="note-form" data-day="${dates}" data-version="${mine?.version||''}">
  <label for="note-text">${accountAvatar(person)} ${person}</label>
  <textarea id="note-text" name="message" required maxlength="80" rows="3" placeholder="今天想说什么？">${esc(mine?.message||'')}</textarea>
  <p class="form-error" role="alert"></p>
  <div>${mine?'<button type="button" class="danger" id="remove-day-note">撤下留言</button>':''}<button class="dark-button" type="submit">${mine?'更新留言':'发布留言'}</button></div>
 </form>`:''}`);
}
async function saveDayNote(form,remove){
 if(busy)return;
 const owner=person,day=form.dataset.day;
 busy=true;
 try{
  const saved=await api('/api/day-note','PATCH',{person:owner,date:day,message:form.elements.message.value,remove,...(form.dataset.version?{version:Number(form.dataset.version)}:{})});
  if(person!==owner)return;
  state.dayNotes=(state.dayNotes||[]).filter(n=>n.date!==day||n.person!==owner);
  if(!remove)state.dayNotes.push(saved);
  if(form.isConnected)$('#modal').close();
  paintNotes();
  if(!remove&&page==='schedule')centerAxisDate(day);
  popTodayNotes();
 }catch(error){form.querySelector('.form-error').textContent=error.message;}
 finally{busy=false;}
}
const sidebarBreakpoint=typeof matchMedia==='function'?matchMedia('(max-width: 860px)'):null;
const sidebarSeen=new Map();
function sidebarAdditions(){
 const partner=person==='puppy'?'jammy':'puppy';
 const events=visibleEvents().filter(event=>event.by===partner);
 const worksWithEvents=new Set(events.map(event=>event.workId));
 return [
  ...events.map(event=>[event.kind==='other'?'daily':event.kind,'event:'+event.id]),
  ...state.works.filter(work=>!work.deleted&&work.by===partner&&!worksWithEvents.has(work.id)).map(work=>[work.kind,'work:'+work.id]),
  ...(state.dayNotes||[]).filter(note=>note.person===partner).map(note=>['schedule','note:'+note.date]),
  ...state.demands.filter(demand=>demand.owner===partner).map(demand=>['punishment','demand:'+demand.id])
 ];
}
function updateSidebarUnread(readSection){
 if(!person||!document.querySelector('.sidebar-nav')?.classList)return;
 const additions=sidebarAdditions();
 const key='cinema.sidebarSeen.'+person;
 let seen=sidebarSeen.get(person);
 let changed=false;
 if(!seen){
  let stored=null;
  try{stored=JSON.parse(localStorage.getItem(key));}catch{}
  seen=new Set(Array.isArray(stored)?stored:additions.map(([,id])=>id));
  sidebarSeen.set(person,seen);
  changed=true;
 }
 const counts=new Map();
 for(const [section,id] of additions){
  if(seen.has(id))continue;
  if(section===readSection){seen.add(id);changed=true;}
  else counts.set(section,(counts.get(section)||0)+1);
 }
 if(changed)try{localStorage.setItem(key,JSON.stringify([...seen]));}catch{}
 for(const button of document.querySelectorAll('.sidebar-link')){
  const count=counts.get(button.dataset.page)||0;
  let badge=button.querySelector('.sidebar-unread');
  if(count&&!badge){
   badge=document.createElement('small');
   badge.className='sidebar-unread';
   badge.setAttribute('aria-hidden','true');
   button.append(badge);
  }
  if(badge){badge.textContent=count>99?'99+':String(count);badge.hidden=!count;}
  button.setAttribute('aria-label',button.title+(count?'，'+count+' 条未读':''));
 }
}
function sidebarSearch(query){
 const normalized=query.trim().toLocaleLowerCase();
 if(!normalized)return [];
 const matches=value=>String(value||'').toLocaleLowerCase().includes(normalized);
 return state.works.filter(work=>!work.deleted&&[work.title,work.en].some(matches))
  .sort((a,b)=>Number(b.title.toLocaleLowerCase().startsWith(normalized))-Number(a.title.toLocaleLowerCase().startsWith(normalized))||a.title.localeCompare(b.title,'zh-CN')).slice(0,8);
}
function paintSidebarSearch(){
 const input=$('#sidebar-search'),results=$('#sidebar-results');
 if(!input||!results)return;
 results.hidden=!input.value.trim();
 results.innerHTML=results.hidden?'':sidebarSearch(input.value).map(work=>`<div class="sidebar-result">
  <button type="button" data-sidebar-jump="${esc(work.id)}"><span>${esc(work.title)}</span><small>${esc(labels[work.kind])}</small></button>
  <button type="button" data-sidebar-edit="${esc(work.id)}" aria-label="编辑 ${esc(work.title)}" title="编辑详情">${visualIcon('edit')}</button></div>`).join('')||'<p class="sidebar-no-results">没有找到作品</p>';
}
function setSidebarTools(open){
 const tools=$('#sidebar-tools');
 tools.classList.toggle('is-open',open);
 tools.inert=sidebarBreakpoint?.matches===true&&!open;
 $('#sidebar-more').setAttribute('aria-expanded',String(open));
}
function setSidebar(open){
 document.body.classList.toggle('sidebar-compact',!open);
 $('#sidebar-collapse').setAttribute('aria-expanded',String(open));
 $('#sidebar-collapse').setAttribute('aria-label',open?'收起导航':'展开导航');
 try{localStorage.setItem('cinema.sidebarCompact',String(!open));}catch{}
}
function syncSidebarLayout(){
 const sidebar=$('#sidebar');
 if(!sidebar?.classList)return;
 setSidebarTools(false);
 if(sidebarBreakpoint?.matches)return;
 let compact=false;
 try{compact=localStorage.getItem('cinema.sidebarCompact')==='true';}catch{}
 setSidebar(sidebarBreakpoint?.matches?false:!compact);
}
let sidebarDestinationObserver;
let sidebarDestinationAnimation;
function highlightSidebarDestination(){
 sidebarDestinationObserver?.disconnect();
 sidebarDestinationAnimation?.cancel();
 const panel=$('#schedule-plans .composer-panel');
 if(!panel?.animate||reducedMotion())return;
 const pulse=()=>{
  sidebarDestinationObserver?.disconnect();
  if(!panel.isConnected)return;
  sidebarDestinationAnimation=panel.animate([
   {outline:'2px solid #7796bf00',outlineOffset:'0px'},
   {outline:'2px solid #7796bfc9',outlineOffset:'3px',offset:.28},
   {outline:'2px solid #7796bf00',outlineOffset:'7px'}
  ],{duration:720,easing:'ease-out'});
 };
 if(typeof IntersectionObserver==='function'){
  sidebarDestinationObserver=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting))pulse();
  },{rootMargin:'-12% 0px -18% 0px',threshold:.35});
  sidebarDestinationObserver.observe(panel);
 }else pulse();
}
function dismissSidebarTools(focus=false){
 const more=$('#sidebar-more');
 if(!sidebarBreakpoint?.matches||more?.getAttribute('aria-expanded')!=='true')return;
 setSidebarTools(false);
 if(focus)more.focus({preventScroll:true});
}
if(sidebarBreakpoint){
 syncSidebarLayout();
 sidebarBreakpoint.addEventListener('change',syncSidebarLayout);
 const sidebar=$('#sidebar');
 if(sidebar && typeof ResizeObserver==='function'){
  new ResizeObserver(()=>{
   if(!sidebarBreakpoint.matches)resizeScheduleAxis();
  }).observe(sidebar);
 }
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||event.defaultPrevented||$('#account-menu')?.open||$('#modal')?.open)return;
  dismissSidebarTools(true);
 });
}
function navigation(){
 document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page.split('/')[0]));
 const views=$('.sidebar-views');
 if(views?.classList)views.hidden=!page.startsWith('movie');
 for(const button of document.querySelectorAll('.sidebar-nav [data-page]')){
  const current=button.dataset.page===page;
  button.classList.toggle('active',current||(button.classList.contains('sidebar-link')&&page.startsWith(button.dataset.page+'/')));
  if(current)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
 }
 const sidebarNav=$('.sidebar-nav');
 const index=[...document.querySelectorAll('.sidebar-nav .sidebar-link')].findIndex(button=>button.dataset.page===page.split('/')[0]);
 if(index>=0)sidebarNav.style.setProperty('--sidebar-selection',String(index));
 for(const button of document.querySelectorAll('[data-sidebar-icon]')){
  if(!button.querySelector('svg'))button.insertAdjacentHTML('afterbegin',button.matches('.sidebar-link')?categoryArtwork(button.dataset.page):visualIcon(button.dataset.sidebarIcon));
 }
 const identity=$('#identity'),account=$('#account-menu');
 if(account?.dataset.person!==person||account?.dataset.avatar!==String(state.avatars?.[person]||0)){
  identity.innerHTML=`<details id="account-menu" class="account-menu" data-avatar="${state.avatars?.[person]||0}" data-person="${esc(person)}"><summary id="account-settings" class="account-button" aria-label="${esc(person)} 的账户设置">${accountAvatar(person)}<span>${esc(person)}</span><span class="account-chevron" aria-hidden="true"></span></summary><div class="account-dropdown"><div class="game-image-upload avatar-upload"><label class="game-image-action">${accountAvatar(person)}<span>头像<small>拖入或粘贴</small></span><input id="avatar-file" aria-label="上传头像" type="file" accept="image/jpeg,image/png,image/webp"></label><span role="status"></span></div>${preview?'<button type="button" id="switch-person">切换身份</button>':'<button type="button" id="logout" class="account-logout"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M10 5H5v14h5m-1-7h10m-4-4 4 4-4 4"/></svg><span>退出登录</span></button>'}</div></details>`;
 }
 $('#preview').innerHTML=preview?'<div class="preview-strip"><span>本地预览身份 · 数据已保存到本机共享数据库</span><span>正式上线须设置 puppy / jammy 密码</span></div>':'';
}
function closeAccountMenu(){
 const account=$('#account-menu');
 if(account?.open)account.open=false;
}
document.addEventListener('click',event=>{
 if(!event.target.closest('#account-menu'))closeAccountMenu();
});
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||event.defaultPrevented||!$('#account-menu')?.open)return;
 closeAccountMenu();
 $('#account-settings')?.focus();
});
let gameFilterId='';
function go(next,workSearch='',gameId=''){
 gameFilterId=next==='game'?gameId:'';
 const previousPage=page;
 if(page==='daily'&&next!=='daily')selectedDetailId=null;
 const library=page.split('/')[0];
 const sameMovie=next!==page&&['movie','game'].includes(library)&&next.split('/')[0]===library;
 if(sameMovie&&page===library){
  movieListScroll=[$('.movie-panel .table-wrap')?.scrollTop||0,$('.movie-panel .table-wrap')?.scrollLeft||0];
 }
 cancelPlanDrag();cancelAxisPan();clearNativeAxisScroll();LifeComposer.leave();stopAxisMotion();stopZoomMotion();hideEventHover(true);
 if(next!==page)hallDetailsOpen=false;
 if(next!=='schedule')shownNotes.clear();
 if(!sameMovie){libraryRefinementsOpen=false;libraryManagementOpen=false;showColumns=false;libraryFilter='all';librarySearch='';libraryYear='all';libraryGenre='all';libraryType='';libraryScore='all';selectMode=false;selected.clear();showTrash=false;movieListScroll=[0,0];}
 page=next;history.replaceState(null,'','#'+next);
 if(workSearch){librarySearch=workSearch;libraryFilter='all';libraryYear='all';libraryGenre='all';libraryType='';libraryScore='all';showTrash=false;selectMode=false;selected.clear();}
 updateSidebarUnread(next.split('/')[0]);
 if(sameMovie){
   const order=['movie','movie/board','movie/posters'];
  return switchMoviePanel(Math.sign(order.indexOf(next)-order.indexOf(previousPage)));
 }
 render();
 if(previousPage===page)return;
 const main=$('#main');
 if(page==='stats'&&!reducedMotion()){
  main.querySelectorAll?.('.stats-bars .bar i').forEach((bar,i)=>{
   bar.animate?.([{scale:'1 0'},{scale:'1 1'}],{duration:410,delay:40+i*19,easing:creationEase,fill:'backwards'});
  });
 }
 if(sidebarBreakpoint?.matches&&previousPage.split('/')[0]!==page.split('/')[0]){
  main.getAnimations?.().filter(animation=>animation.id==='mobile-page-switch').forEach(animation=>animation.cancel());
  if(!reducedMotion()&&!entranceAnimations.length){
   const animation=main.animate?.([{opacity:.4},{opacity:1}],{duration:220,easing:'cubic-bezier(.2,0,0,1)'});
   if(animation)animation.id='mobile-page-switch';
  }
 }else if(page!=='schedule')revealItems(main,':scope > :not(script)');
}
function switchMoviePanel(direction){
 const panel=$('#movie-panel'),leaving=panel?.firstElementChild;
 const animate=!reducedMotion()&&leaving?.animate;
 const previous=panel?.querySelector?.('.movie-panel-leaving');
 const frame=node=>{
  const style=getComputedStyle(node);
  return {opacity:style.opacity,transform:style.transform};
 };
 const startHeight=animate?panel.offsetHeight:0;
 panel?.getAnimations?.().filter(a=>a.id==='view-height').forEach(a=>a.cancel());
 const fromExit=animate?frame(leaving):null;
 const fromEnter=animate&&previous?frame(previous):{opacity:0,transform:`translateX(${direction*10}px)`};
 const listTop=leaving?.scrollTop,table=leaving?.querySelector('.table-wrap'),tableLeft=table?.scrollLeft,tableTop=table?.scrollTop;
 previous?.remove();
 render();
 const entering=panel?.firstElementChild;
 if(!animate||!entering||entering===leaving)return;
 const endHeight=panel.offsetHeight;
 if(startHeight!==endHeight){
  panel.animate([{height:startHeight+'px'},{height:endHeight+'px'}],
   {id:'view-height',duration:350,easing:creationEase});
 }
 leaving.getAnimations().forEach(animation=>animation.cancel());
 leaving.classList.add('movie-panel-leaving');
 leaving.inert=true;
 leaving.setAttribute('aria-hidden','true');
 leaving.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
 panel.append(leaving);
 leaving.scrollTop=listTop;
 if(table){table.scrollLeft=tableLeft;table.scrollTop=tableTop;}
 const timing={duration:265,easing:creationEase,delay:45,fill:'backwards'};
 leaving.animate([fromExit,{opacity:0,transform:`translateX(${-direction*10}px)`}],{duration:125,easing:'ease-out'})
  .finished.then(()=>leaving.remove(),()=>leaving.remove());
 entering.animate([fromEnter,{opacity:1,transform:'none'}],timing);
 revealItems(entering,'tbody tr, .movie-status-column, .movie-poster-gallery > .movie-poster-card');
}
const categoryIcons={schedule:'calendar',movie:'clapper',daily:'journal',other:'journal',book:'book',game:'game',punishment:'clown',stats:'chart'};
function categoryArtwork(kind){
 if(kind==='punishment'&&window.CinemaPixel)return visualIcon('gift');
 return visualIcon(categoryIcons[kind]||categoryIcons.other);
}
function heading(kind,title,action=''){return `<div class="page-heading"><div><h1><span class="symbol" aria-hidden="true">${categoryArtwork(kind)}</span>${title}</h1></div>${action}</div>`;}
let eventViewState=null,eventViewCache=[];
function isSeries(type){
 return ['剧集','纪录片','动漫','综艺'].includes(normalizeFilmFormat(type));
}
function nextEpisode(workId){
 let highest=0;
 for(const event of state.events){
  if(workId&&event.workId===workId&&!event.deleted&&event.state==='done'&&event.episode)highest=Math.max(highest,event.episode);
 }
 return highest===9999?'':highest+1;
}
function episodeText(e){return e.episode?' · 第'+e.episode+'集':'';}
function episodeField(value,disabled=false,editable=false){
 return `<label class="episode-field">第 <input name="episode" ${editable?'':'readonly'} aria-description="滚轮或上下滑动调整集数" type="number" ${disabled?'disabled':''} inputmode="numeric" min="1" max="9999" step="1" aria-label="集数" placeholder="—" value="${esc(value)}"> 集</label>`;
}
function stepEpisode(input,steps){
 if(!steps||input.disabled)return;
 const previous=Number(input.value);
 const next=Math.max(0,Math.min(9999,previous+steps));
 if(next===previous)return;
 input.value=next||'';
 input.dispatchEvent(new Event('input',{bubbles:true}));
 if(!reducedMotion()&&input.animate){
  const distance=Math.sign(steps)*15;
  const slot=input.parentElement;
  slot.querySelector('.episode-out')?.remove();
  if(previous){
   const old=document.createElement('span');
   old.className='episode-out';
   old.setAttribute('aria-hidden','true');
   old.textContent=previous;
   slot.append(old);
   const leave=old.animate([{translate:'0 0',opacity:1},{translate:'0 '+(-distance)+'px',opacity:0,filter:'blur(2px)'}],{duration:145,easing:'ease-out'});
   leave.onfinish=leave.oncancel=()=>old.remove();
  }
  input.getAnimations().filter(a=>a.id==='episode-roll').forEach(a=>a.cancel());
  input.animate([{transform:'translateY('+distance+'px)',opacity:0,filter:'blur(2px)'},{transform:'translateY(0)',opacity:1}],
   {id:'episode-roll',duration:305,easing:'cubic-bezier(.22,1,.36,1)'});
 }
}
const episodeWheels=new WeakMap();
document.addEventListener('wheel',event=>{
 const input=event.target.closest('.episode-field')?.querySelector('input');
 if(!input||input.disabled||event.ctrlKey||!event.deltaY)return;
 event.preventDefault();
 const wheel=episodeWheels.get(input)||{delta:0,time:0};
 if(event.timeStamp-wheel.time>160||wheel.delta*event.deltaY<0)wheel.delta=0;
 wheel.time=event.timeStamp;
 wheel.delta+=event.deltaMode?Math.sign(event.deltaY)*48:event.deltaY;
 if(Math.abs(wheel.delta)>=40){
  stepEpisode(input,Math.sign(wheel.delta));
  wheel.delta=0;
 }
 episodeWheels.set(input,wheel);
},{passive:false});
const episodeTouches=new Map();
document.addEventListener('pointerdown',event=>{
 if(event.pointerType==='mouse')return;
 const input=event.target.closest('.episode-field')?.querySelector('input');
 if(!input||input.disabled)return;
 input.setPointerCapture(event.pointerId);
 episodeTouches.set(event.pointerId,{input,y:event.clientY});
});
document.addEventListener('pointermove',event=>{
 const touch=episodeTouches.get(event.pointerId);
 if(!touch)return;
 const steps=Math.trunc((touch.y-event.clientY)/26);
 touch.y-=steps*26;
 stepEpisode(touch.input,steps);
});
for(const name of ['pointerup','pointercancel','lostpointercapture']){
 document.addEventListener(name,event=>episodeTouches.delete(event.pointerId));
}
document.addEventListener('keydown',event=>{
 if(!event.target.matches?.('.episode-field input'))return;
 const steps={ArrowUp:1,ArrowDown:-1,PageUp:10,PageDown:-10}[event.key];
 if(steps){event.preventDefault();stepEpisode(event.target,steps);}
});
function filmFormatChoices(selected='电影'){
 return `<div class="film-formats" role="radiogroup" aria-label="影视形式"><div>${FILM_FORMATS.map(format=>`<label><input type="radio" name="type" value="${format}" ${format===selected?'checked':''}><span>${format}</span></label>`).join('')}</div></div>`;
}
function enableFilmFormatDrag(strip){
 if(!strip?.setPointerCapture)return;
 let drag=null;
 strip.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='mouse'||event.button!==0||strip.scrollWidth<=strip.clientWidth)return;
  drag={id:event.pointerId,x:event.clientX,left:strip.scrollLeft,active:false};
 });
 strip.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId||!(event.buttons&1))return;
  const delta=event.clientX-drag.x;
  if(!drag.active){
   if(Math.abs(delta)<5)return;
   strip.setPointerCapture(drag.id);
   drag.active=true;
  }
  strip.scrollLeft=drag.left-delta;
 });
 const stop=event=>{if(drag?.id===event.pointerId)drag=null;};
 for(const type of ['pointerup','pointercancel','lostpointercapture'])strip.addEventListener(type,stop);
 strip.addEventListener('pointerleave',event=>{if(!drag?.active)stop(event);});
}
function relatedMovies(text){
 const clean=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
 const query=clean(text);
 if(!query)return [];
 function rank(name){
  const title=clean(name);
  if(title===query)return 0;
  if(title.startsWith(query))return 1;
  if(title.includes(query))return 2;
  let pos=0;
  for(const ch of query){
   pos=title.indexOf(ch,pos);
   if(pos<0)return Infinity;
   pos++;
  }
  return 3;
 }
 return state.works.filter(w=>!w.deleted&&w.kind==='movie')
  .map(work=>({work,score:Math.min(rank(work.title),rank(work.en))}))
  .filter(item=>Number.isFinite(item.score)).sort((a,b)=>a.score-b.score).slice(0,5).map(item=>item.work);
}
function fitMovieTitle(input,compact){
 const row=input?.closest?.('.movie-title-row');
 if(!row)return;
 if(!compact||!input.value.trim()){
  row.classList.remove('is-fitted');
  return;
 }
 const style=getComputedStyle(input);
 const measure=document.createElement('canvas').getContext('2d');
 measure.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
 const letters=measure.measureText(input.value).width+(parseFloat(style.letterSpacing)||0)*input.value.length;
 const width=Math.ceil(letters+parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+18);
 row.style.setProperty('--title-fit',Math.max(120,width)+'px');
 row.classList.add('is-fitted');
}
document.addEventListener('focusin',event=>{
 if(event.target.id==='new-work-title')fitMovieTitle(event.target,false);
});
document.addEventListener('focusout',event=>{
 if(event.target.id==='new-work-title')fitMovieTitle(event.target,true);
 const list=event.target.form?.querySelector?.('.movie-suggestions');
 if(list&&!list.contains(event.relatedTarget))list.hidden=true;
});
document.addEventListener('pointerdown',event=>{
 if(event.target.closest('.movie-suggestions button'))event.preventDefault();
});
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 const list=event.target.form?.querySelector?.('.movie-suggestions');
 if(!list||list.hidden)return;
 event.preventDefault();
 list.hidden=true;
 event.target.form.elements.workTitle.focus();
});
function showMovieSuggestions(input){
 const list=input.form?.querySelector('.movie-suggestions');
 if(!list)return;
 const works=relatedMovies(input.value);
 const quick=!!input.form.querySelector('#quick-episode');
 list.innerHTML=works.map(w=>`<button type="button" ${quick?'data-match-movie="'+esc(w.id)+'"':'data-composer="work" data-value="'+esc(w.id)+'"'}><strong>${esc(w.title)}</strong><small>${esc([w.year,w.type].filter(Boolean).join(' · '))}</small></button>`).join('');
 list.hidden=!works.length||(quick&&works.length===1&&works[0].id===input.form.elements.workId.value);
}
function matchQuickMovie(form,selected){
 const {workId,workTitle,type,year}=form.elements;
 const matches=state.works.filter(w=>w.kind==='movie'&&!w.deleted&&w.title===workTitle.value.trim()&&(!year.value||w.year===Number(year.value)));
 const work=selected||(matches.length===1?matches[0]:null);
 const id=work?.id||'';
 if(id===workId.value)return;
 if(!workId.value)workId.dataset.previousType=type.value;
 workId.value=id;
 type.value=work?normalizeFilmFormat(work.type):workId.dataset.previousType||'电影';
 updateQuickEpisode();
}
function customDateLabel(date){
 return date&&![-1,0,1].some(n=>shift(today(),n)===date)?date:'';
}
function calendarButton(date){
 return `<button type="button" class="quick-calendar" aria-label="选择日期" title="选择日期" aria-controls="quick-date" aria-expanded="false">${visualIcon('calendar')}<span>${esc(customDateLabel(date))}</span></button>`;
}
function toggleCalendar(button,open){
 const input=button.form.elements.date;
 input.hidden=!open;
 button.setAttribute('aria-expanded',String(open));
 button.querySelector('span').textContent=open?'':customDateLabel(input.value);
 if(open){
  input.focus();
  try{input.showPicker?.();}catch{/* Native date entry remains available. */}
 }
}
function recordTiming(date,status='',intent=null,dateName='date'){
 const center=date||today(),dateAttrs=dateName?`name="${dateName}"`:'';
 const calendarIcon=visualIcon('calendar');
 return `<div class="record-timing">
  <div class="record-dates" role="group" aria-label="日期" data-date-center="${center}">
   ${intent===null?'':`<button type="button" data-record-choice="unsure" aria-pressed="${!date&&intent!=='future'}">暂不确定</button>`}
   <button type="button" data-record-date="${center}" aria-label="${center}" aria-pressed="${Boolean(date)}"><span class="record-date-label">${center}</span><span class="record-date-out" aria-hidden="true"></span></button>
   ${intent===null?`<button type="button" data-record-calendar aria-label="打开日历" title="打开日历">${calendarIcon}</button>`:`<details class="record-calendar-options"><summary aria-label="日期选项" title="日期选项">${calendarIcon}</summary><div><button type="button" data-record-calendar>选日期</button><button type="button" data-record-choice="future" aria-pressed="${!date&&intent==='future'}">未来</button></div></details>`}
  </div>
  ${status?recordStateChoices(status,dateName?'state':'recordState','data-record-state'):''}
  ${intent===null?'':`<input type="hidden" data-record-intent value="${date?'dated':intent==='future'?'future':'unsure'}">`}
  <input type="date" ${dateAttrs} data-record-date-input aria-label="记录日期" value="${esc(date)}" ${dateName?'required':''}>
 </div>`;
}
function recordStateChoices(status,name,attribute){
 return `<div class="record-states" role="group" aria-label="日程状态">${[['plan','想做'],['done','做了']].map(([value,label])=>`<label><input type="radio" name="${name}" value="${value}" ${attribute} ${value===status?'checked':''}><span>${label}</span></label>`).join('')}</div>`;
}
function paintRecordDates(timing,center,browse=false){
 const strip=timing.querySelector('.record-dates'),date=timing.querySelector('[data-record-date-input]').value;
 const previous=strip.dataset.dateCenter;
 strip.dataset.dateCenter=center;
 const button=strip.querySelector('[data-record-date]'),label=button.querySelector('.record-date-label');
 const intent=timing.querySelector('[data-record-intent]')?.value;
 for(const choice of strip.querySelectorAll('[data-record-choice]')){
  choice.setAttribute('aria-pressed',String(!date&&choice.dataset.recordChoice===intent));
 }
 const next=center;
 button.dataset.recordDate=center;
 button.setAttribute('aria-label',next);
 button.setAttribute('aria-pressed',String(center===date));
 if(next===label.textContent)return;
 const outgoing=button.querySelector('.record-date-out');
 outgoing.textContent=label.textContent;
 label.textContent=next;
 for(const node of [label,outgoing])node.getAnimations?.().forEach(animation=>animation.cancel());
 if(browse&&label.animate&&!reducedMotion()){
  const direction=center>previous?1:-1,options={duration:165,easing:'cubic-bezier(.2,.7,.3,1)'};
  outgoing.animate([{transform:'translateY(0)',opacity:1},{transform:`translateY(${-100*direction}%)`,opacity:0}],options);
  label.animate([{transform:`translateY(${100*direction}%)`,opacity:0},{transform:'translateY(0)',opacity:1}],options);
 }
}
const recordDateWheel=new WeakMap();
const recordDateTouch=new WeakMap();
function recordWheelStep(strip,event){
 const direction=Math.sign(event.deltaY);
 // A wheel notch can report many pixels or several lines. Treat it as one day.
 if(event.deltaMode!==0||Math.abs(event.deltaY)>=80){
  recordDateWheel.set(strip,{at:event.timeStamp,direction,total:0,stepped:true});
  return direction;
 }
 const previous=recordDateWheel.get(strip);
 const continuous=previous&&event.timeStamp-previous.at<110&&previous.direction===direction;
 const total=(continuous?previous.total:0)+Math.abs(event.deltaY);
 const stepped=Boolean(continuous&&previous.stepped);
 const advance=!stepped&&total>=12;
 recordDateWheel.set(strip,{at:event.timeStamp,direction,total,stepped:stepped||advance});
 return advance?direction:0;
}
document.addEventListener('wheel',event=>{
 const strip=event.target.closest('[data-record-date]')?.closest('.record-dates');
 if(!strip||event.ctrlKey||event.metaKey||!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
 event.preventDefault();
 const step=recordWheelStep(strip,event);
 if(step)paintRecordDates(strip.closest('.record-timing'),shift(strip.dataset.dateCenter,step),true);
},{passive:false});
document.addEventListener('touchstart',event=>{
 const strip=event.target.closest('[data-record-date]')?.closest('.record-dates');
 if(strip&&event.touches.length===1)recordDateTouch.set(strip,event.touches[0]);
},{passive:true});
document.addEventListener('touchend',event=>{
 const strip=event.target.closest('.record-dates'),from=strip&&recordDateTouch.get(strip),to=event.changedTouches[0];
 if(!from||!to)return;
 recordDateTouch.delete(strip);
 const delta=from.clientY-to.clientY;
 if(Math.abs(delta)>Math.max(20,Math.abs(from.clientX-to.clientX))){
  if(event.cancelable)event.preventDefault();
  paintRecordDates(strip.closest('.record-timing'),shift(strip.dataset.dateCenter,Math.sign(delta)),true);
 }
},{passive:false});
document.addEventListener('keydown',event=>{
 const button=event.target.closest?.('[data-record-date]');
 if(!button||!['ArrowUp','ArrowDown'].includes(event.key))return;
 event.preventDefault();
 const strip=button.closest('.record-dates');
 paintRecordDates(strip.closest('.record-timing'),shift(strip.dataset.dateCenter,event.key==='ArrowUp'?-1:1),true);
});
function updateRecordTiming(field){
 const timing=field.closest('.record-timing'),input=timing.querySelector('[data-record-date-input]');
 const intent=timing.querySelector('[data-record-intent]'),states=timing.querySelectorAll('[data-record-state]');
 let status=[...states].find(item=>item.checked)?.value;
 if(field===intent){
  if(intent.value==='dated')input.value=timing.querySelector('.record-dates').dataset.dateCenter;
  else input.value='';
 }else if(field===input&&intent)intent.value=input.value?'dated':'unsure';
 if(field.matches('[data-record-state]')&&status==='done'&&!input.value)input.value=today();
 if(intent&&input.value)intent.value='dated';
 const composer=field.form?.hasAttribute('data-composer-form');
 const quick=field.form?.classList.contains('quick-record-form');
 if(status&&(input.value>today()||intent&&!input.value))status='plan';
 for(const item of states)item.checked=item.value===status;
 if(composer||quick){
  if(composer)LifeComposer.updateTiming(input.value,intent?.value,status);
  else{quickDate=input.value;quickState=status;syncQuickReview();}
 }
 paintRecordDates(timing,input.value||timing.querySelector('.record-dates').dataset.dateCenter);
}
function updateQuickEpisode(){
 const slot=$('#quick-episode');
 if(!slot)return;
 const work=state.works.find(w=>w.id===$('#work-select').value);
 const type=work?.type||$('#quick-form').elements?.type?.value;
 const input=slot.querySelector('input');
 const show=isSeries(type);
 if(show){
  const alreadyVisible=!input.disabled;
  input.value=nextEpisode(work?.id);
  if(work&&alreadyVisible&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   input.animate([{transform:'translateY(4px)',opacity:.45},{transform:'translateY(0)',opacity:1}],{duration:320,easing:'ease-out'});
  }
 }
 input.disabled=!show;
 slot.classList.toggle('is-visible',show);
 slot.setAttribute('aria-hidden',String(!show));
}
function visibleEvents(){
 if(eventViewState!==state){const works=new Map(state.works.map(w=>[w.id,w]));eventViewCache=state.events.filter(e=>!e.deleted&&(!e.workId||!works.get(e.workId)?.deleted)).map(e=>({...e,title:(works.get(e.workId)?.title||e.title)+episodeText(e)}));eventViewState=state;}
 return eventViewCache.slice();
}
function eventDateLabel(e){return e.date?e.date.replaceAll('-','.'):e.dateIntent==='future'?'未来':'暂不确定';}
function canDragPlan(e){return e.state==='plan'&&!e.chanceId&&(!e.demandId||state.demands.find(d=>d.id===e.demandId)?.owner===person);}
function render(){stopHallIndexObserver();if(!person)return renderLogin();document.body?.classList.toggle('visual-schedule-page',page==='schedule');navigation();if(page==='schedule')renderSchedule();else if(page==='daily')renderDaily();else if(['movie/posters','movie/board'].includes(page))renderMovieCards();else if(page==='punishment/evidence')renderPosterHall('punishment');else if(['movie','book','game'].includes(page))renderLibrary();else if(page==='punishment')renderPunishments();else renderStats();}
const T=TimelineEngine;
let visualScale=36,visualFocus=null,visualScrollLeft=null,axisShift=0,recyclingAxis=false,planDrag=null,planDragFrame=null,planDropClickUntil=0;
let axisGroups=new Map(),pinnedEventIds=[],selectedDetailId=null;
let axisPaintRange=null;
let nearbyNode=null,densityGhost=null;
function clearAxisProximity(){if(nearbyNode){nearbyNode.style.removeProperty?.('--near');nearbyNode.classList.remove('is-near');nearbyNode=null;}}
function updateAxisProximity(event){
 if(reducedMotion()||axisPan?.moved||!Number.isFinite(event.clientY)||!event.target.closest('.visual-scroll'))return clearAxisProximity();
 let nearest=null,distance=58;
 document.querySelectorAll('.visual-node:not(.axis-ghost .visual-node)').forEach(node=>{const b=node.getBoundingClientRect(),dx=event.clientX-b.left-b.width/2,dy=event.clientY-b.top-b.height/2,d=Math.hypot(dx,dy);if(Math.abs(dy)<28&&d<distance){nearest=node;distance=d;}});
 if(nearest!==nearbyNode)clearAxisProximity();
 if(nearest){nearbyNode=nearest;nearest.style.setProperty('--near',String(1-distance/58));nearest.classList.add('is-near');}
}
function setAxisFlight(speed){
 const scroll=$('.visual-scroll');if(!scroll?.style?.setProperty)return;
 const strength=reducedMotion()?0:Math.min(1,Math.max(0,(Math.abs(speed)-350)/1600));
 scroll.style.setProperty('--flight',strength);scroll.classList.toggle('is-flying',strength>.12);
}
function clearDensityGhost(){if(densityGhost){densityGhost.getAnimations?.().forEach(a=>a.cancel());densityGhost.remove();densityGhost=null;}}
function captureAxisMorph(track){
 clearDensityGhost();if(reducedMotion()||!track.cloneNode)return null;
 const positions=new Map();track.querySelectorAll('[data-day-group]').forEach(node=>{const b=node.getBoundingClientRect();for(const e of axisGroups.get(node.dataset.dayGroup)||[])positions.set(e.id,b.left+b.width/2);});
 const ghost=track.cloneNode(true);ghost.classList.add('axis-ghost');ghost.setAttribute('aria-hidden','true');ghost.inert=true;
 return {ghost,positions};
}
function playAxisMorph(track,morph,delta){
 if(!morph)return;const {ghost,positions}=morph;
 ghost.style.left=delta+'px';track.append(ghost);densityGhost=ghost;
 const fade=ghost.animate([{opacity:.65},{opacity:0}],{duration:240,easing:'ease-out'});
 fade.finished.then(()=>{ghost.remove();if(densityGhost===ghost)densityGhost=null;}).catch(()=>{});
 const viewport=$('.visual-scroll').getBoundingClientRect();
 track.querySelectorAll(':scope > [data-day-group]').forEach(node=>{
  const box=node.getBoundingClientRect();if(box.right<viewport.left||box.left>viewport.right)return;
  const old=(axisGroups.get(node.dataset.dayGroup)||[]).map(e=>positions.get(e.id)).filter(Number.isFinite);
  const origin=old.length?old.reduce((n,x)=>n+x,0)/old.length:box.left+box.width/2,offset=Math.max(-140,Math.min(140,origin-box.left-box.width/2));
  node.animate([{opacity:0,translate:offset+'px 0',scale:'.8'},{opacity:1,translate:'0px 0',scale:'1'}],{duration:360,easing:'cubic-bezier(.16,1,.3,1)'});
 });
}
let scheduleEntranceShown=false,entranceAnimations=[];
function finishScheduleEntrance(){
 const running=entranceAnimations;entranceAnimations=[];
 for(const animation of running){try{animation.finish();animation.cancel();}catch{animation.cancel();}}
}
function animateScheduleEntrance(){
 if(scheduleEntranceShown)return;scheduleEntranceShown=true;
 const scroll=$('.visual-scroll');if(!scroll?.animate||reducedMotion())return;
 const viewport=scroll.getBoundingClientRect(),center=viewport.left+viewport.width/2,easing='cubic-bezier(.22,1,.36,1)';
 function play(node,frames,options){
  const animation=node.animate(frames,{easing,fill:'backwards',...options});entranceAnimations.push(animation);
  animation.finished.then(()=>{animation.cancel();entranceAnimations=entranceAnimations.filter(a=>a!==animation);}).catch(()=>{});
 }
 function sweep(node,delay,duration){
  const box=node.getBoundingClientRect();if(!box.width||box.right<viewport.left||box.left>viewport.right)return;
  const origin=Math.max(0,Math.min(box.width,center-box.left)),left=Math.max(0,viewport.left-box.left),right=Math.max(0,box.right-viewport.right);
  play(node,[{opacity:.15,clipPath:'inset(0 '+(box.width-origin)+'px 0 '+origin+'px)'},{opacity:1,clipPath:'inset(0 '+right+'px 0 '+left+'px)'}],{delay,duration});
 }
 const rail=$('.single-axis');if(rail)sweep(rail,0,520);
 document.querySelectorAll('.axis-date,.visual-node,.node-connector,.today-marker').forEach(node=>{
  const box=node.getBoundingClientRect();if(box.right<viewport.left||box.left>viewport.right)return;
  const distance=Math.min(1,Math.abs(box.left+box.width/2-center)/(viewport.width/2));
  // Keep existing hover transforms and the today marker's centering intact.
  play(node,[{opacity:0,scale:'.94'},{opacity:1,scale:'1'}],{delay:50+distance*110,duration:350});
 });
 document.querySelectorAll('.axis-month').forEach(node=>sweep(node,75,430));
 document.querySelectorAll('.axis-year').forEach(node=>play(node,[{opacity:0},{opacity:1}],{delay:110,duration:340}));
 const panel=$('.event-detail-space');if(panel)play(panel,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{delay:0,duration:460});
}
// Any intentional interaction reveals the complete page immediately.
document.addEventListener('pointerdown',finishScheduleEntrance,{capture:true});
document.addEventListener('wheel',finishScheduleEntrance,{capture:true,passive:true});
document.addEventListener('keydown',finishScheduleEntrance,{capture:true});
function visualIcon(name){
 if(typeof window!=='undefined'&&window.CinemaPixel)return window.CinemaPixel.icon(name);
 const paths={
  sidebar:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  more:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="2.6"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  clapper:'<path d="M3 10h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm0 0L2 6l17.5-4L21 6zM7 5l3 3m3-4.5 3 3"/><path d="m10.5 13.5 3.5 2-3.5 2z" fill="currentColor"/>',
  journal:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 3v18m3-13h6m-6 4h4"/>',
  chart:'<path d="M4 20V10m8 10V4m8 16v-7" stroke-width="3"/>',
  message:'<path d="M6 4h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4 4v-4H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8.5 9h7"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  edit:'<path d="m4 16 11-11 4 4L8 20H4Zm9-9 4 4"/>',
  left:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m10 6 6 6-6 6"/>',
  target:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  calendar:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4m8-4v4M4 10h16"/><circle cx="12" cy="15" r="1"/>',
  trash:'<path d="M4 7h16M9 4h6m-9 3 1 13h10l1-13M10 10v7m4-7v7"/>',
  zoom:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5M7 10h6m-3-3v6"/>',
  film:'<path d="m9 5 10 7-10 7Z"/>',
  book:'<path d="M12 6c-3-3-7-2-9-1v14c3-1 6-2 9 0 3-2 6-1 9 0V5c-3-1-6-2-9 1Zm0 0v13"/>',
  game:'<path d="M8 7h8c3 0 5 9 4 11-1 2-4-2-5-3H9c-1 1-4 5-5 3-1-2 1-11 4-11Z"/><path d="M8 9v5m-2-2h4"/><circle cx="16" cy="10" r="1"/><circle cx="18" cy="13" r="1"/>',
  clown:'<path d="M8 8a7.5 7.5 0 1 0 8 0M8 8l3.2-4.5M12.8 3.5 16 8c-2.5 1-5.5 1-8 0Z"/><path d="M8.8 12.1v.4m6.4-.4v.4M8.8 17a4.5 4.5 0 0 0 6.4 0"/><circle cx="12" cy="2.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="14.5" r="1.55" fill="currentColor" stroke="none"/>',
  other:'<circle cx="12" cy="12" r="7"/><path d="m9 12 2 2 4-4"/>',
  check:'<path d="m5 12 4 4 10-10"/>',
  clock:'<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>'
 };
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[name]||paths.other)+'</svg>';
}
function addButton(label,attributes,variant=''){
 const name=esc(label);
 return `<button type="button" class="add-button${variant?' '+variant:''}" ${attributes} aria-label="${name}" title="${name}">${visualIcon('plus')}</button>`;
}
function workRecordLabel(work){
 const episode=work.kind==='movie'&&isSeries(work.type)?nextEpisode(work.id):null;
 return episode?`记录第${episode}集`:'再记一次';
}
let pinnedDay=null;
let axisPan=null,suppressAxisClickUntil=0,motionFrame=0,zoomFrame=0,zoomTarget=36;
let nativeAxisScroll=null,nativeAxisIdle=null;
const reducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||typeof requestAnimationFrame!=='function';
const clampScale=v=>Math.max(.25,Math.min(160,v));
const axisVisualZoom=v=>Math.max(.78,Math.min(1.7,Math.sqrt(v/36)));
function stopAxisMotion(){if(motionFrame)cancelAnimationFrame(motionFrame);motionFrame=0;setAxisFlight(0);}
function stopZoomMotion(){if(zoomFrame)cancelAnimationFrame(zoomFrame);zoomFrame=0;zoomTarget=visualScale;}
function setAxisScale(value,centerDay,absoluteDay,deferDetail=false){
 const scroll=$('.visual-scroll'),track=$('.visual-track');if(!scroll||!track)return;
 const center=absoluteDay??(T.index(track.dataset.start)+centerDay),width=scroll.clientWidth||1000;
 visualScale=clampScale(value);
 track.dataset.hideTitles=visualScale<36?'true':'false';
const changingDetail=track.dataset.detail!==T.density(visualScale)||(track.dataset.aggregate==='year')!==(visualScale<.65)||(track.dataset.titles==='true')!==(visualScale>=36);
 if(Number(track.dataset.days)&&(Number(track.dataset.days)*visualScale<width*3||Number(track.dataset.days)*visualScale>width*12||((!deferDetail||window.CinemaPixel)&&changingDetail)))rebuildAxisWindow(scroll,track,center,false);
 track.style.setProperty('--time-scale',visualScale+'px');
 track.style.setProperty('--visual-zoom',axisVisualZoom(visualScale));
 if(!deferDetail&&state.dayNotes?.length)paintNotes();
 if(!deferDetail){track.style.setProperty('--title-space',visualScale>=36?'100px':'0px');track.dataset.textSize=visualScale>=80?'large':'normal';}
 scroll.scrollLeft=80+(center-T.index(track.dataset.start))*visualScale-scroll.clientWidth/2;visualScrollLeft=scroll.scrollLeft;
 refreshAxisPaint(scroll,track,center);
 if(densityGhost)densityGhost.style.left=(scroll.scrollLeft-Number(densityGhost.dataset.originScroll))+'px';
 track.dataset.density=visualScale<29?'compact':'normal';
 const slider=$('#visual-density');if(slider)slider.value=visualScale;updateVisualRange();
}
function zoomAxis(value){
 clearDensityGhost();
 clearAxisProximity();
 const scroll=$('.visual-scroll');if(!scroll)return;stopAxisMotion();
 const centerDay=(scroll.scrollLeft+scroll.clientWidth/2-80)/visualScale,absoluteDay=T.index($('.visual-track').dataset.start)+centerDay;
 zoomTarget=clampScale(value);if(zoomFrame)cancelAnimationFrame(zoomFrame);
 if(reducedMotion()){setAxisScale(zoomTarget,centerDay,absoluteDay);zoomFrame=0;return;}
 let velocity=0,last=performance.now();
 function tick(now){const dt=Math.min(.032,(now-last)/1000);last=now;
  velocity+=(190*(zoomTarget-visualScale)-25*velocity)*dt;
  const next=visualScale+velocity*dt;
  if(Math.abs(zoomTarget-next)<.03&&Math.abs(velocity)<.2){setAxisScale(zoomTarget,centerDay,absoluteDay);zoomFrame=0;return;}
  setAxisScale(next,centerDay,absoluteDay,true);zoomFrame=requestAnimationFrame(tick);
 }zoomFrame=requestAnimationFrame(tick);
}
function glideAxis(target,velocity=0){
 const scroll=$('.visual-scroll');if(!scroll)return;stopAxisMotion();hideEventHover();
 const limit=Math.max(0,scroll.scrollWidth-scroll.clientWidth);target=Math.max(0,Math.min(limit,target));
 if(reducedMotion()){scroll.scrollLeft=target;return;}
 let last=performance.now(),lastShift=axisShift;
 function tick(now){target+=axisShift-lastShift;lastShift=axisShift;const dt=Math.min(.032,(now-last)/1000);last=now;
  velocity+=(110*(target-scroll.scrollLeft)-21*velocity)*dt;
  const before=scroll.scrollLeft;scroll.scrollLeft=Math.max(0,Math.min(Math.max(0,scroll.scrollWidth-scroll.clientWidth),before+velocity*dt));
  visualScrollLeft=scroll.scrollLeft;updateVisualRange();recycleAxisIfNeeded();
  if(Math.abs(target-scroll.scrollLeft)<.5&&Math.abs(velocity)<3){scroll.scrollLeft=target;motionFrame=0;return;}
  motionFrame=requestAnimationFrame(tick);
 }motionFrame=requestAnimationFrame(tick);
}
function coastAxis(velocity){
 const scroll=$('.visual-scroll');if(!scroll)return;stopAxisMotion();
 if(reducedMotion())return;
 let last=performance.now(),position=scroll.scrollLeft;
 function tick(now){
  const dt=Math.min(.032,(now-last)/1000);last=now;position=scroll.scrollLeft;
  const decay=Math.exp(-5*dt),limit=Math.max(0,scroll.scrollWidth-scroll.clientWidth);
  position+=velocity*(1-decay)/5;velocity*=decay;setAxisFlight(velocity);
  position=Math.max(0,Math.min(limit,position));scroll.scrollLeft=position;visualScrollLeft=scroll.scrollLeft;
  updateVisualRange();recycleAxisIfNeeded();
  if(Math.abs(velocity)<4||position===0||position===limit){motionFrame=0;setAxisFlight(0);return;}
  motionFrame=requestAnimationFrame(tick);
 }motionFrame=requestAnimationFrame(tick);
}
function centerAxisMonth(month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return;
 const next=shift(month+'-01',32).slice(0,7)+'-01',lastDay=Number(shift(next,-1).slice(8));
 centerAxisDate(month+'-'+String(Math.ceil(lastDay/2)).padStart(2,'0'));
}
function centerAxisDate(date){
 stopZoomMotion();
 const track=$('.visual-track'),scroll=$('.visual-scroll');if(!track||!scroll)return;
 const day=Math.round((new Date(date+'T12:00:00')-new Date(track.dataset.start+'T12:00:00'))/86400000);
 if(day<0||day>Number(track.dataset.days)){visualFocus=date;visualScrollLeft=null;renderSchedule(true);return;}
 glideAxis(80+(day+.5)*visualScale-scroll.clientWidth/2);
}
function eventArtwork(event){return categoryArtwork(event.kind);}
function visualCenterDate(){const scroll=$('.visual-scroll'),track=$('.visual-track');return scroll&&track?.dataset.start?shift(track.dataset.start,Math.round((scroll.scrollLeft+scroll.clientWidth/2-80)/visualScale-.5)):visualFocus||today();}
const mobileAxisLayout=window.matchMedia?.('(max-width:600px)');
mobileAxisLayout?.addEventListener?.('change',()=>{
 if(page!=='schedule')return;
 closeAxisChat(false,true);
 paintNotes();
});
function updateVisualRange(){
 const scroll=$('.visual-scroll'),track=$('.visual-track'),label=$('#visual-range');
 if(!scroll||!track?.dataset.start)return;
 if(!label)return;
 const first=shift(track.dataset.start,Math.max(0,Math.ceil((scroll.scrollLeft-80)/visualScale-.5))),last=shift(track.dataset.start,Math.floor((scroll.scrollLeft+scroll.clientWidth-80)/visualScale-.5));
 const includeYear=first.slice(0,4)!==last.slice(0,4)||visualScale<8;
 label.textContent=(includeYear?first:first.slice(5)).replaceAll('-','.')+' — '+(includeYear?last:last.slice(5)).replaceAll('-','.');
}
// Only a user changing the lower pane should trigger this, never a data refresh.
let schedulePaneMotion;
function revealSchedulePane(panel){
 schedulePaneMotion?.cancel();
 schedulePaneMotion=null;
 if(!panel?.animate||panel.hidden||planDrag||reducedMotion())return;
 // Keep plan and heading coordinates fixed for drag and scroll measurements.
 const motion=panel.animate([{opacity:.48},{opacity:1}],{duration:190,easing:'cubic-bezier(.22,.75,.22,1)'});
 schedulePaneMotion=motion;
 motion.onfinish=()=>{if(schedulePaneMotion===motion)schedulePaneMotion=null;};
}
function returnToSchedulePlans(){
 const returning=!!pinnedDay;
 hideEventHover(true);
 if(returning)revealSchedulePane($('#schedule-plans'));
}
function hideEventHover(force=false,preservePlans=false){
 if(!force)return;
 const wasPinned=!!pinnedDay;
 if(!wasPinned&&selectedDetailId)setActivityOpen(selectedDetailId,false);
 pinnedDay=null;pinnedEventIds=[];selectedDetailId=null;
 syncDaySelection();
 const row=$('#event-detail-row'),plans=$('#schedule-plans');
 if(row){row.hidden=true;if(wasPinned)row.innerHTML='';}
 if(plans&&!preservePlans&&!planDrag){
  plans.hidden=false;
  if(wasPinned&&!LifeComposer.isOpen())renderSchedulePlans();
 }
}
function syncDaySelection(){
 document.querySelectorAll('[data-day-group]').forEach(el=>{
  const selected=el.dataset.dayGroup===pinnedDay;
  el.classList.toggle('is-pinned',selected);
  el.setAttribute('aria-pressed',String(selected));
 });
}
function pinDay(date){
 if(planDrag||axisPan?.moved||LifeComposer.getDraft()?.saving)return;
 const events=eventsForAxisNode(date).sort((a,b)=>a.date.localeCompare(b.date));
 if(!events.length)return;
 if(LifeComposer.isOpen())LifeComposer.leave();
 pinnedEventIds=events.map(e=>e.id);
 pinnedDay=date;
 syncDaySelection();
 selectedDetailId=null;showEventDetail();
 revealSchedulePane($('#event-detail-row'));
}
function toggleDayPin(date){
 if(pinnedDay===date)return returnToSchedulePlans();
 pinDay(date);
 if(pinnedDay!==date)return;
 const heading=$('#event-detail-row')?.querySelector?.('.pinned-heading');
 const rect=heading?.getBoundingClientRect?.();
 if(rect&&rect.bottom+76>window.innerHeight){
  heading.parentElement.querySelector('.activity-entry')?.scrollIntoView({behavior:reducedMotion()?'auto':'smooth',block:'nearest'});
 }
}
function renderSchedulePlans(){
 if(page!=='schedule')return;const panel=$('#schedule-plans');if(!panel)return;
 if(LifeComposer.isOpen()){LifeComposer.render(panel);return;}
 const plans=visibleEvents().filter(e=>e.state==='plan').sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 const done=visibleEvents().filter(e=>e.date===today()&&e.state==='done');
 panel.hidden=false;
 const list=
 (plans.length?'<div class="schedule-plan-list">'+plans.map(e=>'<article class="schedule-plan" data-plan-id="'+e.id+'">'+(canDragPlan(e)?'<button type="button" class="plan-drag-handle" data-plan-drag="'+e.id+'" aria-label="拖到时间轴为'+esc(e.title)+'选择日期" title="拖到时间轴">⠿</button>':'')+'<button class="plan-main" data-event="'+e.id+'"><span class="plan-glyph" style="color:'+colors[e.kind]+'">'+eventArtwork(e)+'</span><span class="plan-title">'+esc(e.title)+'<small>'+eventDateLabel(e)+'</small></span></button>'+(canDragPlan(e)?'<button class="plan-date-edit" data-plan-date="'+e.id+'" aria-label="选择日期" title="选择日期">'+visualIcon('calendar')+'</button>':'')+(!e.demandId?'<button class="plan-done" data-mark-done="'+e.id+'" aria-label="标记'+esc(e.title)+'做了" title="做了">'+visualIcon('check')+'</button>':'')+'</article>').join('')+'</div>':'<p class="plans-empty">暂时没有计划</p>');
 if(window.CinemaPixel){panel.innerHTML=LifeComposer.tabsHTML(plans.length)+list;return;}
 panel.innerHTML=`<div class="schedule-dashboard">
  <div class="dashboard-bar"><h2>想做的事 <small>${plans.length}</small></h2>${addButton('新增日程','data-composer="create"','dark-button')}</div>
  <section class="dashboard-plans" aria-label="想做的事">${list}</section>
  <section class="dashboard-today"><h2>今天已做 <small>${done.length}</small></h2>
   <div class="activity-overview">${done.map(e=>activitySummary(e,false)).join('')||'<p class="plans-empty">今天还没有完成的活动</p>'}</div>
  </section>
 </div>`;
 if(selectedDetailId){
  const restore=selectedDetailId;selectedDetailId=null;
  if(done.some(e=>e.id===restore))selectDayRecord(restore);
 }

}
function movieRatingBar(review,p,editable){
 const score=!review?.hidden&&review?.score!=null?Number(review.score):null,percent=score===null?0:score*10;
 return '<div class="movie-rating '+p+'" data-empty="'+(score===null)+'" style="--rating-fraction:'+percent/100+';--rating-percent:'+percent+'%"><div class="rating-value"><output>'+ (score===null?'':score.toFixed(1))+'</output>'+(editable?'<button type="button" data-clear-rating aria-label="清空评分" '+(score===null?'hidden':'')+'>×</button>':'')+'</div>'+
 (editable?'<input name="score" type="hidden" value="'+(score??'')+'"><div class="rating-control"><input class="rating-range" data-rating-range aria-label="'+p+' 分数" type="range" min="0" max="10" step="0.1" value="'+(score??0)+'" aria-valuetext="'+(score===null?'尚未填写':score.toFixed(1))+'"><span class="rating-visual-thumb" aria-hidden="true"></span></div>':'<div class="rating-static" role="progressbar" aria-label="'+p+' 分数" aria-valuemin="0" aria-valuemax="10" '+(score!==null?'aria-valuenow="'+score+'"':'')+' aria-valuetext="'+(review?.hidden?'待揭晓':score===null?'尚未填写':score.toFixed(1))+'"></div>')+'</div>';
}
function updateMovieRating(range){
 const rating=range.closest('.movie-rating'),score=Math.max(0,Math.min(10,Math.round(Number(range.value)*10)/10));
 setRatingTarget(rating,score*10);if(rating.dataset)rating.dataset.empty='false';rating.querySelector('[name=score]').value=score;
 rating.querySelector('output').textContent=score.toFixed(1);range.setAttribute('aria-valuetext',score.toFixed(1));rating.querySelector('[data-clear-rating]').hidden=false;
}
const ratingMotions=new Map();
function paintRating(rating,percent){
 const bounded=Math.max(0,Math.min(100,percent));
 rating.style.setProperty('--rating-fraction',bounded/100);rating.style.setProperty('--rating-percent',bounded+'%');
}
function stopRatingMotion(rating){const motion=ratingMotions.get(rating);if(motion){cancelAnimationFrame(motion.frame);ratingMotions.delete(rating);}}
function setRatingTarget(rating,percent){
 const target=Math.max(0,Math.min(100,percent));
 if(reducedMotion()){stopRatingMotion(rating);paintRating(rating,target);return;}
 let motion=ratingMotions.get(rating);if(motion){motion.target=target;return;}
 const start=parseFloat(rating.style.getPropertyValue?.('--rating-percent'))||0;
 motion={position:start,target,velocity:0,last:performance.now(),frame:0};ratingMotions.set(rating,motion);
 function tick(now){
  if(rating.isConnected===false){ratingMotions.delete(rating);return;}
  if(reducedMotion()){paintRating(rating,motion.target);ratingMotions.delete(rating);return;}
  const dt=Math.max(.001,Math.min(.032,(now-motion.last)/1000));motion.last=now;
  motion.velocity+=(400*(motion.target-motion.position)-32*motion.velocity)*dt;
  motion.position+=motion.velocity*dt;paintRating(rating,motion.position);
  if(Math.abs(motion.target-motion.position)<.025&&Math.abs(motion.velocity)<.15){paintRating(rating,motion.target);ratingMotions.delete(rating);return;}
  motion.frame=requestAnimationFrame(tick);
 }motion.frame=requestAnimationFrame(tick);
}
function clearMovieRating(rating){
 stopRatingMotion(rating);paintRating(rating,0);if(rating.dataset)rating.dataset.empty='true';
 rating.querySelector('[name=score]').value='';const range=rating.querySelector('[data-rating-range]');range.value=0;range.setAttribute('aria-valuetext','尚未填写');
 rating.querySelector('output').textContent='';rating.querySelector('[data-clear-rating]').hidden=true;
}
function posterGallery(work){
 const photos=new Map();
 for(const owner of ['puppy','jammy']){
  for(const photo of [...(work.posterHistory?.[owner]||[]),work.posters?.[owner]]){
   if(photo?.url&&(!photos.has(photo.url)||owner===person))photos.set(photo.url,{photo,owner});
  }
 }
 return photos;
}
function personPoster(work,_viewer=person,episode=work.episode){
 const choices=work.sharedCovers||{...work.episodePosters?.jammy,...work.episodePosters?.puppy};
 const url=(episode&&choices[episode])||choices.default;
 return (url&&posterGallery(work).get(url)?.photo)||work.posters?.puppy||work.posters?.jammy||null;
}
function syncPosterCovers(work){
 if(page==='movie/posters')$('.film-viewer')?.refreshWork?.(work);
 for(const control of document.querySelectorAll('[data-poster-picker],.movie-poster-card')){
  if((control.dataset.posterPicker||control.dataset.work)!==work.id)continue;
  const episode=control.dataset.posterEpisode;
  const cover=control.querySelector('.movie-poster-cover');
  const image=personPoster(work,person,episode);
  if(cover){
   const img=cover.querySelector('img');
   if(!image?.url)img?.remove();
   else if(img)img.src=image.url;
   else cover.insertAdjacentHTML('beforeend','<img src="'+esc(image.url)+'" alt="" referrerpolicy="no-referrer">');
  }else if(control.classList.contains('poster-picker-button')){
   control.innerHTML=image?.url?'<img src="'+esc(image.url)+'" alt="">更换海报':'添加海报';
   const title=control.closest('.movie-header')?.querySelector('[data-inline-work]');
   if(title)title.dataset.version=work.version;
  }
 }
}

let hallWorkId=null,hallDetailsOpen=false,hallIndexObserver=null,movieListScroll=[0,0];
function stopHallIndexObserver(){
 hallIndexObserver?.disconnect();
 hallIndexObserver=null;
}
function hallMovies(){
 const dates=new Map();
 for(const event of visibleEvents()){
  if(event.kind!=='movie'||!event.workId||!event.date)continue;
  if(!dates.has(event.workId))dates.set(event.workId,{watched:new Set(),planned:new Set()});
  const list=dates.get(event.workId);
  (event.state==='done'?list.watched:list.planned).add(event.date);
 }
 return state.works.filter(work=>work.kind==='movie'&&!work.deleted).map(work=>{
  const history=dates.get(work.id);
  const watched=[...(history?.watched||[])].sort().reverse();
  const date=watched[0]||[...(history?.planned||[])].sort()[0]||'';
  return {work,watched,date};
 }).sort((a,b)=>b.date.localeCompare(a.date)||a.work.title.localeCompare(b.work.title,'zh-CN'));
}
function hallPoster(work,owner,loading='lazy',image=personPoster(work,owner)){
 return `<span class="hall-art"><span class="hall-art-fallback"><b>${esc(work.title)}</b>${work.year?`<small>${esc(work.year)}</small>`:''}</span>${image?.url?`<img src="${esc(image.url)}" alt="" loading="${loading}" decoding="async" referrerpolicy="no-referrer">`:''}</span>`;
}
function hallScore(review){
 if(review?.hidden)return '待揭晓';
 return review?.score!=null?Number(review.score).toFixed(1):'';
}
function hallReviews(work,watched){
 const sessions=visibleEvents().filter(e=>e.workId===work.id&&e.state==='done');
 return `<div class="hall-reviews">${['puppy','jammy'].map(owner=>{
  const review=work.reviews?.[owner],score=hallScore(review);
  const notes=sessions.map(event=>{
   const entry=event.reviews?.[owner];
   if(!entry?.note||entry.hidden||entry.note===review?.note)return '';
   const label=event.episode?'第'+event.episode+'集':event.date;
   return `<p class="hall-review-note"><small>${esc(label)}</small><br>${esc(entry.note)}</p>`;
  }).join('');
  return `<section class="hall-review"><header><h2>${owner}</h2>${score?`<span class="hall-review-score">${score}</span>`:''}</header>
   ${!review?.hidden&&review?.note?`<p class="hall-review-note">${esc(review.note)}</p>`:''}${notes}</section>`;
 }).join('')}</div>
 ${work.kind==='game'?gameImageInput(work.id):`<button type="button" class="secondary" data-poster-picker="${esc(work.id)}">${personPoster(work)?.url?'更换海报':'添加海报'}</button>`}
 ${watched.length?`<div class="hall-watch-dates" aria-label="观影日期">${watched.map(date=>`<button type="button" class="secondary" data-hall-date="${esc(date)}">${esc(date)}</button>`).join('')}</div>`:''}`;
}
function libraryPanel(kind,showGallery){
 const main=$('#main');
 if($('#movie-panel')?.dataset?.libraryKind!==kind){
  main.innerHTML=heading(kind,labels[kind],
   `${kind==='movie'?'<nav class="movie-view-tabs" aria-label="影视浏览方式">'+[['movie','表格'],['movie/board','看板'],['movie/posters','画廊']].map(([route,label])=>'<button type="button" data-movie-view data-page="'+route+'" aria-controls="movie-panel">'+label+'</button>').join('')+'</nav>':''}<div class="movie-heading-actions">${addButton(kind==='game'?'记录游戏瞬间':'添加'+labels[kind],`data-quick-kind="${kind}"`,'dark-button')}</div>`)+
   `<div class="movie-panel" id="movie-panel"></div>`;
 }
  if(kind==='movie')document.querySelectorAll('[data-movie-view]').forEach(button=>{
  button.classList.toggle('active',button.dataset.page===page);
  if(button.dataset.page===page)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
 });
 const panel=$('#movie-panel');
 panel.dataset.libraryKind=kind;
 panel.classList.toggle('is-showing-posters',showGallery);
 panel.classList.toggle('movie-panel-cards',kind==='movie'&&showGallery);
 return panel;
}
function scoreChip(owner,score){
 const label=score==='待揭晓'?score:score+'分';
 return `<span class="movie-card-score" data-owner="${owner}" aria-label="${owner} ${label}" title="${owner}">${label}</span>`;
}
function moviePosterCard(work){
 const poster=personPoster(work);
 const scores=['puppy','jammy'].map(owner=>{
  const score=hallScore(work.reviews?.[owner]);
  return score?scoreChip(owner,score):'';
 }).join('');
 const episode=work.session?` data-work-session="${esc(work.session.id)}" data-poster-episode="${work.episode||''}"`:'';
 const caption=work.episode?`第${work.episode}集`:work.en!==work.title?work.en:'';
 return `<button type="button" class="movie-poster-card" data-work="${esc(work.id)}"${episode}><span class="movie-poster-cover"><span class="movie-poster-placeholder" aria-hidden="true">${eventArtwork(work)}</span>${poster?.url?`<img src="${esc(poster.url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</span><span class="movie-poster-caption"><strong>${esc(work.title)}</strong>${caption?`<small>${esc(caption)}</small>`:''}${scores?`<span class="movie-card-scores">${scores}</span>`:''}</span></button>`;
}
function movieWatchlist(works){
 return `<ul class="movie-watchlist">${works.map(work=>`<li><button type="button" data-work="${esc(work.id)}"${work.session?` data-work-session="${esc(work.session.id)}"`:''}><span>${esc(work.title+episodeText(work))}</span>${work.year?`<small>${esc(work.year)}</small>`:''}</button></li>`).join('')}</ul>`;
}
const movieBoardLayouts=['auto','1','2','3','4'];
const movieBoardLayoutKey='cinema.movie-board-layout';
const boardMotions=new WeakMap();
function changeBoardLayout(grid,layout){
 const first=grid.firstElementChild;
 const width=first?.offsetWidth;
 const cards=Array.from(grid.children).slice(0,12);
 const still=reducedMotion();
 const before=still?[]:cards.map(card=>card.getBoundingClientRect?.());
 for(const card of cards)boardMotions.get(card)?.cancel();
 grid.dataset.layout=layout;
 if(!first||still||first.offsetWidth===width)return;
 const after=cards.map(card=>card.getBoundingClientRect?.());
 for(const [i,card] of cards.entries()){
  const a=before[i],b=after[i];
  if(b&&(b.top>window.innerHeight||b.bottom<0))continue;
  const delta=a&&b?.width&&Math.abs(a.top-b.top)<window.innerHeight;
  const transform=delta?`translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width})`:'scale(.98)';
  const motion=card.animate?.([{opacity:delta?1:.55,transform,transformOrigin:'top left'},
   {opacity:1,transform:'none',transformOrigin:'top left'}],{duration:delta?345:190,easing:creationEase});
  if(motion)boardMotions.set(card,motion);
 }
}
let movieBoardLayout='auto';
try{
 const stored=localStorage.getItem(movieBoardLayoutKey);
 if(movieBoardLayouts.includes(stored))movieBoardLayout=stored;
}catch{}
let gallerySelection='';
function galleryKey(w){return JSON.stringify([w.id,w.episode||0]);}
function galleryImages(w){
 const cover=personPoster(w)?.url;
 return [...new Set([cover,...posterGallery(w).keys()].filter(Boolean))];
}
function galleryEntry(w,i){
 return `<button type="button" data-film-index="${i}">${galleryLabel(w)}</button>`;
}
function galleryLabel(w){
 const cover=personPoster(w)?.url;
 return `${cover?`<img loading="lazy" src="${esc(cover)}" alt="" referrerpolicy="no-referrer">`:visualIcon('clapper')}<span>${esc(w.title)}</span>${w.episode?`<small>第${w.episode}集</small>`:''}`;
}
function renderFilmViewer(panel,rows){
 if(!rows.length){panel.innerHTML='<p class="muted">还没有影视记录。</p>';return;}
 let index=Math.max(0,rows.findIndex(w=>galleryKey(w)===gallerySelection));
 panel.innerHTML=`<div class="movie-card-view film-viewer"><nav aria-label="影视与分集">${rows.map(galleryEntry).join('')}</nav><section aria-label="影视海报画廊"></section></div>`;
 const root=panel.querySelector('.film-viewer');
 if(!root?.querySelector)return;
 const nav=root.querySelector('nav'),stage=root.querySelector('section');
 function reveal(parent,item){
  const a=parent.getBoundingClientRect(),b=item.getBoundingClientRect();
  const shift=(x,y)=>x<0?x:y>0?y:0;
  parent.scrollBy({left:shift(b.left-a.left,b.right-a.right),top:shift(b.top-a.top,b.bottom-a.bottom),behavior:reducedMotion()?'instant':'smooth'});
 }
 function select(i){
  const work=rows[i];
  if(!work)return;
  nav.children[index].removeAttribute('aria-current');
  index=i;gallerySelection=galleryKey(work);
  nav.children[i].setAttribute('aria-current','true');
  reveal(nav,nav.children[i]);
  const images=galleryImages(work),title=esc(work.title+episodeText(work));
  const edit=`data-work="${esc(work.id)}" data-poster-episode="${work.episode||''}" ${work.session?`data-work-session="${esc(work.session.id)}"`:''}`;
  const img=(url,j)=>`<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" decoding="async" loading="${j?'lazy':'eager'}">`;
  stage.innerHTML=`<div class="film-slides" tabindex="0" aria-label="${title}">${images.length?images.map((url,j)=>`<button type="button" ${edit} aria-label="编辑 ${title} · 图片 ${j+1}">${img(url,j)}</button>`).join(''):`<button type="button" ${edit}>${visualIcon('clapper')}添加海报</button>`}</div>
   <footer><button type="button" ${edit} title="${title}">${title}</button>${images.length>1?`<div class="film-strip">${images.map((url,j)=>`<button type="button" data-frame="${j}" aria-label="第 ${j+1} 张">${img(url,j)}</button>`).join('')}</div>`:''}</footer>`;
  const slides=stage.firstElementChild,strip=stage.querySelector('.film-strip');
  if(!reducedMotion())slides.animate?.([{opacity:.55,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:230,easing:creationEase});
  if(!strip){stage.onkeydown=null;return;}
  let current=0,lastWheel=-Infinity;
  strip.children[0].setAttribute('aria-current','true');
  slides.onscroll=()=>{
   const next=Math.round(slides.scrollLeft/slides.clientWidth);
   if(next===current||!strip.children[next])return;
   strip.children[current].removeAttribute('aria-current');
   current=next;
   strip.children[current].setAttribute('aria-current','true');
   reveal(strip,strip.children[current]);
  };
  const move=j=>slides.scrollTo({left:j*slides.clientWidth,behavior:reducedMotion()?'instant':'smooth'});
  strip.onclick=e=>{const b=e.target.closest('[data-frame]');if(b)move(+b.dataset.frame);};
  stage.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();move(current+(e.key==='ArrowRight'?1:-1));
  };
  slides.addEventListener('wheel',e=>{
   if(e.ctrlKey||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
   const next=current+Math.sign(e.deltaY);
   if(!strip.children[next]&&e.timeStamp-lastWheel>320)return;
   e.preventDefault();
   if(e.timeStamp-lastWheel<280||!strip.children[next])return;
   lastWheel=e.timeStamp;move(next);
  },{passive:false});
 }
 nav.onclick=e=>{const b=e.target.closest('[data-film-index]');if(b&&+b.dataset.filmIndex!==index)select(+b.dataset.filmIndex);};
 root.refreshWork=work=>{
  rows.forEach((w,i)=>{
   if(w.id!==work.id)return;
   rows[i]={...w,posters:work.posters,posterHistory:work.posterHistory,sharedCovers:work.sharedCovers,episodePosters:work.episodePosters};
   nav.children[i].innerHTML=galleryLabel(rows[i]);
  });
  if(rows[index].id===work.id)select(index);
 };
 select(index);
}
function renderMovieCards(){
 const board=page==='movie/board';
 const panel=libraryPanel('movie',true);
 const works=hallMovies().map(item=>item.work);
 const cards=items=>items.map(moviePosterCard).join('');
 const empty='<p class="movie-column-empty muted">这里还没有作品</p>';
 const rows=movieRows(works,true);
 if(!board)return renderFilmViewer(panel,rows);
 const watched=rows.filter(work=>work.status==='done');
 const watchlist=rows.filter(work=>work.status!=='done');
 const options=movieBoardLayouts.map(layout=>`<option value="${layout}" ${layout===movieBoardLayout?'selected':''}>${layout==='auto'?'自动':'每行 '+layout+' 张'}</option>`).join('');
 panel.innerHTML=`<div class="movie-card-view movie-status-board" aria-label="影视状态看板">
  <section class="movie-status-column" data-movie-status="want"><header class="movie-column-heading"><h2>想看 <span>${watchlist.length}</span></h2></header>${watchlist.length?movieWatchlist(watchlist):empty}</section>
  <section class="movie-status-column" data-movie-status="done"><header class="movie-column-heading"><h2>看过 <span>${watched.length}</span></h2><label class="movie-board-layout">排列方式 <select id="movie-board-layout" aria-controls="movie-board-cards">${options}</select></label></header>
  <div id="movie-board-cards" class="movie-column-cards" data-layout="${movieBoardLayout}" ${watched.length?'':'hidden'}>${cards(watched)}</div>${watched.length?'':empty}</section>
 </div>`;
}
function renderPosterHall(kind='movie'){
 const proof=kind==='punishment';
 const main=proof?renderEvidencePanel():libraryPanel(kind,true);
 const galleryName=proof?'惩罚证据':'电影海报';
 const films=proof?state.demands.slice().reverse().flatMap(d=>[...(d.evidence||[]),...(d.returnedEvidence||[])].map((image,i,images)=>({
  demand:d,work:{title:d.title},image,label:d.title+(images.length>1?' · '+(i+1):'')
 }))):hallMovies();
 const itemKey=item=>item.demand?item.demand.id+':'+item.image.id:item.image?.id||item.work.id;
 if(location.hash==='#posters')history.replaceState(null,'','#movie/posters');
 main.innerHTML=`<section class="poster-hall${proof?' game-image-hall evidence-hall':''}" aria-label="${galleryName}">
  ${films.length>1?`<nav class="hall-index" aria-label="${proof?'跳转到证据':'跳转到电影'}">${films.map(({work,label},position)=>`<button type="button" data-hall-jump="${position}">${esc(label||work.title)}</button>`).join('')}</nav>`:''}
  <div class="hall-stage"></div>
  <span class="hall-announcement" role="status"></span></section>`;
 const hall=main.querySelector('.poster-hall'),stage=hall.querySelector('.hall-stage');
 const jumpList=hall.querySelector('.hall-index'),jumps=jumpList?.querySelectorAll('button');
 if(!films.length){stage.innerHTML=`<p class="hall-empty">${proof?'暂无证据。':'还没有电影。'}</p>`;return;}
 let index=Math.max(0,films.findIndex(item=>itemKey(item)===hallWorkId));
 let current, departing, touchStart;
 let lastWheel=-Infinity, delta=0, wheelUsed=false;
 function alignIndex(){
  if(!jumpList||!current)return;
  const poster=current.querySelector('.hall-poster'),presentation=poster.parentElement;
  jumpList.style.setProperty('--hall-index-top',`${presentation.offsetTop+poster.offsetTop}px`);
  jumpList.style.setProperty('--hall-index-height',`${poster.offsetHeight}px`);
  const row=jumps[index].getBoundingClientRect(),rail=jumpList.getBoundingClientRect();
  if(row.top<rail.top)jumpList.scrollTop+=row.top-rail.top;
  else if(row.bottom>rail.bottom)jumpList.scrollTop+=row.bottom-rail.bottom;
 }
 if(jumpList&&typeof ResizeObserver==='function')hallIndexObserver=new ResizeObserver(alignIndex);
 function showFilm(next,direction=0){
  const previous=current, hadFocus=previous?.contains(document.activeElement);
  jumps?.[index]?.removeAttribute('aria-current');
  const {work,watched,image,label,demand}=films[next],owner=proof?demand.target:person,key=itemKey(films[next]);
  if(hallWorkId!==key)hallDetailsOpen=false;
  index=next;
  hallWorkId=key;
  departing?.remove();
  current=document.createElement('article');
  current.className=hallDetailsOpen?'hall-film is-review-open':'hall-film';
  current.innerHTML=`<div class="hall-presentation"><button type="button" class="hall-poster" data-hall-owner="${owner}" aria-expanded="${hallDetailsOpen}" aria-label="${esc(label||work.title)} · ${proof?'证据详情':'评分和感想'}">${hallPoster(work,owner,'eager',image)}</button>
   <div class="hall-caption"><h1>${esc(label||work.title)}</h1>${work.year?`<span>${esc(work.year)}</span>`:''}</div></div>
   <aside class="hall-details" aria-label="${proof?'证据详情':'两人的评分和感想'}" ${hallDetailsOpen?'':'hidden'}>${proof?evidenceDetails(demand,image):hallReviews(work,watched)}</aside>`;
  stage.append(current);
  jumps?.[index]?.setAttribute('aria-current','true');
  alignIndex();
  if(hallIndexObserver){
   hallIndexObserver.disconnect();
   hallIndexObserver.observe(stage);
   hallIndexObserver.observe(current.querySelector('.hall-poster'));
   hallIndexObserver.observe(current.querySelector('.hall-caption'));
  }
  hall.querySelector('.hall-announcement').textContent=work.title;
  if(hadFocus)current.querySelector('button').focus({preventScroll:true});
  if(!previous)return;
  if(reducedMotion()||!current.animate){previous.remove();return;}
  departing=previous;
  previous.inert=true;
  previous.setAttribute('aria-hidden','true');
  const motion=previous.getAnimations();
  const offset=motion.length?previous.getBoundingClientRect().top-stage.getBoundingClientRect().top:0;
  motion.forEach(animation=>animation.cancel());
  const distance=direction*stage.clientHeight;
  const timing={duration:380,easing:'cubic-bezier(.32,.72,.24,1)'};
  previous.animate([{transform:`translateY(${offset}px)`},{transform:`translateY(${-distance}px)`}],timing)
   .finished.then(()=>previous.remove(),()=>previous.remove());
  current.animate([{transform:`translateY(${offset+distance}px)`},{transform:'none'}],timing);
 }
 function step(direction){
  const next=index+direction;
  if(next>=0&&next<films.length)showFilm(next,direction);
 }
 function toggleReviews(){
  const poster=current.querySelector('.hall-poster'),caption=current.querySelector('.hall-caption');
  const details=current.querySelector('.hall-details');
  const items=[poster,caption],animate=!reducedMotion()&&poster.animate;
  const before=animate?items.map(item=>item.getBoundingClientRect()):[];
  for(const item of [...items,details])item.getAnimations?.().forEach(animation=>animation.cancel());
  hallDetailsOpen=!hallDetailsOpen;
  if(!hallDetailsOpen&&details.contains(document.activeElement))poster.focus({preventScroll:true});
  current.classList.toggle('is-review-open',hallDetailsOpen);
  poster.setAttribute('aria-expanded',String(hallDetailsOpen));
  details.hidden=!hallDetailsOpen;
  alignIndex();
  if(!animate)return;
  const timing={duration:300,easing:'cubic-bezier(.22,1,.36,1)'};
  items.forEach((item,i)=>{
   const target=item.getBoundingClientRect(),source=before[i];
   if(!target.width||!target.height)return;
   item.animate([{transform:`translate(${source.left-target.left}px,${source.top-target.top}px) scale(${source.width/target.width},${source.height/target.height})`},{transform:'none'}],timing);
  });
  if(hallDetailsOpen)details.animate([{opacity:0,transform:'translateX(18px)'},{opacity:1,transform:'none'}],timing);
 }
 showFilm(index);
 hall.addEventListener('click',event=>{
  const jump=event.target.closest('[data-hall-jump]');
  if(jump){
   const next=Number(jump.dataset.hallJump);
   if(next!==index)showFilm(next,Math.sign(next-index));
   return;
  }
  if(!current.contains(event.target))return;
  if(event.target.closest('.hall-poster'))return toggleReviews();
 });
 hall.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&hallDetailsOpen){event.preventDefault();return toggleReviews();}
  if(event.target.closest('.hall-details,.hall-index'))return;
  if(!['ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.key))return;
  event.preventDefault();
  if(!event.repeat)step(event.key.endsWith('Up')?-1:1);
 });
 hall.addEventListener('wheel',event=>{
  if(event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)||!event.deltaY||event.target.closest('.hall-index'))return;
  const details=event.target.closest('.hall-details');
  if(details&&details.scrollHeight>details.clientHeight)return;
  event.preventDefault();
  if(event.timeStamp-lastWheel>145){delta=0;wheelUsed=false;}
  lastWheel=event.timeStamp;
  if(wheelUsed)return;
  delta+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?hall.clientHeight:1);
  if(Math.abs(delta)<20)return;
  wheelUsed=true;
  step(Math.sign(delta));
 },{passive:false});
 stage.addEventListener('touchstart',event=>{touchStart=event.touches.length===1&&!event.target.closest('.hall-details')?event.touches[0]:null;},{passive:true});
 stage.addEventListener('touchcancel',()=>{touchStart=null;});
 stage.addEventListener('touchend',event=>{
  if(!touchStart)return;
  const touch=event.changedTouches[0],dy=touchStart.clientY-touch.clientY,dx=touchStart.clientX-touch.clientX;
  touchStart=null;
  if(Math.abs(dy)<54||Math.abs(dy)<=Math.abs(dx))return;
  if(event.cancelable)event.preventDefault();
  step(Math.sign(dy));
 },{passive:false});
}
function posterBackdrop(work,p){const image=personPoster(work,p);return image?.url?'<img class="review-poster" src="'+esc(image.url)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'';}
let posterCandidates=[],posterWorkId=null;
function coverButton(kind,id,imageId,current){
 const label=current?'当前封面':'设为封面';
 return `<button type="button" class="cover-star" data-cover-kind="${kind}" data-cover-id="${esc(id)}" data-cover-image="${esc(imageId)}" aria-pressed="${current}" title="${label}" aria-label="${label}">
  <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M11.1 3.1Q12 1.3 12.9 3.1L15.5 8.2 21 9Q23 9.3 21.5 10.8L17.5 14.7 18.5 20.2Q18.8 22.2 17 21.2L12 18.6 7 21.2Q5.2 22.2 5.5 20.2L6.5 14.7 2.5 10.8Q1 9.3 3 9L8.5 8.2Z"/></svg>
  <span aria-hidden="true" class="cover-glints"><i></i><i></i><i></i></span>
 </button>`;
}
function syncPhotoPreviews(){
 for(const input of document.querySelectorAll('input[data-game-upload],input[data-event-upload]')){
  const thumbs=input.closest('.game-image-upload')?.querySelector('.record-thumbs');
  if(!thumbs)continue;
  const eventId=input.dataset.eventUpload||input.dataset.momentEvent;
  thumbs.innerHTML=recordThumbnails(input.dataset.gameUpload,eventId,!!input.dataset.eventUpload);
  const editor=input.closest('[data-detail-event]')?.querySelector('[data-inline-event]');
  const event=state.events.find(e=>e.id===eventId);
  if(editor&&event&&input.dataset.eventUpload)editor.dataset.version=event.version;
 }
 syncGameCovers();
}
function syncGameCovers(){
 if(page!=='game')return;
 const events=visibleEvents();
 for(const card of document.querySelectorAll('.game-moment[data-detail-event]')){
  const event=events.find(e=>e.id===card.dataset.detailEvent);
  const work=event&&state.works.find(w=>w.id===event.workId);
  if(!work)continue;
  const images=gameImagesForEvent(work,event,events);
  const first=card.querySelector('[data-game-moment-image]');
  if(first?.dataset.gameMomentImage===images[0]?.id&&card.querySelectorAll('[data-game-moment-image]').length===images.length)continue;
  card.querySelector('.game-photo-carousel')?.remove();
  card.querySelector('.moment-grades').insertAdjacentHTML('beforebegin',gameMomentImages(images,event));
 }
}
function sparkleCover(button){
 if(reducedMotion()||!button.animate)return;
 const star=button.querySelector('svg');
 star.animate([
  {transform:'scale(.8) rotate(-12deg)'},
  {transform:'scale(1.24) rotate(5deg)',offset:.38},
  {transform:'scale(.96)',offset:.73},
  {transform:'scale(1)'}
 ],{duration:390,easing:'ease-out'});
 button.querySelectorAll('.cover-glints i').forEach((light,index)=>{
  light.animate([
   {transform:'scale(0) rotate(-35deg)',opacity:0},
   {transform:'scale(1) rotate(0)',opacity:1,offset:.36},
   {transform:'scale(0) rotate(55deg)',opacity:0}
  ],{duration:360,delay:65+index*65,easing:'ease-out'});
 });
}
async function chooseCover(button){
 if(button.getAttribute('aria-pressed')==='true')return;
 const {coverKind:kind,coverId:id,coverImage:imageId}=button.dataset;
 const records=kind==='evidence'?state.demands:kind==='event'?state.events:state.works;
 const record=records.find(item=>item.id===id);
 if(!record)return;
 const owner=person;
 const group=button.closest('.record-thumbs,.evidence-upload');
 if(!group||group.hasAttribute('aria-busy'))return;
 group.setAttribute('aria-busy','true');
 for(const animation of group.querySelector('.cover-star[aria-pressed=true]')?.getAnimations?.({subtree:true})||[])animation.cancel();
 button.classList.add('is-lighting');
 try{
  const episode=kind==='poster'?group.dataset.posterEpisode||undefined:undefined;
  const saved=await api('/api/cover','PATCH',{kind,id,imageId,episode,version:record.version});
  if(owner!==person)return;
  const current=records.find(item=>item.id===id);
  if(!current||current.version>saved.version)return;
  Object.assign(current,saved);
  if(kind==='poster')syncPosterCovers(current);
  else if(kind==='game')syncGameCovers();
  for(const star of document.querySelectorAll('.cover-star')){
   if(star.dataset.coverKind!==kind||star.dataset.coverId!==id||star.dataset.coverImage!==imageId)continue;
   const region=star.closest('.record-thumbs,.evidence-upload');
   if(kind==='poster'&&region!==group)continue;
   for(const option of region.querySelectorAll('.cover-star')){
    const selected=option===star;
    option.setAttribute('aria-pressed',String(selected));
    option.title=selected?'当前封面':'设为封面';
    option.setAttribute('aria-label',option.title);
   }
   const editor=region.closest('[data-detail-event]')?.querySelector('[data-inline-event]');
   if(kind==='event'&&editor)editor.dataset.version=saved.version;
  }
  if(button.isConnected)sparkleCover(button);
 }catch(error){toast(error.message);}
 finally{
  group.removeAttribute('aria-busy');
  button.classList.remove('is-lighting');
 }
}
function posterThumbnails(work,episode){
 const photos=[...posterGallery(work).values()],selected=personPoster(work,person,episode)?.url;
 return photos.map(({photo,owner})=>'<span class="record-thumb"><img src="'+esc(photo.url)+'" alt="海报预览">'+
  (photos.length>1?coverButton('poster',work.id,photo.url,photo.url===selected):'')+
  (owner===person?'<button type="button" data-remove-poster="'+esc(photo.url)+'" aria-label="删除这张海报">×</button>':'')+'</span>').join('');
}
async function openPosterPicker(id,episode=''){
 const work=state.works.find(w=>w.id===id);if(!work||work.kind!=='movie')return;
 posterWorkId=id;
 posterCandidates=[];
 ++searchSequence;
 modal(`<h2>海报${episode?' · 第'+esc(episode)+'集':''}</h2>
  <div class="poster-search">
   <input id="poster-query" aria-label="海报搜索片名" value="${esc(work.title)}" maxlength="100">
   <button id="poster-search" class="secondary">搜索匹配海报</button>
  </div>
  <div class="poster-photo-box"><div class="record-thumbs" id="poster-thumbnails" data-poster-episode="${esc(episode)}">${posterThumbnails(work,episode)}</div><button type="button" id="poster-upload" class="poster-drop" data-poster-target="${esc(id)}" data-poster-episode="${esc(episode)}">
   选择、拖入或粘贴
  </button>
  <input id="poster-file" type="file" accept="image/jpeg,image/png,image/webp" hidden>
  <p id="poster-upload-status" class="form-status" role="status" hidden></p></div>
  <p id="poster-status" class="form-status" role="status"></p>
  <div id="poster-candidates" class="poster-candidates"></div>`);
}
async function searchPosterCandidates(){
 const q=$('#poster-query')?.value.trim();if(!q)return;
 const sequence=++searchSequence;posterCandidates=[];$('#poster-candidates').innerHTML='';$('#poster-status').textContent='查找海报中…';
 try{const result=await api('/api/posters/search?q='+encodeURIComponent(q));if(sequence!==searchSequence||!$('#modal').open)return;
  const work=state.works.find(w=>w.id===posterWorkId),rank=p=>(work?.year&&p.label.includes(String(work.year))?10:0)+(p.source==='TMDB'?2:0);
  posterCandidates=(result.results||[]).sort((a,b)=>rank(b)-rank(a));$('#poster-status').textContent=posterCandidates.length?'':'未找到匹配海报';
  $('#poster-candidates').innerHTML=posterCandidates.map((p,i)=>'<article><button data-poster-choice="'+i+'" aria-label="选择 '+esc(p.label)+' 的海报"><img src="'+esc(p.url)+'" alt="'+esc(p.label)+'" loading="lazy" referrerpolicy="no-referrer"><strong>'+esc(p.label)+'</strong><small>'+esc(p.description||'')+'</small></button><a href="'+esc(p.sourceUrl)+'" target="_blank" rel="noopener">'+esc(p.source)+' ↗</a></article>').join('');
 }catch(error){if(sequence===searchSequence&&$('#modal').open)$('#poster-status').textContent=error.message;}
}
async function savePosterChoice(poster){
 const work=state.works.find(w=>w.id===posterWorkId);if(!work||busy)return;busy=true;
 try{await api('/api/works/'+work.id,'PATCH',{version:work.version,poster,episode:$('#poster-thumbnails').dataset.posterEpisode||undefined});$('#modal').close();await refresh(false);render();toast(poster?'海报已同步到电影档案':'已移除背景');}catch(error){$('#poster-status').textContent=error.message;}finally{busy=false;}
}
const imageAccept="image/jpeg,image/png,image/webp";
async function imageToJpeg(file,avatar=false){
 if(!imageAccept.split(',').includes(file.type)||!file.size||file.size>20*1024*1024)throw Error('请选择 20 MB 以内的 JPG、PNG 或 WebP 图片。');
 let bitmap;
 try{
  bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  for(const edge of avatar?[256,192,128]:[960,720,540,360]){
   const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));
   canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const side=Math.min(bitmap.width,bitmap.height);
   if(avatar)canvas.width=canvas.height=Math.min(side,edge);
   context.fillStyle='#fff';
   context.fillRect(0,0,canvas.width,canvas.height);
   if(avatar)context.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,canvas.width,canvas.height);
   else context.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const prefix='data:image/jpeg;base64,',data=canvas.toDataURL('image/jpeg',.82);
   if(data.startsWith(prefix)&&data.length-prefix.length<=131072)return data.slice(prefix.length);
  }
  throw Error('图片压缩后仍过大，请换一张图片。');
 }finally{bitmap?.close();}
}
function expandedActivity(target,dropping){
 const card=target?.closest?.('.activity-card');
 if(card)return card.querySelector?.('.activity-fold.is-open .activity-detail');
 if(!dropping&&target===document.body)return document.querySelector?.('.activity-fold.is-open .activity-detail');
}
function posterDestination(target,dropping=false){
 const dialog=$('#modal');
 if(dialog.open){
  if(dropping&&!target?.closest?.('.modal-body'))return null;
  const picker=dialog.querySelector?.('.poster-drop[data-poster-target]');
  if(picker?.dataset?.posterTarget)return {id:picker.dataset.posterTarget,region:picker,status:$('#poster-upload-status'),picker:true};
  const cover=dialog.querySelector?.('.work-cover[data-poster-picker]');
  if(cover?.dataset?.posterPicker)return {id:cover.dataset.posterPicker,region:cover,status:dialog.querySelector('.cover-error')};
  return null;
 }
 const detail=expandedActivity(target,dropping);
 const poster=detail?.querySelector('[data-poster-picker]');
 if(poster)return {id:poster.dataset.posterPicker,region:poster,detail};
 if(!dropping&&target?.closest?.('input,textarea,select,[contenteditable=true]'))return null;
 const row=target?.closest?.('.movie-table-list tr,.movie-poster-card,.movie-watchlist li,.simple-movie-detail,.film-viewer section');
 const source=row?.matches('.movie-poster-card')?row:row?.querySelector('[data-work],[data-poster-picker]');
 if(!source||(!dropping&&!target.closest('[data-work],[data-poster-picker]')))return null;
 return {id:source.dataset.work||source.dataset.posterPicker,episode:source.dataset.posterEpisode,region:row};
}
function posterMessage(dest,message){
 if(dest.status?.isConnected){dest.status.hidden=false;dest.status.textContent=message;}
 else toast(message);
}
async function pastePoster(){
 const dest=posterDestination($('#poster-paste'));
 if(!dest)return;
 try{
  const items=await navigator.clipboard.read();
  const images=[];
  for(const item of items){
   const type=item.types.find(t=>imageAccept.split(',').includes(t));
   if(type)images.push(await item.getType(type));
  }
  if(!images.length)return posterMessage(dest,'剪贴板里没有图片，请复制图片本身。');
  return uploadPosterFiles(dest,images);
 }catch{return posterMessage(dest,'浏览器未允许读取剪贴板，请在这里直接按 Ctrl / ⌘ + V。');}
}
function uploadLocalPoster(input){
 const files=Array.from(input.files||[]),dest=posterDestination(input);
 input.value='';
 if(dest&&files.length)return uploadPosterFiles(dest,files);
}
async function uploadPosterFiles(dest,files){
 const work=state.works.find(w=>w.id===dest.id&&w.kind==='movie'&&!w.deleted),owner=person;
 if(!work||!dest.region.isConnected)return;
 if(busy)return posterMessage(dest,'正在保存，请稍后重试');
 if(files.length!==1)return posterMessage(dest,'请一次选择一张海报');
 busy=true;
 dest.region.setAttribute('aria-busy','true');
 try{
  if(dest.status)dest.status.hidden=true;
  const jpeg=await imageToJpeg(files[0]);
  if(!dest.region.isConnected||person!==owner||(dest.status&&!$('#modal').open))return;
  const saved=await api('/api/posters/local/'+encodeURIComponent(work.id),'POST',{version:work.version,jpeg,episode:dest.episode||dest.region.dataset?.posterEpisode||undefined});
  if(person!==owner)return;
  const current=state.works.find(w=>w.id===work.id);
  if(!current)return;
  Object.assign(current,{posters:saved.posters,sharedCovers:saved.sharedCovers,episodePosters:saved.episodePosters,posterHistory:saved.posterHistory,version:saved.version});
  const thumbnails=$('#poster-thumbnails');if(dest.picker&&thumbnails&&dest.region.isConnected)thumbnails.innerHTML=posterThumbnails(current,thumbnails.dataset?.posterEpisode);
  syncPosterCovers(current);
  if(dest.region.matches('.work-cover')){
   const url=esc(personPoster(current,owner,dest.region.dataset?.posterEpisode).url);
   dest.region.innerHTML='<img src="'+url+'" referrerpolicy="no-referrer" alt="">';
   dest.region.setAttribute('aria-label','更换海报');
   dest.region.title='更换海报 · 拖入图片或粘贴';
  }
  if(!dest.status&&!dest.detail)toast('《'+work.title+'》海报已更新');
 }catch(error){posterMessage(dest,imageUploadError(error));}
 finally{busy=false;dest.region.removeAttribute('aria-busy');}
}
function transferTarget(target,dropping=false){
 const own=target?.closest?.('.game-image-upload')?.querySelector?.('input[type=file]');
 if(own)return own;
 const dialog=$('#modal');
 if(dialog.open){
  if(!dialog.contains(target)||(dropping&&!target.closest('.modal-body')))return null;
  return dialog.querySelector('input[type=file]:not(:disabled)');
 }
 const detail=expandedActivity(target,dropping);
 if(detail)return detail.querySelector('input[type=file]:not(:disabled)');
 const zone=target?.closest?.('.game-image-upload,.demand-card,#account-menu,[data-composer-form]');
 if(zone?.id==='account-menu')return $('#avatar-file');
 if(zone?.hasAttribute?.('data-composer-form'))return zone.querySelector('[data-composer-step]:not([hidden]) input[type=file]:not(:disabled)');
 return zone?.querySelector('input[type=file]:not(:disabled)');
}
function transferImages(input,files){
 const status=input.closest?.('.game-image-upload')?.querySelector('[role=status]');
 const report=message=>{if(status)status.textContent=message;else toast(message)};
 if(busy)return report('正在保存，请稍后重试');
 if(files.some(file=>!imageAccept.split(',').includes(file.type)))return report('请选择 JPG、PNG 或 WebP 图片');
 if(!input.multiple&&files.length!==1)return report('请一次选择一张图片');
 const transfer=new DataTransfer();
 if(input.id==='quick-game-images'){
  if(files.length+input.files.length>6)return toast('一次最多选择 6 张图片');
  for(const file of input.files)transfer.items.add(file);
 }
 for(const file of files)transfer.items.add(file);
 input.files=transfer.files;
 input.dispatchEvent(new Event('change',{bubbles:true}));
}
let activeDrop;
function clearImageDrop(){
 activeDrop?.classList.remove('image-drop-active');
 activeDrop=null;
}
document.addEventListener('dragover',event=>{
 if(!event.dataTransfer?.types.includes('Files'))return;
 event.preventDefault();
 const dest=posterDestination(event.target,true);
 const input=dest?null:transferTarget(event.target,true);
 event.dataTransfer.dropEffect=dest||input?'copy':'none';
 const region=dest?.detail?.closest('.activity-card')||dest?.region||input?.closest('.activity-card,.game-image-upload,#account-menu,.modal-body,.demand-card');
 if(region===activeDrop)return;
 clearImageDrop();
 activeDrop=region;
 region?.classList.add('image-drop-active');
});
document.addEventListener('dragleave',event=>{
 if(!event.relatedTarget||!activeDrop?.contains(event.relatedTarget))clearImageDrop();
});
function dropImages(event){
 clearImageDrop();
 if(!event.dataTransfer?.files.length)return;
 event.preventDefault();
 event.stopImmediatePropagation();
 const dest=posterDestination(event.target,true);
 if(dest)return uploadPosterFiles(dest,Array.from(event.dataTransfer.files));
 const input=transferTarget(event.target,true);
 if(input)transferImages(input,[...event.dataTransfer.files]);
}
document.addEventListener('drop',dropImages,true);
function pasteImages(event){
 const data=event.clipboardData;
 const files=Array.from(data?.files||[]);
 if(!files.length)for(const item of Array.from(data?.items||[])){
  if(item.kind!=='file')continue;
  const file=item.getAsFile();
  if(file)files.push(file);
 }
 if(!files.length)return;
 const dest=posterDestination(event.target);
 if(dest){event.preventDefault();return uploadPosterFiles(dest,files);}
 const input=transferTarget(event.target);
 if(!input)return;
 event.preventDefault();
 transferImages(input,files);
}
document.addEventListener('paste',pasteImages);
function imageUploadError(error){if(error.message==='Failed to fetch')return '网络连接失败，请重试。';return error.name==='InvalidStateError'?'无法读取图片，请换一张重试。':error.message;}
function quickAttachment(kind){
 if(['game','book','other'].includes(kind))return gameImageInput();
 if(kind!=='movie')return '';
 return `<div class="game-image-upload poster-slot"><label class="game-image-action moment-photo-action"><span aria-hidden="true">＋</span>添加海报<small>拖入或粘贴</small><input id="quick-poster" aria-label="添加海报" type="file" accept="${imageAccept}"></label><span class="game-image-status" role="status"></span></div>`;
}
async function pasteFiles(button){
 const region=button.closest('.game-image-upload,#account-menu');
 const input=region.querySelector('input[type=file]');
 if(!input||input.disabled||busy)return;
 const report=message=>{
  const status=region.querySelector('[role=status]');
  if(status)status.textContent=message;
  else toast(message);
 };
 try{
  const files=[];
  for(const item of await navigator.clipboard.read()){
   const type=item.types.find(t=>imageAccept.split(',').includes(t));
   if(type)files.push(new File([await item.getType(type)],'clipboard.'+type.split('/')[1],{type}));
  }
  if(!input.isConnected||input.disabled)return;
  if(!files.length)return report('请先复制图片本身。');
  transferImages(input,files);
 }catch{report('无法读取剪贴板，请直接按 Ctrl / ⌘ + V。');}
}
const draftImages=new WeakMap();
function previewAttachments(input,append=false){
 if(append&&input.multiple){
  const files=[...new Set([...(draftImages.get(input)||[]),...input.files])];
  const transfer=new DataTransfer();
  for(const file of files.slice(0,6))transfer.items.add(file);
  input.files=transfer.files;
 }
 draftImages.set(input,Array.from(input.files));
 const region=input.closest('.game-image-upload'),status=region.querySelector('[role=status]');
 status.textContent='';
 for(const [i,file] of Array.from(input.files).entries()){
  const remove=document.createElement('button'),img=document.createElement('img');
  remove.type='button';remove.className='attachment-preview';
  remove.setAttribute('aria-label','移除第 '+(i+1)+' 张图片');
  const url=URL.createObjectURL(file);
  img.onload=img.onerror=()=>URL.revokeObjectURL(url);
  img.src=url;img.alt='';
  remove.append(img);
  remove.onclick=()=>{
   if(busy||input.disabled)return;
   const dt=new DataTransfer();
   Array.from(input.files).forEach((f,index)=>{if(index!==i)dt.items.add(f);});
   input.files=dt.files;
   previewAttachments(input);
  };
  status.append(remove);
 }
}
function newRequestId(){
 if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
 // HTTP entry points can still generate secure random bytes.
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&0x0f)|0x40;
 bytes[8]=(bytes[8]&0x3f)|0x80;
 const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
function recordThumbnails(workId,eventId,eventOnly){
 const event=state.events.find(item=>item.id===eventId);
 const work=state.works.find(item=>item.id===workId);
 const images=eventOnly?event?.images:work&&event?gameImagesForEvent(work,event,visibleEvents()):work?.gameImages;
 return (images||[]).map((image,index)=>{
  const picture='<img src="'+esc(image.url)+'" alt="已上传图片">';
  const preview=event?'<button type="button" class="thumb-open" data-game-moment-image="'+esc(image.id)+'" aria-label="查看第 '+(index+1)+' 张图片">'+picture+'</button>':picture;
  const remove=image.owner===person?'<button type="button" data-remove-photo="'+esc(image.url)+'" aria-label="删除这张图片">×</button>':'';
  const cover=images.length>1?coverButton(eventOnly?'event':'game',eventOnly?eventId:workId,image.id,index===0):'';
  return '<span class="record-thumb">'+preview+cover+remove+'</span>';
 }).join('');
}
function gameImageInput(workId,eventId,eventOnly=false){
 return `<div class="game-image-upload record-upload"><div class="record-thumbs">${recordThumbnails(workId,eventId,eventOnly)}</div><label class="game-image-action moment-photo-action"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="m4 17 5-4 3 2 4-4 4 5"/></svg><small>拖入或粘贴</small><input aria-label="添加照片" type="file" accept="${imageAccept}" multiple ${eventOnly?`data-event-upload="${esc(eventId)}"`:workId?`data-game-upload="${esc(workId)}" data-moment-event="${esc(eventId||'')}"`:'id="quick-game-images"'}></label><span class="game-image-status" role="status"></span></div>`;
}
async function prepareGameImages(files,remaining=30){
 if(files.length>Math.min(6,remaining))throw Error(remaining<6?`这个游戏还可上传 ${remaining} 张图片。`:'一次最多选择 6 张图片。');
 const images=[];
 for(const file of files)images.push({imageId:newRequestId(),jpeg:await imageToJpeg(file)});
 return images;
}
async function saveGameImages(workId,pending,owner,progress,eventId,eventOnly=false){
 const path=(eventOnly?'/api/events/':'/api/games/')+encodeURIComponent(workId)+'/images';
 while(pending.length){
  if(person!==owner)throw Error('已切换账号，请重新选择图片。');
  progress(`还有 ${pending.length} 张待上传…`);
  await api(path,'POST',{...pending[0],...(eventId?{eventId}:{})});
  pending.shift();
 }
}
const quickImageJobs=new WeakMap(),gameImageRetries=new WeakMap();
async function uploadGameFiles(input,files){
 if(busy)return;
 const container=input.closest('.game-image-upload'),status=container.querySelector('[role=status]');
 const eventOnly=!!input.dataset.eventUpload;
 const work=eventOnly?state.events.find(e=>e.id===input.dataset.eventUpload):state.works.find(w=>w.id===input.dataset.gameUpload),owner=person;
 if(!work)return;
 busy=true;input.disabled=true;
 const oldRetry=container.querySelector('[data-retry-game-images]');
 if(oldRetry)oldRetry.remove();
 let pending=gameImageRetries.get(input),count=0;
 try{
  status.textContent='正在处理图片…';
  if(files)pending=await prepareGameImages(files,30-((eventOnly?work.images:work.gameImages)?.length||0));
  if(!pending?.length)return;
  count=pending.length;
  gameImageRetries.set(input,pending);
  await saveGameImages(work.id,pending,owner,text=>status.textContent=text,input.dataset.momentEvent,eventOnly);
  gameImageRetries.delete(input);
  await refresh(false);
  if(page==='game'){
   const events=visibleEvents(),current=state.works.find(w=>w.id===work.id);
   for(const event of events.filter(e=>e.workId===work.id)){
    const card=$('.game-moment[data-detail-event="'+event.id+'"]');
    if(!card||!current)continue;
    const images=gameImagesForEvent(current,event,events);
    card.querySelector('.game-photo-carousel')?.remove();
    card.querySelector('.moment-grades').insertAdjacentHTML('beforebegin',gameMomentImages(images,event));
   }
  }
  if(input.isConnected){
   container.querySelector('.record-thumbs').innerHTML=recordThumbnails(input.dataset.gameUpload,input.dataset.eventUpload||input.dataset.momentEvent,eventOnly);
   const detail=input.closest('.activity-detail');
   if(detail){
    const event=visibleEvents().find(e=>e.id===detail.dataset.detailEvent);
    if(event){
     const editor=detail.querySelector('[data-inline-event]');
     if(eventOnly&&editor)editor.dataset.version=event.version;
    }
    status.textContent='';
   }else status.textContent=`已上传 ${count} 张`;
  }
 }catch(error){
  status.textContent=imageUploadError(error);
  if(pending?.length&&gameImageRetries.get(input)===pending){
   const retry=document.createElement('button');retry.type='button';retry.className='secondary';retry.dataset.retryGameImages='';retry.textContent='重试上传';container.append(retry);
  }
  if(count&&pending&&pending.length<count)await refresh(false);
 }finally{input.value='';input.disabled=false;busy=false;}
}
function partnerReviewCard(work,p){
 const review=work.reviews?.[p];
 return '<section class="partner-review"><div class="review-flip"><div class="review-flip-inner"><div class="review-face review-cover">'+posterBackdrop(work,p)+'<button type="button" data-flip-review aria-label="翻面查看 '+p+' 的评价" aria-expanded="false"><span class="review-cover-symbol">'+categoryArtwork(work.kind)+'</span><span>'+p+'</span><small>点击翻面</small></button></div><div class="review-face review-front" aria-hidden="true" inert><div class="review-front-heading"><span>'+p+'</span><button type="button" data-flip-review aria-label="翻回卡片背面">↶</button></div>'+movieRatingBar(review,p,false)+'<p class="movie-review-note">'+esc(review?.hidden?'待揭晓':review?.note||'')+'</p></div></div></div></section>';
}
function flipPartnerReview(button){
 const card=button.closest('.review-flip'),flipped=card.classList.toggle('is-flipped'),front=card.querySelector('.review-front'),cover=card.querySelector('.review-cover');
 front.inert=!flipped;cover.inert=flipped;front.setAttribute('aria-hidden',String(!flipped));cover.setAttribute('aria-hidden',String(flipped));
 cover.querySelector('button').setAttribute('aria-expanded',String(flipped));(flipped?front:cover).querySelector('button')?.focus();
}
function simpleMovieDetail(work,event){
 if(event?.episode)work={...work,episode:event.episode};
const title=pinnedDay?'<form class="movie-title-form" data-inline-work="'+work.id+'" data-version="'+work.version+'"><span class="title-autosize"><span class="movie-title-measure" aria-hidden="true">'+esc(work.title)+'</span><input name="title" aria-label="电影名" value="'+esc(work.title)+'" maxlength="200" required>'+titleEditOutline()+'</span><button type="submit" aria-label="保存电影名" title="保存电影名">'+visualIcon('check')+'</button><p class="form-error" role="alert"></p></form>':'<h2>'+esc(work.title)+'</h2>';
 const metadata='<div class="movie-meta">'+(event&&(event.episode||isSeries(work.type))?'<button class="tiny-button" data-event="'+event.id+'">'+(event.episode?'第'+event.episode+'集':'补记集数')+'</button>':'')+(work.year?'<span>'+esc(work.year)+'</span>':'')+(work.director?'<span>导演 '+esc(work.director)+'</span>':'')+(work.douban?.id?'<a target="_blank" rel="noopener" href="https://movie.douban.com/subject/'+esc(work.douban.id)+'/">豆瓣'+' ↗</a>':'')+'<button class="poster-picker-button" data-poster-episode="'+(event?.episode||'')+'" data-poster-picker="'+work.id+'">'+(personPoster(work)?.url?'<img src="'+esc(personPoster(work).url)+'" alt="">更换海报':'添加海报')+'</button></div>';
 return '<div class="simple-movie-detail"><div class="movie-header">'+title+metadata+'</div><div class="movie-person-reviews">'+['puppy','jammy'].map(p=>{
  const review=work.reviews?.[p],editable=p===person;
  if(!editable)return partnerReviewCard(work,p);
  return '<section class="own-review"><span class="detail-label">'+p+'</span>'+
   (editable?'<form class="movie-review-form" data-review-event="'+esc(event?.id||'')+'" data-inline-review="'+work.id+'" data-version="'+(review?.version||'')+'">'+movieRatingBar(review,p,true)+'<textarea name="note" aria-label="'+p+' 感受" rows="3" maxlength="2000" placeholder="感受">'+esc(review?.note||'')+'</textarea>'+inlineReviewAction(work)+'</form>':movieRatingBar(review,p,false)+'<p class="movie-review-note">'+esc(review?.hidden?'待揭晓':review?.note||'')+'</p>')+'</section>';
 }).join('')+'</div></div>';
}
function eventDetailHTML(event){
 const source=state.works.find(w=>w.id===event.workId),work=source&&{...source,reviews:event.reviews||{}},chance=state.chances.find(c=>c.id===event.chanceId),demand=state.demands.find(d=>d.id===event.demandId);
 if(work?.kind==='movie')return simpleMovieDetail(work,event);
 const facts=[event.date,labels[event.kind],event.state==='plan'?'计划':'已做'];
 if(work){if(work.year)facts.push(work.year);if(work.director)facts.push((work.kind==='book'?'作者：':work.kind==='game'?'开发者：':'导演：')+work.director);for(const k of ['genre','country','language','type'])if(work[k])facts.push(work[k]);}
 return '<div class="detail-heading"><span class="detail-glyph">'+eventArtwork(event)+'</span><div><h2>'+esc(event.title)+'</h2>'+(work?.en?'<p class="detail-original">'+esc(work.en)+'</p>':'')+'</div><div class="detail-facts">'+facts.map(f=>'<span>'+esc(f)+'</span>').join('')+'</div></div>'+
  (work?'<div class="detail-reviews">'+['puppy','jammy'].map(p=>{const review=work.reviews?.[p];
  if(p===person)return '<section class="detail-review-edit"><span class="detail-label">'+p+' 的评分与感受</span><form class="review-inline-form" data-review-event="'+esc(event.id)+'" data-inline-review="'+work.id+'" data-version="'+(review?.version||'')+'"><label>评分<input name="score" type="number" min="0" max="10" step="0.1" value="'+(review?.score??'')+'" placeholder="—"><span class="review-score-unit">/ 10</span></label><label>感受<textarea name="note" rows="3" maxlength="2000" placeholder="写下感受…">'+esc(review?.note||'')+'</textarea></label>'+inlineReviewAction(work)+'</form></section>';
  return '<section><span class="detail-label">'+p+' 的评分与感受</span><strong>'+(review?.hidden?'待揭晓':review?.score!=null?Number(review.score).toFixed(1):'未评分')+'</strong><p>'+esc(review?.hidden?'双方提交后展示':review?.note||'暂无感受')+'</p></section>';}).join('')+
 '</div>':'')+
  (!work&&(event.note||page==='daily')?'<p class="detail-note"'+(event.note?'':' hidden')+'>'+(page==='daily'?'':'<span class="detail-label">这次的感想</span>')+esc(event.note)+'</p>':'')+
 (chance?'<p class="detail-note">'+esc(chance.owner)+' 获得 '+esc(chance.count)+' 次机会 · 已使用 '+esc(chance.spent)+' 次'+(chance.reason?' · '+esc(chance.reason):'')+'</p>':'')+
 (demand?'<p class="detail-note">'+esc(demand.owner)+' → '+esc(demand.target)+' · '+(demand.state==='done'?'已完成':'已提出要求')+'</p>':'');
}
function activityUpload(event){
 if(event.kind==='game'&&event.workId)return gameImageInput(event.workId,event.id);
 if(['other','book'].includes(event.kind))return gameImageInput(null,event.id,true);
 const demand=state.demands.find(d=>d.id===event.demandId);
 return demand?activityEvidence(demand):'';
}
function activityEvidence(d){
 return '<div class="activity-evidence" data-evidence-panel="'+esc(d.id)+'">'+evidenceUpload(d)+'</div>';
}
function setActivityOpen(id,open){
 const button=$('[data-day-record="'+id+'"]'),panel=$('#activity-'+id);
 if(!button||!panel)return;
 button.setAttribute('aria-expanded',String(open));
 panel.inert=!open;
 panel.classList.toggle('is-open',open);
}
function selectDayRecord(id){
 const daily=page==='daily';
 const event=(daily?visibleEvents().filter(e=>e.kind==='other'):eventsForAxisNode(pinnedDay)).find(e=>e.id===id);
 if(!event)return;
 const previous=selectedDetailId;
 if(previous)setActivityOpen(previous,false);
 selectedDetailId=null;
 if(id===previous)return;
 const body=$('#activity-'+id+' .activity-body');
 if(!body)return;
 if(!body.innerHTML){
  body.innerHTML='<article class="day-detail-item activity-detail" data-detail-event="'+esc(id)+'">'+eventActionBar(event)+eventDetailHTML(event)+activityUpload(event)+inlineDayEditor(event,false,false)+'</article>';
 }
 selectedDetailId=id;
 setActivityOpen(id,true);
}
function activitySummary(e,multiDate){
 const work=state.works.find(w=>w.id===e.workId);
 const scores=['puppy','jammy'].map(owner=>{
  const score=hallScore(e.reviews?.[owner]);
  return score?scoreChip(owner,score):'';
 }).join('');
 const meta=[multiDate?eventDateLabel(e):'',labels[e.kind],e.state==='plan'?'计划':'已完成'].filter(Boolean).join(' · ');
 return '<div class="activity-card"><button type="button" class="activity-entry" aria-expanded="false" aria-controls="activity-'+esc(e.id)+'" data-day-record="'+esc(e.id)+'"'+(!e.demandId&&!e.chanceId?' draggable="true" data-drag-event="'+esc(e.id)+'"':'')+'><span class="activity-symbol" style="color:'+colors[e.kind]+'">'+eventArtwork(e)+'</span><span class="activity-copy"><strong>'+esc(e.title)+'</strong><small>'+esc(meta)+'</small>'+(!e.workId&&e.note?'<span>'+esc(e.note)+'</span>':'')+'</span>'+(scores?'<span class="activity-scores">'+scores+'</span>':'')+'<span class="activity-arrow" aria-hidden="true">›</span></button><div class="activity-fold" id="activity-'+esc(e.id)+'" inert><div class="activity-body"></div></div></div>';
}
function showEventDetail(){
 const row=$('#event-detail-row');if(!row)return;
 const records=eventsForAxisNode(pinnedDay).sort((a,b)=>a.date.localeCompare(b.date));
 if(!records.length)return hideEventHover(true);
 const plans=$('#schedule-plans');
 if(plans){plans.hidden=true;plans.querySelector?.('.dashboard-today')?.remove?.();}
 const multiDate=records.some(e=>e.date!==records[0].date);
 const range=eventDateLabel(records[0])+(multiDate?' – '+eventDateLabel(records.at(-1)):'');
 const resume=LifeComposer.getDraft()?'<button type="button" data-composer="resume">继续新增</button>':'';
 row.innerHTML='<div class="pinned-heading"><strong>'+range+' · '+records.length+' 条活动</strong><span class="day-actions">'+resume+'<button id="unpin-day">返回计划</button></span></div><div class="activity-overview">'+records.map(e=>activitySummary(e,multiDate)).join('')+'</div>';
 row.hidden=false;
 if(selectedDetailId){
  const restore=selectedDetailId;selectedDetailId=null;
  selectDayRecord(restore);
 }
}
function eventActionBar(event,edit=true,inline=event.kind!=='movie'){
 if(event.demandId||event.chanceId)return '';
 const id=esc(event.id);
 const editAction=inline?'data-toggle-event-editor aria-expanded="false" aria-controls="event-editor-'+id+'"':'data-event="'+id+'"';
 return '<div class="event-action-bar">'+(edit?'<button type="button" '+editAction+' aria-label="编辑日程" title="编辑日程">'+visualIcon('edit')+'</button>':'')+
  '<button type="button" class="danger" data-delete-event="'+id+'" aria-label="移到回收站" title="移到回收站">'+visualIcon('trash')+'</button></div>';
}
function inlineDayEditor(e,reviewOnly=false,withReview=true){
 const work=state.works.find(w=>w.id===e.workId),mine=e.reviews?.[person];
 if(work?.kind==='movie')return '';
 const eventForm=e.demandId||e.chanceId?'<button data-event="'+e.id+'" class="tiny-button">管理这条惩罚记录</button>':
 '<div class="inline-editor" id="event-editor-'+esc(e.id)+'" hidden><form data-inline-event="'+e.id+'" data-version="'+e.version+'">'+recordTiming(e.date,e.state)+(work?'':'<label>这次的感想<textarea name="note" rows="2" maxlength="2000">'+esc(e.note)+'</textarea></label>')+'<p class="form-error" role="alert"></p><button type="submit" class="secondary">保存日程</button></form></div>';
 const reviewForm=work?'<details class="inline-editor"><summary>修改 '+esc(person)+' 的评分与感受</summary><form data-review-event="'+esc(e.id)+'" data-inline-review="'+work.id+'" data-version="'+(mine?.version||'')+'"><label>评分<input name="score" type="number" min="0" max="10" step="0.1" value="'+(mine?.score??'')+'" placeholder="0–10"></label><label>感受<textarea name="note" rows="3" maxlength="2000">'+esc(mine?.note||'')+'</textarea></label>'+inlineReviewAction(work)+'</form></details>':'';
  return reviewOnly?reviewForm:(withReview?eventForm+reviewForm:eventForm);
}
function titleEditOutline(){return '<svg class="title-edit-outline" aria-hidden="true" focusable="false"><rect x="1" y="1" rx="7" width="100%" height="100%"/></svg>';}
function showTitleSaved(id){
 const form=$('[data-inline-work="'+id+'"]');if(!form)return;
 form.classList.add('is-title-saved');
 const button=form.querySelector?.('[type=submit]');button?.setAttribute?.('aria-label','电影名已保存');
 if(!reducedMotion())button?.animate?.([{opacity:0,scale:'.7'},{opacity:1,scale:'1'}],{duration:420,easing:'cubic-bezier(.16,1,.3,1)'});
 setTimeout(()=>{form.classList.remove('is-title-saved');button?.setAttribute?.('aria-label','保存电影名');},1500);
}
function reviewDestination(review,eventId){
 if(review?.reviewTarget==='work')return {};
 const target=review?.reviewTarget||eventId;
 return target?{eventId:target}:{};
}
function reviewPayload(work,values,version){
 return {score:values.score,note:values.note,submitted:!!work.reveal,...(version?{version:Number(version)}:{})};
}
function inlineReviewAction(work){
 return `<p class="form-error" role="alert"></p><button type="submit" class="secondary">${work.reveal?'提交评价':'保存评价'}</button>${work.reveal?'<small class="muted"> 双方写完后揭晓</small>':''}`;
}
async function saveInlineDay(form){
 if(busy)return;busy=true;const button=form.querySelector('[type=submit]');if(button)button.disabled=true;
 try{
  const values=Object.fromEntries(new FormData(form));
  const oldDate=page==='daily'&&state.events.find(event=>event.id===form.dataset.inlineEvent)?.date;
  if(form.dataset.inlineEvent){const payload={...values,version:Number(form.dataset.version)};await api('/api/events/'+form.dataset.inlineEvent,'PATCH',payload);if(page!=='daily')pinnedDay=values.date;}
  else if(form.dataset.inlineWork){await api('/api/works/'+form.dataset.inlineWork,'PATCH',{title:values.title,version:Number(form.dataset.version)});}
  else{const payload=reviewPayload(state.works.find(w=>w.id===form.dataset.inlineReview),values,form.dataset.version);
   const eventId=form.dataset.reviewEvent||form.closest?.('[data-detail-event]')?.dataset?.detailEvent;
   const event=eventId&&visibleEvents().find(item=>item.id===eventId);
   Object.assign(payload,reviewDestination(event?.reviews?.[person],eventId));
   await api('/api/reviews/'+form.dataset.inlineReview,'PATCH',payload);}
  await refresh(false);
  const container=form.closest?.('[data-detail-event]');
  if(page==='daily'&&form.dataset.inlineEvent){
   const id=form.dataset.inlineEvent;
   const current=visibleEvents().find(event=>event.id===id);
   if(!current||!form.isConnected)return;
   if(oldDate!==current.date){renderDaily();$('[data-day-record="'+id+'"]')?.focus({preventScroll:true});return;}
   form.dataset.version=current.version;
   form.querySelector('.form-error').textContent='';
   const status=$('[data-day-record="'+id+'"] .daily-row-status .muted');
   if(status)status.textContent=current.state==='plan'?'想做':'';
   const note=container.querySelector('.detail-note');
   note.textContent=current.note||'';
   note.hidden=!current.note;
   return;
  }
  if(form.dataset.inlineReview&&container?.dataset?.detailEvent){
   const event=visibleEvents().find(e=>e.id===container.dataset.detailEvent);
   if(!form.isConnected||!event)return;
   form.dataset.version=event.reviews[person].version;
   form.querySelector('.form-error').textContent='';
   if(container.matches('.game-moment')){
    container.querySelector('.moment-grades').innerHTML=momentGrades(event);
    const average=$('[data-game-average="'+event.workId+'"]');
    if(average)average.textContent=gameAverage(visibleEvents(),event.workId);
   }else{
    const template=document.createElement('template');
    template.innerHTML=activitySummary(event,false)+eventDetailHTML(event);
    const entry=$('[data-day-record="'+event.id+'"]');
    if(!entry)return;
    entry.querySelector('.activity-scores')?.remove();
    const scores=template.content.querySelector('.activity-scores');
    if(scores)entry.querySelector('.activity-arrow').before(scores);
    for(const selector of ['.detail-reviews > section:not(.detail-review-edit)','.partner-review .review-front']){
     const target=container.querySelector(selector),next=template.content.querySelector(selector);
     if(target&&next)target.replaceChildren(...next.childNodes);
    }
   }
   return;
  }
  if(form.closest?.('.activity-detail')){
   const work=state.works.find(w=>w.id===(form.dataset.inlineWork||form.dataset.inlineReview));
   if(form.dataset.inlineWork)form.dataset.version=work.version;
   if(form.dataset.inlineReview)form.dataset.version=work.reviews[person].version;
   if(form.dataset.inlineEvent)renderSchedule();
   else{
    const events=eventsForAxisNode(pinnedDay);
    for(const event of events.filter(e=>e.workId===work.id)){
     const entry=$('[data-day-record="'+event.id+'"]');
     if(!entry)continue;
     const template=document.createElement('template');
     template.innerHTML=activitySummary(event,events.some(e=>e.date!==event.date));
     entry.replaceChildren(...template.content.querySelector('button').childNodes);
    }
   }
  }else renderSchedule();
  if(form.dataset.inlineWork)showTitleSaved(form.dataset.inlineWork);
 }catch(error){form.querySelector('.form-error').textContent=error.message;}finally{busy=false;if(button)button.disabled=false;}
}

function eventsForAxisNode(date){
 const visible=visibleEvents();
 if(!date)return visible.filter(e=>e.date===today()&&e.state==='done');
 if(date===pinnedDay&&pinnedEventIds.length)return visible.filter(e=>pinnedEventIds.includes(e.id));
 return axisGroups.get(date)?.map(e=>visible.find(v=>v.id===e.id)).filter(Boolean)||visible.filter(e=>e.date===date);
}
function axisMarkup(startDate,days,center=null){
 const start=T.index(startDate),detail=T.density(visualScale),paint=window.CinemaPixel?T.paintWindow(start,days,center??start+days/2,visualScale,$('.visual-scroll')?.clientWidth||1000):{start,days},paintEnd=paint.start+paint.days,months=T.months(paint.start,paint.days),end=start+days;
 axisPaintRange=window.CinemaPixel?{...paint,logicalStart:start}:null;
 axisGroups=T.groups(visibleEvents(),visualScale,start,days);
 const names=['一','二','三','四','五','六','七','八','九','十','十一','十二'];
 let html='<div class="single-axis" style="--today-x:calc(56px + '+(T.index(today())-start+.5)+' * var(--time-scale))" aria-hidden="true"></div>';
 html+=months.map((m,i)=>{const n=Number(m.month.slice(5)),name=names[n-1]+'月',label=visualScale<1.8?(n+'月'):name,short=visualScale<1.8?'month-compact':'';
  return '<button type="button" class="axis-month '+(n%2?'month-odd':'month-even')+' '+short+(i===0?' month-first':'')+(i===months.length-1?' month-last':'')+'" data-month="'+m.month+'" title="'+m.month+'" aria-label="'+m.month.slice(0,4)+'年'+name+'，点击居中显示本月" style="left:calc(80px + '+(m.start-start)+' * var(--time-scale));width:calc('+m.length+' * var(--time-scale))"><span class="'+(visualScale<.65&&n%3!==1?'quiet-month':'')+'">'+label+'<small>1 – '+m.lastDay+'</small></span></button>';
 }).join('');
 const years=[...new Set(months.map(m=>m.month.slice(0,4)))];
 html+=years.map(year=>{const first=Math.max(paint.start,T.index(year+'-01-01')),last=Math.min(paintEnd,T.index((Number(year)+1)+'-01-01'));return '<div class="axis-year" style="left:calc(80px + '+(first-start)+' * var(--time-scale));width:calc('+(last-first)+' * var(--time-scale))"><span>'+year+'</span></div>';}).join('');
 if(visualScale>=8)for(let i=paint.start-start;i<paintEnd-start;i++){
  const d=T.date(start+i),day=Number(d.slice(8)),major=day===1||day%5===0||d===today();
  html+='<button class="axis-date '+(d===today()?'is-today':d<today()?'is-past':'is-future')+(major?' major-day':' minor-day')+'" data-day="'+d+'" data-quick="'+d+'" style="left:calc(80px + '+(i+.5)+' * var(--time-scale) - min(var(--time-scale), 44px) / 2);width:min(var(--time-scale), 44px)" aria-label="在 '+d+' 添加日程"><span class="axis-tick" aria-hidden="true"></span><span class="axis-dot" aria-hidden="true"></span><span class="axis-numeral" aria-hidden="true">'+day+'</span></button>';
 }
 html+=[...axisGroups].map(([date,items])=>{
  const e=items[0],index=T.index(date)-start+.5,planned=items.every(item=>item.state==='plan'),simplified=visualScale<8;
  return (date===today()?'':'<span class="event-anchor" style="left:calc(80px + '+index+' * var(--time-scale));--node-color:'+colors[e.kind]+'" aria-hidden="true"></span>')+'<span class="node-connector" style="left:calc(80px + '+index+' * var(--time-scale));top:calc(var(--axis-y) - 20px * var(--visual-zoom));height:calc(20px * var(--visual-zoom))" aria-hidden="true"></span>'+
'<button class="visual-node day-group '+(planned?'is-plan':'is-done')+(simplified?' simplified-node':'')+(pinnedDay===date?' is-pinned':'')+'" style="left:calc(62px + '+index+' * var(--time-scale));top:calc(var(--axis-y) - 34px * var(--visual-zoom) - 18px);--node-color:'+colors[e.kind]+'" data-day-group="'+date+'" data-kind="'+e.kind+'" aria-label="'+esc(items.map(item=>item.title).join('、'))+'，'+date+'，'+items.length+'条记录" aria-controls="event-detail-row" aria-pressed="'+(pinnedDay===date)+'">'+nodeTitleMarkup(items)+eventArtwork(e)+'<svg class="pin-orbit" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="21"/></svg>'+(items.length>1?'<span class="day-count">'+items.length+'</span>':'')+'</button>';
 }).join('');
 return html+'<div class="axis-notes">'+axisNotes(start,days)+'</div><span class="today-marker" style="left:calc(80px + '+(T.index(today())-start+.5)+' * var(--time-scale))" aria-hidden="true"></span>';
}
function nodeTitleMarkup(items){
 if(visualScale<36)return '';
 const numbered=new Set(items.filter(item=>item.episode&&item.workId).map(item=>item.workId));
 const names=[...new Set(items.filter(item=>item.episode||!numbered.has(item.workId)).map(item=>{
  if(item.kind==='punishment')return '惩罚';
  return item.episode?item.title.replace(/ · 第(\d+)集$/, '$1'):item.title;
 }))];
 const capacity=Math.max(2,Math.floor(visualScale/axisVisualZoom(visualScale)/17));
 return '<span class="node-titles" aria-hidden="true">'+names.slice(0,capacity).map(name=>'<span>'+esc(name)+'</span>').join('')+'</span>';
}
function rebuildAxisWindow(scroll,track,center,transition=false){
 const morph=transition?captureAxisMorph(track):null;clearAxisProximity();
 const w=T.windowFor(center,visualScale,scroll.clientWidth),before=scroll.scrollLeft;
 recyclingAxis=true;track.dataset.start=T.date(w.start);track.dataset.days=String(w.days);track.dataset.detail=T.density(visualScale);track.dataset.aggregate=visualScale<.65?'year':'normal';track.dataset.titles=visualScale>=36?'true':'false';
 track.style.setProperty?.('--time-scale',visualScale+'px');track.style.setProperty?.('--visual-zoom',axisVisualZoom(visualScale));
 track.style.width='calc('+w.days+' * var(--time-scale) + 160px)';track.innerHTML=axisMarkup(track.dataset.start,w.days,center);
 scroll.scrollLeft=80+(center-w.start)*visualScale-scroll.clientWidth/2;
 const delta=scroll.scrollLeft-before;axisShift+=delta;if(axisPan?.scroll===scroll)axisPan.left+=delta;
 visualScrollLeft=scroll.scrollLeft;recyclingAxis=false;if(morph){morph.ghost.dataset.originScroll=String(before);playAxisMorph(track,morph,delta);}return delta;
}
function refreshAxisPaint(scroll,track,center=null){
 if(!window.CinemaPixel||!Number(track?.dataset.days)||!scroll?.clientWidth)return;
 const start=T.index(track.dataset.start),days=Number(track.dataset.days),first=start+(scroll.scrollLeft-80)/visualScale,last=first+scroll.clientWidth/visualScale,margin=scroll.clientWidth/visualScale*.15;
 if(!axisPaintRange||axisPaintRange.logicalStart!==start||(first<axisPaintRange.start+margin&&axisPaintRange.start>start)||(last>axisPaintRange.start+axisPaintRange.days-margin&&axisPaintRange.start+axisPaintRange.days<start+days)){
  clearAxisProximity();track.innerHTML=axisMarkup(track.dataset.start,days,center??(first+last)/2);
 }
}
function recycleAxisIfNeeded(){
 const scroll=$('.visual-scroll'),track=$('.visual-track');if(recyclingAxis||zoomFrame||!Number(track?.dataset.days)||!scroll?.clientWidth)return;
 if(nativeAxisScroll===scroll)return;
 const margin=scroll.clientWidth*1.2;
 if(scroll.scrollLeft<margin||scroll.scrollWidth-scroll.scrollLeft-scroll.clientWidth<margin){
  const center=T.index(track.dataset.start)+(scroll.scrollLeft+scroll.clientWidth/2-80)/visualScale;
  rebuildAxisWindow(scroll,track,center);
 }
}
function clearNativeAxisScroll(){
 clearTimeout(nativeAxisIdle);
 nativeAxisIdle=null;nativeAxisScroll=null;
}
function holdNativeAxisScroll(scroll){
 clearTimeout(nativeAxisIdle);
 nativeAxisScroll=scroll;
 nativeAxisIdle=setTimeout(()=>{
  clearNativeAxisScroll();
  if(scroll!==$('.visual-scroll'))return;
  recycleAxisIfNeeded();refreshAxisPaint(scroll,$('.visual-track'));updateVisualRange();
 },160);
}

function activityRows(entries){
 return `<ul class="activity-list">${entries.map(e=>`<li>
  <button type="button" class="activity-row" data-day-record="${esc(e.id)}" aria-expanded="false" aria-controls="activity-${esc(e.id)}">
   <span class="activity-kind">${labels[e.kind]}</span><strong>${esc(e.title)}</strong>
   <span class="daily-row-status"><span class="muted">${e.state==='plan'?'想做':''}</span><span class="activity-arrow" aria-hidden="true">›</span></span>
  </button>
  <div class="activity-fold" id="activity-${esc(e.id)}" inert><div class="activity-body"></div></div>
 </li>`).join('')}</ul>`;
}
function renderDaily(){
 const days=new Map();
 for(const e of visibleEvents().filter(e=>e.kind==='other').sort((a,b)=>b.date.localeCompare(a.date))){
  const day=e.date||eventDateLabel(e);
  if(!days.has(day))days.set(day,[]);
  days.get(day).push(e);
 }
 $('#main').innerHTML=heading('other',labels.other,addButton('记日常','data-quick-kind="other"','dark-button'))+
  ([...days].map(([day,events])=>`<section class="daily-group"><h2>${esc(day)}</h2>${activityRows(events)}</section>`).join('')||'<p class="muted">还没有日常记录。</p>');
 const expanded=selectedDetailId;
 selectedDetailId=null;
 if(expanded)selectDayRecord(expanded);
}
function renderSchedule(reset=false){
 clearNativeAxisScroll();
 LifeComposer.capture();
 clearDensityGhost();clearAxisProximity();
 finishScheduleEntrance();
 stopAxisMotion();stopZoomMotion();hideEventHover();
 const prior=$('.visual-scroll');if(!reset&&prior&&typeof prior.scrollLeft==='number')visualScrollLeft=prior.scrollLeft;
 const events=visibleEvents().sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 const anchor=visualFocus||today(),priorTrack=$('.visual-track'),priorCenter=!reset&&priorTrack?.dataset.start&&prior?.clientWidth?T.index(priorTrack.dataset.start)+(prior.scrollLeft+prior.clientWidth/2-80)/visualScale:null;
 const center=priorCenter??(T.index(anchor)+.5),window=T.windowFor(center,visualScale,prior?.clientWidth||1000),start=T.date(window.start),days=window.days;
 const maxLane=0,monthOffset=90;
 $('#main').innerHTML='<section class="visual-schedule" aria-label="所有内容的混合时间轴"><div class="visual-toolbar">'+
  '<button class="current-date" id="visual-today" aria-label="回到今天 '+today()+'"><span>今天</span><strong>'+today().slice(5).replace('-','.')+'</strong><small>'+today().slice(0,4)+'</small></button>'+
  '<div class="visual-controls">'+
  '<button type="button" id="day-note-open" class="icon-control" aria-label="今日留言" title="今日留言">'+visualIcon('message')+'</button>'+
  '<label class="icon-control date-control" aria-label="选择日期">'+visualIcon('calendar')+'<input id="visual-date" type="date" aria-label="跳转日期" value="'+anchor+'"></label>'+
  '<button class="icon-control" id="event-trash" aria-label="日程回收站">'+visualIcon('trash')+'</button>'+
  '</div></div>'+
  '<div class="visual-scroll" tabindex="0" aria-label="左右滑动时间轴"><div class="visual-track" data-start="'+start+'" data-days="'+days+'" data-density="'+(visualScale<29?'compact':'normal')+'" data-detail="'+T.density(visualScale)+'" style="--visual-zoom:'+axisVisualZoom(visualScale)+';--time-scale:'+visualScale+'px;--month-offset:'+monthOffset+'px;width:calc('+days+' * var(--time-scale) + 160px);height:calc(var(--axis-y) + var(--axis-tail, '+(monthOffset+46)+'px * var(--visual-zoom) + 24px));--axis-y:calc(var(--note-room, 0px) + var(--axis-base, 188px) + var(--axis-title-room, var(--title-space, 0px)) + '+(maxLane*46)+'px * var(--visual-zoom))">'+
  axisMarkup(start,days,center)+'</div></div>'+
  '<div class="event-detail-space"><section id="event-detail-row" class="event-detail-row" aria-label="活动概览" hidden></section><section id="schedule-plans" aria-label="计划与今日活动"></section></div></section>';
 $('.visual-track').dataset.aggregate=visualScale<.65?'year':'normal';
 $('.visual-track').dataset.titles=visualScale>=36?'true':'false';
 $('.visual-track').dataset.textSize=visualScale>=80?'large':'normal';
 $('.visual-track').style.setProperty?.('--title-space',visualScale>=36?'100px':'0px');
 if(pinnedDay)showEventDetail();else renderSchedulePlans();const scroller=$('.visual-scroll');if(scroller&&typeof scroller.scrollLeft==='number'){
  if(scroller.dataset)scroller.dataset.axisWidth=String(scroller.clientWidth);
  scroller.scrollLeft=Math.max(0,80+(center-window.start)*visualScale-scroller.clientWidth/2);
  scroller.addEventListener('touchstart',()=>{stopAxisMotion();stopZoomMotion();holdNativeAxisScroll(scroller);},{passive:true});
  scroller.addEventListener('touchmove',()=>holdNativeAxisScroll(scroller),{passive:true});
  scroller.addEventListener('scroll',()=>{
   if(recyclingAxis)return;
   if(nativeAxisScroll===scroller)holdNativeAxisScroll(scroller);
   else{recycleAxisIfNeeded();updateVisualRange();}
   refreshAxisPaint(scroller,$('.visual-track'));

   visualScrollLeft=scroller.scrollLeft;
  },{passive:true});
  updateVisualRange();
 }
 animateScheduleEntrance();
 popTodayNotes();
}
const columns=[['title','片名',224],['type','影视形式',95],['genre','类型',118],['status','状态',62],['puppy','puppy 的评价',222],['jammy','jammy 的评价',222],['year','年份',75],['dates','日程记录',144],['language','语言',100]];
function filmFormatOptions(selected){
 return FILM_FORMATS.map(format=>`<option value="${format}" ${format===selected?'selected':''}>${format}</option>`).join('');
}
function movieRows(works,board=false){
 if(!board&&(page!=='movie'||showTrash||selectMode))return works;
 const byWork=new Map();
 for(const event of visibleEvents()){
  if(!byWork.has(event.workId))byWork.set(event.workId,[]);
  byWork.get(event.workId).push(event);
 }
 return works.flatMap(work=>{
  const events=byWork.get(work.id)||[],groups=new Map(),dated=new Set();
  for(const e of events){
   if(!e.episode)continue;
   if(!groups.has(e.episode))groups.set(e.episode,[]);
   groups.get(e.episode).push(e);
   if(e.date)dated.add(e.date+'|'+e.state);
  }
  if(!groups.size)return [work];
  const rows=[...groups].sort(([a],[b])=>a-b).map(([episode,dates])=>{
   dates.sort((a,b)=>(a.date||'').localeCompare(b.date||''));
   const session=dates.filter(e=>e.state==='done').at(-1)||dates.at(-1);
   return {...work,episode,dates,session,reviews:session.reviews||{},status:session.state==='done'?'done':'want'};
  });
  const other=events.filter(e=>!e.episode&&!dated.has(e.date+'|'+e.state));
  if(other.some(e=>!board||e.state==='done'))rows.push({...work,dates:other});
  return rows;
 });
}
function libraryItems(){return movieRows(state.works.filter(w=>w.kind===page&&!!w.deleted===showTrash)).filter(w=>(libraryFilter==='all'||w.status===libraryFilter)&&(!librarySearch||(w.title+' '+(w.episode||'')+' '+w.en).toLowerCase().includes(librarySearch.toLowerCase()))&&(libraryYear==='all'||(libraryYear==='new'?w.year>=2010:w.year<2010&&w.year!=null))&&(libraryGenre==='all'||w.genre===libraryGenre)&&(!libraryType||normalizeFilmFormat(w.type)===libraryType)&&(libraryScore==='all'||(w.reviews?.[person]?.score!=null&&w.reviews[person].score>=Number(libraryScore)))).sort((a,b)=>sort==='year'?(b.year||0)-(a.year||0):sort==='title'?a.title.localeCompare(b.title,'zh'):0);}
function gameMomentImages(images,event){
 if(!images.length)return '';
 const slides=images.map((image,i)=>`<button type="button" data-game-moment-image="${esc(image.id)}" data-game-edit="${esc(event.id)}" aria-label="编辑${esc(event.title)}记录，第 ${i+1} 张图片"><img src="${esc(image.url)}" alt="" loading="lazy"></button>`).join('');
 return `<div class="game-photo-carousel" role="group" aria-label="游戏图片">
  <div class="game-moment-images">${slides}</div>
  ${images.length>1?`<div class="game-carousel-dots">${images.map((_,index)=>`<button type="button" data-game-slide="${index}" aria-label="查看第 ${index+1} 张"${index===0?' aria-current="true"':''}></button>`).join('')}</div>`:''}
 </div>`;
}
function moveGameCarousel(track,index){
 track.scrollTo({left:index*track.clientWidth,behavior:reducedMotion()?'auto':'smooth'});
}
const gameCarouselWheel=new WeakMap();
document.addEventListener('wheel',event=>{
 const track=event.target.closest?.('.game-moment-images');
 if(!track||event.ctrlKey||!event.deltaY||Math.abs(event.deltaX)>=Math.abs(event.deltaY)||track.children.length<2)return;
 const now=performance.now(),gesture=gameCarouselWheel.get(track);
 if(gesture&&now-gesture.at<160){gesture.at=now;event.preventDefault();return;}
 const next=Math.round(track.scrollLeft/track.clientWidth)+Math.sign(event.deltaY);
 if(next<0||next>=track.children.length)return;
 event.preventDefault();
 gameCarouselWheel.set(track,{at:now});
 moveGameCarousel(track,next);
},{passive:false});
document.addEventListener('scroll',event=>{
 const track=event.target;
 if(!track.matches?.('.game-moment-images')||!track.clientWidth)return;
 const index=Math.round(track.scrollLeft/track.clientWidth);
 for(const dot of track.parentElement.querySelectorAll('[data-game-slide]')){
  if(Number(dot.dataset.gameSlide)===index)dot.setAttribute('aria-current','true');
  else dot.removeAttribute('aria-current');
 }
},true);
function gameImagesForEvent(work,event,events){
 const exactDay=event.date&&event.state==='done'&&!event.deleted&&
  !events.some(item=>item.id!==event.id&&item.workId===work.id&&!item.deleted&&item.state==='done'&&item.date===event.date);
 return (work.gameImages||[]).filter(image=>image.eventId
  ?image.eventId===event.id
  :exactDay&&image.uploadDate===event.date);
}
function gameAverage(events,id){
 const scores=events.filter(e=>e.workId===id).flatMap(e=>Object.values(e.reviews||{}))
  .filter(r=>!r.hidden&&Number.isFinite(r.score)).map(r=>r.score);
 return scores.length?'均分 '+(scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1):'';
}
function momentGrades(event){
 return ['puppy','jammy'].map(owner=>{
  const review=event.reviews?.[owner],score=hallScore(review);
  const note=review&&!review.hidden?review.note:'';
  if(!score&&!note)return '';
  return '<section class="moment-review" data-owner="'+owner+'"><div><b>'+owner+'</b>'+
   (score?scoreChip(owner,score):'')+'</div>'+(note?'<p>'+esc(note)+'</p>':'')+'</section>';
 }).join('');
}
function renderGameMoments(){
 const works=new Map(state.works.filter(w=>w.kind==='game'&&!w.deleted).map(w=>[w.id,w]));
 const filter=works.get(gameFilterId);
 const events=visibleEvents().filter(e=>works.has(e.workId)&&(!filter||e.workId===filter.id)).sort((a,b)=>b.date.localeCompare(a.date));
 const chip=filter?`<button class="game-filter" id="clear-game-filter" aria-label="清除筛选，显示全部游戏" title="显示全部游戏">${esc(filter.title)} <span aria-hidden="true">×</span></button>`:'';
 const cards=events.map(e=>`<article class="game-moment" data-detail-event="${esc(e.id)}"><header><button type="button" data-game-edit="${esc(e.id)}">${esc(e.title)}</button><span class="muted">${esc(eventDateLabel(e))}${e.state==='plan'?' · 想玩':''}</span></header>${gameMomentImages(gameImagesForEvent(works.get(e.workId),e,events),e)}<div class="moment-grades">${momentGrades(e)}</div></article>`);
 const panel=libraryPanel('game',false);
 panel.innerHTML=`<div class="movie-panel-list game-moments">${chip}${cards.join('')||`<div class="empty-state"><h3>下一局，一起玩什么？</h3>${addButton('记录游戏瞬间','data-quick-kind="game"','secondary')}</div>`}<div class="summary"><span>计数 ${events.length}</span>${[...works.values()].filter(w=>events.some(e=>e.workId===w.id)).map(w=>`<span>${esc(w.title)} <span data-game-average="${esc(w.id)}">${gameAverage(events,w.id)}</span></span>`).join('')}</div></div>`;
}
function libraryCount(entries){return `${showTrash?'回收站 · ':''}${entries.length} ${entries.some(w=>w.episode)?'条':'部'}`;}
function libraryRows(){
 const entries=libraryItems(),ids=new Set(entries.map(w=>w.id));selected=new Set([...selected].filter(id=>ids.has(id)));const col=columns.filter(c=>!hiddenColumns.has(c[0])&&(page==='movie'||!['language','type'].includes(c[0])));
 return {entries,col};
}
function libraryResults(entries,col){
 const movie=page==='movie';
 const selection=selectMode?`<div class="selection-tools movie-selection">${movie?'<button type="button" id="movie-selection-exit">取消选择</button>':''}<span>${selected.size?'已选 '+selected.size+' 部':'选择要管理的作品'}</span><button data-select="all">全选</button><button data-select="invert">反选</button><button data-select="clear">清空</button>${selected.size?`<button type="button" class="danger" id="bulk-delete">${showTrash?'恢复':'移到回收站'}</button>`:''}</div>`:'';
 return selection+`${entries.length?`${libraryTable(entries,col)}`:`<div class="empty-state"><h3>${showTrash?'回收站是空的':state.works.some(w=>w.kind===page&&!w.deleted)?'没有匹配的作品':page==='book'?'下一本想一起读什么？':page==='game'?'下一局，一起玩什么？':'还没有作品'}</h3>${!showTrash?addButton('添加'+labels[page],`data-quick-kind="${page}"`,'secondary'):''}</div>`}`+(movie?'':`<div class="summary"><span>计数 ${entries.length}</span></div>`);
}
function searchLibrary(input){
 if(input.value===librarySearch)return;
 librarySearch=input.value;
 refreshLibraryResults(false);
}
function libraryFilterLabel(){
 const count=[libraryFilter!=='all',libraryYear!=='all',!!libraryType,libraryGenre!=='all',libraryScore!=='all',sort!=='default'].filter(Boolean).length;
 return count?'筛选 <span>'+count+'</span>':'筛选';
}
function refreshLibraryResults(animate=true){
 const results=$('#library-results');
 if(!results)return;
 const {entries,col}=libraryRows();
 const count=$('.movie-table-count');
 if(count)count.textContent=libraryCount(entries);
 const previous=results.querySelector('.table-wrap');
 const left=previous?.scrollLeft||0,top=previous?.scrollTop||0;
 results.innerHTML=libraryResults(entries,col);
 const table=results.querySelector('.table-wrap');
 if(table&&left)table.scrollLeft=left;
 if(table&&top)table.scrollTop=top;
 if(!animate)return;
 if(page==='movie')$('#library-refinement-toggle').innerHTML=libraryFilterLabel();
 if(!reducedMotion()){
  const target=table?.querySelector('tbody')||results.querySelector('.empty-state');
  target?.animate?.([{opacity:.62},{opacity:1}],{duration:175,easing:creationEase});
 }
}
document.addEventListener('compositionend',event=>{
 if(event.target.id==='library-search')searchLibrary(event.target);
});
function renderLibrary(){
 if(page==='game')return renderGameMoments();
 const {entries,col}=libraryRows();
 const filterSource=state.works.filter(w=>w.kind===page&&!!w.deleted===showTrash);const genres=[...new Set(filterSource.map(w=>w.genre).filter(Boolean))];
 const movie=page==='movie';
 const stateFilters=`<div class="chips">${['all',...workStatuses(page)].map(s=>`<button data-library-filter="${s}" class="${s===libraryFilter?'active':''}">${s==='all'?'全部':statusLabel(page,s)}</button>`).join('')}</div>`;
 const filters=`<select id="library-year" aria-label="年份筛选"><option value="all">全部年份</option><option value="new" ${libraryYear==='new'?'selected':''}>2010 年后</option><option value="old" ${libraryYear==='old'?'selected':''}>2010 年前</option></select>${page==='movie'?`<select id="library-type" aria-label="影视形式筛选"><option value="">全部影视形式</option>${filmFormatOptions(libraryType)}</select>`:''}<select id="library-genre" aria-label="类型筛选"><option value="all">全部类型</option>${genres.map(g=>`<option ${g===libraryGenre?'selected':''}>${esc(g)}</option>`).join('')}</select><select id="library-score" aria-label="个人评分筛选"><option value="all">我的评分</option>${[6,7,8,9].map(n=>`<option value="${n}" ${libraryScore===String(n)?'selected':''}>${n} 分以上</option>`).join('')}</select><select id="library-sort" aria-label="排序"><option value="default">默认排序</option><option value="year" ${sort==='year'?'selected':''}>年份 ↓</option><option value="title" ${sort==='title'?'selected':''}>名称 A–Z</option></select>`;
 const management=`<button type="button" id="selection-toggle">${selectMode?'取消选择':'选择作品'}</button><button type="button" id="columns-toggle" aria-expanded="${showColumns}">显示列</button><button type="button" id="trash-toggle">${showTrash?'返回片单':'回收站'}</button>`;
 const search=`<input id="library-search" type="search" aria-label="搜索${labels[page]}" placeholder="${movie?'搜片名':'搜书名'}" value="${esc(librarySearch)}">`;
 const toolbar=movie?`<div class="movie-table-toolbar"><span class="movie-table-count">${libraryCount(entries)}</span><label class="movie-table-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></svg>${search}</label><button type="button" id="library-refinement-toggle" aria-controls="library-refinement-fields" aria-expanded="${libraryRefinementsOpen}">${libraryFilterLabel()}</button><button type="button" id="movie-library-management" aria-controls="movie-library-management-panel" aria-expanded="${libraryManagementOpen}">管理</button></div>
 <div class="movie-table-options" id="library-refinement-fields" ${libraryRefinementsOpen?'':'hidden'}>${stateFilters}${filters}</div>
 <div class="movie-table-options movie-table-management" id="movie-library-management-panel" ${libraryManagementOpen?'':'hidden'}>${management}</div>`:
 `<div class="tools">${stateFilters}${search}<span class="spacer"></span><div class="library-refinements${libraryRefinementsOpen?' is-open':''}"><button type="button" id="library-refinement-toggle" class="secondary library-refinement-toggle" aria-controls="library-refinement-fields" aria-expanded="${libraryRefinementsOpen}">筛选</button><div class="library-refinement-fields" id="library-refinement-fields">${filters}<span class="tools-actions">${management}</span></div></div></div>`;
 const content=toolbar+`${showColumns?`<div class="column-anchor"><div class="column-menu">${columns.filter(c=>c[0]!=='title').map(c=>`<label><input type="checkbox" data-column="${c[0]}" ${hiddenColumns.has(c[0])?'':'checked'}> ${c[1]}</label>`).join('')}</div></div>`:''}`+`<div id="library-results">${libraryResults(entries,col)}</div>`;
 if(page==='movie'||page==='game'){
  const previous=$('.movie-panel-list'),table=$('.movie-panel .table-wrap');
  const [top,left]=previous?[table?.scrollTop||0,table?.scrollLeft||0]:movieListScroll;
  const panel=libraryPanel(page,false);
  panel.innerHTML=`<div class="movie-panel-list movie-table-list">${content}</div>`;
  const nextTable=panel.querySelector('.table-wrap');
  if(nextTable){nextTable.scrollLeft=left;nextTable.scrollTop=top;}
  return;
 }
 $('#main').innerHTML=heading(page,labels[page],addButton('添加'+labels[page],`data-quick-kind="${page}"`,'dark-button'))+content;
}
function libraryTable(entries,visibleColumns){
 return `<div class="table-wrap"><table class="library-table" role="table" aria-label="${labels[page]}片单">
  <colgroup>${selectMode?'<col style="width:36px">':''}${visibleColumns.map(([, ,width])=>`<col style="width:${width}px">`).join('')}</colgroup>
  <thead role="rowgroup"><tr role="row">${selectMode?'<th scope="col" role="columnheader">选</th>':''}${visibleColumns.map(([key,label])=>
   `<th scope="col" role="columnheader">${key==='title'?(page==='movie'?'片名':page==='book'?'书名':'游戏'):esc(label)}</th>`).join('')}</tr></thead>
  <tbody role="rowgroup">${entries.map(work=>`<tr role="row"${work.session?` data-session="${esc(work.session.id)}"`:''}>
   ${selectMode?`<td role="cell" data-library-cell="select"><label><input type="checkbox" data-select-work="${esc(work.id)}" aria-label="选择${esc(work.title)}" ${selected.has(work.id)?'checked':''}></label></td>`:''}
   ${visibleColumns.map(([key,label])=>`<td role="cell" data-library-cell="${key}"${key==='title'?' class="name-cell"':''}>
    ${['year','dates','puppy','jammy'].includes(key)?`<span class="library-cell-label">${key==='puppy'||key==='jammy'?key:esc(label)}</span>`:''}${libraryCell(work,key)}</td>`).join('')}</tr>`).join('')}</tbody>
 </table></div>`;
}
// Read-only history. Never use an earlier review as the draft or version for a new one.
let historySource,historyByWork;
function priorReviews(work,session,owner){
 if(work.deleted||!['movie','book'].includes(work.kind))return [];
 if(eventViewState!==state)visibleEvents();
 if(historySource!==eventViewCache){
  historySource=eventViewCache;
  historyByWork=new Map();
  for(const event of historySource){
   if(event.state!=='done'||!event.workId)continue;
   if(!historyByWork.has(event.workId))historyByWork.set(event.workId,[]);
   historyByWork.get(event.workId).push(event);
  }
 }
 const current=(session||work).reviews?.[owner];
 return (historyByWork.get(work.id)||[]).filter(e=>{
  if(e.id===session?.id||e.id===current?.reviewTarget)return false;
  if((e.episode||null)!==(session?.episode||null))return false;
  const r=e.reviews?.[owner];
  return r&&!r.hidden&&r.reviewTarget!=='work'&&(r.score!=null||r.note?.trim());
 }).sort((a,b)=>b.date.localeCompare(a.date));
}
function historyMarkup(work,session,owner,compact=false){
 const entries=priorReviews(work,session,owner);
 return (compact?entries.slice(0,1):entries).map(e=>{
  const review=e.reviews[owner],note=review.note?.trim();
  const stamp='<small class="muted">'+esc(eventDateLabel(e))+'</small>';
  const score=review.score!=null?scoreChip(owner,hallScore(review)):'';
  const text=note?(compact?`<details class="cell-note"><summary><span>${esc(note)}</span></summary></details>`:`<p>${esc(note)}</p>`):'';
  return `<div class="review-history-entry">${stamp} ${score}${text}</div>`;
 }).join('');
}
function libraryCell(w,key){
 if(key==='title'){
  const suffix=w.episode?' '+w.episode:w.dates?' · 未标集数':'';
  return `<button class="work-name" data-work="${esc(w.id)}"${w.session?` data-work-session="${esc(w.session.id)}" data-poster-episode="${w.episode||''}"`:''}>${esc(w.title+suffix)}<span class="original-name">${esc(w.en)}</span></button>`;
 }
 const btn=(value,extra='',eventId='')=>`<button type="button" class="cell-button ${extra}" data-edit-cell="${esc(w.id)}"${eventId?' data-cell-event="'+esc(eventId)+'"':''}>${value}</button>`;
 if(key==='dates'){
  const dates=w.dates||visibleEvents().filter(e=>e.workId===w.id).sort((a,b)=>a.date.localeCompare(b.date));
  const shown=w.session?dates.filter((e,i)=>!e.date||i===dates.findLastIndex(d=>d.date===e.date&&d.state===e.state)):dates;
  return shown.map(e=>btn((e.date?e.date.slice(5):eventDateLabel(e))+(w.session?'':episodeText(e))+(e.state==='plan'?' ○':''),'cell-date',e.id)).join('、')||'<span class="muted">—</span>';
 }
 if(key==='status'&&w.session)return btn('<span class="badge '+w.status+'">'+(w.session.state==='done'?'看过':'想看')+'</span>','',w.session.id);
 if(key==='status')return btn(`<span class="badge ${w.status}">${statusLabel(w.kind,w.status)}${w.finished?' · 已结束':''}</span>`);
 if(key==='puppy'||key==='jammy'){
  const r=w.reviews[key]||{};
  const history=r.score==null&&!r.note?.trim()?historyMarkup(w,w.session,key,true):'';
  if(r.hidden)return '<span class="cell-readonly muted">待揭晓</span>'+history;
  const value=r.score!=null?scoreChip(key,hallScore(r)):'—';
  const score=key===person?btn(value,r.score==null?'empty-score':'',w.session?.id):`<span class="cell-readonly">${value}</span>`;
  const note=r.note?.trim();
  return score+(note?`<details class="cell-note"><summary><span>${esc(note)}</span></summary></details>`:'')+history;
 }
 if(key==='type')return btn(esc(normalizeFilmFormat(w.type)));
 if(key==='genre'&&w.genre)return btn(`<span class="genre-text">${esc(w.genre)}</span>`);
 return btn(esc(w[key]||'—'));
}

function cellSpec(work,key,eventId){
 const choices=(items,label)=>items.map(v=>[String(v),label(v)]);
 if(key==='dates'){
  const event=state.events.find(e=>e.id===eventId&&e.workId===work.id&&!e.deleted);
  return event&&{value:event.date,type:'date',event};
 }
 if(eventId&&(key===person||key==='status')){
  const session=state.events.find(e=>e.id===eventId&&e.workId===work.id&&!e.deleted);
  if(!session)return;
  if(key==='status')return {session,value:session.state,options:[['plan','想看'],['done','看过']]};
  const review=session.reviews?.[person]||{};
  return {session,review,value:String(review.score??''),score:true};
 }
 if(key===person)return {value:String(work.reviews[person].score??''),score:true};
 if(key==='status')return {value:work.status,options:choices(workStatuses(work.kind),s=>statusLabel(work.kind,s))};
 if(key==='type')return {value:normalizeFilmFormat(work.type),options:choices(FILM_FORMATS,s=>s)};
 if(['year','genre','language'].includes(key))return {value:String(work[key]??'')};
}

function cellPatch(work,key,spec,value,note){
 value=value.trim();
 if(spec.event){
  if(!value)throw Error('请选择日期');
  return ['events',spec.event.id,{version:spec.event.version,date:value,dateIntent:'dated',...(value>today()?{state:'plan'}:{})}];
 }
 if(spec.score){
  if(value&&!/^(?:10(?:\.0)?|[0-9](?:\.\d)?)$/.test(value))throw Error('请输入 0–10 分，最多一位小数');
  if(work.reveal&&!note.trim())throw Error('请填写感想');
  const payload=reviewPayload(work,{score:value,note},(spec.review||work.reviews[person]).version);
  Object.assign(payload,reviewDestination(spec.review||work.reviews[person],spec.session?.id));
  return ['reviews',work.id,payload];
 }
 if(spec.session)return ['events',spec.session.id,{version:spec.session.version,state:value}];
 if(key==='year'&&value&&(!/^\d{4}$/.test(value)||Number(value)<1000||Number(value)>2100))throw Error('请输入 1000–2100 年');
 return ['works',work.id,{version:work.version,[key]:value}];
}

// Restore the original cell on cancellation. Save only the cell's field and version.
let activeCell=null;
const noteFolds=new WeakMap();
function toggleReviewText(event){
 const summary=event.target.closest?.('.library-table .cell-note > summary');
 if(!summary||!summary.animate||reducedMotion()||event.defaultPrevented)return;
 const details=summary.parentElement;
 event.preventDefault();
 const start=summary.getBoundingClientRect().height;
 noteFolds.get(summary)?.cancel();
 noteFolds.delete(summary);
 details.open=!details.open;
 summary.classList.remove('unclamped');
 const end=summary.getBoundingClientRect().height;
 if(Math.abs(start-end)<1)return;
 // Measure the folded height first, then clip the full text until the ellipsis returns.
 if(!details.open)summary.classList.add('unclamped');
 const motion=summary.animate([{height:start+'px',overflow:'clip'},{height:end+'px',overflow:'clip'}],
  {duration:details.open?270:185,easing:creationEase});
 noteFolds.set(summary,motion);
 motion.onfinish=motion.oncancel=()=>{
  if(noteFolds.get(summary)!==motion)return;
  summary.classList.remove('unclamped');
  noteFolds.delete(summary);
 };
}
document.addEventListener('click',toggleReviewText);
// Allow clicks on cell padding, but never guess which of multiple dates to edit.
document.addEventListener('click',event=>{
 if(event.target.closest('button,input,textarea,select,details,.cell-editor'))return;
 const cell=event.target.closest('td[data-library-cell]');
 if(!cell)return;
 const actions=cell.querySelectorAll('[data-edit-cell]');
 if(actions.length===1)editLibraryCell(actions[0]);
});
function settleReviewCell(cell,height){
 const result=document.createElement('div');
 result.className='cell-review-result';
 for(const node of [...cell.children])if(!node.matches('.library-cell-label'))result.append(node);
 cell.append(result);
 const easing='cubic-bezier(.22,1,.36,1)';
 const end=result.getBoundingClientRect().height;
 const fold=result.animate([{height:height+'px'},{height:end+'px'}],{duration:360,easing});
 const chip=result.querySelector('.movie-card-score')||result.querySelector('.cell-button');
 chip?.animate([
  {opacity:.3,transform:'translateY(4px) scale(.91)'},
  {opacity:1,transform:'translateY(0) scale(1.05)',offset:.56},
  {opacity:1,transform:'none'}
 ],{duration:370,easing:'cubic-bezier(.3,.85,.35,1)'});
 result.querySelector('.cell-note')?.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:280,delay:65,fill:'backwards',easing});
 fold.onfinish=()=>result.classList.remove('cell-review-result');
}
function editLibraryCell(button){
 if(activeCell&&!activeCell.box.isConnected)activeCell=null;
 if(!button.isConnected||busy)return;
 if(activeCell){
  if(activeCell.pending){activeCell.next=button;return;}
  if(activeCell.box.querySelector('textarea,.record-timing,[data-cell-state]')){
   if(activeCell.unchanged()){activeCell.cancel();return editLibraryCell(button);}
   activeCell.box.querySelector('textarea,[data-record-date-input],[data-cell-state]:checked')?.focus();
   return;
  }
  return;
 }
 const cell=button.closest('td'),key=cell.dataset.libraryCell;
 const work=state.works.find(w=>w.id===button.dataset.editCell);
 const spec=work&&cellSpec(work,key,button.dataset.cellEvent);
 if(!spec)return;
 const box=document.createElement('div');
 box.className='cell-editor';
 const attrs=`class="cell-input" aria-label="${esc(columns.find(c=>c[0]===key)[1])}"`;
 const review=spec.score?(spec.review||work.reviews[person]):null;
 const submit=spec.score;
 const dateEdit=key==='dates',stateEdit=key==='status'&&!!spec.session;
 const action=work.reveal?'提交评价':'保存评价';
 box.innerHTML=(dateEdit?recordTiming(spec.value,'',null,''):stateEdit?`<input class="cell-input" type="hidden">${recordStateChoices(spec.value,'cellState','data-cell-state')}`:submit?`<label class="cell-score-field"><span>评分</span><input ${attrs} type="text" maxlength="4" inputmode="decimal" placeholder="—"><span aria-hidden="true">/ 10</span></label>`:spec.options?`<select ${attrs}>${spec.options.map(([v,label])=>`<option value="${esc(v)}">${esc(label)}</option>`).join('')}</select>`:
  `<input ${attrs} type="${spec.type||'text'}" maxlength="${key==='year'||spec.score?4:200}" inputmode="${key==='year'?'numeric':spec.score?'decimal':'text'}">`)+
  (submit?'<textarea aria-label="感想" rows="2" maxlength="2000" placeholder="感想"></textarea><span class="cell-actions"><button type="button" class="cell-submit" aria-label="'+action+'" title="'+action+'"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10 4 4 8-8"/></svg></button><button type="button" class="cell-cancel" aria-label="取消" title="取消"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button></span>':'')+
  '<small role="alert"></small>';
 const field=box.querySelector('.cell-input,[data-record-date-input]'),error=box.querySelector('small'),note=box.querySelector('textarea');
 field.value=spec.value;
 if(note)note.value=review.note||'';
 const row=cell.closest('tr');
 const prior=Array.from(cell.querySelectorAll('[data-edit-cell]'));
 const original=cell.innerHTML;
 // Hide date separators along with their buttons without disturbing the mobile label.
 const label=cell.querySelector('.library-cell-label');
 cell.replaceChildren(...(label?[label,box]:[box]));
 const editor=activeCell={box,cancel:()=>close(false,false),
  unchanged:()=>field.value.trim()===spec.value&&(!note||note.value===(review.note||''))};
 function close(saved,focus){
  if(activeCell!==editor)return;
  activeCell=null;
  if(!box.isConnected)return;
  if(saved){
   const height=submit&&box.animate&&!reducedMotion()?box.getBoundingClientRect().height:0;
   const source=state.works.find(w=>w.id===work.id);
   const updated=row.dataset?.session?movieRows([source]).find(w=>w.dates?.some(e=>e.id===row.dataset.session)):source;
   if(!updated)return;
   if(updated.session)row.dataset.session=updated.session.id;
   const changed=updated.session&&['dates','status'].includes(key)?['dates','status','puppy','jammy']:[key];
   if(updated.session&&['genre','type','year','language'].includes(key)){
    for(const other of document.querySelectorAll('tr[data-session]')){
     if(other===row||!other.querySelector('[data-work="'+work.id+'"]'))continue;
     const td=other.querySelector('[data-library-cell="'+key+'"]');
     if(td)td.innerHTML=(td.querySelector('.library-cell-label')?.outerHTML||'')+libraryCell(updated,key);
    }
   }
   if(spec.event&&!updated.session)changed.push('status');
   if(submit&&work.reveal)changed.push(person==='puppy'?'jammy':'puppy');
   for(const k of changed){
    const td=row.querySelector('[data-library-cell="'+k+'"]');
    if(td)td.innerHTML=(td.querySelector('.library-cell-label')?.outerHTML||'')+libraryCell(updated,k);
   }
   if(height)settleReviewCell(cell,height);
  }else cell.innerHTML=original;
  if(editor.next?.isConnected)return editLibraryCell(editor.next);
  if(saved&&spec.event){
   const dateButton=Array.from(cell.querySelectorAll('[data-cell-event]')).find(b=>b.dataset.cellEvent===spec.event.id);
   if(focus)dateButton?.focus({preventScroll:true});
   return;
  }
  if(focus)(cell.querySelectorAll('[data-edit-cell]')[prior.indexOf(button)]||cell.querySelector('button'))?.focus({preventScroll:true});
 }
 async function save(focus=false){
  if(activeCell!==editor||editor.pending)return;
  if(editor.unchanged()&&(!submit||!work.reveal||review.submitted))return close(false,focus);
  try{
   const [resource,id,body]=cellPatch(work,key,spec,field.value,note?.value??review?.note??'');
   editor.pending=true;
   error.textContent='';
   box.setAttribute('aria-busy','true');
   field.disabled=true;
   if(note)note.disabled=true;
   const owner=person;
   await api('/api/'+resource+'/'+encodeURIComponent(id),'PATCH',body);
   if(owner!==person)return;
   await refresh(false);
   if(owner!==person)return;
   if(submit&&box.isConnected&&box.animate&&!reducedMotion()){
    box.dataset.saved='true';
    const exit=box.animate([{opacity:1},{opacity:0,transform:'translateY(-2px)'}],
     {duration:150,easing:'cubic-bezier(.55,0,1,.45)',fill:'forwards'});
    await exit.finished.catch(()=>{});
   }
   if(owner===person)close(true,focus);
  }catch(err){
   editor.pending=false;
   editor.next=null;
   box.removeAttribute('aria-busy');
   field.disabled=false;
   if(note)note.disabled=false;
   error.textContent=err.message;
   if(box.isConnected)(stateEdit?box.querySelector('[data-cell-state]:checked'):field)?.focus({preventScroll:true});
  }
 }

 box.addEventListener('keydown',event=>{
  if(event.isComposing||editor.pending)return;
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(false,true);}
  if(event.key==='Enter'&&event.target===field&&!spec.options){event.preventDefault();if(submit)note.focus();else save(true);}
 });
 if(submit){
  box.querySelector('.cell-submit').onclick=()=>save(true);
  box.querySelector('.cell-cancel').onclick=()=>{if(!editor.pending)close(false,true);};
 }else if(dateEdit||stateEdit){
  box.addEventListener('focusout',event=>{
   if(event.relatedTarget&&!box.contains(event.relatedTarget)&&!editor.pending&&editor.unchanged())close(false,false);
  });
  if(dateEdit)field.addEventListener('change',()=>save(true));
  else box.addEventListener('change',event=>{field.value=event.target.value;save(true);});
 }else{
  field.addEventListener('blur',()=>save());
  if(spec.options||spec.event)field.addEventListener('change',()=>save(true));
 }
 (dateEdit?box.querySelector('[data-record-date][aria-pressed=true]')||box.querySelector('[data-record-date]'):stateEdit?box.querySelector('[data-cell-state]:checked'):field)?.focus({preventScroll:true});
 if(field.type==='text')field.select();
 if(spec.options&&!stateEdit){try{field.showPicker?.();}catch{/* Keyboard and native controls remain available. */}}
}
function balance(p){return state.chances.filter(c=>c.owner===p).reduce((n,c)=>n+c.count-c.spent,0);}
function renderPunishments(){const pending=state.demands.filter(d=>d.state==='requested'),done=state.demands.filter(d=>d.state==='done');$('#main').innerHTML=heading('punishment','惩罚',`<div class="movie-heading-actions"><button type="button" class="secondary" data-page="punishment/evidence">证据</button>${addButton('记一次机会','id="grant-open"','dark-button')}</div>`)+`<div class="punishment-balance">${['puppy','jammy'].map(p=>`<section class="balance-panel"><div><h3>${p} → ${p==='puppy'?'jammy':'puppy'}</h3><p>未使用的机会</p><button class="secondary tiny-button" data-use-chance="${p}" ${p!==person||!balance(p)?'disabled':''}>提出要求</button>${p!==person?'<span class="muted"> 切换本人身份后使用</span>':''}</div><div class="number">${balance(p)}<span class="muted"> 次</span></div></section>`).join('')}</div><h3 class="section-heading">已提出要求 <span class="muted">${pending.length}</span></h3><div class="demands">${pending.map(d=>demandCard(d)).join('')||'<p class="muted">还没有待完成的要求。</p>'}</div><h3 class="section-heading">已完成 <span class="muted">${done.length}</span></h3><div class="demands">${done.map(d=>demandCard(d)).join('')||'<p class="muted">暂无已完成的要求。</p>'}</div><h3 class="section-heading">机会获得记录</h3>${state.chances.length?state.chances.map(c=>`<div class="plan-row"><span class="muted">${c.date}</span><span class="title">${c.owner} 获得 ${c.count} 次机会${c.reason?' · '+esc(c.reason):''}</span><span class="muted">已用 ${c.spent} 次</span></div>`).join(''):'<p class="muted">暂无机会记录。</p>'}`;}
function renderEvidencePanel(){
 $('#main').innerHTML=heading('punishment','惩罚','<button type="button" class="secondary" data-page="punishment">返回惩罚</button>')+'<div class="movie-panel is-showing-posters" id="evidence-panel"></div>';
 return $('#evidence-panel');
}
function evidenceStatus(d){return d.state==='done'?'已完成':d.evidence?.length?'待确认':d.returnedEvidence?.length?'待重做':'待上传证据';}
function evidenceUpload(d){
 const canUpload=d.state!=='done'&&d.target===person;
 const images=[...(d.evidence||[]),...(d.returnedEvidence||[])];
 if(!images.length&&!canUpload)return '';
 const previews=images.map((image,index)=>{
  const returned=index>=(d.evidence?.length||0);
  const label=(returned?'已打回的证据':'证据')+' '+(index+1);
  return `<span class="record-thumb evidence-thumb">
   <button class="thumb-open" type="button" data-view-evidence="${esc(d.id)}" data-evidence-image="${esc(image.id)}" aria-label="查看${label}" title="查看${label}">
    <img src="${esc(image.url)}" alt="" loading="lazy">${returned?'<small>已打回</small>':''}
   </button>
   ${canUpload&&!returned&&d.evidence.length>1?coverButton('evidence',d.id,image.id,index===0):''}
   ${canUpload&&!returned?`<button type="button" data-remove-photo="${esc(image.url)}" aria-label="删除这张证据">×</button>`:''}
  </span>`;
 }).join('');
 return `<div class="game-image-upload evidence-upload">
  ${previews}
  ${canUpload?`<label class="game-image-action evidence-add" title="选择、拖入或粘贴证据">${visualIcon('plus')}<small>${images.length?'加证据':'拖入或粘贴'}</small><input type="file" aria-label="上传证据" accept="${imageAccept}" multiple data-evidence-upload="${esc(d.id)}"></label><span class="game-image-status" role="status"></span>`:''}
 </div>`;
}
function demandCard(d){
 return `<section class="demand-card" data-demand-card="${esc(d.id)}" ${d.state!=='done'&&d.target===person?'tabindex="0"':''}>
  <header><span class="demand-byline">${esc(d.owner)} → ${esc(d.target)}</span><span class="demand-status" data-demand-status data-state="${d.state==='done'?'done':d.evidence?.length?'review':'pending'}">${evidenceStatus(d)}</span></header>
  <p class="demand-title">${esc(d.title)}</p><div class="demand-date">${esc(d.date||'日期待定')}</div>
  ${activityEvidence(d)}
 </section>`;
}
function evidenceDetails(d,image){
 const returned=d.returnedEvidence?.some(item=>item.id===image.id);
 return `<section class="hall-review evidence-review"><header><h2>证据详情</h2><span class="badge ${d.state==='done'?'done':'active'}">${returned?'已打回':evidenceStatus(d)}</span></header><p>${esc(d.title)}</p><p class="muted">${d.target} 上传 · ${new Date(image.uploadedAt).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})}</p>${!returned&&d.state!=='done'&&d.owner===person?`<button type="button" class="dark-button" data-complete-demand="${esc(d.id)}" data-evidence-version="${d.version}">确认完成</button><button type="button" class="secondary" data-redo-demand="${esc(d.id)}" data-evidence-version="${d.version}">打回重做</button>`:''}</section>`;
}
const evidenceRetries=new WeakMap();
async function uploadEvidenceFiles(input,files){
 if(busy)return;
 const id=input.dataset.evidenceUpload,owner=person;
 const d=state.demands.find(item=>item.id===id);
 if(!d)return;
 const container=input.closest('.evidence-upload'),status=container.querySelector('[role=status]');
 let pending=evidenceRetries.get(input);
 container.querySelector('[data-retry-evidence]')?.remove();
 busy=true;input.disabled=true;
 try{
  status.textContent='正在处理图片…';
  if(files){
   const remaining=18-(d.evidence?.length||0);
   if(files.length>Math.min(3,remaining))throw Error(remaining<3?`还可上传 ${remaining} 张证据。`:'一次最多上传 3 张证据。');
   pending=[];
   for(const file of files)pending.push({imageId:newRequestId(),jpeg:await imageToJpeg(file)});
   evidenceRetries.set(input,pending);
  }
  if(!pending?.length||owner!==person)return;
  status.textContent='正在上传…';
  const updated=await api('/api/demands/'+encodeURIComponent(id)+'/evidence','POST',{images:pending});
  evidenceRetries.delete(input);
  if(owner===person)updateEvidencePanels(updated);
 }catch(error){
  status.textContent=imageUploadError(error);
  if(pending?.length&&evidenceRetries.get(input)===pending){
   const retry=document.createElement('button');retry.type='button';retry.className='secondary';retry.dataset.retryEvidence='';retry.textContent='重试上传';container.append(retry);
  }
 }finally{input.value='';input.disabled=false;busy=false;}
}
function updateEvidencePanels(demand){
 state.demands=state.demands.map(item=>item.id===demand.id?demand:item);
 for(const panel of document.querySelectorAll('[data-evidence-panel]')){
  if(panel.dataset.evidencePanel!==demand.id)continue;
  const focused=panel.contains(document.activeElement);
  panel.innerHTML=evidenceUpload(demand);
  const badge=panel.closest('.demand-card')?.querySelector('[data-demand-status]');
  if(badge){
   const changed=badge.textContent!==evidenceStatus(demand);
   badge.textContent=evidenceStatus(demand);
   badge.dataset.state=demand.state==='done'?'done':demand.evidence?.length?'review':'pending';
   if(changed&&!reducedMotion())badge.animate?.([{opacity:.35,scale:'.94'},{opacity:1,scale:'1'}],{duration:240,easing:creationEase});
  }
  if(focused)panel.querySelector('input,button')?.focus({preventScroll:true});
 }
}
function openYearGift(){
 if(!person||!window.YearGift)return;
 window.YearGift.open({events:visibleEvents(),works:state.works,demands:state.demands,person,personPoster,gameImagesForEvent});
}
function renderStats(){
 const year=new Date().getFullYear(),events=visibleEvents().filter(e=>e.state==='done'&&e.date.startsWith(String(year))),works=state.works.filter(w=>!w.deleted),unique=new Set(events.map(e=>e.workId).filter(Boolean));
 const months=Array(12).fill(0);
 for(const event of events)months[Number(event.date.slice(5,7))-1]++;
 const peak=Math.max(1,...months);
 $('#main').innerHTML=heading('stats',year+' 年度回顾')+`<div class="stats-grid">${[['已做记录',events.length],['一起做过',events.filter(e=>e.participants===3).length],['不同作品',unique.size],['完成要求',state.demands.filter(d=>d.state==='done'&&d.completedAt?.startsWith(String(year))).length]].map(([label,n])=>`<section class="stat-panel"><span class="muted">${label}</span><strong>${n}</strong></section>`).join('')}</div><h3>每个月留下的记录</h3><div class="stats-bars">${Array.from({length:12},(_,i)=>{const count=months[i];return `<div class="bar"><span>${count}</span><i style="height:${Math.max(2,Math.round(128*count/peak))}px"></i>${i+1}月</div>`;}).join('')}</div><div class="summary">${['movie','book','game','other'].map(k=>`<span><span class="category-inline-icon" aria-hidden="true">${categoryArtwork(k)}</span> ${labels[k]} ${events.filter(e=>e.kind===k).length} 次</span>`).join('')}</div><h3 class="section-heading">我们给过的评分</h3><div class="punishment-balance">${['puppy','jammy'].map(p=>{const scores=works.map(w=>w.reviews[p]).filter(r=>!r.hidden&&r.score!=null);return `<section class="balance-panel"><div><h3>${p}</h3><p>${scores.length} 个可见评分</p></div><div class="number">${scores.length?(scores.reduce((n,r)=>n+r.score,0)/scores.length).toFixed(1):'—'}</div></section>`;}).join('')}</div><h3 class="section-heading">这一年的作品</h3>${works.filter(w=>unique.has(w.id)).map(w=>`<div class="plan-row"><span class="category-inline-icon" aria-hidden="true" style="color:${colors[w.kind]}">${eventArtwork(w)}</span><button class="title" data-work="${w.id}">${esc(w.title)}</button><span class="muted">${labels[w.kind]}</span></div>`).join('')}`;}
let modalReturnFocus=null;
// Animate only creation flows. Never delay showing a dialog or moving focus.
let pointerMotion=false;
const creationEase='cubic-bezier(.23,1,.32,1)';
function allowCreationMotion(){
 return pointerMotion&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
document.addEventListener('keydown',()=>{pointerMotion=false;},true);
document.addEventListener('pointerdown',()=>{pointerMotion=true;},true);

function enterCreation(dialog,wasOpen){
 if(wasOpen||!allowCreationMotion()||!dialog.animate)return;
 const creation=dialog.querySelector?.('#quick-form,.quick-category-grid,#quick-grant,#grant-form,#demand-form');
 dialog.classList?.toggle('creation-enter',!!creation);
 const body=dialog.querySelector('.modal-body');
 dialog.animate([{opacity:0,transform:'translateY(16px) scale(.976)'},{opacity:1,transform:'none'}],
  {duration:285,easing:creationEase});
 if(!creation)return;
 const rows=body.querySelectorAll(':scope > h2, :scope > form > :is(#quick-content,.form-group,.form-row,.form-footer,details), .quick-category-grid > button, :scope > .segmented');
 for(const [i,row] of rows.entries()){
  row.animate([{opacity:0,filter:row.offsetHeight<160?'blur(2px)':'none',transform:'translateY(7px)'},{opacity:1,transform:'none'}],
   {duration:205,delay:Math.min(i,4)*30,easing:creationEase,fill:'backwards'});
 }
}

// Animate only explicit interactions. Background sync and typing stay still.
const folds=new WeakMap();
function foldOptions(node,open){
 if(reducedMotion()||!node.animate){
  folds.get(node)?.cancel();
  folds.delete(node);
  node.hidden=!open;
  return;
 }
 const height=node.getBoundingClientRect().height;
 const startOpacity=height?getComputedStyle(node).opacity:0;
 folds.get(node)?.cancel();
 node.hidden=false;
 const target=open?node.getBoundingClientRect().height:0;
 const motion=node.animate([
  {height:height+'px',opacity:startOpacity,overflow:'clip',paddingBlock:height?'9px':'0px'},
  {height:target+'px',opacity:open?1:0,overflow:'clip',paddingBlock:open?'9px':'0px'}
 ],{duration:open?320:190,easing:creationEase});
 folds.set(node,motion);
 motion.onfinish=()=>{
  if(folds.get(node)!==motion)return;
  node.hidden=!open;
  folds.delete(node);
 };
}
function revealItems(root,selector,direction=0){
 if(reducedMotion()||!root?.querySelectorAll)return;
 const items=root.querySelectorAll(selector);
 for(let i=0;i<Math.min(6,items.length);i++){
  const item=items[i];
  const offset=direction?'translateX('+direction*10+'px)':'translateY(7px)';
  item.animate?.([{opacity:0,transform:offset,filter:item.offsetHeight<180?'blur(3px)':'none'},
    {opacity:1,transform:'none',filter:'none'}],
    {duration:265,delay:20*i,fill:'backwards',easing:creationEase});
 }
}

function modal(content){
 const dialog=$('#modal');
 const wasOpen=dialog.open;
 if(!dialog.open)modalReturnFocus=document.activeElement;
 hideEventHover();
 dialog.removeAttribute?.('aria-label');dialog.removeAttribute?.('aria-labelledby');
 dialog.innerHTML=`<div class="modal-body"><button type="button" class="close-modal" data-close-dialog aria-label="关闭窗口" title="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>${content}</div>`;
 const heading=dialog.querySelector?.('h2');
 if(heading){if(!heading.id)heading.id='dialog-title';dialog.setAttribute('aria-labelledby',heading.id);}
 if(!dialog.open)dialog.showModal();
 enterCreation(dialog,wasOpen);
}
function openQuickCategory(d=today()){
 searchAbort?.abort();searchSequence++;quickDate=d;quickKind=null;
 modal('<h2>做什么？</h2><p class="modal-subtitle">'+esc(d)+'</p><div class="quick-category-grid">'+
 ['movie','book','game','other','punishment'].map(k=>'<button type="button" data-quick-category="'+k+'"><span>'+eventArtwork({kind:k})+'</span>'+labels[k]+'</button>').join('')+'</div>');
}
function quickReviewAvailable(date=quickDate,status=quickState){
 return status==='done'&&!!date&&date<=today();
}
function syncQuickReview(){
 const review=$('#modal .quick-work-review');
 if(review)review.hidden=review.disabled=!quickReviewAvailable();
}
function openQuick(kind=page==='daily'?'other':page==='book'||page==='game'?page:'movie',d=today(),workId=''){
 searchAbort?.abort();searchSequence++;candidateSource=null;selectedDouban=null;candidates=[];
 quickKind=kind;quickPeople=3;quickDate=d;quickState=d>today()?'plan':'done';
 const back='<button type="button" class="quick-back" id="quick-back">‹ 返回选择</button>';
 if(kind==='punishment'){
  modal(`${back}<h2>惩罚</h2><p class="modal-subtitle">${esc(d)}</p><div class="segmented">${addButton('获得一次机会','id="quick-grant"','secondary')}<button type="button" id="quick-demand" ${balance(person)?'':'disabled'}>提出要求（剩 ${balance(person)} 次）</button></div>`);
  return;
 }
 modal(`${back}<h2>${kind==='game'?'记录游戏瞬间':labels[kind]}</h2>
 <form id="quick-form" class="quick-record-form">
  ${kind==='movie'?'<div id="quick-content"></div>':`<div class="quick-record-heading">${quickAttachment(kind)}<div id="quick-content"></div></div>`}
  ${kind!=='other'?`<fieldset class="work-review quick-work-review" ${quickReviewAvailable()?'':'hidden disabled'}>
   <div class="work-row review-heading"><h3>我的评价</h3></div>
   ${workScoreField('quick-review-score','reviewScore')}
   ${workReviewNote()}
  </fieldset>`:`<section class="work-review">
   <h3>备注</h3>
   ${workReviewNote('','备注')}
  </section>`}
  <div class="form-footer quick-record-footer">
   ${recordTiming(d,quickState)}
   <p class="form-error" role="alert"></p>
   <button type="submit" class="dark-button">保存</button>
  </div>
 </form>`);
 quickContent(workId);
 if(kind==='movie'){
  enableFilmFormatDrag($('#quick-content .film-formats > div'));
  updateQuickEpisode();
  if(workId)fitMovieTitle($('#new-work-title'),true);
 }
}
function quickContent(workId=''){
 candidateSource=null;selectedDouban=null;const kind=quickKind;
 const options=state.works.filter(w=>w.kind===kind&&!w.deleted);if(kind==='game'){const recent=id=>visibleEvents().filter(e=>e.workId===id).map(e=>e.date).sort().at(-1)||'';options.sort((a,b)=>recent(b.id).localeCompare(recent(a.id)));}
 const movie=kind==='movie'?options.find(w=>w.id===workId):null;
 $('#quick-content').innerHTML=kind==='other'?'<div class="form-group"><label for="event-title">什么事</label><input id="event-title" name="title" required maxlength="160" placeholder="例如：散步、做饭、出门逛逛"></div>':`${kind==='movie'?`<input type="hidden" name="workId" id="work-select" value="${esc(movie?.id||'')}">`:`<div class="form-group">${kind!=='game'||options.length?`<label for="${kind==='game'?'new-work-title':'work-select'}">${kind==='game'?'已有游戏':'作品'}</label>`: ''}${kind==='game'&&options.length?`<div class="game-reuse-tags">${options.map(w=>`<button type="button" data-reuse-game="${esc(w.id)}" aria-pressed="${w.id===workId}" class="game-reuse-tag ${w.id===workId?'active':''}">${esc(w.title)}</button>`).join('')}${addButton('新游戏',`data-reuse-game="" aria-pressed="${!workId}"`,'game-reuse-tag'+(!workId?' active':''))}</div>`:''}<select id="work-select" name="workId" ${kind==='game'?'hidden':''}><option value="">＋ 新${kind==='book'?'书':kind==='game'?'游戏':'作品'}</option>${options.map(w=>`<option value="${w.id}" ${w.id===workId?'selected':''}>${esc(w.title)}${w.year?' · '+w.year:''}　${statusLabel(kind,w.status)}</option>`).join('')}</select></div>`}<div id="new-work-fields" ${workId&&!movie?'hidden':''}>${kind==='movie'?`<div class="quick-film-heading">${quickAttachment(kind)}<div class="quick-film-fields">${filmFormatChoices(movie?normalizeFilmFormat(movie.type):'电影')}`:''}<div class="form-group"><label for="new-work-title">${kind==='book'?'书名':kind==='game'?'游戏名':'片名'}</label>${kind==='movie'?'<div class="movie-title-control"><div class="movie-title-row">':''}<input id="new-work-title" name="workTitle" autocomplete="off" maxlength="160" value="${esc(movie?.title||'')}" ${workId&&!movie?'':'required'}>${kind==='movie'?`<div id="quick-episode" aria-hidden="true">${episodeField('',true)}</div></div><div class="movie-suggestions" hidden></div></div>`:''}</div>${kind==='movie'?'</div></div><div class="segmented"><button type="button" data-source-search="all">查找版本并补全资料</button></div><p class="form-status" id="lookup-status"></p><div id="source-candidates" class="candidate-list"></div>':''}${kind==='game'?'':`<details><summary>作品资料</summary><div class="metadata-grid" style="margin-top:12px">${[['en','原名 / 英文名'],['year','年份'],['director',kind==='book'?'作者':kind==='game'?'开发者':'导演'],['genre','类型标签'],['language','语言'],['country','地区']].map(([key,label])=>`<label>${label}<input name="${key}" ${key==='year'?'type="number" min="1000" max="2100"':'maxlength="200"'}></label>`).join('')}</div></details>`}</div>`;
}
function selectQuickGame(id){
 const work=state.works.find(w=>w.id===id&&w.kind==='game'&&!w.deleted);if(id&&!work)return;
 $('#work-select').value=work?.id||'';$('#new-work-fields').hidden=!!work;$('#new-work-title').required=!work;
 document.querySelectorAll('[data-reuse-game]').forEach(b=>{const active=b.dataset.reuseGame===(work?.id||'');b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
 candidateSource=null;selectedDouban=null;
}
function combineSources(douban,other){
 const result=douban.slice();
 for(const item of other){
  const index=result.findIndex(c=>c.source==='douban'&&c.title===item.title&&item.year&&Number(c.year)===Number(item.year)&&(!c.director||!item.director||c.director===item.director));
  if(index<0){result.push(item);continue;}
  const primary=result[index];
  result[index]={...item,...Object.fromEntries(Object.entries(primary).filter(([,value])=>value!=null&&value!=='')),source:'douban',id:primary.id};
 }
 return result;
}
async function searchSource(){
 const q=$('#new-work-title').value.trim(),status=$('#lookup-status'),list=$('#source-candidates');
 if(!q)return status.textContent='先填片名，再点击查找。';
 searchAbort?.abort();
 searchAbort=new AbortController();
 const version=++searchSequence;
 candidates=[];
 list.innerHTML='';
 status.textContent='查找中…';
 async function lookup(source){
  const path=source==='douban'?'/api/douban/search?q=':'/api/metadata/search?q=';
  const r=await fetch(path+encodeURIComponent(q),{signal:searchAbort.signal,headers:preview?{'X-Preview-Person':person}:{}});
  if(!r.ok)return [];
  const data=await r.json();
  return (data.results||[]).map(c=>({...c,source}));
 }
 const results=await Promise.all(['douban','wiki'].map(source=>lookup(source).catch(()=>[])));
 if(version!==searchSequence)return;
 candidates=combineSources(...results);
 status.textContent=candidates.length?'请选择正确版本。':'未找到资料，可以手动保存。';
 list.innerHTML=candidates.map((c,i)=>`<button type="button" class="candidate" data-source-candidate="${i}"><strong>${esc(c.title)} · ${esc(c.year||'年份待补充')}</strong><small>${c.source==='douban'?'豆瓣':'其他资料'} · ${esc(c.en||c.director||'')}</small></button>`).join('');
}
function chooseSource(index){const c=candidates[index];if(!c)return;const form=$('#quick-form'),n=normalizeFilmMetadata(c);const currentYear=form.elements.year.value;if(currentYear&&n.year&&Number(currentYear)!==n.year){$('#lookup-status').textContent='年份不一致，请先核对版本。';return;}if(form.querySelector('#quick-episode'))form.elements.workId.value='';candidateSource={...c};selectedDouban=c.source==='douban'?{...c}:null;for(const key of ['en','year','director','genre','language','country'])if(!form.elements[key].value&&n[key]!=null)form.elements[key].value=n[key];if(n.type&&form.elements.type&&form.elements.type.value==='电影'){form.elements.type.value=n.type;updateQuickEpisode();}$('#source-candidates').innerHTML='';$('#lookup-status').textContent=c.source==='douban'?'已关联豆瓣版本并补全资料。':'已补全资料。';}
async function saveQuick(form){const values=Object.fromEntries(new FormData(form)),payload={kind:quickKind,date:values.date,participants:3,state:quickState,note:values.note||''};if(values.episode)payload.episode=Number(values.episode);if(values.workId)payload.workId=values.workId;else if(quickKind==='other')payload.title=values.title;else{payload.workTitle=values.workTitle;for(const key of ['en','year','director','genre','language','country','type'])payload[key]=values[key];if(selectedDouban)payload.douban={id:selectedDouban.id,rating:selectedDouban.rating??null,checkedAt:selectedDouban.checkedAt||'',ratingNote:selectedDouban.notice||'豆瓣资料快照，非实时'};if(candidateSource?.nameSourceUrl)payload.nameSourceUrl=candidateSource.nameSourceUrl;}const images=form.querySelector('#quick-game-images,#quick-poster');
 if(quickKind!=='other'){
  if(quickReviewAvailable(values.date)){
   payload.reviewNote=values.note||'';
   if(values.reviewScore)payload.reviewScore=values.reviewScore;
  }
  delete payload.note;
 }
 if(images&&(images.files.length||quickImageJobs.has(form)))return saveQuickWithImages(form,payload,images);
 await mutate('/api/events','POST',payload);
}
function lockImageRetry(form){
 // The event is already saved. Only the remaining attachment request may be retried.
 for(const field of form.querySelectorAll?.('input,textarea,select,button:not([type=submit]):not([data-composer="date-save"])')||[])field.disabled=true;
 const kind=form.closest?.('.composer-panel')?.querySelector('.composer-kind');
 if(kind)kind.disabled=true;
 const retry=form.querySelector('[type=submit],[data-composer="date-save"]');
 if(retry)retry.textContent='重试上传图片';
}
async function saveQuickWithImages(form,payload,input,composer=false){
 if(busy)return;
 const status=input.closest('.game-image-upload').querySelector('[role=status]'),error=form.querySelector('.form-error'),submit=form.querySelector('[type=submit],[data-composer="date-save"]')||{};
 const owner=person,poster=payload.kind==='movie';
 input.disabled=true;
 let job=quickImageJobs.get(form);
 busy=true;submit.disabled=true;error.textContent='';
 try{
  if(!job){
   const existing=state.works.find(w=>w.id===payload.workId)?.gameImages?.length||0;
   status.textContent='正在处理图片…';
   const pending=poster?await imageToJpeg(input.files[0]):await prepareGameImages([...input.files],30-existing);
   if(!form.isConnected||person!==owner)return;
   const event=await api('/api/events','POST',payload);
   job={workId:event.workId,eventId:event.id,event,pending,owner};
   quickImageJobs.set(form,job);
  }
  if(owner!==job.owner)throw Error('请切换回原账号。');
  if(poster){
   status.textContent='正在上传海报…';
   await refresh(false);
   if(person!==owner)throw Error('账号已切换。');
   const work=state.works.find(w=>w.id===job.workId&&!w.deleted);
   const event=state.events.find(e=>e.id===job.eventId&&e.workId===job.workId&&!e.deleted);
   if(!work||!event)throw Error('记录不存在，请检查回收站。');
   await api('/api/posters/local/'+encodeURIComponent(job.workId),'POST',{version:work.version,jpeg:job.pending,episode:event.episode||undefined});
  }else if(payload.kind==='other'||payload.kind==='book')await saveGameImages(job.eventId,job.pending,owner,text=>status.textContent=text,null,true);
  else await saveGameImages(job.workId,job.pending,owner,text=>status.textContent=text,job.eventId);
  if(composer){quickImageJobs.delete(form);await refresh(false).catch(()=>toast('图片已保存，请刷新查看。'));return job.event;}
  quickImageJobs.delete(form);
  if(form.isConnected)$('#modal').close();
  await refresh(false).then(()=>render()).catch(()=>toast('图片已保存，请刷新查看。'));
 }catch(failure){
  error.textContent=(job?'日程已保存。':'')+imageUploadError(failure);
  status.textContent='';
  if(job){
   input.disabled=true;lockImageRetry(form);
   if(!composer)await refresh(false).catch(()=>{});
  }else previewAttachments(input);
 }finally{input.disabled=quickImageJobs.has(form);submit.disabled=false;busy=false;}
}
function openEvent(id){const e=state.events.find(e=>e.id===id);if(!e)return;if(e.demandId)return openDemand(e.demandId);if(e.chanceId){const c=state.chances.find(c=>c.id===e.chanceId);return modal(`<h2>${esc(e.title)}</h2><p class="modal-subtitle">${e.date} · 机会不会过期或取消</p><p class="muted">${c?.reason?esc(c.reason)+' · ':''}已使用 ${c?.spent||0} 次</p><button class="secondary" data-page="punishment">查看机会账本</button>`);}modal(`<div class="event-modal-heading"><h2>${esc(e.title)}</h2>${eventActionBar(e,false)}</div><p class="modal-subtitle"><span class="category-inline-icon" aria-hidden="true">${eventArtwork(e)}</span> ${labels[e.kind]} · ${e.state==='plan'?'想做':'做过的记录'}</p><form id="event-form" data-id="${id}">${e.kind==='movie'&&(e.episode||isSeries(state.works.find(w=>w.id===e.workId)?.type))?episodeField(e.episode??''):''}${recordTiming(e.date,e.state)}${e.workId?'':`<div class="form-group"><label>感想（可选）</label><textarea name="note" rows="2" maxlength="2000">${esc(e.note)}</textarea></div>`}<p class="form-error" role="alert"></p><div class="form-footer"><button class="dark-button" type="submit">保存修改</button></div></form>${e.kind==='game'&&e.workId?gameImageInput(e.workId,e.id):''}${e.workId?`<button class="tiny-button" data-work="${e.workId}">查看作品与评分 ↗</button>`:''}`);}
function reviewVisibility(work,mine,other){
 if(!work.reveal)return '';
 if(!mine.submitted)return '仅自己可见，尚未提交揭晓';
 return other?.submitted?'双方已提交，评价已揭晓':'已提交，等待对方评价';
}

// Keep the dialog, scroll position and draft alive. Reopening replays the slide animation.
async function saveWorkOption(control){
 const work=state.works.find(w=>w.id===control.dataset.workId);
 const key={'work-status':'status','work-reveal':'reveal'}[control.id];
 if(key==='status'&&control.dataset.session){
  const session=visibleEvents().find(e=>e.id===control.dataset.session&&e.workId===work.id);
  const previous=session?.state==='done'?'done':'want';
  const form=control.closest('.work-detail')?.querySelector('#edit-episode');
  if(!session||busy||form?.elements.episode.disabled){control.value=previous;return;}
  control.disabled=true;
  try{
   const saved=await mutate('/api/events/'+encodeURIComponent(session.id),'PATCH',{
    version:session.version,state:control.value==='done'?'done':'plan'
   },false);
   if(!control.isConnected)return;
   if(!saved){control.value=previous;return;}
   if(form)form.dataset.version=saved.version;
   const row=control.closest('.work-detail')?.querySelector('.record-history [data-event="'+session.id+'"]');
   if(row)row.textContent=saved.date+episodeText(saved)+'　'+(saved.state==='plan'?'○ 计划':'✓ 做了');
   refreshWorkReviewLabels(state.works.find(w=>w.id===work.id));
  }finally{control.disabled=false;}
  return;
 }
 const property=key==='status'?'value':'checked';
 const value=control[property];
 if(busy){control[property]=work[key];return;}
 control.disabled=true;
 try{
  const saved=await mutate('/api/works/'+work.id,'PATCH',{version:work.version,[key]:value},false);
  if(!control.isConnected)return;
  if(!saved){control[property]=work[key];return;}
  if(key!=='reveal')return;
  const updated=state.works.find(w=>w.id===work.id);
  const submit=$('#review-form button[type=submit]');
  if(submit)submit.textContent=updated.reveal?'提交评价':'保存评价';
  refreshWorkReviewLabels(updated);
 }finally{control.disabled=false;}
}
function workScoreField(id,name,score=''){
 return `<div class="work-score"><label for="${id}">评分</label><input id="${id}" name="${name}" type="number" min="0" max="10" step="0.1" placeholder="—" value="${score??''}"><span>/ 10</span></div>`;
}
function workReviewNote(note='',label='感想'){
 return `<textarea class="work-review-note" aria-label="${label}" name="note" rows="3" maxlength="2000" placeholder="写下${label}…">${esc(note)}</textarea>`;
}
function ownWorkReview(w,mine,mode,other){
 const showReview=mode==='display'||(mode!==person&&(mine.version||mine.score!=null||mine.note));
 if(showReview){
  return `<div class="saved-work-review">${mine.score!=null?`<div class="rating">${Number(mine.score).toFixed(1)} <span class="muted">/ 10</span></div>`:''}${mine.note?`<p>${esc(mine.note)}</p>`:mine.score==null?'<p class="muted">还没有评分或感想。</p>':''}<div class="work-row review-actions"><button type="button" class="secondary" data-edit-work-review="${esc(w.id)}">编辑评价</button><span class="muted" id="work-visibility" role="status">${reviewVisibility(w,mine,other)}</span></div></div>`;
 }
 return `<form id="review-form" data-work-id="${esc(w.id)}">${workScoreField('my-score','score',mine.score)}${workReviewNote(mine.note||'')}<p class="form-error" role="alert"></p><button class="dark-button" type="submit">${w.reveal?'提交评价':'保存评价'}</button></form>`;
}
function displayedWorkReviews(work){
 const eventId=$('#work-review-content')?.dataset?.reviewEvent;
 const event=eventId&&visibleEvents().find(item=>item.id===eventId&&item.workId===work.id);
 return eventId?event?.reviews:work.reviews;
}
function workReviewPayload(work,values){
 const reviews=displayedWorkReviews(work);
 if(!reviews)throw Error('这次观看记录已找不到，请重新打开。');
 const eventId=$('#work-review-content')?.dataset?.reviewEvent;
 return {...reviewPayload(work,values,reviews[person]?.version),...reviewDestination(reviews[person],eventId)};
}
function refreshWorkReviewLabels(work){
 const reviews=displayedWorkReviews(work);
 if(!reviews)return;
 const partner=person==='puppy'?'jammy':'puppy';
 const visibility=$('#work-visibility');
 if(visibility)visibility.textContent=reviewVisibility(work,reviews[person],reviews[partner]);
 const partnerContent=$('.board-partner-content');
 if(partnerContent?.classList)partnerContent.innerHTML=partnerWorkReview(reviews[partner]);
 const eventId=$('#work-review-content')?.dataset?.reviewEvent;
 const session=eventId&&visibleEvents().find(e=>e.id===eventId);
 for(const owner of [person,partner]){
  const history=$('[data-review-history="'+owner+'"]');
  if(history)history.innerHTML=historyMarkup(work,session,owner);
 }
}
function updateWorkReview(id,mode){
 const work=state.works.find(w=>w.id===id);
 const content=$('#work-review-content');
 if(!content||!work)return;
 const reviews=displayedWorkReviews(work);
 if(!reviews)return;
 content.innerHTML=ownWorkReview(work,reviews[person],mode,reviews[person==='puppy'?'jammy':'puppy']);
 if(!reducedMotion())content.firstElementChild?.animate?.(
  [{opacity:.4,translate:'0 4px'},{opacity:1,translate:'0 0'}],{duration:210,easing:creationEase});
 refreshWorkReviewLabels(work);
 content.querySelector(mode===person?'#my-score':'[data-edit-work-review]')?.focus({preventScroll:true});
}
function partnerWorkReview(review){
 if(review.hidden)return '<p class="muted">'+(review.submitted?'已提交，等待你写完':'待双方写完后揭晓')+'</p>';
 const score=review.score!=null?'<div class="rating">'+Number(review.score).toFixed(1)+' <span class="muted">/ 10</span></div>':'';
 return score+(review.note?'<p>'+esc(review.note)+'</p>':score?'':'<p class="muted">还没写感受。</p>');
}
function episodeEditor(work,session){
 if(work.kind!=='movie'||!session||(!session.episode&&!isSeries(work.type)))return '';
 return `<form id="edit-episode" data-id="${esc(session.id)}" data-version="${session.version}">
  ${episodeField(session.episode??'',false,true)}
  <button type="submit" title="保存集数" aria-label="保存集数" disabled>${visualIcon('check')}</button>
  <button type="reset" title="取消修改" aria-label="取消修改" disabled>×</button>
  <small role="alert"></small>
 </form>`;
}
function episodeActions(form,dirty){
 for(const button of form.querySelectorAll('button'))button.disabled=!dirty;
 form.querySelector('small').textContent='';
}
document.addEventListener('input',event=>{
 const field=event.target;
 if(field.form?.id==='edit-episode')episodeActions(field.form,field.value!==field.defaultValue);
});
document.addEventListener('reset',event=>{
 if(event.target.id==='edit-episode')episodeActions(event.target,false);
});
async function saveEpisode(form){
 const input=form.elements.episode,id=form.dataset.id,owner=person;
 if(input.disabled||input.value===input.defaultValue)return;
 const episode=input.value?Number(input.value):null;
 input.disabled=true;
 episodeActions(form,false);
 try{
  const saved=await api('/api/events/'+encodeURIComponent(id),'PATCH',{version:Number(form.dataset.version),episode});
  if(person!==owner)return;
  const record=state.events.find(e=>e.id===id);
  if(!record||record.version>saved.version)return;
  Object.assign(record,{episode:saved.episode,version:saved.version});
  eventViewState=null;
  const work=state.works.find(w=>w.id===record.workId);
  if(form.isConnected&&work){
   form.dataset.version=saved.version;
   input.defaultValue=input.value=saved.episode??'';
   const detail=form.closest('.work-detail'),cover=detail.querySelector('.work-cover');
   cover.dataset.posterEpisode=input.value;
   const img=cover.querySelector('img'),poster=personPoster(work,owner,saved.episode);
   if(img&&poster)img.src=poster.url;
   const row=Array.from(detail.querySelectorAll('.record-history [data-event]')).find(b=>b.dataset.event===id);
   if(row)row.textContent=record.date+episodeText(record)+'　'+(record.state==='plan'?'○ 计划':'✓ 做了');
   const add=detail.querySelector('[data-record-work]');
   if(add)add.title=workRecordLabel(work),add.setAttribute('aria-label',add.title);
   for(const owner of ['puppy','jammy']){
    const history=detail.querySelector('[data-review-history="'+owner+'"]');
    if(history)history.innerHTML=historyMarkup(work,record,owner);
   }
  }
  if(page==='movie')renderLibrary();
  if(page==='movie/board')renderMovieCards();
  if(page==='movie/posters')renderMovieCards();
 }catch(error){
  episodeActions(form,true);
  form.querySelector('small').textContent=error.message;
 }finally{input.disabled=false;}
}
function workHeading(w,session){
 const scoped=w.kind==='movie'&&session;
 const status=scoped?(session.state==='done'?'done':'want'):w.status;
 const poster=personPoster(w,person,session?.episode)?.url;
 const action=poster?'更换海报':'添加海报';
 const meta=w.kind==='game'?'游戏瞬间':[w.year,w.kind==='movie'?normalizeFilmFormat(w.type):labels[w.kind]].filter(Boolean).map(esc).join(' · ');
 return `<header class="work-heading">
  ${w.kind==='movie'?`<button class="work-cover" type="button" data-poster-episode="${session?.episode||''}" data-poster-picker="${esc(w.id)}" aria-label="${action}" title="${action} · 拖入图片或粘贴">
    ${poster?`<img src="${esc(poster)}" referrerpolicy="no-referrer" alt="">`:'<span class="cover-prompt" aria-hidden="true">拖拽<br>或粘贴</span>'}
  </button>`:w.kind==='book'?`<span class="work-cover work-cover-symbol" aria-hidden="true">${categoryArtwork(w.kind)}</span>`:''}
  <div><div class="work-title-line"><h2>${esc(w.title)}</h2>${episodeEditor(w,session)}</div>
   <div class="work-meta">${w.kind!=='game'&&w.en&&w.en!==w.title?`<span class="work-original-title">${esc(w.en)}</span>`:''}${meta?`<span>${meta}</span>`:''}${w.douban?.id?`<a class="work-detail-link" href="https://movie.douban.com/subject/${esc(w.douban.id)}/" target="_blank" rel="noopener">豆瓣 ↗</a>`:''}</div>
   ${w.kind==='game'?'':`<div class="work-state"><select id="work-status" data-work-id="${esc(w.id)}"${scoped?` data-session="${esc(session.id)}"`:''} aria-label="${scoped?'本次观看状态':'作品状态'}">${workStatuses(w.kind).map(s=>`<option value="${s}" ${s===status?'selected':''}>${statusLabel(w.kind,s)}</option>`).join('')}</select></div>`}
   ${w.kind==='movie'?'<small class="cover-error" role="alert" hidden></small>':''}
  </div></header>`;
}
function openWork(id,focus,session){
 const w=state.works.find(w=>w.id===id);
 if(!w)return;
 const reviews=session?session.reviews:w.reviews;
 const mine=reviews?.[person]||{},partner=person==='puppy'?'jammy':'puppy',other=reviews?.[partner]||{};
 if(focus===partner){
  const content=partnerWorkReview(other);
  return modal(`<h2>${esc(w.title)}</h2><section class="work-review"><h3>${partner} 的评价</h3>${content}</section>`);
 }
  modal(`<div class="work-detail">${workHeading(w,session)}${w.kind==='game'?`<div class="game-image-tools">${gameImageInput(w.id,session?.id)}</div>`: ''}
 <section class="work-review">
  <div class="work-row review-heading"><h3>我的评价 · ${esc(person)}</h3><label class="work-privacy"><input type="checkbox" id="work-reveal" data-work-id="${id}" ${w.reveal?'checked':''}>双方写完后揭晓</label>
  </div>
  <div id="work-review-content"${session?` data-review-event="${esc(session.id)}"`:''}>${ownWorkReview(w,mine,focus,other)}</div>
  <div data-review-history="${person}">${historyMarkup(w,session,person)}</div>
 </section>
 <section class="board-partner-review" data-owner="${partner}"><h3>${partner} 的评价</h3><div class="board-partner-content">${partnerWorkReview(other)}</div><div data-review-history="${partner}">${historyMarkup(w,session,partner)}</div></section>
 <details><summary>修改作品资料</summary><form id="work-form" data-work-id="${id}"><div class="metadata-grid" style="margin-top:12px">${w.kind==='movie'?filmFormatChoices(normalizeFilmFormat(w.type)):''}${(w.kind==='game'?[['title','游戏名']]:[['title','名称'],['en','原名 / 英文名'],['year','年份'],['director',w.kind==='book'?'作者':'导演'],['genre','类型'],['language','语言']]).map(([k,l])=>`<label>${l}<input name="${k}" value="${esc(w[k]??'')}" ${k==='year'?'type="number" min="1000" max="2100"':'maxlength="200"'} ${k==='title'?'required':''}></label>`).join('')}</div><p class="form-error" role="alert"></p><button class="secondary" type="submit">保存资料</button></form>${w.nameSourceUrl?`<a class="muted" href="${esc(w.nameSourceUrl)}" target="_blank" rel="noopener">名称资料来源 ↗</a>`:''}</details><div class="record-history"><details><summary><h3>关联日程</h3></summary><div class="record-history-list">${visibleEvents().filter(e=>e.workId===id).map(e=>`<button data-event="${e.id}">${e.date}${episodeText(e)}　${e.state==='plan'?'○ 计划':'✓ 做了'}</button>`).join('')||'<p class="muted">还没有记录。</p>'}</div></details>${addButton(workRecordLabel(w),`data-record-work="${esc(id)}"`,'secondary')}</div></div>`);if(focus===person)$('#my-score')?.focus();else if(focus==='display')$('[data-edit-work-review]')?.focus({preventScroll:true});}
function openGrant(){requestId=null;modal(`<h2>记一次机会</h2><form id="grant-form"><div class="form-row"><div class="form-group"><label>谁获得</label><select name="owner"><option ${person==='puppy'?'selected':''}>puppy</option><option ${person==='jammy'?'selected':''}>jammy</option></select></div><div class="form-group"><label>几次</label><input name="count" type="number" min="1" max="20" step="1" value="1" required></div></div><div class="form-group"><label for="grant-reason">原因</label><input id="grant-reason" name="reason" maxlength="500" placeholder="选填"></div><p class="form-error" role="alert"></p><div class="form-footer quick-record-footer">${recordTiming(quickDate||today())}<button class="dark-button" type="submit">记下机会</button></div></form>`);}
function openDemand(id){if(id){const d=state.demands.find(d=>d.id===id);if(!d)return;modal(`<h2>这次的要求</h2><p class="modal-subtitle">${d.owner} → ${d.target} · ${d.date}</p>${demandCard(d)}`);return;}requestId=newRequestId();modal(`<h2>提出一个要求</h2><p class="modal-subtitle">${person} → ${person==='puppy'?'jammy':'puppy'} · 目前有 ${balance(person)} 次机会</p><form id="demand-form"><div class="form-group"><label>希望做什么</label><input name="title" maxlength="500" required placeholder="写一句具体要求"></div><p class="form-error" role="alert"></p><div class="form-footer quick-record-footer">${recordTiming(quickDate||today())}<button class="dark-button" type="submit">提出要求</button></div></form>`);}
function renderLogin(){stopHallIndexObserver();navigationLogin();if(!identityLogin){$('#main').innerHTML=`<section class="login-panel"><h1>我们的记录</h1><p class="muted">仅 puppy 和 jammy 可以进入。</p><form id="login-form"><div class="form-group"><label>账号</label><select name="person"><option>puppy</option><option>jammy</option></select></div><div class="form-group"><label>密码</label><input name="password" type="password" required autocomplete="current-password" maxlength="200"></div><p class="form-error" role="alert"></p><button class="dark-button" type="submit">登录</button><p class="muted" style="margin-top:12px">登录后保持 30 天，不开放注册。</p></form></section>`;return;}$('#main').innerHTML=`<section class="login-panel"><h1>我们的记录</h1><p class="muted">选择你的身份进入。</p><div class="identity-picker"><button type="button" class="dark-button identity-card" data-login="puppy"><span class="avatar">P</span><span>puppy</span></button><button type="button" class="dark-button identity-card" data-login="jammy"><span class="avatar j">J</span><span>jammy</span></button></div><p class="form-error" role="alert"></p><p class="muted" style="margin-top:12px">选择后保持登录 30 天。</p></section>`;}
function navigationLogin(){$('#identity').innerHTML='';$('#preview').innerHTML='';}
async function runAction(fn){try{await fn();}catch(e){toast(e.message);}}
document.addEventListener('click',event=>{const b=event.target.closest('button');if(!b)return;runAction(async()=>{ if(b.dataset.login){try{const result=await api('/api/login','POST',{person:b.dataset.login});return enterAccount(result);}catch(e){const el=$('#main .form-error');if(el)el.textContent=e.message;return;}}
 if(b.hasAttribute('data-composer'))return LifeComposer.click(b);
 if(b.hasAttribute('data-clear-rating')){clearMovieRating(b.closest('.movie-rating'));return;}
 if(b.id==='unpin-day')return returnToSchedulePlans();
 if(b.dataset.dayGroup)return toggleDayPin(b.dataset.dayGroup,b);
 if(b.dataset.dayRecord)return selectDayRecord(b.dataset.dayRecord);

 if(b.hasAttribute('data-retry-game-images'))return uploadGameFiles(b.closest('.game-image-upload').querySelector('input'));
 if(b.dataset.gameMomentImage&&b.classList.contains('thumb-open')){
  const viewer=document.createElement('dialog');
  viewer.className='thumb-viewer';
  viewer.append(b.querySelector('img').cloneNode());
  viewer.setAttribute('aria-label','图片预览，点击关闭');
  viewer.onclick=()=>viewer.close();
  viewer.onclose=()=>viewer.remove();
  document.body.append(viewer);
  viewer.showModal();
  return;
 }
 if(b.dataset.gameSlide){
  const track=b.closest('.game-photo-carousel').querySelector('.game-moment-images');
  moveGameCarousel(track,Number(b.dataset.gameSlide));
  return;
 }
 if(b.dataset.gameEdit){
  const event=visibleEvents().find(item=>item.id===b.dataset.gameEdit&&item.kind==='game');
  if(event?.workId)return openWork(event.workId,undefined,event);
 }
 if(b.hasAttribute?.('data-sidebar-toggle')){
  setSidebar(document.body.classList.contains('sidebar-compact'));
  return;
 }
 if(b.id==='sidebar-more'){
  const open=b.getAttribute('aria-expanded')!=='true';
  setSidebarTools(open);
  if(open&&event.detail===0)$('.sidebar-add').focus({preventScroll:true});
  return;
 }
 if(b.hasAttribute?.('data-sidebar-add')){
  dismissSidebarTools(true);
  if(!person)return;
  if(page!=='schedule')go('schedule');
  if(LifeComposer.isOpen())$('#schedule-plans')?.scrollIntoView({behavior:reducedMotion()?'auto':'smooth',block:'nearest'});
  else LifeComposer.start();
  highlightSidebarDestination();
  return;
 }
 if(b.hasAttribute?.('data-sidebar-search-open')){
  setSidebar(true);
  return $('#sidebar-search').focus();
 }
 if(b.dataset.sidebarJump||b.dataset.sidebarEdit){
  const work=state.works.find(w=>w.id===(b.dataset.sidebarJump||b.dataset.sidebarEdit)&&!w.deleted);
  if(!work)return;
  dismissSidebarTools(true);
  $('#sidebar-search').value='';
  paintSidebarSearch();
  if(b.dataset.sidebarEdit)return openWork(work.id,person);
  if(work.kind==='game')go('game','',work.id);
  else go(work.kind,work.title);
  return;
 }
 if(b.id==='clear-game-filter'){gameFilterId='';return renderGameMoments();}
 if(b.id==='year-gift'){dismissSidebarTools();return openYearGift();}
 if(b.dataset.page){
  dismissSidebarTools();
  $('#modal').close();
  if(page===b.dataset.page&&b.matches('[data-movie-view],.sidebar-link'))return;
  return go(b.dataset.page);
 }
 if(b.dataset.hallDate){
  $('#modal').close();
  go('schedule');
  return centerAxisDate(b.dataset.hallDate);
 }
 if(b.id==='switch-person'){closeAccountMenu();LifeComposer.reset();hideEventHover(true);const previous=person;person=person==='puppy'?'jammy':'puppy';$('#modal').close();let session;try{session=await api('/api/session');}catch(error){if(person)person=previous;throw error;}return enterAccount(session);}
 if(b.id==='logout'){
  if(busy)return;
  busy=true;b.disabled=true;
  try{
   await api('/api/logout','POST',{});
   closeAccountMenu();LifeComposer.reset();hideEventHover(true);person=null;
   state={works:[],events:[],chances:[],demands:[]};
   if($('#modal').open)$('#modal').close();
   renderLogin();
   $('#main [data-login],#main #login-form select')?.focus();
  }finally{busy=false;b.disabled=false;}
  return;
 }
 if(b.hasAttribute('data-close-dialog'))return $('#modal').close();
 if(b.hasAttribute('data-paste-files'))return pasteFiles(b);
 if(b.id==='pick-avatar')return $('#avatar-file').click();
 if(b.hasAttribute('data-chat-close'))return closeAxisChat(true);
 if(b.dataset.noteDates)return showAxisChat(b);
 if(b.id==='day-note-open')return openNotes();
 if(b.id==='remove-day-note')return saveDayNote($('#note-form'),true);
 if(b.dataset.coverKind)return chooseCover(b);
 if(b.dataset.posterPicker)return openPosterPicker(b.dataset.posterPicker,b.dataset.posterEpisode);
 if(b.dataset.removePoster){
  const work=state.works.find(w=>w.id===posterWorkId);
  const saved=await api('/api/works/'+encodeURIComponent(work.id),'PATCH',{version:work.version,removePosterUrl:b.dataset.removePoster});
  Object.assign(work,saved);
  const thumbs=$('#poster-thumbnails');
  if(thumbs&&b.isConnected)thumbs.innerHTML=posterThumbnails(work,thumbs.dataset.posterEpisode);
  syncPosterCovers(work);
  return;
 }
 if(b.dataset.removePhoto){
  const url=b.dataset.removePhoto;
  b.disabled=true;
  try{
   const saved=await api(url,'DELETE',{});
   if(b.closest('.evidence-upload')&&saved?.id)return updateEvidencePanels(saved);
   await refresh(false);
   syncPhotoPreviews();
  }catch(error){b.disabled=false;b.closest('.game-image-upload').querySelector('[role=status]').textContent=error.message;}
  return;
 }
 if(b.id==='poster-paste')return pastePoster();
 if(b.id==='poster-upload')return $('#poster-file').click();
 if(b.id==='poster-search')return searchPosterCandidates();
 if(b.hasAttribute('data-poster-choice'))return savePosterChoice(posterCandidates[Number(b.dataset.posterChoice)]);
 if(b.id==='poster-remove')return savePosterChoice(null);
 if(b.hasAttribute('data-flip-review'))return flipPartnerReview(b);
 if(b.hasAttribute('data-quick'))return page==='schedule'?LifeComposer.start(b.dataset.quick||today(),{fromAxis:true}):openQuickCategory(b.dataset.quick||today());
 if(b.dataset.quickKind)return openQuick(b.dataset.quickKind,today());
 if(b.hasAttribute('data-reuse-game'))return selectQuickGame(b.dataset.reuseGame);
 if(b.id==='quick-back')return openQuickCategory(quickDate);
 if(b.dataset.quickCategory)return openQuick(b.dataset.quickCategory,quickDate);
 if(b.dataset.recordDate){
  const input=b.closest('.record-timing').querySelector('[data-record-date-input]');
  input.value=b.dataset.recordDate;
  input.dispatchEvent(new Event('change',{bubbles:true}));
  return;
 }
 if(b.dataset.recordChoice){
  const intent=b.closest('.record-timing').querySelector('[data-record-intent]');
  intent.value=b.dataset.recordChoice;
  const menu=b.closest('.record-calendar-options');
  if(menu)menu.open=false;
  updateRecordTiming(intent);
  return;
 }
 if(b.hasAttribute('data-record-calendar')){
  const timing=b.closest('.record-timing'),input=timing.querySelector('[data-record-date-input]');
  const menu=b.closest('.record-calendar-options');
  if(menu)menu.open=false;
  try{if(input.showPicker){input.showPicker();return;}}catch{}
  timing.classList.toggle('is-date-open');
  if(timing.classList.contains('is-date-open'))input.focus();
  return;
 }
 if(b.classList.contains('quick-calendar'))return toggleCalendar(b,b.getAttribute('aria-expanded')!=='true');
 if(b.dataset.month)return centerAxisMonth(b.dataset.month);
 if(b.id==='visual-today')return centerAxisDate(today());
 if(b.dataset.zoomStep)return zoomAxis((zoomFrame?zoomTarget:visualScale)*Math.pow(1.4,Number(b.dataset.zoomStep)));
 if(b.id==='event-trash'){const deleted=state.events.filter(e=>e.deleted&&!e.demandId&&!e.chanceId);modal(`<h2>日程回收站</h2><p class="modal-subtitle">作品和评分保持不变，记录可恢复。</p>${deleted.map(e=>`<div class="plan-row"><span class="title">${esc(e.title)} · ${e.date}</span><button class="secondary tiny-button" data-restore-event="${e.id}">恢复</button></div>`).join('')||'<p class="muted">回收站为空。</p>'}<p class="form-error"></p>`);return;}
 if(b.dataset.restoreEvent){const e=state.events.find(e=>e.id===b.dataset.restoreEvent);return mutate('/api/events/'+e.id,'PATCH',{version:e.version,deleted:false});}
 if(b.dataset.event)return openEvent(b.dataset.event);
 if(b.dataset.editWorkReview)return updateWorkReview(b.dataset.editWorkReview,person);
 if(b.dataset.editCell)return editLibraryCell(b);
 if(b.dataset.workSession){
  const session=visibleEvents().find(e=>e.id===b.dataset.workSession&&e.workId===b.dataset.work);
  const work=state.works.find(w=>w.id===b.dataset.work);
  if(session&&work)return openWork(work.id,undefined,session);
  return toast('这次记录已找不到，请刷新后查看。');
 }
 if(b.dataset.work)return openWork(b.dataset.work,b.dataset.reviewFocus);
 if(b.dataset.recordWork){const w=state.works.find(w=>w.id===b.dataset.recordWork);return openQuick(w.kind,today(),w.id);}
 if(b.dataset.planDate){const e=state.events.find(e=>e.id===b.dataset.planDate);return modal('<h2>哪一天？</h2><div class="composer-choices"><button data-plan-intent="future" data-id="'+e.id+'">未来</button><button data-plan-intent="unsure" data-id="'+e.id+'">暂不确定</button></div><form id="plan-date-form" data-id="'+e.id+'">'+recordTiming(e.date)+'<p class="form-error" role="alert"></p><button type="submit" class="dark-button">确定</button></form>');}
 if(b.dataset.planIntent){const e=state.events.find(e=>e.id===b.dataset.id);return mutate('/api/events/'+e.id,'PATCH',{version:e.version,date:'',dateIntent:b.dataset.planIntent});}
 if(b.dataset.markDone){const e=state.events.find(e=>e.id===b.dataset.markDone);return mutate('/api/events/'+e.id,'PATCH',{version:e.version,state:'done',date:e.date||today(),dateIntent:'dated'},false);}
 if(b.hasAttribute('data-toggle-event-editor')){
  const editor=document.getElementById(b.getAttribute('aria-controls'));
  if(!editor)return;
  editor.hidden=!editor.hidden;
  b.setAttribute('aria-expanded',String(!editor.hidden));
  return;
 }
 if(b.dataset.deleteEvent){const e=state.events.find(e=>e.id===b.dataset.deleteEvent);modal(`<h2>移除这条日程？</h2><p class="modal-subtitle">${esc(e.title)} · ${e.date}</p><p class="muted">作品档案和评分不会删除，可以在日程回收站恢复。</p><p class="form-error"></p><div class="form-footer"><button type="button" class="secondary" data-close-dialog>取消</button><button class="dark-button" data-confirm-event-delete="${e.id}">移到回收站</button></div>`);return;}
 if(b.dataset.confirmEventDelete){
  const e=state.events.find(e=>e.id===b.dataset.confirmEventDelete);
  if(page==='daily'){
   const saved=await mutate('/api/events/'+e.id,'PATCH',{version:e.version,deleted:true},false);
   if(saved){selectedDetailId=null;$('#modal').close();renderDaily();}
   return;
  }
  return mutate('/api/events/'+e.id,'PATCH',{version:e.version,deleted:true});
 }
 if(b.id==='library-refinement-toggle'){
  libraryRefinementsOpen=!libraryRefinementsOpen;
  b.setAttribute('aria-expanded',String(libraryRefinementsOpen));
  b.closest('.library-refinements')?.classList.toggle('is-open',libraryRefinementsOpen);
  if(page==='movie')foldOptions($('#library-refinement-fields'),libraryRefinementsOpen);
  return;
 }
 if(b.dataset.libraryFilter){
  if(libraryFilter===b.dataset.libraryFilter)return;
  const options=Array.from(document.querySelectorAll('[data-library-filter]'));
  libraryFilter=b.dataset.libraryFilter;
  for(const option of options)option.classList.toggle('active',option===b);
  return refreshLibraryResults();
 }
 if(b.id==='movie-library-management'){
  libraryManagementOpen=!libraryManagementOpen;
  b.setAttribute('aria-expanded',String(libraryManagementOpen));
  foldOptions($('#movie-library-management-panel'),libraryManagementOpen);
  return;
 }
 if(b.id==='columns-toggle'){showColumns=!showColumns;return renderLibrary();}
 if(b.id==='trash-toggle'){showTrash=!showTrash;libraryType='';libraryGenre='all';selected.clear();return renderLibrary();}
 if(b.id==='selection-toggle'||b.id==='movie-selection-exit'){
  selectMode=!selectMode;if(page==='movie'&&selectMode)libraryManagementOpen=false;selected.clear();
  renderLibrary();
  if(page==='movie')$(selectMode?'#movie-selection-exit':'#movie-library-management')?.focus();
  return;
 }
 if(b.dataset.select){const ids=libraryItems().map(w=>w.id);selected=b.dataset.select==='all'?new Set(ids):b.dataset.select==='invert'?new Set(ids.filter(id=>!selected.has(id))):new Set();return renderLibrary();}
 if(b.id==='bulk-delete'){const items=libraryItems().filter(w=>selected.has(w.id));modal(`<h2>${showTrash?'恢复':'删除'} ${items.length} 个作品？</h2><p class="modal-subtitle">${items.map(w=>esc(w.title)).join('、')}</p><p class="muted">${showTrash?'恢复后关联日程和评分一起回来。':'移到回收站，评分和日程保留，不永久删除。'}</p><p class="form-error"></p><div class="form-footer"><button type="button" class="secondary" data-close-dialog>取消</button><button class="dark-button" id="confirm-bulk">确认${showTrash?'恢复':'删除'}</button></div>`);return;}
 if(b.id==='confirm-bulk'){if(busy)return;busy=true;try{await api('/api/works/batch','POST',{items:libraryItems().filter(w=>selected.has(w.id)).map(w=>({id:w.id,version:w.version})),deleted:!showTrash});$('#modal').close();selected.clear();await refresh();}finally{busy=false;}return;}
 if(b.dataset.matchMovie){
  const work=state.works.find(w=>w.id===b.dataset.matchMovie&&!w.deleted&&w.kind==='movie');
  if(!work)return;
  const form=b.form;
  form.elements.workTitle.value=work.title;
  form.elements.year.value='';
  matchQuickMovie(form,work);
  form.querySelector('.movie-suggestions').hidden=true;
  form.elements.workTitle.focus();
  fitMovieTitle(form.elements.workTitle,true);
  return;
 }
 if(b.dataset.sourceSearch)return searchSource();
 if(b.dataset.sourceCandidate)return LifeComposer.isOpen()?LifeComposer.chooseSourceCandidate(Number(b.dataset.sourceCandidate)):chooseSource(Number(b.dataset.sourceCandidate));
 if(b.id==='grant-open'||b.id==='quick-grant'){if(b.id==='grant-open')quickDate=today();return openGrant();}
 if(b.dataset.useChance||b.id==='quick-demand'){if(b.dataset.useChance)quickDate=today();return openDemand();}
 if(b.dataset.demandOpen)return openDemand(b.dataset.demandOpen);
 if(b.hasAttribute('data-retry-evidence'))return uploadEvidenceFiles(b.closest('.evidence-upload').querySelector('input'));
 if(b.dataset.viewEvidence){
  const d=state.demands.find(item=>item.id===b.dataset.viewEvidence);
  const images=[...(d?.evidence||[]),...(d?.returnedEvidence||[])];
  const image=b.dataset.evidenceImage?images.find(item=>item.id===b.dataset.evidenceImage):images[0];
  if(!image)return;
  hallWorkId=d.id+':'+image.id;
  if($('#modal').open)$('#modal').close();
  return go('punishment/evidence');
 }
 if(b.dataset.completeDemand||b.dataset.redoDemand){
  const redo=!!b.dataset.redoDemand;
  const path='/api/demands/'+encodeURIComponent(b.dataset.redoDemand||b.dataset.completeDemand)+(redo?'/redo':'');
  if(busy)return;
  busy=true;b.disabled=true;
  try{await api(path,'PATCH',{version:Number(b.dataset.evidenceVersion)});await refresh();toast(redo?'已打回，等待重新提交证据':'已确认完成');}
  catch(error){await refresh().catch(()=>{});toast(error.message);}
  finally{busy=false;b.disabled=false;}
  return;
 }
 if(b.id==='export-shared'){const data=await api('/api/export'),blob=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=blob;a.download='shared-life-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(blob),1000);return;}
 if(b.id==='import-old'){const storage=Object.fromEntries(['gongying.addedFilms.v1','gongying.filmEdits.v1','gongying.deletedFilms.v1','gongying.hiddenColumns'].map(k=>[k,localStorage.getItem(k)]));if(!storage['gongying.addedFilms.v1']&&!storage['gongying.filmEdits.v1']&&!storage['gongying.deletedFilms.v1'])return toast('当前浏览器没有额外的旧记录，十部电影已保留。');modal('<h2>迁移旧浏览器记录</h2><p class="modal-subtitle">把当前浏览器的电影新增记录、评分编辑和回收站状态迁到共享服务。旧数据不会清除；建议先打开 /backup.html 导出备份。</p><p class="form-error"></p><div class="form-footer"><button type="button" class="secondary" data-close-dialog>取消</button><button id="confirm-import" class="dark-button">确认迁移</button></div>');return;}
 if(b.id==='confirm-import'){const storage=Object.fromEntries(['gongying.addedFilms.v1','gongying.filmEdits.v1','gongying.deletedFilms.v1','gongying.hiddenColumns'].map(k=>[k,localStorage.getItem(k)]));return mutate('/api/import-legacy','POST',{storage});}
 });});
document.addEventListener('submit',event=>{event.preventDefault();const f=event.target;runAction(async()=>{
 if(f.id==='note-form')return saveDayNote(f,false);
 if(f.id==='edit-episode')return saveEpisode(f);
 if(f.id==='login-form'){try{const result=await api('/api/login','POST',Object.fromEntries(new FormData(f)));return enterAccount(result);}catch(e){$('#main .form-error').textContent=e.message;return;}}
 if(f.dataset.inlineEvent||f.dataset.inlineReview||f.dataset.inlineWork)return saveInlineDay(f);
 if(f.id==='quick-form')return f.hasAttribute('data-composer-form')?LifeComposer.save(f):saveQuick(f);
 if(f.id==='event-form'){const e=state.events.find(e=>e.id===f.dataset.id);return mutate('/api/events/'+e.id,'PATCH',{...Object.fromEntries(new FormData(f)),version:e.version});}
 if(f.id==='plan-date-form'){const e=state.events.find(e=>e.id===f.dataset.id);return mutate('/api/events/'+e.id,'PATCH',{version:e.version,date:new FormData(f).get('date'),dateIntent:'dated'});}
 if(f.id==='review-form'){
  const w=state.works.find(work=>work.id===f.dataset.workId);
  const values=Object.fromEntries(new FormData(f));
  const saved=await mutate('/api/reviews/'+w.id,'PATCH',workReviewPayload(w,values),false);
  if(saved&&$('#modal').open&&f.isConnected!==false){
   updateWorkReview(w.id,'display');
   if(page==='movie/board')renderMovieCards();
  }
  return;
 }
 if(f.id==='work-form'){const w=state.works.find(w=>w.id===f.dataset.workId);const saved=await mutate('/api/works/'+w.id,'PATCH',{version:w.version,...Object.fromEntries(new FormData(f))},false);if(saved&&f.isConnected){
  const updated=state.works.find(item=>item.id===w.id);
  const detail=f.closest('.work-detail');
  detail.querySelector('.work-heading').outerHTML=workHeading(updated,state.events.find(e=>e.id===detail.querySelector('#work-review-content')?.dataset.reviewEvent));
  detail.querySelector('h2').id='dialog-title';
  const recordButton=detail.querySelector('[data-record-work]');
  const recordLabel=workRecordLabel(updated);
  recordButton.setAttribute('aria-label',recordLabel);
  recordButton.title=recordLabel;
  f.closest('details').open=false;
 }}
 if(f.id==='grant-form')return mutate('/api/chances','POST',Object.fromEntries(new FormData(f)));
 if(f.id==='demand-form')return mutate('/api/demands','POST',{...Object.fromEntries(new FormData(f)),requestId});
 });});

document.addEventListener('change',event=>{const e=event.target;runAction(async()=>{
 if(e.id==='movie-board-layout'){
  if(!movieBoardLayouts.includes(e.value))return;
  movieBoardLayout=e.value;
  changeBoardLayout($('#movie-board-cards'),movieBoardLayout);
  try{localStorage.setItem(movieBoardLayoutKey,movieBoardLayout);}catch{}
  return;
 }

 if(e.id==='avatar-file')return uploadAvatar(e);
 if(e.id==='poster-file')return uploadLocalPoster(e);
 if(e.dataset.evidenceUpload&&e.files.length)return uploadEvidenceFiles(e,[...e.files]);
 if((e.dataset.gameUpload||e.dataset.eventUpload)&&e.files.length)return uploadGameFiles(e,[...e.files]);
 if(e.id==='quick-game-images'||e.id==='quick-poster')return previewAttachments(e,true);
 if(e.matches('[data-record-date-input],[data-record-intent],[data-record-state]'))return updateRecordTiming(e);
 if(e.id==='visual-date')return centerAxisDate(e.value||today());
 if(e.name==='type'&&e.form?.querySelector('#quick-episode')){
  e.form.elements.workId.value='';
  updateQuickEpisode();
 }
 if(e.id==='work-select'){updateQuickEpisode();$('#new-work-fields').hidden=!!e.value;$('#new-work-title').required=!e.value;candidateSource=null;selectedDouban=null;searchAbort?.abort();searchSequence++;return;}
 if(e.id==='quick-date'){quickDate=e.value;
 return;}
 if(e.id==='library-type'){libraryType=e.value;return refreshLibraryResults();}
 if(e.id==='library-year'){libraryYear=e.value;return refreshLibraryResults();}
 if(e.id==='library-genre'){libraryGenre=e.value;return refreshLibraryResults();}
 if(e.id==='library-score'){libraryScore=e.value;return refreshLibraryResults();}
 if(e.id==='library-sort'){sort=e.value;return refreshLibraryResults();}
 if(e.dataset.column){if(e.checked)hiddenColumns.delete(e.dataset.column);else hiddenColumns.add(e.dataset.column);localStorage.setItem('life.hiddenColumns.v2',JSON.stringify([...hiddenColumns]));return renderLibrary();}
 if(e.dataset.selectWork){if(e.checked)selected.add(e.dataset.selectWork);else selected.delete(e.dataset.selectWork);return renderLibrary();}
 if(['work-status','work-reveal'].includes(e.id))return saveWorkOption(e);
 });});
document.addEventListener('input',event=>{if(event.target.id==='sidebar-search')return paintSidebarSearch();if(event.target.matches('[data-rating-range]'))return updateMovieRating(event.target);if(event.target.matches('.title-autosize input'))event.target.previousElementSibling.textContent=event.target.value||' ';if(event.target.id==='visual-density')return zoomAxis(Number(event.target.value));if(event.target.id==='library-search'){if(!event.isComposing)searchLibrary(event.target);return;}if(['workTitle','year'].includes(event.target.name)&&event.target.form?.querySelector('#quick-episode'))matchQuickMovie(event.target.form);
 if(event.target.id==='new-work-title'){
 showMovieSuggestions(event.target);
 if(event.target.form?.querySelector('#quick-episode'))fitMovieTitle(event.target,!!event.target.form.elements.workId.value);
 const status=event.target.form?.querySelector('#lookup-status');
 if(status)status.textContent='';
 candidateSource=null;selectedDouban=null;searchAbort?.abort();searchSequence++;if($('#source-candidates'))$('#source-candidates').innerHTML='';}});
document.addEventListener('dragstart',event=>{const card=event.target.closest('[data-drag-event]');if(card?.dataset.dragEvent){event.dataTransfer.setData('text/plain',card.dataset.dragEvent);event.dataTransfer.effectAllowed='move';}});
document.addEventListener('dragover',event=>{const day=event.target.closest('[data-day]');if(day){event.preventDefault();day.classList.add('drag-over');}});
document.addEventListener('dragleave',event=>{event.target.closest('[data-day]')?.classList.remove('drag-over');});
document.addEventListener('wheel',event=>{const scroll=event.target.closest('.visual-scroll');if(!scroll)return;
 if(!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
 event.preventDefault();
 const unit=event.deltaMode===1?16:event.deltaMode===2?scroll.clientHeight:1;
 const delta=Math.max(-160,Math.min(160,event.deltaY*unit));
 if(delta)zoomAxis((zoomFrame?zoomTarget:visualScale)*Math.exp(-delta*.003));
},{passive:false});
document.addEventListener('drop',event=>{const day=event.target.closest('[data-day]');if(!day)return;event.preventDefault();day.classList.remove('drag-over');const e=state.events.find(e=>e.id===event.dataTransfer.getData('text/plain'));if(e&&!e.demandId&&!e.chanceId)runAction(()=>mutate('/api/events/'+e.id,'PATCH',{version:e.version,date:day.dataset.day},false));});
$('#modal').addEventListener('close',()=>{
 searchAbort?.abort();searchSequence++;
 const previous=modalReturnFocus;modalReturnFocus=null;
 if(!previous||!person||$('#modal').open)return;
 if(previous.isConnected)previous.focus?.({preventScroll:true});
 else if(document.activeElement===document.body)document.querySelector('.shell-nav [data-page="'+page.split('/')[0]+'"]')?.focus({preventScroll:true});
});
function planDropDate(scroll,track,x,y){
 const rect=scroll.getBoundingClientRect();if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom)return null;
 const index=T.index(track.dataset.start)+Math.floor((x-rect.left+scroll.scrollLeft-80)/visualScale);
 return Number.isFinite(index)?T.date(index):null;
}
function cancelPlanDrag(returnHome=false,reason='取消'){
 if(planDragFrame!==null){cancelAnimationFrame(planDragFrame);planDragFrame=null;}
 if(!planDrag)return;const drag=planDrag;planDrag=null;drag.fx?.report?.('结束：'+reason);clearTimeout(drag.holdTimer);drag.fx?.clear?.(drag);drag.card.classList.remove('is-plan-dragging');if(returnHome&&drag.fx&&drag.moved)drag.fx.finish(drag,false);else drag.ghost?.remove();drag.marker?.remove();
 if(drag.fx&&drag.moved)planDropClickUntil=Date.now()+300;
 if(drag.handle.hasPointerCapture?.(drag.id))drag.handle.releasePointerCapture(drag.id);
}
function beginPlanDrag(event){
 if(event.isPrimary===false)return false;
 const fx=page==='schedule'?(window.CinemaPlanDragUI||window.CinemaConsole?.planDragUI):null,grip=event.target.closest('[data-plan-drag]'),handle=grip||(fx?event.target.closest('.plan-main'):null);if(!handle||event.button!==0||busy)return false;
 const card=handle.closest('.schedule-plan'),id=grip?.dataset.planDrag||card?.dataset.planId;
 const e=visibleEvents().find(e=>e.id===id);if(!e||!canDragPlan(e))return false;
 // The pressed card/handle must survive hover cleanup: rebuilding plans here
 // detaches them before charge, geometry measurement and pointer capture.
 cancelPlanDrag();stopAxisMotion();stopZoomMotion();hideEventHover(true,true);
 planDrag={id:event.pointerId,event:e,handle,card,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,moved:false,date:null,last:0,fx,pointerType:event.pointerType};
 if(fx){const drag=planDrag;fx.hold(drag);drag.holdTimer=setTimeout(()=>{if(planDrag!==drag)return;activatePlanDrag(drag);updatePlanDropTarget();},500);}
 else handle.setPointerCapture?.(event.pointerId);return true;
}
function activatePlanDrag(drag){
 if(drag.moved||planDrag!==drag)return;
 clearTimeout(drag.holdTimer);drag.moved=true;drag.card.classList.add('is-plan-dragging');drag.ghost=document.createElement('div');drag.ghost.className='plan-drag-ghost';drag.ghost.setAttribute('aria-hidden','true');drag.marker=document.createElement('div');drag.marker.className='plan-drop-marker';drag.marker.setAttribute('aria-hidden','true');document.body.append(drag.ghost,drag.marker);
 drag.fx?.pick(drag);drag.handle.setPointerCapture?.(drag.id);planDragFrame=requestAnimationFrame(tickPlanDrag);
}
function updatePlanDropTarget(){
 const drag=planDrag,scroll=$('.visual-scroll'),track=$('.visual-track');if(!drag?.moved||!scroll||!track)return;
 drag.date=planDropDate(scroll,track,drag.x,drag.y);
 if(drag.fx)drag.fx.move(drag);
 else{drag.ghost.style.transform='translate3d('+(drag.x+14)+'px,'+(drag.y+14)+'px,0)';drag.ghost.textContent=drag.event.title+' · '+(drag.date||'拖到时间轴');}
 drag.marker.hidden=!drag.date;
 if(drag.date){const rect=scroll.getBoundingClientRect(),axis=$('.single-axis')?.getBoundingClientRect(),left=rect.left+80+(T.index(drag.date)-T.index(track.dataset.start)+.5)*visualScale-scroll.scrollLeft;drag.marker.textContent=drag.date;drag.marker.style.transform='translate3d('+left+'px,'+((axis?.top||rect.bottom-60)-24)+'px,0) translateX(-50%)';}
}
function tickPlanDrag(now){
 planDragFrame=null;const drag=planDrag;if(!drag?.moved)return;
 const dt=drag.last?Math.min(.032,(now-drag.last)/1000):.016;drag.last=now;
 if(drag.fx&&typeof window.scrollBy==='function'&&window.innerHeight){const h=window.innerHeight,edge=56,speed=drag.y>=0&&drag.y<edge?-650*(1-drag.y/edge):drag.y<=h&&drag.y>h-edge?650*(1-(h-drag.y)/edge):0;if(speed){window.scrollBy(0,speed*dt);drag.highlightDate=null;}}
 const scroll=$('.visual-scroll');if(scroll){const r=scroll.getBoundingClientRect();
  if(drag.y>=r.top&&drag.y<=r.bottom&&drag.x>=r.left&&drag.x<=r.right){const edge=Math.min(70,r.width/4),speed=drag.x<r.left+edge?-700*(1-(drag.x-r.left)/edge):drag.x>r.right-edge?700*(1-(r.right-drag.x)/edge):0;if(speed){scroll.scrollLeft+=speed*dt;visualScrollLeft=scroll.scrollLeft;recycleAxisIfNeeded();}}
 }
 updatePlanDropTarget();planDragFrame=requestAnimationFrame(tickPlanDrag);
}
function movePlanDrag(event){
 const drag=planDrag;if(!drag||drag.id!==event.pointerId)return false;drag.x=event.clientX;drag.y=event.clientY;
 if(!drag.moved&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>(drag.fx?10:6)){if(drag.fx){cancelPlanDrag(false,'长按前移动超过10px');return false;}activatePlanDrag(drag);}
 if(drag.moved){event.preventDefault();updatePlanDropTarget();}return true;
}
function endPlanDrag(event){
 const drag=planDrag;if(!drag||drag.id!==event.pointerId)return false;
 if(drag.moved){drag.x=event.clientX;drag.y=event.clientY;updatePlanDropTarget();planDropClickUntil=Date.now()+300;}
 const target=event.type==='pointercancel'?null:drag.date,id=drag.event.id,moved=drag.moved,parcel=drag.fx&&moved?drag.ghost:null;
 if(parcel)drag.ghost=null;cancelPlanDrag(false,event.type);if(parcel)drag.ghost=parcel;
 if(target)runAction(async()=>{let saved=null;try{const e=state.events.find(e=>e.id===id);if(!e||!canDragPlan(e))return;saved=await mutate('/api/events/'+id,'PATCH',{version:e.version,date:target,dateIntent:'dated'},false);if(saved&&page==='schedule')toast('已安排到 '+target);}finally{if(parcel)await drag.fx.finish(drag,!!saved);}});
 else{if(parcel)drag.fx.finish(drag,false);if(moved&&event.type!=='pointercancel')toast('未放到时间轴，日期保持不变');}return true;
}
function beginAxisPan(event){
 const scroll=event.target.closest('.visual-scroll');
 if(!scroll||event.button!==0||event.pointerType==='touch'||event.target.closest('.visual-node'))return;
 cancelAxisPan();
 suppressAxisClickUntil=0;
 stopAxisMotion();stopZoomMotion();
 axisPan={id:event.pointerId,startX:event.clientX,left:scroll.scrollLeft,scroll,moved:false,lastX:event.clientX,lastTime:event.timeStamp||Date.now(),velocity:0};
}
function moveAxisPan(event){
 const pan=axisPan;
 if(!pan||pan.id!==event.pointerId)return;
 const dx=event.clientX-pan.startX;
 if(!pan.moved){
  if(Math.abs(dx)<5)return;
  pan.moved=true;
  pan.scroll.classList.add('is-panning');
  pan.scroll.setPointerCapture?.(event.pointerId);
  hideEventHover();
 }
 event.preventDefault();
 const now=event.timeStamp||Date.now(),dt=Math.max(8,now-pan.lastTime);
 pan.velocity=.35*pan.velocity+.65*(pan.lastX-event.clientX)/dt*1000;
 pan.lastX=event.clientX;pan.lastTime=now;
 pan.scroll.scrollLeft=pan.left-dx;
 visualScrollLeft=pan.scroll.scrollLeft;
 recycleAxisIfNeeded();updateVisualRange();
}
function cancelAxisPan(){
 const pan=axisPan;
 axisPan=null;
 if(!pan?.moved)return;
 suppressAxisClickUntil=Date.now()+250;
 pan.scroll.classList.remove('is-panning');
 if(pan.scroll.hasPointerCapture?.(pan.id))pan.scroll.releasePointerCapture(pan.id);
 return pan;
}
function endAxisPan(event){
 if(axisPan?.id!==event.pointerId)return;
 const pan=cancelAxisPan();
 if(!pan||event.type!=='pointerup'||reducedMotion()||(event.timeStamp||Date.now())-pan.lastTime>100)return;
 const speed=Math.max(-2400,Math.min(2400,pan.velocity));
 if(speed)coastAxis(speed);
}

document.addEventListener('error',event=>{const img=event.target;if(img.matches?.('#poster-candidates img')){const button=img.closest('button');button.disabled=true;button.classList.add('poster-unavailable');img.hidden=true;const label=document.createElement('span');label.className='poster-failure';label.textContent='图片暂不可用';button.prepend(label);}else if(img.matches?.('.review-poster, .hall-art img'))img.hidden=true;},true);
document.addEventListener('pointerdown',event=>{if(beginPlanDrag(event))return;if(event.target.closest('.visual-scroll')){clearAxisProximity();clearDensityGhost();}beginAxisPan(event);});
document.addEventListener('pointermove',event=>{if(movePlanDrag(event))return;moveAxisPan(event);if(event.pointerType==='touch')return;if(axisPan?.moved)setAxisFlight(axisPan.velocity);else updateAxisProximity(event);},{passive:false});
document.addEventListener('touchmove',event=>{if(planDrag?.fx&&planDrag.moved)event.preventDefault();},{passive:false});
document.addEventListener('contextmenu',event=>{if(planDrag?.fx&&event.target.closest('.schedule-plan'))event.preventDefault();});
document.addEventListener('pointerup',event=>{if(endPlanDrag(event))return;endAxisPan(event);if(!motionFrame)setAxisFlight(0);if(event.target.matches('[data-rating-range]'))updateMovieRating(event.target);});document.addEventListener('pointercancel',event=>{endPlanDrag(event);endAxisPan(event);setAxisFlight(0);clearAxisProximity();});
document.addEventListener('click',event=>{if(Date.now()<planDropClickUntil||Date.now()<suppressAxisClickUntil&&event.target.closest('.visual-scroll')){event.preventDefault();event.stopImmediatePropagation();}},{capture:true});
document.addEventListener('input',event=>{const form=event.target.closest?.('.movie-title-form');if(form){form.classList.remove('is-title-saved');form.querySelector('[type=submit]')?.setAttribute('aria-label','保存电影名');}});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('#modal').open){cancelPlanDrag(true);
 if(selectedDetailId){
  const id=selectedDetailId;selectDayRecord(id);
  $('[data-day-record="'+id+'"]')?.focus?.({preventScroll:true});
 }else returnToSchedulePlans();}});
document.addEventListener('lostpointercapture',event=>{if(planDrag?.id===event.pointerId)cancelPlanDrag(false,'lostpointercapture');if(axisPan?.id===event.pointerId&&axisPan.scroll===event.target)cancelAxisPan();});
window.addEventListener('blur',()=>{cancelAxisPan();cancelPlanDrag(false,'窗口失焦');});
window.addEventListener('pagehide',()=>{cancelAxisPan();cancelPlanDrag();});
function resizeScheduleAxis(){
 if(page!=='schedule')return;
 const scroller=$('.visual-scroll');
 if(!scroller?.clientWidth)return;
 const prior=Number(scroller.dataset.axisWidth);
 if(prior===scroller.clientWidth)return;
 if(prior)scroller.scrollLeft+=(prior-scroller.clientWidth)/2;
 scroller.dataset.axisWidth=String(scroller.clientWidth);
 updateVisualRange();
}
window.addEventListener('resize',resizeScheduleAxis);
window.addEventListener('hashchange',()=>{const next=pageRoute(location.hash.slice(1));if(next)go(next);});
function backgroundRefresh(){
 if(person&&!document.hidden&&!$('#year-book')?.open&&!$('#modal').open&&!busy&&!activeCell?.box.isConnected)
  return refresh(true,true).catch(()=>$('#sync-status').textContent='连接中断，当前显示上次读取的数据');
}
window.addEventListener('focus',backgroundRefresh);
setInterval(backgroundRefresh,30000);
(async()=>{try{let session=await api('/api/session');preview=session.preview;identityLogin=session.identityLogin===true;if(preview){let selected;try{selected=sessionStorage.getItem(previewPersonKey);}catch{}if(['puppy','jammy'].includes(selected)&&session.person!==selected){person=selected;session=await api('/api/session');}}await enterAccount(session);}catch(e){$('#main').innerHTML=`<div class="page-error">无法连接共享服务：${esc(e.message)}。请启动本地服务器后刷新。</div>`;}})();
