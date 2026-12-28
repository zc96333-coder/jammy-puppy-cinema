const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createRepository}=require('../backend/repository.cjs'),{createService}=require('../backend/service.cjs');

test('episode poster stars persist independently across board, editor and picker',t=>{
 const h=harness(t),s=h.service,id='film-1';
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 let w=s.snapshot('puppy').works.find(x=>x.id===id);
 const upload=(episode,owner='puppy')=>w=s.uploadPoster(id,{version:w.version,jpeg,episode},owner);
 const base=upload().posters.puppy.url;
 const a=upload(6).episodePosters.puppy[6],b=upload(7).episodePosters.puppy[7];
 const other=upload(6,'jammy').episodePosters.jammy[6];
 const pick=(episode,imageId)=>w=s.setCover({kind:'poster',id,episode,imageId,version:w.version},'puppy');
 pick(6,other);
 assert.equal(w.sharedCovers[6],other);
 assert.throws(()=>pick(-1,b),/集数/);
 for(const url of [b,base,a]){
  pick(6,url);
  h.context.series=s.snapshot('puppy').works.find(x=>x.id===id);
  for(const [episode,expected] of [[6,url],[7,b],[8,base]]){
   h.context.view={...h.context.series,episode,session:{id:'session',episode}};
   assert.equal(h.run('galleryImages(view)[0]'),expected);
   assert.equal(h.run('galleryImages(view).length'),4);
   assert.ok(h.run('moviePosterCard(view)').includes('src="'+expected+'"'));
   assert.ok(h.run('workHeading(series,view.session)').includes('src="'+expected+'"'));
   const thumbs=h.run('posterThumbnails(series,view.episode)');
   assert.equal(thumbs.match(/aria-pressed="true"/g)?.length,1);
   assert.ok(thumbs.split('<span class="record-thumb">').find(x=>x.includes('aria-pressed="true"')).includes(expected));
  }
  assert.equal(h.run("personPoster(series,'jammy',6).url"),url);
 }
 w=s.updateWork(id,{version:w.version,removePosterUrl:a},'puppy');
 assert.equal(w.episodePosters.puppy[6],undefined);
 assert.equal(w.episodePosters.puppy[7],b);
});

test('Enter in the homepage name step advances once and leaves IME confirmation alone',()=>{
 let keydown,advanced=0,prevented=0;
 const document={addEventListener(type,fn){if(type==='keydown')keydown=fn;}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/composer.js','utf8'),{document});
 const target={matches:()=>true,closest:()=>({querySelector:()=>({click(){advanced++;}})})};
 const event={key:'Enter',target,preventDefault(){prevented++;}};
 keydown({...event,isComposing:true});
 keydown({...event,keyCode:229});
 keydown({...event,target:{matches:()=>false}});
 assert.equal(prevented,0);
 keydown(event);
 keydown({...event,repeat:true});
 assert.equal(advanced,1);
 assert.equal(prevented,2);
});

test('other pixel pages retain controls and use matching pixel heading icons without writes',t=>{
 const h=harness(t);h.context.window.CinemaPixel={icon:name=>'<svg class="pixel-icon" data-icon="'+name+'"></svg>'};
 const before=h.service.snapshot('puppy');
 for(const [target,icon]of [['movie','clapper'],['book','book'],['game','game'],['punishment','gift'],['stats','chart'],['daily','journal']]){
  h.context.targetPage=target;h.run('page=targetPage;render()');assert.ok(h.main().includes('data-icon="'+icon+'"'));assert.match(h.main(),/page-heading/);
 }
 assert.equal(h.run("eventArtwork({kind:'movie'})===categoryArtwork('movie')&&eventArtwork({kind:'other'})===categoryArtwork('daily')"),true);
 assert.deepEqual(h.service.snapshot('puppy'),before);
 h.run("delete window.CinemaPixel;page='movie';renderLibrary()");assert.doesNotMatch(h.main(),/pixel-icon/);assert.match(h.main(),/显示列/);
});
test('console flows directly from content to date with no participant controls and always saves together',async t=>{
 const h=harness(t),theme=vm.createContext({window:{}}),steps=[];vm.runInContext(fs.readFileSync(__dirname+'/pixel-console.js','utf8'),theme);
 h.context.window.CinemaConsole={channelsHTML:theme.window.CinemaConsole.channelsHTML,setChannel(){},connect(){},updateSteps:data=>steps.push(data)};
 const attempts=[],fieldset={disabled:false},error={textContent:''};h.nodes.set('#quick-form',{querySelector:s=>s==='fieldset'?fieldset:error});h.context.captureSave=data=>attempts.push(data);h.run('mutate=async(path,method,data)=>{captureSave(data);return null;}');
 h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");
 assert.doesNotMatch(h.nodes.get('#schedule-plans').innerHTML,/data-composer-step="people"|谁一起|data-composer="people"/);
 await h.run("LifeComposer.click({dataset:{composer:'work',value:'test-game'}})");assert.equal(h.run('LifeComposer.getDraft().step'),'date');assert.equal(steps.at(-1).step,'date');
 await h.run("LifeComposer.click({dataset:{composer:'date-intent',value:'unsure'}})");assert.equal(h.run('LifeComposer.getDraft().step'),'date');assert.equal(attempts.length,1);assert.match(error.textContent,/未保存/);assert.equal(fieldset.disabled,false);
 assert.doesNotMatch(h.nodes.get('#schedule-plans').innerHTML,/确认一下|data-composer-step="confirm"/);
 h.run('LifeComposer.getDraft().people=1');assert.equal(h.run('LifeComposer.payload().participants'),3);assert.equal(h.run('LifeComposer.payload().dateIntent'),'unsure');
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'date'}})");await h.run("LifeComposer.click({dataset:{composer:'date-preset',value:'1'}})");assert.equal(h.run('LifeComposer.payload().date'),h.run('shift(today(),1)'));assert.equal(h.run('LifeComposer.payload().participants'),3);
 assert.equal(attempts.length,2);
});

