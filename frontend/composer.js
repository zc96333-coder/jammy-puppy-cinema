// Inline schedule composer. References shared application functions at call time.
const LifeComposer=(()=>{
 let tab='plans',draft=null,choosing=false;
 const terminal=()=>typeof window!=='undefined'&&typeof window.CinemaConsole?.channelsHTML==='function'?window.CinemaConsole:null;
 const isOpen=()=>typeof page!=='undefined'&&page==='schedule'&&tab==='create';
 const tabsHTML=(count=visibleEvents().filter(e=>e.state==='plan').length)=>'<div class="composer-tabs" role="tablist" aria-label="日程下半区"><button type="button" role="tab" data-composer="plans" aria-selected="'+(tab==='plans')+'">想做的事 <small>'+count+'</small></button>'+addButton('新增日程',`role="tab" data-composer="create" aria-selected="${tab==='create'}"`)+'</div>';
 function capture(){
  const form=document.querySelector('#quick-form');if(!draft||draft.saving||!isOpen()||!form?.elements)return;
  draft.values={...draft.values,...Object.fromEntries(new FormData(form))};
  draft.link=selectedDouban;draft.source=candidateSource;draft.results=candidates;
  const input=form.querySelector?.('#quick-game-images,#quick-poster');
  if(input?.files){draft.files=Array.from(input.files);draft.imageJob=quickImageJobs.get(form);}
 }
 function cancelPick(){choosing=false;document.querySelector('.composer-closing')?.remove?.();document.querySelector('.composer-panel')?.getAnimations?.().forEach(a=>a.cancel());document.querySelectorAll('.composer-panel > *').forEach(el=>el.getAnimations?.().forEach(a=>a.cancel()));}
 function leave(){capture();cancelPick();searchAbort?.abort();searchSequence++;tab='plans';}
 function start(date=null,{fromAxis=false}={}){
  if(draft?.saving)return;
  if(fromAxis&&draft?.kind&&isOpen()){
   if(date!==draft.values.date)toast('草稿日期未变，可在下方修改');
   document.querySelector('#schedule-plans')?.scrollIntoView?.({behavior:reducedMotion()?'auto':'smooth',block:'nearest'});
   return;
  }
  const resuming=draft?.kind&&!isOpen();
  cancelPick();capture();tab='create';hideEventHover(true);
  if(!draft)draft={kind:null,step:'category',values:{date:date||'',dateIntent:date?'dated':'unsure',count:'1',owner:person},people:3,state:'plan',link:null,source:null,action:null,requestId:null};
  if(terminal())draft.people=3;
  // A timeline shortcut can start a new record, but must not silently redate a paused draft.
  if(date&&!resuming){draft.values.date=date;draft.values.dateIntent='dated';}
  render(document.querySelector('#schedule-plans'),true);
  if(resuming&&date&&date!==draft.values.date)toast('已继续草稿，日期保留为'+timingLabel());
  document.querySelector('#schedule-plans')?.scrollIntoView?.({behavior:reducedMotion()?'auto':'smooth',block:'nearest'});
 }
 document.addEventListener('keydown',advanceNameOnEnter);
 function advanceNameOnEnter(event){
  if(event.key!=='Enter'||event.isComposing||event.keyCode===229||event.defaultPrevented)return;
  const field=event.target;
  if(!field.matches?.('[data-composer-form] [data-composer-step="name"]:not([hidden]) input'))return;
  const next=field.closest('section').querySelector('[data-composer="name-next"]');
  if(!next)return;
  event.preventDefault();
  if(!event.repeat)next.click();
 }
 const button=(action,label,value='')=>'<button type="button" data-composer="'+action+'" data-value="'+esc(value)+'">'+label+'</button>';
 const entryStep=kind=>kind==='punishment'?'punishment-action':['movie','other'].includes(kind)?'name':'work';
 const futurePlan=()=>draft.kind!=='punishment'&&(draft.values.date?draft.values.date>today():draft.values.dateIntent==='future');
 const reviewAllowed=()=>draft.kind==='other'?!futurePlan():quickReviewAvailable(draft.values.date,draft.state);
 function syncTimingReview(){
  const review=document.querySelector('.composer-confirm .composer-review');
  if(!review)return;
  review.hidden=!reviewAllowed();
  review.querySelectorAll?.('input,textarea').forEach(input=>input.disabled=review.hidden);
 }
 function updateTiming(date,intent,status){
  if(!draft||draft.saving)return;
  draft.values.date=date;draft.values.dateIntent=date?'dated':intent||'unsure';
  draft.timingChosen=true;quickDate=date;
  if(status){draft.state=status;quickState=status;}
  document.querySelector('#quick-date').value=date;
  syncTimingReview();
 }
 const timingLabel=()=>draft.values.date|| (draft.values.dateIntent==='future'?'未来':'暂不确定');
 const categoryHTML=()=>'<h3>做什么？</h3><div class="composer-category-list" role="group" aria-label="选择一种活动">'+
  ['movie','book','game','other','punishment'].map(kind=>
   '<button type="button" class="composer-category-option" data-composer="kind" data-value="'+kind+'">'+
   '<span class="composer-category-icon" aria-hidden="true" style="color:'+colors[kind]+'">'+eventArtwork({kind})+'</span>'+
   '<span>'+labels[kind]+'</span></button>'
  ).join('')+'</div>';
 function pane(step,html){return '<section class="composer-step" data-composer-step="'+step+'" '+(draft.step===step?'':'hidden')+'>'+html+'</section>';}
 function render(panel,force=false){
  if(!panel||!draft)return;panel.hidden=false;
  if(!force&&panel.querySelector?.('#quick-form'))return;
  quickKind=draft.kind;quickDate=draft.values.date;quickPeople=draft.people;quickState=draft.state;selectedDouban=draft.link;candidateSource=draft.source;candidates=draft.results||[];
  const kind=draft.kind,options=state.works.filter(w=>w.kind===kind&&!w.deleted),v=draft.values;
  let content=pane('category',terminal()?'':categoryHTML());
  if(kind){
   if(['book','game'].includes(kind))content+=pane('work','<h3>选一个'+labels[kind]+'</h3><div class="composer-choices">'+options.map(w=>button('work',esc(w.title),w.id)).join('')+addButton('新增'+labels[kind],'data-composer="new"')+'</div>'+button('back','‹ 返回','category'));
   content+=pane('name','<h3>'+ (kind==='movie'?'影视作品叫什么？':kind==='other'?'做什么？':kind==='punishment'?'希望做什么？':'叫什么？')+'</h3>'+'<div class="form-group"><input '+(kind==='other'||kind==='punishment'?'id="event-title" name="title"':'id="new-work-title" name="workTitle" autocomplete="off"')+' maxlength="160" aria-label="名称" value="'+esc(v.title||v.workTitle||'')+'">'+(kind==='movie'?'<div class="movie-suggestions composer-choices" hidden></div>':'')+'</div>'+button('name-next','下一步')+button('back','‹ 返回',['movie','other','punishment'].includes(kind)?'category':'work'));
   if(kind==='movie')content+=pane('search','<h3>选对版本</h3>'+filmFormatChoices(v.type?normalizeFilmFormat(v.type):'电影')+'<p class="form-status" id="lookup-status"></p><div id="source-candidates" class="candidate-list">'+candidates.map((c,i)=>'<button type="button" class="candidate" data-source-candidate="'+i+'"><strong>'+esc(c.title)+' · '+esc(c.year||'年份待补充')+'</strong><small>'+esc(c.en||'')+'　'+esc(c.director||'导演暂未获取')+'</small></button>').join('')+'</div><div class="composer-choices"><button type="button" data-source-search="all">重新查找并补全资料</button>'+button('manual','手动添加')+'</div>'+button('back','‹ 返回','name'));
   const metadata=[['en','原名'],['year','年份'],['director',kind==='book'?'作者':kind==='game'?'开发者':'导演'],['genre','类型'],['language','语言'],['country','地区']];
   content+=pane('metadata','<h3>补哪一项？</h3><div class="composer-choices">'+metadata.map(([key,label])=>button('field',label,key)).join('')+'</div>'+button('back','‹ 返回','confirm'));
   content+=pane('field','<h3 id="composer-field-label">年份</h3>'+metadata.map(([key,label])=>'<label class="composer-meta-field" data-meta-field="'+key+'" hidden><span>'+label+'</span><input name="'+key+'" value="'+esc(v[key]||'')+'" '+(key==='year'?'type="number" min="1000" max="2100"':'maxlength="200"')+'></label>').join('')+button('field-next','继续')+button('back','‹ 返回','metadata'));
   content+=pane('date','<h3>哪一天？</h3>'+(terminal()?'<p class="form-status">选好即保存</p>':'')+'<div class="composer-choices">'+button('date-intent','未来','future')+button('date-intent','暂不确定','unsure')+[[-1,'昨天'],[0,'今天'],[1,'明天']].map(([n,label])=>button('date-preset',label,String(n))).join('')+calendarButton(v.date)+'</div><input id="quick-date" name="date" aria-label="日期" type="date" hidden value="'+esc(v.date)+'">'+(terminal()?quickAttachment(kind)+button('date-save','保存')+'<p class="form-error" role="alert"></p>':button('back','确定','confirm')));
   content+=pane('state','<h3>计划还是做过？</h3><div class="composer-choices">'+button('state','想做','plan')+button('state','做了','done')+'</div>'+button('back','‹ 返回','confirm'));
   content+=pane('punishment-action','<h3>惩罚</h3><div class="composer-choices">'+button('grant','获得一次机会')+'<button type="button" data-composer="demand" '+(balance(person)?'':'disabled')+'>提出要求 · 剩 '+balance(person)+' 次</button></div>'+button('back','‹ 返回','category'));
   content+=pane('owner','<h3>谁获得？</h3><div class="composer-choices">'+button('owner','puppy','puppy')+button('owner','jammy','jammy')+'</div><input name="owner" type="hidden" value="'+esc(v.owner||person)+'">'+button('back','‹ 返回','confirm'));
   content+=pane('count','<h3>几次？</h3><input name="count" type="number" min="1" max="20" step="1" value="'+esc(v.count||'1')+'">'+button('back','确定','confirm'));
   if(!terminal()){
    const review=kind==='punishment'?'':`<section class="work-review composer-review">
     <h3>${kind==='other'?'备注':'我的评价'}</h3>
     ${kind==='other'?'':workScoreField('composer-review-score','reviewScore',v.reviewScore)}
     ${workReviewNote(v.note||'',kind==='other'?'备注':'感想')}
    </section>`;
    content+=pane('confirm',`<div class="composer-confirm"><div class="quick-record-heading">${quickAttachment(kind)}<div id="composer-summary"></div></div>${review}
     <div id="composer-timing" class="composer-defaults"></div></div><p class="form-error" role="alert"></p>
     <div class="composer-actions">${button('back','‹ 返回',entryStep(kind))}<button type="submit" class="dark-button">保存</button></div>`);
   }
   content+='<input id="work-select" name="workId" type="hidden" value="'+esc(v.workId||'')+'">';
  }
  const consoleUI=terminal(),form='<form id="quick-form" data-composer-form><fieldset>'+content+'</fieldset></form>';
  const navigation=consoleUI?tabsHTML():'<button type="button" class="composer-return" data-composer="plans"><span aria-hidden="true">‹</span> 返回</button>';
  panel.innerHTML=navigation+'<div class="composer-panel" '+(consoleUI?'data-console="true" role="tabpanel"':'role="region"')+' aria-label="还想做什么">'+(consoleUI?consoleUI.channelsHTML(draft.step==='category'?null:kind,labels,eventArtwork):(kind?'<button type="button" class="composer-kind" data-composer="back" data-value="category" aria-label="更换活动类别">'+eventArtwork({kind})+'<span>'+labels[kind]+'</span></button>':''))+'<div class="composer-progress" aria-hidden="true"><i></i><i></i><i></i></div>'+(consoleUI?'<div class="console-workspace">'+form+'</div>':form)+'</div>';
  const container=panel.querySelector?.('.composer-panel');if(container){container.dataset.phase=draft.step==='category'?'0':draft.step==='confirm'?'2':'1';container.style?.setProperty('--card-color',colors[kind]||'#8fa4c1');}
  if(draft.files?.length){
   const input=panel.querySelector('#quick-game-images,#quick-poster');
   if(input){
    const dt=new DataTransfer();
    for(const file of draft.files)dt.items.add(file);
    input.files=dt.files;
    previewAttachments(input);
    if(draft.imageJob){quickImageJobs.set(input.form,draft.imageJob);lockImageRetry(input.form);}
   }
  }
  if(kind)setStep(draft.step,false);
 }
 function setStep(step,focus=true){
  if(terminal()){draft.people=3;quickPeople=3;if(step==='people'||step==='confirm')step='date';}
  const panel=document.querySelector('.composer-panel'),previous=draft.step;
  panel?.getAnimations?.().forEach(a=>a.cancel());
  document.querySelectorAll('[data-composer-step]').forEach(el=>el.getAnimations?.().forEach(a=>a.cancel()));
  capture();draft.step=step;
  document.querySelectorAll('[data-composer-step]').forEach(el=>el.hidden=el.dataset.composerStep!==step);
  if(draft.kind==='movie'&&terminal()&&step==='date'){
   const v=draft.values,work=state.works.find(w=>w.id===v.workId);
   const target=document.querySelector('[data-composer-step="'+step+'"]');
   if(target?.querySelector){
    target.querySelector('.episode-field')?.remove();
    if(isSeries(work?.type||v.type)){
     target.querySelector('h3')?.insertAdjacentHTML('afterend',episodeField(v.episode??nextEpisode(work?.id)));
    }else delete v.episode;
   }
  }
  if(step==='confirm'){
   const v=draft.values,w=state.works.find(w=>w.id===v.workId),title=w?.title||v.workTitle||v.title||'';
   const planned=futurePlan();
   syncTimingReview();
   const series=draft.kind==='movie'&&isSeries(w?.type||v.type);
   if(!series)delete v.episode;
   const episode=series?episodeField(v.episode??nextEpisode(w?.id)):'';
   let summary='<strong class="composer-title">'+esc(draft.kind==='punishment'?(draft.action==='grant'?'获得机会':title):title)+'</strong>'+episode;
   const timing=recordTiming(v.date,draft.kind==='punishment'?'':planned?'plan':draft.state,draft.action==='grant'?null:v.dateIntent,'');
   if(draft.kind==='punishment'){
    if(draft.action==='grant')summary+='<div class="composer-defaults">'+button('back',esc(v.owner)+' → '+(v.owner==='puppy'?'jammy':'puppy'),'owner')+button('back',esc(v.count)+' 次','count')+'</div>';
    else summary+='<div class="muted">'+esc(person)+' → '+(person==='puppy'?'jammy':'puppy')+'</div>';
   }
   if(['movie','book'].includes(draft.kind)&&!v.workId)summary+='<div class="composer-meta-summary">'+esc([v.year,v.director,draft.link?'已关联豆瓣':''].filter(Boolean).join(' · '))+'</div>'+button('back','补充资料','metadata');
   document.querySelector('#composer-summary').innerHTML=summary;
   document.querySelector('#composer-timing').innerHTML=timing;
  }
  if(panel)panel.dataset.phase=step==='category'?'0':step==='confirm'?'2':'1';
  if(step==='date')document.querySelectorAll('[data-composer="date-intent"]').forEach(b=>b.disabled=draft.kind==='punishment'&&draft.action==='grant');
  const badge=document.querySelector('.composer-kind');if(badge)badge.hidden=step==='category';
  updateTrail(panel,step,focus);
  terminal()?.setChannel(step==='category'?null:draft.kind);
  if(focus){
   const section=document.querySelector('[data-composer-step="'+step+'"]'),direction=step==='category'||previous==='confirm'?-1:1;
   if(!terminal()&&!reducedMotion()){
    section?.animate?.([{opacity:0,transform:'translate3d('+direction*6+'px,4px,0)'},{opacity:1,transform:'translate3d(0,0,0)'}],{duration:240,easing:'cubic-bezier(.16,1,.3,1)'});
   }
   section?.querySelector?.('input:not([type=hidden]),button')?.focus?.({preventScroll:true});
  }
 }
 function updateTrail(panel,step,animate=false){
  if(terminal()){
   const v=draft.values,w=state.works.find(w=>w.id===v.workId),content=draft.action==='grant'&&draft.kind==='punishment'?'获得机会':w?.title||v.workTitle||v.title||'';
   terminal().updateSteps?.({step,content,contentStep:entryStep(draft.kind),dateLabel:timingLabel(),ready:!!content,dateReady:!!draft.timingChosen||!!v.date||step==='confirm',animate});return;
  }
  if(!panel?.querySelector||!document.createElement)return;
  let trail=panel.querySelector('.composer-trail');if(!trail){trail=document.createElement('div');trail.className='composer-trail';panel.querySelector('form')?.before(trail);}
  const v=draft.values,w=state.works.find(w=>w.id===v.workId),title=w?.title||v.workTitle||v.title||'';
  trail.hidden=step==='category';
  const nameStep=['movie','other','punishment'].includes(draft.kind)?'name':'work';
  trail.innerHTML=(title?button('back',esc(title),nameStep):'')+(['date','state','metadata','field'].includes(step)?button('back',esc(timingLabel()),'date'):'');
 }
 function chooseKind(kind){
  capture();if(draft.kind===kind){draft.step=entryStep(kind);render(document.querySelector('#schedule-plans'),true);return;}
  searchAbort?.abort();searchSequence++;selectedDouban=null;candidateSource=null;candidates=[];
  draft.files=[];draft.imageJob=null;
  draft.kind=kind;draft.link=null;draft.source=null;draft.results=[];draft.values={date:draft.values.date,dateIntent:draft.values.dateIntent,owner:person,count:'1'};
  draft.step=entryStep(kind);render(document.querySelector('#schedule-plans'),true);
 }
 function pickCategory(kind){
  if(choosing||!draft||(!terminal()&&draft.step!=='category'))return;
  const previous=!terminal()&&!reducedMotion()?document.querySelector('.composer-panel')?.getBoundingClientRect?.():null;
  choosing=true;
  try{
   chooseKind(kind);
   if(terminal()){
    setStep(draft.step,false);
    terminal().connect(kind);
    document.querySelector('[data-composer-step="'+draft.step+'"]')?.querySelector?.('input:not([type=hidden]),button')?.focus?.({preventScroll:true});
   }else{
    setStep(draft.step,true);
    const panel=document.querySelector('.composer-panel');
    const next=previous&&panel?.getBoundingClientRect?.();
    if(next?.width&&previous.width){
     const sides=Math.max(0,(next.width-previous.width)/2);
     const bottom=Math.min(next.height*.16,Math.max(12,next.height-previous.height));
     panel.animate?.([
      {clipPath:'inset(0 '+sides+'px '+bottom+'px round 18px)'},
      {clipPath:'inset(0 0 0 0 round 18px)'}
     ],{duration:360,easing:'cubic-bezier(.22,1,.36,1)'});
    }
   }
  }finally{choosing=false;}
 }
 function collapsedPanelFrame(button,panel){
  const width=Math.min(button.width,panel.width),height=Math.min(button.height,panel.height);
  const left=Math.max(0,Math.min(panel.width-width,button.left-panel.left));
  return {
   clipPath:'inset(0 '+(panel.width-left-width)+'px '+(panel.height-height)+'px '+left+'px round 18px)',
   transform:'translate('+(button.left-panel.left-left)+'px,'+(button.top-panel.top)+'px)'
  };
 }
 const expandedPanelFrame={clipPath:'inset(0 0 0 0 round 18px)',transform:'translate(0,0)'};
 function returnToPlans(){
  cancelPick();
  const panel=!terminal()&&!reducedMotion()?document.querySelector('#schedule-plans .composer-panel'):null;
  const origin=panel?.getBoundingClientRect?.();
  capture();searchAbort?.abort();searchSequence++;tab='plans';hideEventHover(true);renderSchedulePlans();
  const button=document.querySelector('#schedule-plans [data-composer="create"]');
  const target=button?.getBoundingClientRect?.();
  button?.focus?.({preventScroll:true});
  if(!panel?.animate||!origin?.width||!origin.height||!target?.width||!target.height)return;

  panel.inert=true;
  panel.classList.add('composer-closing');
  Object.assign(panel.style,{
   left:origin.left+'px',top:origin.top+'px',width:origin.width+'px',height:origin.height+'px'
  });
  document.body.append(panel);
  panel.querySelector('[data-composer-step]:not([hidden])')?.animate?.(
   [{opacity:1},{opacity:0}],{duration:135,fill:'forwards'});
  const duration=390;
  const shrink=panel.animate([expandedPanelFrame,collapsedPanelFrame(target,origin)],{
   duration,easing:'cubic-bezier(.4,0,.24,1)'
  });
  button.animate?.([{opacity:0},{opacity:0,offset:.84},{opacity:1}],{duration});
  button.querySelector('svg')?.animate?.(
   [{opacity:0},{opacity:1}],{delay:duration,duration:110,easing:'ease-out',fill:'backwards'});
  shrink.onfinish=shrink.oncancel=()=>panel.remove();
 }
 async function click(b,transitioned=false){
  if(draft?.saving)return;
  const action=b.dataset.composer,value=b.dataset.value;
  if(!transitioned&&terminal()?.transition){
   // Validate before an exit; invalid input must stay visible and focused.
   let valid=true;
   if(action==='name-next')valid=!!document.querySelector(draft?.kind==='other'||draft?.kind==='punishment'?'#event-title':'#new-work-title')?.value?.trim();
   if(action==='date-save')valid=!!document.querySelector('#quick-date')?.value;
   if(valid&&action!=='date-save'&&!action.startsWith('date-')&&!(action==='date-intent'&&draft?.kind==='punishment'&&draft?.action==='grant'))return terminal().transition(()=>click(b,true));
  }
  if(action==='resume'){
   if(!draft||!document.querySelector('#schedule-plans .composer-panel'))return start();
   tab='create';
   hideEventHover(true);
   return;
  }
  if(action==='create'){
   const motion=!terminal()&&!reducedMotion();
   const origin=motion?b.getBoundingClientRect?.():null;
   start();
   if(!terminal()){
    const panel=document.querySelector('#schedule-plans .composer-panel');
    const target=origin&&panel?.getBoundingClientRect?.();
    if(target?.width&&target.height&&origin.width&&origin.height){
     panel.animate?.([collapsedPanelFrame(origin,target),expandedPanelFrame],{duration:460,easing:'cubic-bezier(.22,1,.36,1)'});
     panel.querySelector?.('[data-composer-step]:not([hidden])')?.animate?.([
      {opacity:0,transform:'translateY(-5px)'},{opacity:1,transform:'translateY(0)'}
     ],{duration:220,delay:95,easing:'ease-out',fill:'backwards'});
    }
    panel?.querySelector?.('[data-composer-step]:not([hidden]) button')?.focus?.({preventScroll:true});
   }
   return;
  }
  if(action==='plans')return returnToPlans();
  if(choosing)return;
  if(!draft)return;
  if(action==='kind')return pickCategory(value);
  if(action==='date-save'&&terminal())return finishDate(true);
  if(action==='back'){if(value==='confirm'&&['date','count'].includes(draft.step)){const input=document.querySelector('[data-composer-step="'+draft.step+'"] input');if(input&&!input.reportValidity())return;if(draft.step==='date'){if(input?.value)draft.values.dateIntent='dated';draft.timingChosen=true;}}return setStep(value);}
  if(action==='work'){
   if(draft.kind==='movie')document.querySelector('#new-work-title').value=state.works.find(w=>w.id===value)?.title||'';
   capture();
   if(draft.values.workId!==value){delete draft.values.episode;document.querySelector('.composer-panel .episode-field')?.remove?.();}
   draft.values.workId=value;document.querySelector('#work-select').value=value;return setStep(terminal()?'date':'confirm');}
  if(action==='new'){document.querySelector('#work-select').value='';draft.values.workId='';return setStep('name');}
  if(action==='name-next'){
   const input=document.querySelector(draft.kind==='other'||draft.kind==='punishment'?'#event-title':'#new-work-title');
   if(!input.value.trim()){input.setCustomValidity('请填一个名称');input.reportValidity();input.setCustomValidity('');return;}
   capture();if(draft.kind==='movie'){
    const matches=state.works.filter(w=>w.kind==='movie'&&!w.deleted&&w.title===input.value.trim());
    if(matches.length===1)return click({dataset:{composer:'work',value:matches[0].id}},true);
    document.querySelector('#work-select').value='';
    draft.values.workId='';
    delete draft.values.episode;
    document.querySelector('.composer-panel .episode-field')?.remove?.();
    setStep('search');return searchSource();}return setStep(terminal()?'date':'confirm');
  }
  if(action==='manual'){selectedDouban=null;candidateSource=null;draft.link=null;draft.source=null;return field('year');}
  if(action==='field')return field(value);
  if(action==='field-next'){const input=document.querySelector('[data-meta-field="'+draft.field+'"] input');if(input&&!input.reportValidity())return;return setStep(terminal()&&!draft.timingChosen?'date':'confirm');}
  if(action==='state'){draft.state=value;quickState=value;if(value==='done'&&!document.querySelector('#quick-date').value){document.querySelector('#quick-date').value=today();draft.values.date=today();draft.values.dateIntent='dated';}return setStep('confirm');}
  if(action==='date-intent'){if(draft.kind==='punishment'&&draft.action==='grant')return;document.querySelector('#quick-date').value='';draft.values.date='';draft.values.dateIntent=value;draft.timingChosen=true;draft.state='plan';quickState='plan';return terminal()?finishDate():setStep('confirm');}
  if(action==='date-preset'){draft.values.date=shift(today(),Number(value));document.querySelector('#quick-date').value=draft.values.date;draft.values.dateIntent='dated';draft.timingChosen=true;return terminal()?finishDate():setStep('confirm');}
  if(action==='owner'){document.querySelector('[name=owner]').value=value;return setStep('confirm');}
  if(action==='grant'){draft.action='grant';if(!document.querySelector('#quick-date').value)document.querySelector('#quick-date').value=today();draft.values.date=document.querySelector('#quick-date').value;draft.values.dateIntent='dated';return setStep(terminal()?'date':'confirm');}
  if(action==='demand'){if(!balance(person))return;draft.action='demand';draft.requestId=newRequestId();return setStep('name');}
 }
 function field(key){setStep('field');draft.field=key;document.querySelectorAll('[data-meta-field]').forEach(el=>el.hidden=el.dataset.metaField!==key);const label=document.querySelector('[data-meta-field="'+key+'"]');document.querySelector('#composer-field-label').textContent=label?.querySelector('span')?.textContent||'资料';label?.querySelector('input')?.focus();}
 function chooseSourceCandidate(index,transitioned=false){if(!transitioned&&terminal()?.transition)return terminal().transition(()=>chooseSourceCandidate(index,true));chooseSource(index);if(candidateSource){capture();setStep(terminal()?'date':'confirm');}}
 function finishDate(custom=false){
  const input=document.querySelector('#quick-date'),form=document.querySelector('#quick-form');
  if(custom){if(!input.value){input.setCustomValidity('请选择日期，或点未来／暂不确定');input.reportValidity();input.setCustomValidity('');return;}if(!input.reportValidity())return;draft.values.date=input.value;draft.values.dateIntent='dated';}
  draft.timingChosen=true;
  return save(form);
 }
 function payload(){
  const v=draft.values;if(draft.kind==='punishment')return draft.action==='grant'?{owner:v.owner,count:Number(v.count),date:v.date}:{title:v.title,date:v.date,dateIntent:v.date?'dated':v.dateIntent||'unsure',requestId:draft.requestId};
  // 有作品的记录（影视/图书/游戏）把感想写进这个人对这次日程的评价里，
  // 详情页顶部就是「评分与感受」，不再另起一块「这次的感想」；日常类没有评价栏，仍记在日程上。
  const planned=futurePlan();
  const data={kind:draft.kind,date:v.date,dateIntent:v.date?'dated':v.dateIntent||'unsure',participants:3,state:planned?'plan':draft.state,note:!planned&&draft.kind==='other'?(v.note||'').trim():''};
  if(draft.kind!=='other'&&reviewAllowed()){
   if(v.reviewScore!=null&&v.reviewScore!=='')data.reviewScore=v.reviewScore;
   if(v.note?.trim())data.reviewNote=v.note.trim();
  }
  if(draft.kind==='movie'&&v.episode)data.episode=Number(v.episode);
  if(v.workId)data.workId=v.workId;else if(draft.kind==='other')data.title=v.title;else{data.workTitle=v.workTitle;for(const key of ['en','year','director','genre','language','country','type'])data[key]=v[key];if(draft.link)data.douban={id:draft.link.id,rating:draft.link.rating??null,checkedAt:draft.link.checkedAt||'',ratingNote:draft.link.notice||'豆瓣资料快照，非实时'};if(draft.source?.nameSourceUrl)data.nameSourceUrl=draft.source.nameSourceUrl;}return data;
 }
 async function save(form){
  if(!draft||draft.saving||busy)return;
  if(terminal()?draft.step!=='date'||!draft.timingChosen:draft.step!=='confirm')return;capture();
  const score=form.elements?.reviewScore;
  if(reviewAllowed()&&score&&!score.reportValidity())return;
  const episode=form.elements?.episode;
  if(episode&&!episode.reportValidity())return;
  const needsName=!(draft.values.workId||draft.kind==='punishment'&&draft.action==='grant');
  if(needsName&&!(draft.values.workTitle||draft.values.title||'').trim())return setStep('name');
  const data=payload(),current=draft;current.saving=true;form.querySelector('.form-error').textContent='';form.querySelector('fieldset').disabled=true;
  try{
   const path=draft.kind==='punishment'?(draft.action==='grant'?'/api/chances':'/api/demands'):'/api/events';
   const files=form.querySelector('#quick-game-images,#quick-poster');
   const saved=files?.files?.length||quickImageJobs.has(form)
    ?await saveQuickWithImages(form,data,files,true)
    :await mutate(path,'POST',data,false);
   if(saved){
    if(terminal()?.transition)await terminal().transition(()=>{});
    const panel=isOpen()?document.querySelector('.composer-panel'):null;
    if(!terminal()&&panel?.animate&&!reducedMotion()){const fold=panel.animate([{opacity:1,scale:'1',translate:'0 0'},{opacity:0,scale:'.96',translate:'0 18px'}],{duration:280,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});try{await fold.finished;}catch{}}
    draft=null;tab='plans';if(page==='schedule'){renderSchedule();const card=document.querySelector('[data-event="'+saved.id+'"]')?.closest?.('.schedule-plan');if(!reducedMotion())card?.animate?.([{opacity:0,translate:'0 -10px',scale:'.98'},{opacity:1,translate:'0 0',scale:'1'}],{duration:480,easing:'cubic-bezier(.16,1,.3,1)'});}
   }
   else if(!form.querySelector('.form-error').textContent)form.querySelector('.form-error').textContent='未保存，请重试。';
  }finally{current.saving=false;form.querySelector('fieldset').disabled=false;}
 }
 function reset(){cancelPick();searchAbort?.abort();searchSequence++;draft=null;tab='plans';}
 return {isOpen,tabsHTML,capture,leave,reset,start,render,click,save,chooseSourceCandidate,payload,updateTiming,getDraft:()=>draft};
})();
