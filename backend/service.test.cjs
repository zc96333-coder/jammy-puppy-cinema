const test=require('node:test'),assert=require('node:assert/strict');
const {createRepository}=require('./repository.cjs'),{createService}=require('./service.cjs'),{createApplication}=require('./application.cjs');
const seed=require('../data/film-records-snapshot.json');
function setup(t){const repo=createRepository();t.after(()=>repo.close());const s=createService(repo);s.seed(seed);return {repo,s};}
test('game image uploads append independently, survive retry and share only metadata',t=>{
 const {s}=setup(t);
 const game=s.createWork({title:'测试游戏',kind:'game'},'puppy');
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 const first={imageId:'11111111-1111-4111-8111-111111111111',jpeg};
 const event=s.createEvent({workId:game.id,date:'2026-12-05',state:'done'},'puppy');
 const second={imageId:'22222222-2222-4222-8222-222222222222',jpeg,eventId:event.id};
 assert.throws(()=>s.uploadGameImage(game.id,{...second,eventId:'seed-1-0'},'jammy'),/游戏记录不存在/);
 assert.deepEqual(s.uploadGameImage(game.id,first,'puppy'),s.uploadGameImage(game.id,first,'puppy'));
 s.uploadGameImage(game.id,second,'jammy');
 const images=s.snapshot('jammy').works.find(w=>w.id===game.id).gameImages;
 assert.deepEqual(images.map(image=>image.owner),['puppy','jammy']);
 assert.deepEqual(images.map(image=>image.eventId),[undefined,event.id]);
 assert.equal(images.some(image=>'jpeg' in image),false);
 assert.equal(s.readGameImage(game.id,first.imageId).toString('base64'),jpeg);
 assert.throws(()=>s.uploadGameImage(game.id,first,'jammy'),/冲突/);
 assert.throws(()=>s.uploadGameImage('film-1',first,'puppy'),/游戏/);
});
test('seed keeps ten movies and twelve viewing dates, initializes once',t=>{const {repo,s}=setup(t);assert.equal(s.snapshot('puppy').works.length,10);assert.equal(s.snapshot('puppy').events.length,12);s.seed(seed);assert.equal(repo.list('events').length,12);});
test('schedule and library share a single work with repeated records',t=>{const {s}=setup(t);const first=s.createEvent({kind:'book',workTitle:'共同读的书',date:'2026-10-12',state:'done',participants:3},'puppy');const second=s.createEvent({kind:'book',workTitle:'共同读的书',date:'2026-10-13',state:'plan',participants:1},'puppy');assert.equal(first.workId,second.workId);const w=s.snapshot('puppy').works.find(w=>w.id===first.workId);assert.equal(w.status,'active');assert.equal(s.snapshot('puppy').events.filter(e=>e.workId===w.id).length,2);});
test('plans do not automatically complete, dates validate, stale writes fail',t=>{const {s}=setup(t);const e=s.createEvent({kind:'other',title:'散步',date:'2020-01-01',state:'plan',participants:3},'puppy');assert.equal(s.snapshot('puppy').events.find(x=>x.id===e.id).state,'plan');const moved=s.updateEvent(e.id,{version:e.version,date:'2026-10-13'});assert.equal(moved.date,'2026-10-13');assert.throws(()=>s.updateEvent(e.id,{version:e.version,date:'2026-10-14'}),/更新/);assert.throws(()=>s.createEvent({kind:'other',title:'错误日期',date:'2026-02-30',state:'done',participants:3},'puppy'),/日期/);});
test('revealed reviews are redacted server-side until both submissions',t=>{const {s}=setup(t),w=s.snapshot('puppy').works[0];s.updateWork(w.id,{version:w.version,reveal:true});s.review(w.id,{score:9.2,note:'puppy 私密感受',submitted:true},'puppy');assert.equal(s.snapshot('jammy').works[0].reviews.puppy.score,undefined);assert.equal(JSON.stringify(s.snapshot('jammy')).includes('puppy 私密感受'),false);s.review(w.id,{score:8.7,note:'jammy 感受',submitted:true},'jammy');assert.equal(s.snapshot('jammy').works[0].reviews.puppy.score,9.2);assert.throws(()=>s.review(w.id,{score:8.77,note:'',version:1},'puppy'),/评分/);});
test('punishment evidence requires the executor to upload and the requester to approve',t=>{
 const {s}=setup(t);
 s.grant({owner:'puppy',count:1,date:'2026-10-12'},'puppy');
 const request={requestId:'same-operation',title:'做早餐',date:'2026-10-13'};
 const d=s.demand(request,'puppy');
 assert.equal(s.demand(request,'puppy').id,d.id);
 assert.throws(()=>s.demand({...request,requestId:'second'},'puppy'),/没有/);
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 const images=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'].map(imageId=>({imageId,jpeg}));
 assert.throws(()=>s.completeDemand(d.id,{version:d.version},'puppy'),/上传证据/);
 assert.throws(()=>s.uploadEvidence(d.id,{images},'puppy'),/执行者/);
 const submitted=s.uploadEvidence(d.id,{images},'jammy');
 assert.deepEqual(s.uploadEvidence(d.id,{images},'jammy'),submitted);
 assert.equal(submitted.evidence.length,2);
 assert.equal(s.readEvidence(d.id,images[1].imageId).toString('base64'),jpeg);
 assert.equal(s.snapshot('puppy').events.find(e=>e.demandId===d.id).state,'plan');
 assert.throws(()=>s.completeDemand(d.id,{version:d.version},'puppy'),/更新/);
 assert.throws(()=>s.completeDemand(d.id,{version:submitted.version},'jammy'),/提出要求/);
 assert.throws(()=>s.returnDemandEvidence(d.id,{version:submitted.version},'jammy'),/提出要求/);
 assert.throws(()=>s.returnDemandEvidence(d.id,{version:d.version},'puppy'),/更新/);
 const returned=s.returnDemandEvidence(d.id,{version:submitted.version},'puppy');
 assert.equal(returned.state,'requested');
 assert.equal(returned.evidence.length,0);
 assert.equal(returned.returnedEvidence.length,submitted.evidence.length);
 assert.ok(s.readEvidence(d.id,returned.returnedEvidence[0].id).length);
 assert.throws(()=>s.completeDemand(d.id,{version:returned.version},'puppy'),/上传证据/);
 const resubmitted=s.uploadEvidence(d.id,{images:[{imageId:'33333333-3333-4333-8333-333333333333',jpeg}]},'jammy');
 s.completeDemand(d.id,{version:resubmitted.version},'puppy');
 assert.throws(()=>s.uploadEvidence(d.id,{images},'jammy'),/已归档/);
 assert.equal(s.snapshot('puppy').chances[0].spent,1);
 assert.equal(s.snapshot('jammy').events.find(e=>e.demandId===d.id).state,'done');
});
test('invalid punishment demand does not consume balance',t=>{const {s}=setup(t);s.grant({owner:'jammy',date:'2026-10-12'},'puppy');assert.throws(()=>s.demand({requestId:'bad',title:'',date:'2026-10-12'},'jammy'));assert.equal(s.snapshot('jammy').chances[0].spent,0);});
test('batch deletion is all-or-nothing and restoration preserves reviews',t=>{const {s}=setup(t),a=s.snapshot('puppy').works[0],b=s.snapshot('puppy').works[1];s.review(a.id,{score:9,note:'感受',submitted:false},'puppy');assert.throws(()=>s.batchWorks({items:[{id:a.id,version:a.version},{id:b.id,version:999}],deleted:true}),/更新/);assert.equal(s.snapshot('puppy').works[0].deleted,false);const result=s.batchWorks({items:[{id:a.id,version:a.version},{id:b.id,version:b.version}],deleted:true});assert.equal(result[0].deleted,true);s.updateWork(a.id,{version:result[0].version,deleted:false});assert.equal(s.snapshot('puppy').works[0].reviews.puppy.score,9);});
test('legacy import is transactional and can only happen once',t=>{const {s}=setup(t);const storage={'gongying.filmEdits.v1':JSON.stringify({1:{scores:[8.1,9.2],genre:'剧情'}})};s.importLegacy(storage,'puppy');assert.equal(s.snapshot('puppy').works[0].reviews.jammy.score,9.2);assert.throws(()=>s.importLegacy(storage,'puppy'),/重复/);});
test('fixed account auth ignores spoofed preview identity and rejects cross-site writes',async t=>{const {repo}=setup(t);const app=createApplication({repository:repo,seed,env:{PUPPY_PASSWORD:'testing-only-puppy-password',JAMMY_PASSWORD:'testing-only-jammy-password'}});const request=(path,method='GET',body,headers={})=>new Request('http://localhost'+path,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});assert.equal((await app.handle(request('/api/state','GET',null,{'X-Preview-Person':'jammy'}))).status,401);const login=await app.handle(request('/api/login','POST',{person:'puppy',password:'testing-only-puppy-password'}));assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];assert.match(login.headers.get('set-cookie'),/HttpOnly/);const saved=await app.handle(request('/api/reviews/film-1','PATCH',{person:'jammy',score:8.2,note:'只属于puppy',submitted:false},{Cookie:cookie}));assert.equal(saved.status,200);assert.equal(app.service.snapshot('puppy').works[0].reviews.puppy.score,8.2);assert.equal(app.service.snapshot('puppy').works[0].reviews.jammy.score,null);const denied=await app.handle(request('/api/events','POST',{},{Cookie:cookie,Origin:'https://evil.test'}));assert.equal(denied.status,403);await app.handle(request('/api/logout','POST',{}, {Cookie:cookie}));assert.equal((await app.handle(request('/api/state','GET',null,{Cookie:cookie}))).status,401);});
test('production fails closed without credentials and HTTPS origin',t=>{const {repo}=setup(t);assert.throws(()=>createApplication({repository:repo,seed,env:{NODE_ENV:'production'}}),/requires/);});
test('appearance follows the signed-in account and cannot change the other account',async t=>{
 const {repo}=setup(t);
 const app=createApplication({repository:repo,seed,env:{CINEMA_IDENTITY_LOGIN:'1'}});
 const send=(path,{method='GET',body,cookie}={})=>app.handle(new Request('http://localhost'+path,{
  method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})
 }));
 async function login(person){
  const response=await send('/api/login',{method:'POST',body:{person}});
  return {cookie:response.headers.get('set-cookie').split(';')[0],appearance:(await response.json()).appearance};
 }
 const puppy=await login('puppy'),jammy=await login('jammy');
 const save=(cookie,person,appearance)=>send('/api/preferences/appearance',{method:'PATCH',cookie,body:{person,appearance}});
 assert.equal((await save(puppy.cookie,'jammy','pixel')).status,403);
 assert.equal((await save(puppy.cookie,'puppy','unknown')).status,400);
 assert.equal((await save(puppy.cookie,'puppy','paper')).status,200);
 assert.equal((await save(jammy.cookie,'jammy','original')).status,200);
 assert.equal((await (await send('/api/session',{cookie:puppy.cookie})).json()).appearance,'paper');
 assert.equal((await login('jammy')).appearance,'original');
 assert.equal((await login('puppy')).appearance,'paper');
});
test('grant opportunities also creates one shared timeline record',t=>{const {s}=setup(t),c=s.grant({owner:'jammy',count:3,date:'2026-10-12',reason:'小游戏'},'puppy');const e=s.snapshot('jammy').events.find(e=>e.chanceId===c.id);assert.equal(e.kind,'punishment');assert.equal(e.state,'done');assert.equal(e.note,'小游戏');assert.throws(()=>s.updateEvent(e.id,{version:e.version,deleted:true}),/权限/);});
test('punishment-linked event cannot bypass target completion permission',t=>{const {s}=setup(t);s.grant({owner:'puppy',date:'2026-10-12'},'puppy');const d=s.demand({requestId:'r',title:'早餐',date:'2026-10-13'},'puppy'),e=s.snapshot('puppy').events.find(e=>e.demandId===d.id);assert.throws(()=>s.updateEvent(e.id,{version:e.version,state:'done'}),/权限/);assert.throws(()=>s.updateEvent(e.id,{version:e.version,deleted:true}),/权限/);});
test('legacy date overrides and cleared scores migrate without losing soft-deleted history',t=>{const {s}=setup(t);s.review('film-1',{score:9.1,note:'原感受',submitted:false},'puppy');const storage={'gongying.filmEdits.v1':JSON.stringify({1:{watchedDates:['2026-10-11'],scores:[null,8.3]}}),'gongying.deletedFilms.v1':'[2]'};s.importLegacy(storage,'puppy');const result=s.snapshot('puppy');assert.equal(result.works[0].reviews.puppy.score,null);assert.equal(result.works[0].reviews.puppy.note,'原感受');assert.equal(result.works[1].deleted,true);assert.deepEqual(result.events.filter(e=>e.workId==='film-1'&&!e.deleted).map(e=>e.date),['2026-10-11']);assert.equal(result.events.some(e=>e.workId==='film-1'&&e.deleted),true);});
test('invalid legacy migration rolls back every earlier addition',t=>{const {s,repo}=setup(t);assert.throws(()=>s.importLegacy({'gongying.addedFilms.v1':JSON.stringify([{work:{id:100,title:'可迁移电影',year:2020,status:'watched',watchedDates:['2026-10-11']}},{work:{id:101,title:'无效电影',watchedDates:['bad']}}])},'puppy'));assert.equal(s.snapshot('puppy').works.length,10);assert.equal(repo.meta('legacy-imported'),undefined);});
test('book/game progress can be done independently of sessions and game finishing',t=>{const {s}=setup(t);const e=s.createEvent({kind:'game',workTitle:'一起玩的游戏',date:'2026-10-12',state:'done',participants:2},'jammy');let w=s.snapshot('jammy').works.find(w=>w.id===e.workId);assert.equal(w.status,'active');assert.equal(w.participants,2);w=s.updateWork(w.id,{version:w.version,status:'done',finished:false});assert.equal(w.status,'done');assert.equal(w.finished,false);w=s.updateWork(w.id,{version:w.version,finished:true});assert.equal(w.finished,true);});
test('undated plans persist future and unsure independently without a placeholder date',t=>{const {s}=setup(t);for(const dateIntent of ['future','unsure']){const e=s.createEvent({kind:'other',title:dateIntent,state:'plan',date:'',dateIntent},'puppy');assert.equal(e.date,'');assert.equal(e.dateIntent,dateIntent);assert.equal(s.snapshot('jammy').events.find(x=>x.id===e.id).dateIntent,dateIntent);}});
test('scheduling and unscheduling a plan preserves work, reviews, and plan state',t=>{const {s}=setup(t);const e=s.createEvent({kind:'game',workTitle:'新游戏',state:'plan',dateIntent:'future'},'puppy');s.review(e.workId,{score:8.1,note:'保留',submitted:false},'puppy');const dated=s.updateEvent(e.id,{version:e.version,date:'2027-02-13',dateIntent:'dated'});assert.equal(dated.state,'plan');assert.equal(dated.workId,e.workId);const undated=s.updateEvent(e.id,{version:dated.version,date:'',dateIntent:'unsure'});assert.equal(undated.date,'');assert.equal(s.snapshot('puppy').works.find(w=>w.id===e.workId).reviews.puppy.note,'保留');assert.throws(()=>s.updateEvent(e.id,{version:dated.version,date:'2027-02-15'}),/更新/);});
test('completed records require real dates and invalid timing rolls back new works',t=>{const {s}=setup(t),count=s.snapshot('puppy').works.length;assert.throws(()=>s.createEvent({kind:'movie',workTitle:'不应保存',state:'done',dateIntent:'unsure'},'puppy'),/具体日期/);assert.equal(s.snapshot('puppy').works.length,count);const e=s.createEvent({kind:'other',title:'事',state:'plan',dateIntent:'future'},'puppy');assert.throws(()=>s.updateEvent(e.id,{version:e.version,state:'done'}),/具体日期/);assert.throws(()=>s.updateEvent(e.id,{version:e.version,dateIntent:'wrong'}),/日期选项/);});
test('undated punishment demands can be scheduled only by their owner without spending again',t=>{const {s}=setup(t);s.grant({owner:'puppy',date:'2026-10-14'},'puppy');const d=s.demand({requestId:'undated',title:'早餐',dateIntent:'future'},'puppy'),e=s.snapshot('puppy').events.find(e=>e.demandId===d.id);assert.equal(e.date,'');assert.throws(()=>s.updateEvent(e.id,{version:e.version,date:'2026-11-01'},'jammy'),/提出要求/);const scheduled=s.updateEvent(e.id,{version:e.version,date:'2026-11-01'},'puppy');assert.equal(scheduled.state,'plan');const snap=s.snapshot('puppy');assert.equal(snap.demands[0].date,'2026-11-01');assert.equal(snap.chances[0].spent,1);assert.throws(()=>s.updateEvent(e.id,{version:scheduled.version,state:'done'},'puppy'),/权限/);});