test('console date selection saves immediately once, preserves custom date validation and resets after success',async t=>{
 const h=harness(t),theme=vm.createContext({window:{}});vm.runInContext(fs.readFileSync(__dirname+'/pixel-console.js','utf8'),theme);h.context.window.CinemaConsole={channelsHTML:theme.window.CinemaConsole.channelsHTML,setChannel(){},connect(){}};
 h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'other'}})");
 h.run("LifeComposer.getDraft().values.title='测试散步'");await h.run("LifeComposer.click({dataset:{composer:'back',value:'date'}})");
 let posts=0,validity='',release;const fieldset={disabled:false},error={textContent:''},input={value:'',reportValidity(){return !validity;},setCustomValidity(v){validity=v;}};
 h.nodes.set('#quick-date',input);h.nodes.set('#quick-form',{querySelector:s=>s==='fieldset'?fieldset:error});
 h.context.persist=async(path,method,data)=>{posts++;await new Promise(r=>release=r);return h.service.createEvent(data,'puppy');};h.run('mutate=persist;renderSchedule=()=>{};');
 await h.run("LifeComposer.click({dataset:{composer:'date-save'}})");assert.equal(posts,0);
 input.value='2026-11-01';const saving=h.run("LifeComposer.click({dataset:{composer:'date-save'}})");assert.equal(posts,1);assert.equal(fieldset.disabled,true);
 await h.run("LifeComposer.click({dataset:{composer:'date-save'}})");assert.equal(posts,1);release();await saving;
 assert.equal(h.run('LifeComposer.getDraft()'),null);assert.equal(fieldset.disabled,false);
 const event=h.service.snapshot('puppy').events.find(e=>e.title==='测试散步');assert.equal(event.date,'2026-11-01');assert.equal(event.participants,3);
});
test('opt-in console uses fixed channels and bypasses card geometry while preserving composer state',async t=>{
 const h=harness(t),theme=vm.createContext({window:{}}),channels=[];vm.runInContext(fs.readFileSync(__dirname+'/pixel-console.js','utf8'),theme);
 h.context.window.CinemaConsole={channelsHTML:theme.window.CinemaConsole.channelsHTML,setChannel:k=>channels.push(k),connect:k=>channels.push('connect:'+k)};
 h.run('renderSchedule();LifeComposer.start()');let html=h.nodes.get('#schedule-plans').innerHTML;assert.match(html,/data-console="true"/);assert.equal((html.match(/class="console-channel"/g)||[]).length,5);assert.doesNotMatch(html,/class="composer-deck"/);
 h.context.channelButton={dataset:{composer:'kind',value:'game'},getBoundingClientRect(){assert.fail('console must not measure or expand a card');},animate(){assert.fail('console must not animate a card');}};
 await h.run('LifeComposer.click(channelButton)');assert.equal(h.run('LifeComposer.getDraft().kind'),'game');assert.equal(h.run('LifeComposer.getDraft().step'),'work');assert.ok(channels.includes('connect:game'));
 html=h.nodes.get('#schedule-plans').innerHTML;assert.equal((html.match(/class="console-channel"/g)||[]).length,5);assert.match(html,/class="console-workspace"/);
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'category'}})");assert.equal(channels.at(-1),null);
 await h.run('LifeComposer.click(channelButton)');assert.equal(h.run('LifeComposer.getDraft().step'),'work');assert.equal(channels.at(-1),'connect:game');
 for(const [kind,step]of [['movie','name'],['book','work'],['other','name'],['punishment','punishment-action']]){h.context.channelButton.dataset.value=kind;await h.run('LifeComposer.click(channelButton)');assert.equal(h.run('LifeComposer.getDraft().step'),step);assert.equal(channels.at(-1),'connect:'+kind);assert.equal((h.nodes.get('#schedule-plans').innerHTML.match(/class="console-channel"/g)||[]).length,5);}
});
function harness(t){const repo=createRepository();t.after(()=>repo.close());const service=createService(repo);service.seed(require('../data/film-records-snapshot.json'));const nodes=new Map();const node=key=>{if(!nodes.has(key))nodes.set(key,{innerHTML:'',textContent:'',dataset:{},attributes:{},setAttribute(k,v){this.attributes[k]=v;},style:{},classList:{add(){},remove(){},toggle(){}},addEventListener(){},close(){},showModal(){}});return nodes.get(key);};const query=key=>{
 const hasPanel=node('#main').innerHTML.includes('id="movie-panel"');
 if(!hasPanel&&['#movie-panel','.movie-panel-list','.movie-panel .table-wrap'].includes(key))return null;
 if(key==='#movie-panel'){
  const panel=node(key);
  panel.firstElementChild=node('.movie-panel-list');
  panel.querySelector=selector=>node('.movie-panel '+selector);
  return panel;
 }
 return node(key);
};const context=vm.createContext({TimelineEngine:require('./timeline-engine.js'),console,Date,Set,Map,URL,JSON,Number,String,Object,Array,FormData,AbortController,location:{hash:''},history:{replaceState(){}},document:{querySelector:query,querySelectorAll(){return [];},addEventListener(){}},window:{addEventListener(){}},localStorage:{getItem(){return null;}},setInterval(){},setTimeout(){},clearTimeout(){}});vm.runInContext(fs.readFileSync(__dirname+'/film-metadata.js','utf8'),context);vm.runInContext(fs.readFileSync(__dirname+'/composer.js','utf8'),context);const source=fs.readFileSync(__dirname+'/life.js','utf8');vm.runInContext(source.slice(0,source.lastIndexOf('(async()=>{try{const session=')),context);context.initialState=service.snapshot('puppy');vm.runInContext('state=initialState;preview=true;',context);return {context,nodes,service,run(code){return vm.runInContext(code,context);},main(){return node('#main').innerHTML.replace('id="movie-panel"></div>','id="movie-panel">'+node('#movie-panel').innerHTML+'</div>');}};}
test('single visual timeline renders event names with no category tabs or tables',t=>{const h=harness(t);h.run("visualFocus='2026-10-05';renderSchedule()");const html=h.main();assert.match(html,/aria-label="饮食男女/);assert.match(html,/aria-label="登堂入室/);assert.match(html,/data-day="2026-10-05"/);assert.equal((html.match(/class="single-axis"/g)||[]).length,1);assert.equal((html.match(/class="visual-node /g)||[]).length,11);assert.doesNotMatch(html,/<table|event-card|data-timeline-filter|class="summary"|upcoming/);const visible=html.replace(/<[^>]*>/g,'').replace('今天','').replace(/[一二三四五六七八九十]+月/g,'');assert.ok(visible.includes('戏梦巴黎'));assert.match(html,/data-quick/);});
test('all content kinds share the same axis and plan versus done has a graphical state',t=>{const h=harness(t);h.service.createEvent({kind:'book',workTitle:'测试书',date:'2026-10-13',state:'plan',participants:1},'puppy');h.service.createEvent({kind:'game',workTitle:'测试游戏',date:'2026-10-13',state:'done',participants:2},'jammy');h.service.createEvent({kind:'other',title:'散步',date:'2026-10-13',state:'done',participants:3},'puppy');h.service.grant({owner:'puppy',date:'2026-10-13'},'puppy');h.context.updated=h.service.snapshot('puppy');h.run('state=updated;renderSchedule()');assert.match(h.main(),/data-day-group="2026-10-13"/);h.context.hoverNode={getBoundingClientRect(){return {left:300,top:350,width:36,bottom:386};}};h.context.window.innerWidth=1000;h.run("pinDay('2026-10-13',hoverNode)");const detail=h.nodes.get('#event-detail-row').innerHTML;for(const title of ['测试书','测试游戏','散步','机会'])assert.ok(detail.includes(title));assert.equal((detail.match(/data-day-record=/g)||[]).length,4);assert.match(h.main(),/day-group is-done/);assert.equal((h.main().match(/class="single-axis"/g)||[]).length,1);});
test('movie library keeps independent score labels and ten works',t=>{const h=harness(t);h.run("page='movie';renderLibrary()");assert.match(h.main(),/puppy 的评价/);assert.match(h.main(),/jammy 的评价/);assert.match(h.main(),/movie-table-count">10 部/);assert.match(h.main(),/movie-library-management-panel" hidden/);assert.match(h.main(),/library-refinement-fields" hidden/);assert.doesNotMatch(h.main(),/id="bulk-delete"/);h.run("selectMode=true;selected.add('film-1');renderLibrary()");assert.match(h.main(),/已选 1 部/);assert.match(h.main(),/id="bulk-delete"/);});
test('empty book and game pages guide to the same schedule entry, not fake data',t=>{const h=harness(t);h.run("page='book';renderLibrary()");assert.match(h.main(),/下一本想一起读什么/);assert.match(h.main(),/data-quick-kind="book" aria-label="添加图书" title="添加图书"><svg[^>]*><path d="M12 5v14M5 12h14"\/><\/svg><\/button>/);assert.doesNotMatch(h.main(),/在日程里记一次/);h.run("page='game';renderLibrary()");assert.match(h.main(),/下一局/);assert.match(h.main(),/计数 0/);});
test('preview clearly identifies local storage server, punishment balance starts at zero',t=>{const h=harness(t);h.run('navigation();renderPunishments()');assert.match(h.nodes.get('#preview').innerHTML,/本地预览身份/);assert.match(h.main(),/机会获得记录/);assert.match(h.main(),/未使用的机会/);assert.match(h.main(),/disabled/);});
test('library redaction never renders hidden review note or rating',t=>{const h=harness(t);const w=h.service.snapshot('puppy').works[0];h.service.updateWork(w.id,{version:w.version,reveal:true});h.service.review(w.id,{score:9.3,note:'PRIVATE REVIEW',submitted:true},'jammy');h.context.updated=h.service.snapshot('puppy');h.run("state=updated;page='movie';renderLibrary()");assert.match(h.main(),/待揭晓/);assert.equal(h.main().includes('PRIVATE REVIEW'),false);});
test('dragging blank timeline pans left/right without creating or modifying a record',t=>{const h=harness(t),scroll={scrollLeft:500,classList:{add(){},remove(){}},setPointerCapture(){},hasPointerCapture(){return true;},releasePointerCapture(){}};h.context.down={target:{closest(selector){return selector==='.visual-scroll'?scroll:null;}},button:0,pointerId:7,pointerType:'mouse',clientX:100};h.context.move={pointerId:7,clientX:180,preventDefault(){}};h.context.up={pointerId:7};h.run('beginAxisPan(down);moveAxisPan(move)');assert.equal(scroll.scrollLeft,420);assert.equal(h.run('axisPan.moved'),true);h.run('endAxisPan(up)');assert.equal(h.run('axisPan'),null);assert.equal(h.run('suppressAxisClickUntil>Date.now()'),true);assert.equal(h.service.snapshot('puppy').events.length,12);});
test('touch scrolling is left to the browser and the axis is recycled only after it settles',t=>{
 const h=harness(t),timers=[];
 const scroll={scrollLeft:30,scrollWidth:1200,clientWidth:350};
 h.nodes.set('.visual-scroll',scroll);
 h.nodes.set('.visual-track',{dataset:{days:'120',start:'2026-10-01'}});
 h.context.down={target:{closest:selector=>selector==='.visual-scroll'?scroll:{}},button:0,pointerId:7,pointerType:'touch'};
 h.context.setTimeout=(fn,delay)=>{timers.push({fn,delay});return timers.length;};
 h.context.rebuilds=0;
 h.run('rebuildAxisWindow=()=>{rebuilds++;};beginAxisPan(down)');
 assert.equal(h.run('axisPan'),null);
 h.run("holdNativeAxisScroll($('.visual-scroll'));recycleAxisIfNeeded()");
 assert.equal(h.context.rebuilds,0);
 assert.equal(timers.at(-1).delay,160);
 timers.at(-1).fn();
 assert.equal(h.context.rebuilds,1);
 assert.equal(h.run('nativeAxisScroll'),null);
 assert.match(fs.readFileSync(__dirname+'/life.css','utf8'),/\.visual-scroll\{[^}]*touch-action:auto/);
 });
test('simple glyphs replace illustrations, and details remain empty until selection',t=>{const h=harness(t);h.run('renderSchedule()');assert.match(h.main(),/class="current-date"/);assert.match(h.main(),/data-day-group="2026-/);assert.doesNotMatch(h.main(),/symbol-art|<rect width="86"|node-state|node-people/);assert.doesNotMatch(h.main(),/event-hover-card/);assert.equal(h.run('pinnedDay'),null);});
test('continuous density keeps the same fractional date at the viewport center',t=>{const h=harness(t);const scroll={scrollLeft:1000,clientWidth:600};const track={dataset:{start:'2026-08-16'},style:{setProperty(k,v){this[k]=v;}}};h.nodes.set('.visual-scroll',scroll);h.nodes.set('.visual-track',track);h.run('visualScale=36;zoomAxis(72)');assert.ok(Math.abs(scroll.scrollLeft-2220)<.001);assert.equal(track.style['--time-scale'],'72px');h.run('zoomAxis(18)');assert.ok(Math.abs(scroll.scrollLeft-390)<.001);assert.equal(track.dataset.density,'compact');});
test('spring zoom converges and does not move the central date',t=>{const h=harness(t),frames=new Map();let clock=0,id=0;h.context.performance={now:()=>clock};h.context.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};h.context.cancelAnimationFrame=n=>frames.delete(n);const scroll={scrollLeft:1000,clientWidth:600};h.nodes.set('.visual-scroll',scroll);h.nodes.set('.visual-track',{dataset:{start:'2026-08-16'},style:{setProperty(){}}});h.run('zoomAxis(72)');assert.equal(h.run('visualScale'),36);for(let i=0;i<300&&frames.size;i++){clock+=16;const batch=[...frames.values()];frames.clear();batch.forEach(f=>f(clock));}assert.equal(h.run('visualScale'),72);assert.equal(h.run('zoomFrame'),0);assert.ok(Math.abs(scroll.scrollLeft-2220)<.001);});
test('inertial movement continues after release and settles within bounds',t=>{const h=harness(t),frames=new Map();let clock=0,id=0;h.context.performance={now:()=>clock};h.context.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};h.context.cancelAnimationFrame=n=>frames.delete(n);const scroll={scrollLeft:500,clientWidth:400,scrollWidth:3000};h.nodes.set('.visual-scroll',scroll);h.run('glideAxis(800,1000)');assert.equal(scroll.scrollLeft,500);clock=16;let batch=[...frames.values()];frames.clear();batch.forEach(f=>f(clock));assert.ok(scroll.scrollLeft>500);for(let i=0;i<300&&frames.size;i++){clock+=16;batch=[...frames.values()];frames.clear();batch.forEach(f=>f(clock));}assert.equal(scroll.scrollLeft,800);assert.equal(h.run('motionFrame'),0);});
test('released pan decays freely and never snaps to a date coordinate',t=>{const h=harness(t),frames=new Map();let clock=0,id=0;h.context.performance={now:()=>clock};h.context.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};h.context.cancelAnimationFrame=n=>frames.delete(n);const scroll={scrollLeft:513,clientWidth:400,scrollWidth:3000};h.nodes.set('.visual-scroll',scroll);h.run('coastAxis(725)');for(let i=0;i<300&&frames.size;i++){clock+=16;const batch=[...frames.values()];frames.clear();batch.forEach(f=>f(clock));}assert.equal(h.run('motionFrame'),0);assert.ok(scroll.scrollLeft>657&&scroll.scrollLeft<658);assert.notEqual((scroll.scrollLeft-80)%36,0);});
test('single event directly shows the detail row without a redundant tooltip',t=>{const h=harness(t);h.run('renderSchedule()');assert.match(h.main(),/event-detail-space/);h.run("pinDay('2026-08-23')");const detail=h.nodes.get('#event-detail-row').innerHTML;assert.match(detail,/戏梦巴黎/);assert.doesNotMatch(detail,/movie-meta|<form/);h.run("selectDayRecord('seed-1-0')");assert.match(h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body').innerHTML,/movie-meta/);});
test('timeline entry asks only five categories before revealing the selected form',t=>{const h=harness(t);h.run("openQuickCategory('2026-10-18')");let html=h.nodes.get('#modal').innerHTML;assert.equal((html.match(/data-quick-category=/g)||[]).length,5);assert.doesNotMatch(html,/<form|<input|participant-options|quick-content/);assert.equal(h.run('quickDate'),'2026-10-18');h.run("openQuick('book',quickDate)");html=h.nodes.get('#modal').innerHTML;assert.match(html,/id="quick-form"/);assert.match(html,/id="quick-back"/);assert.match(html,/value="2026-10-18"/);assert.doesNotMatch(html,/data-quick-category=/);h.run("openQuick('punishment',quickDate)");html=h.nodes.get('#modal').innerHTML;assert.match(html,/id="quick-grant"/);assert.match(html,/id="quick-demand"/);assert.doesNotMatch(html,/participant-options|id="quick-form"/);});
test('saved games become reusable tags and selecting one links the existing library entry',t=>{const h=harness(t);const first=h.service.createEvent({kind:'game',workTitle:'杀戮尖塔2',date:'2026-10-12',state:'done',participants:3},'puppy');h.context.updated=h.service.snapshot('puppy');h.context.gameId=first.workId;h.run("state=updated;openQuick('game','2026-10-13')");const html=h.nodes.get('#quick-content').innerHTML;assert.match(html,/game-reuse-tags/);assert.match(html,/杀戮尖塔2/);assert.match(html,/name="workId" hidden/);h.run('selectQuickGame(gameId)');assert.equal(h.nodes.get('#work-select').value,first.workId);assert.equal(h.nodes.get('#new-work-fields').hidden,true);assert.equal(h.nodes.get('#new-work-title').required,false);h.service.createEvent({workId:first.workId,date:'2026-10-13',state:'done',participants:3},'puppy');assert.equal(h.service.snapshot('puppy').works.filter(w=>w.kind==='game').length,1);h.run("selectQuickGame('')");assert.equal(h.nodes.get('#new-work-fields').hidden,false);assert.equal(h.nodes.get('#new-work-title').required,true);});
test('new movie places the poster and film formats together and hides future reviews',t=>{
 const h=harness(t);
 h.nodes.set('#quick-episode',null);
 h.run("openQuick('movie',shift(today(),1))");
 const html=h.nodes.get('#modal').innerHTML;
 assert.match(h.nodes.get('#quick-content').innerHTML,/class="quick-film-heading"[\s\S]*id="quick-poster"[\s\S]*class="film-formats"[\s\S]*id="new-work-title"/);
 assert.match(html,/class="work-review quick-work-review" hidden disabled/);
 assert.match(html,/name="reviewScore"[\s\S]*<textarea[^>]+name="note"[\s\S]*class="record-timing"/);
 assert.match(html,/class="record-timing"[\s\S]*aria-pressed="true"[\s\S]*value="plan" data-record-state checked[\s\S]*data-record-date-input[\s\S]*type="submit"/);
});
test('date wheel advances once per notch and ignores the trailing small deltas',t=>{
 const h=harness(t);
 h.run('var dateWheelTarget={}');
 function step(deltaY,timeStamp,deltaMode=0){
  h.context.wheelEvent={deltaY,timeStamp,deltaMode};
  return h.run('recordWheelStep(dateWheelTarget,wheelEvent)');
 }
 assert.equal(step(120,0),1);
 assert.equal(step(120,40),1);
 assert.equal(step(6,50),0);
 assert.equal(step(-3,80,1),-1);
 assert.equal(step(6,300),0);
 assert.equal(step(7,310),1);
 assert.equal(step(5,330),0);
 assert.equal(step(-15,340),-1);
});
test('optional date forms put the undated choice before one numeric date slot',t=>{
 const h=harness(t);
 for(const intent of [null,'dated','unsure','future']){
  const html=h.run(`recordTiming(${intent==='unsure'||intent==='future'?"''":"'2026-12-23'"},'plan',${JSON.stringify(intent)})`);
  assert.equal((html.match(/data-record-date="/g)||[]).length,1);
  assert.doesNotMatch(html,/具体日期|<select/);
  assert.match(html,/class="record-date-label">\d{4}-\d{2}-\d{2}</);
  if(intent===null)assert.doesNotMatch(html,/data-record-choice/);
  else{
   assert.match(html,/data-record-choice="unsure"[\s\S]*data-record-date="/);
   assert.ok(html.includes('data-record-choice="unsure" aria-pressed="'+(intent==='unsure')+'"'));
  }
 }
});
test('saving a watched movie includes the entered review and a plan omits the retained draft',async t=>{
 const h=harness(t),writes=[];
 h.context.form={querySelector:()=>null};
 h.context.FormData=class{*[Symbol.iterator](){yield* Object.entries(h.context.values);}};
 h.context.record=body=>writes.push(body);
 h.context.values={date:h.run('today()'),workTitle:'排版测试',type:'电影',reviewScore:'0',note:'感想草稿'};
 await h.run("quickKind='movie';quickState='done';mutate=async(path,method,data)=>record(data);saveQuick(form)");
 assert.equal(writes[0].reviewScore,'0');
 assert.equal(writes[0].reviewNote,'感想草稿');
 await h.run("quickState='plan';saveQuick(form)");
 assert.ok(!('reviewScore' in writes[1]||'reviewNote' in writes[1]||'note' in writes[1]));
});
test('month appears once per month and date ticks show only the day number',t=>{const h=harness(t);h.run('renderSchedule()');const html=h.main();assert.equal((html.match(/>九月</g)||[]).length,1);assert.equal((html.match(/>十月</g)||[]).length,1);assert.match(html,/class="axis-numeral" aria-hidden="true">1<\/span>/);assert.match(html,/class="axis-numeral" aria-hidden="true">31<\/span>/);assert.doesNotMatch(html,/class="axis-numeral" aria-hidden="true">\d{2}\.\d{2}/);});
test('month bands span each month and track height reserves scaled label space',t=>{const h=harness(t);h.run("visualScale=120;visualFocus='2026-09-15';renderSchedule()");const html=h.main();assert.match(html,/data-month="2026-09"[^>]*width:calc\(30 \* var\(--time-scale\)\)/);assert.match(html,/>九月<small>1 – 30<\/small>/);assert.match(html,/height:calc\(var\(--axis-y\) \+ var\(--axis-tail, 136px \* var\(--visual-zoom\) \+ 24px\)\)/);assert.match(html,/--month-offset:90px/);});
test('date hit targets are centered and bounded, with shared node and number hover feedback',t=>{const h=harness(t);h.run('renderSchedule()');assert.match(h.main(),/width:min\(var\(--time-scale\), 44px\)/);const css=fs.readFileSync(__dirname+'/life.css','utf8');assert.match(css,/\.axis-date\{top:calc\(var\(--axis-y\) - 14px \* var\(--visual-zoom\)\);height:calc\(52px \* var\(--visual-zoom\)\)/);assert.match(css,/\.axis-date:hover \.axis-numeral[^}]*scale\(1\.5\)/);assert.match(css,/\.axis-date:hover \.axis-tick[^}]*transform:scale\(1\.8\)/);});
test('one day lists all categories below and opens one record',t=>{const h=harness(t);h.service.createEvent({kind:'other',title:'第三件事',date:'2026-10-05',state:'done',participants:3},'puppy');h.context.updated=h.service.snapshot('puppy');h.run("state=updated;visualFocus='2026-10-05';visualScale=120;renderSchedule()");const html=h.main();assert.equal((html.match(/data-day-group="2026-10-05"/g)||[]).length,1);assert.match(html,/class="day-count">3<\/span>/);assert.doesNotMatch(html,/101px \* var\(--visual-zoom\)|147px \* var\(--visual-zoom\)/);h.run("pinDay('2026-10-05')");const row=h.nodes.get('#event-detail-row');const detail=row.innerHTML;assert.equal((detail.match(/data-day-record=/g)||[]).length,3);for(const title of ['登堂入室','分手的决心','第三件事'])assert.ok(detail.includes(title));assert.doesNotMatch(detail,/<form|data-detail-event/);h.run("selectDayRecord(visibleEvents().find(e=>e.title==='第三件事').id)");assert.match(h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body').innerHTML,/第三件事/);assert.doesNotMatch(h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body').innerHTML,/登堂入室|分手的决心/);assert.equal(row.innerHTML,detail);});
test('idle lower region shows pending plans, selection replaces them and closing restores them',t=>{const h=harness(t);h.service.createEvent({kind:'other',title:'明天散步',date:'2026-10-14',state:'plan',participants:3},'puppy');h.service.createEvent({kind:'other',title:'没确认的旧计划',date:'2026-10-01',state:'plan',participants:1},'puppy');h.context.updated=h.service.snapshot('puppy');h.run('state=updated;renderSchedule()');const panel=h.nodes.get('#schedule-plans');assert.equal(panel.hidden,false);assert.match(panel.innerHTML,/明天散步/);assert.match(panel.innerHTML,/没确认的旧计划/);assert.doesNotMatch(panel.innerHTML,/戏梦巴黎/);h.context.hoverNode={getBoundingClientRect(){return {left:300,top:350,width:36,bottom:386};}};h.context.window.innerWidth=1000;h.run("pinDay('2026-10-05',hoverNode)");assert.equal(panel.hidden,true);assert.equal(h.nodes.get('#event-detail-row').hidden,false);h.run('hideEventHover(true)');assert.equal(panel.hidden,false);assert.equal(h.nodes.get('#event-detail-row').hidden,true);assert.match(panel.innerHTML,/明天散步/);});
test('dashboard separates today from plans and deduplicates numbered axis titles',t=>{
 const h=harness(t),date=h.run('today()');
 for(const [title,state] of [['当天活动','done'],['未来计划','plan']])h.service.createEvent({kind:'other',title,state,date},'puppy');
 h.context.updated=h.service.snapshot('puppy');
 h.run('state=updated;renderSchedule()');
 const panel=h.nodes.get('#schedule-plans');
 assert.match(panel.innerHTML,/未来计划[\s\S]*今天已做[\s\S]*当天活动/);
 assert.match(panel.innerHTML,/data-composer="create"/);
 const title=h.run("visualScale=36;nodeTitleMarkup([{title:'剧名',workId:'a'},{title:'剧名 · 第8集',workId:'a',episode:8},{title:'游戏'}])");
 assert.match(title,/>剧名8<.*>游戏</);
 assert.doesNotMatch(title,/>剧名</);
 h.run("pinDay('"+date+"');hideEventHover(true)");
 assert.match(panel.innerHTML,/当天活动/);
});
test('clicked day stays pinned on leave and shows activities until explicitly released',t=>{const h=harness(t);h.run('renderSchedule()');h.context.hoverNode={getBoundingClientRect(){return {left:300,top:350,width:36,bottom:386};}};h.context.window.innerWidth=1000;h.run("pinDay('2026-10-05',hoverNode);hideEventHover()");assert.equal(h.run('pinnedDay'),'2026-10-05');const row=h.nodes.get('#event-detail-row');assert.equal(row.hidden,false);assert.match(row.innerHTML,/返回计划/);assert.doesNotMatch(row.innerHTML,/<form/);h.run('hideEventHover(true)');assert.equal(h.run('pinnedDay'),null);assert.equal(row.hidden,true);assert.equal(h.nodes.get('#schedule-plans').hidden,false);});
test('inline evaluation saves to shared work and immediately appears in library',async t=>{const h=harness(t);const w=h.service.snapshot('puppy').works.find(w=>w.id==='film-7');h.context.FormData=class{constructor(form){this.values=form.values;}[Symbol.iterator](){return this.values[Symbol.iterator]();}};h.context.mockApi=async(path,method,body)=>{if(path==='/api/state')return h.service.snapshot('puppy');return h.service.review(path.split('/').at(-1),body,'puppy');};h.context.inlineForm={dataset:{inlineReview:w.id,version:w.reviews.puppy.version||''},values:[['score','8.7'],['note','这是下方编辑保存的感受']],querySelector(){return {disabled:false,textContent:''};}};h.run("api=mockApi;pinnedDay='2026-10-05'");await h.run('saveInlineDay(inlineForm)');assert.equal(h.service.snapshot('puppy').works.find(x=>x.id===w.id).reviews.puppy.score,8.7);h.run("page='movie';renderLibrary()");assert.match(h.main(),/>8\.7分<\/span><\/button>/);assert.match(h.main(),/这是下方编辑保存的感受/);});
test('clicking the same day again releases its pin and restores plans',t=>{const h=harness(t);h.run('renderSchedule()');h.context.hoverNode={getBoundingClientRect(){return {left:300,top:350,width:36,bottom:386};}};h.context.window.innerWidth=1000;h.run("toggleDayPin('2026-10-05',hoverNode)");assert.equal(h.run('pinnedDay'),'2026-10-05');h.run("toggleDayPin('2026-10-05',hoverNode)");assert.equal(h.run('pinnedDay'),null);assert.equal(h.nodes.get('#event-detail-row').hidden,true);assert.equal(h.nodes.get('#schedule-plans').hidden,false);});
test('dasharray experiment is confined to the pinned node with reduced-motion support',t=>{const h=harness(t);h.run("pinnedDay='2026-10-05';renderSchedule()");assert.match(h.main(),/day-group is-done is-pinned/);assert.match(h.main(),/class="pin-orbit"/);const css=fs.readFileSync(__dirname+'/life.css','utf8');assert.match(css,/stroke-dasharray:3 6/);assert.match(css,/stroke-dashoffset:-54/);assert.match(css,/prefers-reduced-motion:reduce[^}]+animation:none/);});
test('movie detail keeps only title and independent reviews, with own-account editing',t=>{const h=harness(t);h.run("pinDay('2026-10-05');selectDayRecord('seed-7-0')");const html=h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body').innerHTML;assert.match(html,/aria-label="电影名"/);assert.match(html,/class="detail-label">puppy<\/span>/);assert.match(html,/>jammy<\/span>/);assert.doesNotMatch(html,/未评分|暂无感受|修改这次日程|name="date"|name="participants"|name="state"|detail-original/);assert.match(html,/movie-meta/);assert.equal((html.match(/data-inline-review=/g)||[]).length,1);});
test('game day detail edits rating and feelings in the review area without a second form below',t=>{const h=harness(t);const event=h.service.createEvent({kind:'game',workTitle:'测试游戏',date:'2026-10-05',state:'done',participants:3},'puppy');h.context.updated=h.service.snapshot('puppy');h.context.eventId=event.id;h.run("state=updated;pinDay('2026-10-05');selectDayRecord(eventId)");const html=h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body').innerHTML;assert.match(html,/class="detail-reviews"[^]*class="detail-review-edit"[^]*class="review-inline-form"[^]*name="score"[^]*name="note"/);assert.equal((html.match(/data-inline-review=/g)||[]).length,1);assert.match(html,new RegExp('data-review-event="'+event.id+'"'));assert.match(html,/保存评价/);assert.match(html,/data-toggle-event-editor[^>]*aria-label="编辑日程"/);assert.match(html,/data-delete-event[^>]*aria-label="移到回收站"/);assert.doesNotMatch(html,/修改 puppy 的评分与感受/);assert.match(html,/jammy 的评分与感受[^]*未评分/);});
test('inline rename updates the library and every linked timeline name without changing dates',async t=>{const h=harness(t),work=h.service.snapshot('puppy').works.find(w=>w.id==='film-9'),before=h.service.snapshot('puppy').events.filter(e=>e.workId===work.id).map(e=>e.date);h.context.FormData=class{constructor(form){this.values=form.values;}[Symbol.iterator](){return this.values[Symbol.iterator]();}};h.context.mockApi=async(path,method,body)=>path==='/api/state'?h.service.snapshot('puppy'):h.service.updateWork(path.split('/').at(-1),body);h.context.inlineForm={dataset:{inlineWork:work.id,version:work.version},values:[['title','饮食男女（重看）']],querySelector(){return {disabled:false,textContent:''};}};h.run("api=mockApi;pinnedDay='2026-10-07'");await h.run('saveInlineDay(inlineForm)');assert.equal(h.run("visibleEvents().filter(e=>e.workId==='film-9').every(e=>e.title==='饮食男女（重看）')"),true);assert.deepEqual(h.service.snapshot('puppy').events.filter(e=>e.workId===work.id).map(e=>e.date),before);h.run("page='movie';renderLibrary()");assert.match(h.main(),/饮食男女（重看）/);});
test('movie review blanks remain empty, zero remains a rating, metadata stays in its footer',t=>{const h=harness(t);let html=h.run("simpleMovieDetail(state.works.find(w=>w.id==='film-9'))");assert.doesNotMatch(html,/未评分|暂无感受|的评分与感受/);assert.match(html,/<output><\/output>/);assert.match(html,/movie-meta[^]*1994[^]*导演 李安[^]*豆瓣 ↗/);assert.doesNotMatch(html,/豆瓣评分|豆瓣 9\.2/);const work=h.service.snapshot('puppy').works.find(w=>w.id==='film-9');h.service.review(work.id,{score:0,note:'零分是有效评分'},'jammy');h.context.updated=h.service.snapshot('puppy');h.run('state=updated');html=h.run("simpleMovieDetail(state.works.find(w=>w.id==='film-9'))");assert.match(html,/<output>0.0<\/output>/);assert.match(html,/零分是有效评分/);});
test('own movie rating is an editable input before pinning and metadata sits beside the title',t=>{const h=harness(t);h.run('pinnedDay=null');const html=h.run("simpleMovieDetail(state.works.find(w=>w.id==='film-9'))");assert.match(html,/movie-header[^]*movie-meta[^]*movie-person-reviews/);assert.match(html,/data-inline-review="film-9"[^]*name="score"[^]*aria-label="puppy 分数"/);assert.doesNotMatch(html,/name="score"[^>]*readonly|name="score"[^>]*disabled/);assert.match(html,/type="range" min="0" max="10" step="0.1"/);});
test('rating bars use proportional fills and keep blank distinct from zero',t=>{const h=harness(t);const blank=h.run("movieRatingBar({score:null},'puppy',true)"),filled=h.run("movieRatingBar({score:6.8},'puppy',true)"),partner=h.run("movieRatingBar({score:5},'jammy',false)");assert.match(blank,/<output><\/output>/);assert.match(blank,/name="score" type="hidden" value=""/);assert.match(filled,/--rating-percent:68%/);assert.match(filled,/<output>6.8<\/output>/);assert.match(partner,/--rating-percent:50%/);assert.doesNotMatch(partner,/type="range"/);const nodes={score:{value:''},output:{textContent:''},clear:{hidden:true}};h.context.ratingRange={value:'6.8',setAttribute(){},closest(){return {style:{setProperty(k,v){nodes.percent=v;}},querySelector(q){return q==='[name=score]'?nodes.score:q==='output'?nodes.output:nodes.clear;}};}};h.run('updateMovieRating(ratingRange)');assert.equal(nodes.score.value,6.8);assert.equal(nodes.percent,'68%');assert.equal(nodes.output.textContent,'6.8');});
test('partner card starts on its cover and never exposes server-redacted review fields',t=>{const h=harness(t);h.context.secretWork={reviews:{jammy:{hidden:true,score:9.9,note:'PRIVATE_NOTE'}}};const html=h.run("partnerReviewCard(secretWork,'jammy')");assert.match(html,/review-cover/);assert.match(html,/review-front" aria-hidden="true" inert/);assert.match(html,/点击翻面/);assert.doesNotMatch(html,/PRIVATE_NOTE|9.9/);assert.match(html,/待揭晓/);});
test('partner flip toggles its faces and keyboard accessibility in both directions',t=>{const h=harness(t);let flipped=false;const control={setAttribute(){},focus(){}},front={inert:true,setAttribute(){},querySelector(){return control;}},cover={inert:false,setAttribute(){},querySelector(){return control;}},card={classList:{toggle(){flipped=!flipped;return flipped;}},querySelector(s){return s==='.review-front'?front:cover;}};h.context.flipButton={closest(){return card;}};h.run("pinnedDay='2026-10-07';flipPartnerReview(flipButton)");assert.equal(flipped,true);assert.equal(front.inert,false);assert.equal(cover.inert,true);h.run('flipPartnerReview(flipButton)');assert.equal(flipped,false);assert.equal(front.inert,true);assert.equal(cover.inert,false);});
test('month band centers its middle day without changing zoom, including leap February',t=>{const h=harness(t),seen=[];h.context.captureDate=date=>seen.push(date);h.run('centerAxisDate=captureDate;visualScale=72');h.run("centerAxisMonth('2026-10');centerAxisMonth('2026-09');centerAxisMonth('2028-02');centerAxisMonth('2026-13')");assert.deepEqual(seen,['2026-10-16','2026-09-15','2028-02-15']);assert.equal(h.run('visualScale'),72);h.run('renderSchedule()');assert.match(h.main(),/<button type="button" class="axis-month/);assert.match(h.main(),/点击居中显示本月/);});
test('poster is present on the partner card cover and in the poster view',t=>{const h=harness(t),work=h.service.snapshot('puppy').works.find(w=>w.id==='film-9');const poster={url:'https://img2.doubanio.com/view/photo/s_ratio_poster/public/p1910899751.jpg',sourceUrl:'https://movie.douban.com/subject/1291818/',label:'饮食男女',source:'豆瓣公开海报'};h.service.updateWork(work.id,{version:work.version,poster},'jammy');h.context.updated=h.service.snapshot('puppy');h.run('state=updated');const detail=h.run("simpleMovieDetail(state.works.find(w=>w.id==='film-9'))");assert.equal((detail.match(/class="review-poster"/g)||[]).length,1);assert.match(detail,/review-cover"><img class="review-poster"/);assert.doesNotMatch(detail,/own-review"><img|review-front"[^>]*><img/);assert.match(detail,/data-poster-picker="film-9"/);h.run("page='movie';renderLibrary()");assert.match(h.main(),/画廊/);assert.doesNotMatch(h.main(),/p1910899751[.]jpg|<th>海报</);h.run("page='movie/posters';render()");assert.match(h.main(),/film-viewer[^]*p1910899751[.]jpg/);h.run("page='movie/board';render()");assert.match(h.main(),/data-movie-status="done"[^]*p1910899751[.]jpg/);const wanted=h.service.createWork({kind:'movie',title:'想看的测试片'},'puppy');h.service.updateWork(wanted.id,{version:wanted.version,poster},'jammy');h.context.updated=h.service.snapshot('puppy');h.run('state=updated;render()');const want=h.main().split('data-movie-status="want"')[1].split('</section>')[0];assert.match(want,/movie-watchlist[^]*想看的测试片/);assert.doesNotMatch(want,/<img/);assert.match(h.run("hallPoster(state.works.find(w=>w.id==='film-9'),'jammy')"),/p1910899751.jpg/);});
test('both viewers see the same poster on the partner review card',t=>{const h=harness(t);h.context.posterWork={title:'电影',reviews:{puppy:{score:null},jammy:{score:null}},posters:{puppy:{url:'https://media.themoviedb.org/t/p/w188/a.jpg'}}};let html=h.run("person='puppy';simpleMovieDetail(posterWork)");assert.match(html,/class="review-poster"/);html=h.run("person='jammy';simpleMovieDetail(posterWork)");assert.match(html,/review-cover"><img class="review-poster"/);h.context.oldWork={...h.context.posterWork,posters:undefined,poster:h.context.posterWork.posters.puppy};html=h.run("simpleMovieDetail(oldWork)");assert.doesNotMatch(html,/class="review-poster"/);});
test('recycling preserves the absolute center, active drag and pinned lower editor',t=>{
 const h=harness(t),T=require('./timeline-engine.js');
 const scroll={scrollLeft:150,clientWidth:600},track={dataset:{start:'2026-10-01',days:'120'},style:{},innerHTML:''};
 h.nodes.set('.visual-scroll',scroll);h.nodes.set('.visual-track',track);
 h.context.scroll=scroll;h.context.track=track;
 h.run("visualScale=36;axisPan={scroll,left:400};pinnedDay='2026-10-05';pinnedEventIds=['seed-7-0'];");
 h.nodes.get('#event-detail-row')||h.run('renderSchedulePlans()');
 const editor={innerHTML:'unsaved draft',hidden:false};h.nodes.set('#event-detail-row',editor);
 const center=T.index(track.dataset.start)+(150+300-80)/36;
 h.context.center=center;const delta=h.run('rebuildAxisWindow(scroll,track,center)');
 assert.ok(Math.abs(T.index(track.dataset.start)+(scroll.scrollLeft+300-80)/36-center)<1e-9);
 assert.equal(h.run('axisPan.left'),400+delta);assert.equal(h.run('pinnedDay'),'2026-10-05');
 assert.equal(editor.innerHTML,'unsaved draft');assert.equal(editor.hidden,false);
});
test('lowest density renders years and month groups without thousands of day elements',t=>{
 const h=harness(t);h.run("visualScale=.25;visualFocus='2026-10-13';renderSchedule()");
 assert.doesNotMatch(h.main(),/class="axis-date /);assert.match(h.main(),/class="axis-year"/);
 assert.match(h.main(),/simplified-node/);assert.ok((h.main().match(/data-month=/g)||[]).length<1000);
 h.context.hoverNode={getBoundingClientRect(){return {left:300,top:350,width:36,bottom:386};}};
 h.context.window.innerWidth=1000;h.run("pinDay('2026-01-01',hoverNode)");
 const detail=h.nodes.get('#event-detail-row').innerHTML;
 assert.ok((detail.match(/data-day-record=/g)||[]).length>1);
 h.run("selectDayRecord(visibleEvents().find(e=>e.title==='攻壳机动队').id,hoverNode)");
 assert.match(h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body').innerHTML,/攻壳机动队/);
 assert.doesNotMatch(h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body').innerHTML,/分手的决心/);
});
test('first entrance reveals the timeline and activity panel together without moving real dates',t=>{
 const h=harness(t),calls=[],animations=[];
 const rect={left:20,right:620,width:600};
 const animated=label=>({getBoundingClientRect(){return rect;},animate(frames,options){calls.push({label,frames,options});const a={finished:new Promise(()=>{}),finish(){this.finishedByUser=true;},cancel(){this.cancelled=true;}};animations.push(a);return a;}});
 h.nodes.set('.visual-scroll',{...animated('scroll'),scrollLeft:555});
 h.nodes.set('.single-axis',animated('rail'));h.nodes.set('.event-detail-space',animated('panel'));
 h.context.requestAnimationFrame=()=>{};h.context.document.querySelectorAll=selector=>selector==='.axis-month'?[animated('month')]:selector==='.schedule-plan'?[animated('plan')]:[];
 const events=JSON.stringify(h.service.snapshot('puppy').events);
 h.run('animateScheduleEntrance()');assert.deepEqual(calls.map(c=>c.label),['rail','month','panel']);
 assert.equal(calls.find(c=>c.label==='panel').options.delay,calls.find(c=>c.label==='rail').options.delay);
 assert.ok(calls.every(c=>c.options.delay+c.options.duration<=550));
 assert.match(calls[0].frames[0].clipPath,/inset/);assert.equal(h.nodes.get('.visual-scroll').scrollLeft,555);
 h.run('animateScheduleEntrance()');assert.equal(calls.length,3);
 h.run('finishScheduleEntrance()');assert.ok(animations.every(a=>a.finishedByUser&&a.cancelled));
 assert.equal(h.run('entranceAnimations.length'),0);assert.equal(JSON.stringify(h.service.snapshot('puppy').events),events);
});
test('reduced motion skips entrance animation and never replays on data refresh',t=>{
 const h=harness(t);h.context.requestAnimationFrame=()=>{};h.context.window.matchMedia=()=>({matches:true});
 h.nodes.set('.visual-scroll',{animate(){throw Error('must not animate');}});
 h.run('animateScheduleEntrance();animateScheduleEntrance()');assert.equal(h.run('scheduleEntranceShown'),true);assert.equal(h.run('entranceAnimations.length'),0);
});
test('flight detail reduction is velocity based, resets to zero and honors reduced motion',t=>{
 const h=harness(t),values={};h.context.requestAnimationFrame=()=>{};
 h.nodes.set('.visual-scroll',{style:{setProperty(k,v){values[k]=v;}},classList:{toggle(k,v){values[k]=v;}}});
 h.run('setAxisFlight(2000)');assert.equal(values['--flight'],1);assert.equal(values['is-flying'],true);
 h.run('setAxisFlight(200)');assert.equal(values['--flight'],0);
 h.run('setAxisFlight(-1300);stopAxisMotion()');assert.equal(values['--flight'],0);
 h.context.window.matchMedia=()=>({matches:true});h.run('setAxisFlight(2400)');assert.equal(values['--flight'],0);
});
test('proximity feedback applies only near the nearest node, never across blank canvas',t=>{
 const h=harness(t);h.context.requestAnimationFrame=()=>{};
 const values={},node={getBoundingClientRect(){return {left:100,top:200,width:36,height:36};},style:{setProperty(k,v){values[k]=v;},removeProperty(k){delete values[k];}},classList:{add(){values.near=true;},remove(){values.near=false;}}};
 h.context.document.querySelectorAll=()=>[node];h.context.pointer={clientX:130,clientY:218,target:{closest(){return true;}}};
 h.run('updateAxisProximity(pointer)');assert.equal(values.near,true);assert.ok(Number(values['--near'])>.7);
 h.context.pointer.clientY=400;h.run('updateAxisProximity(pointer)');assert.equal(values.near,false);assert.equal(values['--near'],undefined);
});
test('LOD morph disperses aggregated nodes from their former screen positions and cleans ghost',async t=>{
 const h=harness(t),records=[],ghost={dataset:{},style:{},remove(){this.removed=true;},animate(){return {finished:Promise.resolve()};}};
 h.context.requestAnimationFrame=()=>{};h.nodes.set('.visual-scroll',{getBoundingClientRect(){return {left:0,right:600};}});
 const node={dataset:{dayGroup:'2026-10-05'},getBoundingClientRect(){return {left:280,right:316,width:36};},animate(frames,options){records.push({frames,options});}};
 h.context.track={append(child){this.child=child;},querySelectorAll(){return [node];}};
 h.context.morph={ghost,positions:new Map([['one',260],['two',280]])};
 h.run("axisGroups=new Map([['2026-10-05',[{id:'one'},{id:'two'}]]]);playAxisMorph(track,morph,100)");
 assert.equal(ghost.style.left,'100px');assert.equal(records[0].frames[0].translate,'-28px 0');assert.equal(records[0].frames[1].translate,'0px 0');
 await Promise.resolve();assert.equal(ghost.removed,true);
});
test('selected group stays open after refresh and inline edits are isolated',t=>{
 const h=harness(t);h.run('renderSchedule()');h.context.hoverNode={getBoundingClientRect(){return {left:300,top:350,width:36,bottom:386};}};h.context.window.innerWidth=1000;
 h.run("pinDay('2026-10-05');selectDayRecord('seed-8-0')");
 const row=h.nodes.get('#event-detail-row');assert.equal((row.innerHTML.match(/data-day-record=/g)||[]).length,2);
 const dialog=h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body');assert.match(dialog.innerHTML,/data-inline-work="film-8"/);assert.doesNotMatch(dialog.innerHTML,/data-inline-work="film-7"/);
 const fixed=dialog.innerHTML;h.run("hideEventHover();renderSchedule()");assert.equal(dialog.innerHTML,fixed);
 h.run("selectDayRecord('seed-7-0')");assert.equal(dialog.innerHTML,fixed);assert.match(h.nodes.get("#activity-seed-7-0 .activity-body").innerHTML,/data-inline-work="film-7"/);
 h.run('hideEventHover(true)');assert.equal(h.run('selectedDetailId'),null);
});
test('changing days only replaces the activity overview',t=>{
 const h=harness(t);h.run('renderSchedule()');h.context.hoverNode={getBoundingClientRect(){return {left:300,top:350,width:36,bottom:386};}};h.context.window.innerWidth=1000;
 h.run("pinDay('2026-10-05');pinDay('2026-10-07')");assert.doesNotMatch(h.nodes.get('#event-detail-row').innerHTML,/登堂入室|event-hover-card/);
 assert.match(h.nodes.get('#event-detail-row').innerHTML,/饮食男女/);
 h.run("selectDayRecord('seed-9-0')");assert.match(h.nodes.get('#activity-'+h.run('selectedDetailId')+' .activity-body').innerHTML,/data-inline-review="film-9"/);
});
test('title dashed outline preserves autosizing sibling order and is only visible during editing',t=>{
 const h=harness(t);h.run("pinnedDay='2026-10-05'");const html=h.run("simpleMovieDetail(state.works.find(w=>w.id==='film-7'))");
 assert.match(html,/movie-title-measure[^]*<input name="title"[^]*<svg class="title-edit-outline"/);
 assert.match(html,/title-edit-outline" aria-hidden="true" focusable="false"/);
 const css=fs.readFileSync(__dirname+'/life.css','utf8');assert.match(css,/stroke-dasharray:4 6/);assert.match(css,/stroke-dashoffset:-40/);
 assert.match(css,/\.movie-title-form:focus-within \.title-edit-outline\{opacity:1\}/);
 assert.match(css,/prefers-reduced-motion:reduce[^]*title-edit-outline rect\{animation:none/);
});
test('title saved feedback turns green temporarily and restores the normal control label',t=>{
 const h=harness(t),classes=new Set(),attrs={},timers=[];
 h.context.setTimeout=(fn,ms)=>{timers.push({fn,ms});};
 h.nodes.set('[data-inline-work="film-7"]',{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)},querySelector(){return {setAttribute(k,v){attrs[k]=v;}};}});
 h.run("showTitleSaved('film-7')");assert.ok(classes.has('is-title-saved'));assert.equal(attrs['aria-label'],'电影名已保存');
 assert.equal(timers[0].ms,1500);timers[0].fn();assert.equal(classes.has('is-title-saved'),false);assert.equal(attrs['aria-label'],'保存电影名');
});
test('rating spring follows the exact score, can retarget and converges without changing saved data',t=>{
 const h=harness(t),frames=new Map(),styles={'--rating-percent':'0%'},fields={score:{value:''},output:{textContent:''},clear:{hidden:true}};let clock=0,id=0;
 h.context.performance={now:()=>clock};h.context.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};h.context.cancelAnimationFrame=n=>frames.delete(n);
 const rating={dataset:{},isConnected:true,style:{setProperty(k,v){styles[k]=v;},getPropertyValue:k=>styles[k]},querySelector(q){return q==='[name=score]'?fields.score:q==='output'?fields.output:fields.clear;}};
 h.context.range={value:'8.7',closest:()=>rating,setAttribute(){}};
 const before=JSON.stringify(h.service.snapshot('puppy').works);h.run('updateMovieRating(range)');assert.equal(fields.score.value,8.7);assert.equal(styles['--rating-percent'],'0%');
 clock+=16;let batch=[...frames.values()];frames.clear();batch.forEach(fn=>fn(clock));assert.ok(parseFloat(styles['--rating-percent'])>0&&parseFloat(styles['--rating-percent'])<87);
 h.context.range.value='6.3';h.run('updateMovieRating(range)');assert.equal(fields.score.value,6.3);assert.equal(fields.output.textContent,'6.3');
 for(let i=0;i<300&&frames.size;i++){clock+=16;batch=[...frames.values()];frames.clear();batch.forEach(fn=>fn(clock));assert.ok(parseFloat(styles['--rating-percent'])>=0&&parseFloat(styles['--rating-percent'])<=100);}
 assert.equal(styles['--rating-percent'],'63%');assert.equal(styles['--rating-fraction'],.63);assert.equal(h.run('ratingMotions.size'),0);assert.equal(JSON.stringify(h.service.snapshot('puppy').works),before);
});
test('clearing a rating cancels inertia and leaves a genuinely empty score',t=>{
 const h=harness(t),frames=new Map(),styles={'--rating-percent':'70%'},score={value:7},output={textContent:'7.0'},clear={hidden:false};let id=0;
 h.context.performance={now:()=>0};h.context.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};h.context.cancelAnimationFrame=n=>frames.delete(n);
 const range={value:7,setAttribute(){}};h.context.rating={dataset:{},style:{setProperty(k,v){styles[k]=v;},getPropertyValue:k=>styles[k]},querySelector(q){return q==='[name=score]'?score:q==='output'?output:q==='[data-rating-range]'?range:clear;}};
 h.run('setRatingTarget(rating,90);clearMovieRating(rating)');assert.equal(frames.size,0);assert.equal(score.value,'');assert.equal(output.textContent,'');assert.equal(styles['--rating-percent'],'0%');assert.equal(clear.hidden,true);assert.equal(h.run('rating.dataset.empty'),'true');
});
test('initial timeline is centered on today and no longer includes the small range readout',t=>{
 const h=harness(t),T=require('./timeline-engine.js'),scroll={scrollLeft:0,clientWidth:600,addEventListener(){}};h.nodes.set('.visual-scroll',scroll);
 h.run('renderSchedule()');const start=h.main().match(/data-start="([^"]+)"/)[1];
 const center=T.index(start)+(scroll.scrollLeft+scroll.clientWidth/2-80)/36;
 assert.equal(center,T.index(h.run('today()'))+.5);assert.doesNotMatch(h.main(),/view-date-range|id="visual-range"/);
});
test('vertical node titles appear at default zoom, hide at wide zoom and deduplicate names',t=>{
 const h=harness(t);h.run("visualFocus='2026-10-05';visualScale=35.9;renderSchedule()");assert.doesNotMatch(h.main(),/class="node-titles"/);
 h.run('visualScale=36;renderSchedule()');assert.match(h.main(),/class="node-titles"/);
 h.run('visualScale=72;renderSchedule()');assert.match(h.run("nodeTitleMarkup([{title:'A'},{title:'B'}])"),/>A<.*>B</);
 const safe=h.run("nodeTitleMarkup([{title:'<电影>'}])");assert.equal((safe.match(/&lt;电影&gt;/g)||[]).length,1);
 const css=fs.readFileSync(__dirname+'/life.css','utf8');assert.match(css,/writing-mode:vertical-rl/);assert.match(css,/text-orientation:upright/);
});
test('zoom defers detail changes until settling, avoids morph clones and preserves center',t=>{
 const h=harness(t),T=require('./timeline-engine.js'),scroll={scrollLeft:1000,clientWidth:600};
 const track={dataset:{start:'2026-10-01',days:'120',detail:'days',aggregate:'normal',titles:'true'},style:{'--visual-zoom':1,setProperty(k,v){this[k]=v;}},cloneNode(){throw Error('zoom must not clone layers');}};
 h.nodes.set('.visual-scroll',scroll);h.nodes.set('.visual-track',track);
 const center=T.index('2026-10-01')+(1000+300-80)/36;h.context.center=center;
 h.run('visualScale=36;setAxisScale(18,0,center,true)');assert.equal(track.dataset.detail,'days');assert.equal(track.style['--visual-zoom'],h.run('axisVisualZoom(18)'));
 h.run('setAxisScale(18,0,center,false)');assert.equal(track.dataset.detail,'weeks');assert.equal(track.dataset.titles,'false');assert.equal(track.style['--title-space'],'0px');
 assert.ok(Math.abs(T.index(track.dataset.start)+(scroll.scrollLeft+300-80)/18-center)<1e-9);
});
test('punishment node captions are short, deduplicated and do not replace movie names',t=>{
 const h=harness(t);h.run('visualScale=36');const html=h.run("nodeTitleMarkup([{kind:'punishment',title:'puppy 获得一次机会'},{kind:'punishment',title:'jammy 提出了要求'},{kind:'movie',title:'喜宴'}])");
 assert.match(html,/>惩罚<.*>喜宴</);assert.doesNotMatch(html,/puppy|jammy/);assert.match(h.run("nodeTitleMarkup([{kind:'punishment',title:'puppy 获得一次机会'}])"),/惩罚/);
});
test('inline composer starts with exactly five choices, preserves date while switching between timeline events',t=>{
 const h=harness(t);h.run('renderSchedule()');assert.doesNotMatch(h.main(),/visual-add|添加一条日程/);assert.match(h.main(),/data-quick=/);
 assert.match(h.nodes.get('#schedule-plans').innerHTML,/data-composer="create" aria-label="新增日程" title="新增日程"><svg/);
 h.run("LifeComposer.start('2026-10-23')");const panel=h.nodes.get('#schedule-plans'),first=panel.innerHTML;
 assert.equal((first.match(/data-composer="kind"/g)||[]).length,5);assert.doesNotMatch(first,/<input/);
 assert.equal(h.run('LifeComposer.getDraft().values.date'),'2026-10-23');assert.equal(h.run('LifeComposer.getDraft().people'),3);assert.equal(h.run('LifeComposer.getDraft().state'),'plan');
 h.run("toggleDayPin('2026-10-05')");
 assert.equal(panel.hidden,true);
 assert.equal(panel.innerHTML,first);
 assert.equal(h.run('pinnedDay'),'2026-10-05');
 assert.equal(h.run('LifeComposer.isOpen()'),false);
 h.run("toggleDayPin('2026-10-07')");
 assert.equal(h.run('pinnedDay'),'2026-10-07');
 assert.match(h.nodes.get('#event-detail-row').innerHTML,/继续新增/);
 h.run("LifeComposer.click({dataset:{composer:'resume'}})");
 assert.equal(h.run('pinnedDay'),null);
 assert.equal(h.run('LifeComposer.isOpen()'),true);
 assert.equal(h.run('LifeComposer.getDraft().values.date'),'2026-10-23');
});
test('composer existing work selection reaches confirmation without duplicating its metadata',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 await h.run("LifeComposer.click({dataset:{composer:'work',value:'film-7'}})");
 assert.equal(h.run('LifeComposer.getDraft().step'),'confirm');const data=h.run('LifeComposer.payload()');assert.equal(data.workId,'film-7');assert.equal(data.state,'plan');assert.equal(data.participants,3);assert.equal(data.workTitle,undefined);
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'work'}})");assert.equal(h.run('LifeComposer.getDraft().values.workId'),'film-7');
});
test('composer confirmation shows the poster, shared review fields and footer timing in order',async t=>{
 const h=harness(t),panel=()=>h.nodes.get('#schedule-plans').innerHTML;
 h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 await h.run("LifeComposer.click({dataset:{composer:'work',value:'film-7'}})");await h.run("LifeComposer.click({dataset:{composer:'state',value:'plan'}})");
 assert.equal(h.run('LifeComposer.getDraft().step'),'confirm');
 assert.match(panel(),/class="composer-confirm"[\s\S]*id="quick-poster"[\s\S]*id="composer-summary"[\s\S]*name="reviewScore"[\s\S]*class="work-review-note"[\s\S]*id="composer-timing"/);
 assert.equal(h.run('LifeComposer.payload().note'),'');
 h.run("LifeComposer.getDraft().values.note=' 记住了那句台词 '");
 assert.equal(h.run('LifeComposer.payload().note'),'','影视类的感想改由评价承载，不再写进日程备注');
 h.run("LifeComposer.getDraft().values.note='记住了那句台词';LifeComposer.render(document.querySelector('#schedule-plans'),true)");assert.match(panel(),/>记住了那句台词</);
 const css=fs.readFileSync(__dirname+'/life.css','utf8');assert.match(css,/\.composer-confirm\{display:grid/);assert.match(css,/\.composer-panel:not\(\[data-console\]\)\{background:#fff;border:1px solid #e5e7eb;border-radius:18px/);
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'category'}})");await h.run("LifeComposer.click({dataset:{composer:'kind',value:'punishment'}})");await h.run("LifeComposer.click({dataset:{composer:'grant'}})");
 assert.equal(h.run('LifeComposer.getDraft().step'),'confirm');assert.doesNotMatch(panel(),/name="note"/);
});
test('inline composer date and status edits keep confirmation and its review draft',async t=>{
 const h=harness(t);
 h.run('renderSchedule();LifeComposer.start()');
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 await h.run("LifeComposer.click({dataset:{composer:'work',value:'film-7'}})");
 h.run("LifeComposer.getDraft().values.note='草稿';LifeComposer.updateTiming(shift(today(),-1),'dated','done')");
 assert.equal(h.run('LifeComposer.getDraft().step'),'confirm');
 assert.equal(h.run('LifeComposer.payload().date'),h.run('shift(today(),-1)'));
 assert.equal(h.run('LifeComposer.payload().state'),'done');
 assert.equal(h.run('LifeComposer.payload().reviewNote'),'草稿');
});
test('game, book and daily creation share the attachment header without film formats',t=>{
 const h=harness(t);
 for(const kind of ['game','book','other']){
  h.context.kind=kind;
  h.run('openQuick(kind)');
  const html=h.nodes.get('#modal').innerHTML;
  assert.match(html,/class="quick-record-heading"[\s\S]*id="quick-game-images"[\s\S]*id="quick-content"/);
  assert.equal(html.includes('name="reviewScore"'),kind!=='other');
  assert.doesNotMatch(h.nodes.get('#quick-content').innerHTML,/class="film-formats"/);
 }
});
test('photos added with a new book belong to that reading record',async t=>{
 const h=harness(t),status={},error={},submit={},writes=[];
 const input={files:[{}],closest:()=>({querySelector:()=>status})};
 const form={isConnected:true,querySelector:s=>s==='.form-error'?error:submit};
 Object.assign(h.context,{input,form,data:{kind:'book',workTitle:'阅读照片',participants:3,date:'2026-12-12',state:'done'},mockSave:async(path,method,body)=>{
  if(path==='/api/events')return h.service.createEvent(body,'puppy');
  const id=path.split('/')[3];
  writes.push(path);
  return h.service.uploadEventImage(id,body,'puppy');
 }});
 h.run("api=mockSave;prepareGameImages=async()=>[{imageId:'11111111-1111-4111-8111-111111111111',jpeg:'/9j/4AAC/9k='}];refresh=async()=>{}");
 const event=await h.run('saveQuickWithImages(form,data,input,true)');
 assert.deepEqual(writes,['/api/events/'+event.id+'/images']);
});
test('composer saves the written note together with the event',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'other'}})");
 h.run("LifeComposer.getDraft().values.title='一起跑步';LifeComposer.getDraft().values.note=' 今天风很大，但还是跑完了 '");
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'confirm'}})");
 h.context.mockApi=async(path,method,body)=>path==='/api/state'?h.service.snapshot('puppy'):h.service.createEvent(body,'puppy');h.run('api=mockApi');
 const fieldset={disabled:false},error={textContent:''};h.context.composerForm={querySelector:q=>q==='fieldset'?fieldset:error};
 await h.run('LifeComposer.save(composerForm)');
 const saved=h.service.snapshot('puppy').events.find(e=>e.title==='一起跑步');
 assert.equal(saved.note,'今天风很大，但还是跑完了');assert.equal(saved.state,'plan');assert.equal(saved.participants,3);
});
test('composer moves a work-backed note into that event\'s review instead of a separate block',async t=>{
 const h=harness(t),calls=[],game=h.service.createWork({kind:'game',title:'测试游戏'},'puppy');
 h.context.updated=h.service.snapshot('puppy');h.run('state=updated;renderSchedule();LifeComposer.start()');
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");
 h.run("LifeComposer.updateTiming(today(),'dated','done');LifeComposer.getDraft().values.workId='"+game.id+"';LifeComposer.getDraft().values.reviewScore='9.1';LifeComposer.getDraft().values.note=' 这一局很爽 '");
 assert.equal(h.run('LifeComposer.payload().note'),'');
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'confirm'}})");
 h.context.mockApi=async(path,method,body)=>{
  calls.push([path,method,body]);
  if(path==='/api/state')return h.service.snapshot('puppy');
  if(path.startsWith('/api/reviews/'))return h.service.review(path.split('/').at(-1),body,'puppy');
  return h.service.createEvent(body,'puppy');
 };h.run('api=mockApi');
 const fieldset={disabled:false},error={textContent:''};h.context.composerForm={querySelector:q=>q==='fieldset'?fieldset:error};
 await h.run('LifeComposer.save(composerForm)');
 const post=calls.find(([p,m])=>m==='POST'&&p==='/api/events');
 assert.ok(post,'应当先创建日程: '+JSON.stringify(calls.map(c=>c[0]+' '+c[1])));
 assert.equal(post[2].note,'','POST='+JSON.stringify(post[2]));
 assert.equal(post[2].reviewNote,'这一局很爽');
 assert.equal(calls.filter(([,m])=>m==='PATCH').length,0);
 const event=h.service.snapshot('puppy').events.find(e=>e.workId===game.id);
 assert.equal(event.reviews.puppy.note,'这一局很爽');
 assert.equal(event.reviews.puppy.score,9.1);
 assert.equal(event.reviews.puppy.submitted,false);
 const detail=h.run("eventDetailHTML(state.events.find(e=>e.id==='"+event.id+"'))");
 assert.doesNotMatch(detail,/这次的感想/);
});
test('a failed refresh after creation keeps the saved session and never retries its submission',async t=>{
 const h=harness(t);
 h.run('renderSchedule();LifeComposer.start()');
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 await h.run("LifeComposer.click({dataset:{composer:'work',value:'film-7'}})");
 h.run("LifeComposer.updateTiming(today(),'dated','done');LifeComposer.getDraft().values.note='session thought'");
 let writes=0;
 h.context.mockApi=async(path,method,body)=>{
  if(path==='/api/state')throw Error('offline');
  writes++;
  return h.service.createEvent(body,'puppy');
 };
 h.run('api=mockApi');
 const fieldset={disabled:false},error={textContent:''};
 h.context.form={querySelector:q=>q==='fieldset'?fieldset:error};
 await h.run('LifeComposer.save(form)');
 assert.equal(writes,1);
 assert.equal(h.run('LifeComposer.isOpen()'),false);
 assert.equal(h.service.snapshot('puppy').events.filter(e=>e.reviews?.puppy?.note==='session thought').length,1);
});
test('composer drafts survive switching tabs, rerender and changed date shortcuts',async t=>{
 const h=harness(t);h.run("renderSchedule();LifeComposer.start('2026-10-22')");await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");
 h.run("LifeComposer.getDraft().values.workTitle='杀戮尖塔2';LifeComposer.getDraft().step='confirm'");
 await h.run("LifeComposer.click({dataset:{composer:'plans'}})");h.run('LifeComposer.start();renderSchedule()');
 assert.equal(h.run('LifeComposer.getDraft().values.workTitle'),'杀戮尖塔2');assert.equal(h.run('LifeComposer.getDraft().step'),'confirm');
 h.run("LifeComposer.start('2026-11-01')");assert.equal(h.run('LifeComposer.payload().date'),'2026-11-01');assert.equal(h.run('LifeComposer.payload().workTitle'),'杀戮尖塔2');
});
test('composer saves through the shared API then returns to plans',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");await h.run("LifeComposer.click({dataset:{composer:'work',value:'film-7'}})");
 h.context.mockApi=async(path,method,body)=>path==='/api/state'?h.service.snapshot('puppy'):h.service.createEvent(body,'puppy');h.run('api=mockApi');
 const fieldset={disabled:false},error={textContent:''};h.context.composerForm={querySelector:q=>q==='fieldset'?fieldset:error};
 await h.run('LifeComposer.save(composerForm)');assert.equal(h.run('LifeComposer.isOpen()'),false);assert.equal(fieldset.disabled,false);
 assert.equal(h.service.snapshot('puppy').events.filter(e=>e.workId==='film-7'&&e.state==='plan').length,1);assert.match(h.nodes.get('#schedule-plans').innerHTML,/登堂入室/);
});
test('composer failed writes retain the draft, stop duplicates while pending and expose error',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");await h.run("LifeComposer.click({dataset:{composer:'work',value:'film-7'}})");
 let calls=0,release;h.context.mockApi=async()=>{calls++;await new Promise(resolve=>release=resolve);throw Error('conflict');};h.run('api=mockApi');
 const fieldset={disabled:false},error={textContent:''};h.context.composerForm={querySelector:q=>q==='fieldset'?fieldset:error};
 const first=h.run('LifeComposer.save(composerForm)');await h.run('LifeComposer.save(composerForm)');assert.equal(calls,1);release();await first;
 assert.equal(h.run('LifeComposer.isOpen()'),true);assert.equal(h.run('LifeComposer.getDraft().values.workId'),'film-7');assert.equal(fieldset.disabled,false);assert.match(h.nodes.get('#quick-form .form-error').textContent,/conflict/);
});
test('composer captures typed fields and keeps them when the timeline is rerendered',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");
 h.context.FormData=class{constructor(form){this.values=form.values;}[Symbol.iterator](){return this.values[Symbol.iterator]();}};
 h.nodes.set('#quick-form',{elements:{},values:[['date','2026-10-25'],['workTitle','杀戮尖塔2'],['year','2026'],['owner','puppy'],['count','1']]});
 h.run('LifeComposer.capture();renderSchedule()');assert.equal(h.run('LifeComposer.getDraft().values.workTitle'),'杀戮尖塔2');assert.equal(h.run('LifeComposer.getDraft().values.date'),'2026-10-25');assert.match(h.nodes.get('#schedule-plans').innerHTML,/value="杀戮尖塔2"/);
});
test('inline movie association payload retains checked sources and optional metadata',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 h.run("Object.assign(LifeComposer.getDraft().values,{workTitle:'新电影',year:'2001',director:'导演',en:'Original',type:'电影'});LifeComposer.getDraft().link={id:'1234567',rating:8.1};LifeComposer.getDraft().source={nameSourceUrl:'https://www.wikidata.org/wiki/Q1'}");
 const data=h.run('LifeComposer.payload()');assert.equal(data.douban.id,'1234567');assert.equal(data.douban.rating,8.1);assert.equal(data.en,'Original');assert.equal(data.year,'2001');assert.equal(data.state,'plan');assert.equal(data.nameSourceUrl,'https://www.wikidata.org/wiki/Q1');
});
test('punishment composer defaults to one chance for the current owner and writes one ledger event',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'punishment'}})");await h.run("LifeComposer.click({dataset:{composer:'grant'}})");
 const data=h.run('LifeComposer.payload()');assert.equal(data.owner,'puppy');assert.equal(data.count,1);assert.equal(data.state,undefined);
 h.context.mockApi=async(path,method,body)=>path==='/api/state'?h.service.snapshot('puppy'):h.service.grant(body,'puppy');h.run('api=mockApi');
 const fieldset={disabled:false};h.context.composerForm={querySelector:q=>q==='fieldset'?fieldset:{textContent:''}};await h.run('LifeComposer.save(composerForm)');
 assert.equal(h.service.snapshot('puppy').chances.length,1);assert.equal(h.service.snapshot('puppy').events.filter(e=>e.kind==='punishment').length,1);assert.equal(h.run('LifeComposer.isOpen()'),false);
});
test('background refresh updates state without rebuilding an active composer',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');const panel=h.nodes.get('#schedule-plans'),before=panel.innerHTML;
 h.context.mockApi=async()=>h.service.snapshot('puppy');h.run('api=mockApi');await h.run('refresh()');assert.equal(panel.innerHTML,before);assert.equal(h.run('LifeComposer.isOpen()'),true);
});
test('homepage offers five accessible category actions without card decoration',t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');const html=h.nodes.get('#schedule-plans').innerHTML;
 assert.equal((html.match(/class="composer-category-option"/g)||[]).length,5);
 assert.match(html,/role="group" aria-label="选择一种活动"/);
 assert.doesNotMatch(html,/composer-deck|deck-number/);
});
test('a category advances immediately and a stale second click does not override it',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 assert.equal(h.run('LifeComposer.getDraft().kind'),'game');
 assert.equal(h.run('LifeComposer.getDraft().step'),'work');
});

test('expanded card keeps selected title in an editable trail without duplicating confirmation defaults',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 const trail={innerHTML:'',hidden:false},panel={dataset:{},querySelector:q=>q==='.composer-trail'?trail:null};
 h.context.document.createElement=()=>({});h.nodes.set('.composer-panel',panel);
 await h.run("LifeComposer.click({dataset:{composer:'work',value:'film-7'}})");
 assert.match(trail.innerHTML,/登堂入室/);assert.match(trail.innerHTML,/data-value="name"/);assert.doesNotMatch(trail.innerHTML,/data-value="date"/);
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'date'}})");assert.match(trail.innerHTML,/data-value="date"/);
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'category'}})");assert.equal(trail.hidden,true);
});
test('returning to category keeps the quick entry selectable',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');
 for(let i=0;i<4;i++){
  await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");
  assert.equal(h.run('LifeComposer.getDraft().step'),'work');
  await h.run("LifeComposer.click({dataset:{composer:'back',value:'category'}})");
  assert.equal(h.run('LifeComposer.getDraft().step'),'category');
 }
});
test('step changes cancel old animations and use only transform and opacity, not panel height',async t=>{
 const h=harness(t);h.context.requestAnimationFrame=()=>{};h.run('renderSchedule();LifeComposer.start()');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");
 let cancelled=0;const frames=[],section={dataset:{composerStep:'name'},getAnimations:()=>[{cancel(){cancelled++;}}],animate:f=>frames.push(f)};
 h.nodes.set('.composer-panel',{dataset:{},getAnimations:()=>[{cancel(){cancelled++;}}],animate(){assert.fail('panel height must not animate');}});
 h.nodes.set('[data-composer-step="name"]',section);h.context.document.querySelectorAll=q=>q==='[data-composer-step]'?[section]:[];
 await h.run("LifeComposer.click({dataset:{composer:'back',value:'name'}})");
 assert.equal(cancelled,2);assert.equal(frames.length,1);assert.deepEqual(Object.keys(frames[0][0]).sort(),['opacity','transform']);
});