test('episodes belong to individual viewings, can be corrected or cleared and reject invalid numbers',t=>{
 const {s}=setup(t);
 const first=s.createEvent({kind:'movie',workTitle:'测试剧',type:'剧集',episode:1,date:'2026-12-10',state:'done'},'puppy');
 const second=s.createEvent({workId:first.workId,episode:2,date:'2026-12-11',state:'done'},'jammy');
 const viewings=s.snapshot('puppy').events.filter(e=>e.workId===first.workId);
 assert.deepEqual(viewings.map(e=>e.episode),[1,2]);
 assert.throws(()=>s.updateEvent(second.id,{version:second.version,episode:1.5},'jammy'),/集数/);
 const corrected=s.updateEvent(second.id,{version:second.version,episode:'3'},'jammy');
 assert.equal(corrected.episode,3);
 assert.equal(s.updateEvent(second.id,{version:corrected.version,episode:''},'jammy').episode,null);
 assert.equal(s.snapshot('jammy').events.find(e=>e.id===first.id).episode,1);
});

test('avatars and day notes are shared but written only by the signed-in account',async t=>{
 const {repo,s}=setup(t);
 const app=createApplication({repository:repo,seed,env:{}});
 const send=(path,body,owner='puppy')=>app.handle(new Request('http://localhost/api/'+path,{
  headers:{'X-Preview-Person':owner,'Content-Type':'application/json'},method:body?'PATCH':'GET',body:body?JSON.stringify(body):undefined
 }));
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 assert.equal((await send('avatar',{person:'jammy',jpeg})).status,403);
 assert.equal((await send('avatar',{person:'puppy',jpeg:'invalid'})).status,400);
 assert.equal((await send('avatar',{person:'puppy',jpeg})).status,200);
 const image=await send('avatar/puppy',null,'jammy');
 assert.equal(image.headers.get('Content-Type'),'image/jpeg');
 assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'),jpeg);
 assert.equal(s.snapshot('jammy').avatars.puppy,1);
 const date=new Date().toISOString().slice(0,10);
 const note={person:'puppy',date,message:'今天一起看电影'};
 assert.equal((await send('day-note',note,'jammy')).status,403);
 assert.equal((await send('day-note',note)).status,200);
 assert.equal((await send('day-note',note)).status,409);
 assert.equal((await send('day-note',{...note,message:'更新',version:1})).status,200);
 assert.equal((await send('day-note',{...note,person:'jammy'},'jammy')).status,200);
 assert.equal(s.snapshot('puppy').dayNotes.length,2);
 assert.equal((await send('day-note',{...note,remove:true,version:2})).status,200);
 assert.equal(s.snapshot('puppy').dayNotes[0].person,'jammy');
 assert.throws(()=>s.saveDayNote({...note,date:'2000-01-01'},'puppy'),/今天/);
 assert.throws(()=>s.saveDayNote({...note,message:'字'.repeat(81)},'puppy'),/太长/);
});

test('book and daily photos belong to one event and are idempotent',t=>{
 const {s}=setup(t);
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 const imageId='11111111-1111-4111-8111-111111111111';
 for(const kind of ['other','book']){
  const event=s.createEvent({kind,...(kind==='other'?{title:'散步'}:{workTitle:'读书'}),date:'2026-12-12',state:'done'},'puppy');
  const image=s.uploadEventImage(event.id,{jpeg,imageId},'puppy');
  assert.deepEqual(s.uploadEventImage(event.id,{jpeg,imageId},'puppy'),image);
  assert.throws(()=>s.uploadEventImage(event.id,{jpeg,imageId},'jammy'),/冲突/);
  const saved=s.snapshot('jammy').events.find(e=>e.id===event.id);
  assert.deepEqual(saved.images,[image]);
  assert.equal(s.readEventImage(event.id,imageId).toString('base64'),jpeg);
  assert.ok(!JSON.stringify(saved).includes(jpeg));
 }
 assert.throws(()=>s.uploadEventImage('seed-7-0',{jpeg,imageId},'puppy'),/日程不存在/);
});
test('session reviews stay independent across dates, duplicate days, owners and works',t=>{
 const {s,repo}=setup(t);
 for(const kind of ['game','movie','book']){
  const w=s.createWork({kind,title:'session '+kind},'puppy');
  const add=date=>s.createEvent({workId:w.id,date,state:'done'},'puppy');
  const a=add('2026-12-06'),b=add('2026-12-12'),c=add('2026-12-12');
  const read=id=>s.snapshot('puppy').events.find(e=>e.id===id).reviews;
  repo.put('reviews',w.id+':puppy',{person:'puppy',workId:w.id,score:10,note:'old',submitted:true});
  repo.listReviewsWithTime=()=>repo.list('reviews').map(r=>({...r,writtenAt:Date.parse('2026-12-05T16:02:00Z')}));
  assert.equal(read(a.id).puppy.note,'old');
  assert.equal(read(b.id).puppy.score,null);
  const payload={eventId:b.id,score:7,note:'new',submitted:true};
  s.review(w.id,payload,'puppy');
  assert.equal(read(b.id).puppy.note,'new');
  assert.equal(read(c.id).puppy.score,null);
  assert.throws(()=>s.review(w.id,payload,'puppy'));
  assert.throws(()=>s.review(w.id,{...payload,eventId:'seed-7-0'},'jammy'));
  s.review(w.id,{...payload,eventId:a.id,score:0},'puppy');
  assert.equal(read(a.id).puppy.score,0);
  const work=repo.get('works',w.id);
  repo.put('works',w.id,{...work,reveal:true},work.version);
  s.review(w.id,{...payload,eventId:c.id},'jammy');
  assert.equal(read(c.id).jammy.note,undefined);
  s.review(w.id,payload,'jammy');
  assert.equal(read(b.id).jammy.note,'new');
  assert.equal(read(c.id).jammy.hidden,true);
 }
});
test('new session and personal note roll back together on a review write error',t=>{
 const {repo,s}=setup(t);
 const put=repo.put.bind(repo);
 repo.put=(bucket,...args)=>{
  if(bucket==='eventReviews')throw Error('write failed');
  return put(bucket,...args);
 };
 const input={kind:'book',workTitle:'rollback',state:'done',date:'2026-12-14',reviewNote:'session note'};
 assert.throws(()=>s.createEvent(input,'jammy'),/write failed/);
 assert.ok(!repo.list('events').some(e=>e.title===input.workTitle));
 assert.ok(!repo.list('works').some(w=>w.title===input.workTitle));
 repo.put=put;
 const saved=s.createEvent(input,'jammy');
 const reviews=s.snapshot('jammy').events.find(e=>e.id===saved.id).reviews;
 assert.equal(reviews.jammy.note,input.reviewNote);
 assert.equal(reviews.puppy.note,'');
});
test('confirmation ratings allow score only, zero and decimals for the current session',t=>{
 const {s}=setup(t);
 for(const [kind,score] of [['movie','8.5'],['book','0'],['game','10']]){
  const input={kind,workTitle:'score '+kind,date:'2026-12-15',state:'done',reviewScore:score};
  const event=s.createEvent(input,'puppy');
  const reviews=s.snapshot('puppy').events.find(e=>e.id===event.id).reviews;
  assert.equal(reviews.puppy.score,Number(score));
  assert.equal(reviews.jammy.score,null);
  assert.throws(()=>s.createEvent({...input,reviewScore:'10.1'},'puppy'),/评分/);
 }
});
test('two written reviews reveal together even with older unset submission flags',t=>{
 const {s}=setup(t);
 const w=s.createWork({kind:'movie',title:'两人评价'},'puppy');
 s.updateWork(w.id,{version:w.version,reveal:true});
 const partner=()=>s.snapshot('puppy').works.find(item=>item.id===w.id).reviews.jammy;
 s.review(w.id,{score:8,note:'旧感想',submitted:false},'jammy');
 assert.equal(partner().hidden,true);
 s.review(w.id,{score:null,note:'新感想',submitted:true},'puppy');
 assert.equal(partner().note,'旧感想');
 assert.equal(partner().score,8);
});
test('a single viewing or reading reveals text across entry points without borrowing from another date',t=>{
 const {s}=setup(t);
 for(const kind of ['movie','book']){
  const event=s.createEvent({kind,workTitle:'跨入口'+kind,date:'2026-12-20',state:'done',reviewNote:'无评分感想'},'jammy');
  const work=()=>s.snapshot('puppy').works.find(w=>w.id===event.workId);
  s.updateWork(event.workId,{version:work().version,reveal:true});
  assert.equal(work().reviews.jammy.hidden,true);
  s.review(event.workId,{score:null,note:'作品页感想'},'puppy');
  assert.equal(work().reviews.jammy.note,'无评分感想');
  assert.equal(work().reviews.jammy.reviewTarget,event.id);
  const read=id=>s.snapshot('jammy').events.find(e=>e.id===id).reviews.puppy;
  assert.equal(read(event.id).note,'作品页感想');
  assert.equal(read(event.id).reviewTarget,'work');
  const next=s.createEvent({workId:event.workId,date:'2026-12-21',state:'done'},'puppy');
  assert.equal(read(next.id).note,undefined);
 }
});
test('cover changes keep all photos, validate ownership and reject stale choices',t=>{
 const {s}=setup(t);
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 const id='film-1';
 const original=s.snapshot('puppy').works.find(w=>w.id===id);
 const first=s.uploadPoster(id,{version:original.version,jpeg},'puppy');
 const second=s.uploadPoster(id,{version:first.version,jpeg},'puppy');
 const pick={kind:'poster',id,imageId:first.posters.puppy.url,version:second.version};
 const shared=s.setCover(pick,'jammy');
 assert.equal(shared.sharedCovers.default,pick.imageId);
 assert.equal(shared.posters.puppy.url,second.posters.puppy.url);
 assert.throws(()=>s.updateWork(id,{version:shared.version,removePosterUrl:pick.imageId},'jammy'),/海报不存在/);
 assert.throws(()=>s.setCover({...pick,version:shared.version,imageId:'missing'},'jammy'),/海报不存在/);
 const saved=s.setCover({...pick,version:shared.version},'puppy');
 assert.equal(saved.posters.puppy.url,pick.imageId);
 assert.equal(saved.posterHistory.puppy[0].url,second.posters.puppy.url);
 assert.throws(()=>s.setCover(pick,'puppy'),/更新/);
 const photos=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
 for(const kind of ['game','other','book']){
  const event=s.createEvent({kind,...(kind==='other'?{title:'散步'}:{workTitle:'封面'}),state:'done',date:'2026-12-05'},'puppy');
  const game=kind==='game';
  for(const imageId of photos){
   if(game)s.uploadGameImage(event.workId,{imageId,jpeg,eventId:event.id},'puppy');
   else s.uploadEventImage(event.id,{imageId,jpeg},'puppy');
  }
  const read=()=>game?s.snapshot('jammy').works.find(w=>w.id===event.workId):s.snapshot('jammy').events.find(e=>e.id===event.id);
  const record=read();
  s.setCover({kind:game?'game':'event',id:record.id,imageId:photos[1],version:record.version},'puppy');
  assert.deepEqual(read()[game?'gameImages':'images'].map(i=>i.id),[photos[1],photos[0]]);
 }
});

test('legacy poster ties have one stable read-only default and retain both sets of files',t=>{
 const {s,repo}=setup(t),id='film-1',work=repo.get('works',id);
 const posters={puppy:{url:'a'},jammy:{url:'b'}};
 const episodePosters={puppy:{6:'a'},jammy:{6:'b',7:'b'}};
 const old=repo.put('works',id,{...work,posters,episodePosters},work.version);
 for(const viewer of ['puppy','jammy']){
  const item=s.snapshot(viewer).works.find(w=>w.id===id);
  assert.deepEqual(item.sharedCovers,{default:'a',6:'a',7:'b'});
  assert.deepEqual(item.posters,posters);
 }
 assert.deepEqual(repo.get('works',id),old);
});