test('movie entry goes directly to a fresh title, with no previous-movie choices even after returning',async t=>{
 const h=harness(t);h.run('renderSchedule();LifeComposer.start()');
 for(let i=0;i<2;i++){
  await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
  assert.equal(h.run('LifeComposer.getDraft().step'),'name');
  const html=h.nodes.get('#schedule-plans').innerHTML;assert.match(html,/影视作品叫什么？/);assert.match(html,/id="new-work-title"/);assert.doesNotMatch(html,/data-composer="work"|data-composer-step="work"|戏梦巴黎/);
  await h.run("LifeComposer.click({dataset:{composer:'back',value:'category'}})");
 }
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");assert.equal(h.run('LifeComposer.getDraft().step'),'work');assert.match(h.nodes.get('#schedule-plans').innerHTML,/data-composer-step="work"/);
});
test('new composer defaults to unsure but date-node shortcuts remain dated',async t=>{const h=harness(t);h.run('renderSchedule();LifeComposer.start()');assert.equal(h.run('LifeComposer.payload().date'),'');assert.equal(h.run('LifeComposer.payload().dateIntent'),'unsure');await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");await h.run("LifeComposer.click({dataset:{composer:'date-intent',value:'future'}})");assert.equal(h.run('LifeComposer.payload().dateIntent'),'future');assert.equal(h.run('LifeComposer.payload().state'),'plan');h.run("LifeComposer.start('2026-12-02')");assert.equal(h.run('LifeComposer.payload().date'),'2026-12-02');assert.equal(h.run('LifeComposer.payload().dateIntent'),'dated');});
test('undated plans appear below but never enter timeline groups at any zoom',t=>{const h=harness(t);h.service.createEvent({kind:'game',workTitle:'以后玩',state:'plan',dateIntent:'future'},'puppy');h.service.createEvent({kind:'other',title:'再考虑',state:'plan',dateIntent:'unsure'},'puppy');h.context.updated=h.service.snapshot('puppy');h.run('state=updated;renderSchedule()');const html=h.nodes.get('#schedule-plans').innerHTML;assert.match(html,/未来/);assert.match(html,/暂不确定/);assert.match(html,/data-plan-drag=/);for(const scale of [36,12,2,.3]){h.context.zoom=scale;assert.equal(h.run("T.groups(visibleEvents().filter(e=>!e.date),zoom,T.index('2026-10-01'),120).size"),0);}h.run("page='game';renderLibrary()");assert.match(h.main(),/以后玩/);});
test('drop geometry selects exact civil dates across zoom, scroll and viewport boundaries',t=>{const h=harness(t);h.context.dropScroll={scrollLeft:0,getBoundingClientRect:()=>({left:100,right:700,top:100,bottom:400})};h.context.dropTrack={dataset:{start:'2026-10-01'}};assert.equal(h.run('planDropDate(dropScroll,dropTrack,198,200)'),'2026-10-01');assert.equal(h.run('planDropDate(dropScroll,dropTrack,234,200)'),'2026-10-02');assert.equal(h.run('planDropDate(dropScroll,dropTrack,234,450)'),null);h.run('visualScale=2;dropScroll.scrollLeft=40');assert.equal(h.run('planDropDate(dropScroll,dropTrack,181,200)'),'2026-10-21');});
test('dropping a plan writes only its date and preserves plan state; cancellation writes nothing',async t=>{
 const h=harness(t),e=h.service.createEvent({kind:'other',title:'想做',state:'plan',dateIntent:'unsure'},'puppy');h.context.updated=h.service.snapshot('puppy');h.run('state=updated');
 h.nodes.set('.visual-scroll',{scrollLeft:0,getBoundingClientRect:()=>({left:100,right:700,top:100,bottom:400})});h.nodes.set('.visual-track',{dataset:{start:'2026-10-01'}});h.nodes.set('.single-axis',{getBoundingClientRect:()=>({top:320})});
 let writes=0;h.context.saveDrop=async(path,method,body)=>{writes++;return h.service.updateEvent(e.id,body,'puppy');};h.run('mutate=saveDrop');
 const drag=()=>({id:1,event:e,handle:{},card:{classList:{remove(){}}},ghost:{style:{},remove(){}},marker:{style:{},remove(){}},moved:true,date:null});
 h.context.drag=drag();h.run('planDrag=drag;endPlanDrag({pointerId:1,type:"pointercancel",clientX:234,clientY:200})');await Promise.resolve();assert.equal(writes,0);
 h.context.drag=drag();h.run('planDrag=drag;endPlanDrag({pointerId:1,type:"pointerup",clientX:234,clientY:200})');await Promise.resolve();assert.equal(writes,1);
 const saved=h.service.snapshot('puppy').events.find(x=>x.id===e.id);assert.equal(saved.date,'2026-10-02');assert.equal(saved.dateIntent,'dated');assert.equal(saved.state,'plan');assert.equal(h.run('planDrag'),null);
});
test('plan dragging pans at timeline edges but not outside its vertical bounds',t=>{const h=harness(t);let frames=0;h.context.requestAnimationFrame=()=>++frames;h.context.scroll={scrollLeft:200,getBoundingClientRect:()=>({left:100,right:700,width:600,top:100,bottom:400})};h.nodes.set('.visual-scroll',h.context.scroll);h.run('recycleAxisIfNeeded=()=>{};updatePlanDropTarget=()=>{};planDrag={moved:true,x:690,y:200,last:0};tickPlanDrag(100)');assert.ok(h.context.scroll.scrollLeft>200);const prior=h.context.scroll.scrollLeft;h.run('planDrag.y=500;tickPlanDrag(116)');assert.equal(h.context.scroll.scrollLeft,prior);assert.equal(frames,2);});

function pixelPlanHarness(t){
 const h=harness(t),event=h.service.createEvent({kind:'other',title:'像素拖动测试',state:'plan',dateIntent:'unsure'},'puppy'),timers=[],calls=[],children=[];
 h.context.updated=h.service.snapshot('puppy');h.run('state=updated;renderSchedule()');
 const classes=new Set(),card={dataset:{planId:event.id},isConnected:true,classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}},handle={dataset:{},closest:()=>card,setPointerCapture(){this.captured=true;},hasPointerCapture(){return !!this.captured;},releasePointerCapture(){this.captured=false;}};
 const target={closest:s=>s==='.plan-main'?handle:null};
 h.context.down={target,button:0,pointerId:9,pointerType:'mouse',clientX:300,clientY:500};
 h.context.window.CinemaConsole={planDragUI:{hold:d=>calls.push('hold'),pick:d=>calls.push('pick'),move:d=>calls.push('move'),clear:d=>calls.push('clear'),finish:async(d,saved)=>{calls.push(saved?'land':'return');d.ghost?.remove();}}};
 h.context.setTimeout=(fn,ms)=>{const timer={fn,ms};timers.push(timer);return timer;};h.context.clearTimeout=timer=>{if(timer)timer.canceled=true;};h.context.requestAnimationFrame=()=>1;h.context.cancelAnimationFrame=()=>{};
 h.context.document.createElement=()=>({style:{},setAttribute(){},remove(){this.removed=true;}});h.context.document.body={append(...nodes){children.push(...nodes);}};
 h.nodes.set('.visual-scroll',{scrollLeft:0,getBoundingClientRect:()=>({left:100,right:700,width:600,top:100,bottom:400})});h.nodes.set('.visual-track',{dataset:{start:'2026-10-01'}});h.nodes.set('.single-axis',{getBoundingClientRect:()=>({top:320})});
 h.run('runAction=fn=>{pendingPixelDrop=fn();return pendingPixelDrop;}');
 return {...h,event,timers,calls,children,classes,card,handle,start(){assert.equal(h.run('beginPlanDrag(down)'),true);},arm(){timers.find(timer=>timer.ms===500&&!timer.canceled).fn();}};
}

test('closing hover at press time must not replace the captured plan card or detach its animation target',t=>{
 const h=pixelPlanHarness(t);let rebuilds=0;
 h.context.rebuildPlans=()=>{rebuilds++;h.card.isConnected=false;};h.run('renderSchedulePlans=rebuildPlans');
 h.context.window.CinemaConsole.planDragUI.hold=drag=>{assert.equal(drag.card.isConnected,true,'charge must be attached to the visible record');};
 h.start();assert.equal(rebuilds,0);assert.equal(h.card.isConnected,true);
 h.run('hideEventHover()');assert.equal(rebuilds,0,'late hover close must not replace a held record');
 h.arm();assert.equal(h.card.isConnected,true);h.run('cancelPlanDrag();hideEventHover()');assert.equal(rebuilds,0,'pointer leave must not replace the plans');
});

test('pixel zoom mounts bounded labels, refreshes ahead of panning, and preserves original full-window rendering',t=>{
 const h=harness(t),start='2020-01-01',width=1500,scroll={clientWidth:width,scrollLeft:0},track={dataset:{start,days:'1313'},innerHTML:''};
 h.nodes.set('.visual-scroll',scroll);h.nodes.set('.visual-track',track);h.context.window.CinemaPixel={icon:()=>'<svg/>'};
 h.run('visualScale=8');const compact=h.run("axisMarkup('2020-01-01',1313)");assert.equal((compact.match(/class=\"axis-date /g)||[]).length,375);assert.ok(compact.includes('data-quick='));
 const oldStart=h.run('axisPaintRange.start');scroll.scrollLeft=80+800*8-width/2;h.run('refreshAxisPaint($(".visual-scroll"),$(".visual-track"))');assert.ok(h.run('axisPaintRange.start')>oldStart);assert.match(track.innerHTML,/data-quick=/);
 h.run('visualScale=.25');const far=h.run("axisMarkup('2000-01-01',42000)");assert.ok((far.match(/class=\"axis-month /g)||[]).length<400);assert.equal(far.includes('class="axis-date '),false);
 h.run('delete window.CinemaPixel;visualScale=8');const original=h.run("axisMarkup('2020-01-01',1313)");assert.equal((original.match(/class=\"axis-date /g)||[]).length,1313);
});

test('repeated pixel wheel zoom does not rebuild the lower plans when no hover is open',t=>{
 const h=harness(t);h.run('renderSchedule()');h.context.window.CinemaPixel={};let rebuilds=0;h.context.rebuildPlans=()=>{rebuilds++;};h.run('renderSchedulePlans=rebuildPlans');
 h.nodes.set('.visual-scroll',{clientWidth:1000,scrollLeft:800});h.nodes.set('.visual-track',{dataset:{start:'2026-01-01'},style:{setProperty(){}}});
 h.run('setAxisScale=()=>{};zoomAxis(20);zoomAxis(18);zoomAxis(12)');assert.equal(rebuilds,0);
});

test('pixel whole-record long press arms after 500ms, while a short tap remains an ordinary click',t=>{
 const h=pixelPlanHarness(t);h.start();assert.deepEqual(h.calls,['hold']);assert.equal(h.timers.at(-1).ms,500);assert.equal(h.run('planDrag.moved'),false);assert.equal(h.handle.captured,undefined);
 h.run('endPlanDrag({pointerId:9,type:"pointerup",clientX:300,clientY:500})');assert.equal(h.run('planDrag'),null);assert.equal(h.run('planDropClickUntil'),0);h.timers.at(-1).fn();assert.equal(h.calls.includes('pick'),false);
 h.start();h.arm();assert.equal(h.run('planDrag.moved'),true);assert.equal(h.handle.captured,true);assert.equal(h.children.length,2);assert.ok(h.calls.includes('pick'));
 h.run('cancelPlanDrag(true)');assert.ok(h.calls.includes('return'));assert.equal(h.handle.captured,false);
});

test('movement before the hold cancels without capturing or preventing touch scrolling',t=>{
 const h=pixelPlanHarness(t);h.context.down.pointerType='touch';h.start();h.context.move={pointerId:9,clientX:301,clientY:520,preventDefault(){assert.fail('early scrolling must not be prevented');}};
 assert.equal(h.run('movePlanDrag(move)'),false);assert.equal(h.run('planDrag'),null);h.timers.at(-1).fn();assert.equal(h.calls.includes('pick'),false);assert.equal(h.handle.captured,undefined);
});

test('pixel release saves only date once and lands only after API success',async t=>{
 const h=pixelPlanHarness(t);let writes=0;h.context.persistPixel=async(path,method,body)=>{writes++;return h.service.updateEvent(h.event.id,body,'puppy');};h.run('mutate=persistPixel');h.start();h.arm();
 h.run('endPlanDrag({pointerId:9,type:"pointerup",clientX:234,clientY:200})');await h.context.pendingPixelDrop;
 assert.equal(writes,1);assert.ok(h.calls.includes('land'));assert.equal(h.run('endPlanDrag({pointerId:9,type:"pointerup"})'),false);
 const event=h.service.snapshot('puppy').events.find(e=>e.id===h.event.id);assert.equal(event.date,'2026-10-02');assert.equal(event.state,'plan');assert.equal(event.dateIntent,'dated');assert.equal(h.run('planDrag'),null);
});

test('cancel, invalid drop and failed saving return the parcel without changing data',async t=>{
 for(const mode of ['pointercancel','outside','failed']){const h=pixelPlanHarness(t);let writes=0;h.context.persistPixel=async()=>{writes++;return null;};h.run('mutate=persistPixel');h.start();h.arm();
  h.context.up={pointerId:9,type:mode==='pointercancel'?'pointercancel':'pointerup',clientX:234,clientY:mode==='outside'?500:200};h.run('endPlanDrag(up)');if(h.context.pendingPixelDrop)await h.context.pendingPixelDrop;
  assert.equal(writes,mode==='failed'?1:0);assert.ok(h.calls.includes('return'));assert.equal(h.calls.includes('land'),false);assert.equal(h.service.snapshot('puppy').events.find(e=>e.id===h.event.id).date,'');assert.ok(h.children[0].removed);
 }
});

test('an active pixel parcel can reveal the timeline by scrolling at the viewport edge',t=>{
 const h=pixelPlanHarness(t),scrolls=[];h.context.window.innerHeight=600;h.context.window.scrollBy=(x,y)=>scrolls.push(y);h.start();h.arm();h.run('planDrag.y=8;tickPlanDrag(100)');assert.ok(scrolls[0]<0);h.run('planDrag.y=590;tickPlanDrag(116)');assert.ok(scrolls.at(-1)>0);h.run('cancelPlanDrag()');
});

test('saved film reviews are shown read-only and can be reopened for editing',t=>{
 const h=harness(t);
 const display=h.run("ownWorkReview({id:'film-7',kind:'movie'},{score:null,note:'只留感想',version:1},'display')");
 assert.match(display,/只留感想/);
 assert.match(display,/data-edit-work-review="film-7"/);
 assert.doesNotMatch(display,/<form|\/ 10/);
 const edit=h.run("ownWorkReview({id:'film-7',kind:'movie'},{score:8.5,note:'只留感想',version:1},person)");
 assert.match(edit,/<form id="review-form"/);
 assert.match(edit,/value="8.5"/);
});

test('unlinked photos stay on their unique upload day when later game moments are added',t=>{
 const h=harness(t);
 const old=h.service.createEvent({kind:'game',workTitle:'联机测试',date:'2026-12-04',state:'done'},'puppy');
 const latest=h.service.createEvent({workId:old.workId,date:'2026-12-06',state:'done',note:'这一次的想法'},'puppy');
 h.service.createEvent({workId:old.workId,date:'2026-12-07',state:'plan'},'puppy');
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 const legacy='11111111-1111-4111-8111-111111111111', linked='22222222-2222-4222-8222-222222222222';
 h.service.uploadGameImage(old.workId,{imageId:legacy,jpeg},'puppy');
 h.service.uploadGameImage(old.workId,{imageId:linked,jpeg,eventId:old.id},'puppy');
 h.service.createEvent({workId:old.workId,date:'2026-12-12',state:'done'},'puppy');
 h.context.updated=h.service.snapshot('puppy');h.context.oldId=old.id;h.context.latestId=latest.id;
 const images=h.context.updated.works.find(w=>w.id===old.workId).gameImages;
 images.find(i=>i.id===legacy).uploadDate='2026-12-06';
 h.run("state=updated;page='game';renderLibrary()");
 const rows=h.main().split('<article class="game-moment">');
 assert.equal(rows.filter(row=>row.includes(legacy)).length,1);
 assert.match(rows.find(row=>row.includes(legacy)),/2026\.12\.06/);
 assert.match(rows.find(row=>row.includes(linked)),/2026\.12\.04/);
 assert.doesNotMatch(h.main(),/游戏档案/);
 assert.doesNotMatch(h.main(),/这一次的想法/);
 const reviews=h.run("momentGrades({reviews:{jammy:{note:'J'},puppy:{note:'P'}}})");
 assert.match(reviews,/data-owner="puppy"[^]*<p>P<\/p>[^]*data-owner="jammy"[^]*<p>J<\/p>/);
 const detail=h.run('eventDetailHTML(visibleEvents().find(e=>e.id===latestId))+activityUpload(visibleEvents().find(e=>e.id===latestId))');
 assert.doesNotMatch(detail,/activity-images|game-moment-images/);
 assert.equal(detail.split('<img src="'+images.find(i=>i.id===legacy).url+'"').length,2);
 assert.match(detail,new RegExp('data-game-moment-image="'+legacy+'"'));
 assert.equal(h.main().split('data-game-edit="'+latest.id+'"').length-1,2);
 h.run("const round=state.events.find(e=>e.id===latestId);round.reviews.jammy={score:null,note:'没有打分的感想'};openWork(round.workId,undefined,round)");
 const photo=h.nodes.get('#modal').innerHTML;
 assert.match(photo,/work-heading/);
 assert.doesNotMatch(photo,/这一次的想法/);
 assert.match(photo,/data-owner="jammy"[^]*没有打分的感想/);
 assert.match(photo,new RegExp('data-review-event="'+latest.id+'"'));
 assert.match(photo,new RegExp(legacy));
 assert.doesNotMatch(photo,new RegExp(linked));
 h.run("state.events.push({...state.events.find(e=>e.id===latestId),id:'another'});state={...state};renderLibrary()");
 assert.doesNotMatch(h.main(),new RegExp(legacy));
 delete images.find(i=>i.id===legacy).uploadDate;
 h.run("state.events.pop();state={...state};renderLibrary()");
 assert.doesNotMatch(h.main(),new RegExp(legacy));
});
test('film editor and filter share fixed formats and reflect saved changes',t=>{
 const h=harness(t),formats=require('./film-metadata.js').FILM_FORMATS;
 const work=h.service.createWork({kind:'movie',title:'分类测试',type:'电视剧'},'puppy');
 assert.equal(work.type,'剧集');
 h.context.current=h.service.snapshot('puppy');h.context.workId=work.id;
 h.run("state=current;page='movie';renderLibrary();openWork(workId)");
 const extract=markup=>[...markup.matchAll(/<option value="([^"]*)"[^>]*>/g)].map(match=>match[1]);
 const filter=h.main().match(/<select id="library-type"[^>]*>(.*?)<\/select>/)?.[1];
 const editor=h.nodes.get('#modal').innerHTML;
 assert.deepEqual(extract(filter),['',...formats]);
 assert.deepEqual([...editor.matchAll(/type="radio" name="type" value="([^"]+)"/g)].map(m=>m[1]),formats);
 assert.match(editor,/value="剧集" checked/);
 h.run("libraryType='剧集'");assert.ok(h.run('libraryItems().some(w=>w.id===workId)'));
 const saved=h.service.updateWork(work.id,{version:work.version,type:'综艺'},'puppy');
 assert.equal(saved.type,'综艺');
 h.context.current=h.service.snapshot('puppy');h.run('state=current');
 assert.equal(h.run('libraryItems().some(w=>w.id===workId)'),false);
 h.run("libraryType='综艺'");assert.ok(h.run('libraryItems().some(w=>w.id===workId)'));
});

test('continue watching suggests the next watched episode, skipping plans and deleted records',t=>{
 const h=harness(t);
 const first=h.service.createEvent({kind:'movie',workTitle:'测试纪录片',type:'纪录片',date:'2026-12-10',state:'done',episode:3},'puppy');
 const workId=first.workId;
 h.service.createEvent({workId,date:'2026-12-11',state:'plan',episode:6},'puppy');
 const removed=h.service.createEvent({workId,date:'2026-12-11',state:'done',episode:7},'jammy');
 h.service.updateEvent(removed.id,{version:removed.version,deleted:true},'jammy');
 h.context.updated=h.service.snapshot('puppy');
 h.context.seriesId=workId;
 assert.equal(h.run('state=updated;nextEpisode(seriesId)'),4);
 assert.match(h.run('visibleEvents().find(e=>e.workId===seriesId).title'),/第3集/);
 assert.equal(h.run("isSeries('电影')"),false);
 assert.equal(h.run("isSeries('电视剧')"),true);
});

test('film suggestions need typed text, support original names and partial titles, and hide trashed works',t=>{
 const h=harness(t);
 h.run("state.works=[{kind:'movie',title:'星海测试剧',en:'Star Sea'},{kind:'movie',title:'星测',deleted:true},{kind:'book',title:'星海'}]");
 assert.equal(h.run("relatedMovies('').length"),0);
 for(const q of ['星','星测','star sea'])assert.equal(h.run("relatedMovies('"+q+"')[0].title"),'星海测试剧');
});

test('combined film search keeps alternate years and merges complementary details',t=>{
 const h=harness(t);
 const results=h.run("combineSources([{source:'douban',id:'12345',title:'星海',year:2024,en:''}],[{source:'wiki',title:'星海',year:2024,en:'Stars'},{source:'wiki',title:'星海',year:2023}])");
 assert.equal(results.length,2);
 assert.equal(results[0].en,'Stars');
 assert.equal(results[0].id,'12345');
 assert.equal(results[1].year,2023);
});

test('episode scrolling supports optional blank and clamps at the upper limit',t=>{
 const h=harness(t);
 h.context.window.matchMedia=()=>({matches:true});
 h.context.Event=Event;
 h.context.field={value:1,dispatchEvent(){}};
 h.run('stepEpisode(field,-1)');
 assert.equal(h.context.field.value,'');
 h.run('stepEpisode(field,3)');
 assert.equal(h.context.field.value,3);
 h.run('stepEpisode(field,9999)');
 assert.equal(h.context.field.value,9999);
});

test('matching a series reveals the next episode beside the title and clearing it excludes the field',t=>{
 const h=harness(t);
 const event=h.service.createEvent({kind:'movie',workTitle:'星海测试剧',type:'剧集',episode:1,date:'2026-12-10',state:'done'},'puppy');
 h.context.updated=h.service.snapshot('puppy');
 h.run("state=updated;quickKind='movie';quickContent()");
 assert.match(h.nodes.get('#quick-content').innerHTML,/class="movie-title-row"><input id="new-work-title"[^>]+><div id="quick-episode"/);
 const input={disabled:true},workId={value:'',dataset:{}},type={value:'电影'},workTitle={value:'星海测试剧'};
 h.context.form={elements:{workId,type,workTitle,year:{value:''}}};
 h.nodes.set('#quick-form',h.context.form);
 h.nodes.set('#work-select',workId);
 h.nodes.set('#quick-episode',{querySelector:()=>input,classList:{toggle(){}},setAttribute(){}});
 h.run('matchQuickMovie(form)');
 assert.equal(workId.value,event.workId);
 assert.equal(input.disabled,false);
 assert.equal(input.value,2);
 workTitle.value='';
 h.run('matchQuickMovie(form)');
 assert.equal(input.disabled,true);
 assert.equal(type.value,'电影');
});

test('dropping images appends to a quick game draft and ignores the dialog backdrop',t=>{
 const h=harness(t);
 let changes=0;
 const input={id:'quick-game-images',multiple:true,files:[{name:'first.png',type:'image/png'}],
  dispatchEvent(event){assert.equal(event.type,'change');changes++;}};
 h.context.Event=Event;
 h.context.DataTransfer=class{
  files=[];
  items={add:file=>this.files.push(file)};
 };
 h.nodes.set('#modal',{open:true,contains:()=>true,querySelector:()=>input});
 const drop={target:{closest:()=>null},dataTransfer:{files:[{name:'second.jpg',type:'image/jpeg'},{name:'third.png',type:'image/png'}]},
  preventDefault(){},stopImmediatePropagation(){}};
 h.context.drop=drop;
 h.run('dropImages(drop)');
 assert.equal(changes,0);
 drop.target.closest=()=>({});
 h.run('dropImages(drop)');
 assert.equal(changes,1);
 assert.deepEqual(input.files.map(file=>file.name),['first.png','second.jpg','third.png']);
});

test('retired theme links preserve page and query without loading any alternate skin',()=>{
 const read=file=>fs.readFileSync(require('node:path').join(__dirname,file),'utf8');
 const redirect=read('pixel-schedule.html').match(/<script>([^<]+)<\/script>/)[1];
 let url;
 vm.runInNewContext(redirect,{location:{search:'?from=bookmark',hash:'#movie/board',replace(value){url=value;}}});
 assert.equal(url,'/?from=bookmark#movie/board');
 for(const file of ['index.html','server.cjs','../fc-entry.cjs']){
  assert.doesNotMatch(read(file),/(appearance|pixel-schedule)\.(css|js)|pixel-console\.css/);
 }
});
test('rapid filter reversal ignores stale callbacks and reduced motion cancels a pending fold',t=>{
 const h=harness(t),animations=[];
 h.context.requestAnimationFrame=()=>{};
 h.context.window.matchMedia=()=>({matches:false});
 h.context.getComputedStyle=()=>({opacity:'.6'});
 const panel=h.context.testPanel={hidden:true,getBoundingClientRect(){return {height:this.hidden?0:54};},
  animate(){const a={cancel(){this.cancelled=true;}};animations.push(a);return a;}};
 const toggle=open=>h.run('foldOptions(testPanel,'+open+')');
 toggle(true);toggle(false);toggle(true);
 assert.ok(animations[0].cancelled&&animations[1].cancelled);
 animations[1].onfinish();
 assert.equal(panel.hidden,false);
 h.context.window.matchMedia=()=>({matches:true});
 toggle(false);
 animations[2].onfinish();
 assert.equal(panel.hidden,true);
 assert.equal(animations.length,3);
});

test('work editor isolates the signed-in review and only opens partner scores read-only',t=>{
 const h=harness(t);
 h.nodes.set('#my-score',{focus(){}});
 for(const owner of ['puppy','jammy']){
  const partner=owner==='puppy'?'jammy':'puppy';
  h.context.owner=owner;
  h.context.partner=partner;
  h.context.snapshotForOwner=h.service.snapshot(owner);
  h.run('person=owner;state=snapshotForOwner');
  h.run("state.works[0].reviews[partner]={score:8,note:'partner-note'};openWork(state.works[0].id,owner)");
  const dialog=()=>h.nodes.get('#modal').innerHTML;
  assert.match(dialog(),/id="review-form"/);
  assert.match(dialog(),/board-partner-review[^]*partner-note/);
  assert.doesNotMatch(dialog().split('</form>')[0],/partner-note|review-grid/);
  assert.match(dialog(),/关联日程.*data-record-work/);
  h.run('openWork(state.works[0].id,partner)');
  assert.match(dialog(),/partner-note/);
  assert.doesNotMatch(dialog(),/review-form|my-score/);
  h.run('state.works[0].reviews[partner].hidden=true;openWork(state.works[0].id,partner)');
  assert.doesNotMatch(dialog(),/partner-note|8\.0/);
 }
});

test('one review action submits in reveal mode and respects both participants',t=>{
 const h=harness(t);
 const w=h.service.createWork({kind:'movie',title:'揭晓测试'},'puppy');
 h.context.workId=w.id;
 h.nodes.set('#my-score',{focus(){}});
 const editor=()=>{
  h.context.current=h.service.snapshot('puppy');
  h.run("state=current;openWork(workId,person)");
  return h.nodes.get('#modal').innerHTML;
 };
 assert.match(editor(),/>保存评价</);
 h.service.updateWork(w.id,{version:w.version,reveal:true});
 const html=editor();
 assert.match(html,/>提交评价</);
 assert.doesNotMatch(html,/name="submitted"/);
 const payload=h.run("reviewPayload(state.works.find(w=>w.id===workId),{score:'8',note:'我的感想'})");
 assert.equal(payload.submitted,true);
 h.service.review(w.id,payload,'puppy');
 const visible=()=>h.service.snapshot('jammy').works.find(x=>x.id===w.id).reviews.puppy;
 assert.equal(visible().hidden,true);
 h.service.review(w.id,{score:9,note:'另一条感想',submitted:true},'jammy');
 assert.equal(visible().note,'我的感想');
});

test('reveal switch updates in place without refocusing, replacing the draft or showing a success toast',async t=>{
 const h=harness(t);
 const before=h.service.snapshot('puppy').works[0];
 const control=h.context.control={id:'work-reveal',dataset:{workId:before.id},isConnected:true};
 const submit={textContent:'保存评价'};
 h.nodes.set('#review-form button[type=submit]',submit);
 h.context.mockApi=async(path,method,body)=>path==='/api/state'?h.service.snapshot('puppy'):h.service.updateWork(before.id,body);
 h.run("api=mockApi;openWork=()=>{throw Error('reopened')};modal=()=>{throw Error('replaced')}");
 for(const enabled of [true,false,true]){
  control.checked=enabled;
  await h.run('saveWorkOption(control)');
  assert.equal(submit.textContent,enabled?'提交评价':'保存评价');
  assert.equal(control.disabled,false);
  assert.equal(h.nodes.get('#toast')?.textContent||'','');
 }
 h.context.mockApi=async()=>{throw Error('保存失败')};
 control.checked=false;
 h.run('api=mockApi');
 await h.run('saveWorkOption(control)');
 assert.equal(control.checked,true);
 assert.equal(h.nodes.get('#toast').textContent,'保存失败');
});

test('an already open dialog never replays entrance motion',t=>{
 const h=harness(t);
 h.context.window.matchMedia=()=>({matches:false});
 h.context.testDialog={animate(){assert.fail('dialog replayed');},querySelector(){assert.fail('body animated');}};
 h.run('pointerMotion=true;enterCreation(testDialog,true)');
});

test('library cells keep the detail trigger on titles only, protecting the other review',t=>{
 const h=harness(t);
 h.run("page='movie';renderLibrary()");
 const table=h.main().match(/<table class="library-table"[\s\S]*?<\/table>/)[0];
 for(const b of table.matchAll(/<button [^>]*data-work="/g))assert.match(b[0],/class="work-name"/);
 for(const key of ['status','genre','year','language','type','puppy']){
  h.context.key=key;
  assert.match(h.run('libraryCell(state.works[0],key)'),/data-edit-cell/);
 }
 assert.doesNotMatch(h.run("libraryCell(state.works[0],'jammy')"),/data-edit-cell|data-work=/);
 assert.throws(()=>h.run("cellPatch(state.works[0],'year',{},'999','')"),/年份|2100/);
 assert.throws(()=>h.run("cellPatch(state.works[0],'puppy',{score:true},'11','')"),/评分|10/);
});
test('editing one date targets its own event and leaves the other dates and episode intact',t=>{
 const h=harness(t);
 const work=h.service.createWork({kind:'movie',type:'剧集',title:'分集日期测试'},'puppy');
 const events=[1,2].map(episode=>h.service.createEvent({workId:work.id,state:'done',date:'2026-09-0'+episode,episode},'puppy'));
 h.context.current=h.service.snapshot('puppy');h.context.work=work;h.context.eventId=events[1].id;
 const [resource,id,body]=h.run("state=current;cellPatch(work,'dates',cellSpec(work,'dates',eventId),'2026-09-07')");
 assert.equal(resource,'events');assert.equal(id,events[1].id);
 h.service.updateEvent(id,body,'puppy');
 const current=h.service.snapshot('puppy').events;
 assert.equal(current.find(e=>e.id===events[0].id).date,'2026-09-01');
 const edited=current.find(e=>e.id===id);
 assert.equal(edited.date,'2026-09-07');assert.equal(edited.episode,2);
});
test('inline score keeps the personal note and reveal requirements',t=>{
 const h=harness(t);
 const work=h.service.createWork({kind:'book',title:'单格评分测试'},'puppy');
 h.service.review(work.id,{score:6,note:'保留原感想'},'puppy');
 h.context.book=h.service.snapshot('puppy').works.find(w=>w.id===work.id);
 const [resource,id,payload]=h.run("cellPatch(book,'puppy',cellSpec(book,'puppy'),'9.2',book.reviews.puppy.note)");
 assert.equal(resource,'reviews');
 const result=h.service.review(id,payload,'puppy');
 assert.equal(result.note,'保留原感想');assert.equal(result.score,9.2);
 assert.throws(()=>h.run("cellPatch({...book,reveal:true},'puppy',{score:true},'8','')"),/感想/);
});

test('timeline conversation keeps both speakers under the same date and escapes their text',t=>{
 const h=harness(t);
 const html=h.run(`person='puppy';conversationMarkup([
  {date:'2026-12-14',person:'jammy',message:'你好'},
  {date:'2026-12-14',person:'puppy',message:'<嗨>'}
 ])`);
 assert.equal((html.match(/<time>/g)||[]).length,1);
 assert.match(html,/data-side="other"/);
 assert.match(html,/data-side="mine"/);
 assert.match(html,/&lt;嗨&gt;/);
});
test('timeline shows both current notes, groups older avatars by zoom and escapes text',t=>{
 const h=harness(t);
 const markup=h.run(`state.dayNotes=[{person:'puppy',date:today(),message:'<img>'},{person:'jammy',date:today(),message:'今晚见'},
 {person:'jammy',date:shift(today(),-2),message:'历史一'},{person:'puppy',date:shift(today(),-1),message:'历史二'}];
 visualScale=50;axisNotes(T.index(today())-5,10)`);
 assert.match(markup,/&lt;img&gt;/);
 assert.match(markup,/今晚见/);
 assert.doesNotMatch(markup,/历史/);
 assert.equal((markup.match(/class="past-note"/g)||[]).length,2);
 const zoom=h.run('visualScale=49;axisNotes(T.index(today())-5,10)');
 assert.ok(zoom.includes('data-note-dates="'+h.run('shift(today(),-2)+","+shift(today(),-1)')+'"'));
 assert.equal((zoom.match(/class="past-note"/g)||[]).length,1);
 assert.match(zoom,/<small>2<\/small>/);
 const compact=h.run('visualScale=36;axisNotes(T.index(today())-5,10,true)');
 assert.doesNotMatch(compact,/today-notes|今晚见/);
 assert.equal((compact.match(/class="past-note"/g)||[]).length,2);
 assert.match(compact,/aria-label="包含今日留言，共 2 条"/);
});
test('poster drops target the film row and clipboard images update the open detail without replacing it',async t=>{
 const h=harness(t),w=h.service.snapshot('puppy').works.find(w=>w.kind==='movie'&&!w.deleted);
 const hint={isConnected:true},file={type:'image/png'},region={isConnected:true,setAttribute(){},removeAttribute(){},matches(){return false;}};
 const row={...region,querySelector:()=>({dataset:{work:w.id}})};
 const cover={...region,dataset:{posterPicker:w.id},matches:s=>s==='.work-cover'};
 const dialog={open:false,querySelector:s=>s.includes('.work-cover')?cover:s==='.cover-error'?hint:null};
 h.nodes.set('#modal',dialog);
 let writes=0;
 h.context.savePoster=async(path,method,data)=>{
  assert.equal(path,'/api/posters/local/'+w.id);
  assert.equal(method,'POST');
  writes++;
  return h.service.uploadPoster(w.id,data,'puppy');
 };
 h.run("api=savePoster;imageToJpeg=async()=>'/9j/4AAC/9k=';posterWorkId='stale';toast=()=>{}");
 h.context.ev={target:{closest:s=>s.includes('.movie-table-list')?row:null},dataTransfer:{files:[file]},preventDefault(){},stopImmediatePropagation(){}};
 await h.run('dropImages(ev)');
 assert.equal(writes,1);
 dialog.open=true;
 h.context.ev={target:{},clipboardData:{items:[{kind:'file',getAsFile:()=>file}]},preventDefault(){}};
 await h.run('pasteImages(ev)');
 assert.equal(hint.hidden,true);
 assert.match(cover.innerHTML,/\/api\/posters\//);
 assert.equal(writes,2);
 const picker={...region,dataset:{posterTarget:w.id}};
 dialog.querySelector=s=>s.includes('.poster-drop')?picker:null;
 h.nodes.set('#poster-upload-status',hint);
 const thumbnails={};
 h.nodes.set('#poster-thumbnails',thumbnails);
 picker.innerHTML='选择、拖入或粘贴';
 await h.run('pasteImages(ev)');
 assert.equal(writes,3);
 assert.equal(dialog.open,true);
 assert.equal(hint.hidden,true);
 const persisted=h.service.snapshot('puppy').works.find(work=>work.id===w.id);
 assert.ok(thumbnails.innerHTML.includes(persisted.posters.puppy.url));
 h.context.loadedPosterWork=persisted;
 assert.equal(h.run('posterThumbnails(loadedPosterWork)'),thumbnails.innerHTML);
 assert.equal(picker.innerHTML,'选择、拖入或粘贴');
 h.context.ev={clipboardData:{items:[{kind:'string'}]},preventDefault(){assert.fail('text paste must be preserved');}};
 await h.run('pasteImages(ev)');
 assert.equal(writes,3);
});
test('review chips have stable owners and concealed notes never enter the table or gallery',t=>{
 const h=harness(t);
 h.run("page='movie';renderLibrary()");
 assert.doesNotMatch(h.main(),/data-library-cell="(people|year)"|data-column="people"/);
 const film=h.run('state.works[0]');
 film.reviews={puppy:{score:8.5,note:'喜欢'},jammy:{score:8.6,note:'保密',hidden:true}};
 h.context.film=film;
 const card=h.run('moviePosterCard(film)');
 assert.match(card,/data-owner="puppy"[^>]*>8\.5分</);
 assert.doesNotMatch(card,/★|8\.6分|保密/);
 assert.match(h.run("libraryCell(film,'puppy')"),/<summary><span>喜欢/);
 assert.doesNotMatch(h.run("libraryCell(film,'jammy')"),/8\.6|保密/);
 film.reviews.jammy.hidden=false;
 assert.match(h.run("libraryCell(film,'jammy')"),/data-owner="jammy"[^>]*>8\.6分</);
});

test('new movie and game attachments keep a single visible file control and preserve single vs multiple selection',t=>{
 const h=harness(t);
 for(const kind of ['movie','game']){
  const html=h.run("quickAttachment('"+kind+"')");
  assert.doesNotMatch(html,/data-paste-files|拖入图片|粘贴图片/);
  assert.match(html,/type="file"/);
  assert.equal(html.includes('multiple'),kind==='game');
 }
 assert.match(h.run("quickAttachment('other')"),/id="quick-game-images"/);
});
test('retrying a new movie poster saves the original event only once',async t=>{
 const h=harness(t),status={},error={},submit={},input={files:[{type:'image/png'}],closest:()=>({querySelector:()=>status})};
 const form={isConnected:true,querySelector:s=>s==='.form-error'?error:submit};
 const data={kind:'movie',workTitle:'Attachment test',participants:3,date:'2026-12-12',state:'done'};
 let events=0,uploads=0;
 Object.assign(h.context,{form,input,data,readState:()=>h.service.snapshot('puppy'),mockSave:async(path,method,body)=>{
  if(path==='/api/events'){events++;return h.service.createEvent(body,'puppy');}
  assert.match(path,/^\/api\/posters\/local\//);
  if(++uploads===1)throw Error('Failed to fetch');
  return h.service.uploadPoster(path.split('/').at(-1),body,'puppy');
 }});
 h.run("api=mockSave;imageToJpeg=async()=>'/9j/4AAC/9k=';refresh=async()=>{state=readState()}");
 await h.run('saveQuickWithImages(form,data,input,true)');
 assert.equal(events,1);assert.equal(input.disabled,true);assert.match(error.textContent,/重试/);
 const saved=await h.run('saveQuickWithImages(form,data,input,true)');
 assert.equal(events,1);assert.equal(uploads,2);
 assert.ok(h.service.snapshot('puppy').works.find(w=>w.id===saved.workId).posters.puppy.url);
});
test('activity disclosure reuses draft nodes, closes siblings and never opens a dialog',t=>{
 const h=harness(t);
 h.run("renderSchedule();pinDay('2026-10-05');selectDayRecord('seed-7-0')");
 const body=h.nodes.get('#activity-seed-7-0 .activity-body');
 const panel=h.nodes.get('#activity-seed-7-0');
 assert.equal(panel.inert,false);
 body.innerHTML='unsaved draft';
 h.run("selectDayRecord('seed-8-0')");
 assert.equal(panel.inert,true);
 h.run("selectDayRecord('seed-7-0')");
 assert.equal(body.innerHTML,'unsaved draft');
 assert.equal(panel.inert,false);
 h.run("selectDayRecord('seed-7-0')");
 assert.equal(panel.inert,true);
 assert.equal(h.run('selectedDetailId'),null);
 assert.ok(!h.nodes.get('#modal')?.innerHTML);
});

test('game screenshots upload on HTTP browsers without randomUUID',async t=>{
 const h=harness(t);
 const work=h.service.createWork({kind:'game',title:'Upload test'},'puppy');
 const event=h.service.createEvent({kind:'game',workId:work.id,date:'2026-12-13',state:'done',participants:3},'puppy');
 h.context.crypto={getRandomValues:bytes=>require('node:crypto').randomFillSync(bytes)};
 h.context.persistImage=(path,method,image)=>h.service.uploadGameImage(work.id,image,'puppy');
 h.context.gameId=work.id;
 h.context.eventId=event.id;
 await h.run("api=persistImage;imageToJpeg=async()=>'/9j/4AAC/9k=';prepareGameImages([{},{}]).then(images=>saveGameImages(gameId,images,'puppy',()=>{},eventId))");
 const images=h.service.snapshot('puppy').works.find(w=>w.id===work.id).gameImages;
 assert.equal(new Set(images.map(image=>image.id)).size,2);
 assert.ok(images.every(image=>image.eventId===event.id));
 assert.throws(()=>h.service.removeRecordImage('games',work.id,images[0].id,'jammy'));
 h.service.removeRecordImage('games',work.id,images[0].id,'puppy');
 assert.deepEqual(h.service.snapshot('puppy').works.find(w=>w.id===work.id).gameImages.map(i=>i.id),[images[1].id]);
});
test('uploading two posters retains the first, and removing the cover restores it',t=>{
 const h=harness(t),service=h.service,owner='puppy';
 const work=service.snapshot(owner).works.find(w=>w.kind==='movie');
 const jpeg='/9j/4AAC/9k=';
 const first=service.uploadPoster(work.id,{version:work.version,jpeg},owner);
 const next=service.uploadPoster(work.id,{version:first.version,jpeg},owner);
 assert.equal(next.posterHistory[owner].at(-1).url,first.posters[owner].url);
 assert.ok(service.readPoster(work.id,owner,first.posters[owner].url.split('/').at(-1)).length);
 const restored=service.updateWork(work.id,{version:next.version,removePosterUrl:next.posters[owner].url},owner);
 assert.equal(restored.posters[owner].url,first.posters[owner].url);
});
test('expanded activity upload targets the game event and respects evidence permissions',t=>{
 const h=harness(t);
 const game=h.run("activityUpload({kind:'game',workId:'game-1',id:'round-2'})");
 assert.match(game,/data-game-upload="game-1" data-moment-event="round-2"/);
 h.run("state.demands=[{id:'proof',target:'jammy',state:'requested'}]");
 assert.equal(h.run("activityUpload({demandId:'proof'})").includes('type="file"'),false);
 h.run("state.demands[0].target='puppy'");
 assert.match(h.run("activityUpload({demandId:'proof'})"),/data-evidence-upload="proof"/);
 h.run("state.demands[0].state='done'");
 assert.doesNotMatch(h.run("activityUpload({demandId:'proof'})"),/type="file"/);
});
test('movie title cells show only distinct episode numbers for their own work',t=>{
 const h=harness(t);
 const title='同名动画';
 const a=h.service.createWork({kind:'movie',title,year:2000},'puppy');
 const b=h.service.createWork({kind:'movie',title,year:2001},'puppy');
 for(const [workId,episode] of [[a.id,undefined],[a.id,6],[a.id,6],[b.id,7]]){
  h.service.createEvent({workId,episode,date:'2026-12-15',state:'done'},'puppy');
 }
 h.context.fresh=h.service.snapshot('puppy');
 h.run("state=fresh;page='movie'");
 const cell=w=>h.run("libraryCell(libraryItems().find(w=>w.id==='"+w.id+"'),'title')");
 assert.match(cell(a),/>同名动画 6<span/);
 assert.match(cell(b),/>同名动画 7<span/);
});
test('movie table splits numbered episodes and writes the exact session review',t=>{
 const h=harness(t),w=h.service.createWork({kind:'movie',title:'逐集测试',type:'动漫'},'puppy');
 const add=(episode,date)=>h.service.createEvent({workId:w.id,episode,date,state:'done'},'puppy');
 add(undefined,'2026-12-11');
 const seven=add(7,'2026-12-11'),eight=add(8,'2026-12-15');
 h.service.review(w.id,{score:10,note:'整部'},'puppy');
 h.service.review(w.id,{eventId:eight.id,score:8.5,note:'第八集'},'puppy');
 h.context.fresh=h.service.snapshot('puppy');
 h.context.wid=w.id;
 const rows=h.run("state=fresh;page='movie';libraryItems().filter(w=>w.id===wid)");
 assert.equal(rows.length,2);
 assert.equal(rows[0].session.id,seven.id);
 assert.equal(rows[0].reviews.puppy.score,null);
 assert.equal(rows[1].reviews.puppy.score,8.5);
 h.context.numberedRow=rows[1];
 assert.match(h.run("libraryCell(numberedRow,'title')"),new RegExp('data-work-session="'+eight.id+'"'));
 const board=h.run("page='movie/board';movieRows(state.works.filter(w=>w.id===wid),true).map(moviePosterCard)");
 assert.equal(board.length,2);
 assert.match(board[0],new RegExp('data-work-session="'+seven.id+'"[^]*第7集'));
 assert.doesNotMatch(board[0],/8\.5分|10\.0分/);
 assert.match(board[1],new RegExp('data-work-session="'+eight.id+'"[^]*第8集[^]*8\\.5分'));
 h.run("page='movie/posters';renderMovieCards()");
 assert.match(h.main(),/data-film-index[^]*第7集[^]*data-film-index[^]*第8集/);
 h.run("page='movie/board'");
 h.context.row8=rows[1];
 const dates=h.run("libraryCell(row8,'dates')");
 assert.match(dates,/12-15/);
 assert.doesNotMatch(dates,/12-11|第8集/);
 const [resource,id,body]=h.run("cellPatch(row8,'puppy',cellSpec(row8,'puppy',row8.session.id),'9','新感想')");
 assert.equal(resource,'reviews');
 assert.equal(body.eventId,eight.id);
 h.service.review(id,body,'puppy');
 const latest=h.service.snapshot('puppy');
 assert.equal(latest.events.find(e=>e.id===eight.id).reviews.puppy.score,9);
 assert.equal(latest.works.find(e=>e.id===w.id).reviews.puppy.score,10);

});
test('review transition shrinks only the edited content and leaves the mobile label in place',t=>{
 const h=harness(t),animations=[];
 const animate=(frames,options)=>{const a={frames,options};animations.push(a);return a;};
 const label={matches:()=>true},score={matches:()=>false},note={matches:()=>false};
 const children=[],result={append:n=>children.push(n),animate,getBoundingClientRect:()=>({height:52}),
  querySelector:()=>({animate}),classList:{remove:name=>{assert.equal(name,'cell-review-result');}}};
 h.context.document.createElement=()=>result;
 h.context.ratingCell={children:[label,score,note],append:n=>assert.equal(n,result)};
 h.run('settleReviewCell(ratingCell,124)');
 assert.deepEqual(children,[score,note]);
 assert.equal(animations[0].frames[0].height,'124px');
 assert.equal(animations[0].frames[1].height,'52px');
 assert.equal(animations.length,3);
 animations[0].onfinish();
});
test('new schedule panel returns to the overview without duplicating navigation or losing the draft',async t=>{
 const h=harness(t);
 h.run('renderSchedule();LifeComposer.start()');
 const panel=h.nodes.get('#schedule-plans');
 assert.match(panel.innerHTML,/class="composer-return" data-composer="plans"/);
 assert.doesNotMatch(panel.innerHTML,/composer-tabs|role="tablist"/);
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 h.run("LifeComposer.getDraft().values.note='保留草稿'");
 await h.run("LifeComposer.click({dataset:{composer:'plans'}})");
 assert.match(panel.innerHTML,/dashboard-plans/);
 assert.match(panel.innerHTML,/今天已做/);
 await h.run("LifeComposer.click({dataset:{composer:'create'}})");
 assert.equal(h.run('LifeComposer.getDraft().values.note'),'保留草稿');
});
test('future confirmation saves a plan without review and restores the draft when returning to today',async t=>{
 const h=harness(t);
 h.run('renderSchedule();LifeComposer.start()');
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'game'}})");
 h.run("Object.assign(LifeComposer.getDraft().values,{date:shift(today(),1),reviewScore:'9',note:'草稿'});LifeComposer.getDraft().state='done'");
 const planned=h.run('LifeComposer.payload()');
 assert.equal(planned.state,'plan');
 assert.equal(planned.note,'');
 assert.ok(!('reviewNote' in planned || 'reviewScore' in planned));
 h.run("LifeComposer.getDraft().values.date=today()");
 const done=h.run('LifeComposer.payload()');
 assert.equal(done.state,'done');
 assert.equal(done.reviewNote,'草稿');
 assert.equal(done.reviewScore,'9');
 h.run("Object.assign(LifeComposer.getDraft().values,{date:'',dateIntent:'future'})");
 assert.equal(h.run('LifeComposer.payload().reviewNote'),undefined);
});

test('board review dialog labels each author and respects hidden partner reviews',t=>{
 const h=harness(t);
 h.run("page='movie/board';const film=state.works[0];film.reviews={puppy:{score:8,note:'puppy-only'},jammy:{score:9,note:'jammy-only'}};openWork(film.id)");
 const html=()=>h.nodes.get('#modal').innerHTML;
 assert.match(html(),/我的评价 · puppy[^]*puppy-only[^]*jammy 的评价[^]*jammy-only/);
 assert.doesNotMatch(html().split('board-partner-review')[0],/jammy-only/);
 h.run("person='jammy';openWork(film.id)");
 assert.match(html(),/我的评价 · jammy[^]*jammy-only[^]*puppy 的评价[^]*puppy-only/);
 h.run("film.reviews.puppy.hidden=true;openWork(film.id)");
 assert.doesNotMatch(html(),/puppy-only/);
});

test('sidebar search and unread additions use visible works and the other account',t=>{
 const h=harness(t);
 const theirs=h.service.createEvent({kind:'game',workTitle:'侧栏搜索样本',date:'2026-12-12',state:'done',participants:3},'jammy');
 const mine=h.service.createEvent({kind:'other',title:'自己的记录',date:'2026-12-12',state:'done',participants:3},'puppy');
 h.context.updated=h.service.snapshot('puppy');
 const additions=h.run("state=updated;sidebarAdditions()");
 assert.equal(additions.filter(([,id])=>id==='event:'+theirs.id).length,1);
 assert.equal(additions.some(([,id])=>id==='event:'+mine.id||id==='work:'+theirs.workId),false);
 assert.equal(h.run("sidebarSearch('搜索样本')[0].id"),theirs.workId);
});

test('sidebar width changes preserve the date at the center of the schedule on repeated toggles',t=>{
 const h=harness(t);
 const scroller={clientWidth:900,scrollLeft:650,dataset:{axisWidth:'900'}};
 h.nodes.set('.visual-scroll',scroller);
 for(const width of [940,1000,1060,1000,940,900,900]){
  scroller.clientWidth=width;
  h.run("page='schedule';resizeScheduleAxis()");
  assert.equal(scroller.scrollLeft+width/2,1100);
  assert.equal(scroller.dataset.axisWidth,String(width));
 }
});

test('sidebar tools toggle repeatedly without replacing the search field',t=>{
 const h=harness(t),search={value:'王猫'};
 const classes=new Set();
 const tools={classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name);}}};
 const more={setAttribute(name,value){this[name]=value;}};
 h.nodes.set('#sidebar-tools',tools);
 h.nodes.set('#sidebar-more',more);
 h.nodes.set('#sidebar-search',search);
 for(const open of [true,false,true]){
  h.run(`setSidebarTools(${open})`);
  assert.equal(classes.has('is-open'),open);
  assert.equal(more['aria-expanded'],String(open));
  assert.equal(h.nodes.get('#sidebar-search'),search);
  assert.equal(search.value,'王猫');
 }
});

test('punishment navigation, headings and schedule share the clown artwork',t=>{
 const h=harness(t);
 const artwork=h.run("categoryArtwork('punishment')");
 assert.match(artwork,/<circle cx="12" cy="2.5".*<circle cx="12" cy="14.5"/);
 assert.equal(h.run("eventArtwork({kind:'punishment'})"),artwork);
 assert.ok(h.run("heading('punishment','惩罚')").includes(artwork));
});

test('daily rows expand inline and attach photos to their own event',t=>{
 const h=harness(t);
 const event=h.service.createEvent({kind:'other',title:'一起散步',date:'2026-12-19',state:'done',note:'一起看夜景'},'puppy');
 h.service.uploadEventImage(event.id,{imageId:'11111111-1111-4111-8111-111111111111',jpeg:'/9j/4AAC/9k='},'puppy');
 h.context.event=event;h.context.updated=h.service.snapshot('puppy');
 h.run("state=updated;page='daily';renderDaily()");
 assert.match(h.main(),/data-day-record="[^"]+" aria-expanded="false"/);
 h.run('selectDayRecord(event.id)');
 const html=h.nodes.get('#activity-'+event.id+' .activity-body').innerHTML;
 assert.match(html,/一起看夜景/);
 assert.doesNotMatch(html,/name="participants"|参与人/);
 assert.doesNotMatch(html,/>添加照片|>移到回收站|>修改这次日程/);
 assert.match(html,/event-action-bar[^]*aria-label="编辑日程"[^]*aria-label="移到回收站"/);
 assert.match(html,new RegExp('data-event-upload="'+event.id+'"'));
 assert.match(html,/data-game-moment-image="11111111-1111-4111-8111-111111111111"/);
 assert.equal(h.nodes.get('#activity-'+event.id).inert,false);
});

test('numbered board cards open the common work dialog and save reviews to that viewing record',t=>{
 const h=harness(t);
 const work=h.service.createWork({kind:'movie',title:'同一套弹窗',type:'动漫'},'puppy');
 const event=h.service.createEvent({workId:work.id,episode:8,date:'2026-12-15',state:'done'},'puppy');
 h.service.review(work.id,{score:7,note:'整部评价'},'puppy');
 h.service.review(work.id,{eventId:event.id,score:9,note:'这一集评价'},'puppy');
 h.context.updated=h.service.snapshot('puppy');h.context.eventId=event.id;h.context.workId=work.id;
 h.run("state=updated;page='movie/board';openWork(workId,undefined,state.events.find(e=>e.id===eventId))");
 const html=h.nodes.get('#modal').innerHTML;
 assert.match(html,/class="work-heading"[^]*id="edit-episode"[^]*name="episode"[^>]*value="8"[^]*保存集数[^]*我的评价[^]*这一集评价[^]*修改作品资料[^]*关联日程/);
 assert.doesNotMatch(html,/整部评价|movie-person-reviews/);
 h.nodes.set('#work-review-content',{dataset:{reviewEvent:event.id}});
 const payload=h.run("workReviewPayload(state.works.find(w=>w.id===workId),{score:'8',note:'更新'})");
 assert.equal(payload.eventId,event.id);
 h.service.review(work.id,payload,'puppy');
 const after=h.service.snapshot('puppy');
 assert.equal(after.works.find(w=>w.id===work.id).reviews.puppy.score,7);
 assert.equal(after.events.find(e=>e.id===event.id).reviews.puppy.score,8);
});

test('episode corrections retry in place, retain reviews and update only the selected viewing',async t=>{
 const h=harness(t),s=h.service;
 const w=s.createWork({kind:'movie',title:'分集更正',type:'动漫'},'puppy');
 const create=episode=>s.createEvent({workId:w.id,episode,date:'2026-12-15',state:'done'},'puppy');
 const a=create(7),b=create(8);
 s.review(w.id,{eventId:b.id,note:'保留感想',score:9},'puppy');
 const input={value:'9',defaultValue:'8'},error={},cover={dataset:{},querySelector:()=>null};
 const detail={querySelector:key=>key==='.work-cover'?cover:null,querySelectorAll:()=>[]};
 h.context.form={dataset:{id:b.id,version:b.version},isConnected:true,elements:{episode:input},
  querySelectorAll:()=>[],querySelector:()=>error,closest:()=>detail};
 let fail=true;
 h.context.patch=(path,method,body)=>{
  assert.equal(path,'/api/events/'+b.id);assert.equal(method,'PATCH');
  if(fail)throw Error('重试');
  return s.updateEvent(b.id,body,'puppy');
 };
 h.context.updated=s.snapshot('puppy');
 h.run("state=updated;page='movie/board';api=patch;renderMovieCards=()=>{};visibleEvents()");
 await h.run('saveEpisode(form)');
 assert.equal(error.textContent,'重试');assert.equal(input.disabled,false);assert.equal(input.defaultValue,'8');
 fail=false;
 for(const episode of [9,8,9]){
  input.value=String(episode);
  await h.run('saveEpisode(form)');
  assert.equal(error.textContent,'');
  assert.equal(Number(cover.dataset.posterEpisode),episode);
  const events=s.snapshot('puppy').events;
  assert.equal(events.find(e=>e.id===a.id).episode,7);
  const saved=events.find(e=>e.id===b.id);
  assert.equal(saved.episode,episode);
  assert.equal(saved.reviews.puppy.note,'保留感想');
  assert.equal(saved.reviews.puppy.score,9);
  assert.equal(h.run('visibleEvents().find(e=>e.id===form.dataset.id).episode'),episode);
 }
});

test('game and book share the work dialog and game cards expose a carousel',t=>{
 const h=harness(t);
 for(const kind of ['game','book']){
  const work=h.service.createWork({kind,title:'布局测试'+kind},'puppy');
  h.context.wid=work.id;h.context.updated=h.service.snapshot('puppy');h.context.destination=kind;
  h.run('state=updated;page=destination;openWork(wid)');
  const html=h.nodes.get('#modal').innerHTML;
  assert.match(html,/work-heading[^]*我的评价 · puppy[^]*jammy 的评价[^]*修改作品资料[^]*关联日程/);
  assert.match(html,/<div class="record-history"><details><summary>/);
  if(kind==='game')assert.doesNotMatch(html,/work-cover-symbol|work-status|work-finished|已结束|在玩/);
 }
 const html=h.run("gameMomentImages([{id:'a',url:'/a'},{id:'b',url:'/b'}],{id:'round',title:'布局测试'})");
 assert.equal((html.match(/data-game-moment-image=/g)||[]).length,2);
 assert.equal((html.match(/data-game-edit="round"/g)||[]).length,2);
 assert.match(html,/data-game-slide="0"[^]*data-game-slide="1"/);
});

test('punishment evidence thumbnails open their own image and expose uploads only for the assignee',t=>{
 const h=harness(t);
 h.run("const demand={id:'visual-proof',owner:'jammy',target:'puppy',state:'requested',evidence:[{id:'one',url:'/one'},{id:'two',url:'/two'}],returnedEvidence:[]}");
 const html=h.run('demandCard(demand)');
 assert.match(html,/data-evidence-image="one"[^]*data-evidence-image="two"/);
 assert.match(html,/data-evidence-upload="visual-proof"/);
 assert.doesNotMatch(html,/>查看证据 ·/);
 const reviewer=h.run("person='jammy';demandCard(demand)");
 assert.match(reviewer,/data-evidence-image="two"/);
 assert.doesNotMatch(reviewer,/data-evidence-upload|data-remove-photo/);
});

test('the homepage add button plays one entrance on the composer without changing its step',async t=>{
 const h=harness(t);
 h.context.requestAnimationFrame=()=>{};
 const transitions=[];
 h.nodes.set('#schedule-plans .composer-panel',{getBoundingClientRect:()=>({left:40,top:100,width:520,height:280}),animate(frames,options){transitions.push({frames,options});}});
 h.run('renderSchedule()');
 await h.run("LifeComposer.click({dataset:{composer:'create'},getBoundingClientRect:()=>({left:590,top:50,width:72,height:36})})");
 assert.equal(h.run('LifeComposer.getDraft().step'),'category');
 assert.equal(transitions.length,1);
 assert.match(transitions[0].frames[0].clipPath,/inset\(0 0px 244px 448px/);
 assert.equal(transitions[0].frames[1].transform,'translate(0,0)');
});

test('repeat viewings and readings keep previous reviews visible without prefilling a new review',t=>{
 for(const kind of ['movie','book']){
  const h=harness(t),s=h.service;
  const first=s.createEvent({kind,workTitle:'再看',date:'2026-12-01',state:'done',reviewScore:8.5,reviewNote:'第一次感想'},'puppy');
  const workId=first.workId;
  s.review(workId,{eventId:first.id,score:null,note:'只写文字'},'jammy');
  const sync=()=>{h.context.updated=s.snapshot('puppy');h.run('state=updated;var item=state.works.find(w=>w.id===wid)')};
  h.context.wid=workId;
  sync();
  assert.equal(h.run("historyMarkup(item,null,'puppy')"),'');
  const previous=s.snapshot('puppy').events.find(e=>e.id===first.id).reviews;
  const next=s.createEvent({workId,date:'2026-12-02',state:'done'},'puppy');
  sync();
  assert.match(h.run("libraryCell(item,'puppy')"),/2026.12.01.*8\.5分.*第一次感想/);
  assert.match(h.run("libraryCell(item,'jammy')"),/只写文字/);
  h.run('openWork(wid)');
  assert.match(h.nodes.get('#modal').innerHTML,/puppy[^]*第一次感想[^]*jammy[^]*只写文字/);
  const payload=h.run("workReviewPayload(item,{score:'9',note:'新评价'})");
  assert.equal(payload.eventId,undefined);
  s.review(workId,payload,'puppy');
  sync();
  assert.deepEqual(h.context.updated.events.find(e=>e.id===first.id).reviews,previous);
  assert.equal(h.context.updated.events.find(e=>e.id===next.id).reviews.puppy.note,'');
  assert.match(h.run("historyMarkup(item,null,'jammy')"),/只写文字/);
 }
});

test('episode history stays within one episode and honors reveal and deletion',t=>{
 const h=harness(t),s=h.service;
 const first=s.createEvent({kind:'movie',workTitle:'重看',type:'剧集',episode:1,state:'done',date:'2026-12-01',reviewNote:'旧的第一集'},'jammy');
 const workId=first.workId;
 for(const episode of [1,2])s.createEvent({workId,episode,state:'done',date:'2026-12-02'},'puppy');
 const read=()=>{h.context.updated=s.snapshot('puppy');return h.run("state=updated;page='movie';libraryItems().filter(w=>w.id===wid).map(w=>libraryCell(w,'jammy'))")};
 h.context.wid=workId;
 assert.match(read()[0],/旧的第一集/);
 assert.doesNotMatch(read()[1],/旧的第一集/);
 s.updateWork(workId,{version:h.context.updated.works.find(w=>w.id===workId).version,reveal:true});
 assert.doesNotMatch(read()[0],/旧的第一集/);
 s.review(workId,{eventId:first.id,score:null,note:'我也写了',submitted:true},'puppy');
 assert.match(read()[0],/旧的第一集/);
 s.updateEvent(first.id,{version:first.version,deleted:true},'jammy');
 assert.doesNotMatch(read()[0],/旧的第一集/);
});

test('episode status follows the same event on the board, in the table and in the open editor',async t=>{
 const h=harness(t),s=h.service;
 const a=s.createEvent({kind:'movie',type:'剧集',workTitle:'分集状态',episode:1,state:'done',date:'2026-12-01',reviewNote:'第一集',reviewScore:7},'puppy');
 const workId=a.workId,b=s.createEvent({workId,episode:2,state:'plan',date:'2026-12-02'},'jammy');
 for(const person of ['puppy','jammy'])s.review(workId,{eventId:b.id,note:person+' 第二集',score:person==='puppy'?8:9},person);
 const records=()=>s.snapshot('puppy').events.filter(e=>e.workId===workId).map(e=>[e.id,e.reviews]);
 const before=records();
 Object.assign(h.context,{wid:workId,eid:b.id,updated:s.snapshot('puppy')});
 h.run("state=updated;page='movie/board';renderMovieCards();openWork(wid,undefined,visibleEvents().find(e=>e.id===eid))");
 const want=h.main().split('data-movie-status="want"')[1].split('</section>')[0];
 assert.ok(want.includes('data-work-session="'+b.id+'"'));
 assert.match(want,/分集状态 · 第2集/);
 assert.doesNotMatch(want,/分集状态 · 第1集/);
 assert.match(h.nodes.get('#modal').innerHTML,/id="work-status"[^>]+data-session="[^"]+"[^>]*><option value="want" selected>想看/);
 const form={dataset:{version:b.version},elements:{episode:{disabled:false}}};
 const control=h.context.control={id:'work-status',dataset:{workId,session:b.id},isConnected:true,closest:()=>({querySelector:q=>q==='#edit-episode'?form:null})};
 h.nodes.set('#work-review-content',{dataset:{reviewEvent:b.id}});
 const paths=[];
 h.context.mockApi=async(path,method,body)=>{
  if(path==='/api/state')return s.snapshot('puppy');
  paths.push(path);
  return s.updateEvent(b.id,body,'puppy');
 };
 h.run("api=mockApi;modal=()=>{throw Error('replaced')}");
 for(const status of ['done','want','done','want']){
  control.value=status;
  await h.run('saveWorkOption(control)');
  assert.equal(paths.at(-1),'/api/events/'+b.id);
  assert.equal(form.dataset.version,s.snapshot('puppy').events.find(e=>e.id===b.id).version);
  assert.equal(h.run("movieRows(state.works.filter(w=>w.id===wid),true).map(w=>w.status).join(',')"),'done,'+status);
  assert.equal(h.run("state.works.find(w=>w.id===wid).status"),'done');
  assert.deepEqual(records(),before);
 }
 h.run("api=async()=>{throw Error('失败')}");
 control.value='done';
 await h.run('saveWorkOption(control)');
 assert.equal(control.value,'want');
 assert.equal(control.disabled,false);
 assert.deepEqual(records(),before);
});

test('timeline shortcuts preserve paused and active dates, scores and text',async t=>{
 const h=harness(t);
 h.run("renderSchedule();LifeComposer.start('2026-11-01',{fromAxis:true})");
 await h.run("LifeComposer.click({dataset:{composer:'kind',value:'movie'}})");
 h.run("Object.assign(LifeComposer.getDraft().values,{workTitle:'草稿',note:'未保存',reviewScore:'8'});LifeComposer.getDraft().step='confirm'");
 const before=h.run('JSON.stringify(LifeComposer.getDraft().values)');
 h.run("LifeComposer.start('2026-11-02',{fromAxis:true})");
 assert.equal(h.run('JSON.stringify(LifeComposer.getDraft().values)'),before);
 h.run("LifeComposer.leave();LifeComposer.start('2026-11-03',{fromAxis:true})");
 assert.equal(h.run('JSON.stringify(LifeComposer.getDraft().values)'),before);
 h.run("LifeComposer.updateTiming('','unsure','plan');LifeComposer.leave();LifeComposer.start('2026-11-04',{fromAxis:true})");
 assert.equal(h.run('LifeComposer.payload().dateIntent'),'unsure');
});

test('game search shows only the selected game and can return to all games',t=>{
 const h=harness(t),s=h.service;
 const add=workTitle=>s.createEvent({workTitle,kind:'game',date:'2026-12-02',state:'done'},'puppy');
 const first=add('星海');
 add('星海续作');
 s.createEvent({workId:first.workId,date:'2026-12-03',state:'done'},'jammy');
 h.context.updated=s.snapshot('puppy');
 h.run("state=updated;page='game';go('game','',sidebarSearch('星海')[0].id)");
 assert.match(h.main(),/clear-game-filter[^]*计数 2/);
 assert.doesNotMatch(h.main(),/星海续作/);
 h.run("go('game')");
 assert.match(h.main(),/星海续作[^]*计数 3/);
 assert.doesNotMatch(h.main(),/clear-game-filter/);
});

test('movie and book search updates rows without rebuilding the toolbar',t=>{
 for(const kind of ['movie','book']){
  const h=harness(t);
  h.service.createWork({kind,title:'星海旅人'},'puppy');
  h.context.updated=h.service.snapshot('puppy');
  h.context.kind=kind;
  h.run("state=updated;page=kind;renderLibrary();renderLibrary=()=>{throw Error('unexpected full render')}");
  const table={scrollLeft:45},results={querySelector:()=>table};
  h.nodes.set('#library-results',results);
  const input=h.context.searchInput={value:'星',selectionStart:1};
  h.run('searchLibrary(searchInput)');
  assert.match(results.innerHTML,/星海旅人/);
  input.value='星海无';
  h.run('searchLibrary(searchInput)');
  assert.match(results.innerHTML,/没有匹配的作品/);
  input.value='';
  h.run('searchLibrary(searchInput)');
  assert.match(results.innerHTML,/星海旅人/);
  assert.equal(table.scrollLeft,45);
  assert.equal(input.selectionStart,1);
 }
});

test('poster retry rereads the work after a concurrent edit and only posts the event once',async t=>{
 const h=harness(t),s=h.service,versions=[],error={},submit={},title={};
 let events=0;
 const form={isConnected:true,querySelector:q=>q==='.form-error'?error:submit,querySelectorAll:()=>[title]};
 const input={files:[{}],closest:()=>({querySelector:()=>({})})};
 Object.assign(h.context,{form,input,data:{kind:'movie',date:'2026-12-01',state:'done',workTitle:'重试',reviewScore:7.5,reviewNote:'原评价'},mockSave:async(path,method,body)=>{
  if(path==='/api/state')return s.snapshot('puppy');
  if(path==='/api/events'){events++;return s.createEvent(body,'puppy')}
  const id=path.split('/').at(-1);
  versions.push(body.version);
  if(versions.length===1)s.updateWork(id,{version:body.version,year:2008},'jammy');
  return s.uploadPoster(id,body,'puppy');
 }});
 h.run("api=mockSave;imageToJpeg=async()=>'/9j/4AAC/9k='");
 const attempt=()=>h.run('saveQuickWithImages(form,data,input,true)');
 await attempt();
 assert.equal(title.disabled,true);
 assert.match(error.textContent,/日程已保存/);
 const saved=await attempt();
 assert.equal(events,1);
 assert.equal(versions[1],versions[0]+1);
 const snapshot=s.snapshot('puppy'),work=snapshot.works.find(w=>w.id===saved.workId);
 assert.equal(work.year,2008);
 assert.ok(work.posters.puppy.url);
 const mine=snapshot.events.find(e=>e.id===saved.id).reviews.puppy;
 assert.equal(mine.note,'原评价');
 assert.equal(mine.score,7.5);
});

test('moving a completed episode into the future retains both reviews and changes only its timing',t=>{
 const h=harness(t),s=h.service;
 const e=s.createEvent({kind:'movie',workTitle:'改日期',episode:3,type:'剧集',state:'done',date:'2026-12-02',reviewNote:'第一次',reviewScore:8},'puppy');
 s.review(e.workId,{eventId:e.id,score:null,note:'没打分'},'jammy');
 const read=()=>s.snapshot('puppy').events.find(item=>item.id===e.id);
 const before=read();
 h.context.event=before;
 const [path,id,patch]=h.run("cellPatch({},'dates',{event},'2099-01-02','')");
 assert.equal(path,'events');assert.equal(id,e.id);assert.equal(patch.state,'plan');
 s.updateEvent(id,{version:patch.version,date:patch.date,state:'done'},'puppy');
 assert.equal(read().state,'plan');
 assert.equal(read().episode,3);
 assert.deepEqual(read().reviews,before.reviews);
 s.updateEvent(id,{version:read().version,date:'2026-12-02',state:'done'},'puppy');
 assert.deepEqual(read().reviews,before.reviews);
});

test('plan and unsure date hide work reviews without erasing an unfinished score or note',async t=>{
 for(const kind of ['movie','game','book']){
  const h=harness(t),review={};
  h.nodes.set('.composer-confirm .composer-review',review);
  h.context.kind=kind;
  h.run('renderSchedule();LifeComposer.start()');
  await h.run("LifeComposer.click({dataset:{composer:'kind',value:kind}})");
  h.run("Object.assign(LifeComposer.getDraft().values,{reviewScore:'0',note:'仍在'})");
  for(const date of ['today()',"''","shift(today(),1)"]){
   h.run("LifeComposer.updateTiming("+date+",'unsure','plan')");
   assert.equal(review.hidden,true);
   assert.equal(h.run("LifeComposer.payload().reviewNote"),undefined);
   assert.equal(h.run("LifeComposer.payload().reviewScore"),undefined);
   h.run("LifeComposer.updateTiming(today(),'dated','done')");
   assert.equal(review.hidden,false);
   assert.equal(h.run('LifeComposer.payload().reviewScore'),'0');
   assert.equal(h.run('LifeComposer.payload().reviewNote'),'仍在');
  }
 }
});

test('focus and timer refresh leave expanded notes in place even if opened during the request',async t=>{
 const h=harness(t),note={open:false};
 h.nodes.set('.cell-note[open]',note);
 h.context.updated=h.service.snapshot('puppy');
 h.run("page='movie';var paints=0;render=()=>paints++;api=async()=>updated");
 const pending=h.run('backgroundRefresh()');
 note.open=true;
 await pending;
 await h.run('backgroundRefresh()');
 assert.equal(h.run('paints'),0);
 note.open=false;
 await h.run('backgroundRefresh()');
 assert.equal(h.run('paints'),1);
});

test('annual statistics and the Christmas gift stay independent',t=>{
 const h=harness(t);
 const html=fs.readFileSync(__dirname+'/index.html','utf8');
 assert.match(html,/data-page="stats"[^>]*><span>年度回顾<\/span>/);
 assert.match(html,/id="year-gift"[^>]*aria-haspopup="dialog"/);
 let opened=0;
 h.context.window.YearGift={open(){opened++;}};
 h.run("page='stats';render()");
 assert.equal(opened,0);
 assert.match(h.main(),/每个月留下的记录/);
 const stats=h.main();
 h.run('openYearGift()');
 assert.equal(opened,1);
 assert.equal(h.run('page'),'stats');
 assert.equal(h.main(),stats);
});

test('review text reverses mid-fold and returns to native clamping',t=>{
 const h=harness(t),details={open:false},animations=[],classes=new Set();
 let prevent=0;
 const summary={parentElement:details,
  getBoundingClientRect(){return {height:details.open||classes.has('unclamped')?112:39}},
  classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},
  animate(frames){const a={frames,cancel(){this.cancelled=true}};animations.push(a);return a}
 };
 h.context.window.matchMedia=()=>({matches:false});
 h.context.requestAnimationFrame=()=>{};
 h.context.noteEvent={target:{closest:()=>summary},preventDefault(){prevent++}};
 const toggle=()=>h.run('toggleReviewText(noteEvent)');
 toggle();toggle();
 assert.equal(animations[0].cancelled,true);
 assert.equal(animations[1].frames[1].height,'39px');
 animations[0].oncancel();
 assert.equal(classes.has('unclamped'),true);
 animations[1].onfinish();
 assert.equal(classes.size,0);
 assert.equal(details.open,false);
 h.context.window.matchMedia=()=>({matches:true});
 toggle();
 assert.equal(prevent,2);
});

test('annual chart keeps busy months proportional and empty months visible',t=>{
 const h=harness(t);
 const year=new Date().getFullYear();
 h.context.sample=Array.from({length:60},(_,i)=>({kind:'other',state:'done',date:year+(i<40?'-01-01':'-02-01')}));
 h.run("state={...state,events:sample};page='stats';renderStats()");
 const heights=Array.from(h.main().matchAll(/<i style="height:(\d+)px"/g),m=>Number(m[1]));
 assert.equal(heights.length,12);
 assert.deepEqual(heights.slice(0,3),[128,64,2]);
});

test('shared posters use both galleries, keep episodes separate and never transfer deletion rights',t=>{
 const h=harness(t),s=h.service,id='film-1';
 const movie=owner=>s.snapshot(owner).works.find(w=>w.id===id);
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 const upload=owner=>s.uploadPoster(id,{version:movie(owner).version,jpeg},owner).posters[owner].url;
 const pick=(owner,url,episode)=>s.setCover({kind:'poster',id,version:movie(owner).version,imageId:url,episode},owner);
 const a=upload('puppy'),b=upload('jammy'),c=upload('jammy');
 const before=movie('puppy').reviews;
 pick('jammy',a);
 pick('puppy',b,6);
 pick('puppy',c,7);
 for(const who of ['puppy','jammy']){
  h.context.item=movie(who);
  h.context.who=who;
  h.run('person=who');
  const thumbs=h.run('posterThumbnails(item,6)');
  assert.equal(thumbs.match(/class="record-thumb"/g).length,3);
  assert.equal(thumbs.match(/data-remove-poster=/g).length,who==='puppy'?1:2);
  assert.equal(thumbs.match(/aria-pressed="true"/g).length,1);
  assert.equal(h.run('personPoster(item).url'),a);
  assert.equal(h.run('personPoster(item,who,6).url'),b);
  assert.equal(h.run('personPoster(item,who,7).url'),c);
  assert.ok(h.run('workHeading(item,{episode:6})').includes(b));
  assert.ok(h.run('moviePosterCard({...item,episode:7})').includes(c));
 }
 pick('jammy',a,6);
 assert.equal(movie('puppy').sharedCovers[6],a);
 assert.throws(()=>s.updateWork(id,{version:movie('jammy').version,removePosterUrl:a},'jammy'),/海报不存在/);
 s.updateWork(id,{version:movie('puppy').version,removePosterUrl:a},'puppy');
 const current=movie('puppy');
 assert.equal(current.sharedCovers.default,c);
 assert.equal(current.sharedCovers[6],undefined);
 assert.equal(current.sharedCovers[7],c);
 assert.deepEqual(current.reviews,before);
 assert.deepEqual(current.sharedCovers,movie('jammy').sharedCovers);
});
