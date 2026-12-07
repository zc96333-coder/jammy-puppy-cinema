'use strict';
// OTS repository 适配器测试：OTS_FAKE=1 内存假表（与 Tablestore 相同的条件写/部分成功语义），
// 覆盖与 backend/service.test.cjs 相同的核心业务流 + 适配器特有的版本冲突/事务回滚/插入顺序。
const test=require('node:test');
const assert=require('node:assert');
const {createOtsRepository}=require('./ots-repository.cjs');
const {createApplication}=require('./application.cjs');
const seed=require('../data/film-records-snapshot.json');
const ENV={CINEMA_IDENTITY_LOGIN:'1'};
function boot(){
 const repo=createOtsRepository({OTS_FAKE:'1'});
 const app=createApplication({repository:repo,seed,env:{...ENV}});
 const request=(path,method='GET',body,headers={})=>new Request('http://localhost'+path,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {repo,app,request};
}

test('local poster upload stays with its account, serves binary data and honors the work revision',async t=>{
 const {app,request,repo}=boot();
 t.after(()=>repo.close());
 const login=await app.handle(request('/api/login','POST',{person:'puppy'}));
 const headers={Cookie:login.headers.get('set-cookie').split(';')[0]};
 const work=app.service.snapshot('puppy').works[0];
 const route='/api/posters/local/'+work.id;
 const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,0,2,0xff,0xd9]);
 const payload={version:work.version,jpeg:jpeg.toString('base64')};
 assert.equal((await app.handle(request(route,'POST',{...payload,jpeg:'aGVsbG8='},headers))).status,400);
 const uploaded=await app.handle(request(route,'POST',payload,headers));
 assert.equal(uploaded.status,201);
 const poster=app.service.snapshot('jammy').works.find(row=>row.id===work.id).posters;
 assert.ok(poster.puppy.url.startsWith(route+'/puppy/'));
 assert.equal(poster.jammy,undefined);
 assert.equal(poster.puppy.jpeg,undefined);
 assert.equal((await app.handle(request(poster.puppy.url))).status,401);
 const image=await app.handle(request(poster.puppy.url,'GET',null,headers));
 assert.equal(image.headers.get('content-type'),'image/jpeg');
 assert.deepEqual(Buffer.from(await image.arrayBuffer()),jpeg);
 assert.equal((await app.handle(request(route,'POST',payload,headers))).status,409);
 app.service.updateWork(work.id,{version:work.version+1,poster:null},'puppy');
 assert.equal((await app.handle(request(poster.puppy.url,'GET',null,headers))).status,404);
 assert.equal(repo.list('posterUploads').length,0);
});

test('ots repo: 版本冲突与不存在语义同 SQLite 版',t=>{
 const repo=createOtsRepository({OTS_FAKE:'1'});
 const a=repo.put('works','w1',{title:'甲'});
 assert.equal(a.version,1);
 assert.deepEqual(repo.get('works','w1'),{id:'w1',title:'甲',version:1});
 assert.throws(()=>repo.put('works','w1',{title:'乙'},99),/记录已在其他页面更新/);
 assert.throws(()=>repo.put('works','nope',{title:'x'},1),/记录不存在/);
 const b=repo.put('works','w1',{title:'乙'},1);
 assert.equal(b.version,2);
 repo.put('works','w0',{title:'先'});
 assert.deepEqual(repo.list('works').map(r=>r.id),['w1','w0']);
 repo.remove('works','w1');
 assert.equal(repo.get('works','w1'),null);
 repo.meta('k','1');
 assert.equal(repo.meta('k'),'1');
 repo.close();
});

test('ots repo: 事务回滚新建行，保留已有修改前原值',t=>{
 const repo=createOtsRepository({OTS_FAKE:'1'});
 repo.put('works','w1',{title:'甲'});
 assert.throws(()=>repo.transaction(()=>{
  repo.put('works','w2',{title:'乙'});
  repo.put('works','w1',{title:'甲改'},1);
  throw new Error('boom');
 }));
 assert.equal(repo.get('works','w2'),null);
 assert.equal(repo.get('works','w1').title,'甲');
 repo.close();
});

test('ots repo: 事务内读到自己刚写的行（importLegacy 依赖）',t=>{
 const repo=createOtsRepository({OTS_FAKE:'1'});
 const out=repo.transaction(()=>{
  const created=repo.put('works','w9',{title:'新'});
  const again=repo.put('works','w9',{title:'新改'},created.version);
  assert.equal(repo.list('works').length,1);
  return again;
 });
 assert.equal(out.version,2);
 assert.equal(repo.get('works','w9').title,'新改');
 repo.close();
});

test('ots repo: meta 事务内多 key 与回滚',t=>{
 const repo=createOtsRepository({OTS_FAKE:'1'});
 repo.meta('a','1');
 assert.throws(()=>repo.transaction(()=>{repo.meta('b','2');repo.meta('a','9');throw new Error('x');}));
 assert.equal(repo.meta('a'),'1');
 assert.equal(repo.meta('b'),null);
 repo.transaction(()=>{repo.meta('b','2');});
 assert.equal(repo.meta('b'),'2');
 repo.close();
});

test('ots 应用: 种子/登录/状态/创建/版本冲突',async t=>{
 const {app,request,repo}=boot();
 const login=await app.handle(request('/api/login','POST',{person:'puppy'}));
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const state=await app.handle(request('/api/state','GET',null,{Cookie:cookie}));
 assert.equal(state.status,200);
 const body=JSON.parse(await state.text());
 assert.equal(body.works.length,10);
 assert.equal(body.events.length,12);
 const created=await app.handle(request('/api/works','POST',{kind:'book',title:'测试之书',year:2020},{Cookie:cookie,'Content-Type':'application/json'}));
 assert.equal(created.status,201);
 const rec=JSON.parse(await created.text());
 assert.equal(rec.version,1);
 const stale=await app.handle(request('/api/works/'+rec.id,'PATCH',{title:'旧版本',version:0},{Cookie:cookie,'Content-Type':'application/json'}));
 assert.equal(stale.status,409);
 const ok=await app.handle(request('/api/works/'+rec.id,'PATCH',{title:'新标题',version:1},{Cookie:cookie,'Content-Type':'application/json'}));
 assert.equal(ok.status,200);
 assert.equal(JSON.parse(await ok.text()).title,'新标题');
 repo.close();
});

test('ots 应用: 机会→要求→完成 事务链',async t=>{
 const {app,request,repo}=boot();
 const login=await app.handle(request('/api/login','POST',{person:'puppy'}));
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const jammy=await app.handle(request('/api/login','POST',{person:'jammy'}));
 const jcookie=jammy.headers.get('set-cookie').split(';')[0];
 const grant=await app.handle(request('/api/chances','POST',{owner:'puppy',count:2,date:'2026-12-05',reason:'测试'},{Cookie:cookie,'Content-Type':'application/json'}));
 assert.equal(grant.status,201);
 const noChance=await app.handle(request('/api/demands','POST',{requestId:'x-1',title:'不可能的要求',date:'2026-12-10'},{Cookie:jcookie,'Content-Type':'application/json'}));
 assert.equal(noChance.status,400);
 const demand=await app.handle(request('/api/demands','POST',{requestId:'d-1',title:'洗碗',date:'2026-12-10'},{Cookie:cookie,'Content-Type':'application/json'}));
 assert.equal(demand.status,201);
 const d=JSON.parse(await demand.text());
 const denied=await app.handle(request('/api/demands/'+d.id,'PATCH',{version:1},{Cookie:jcookie,'Content-Type':'application/json'}));
 assert.equal(denied.status,403);
 const jpeg=Buffer.from([255,216,255,224,255,217]).toString('base64');
 const imageId='11111111-1111-4111-8111-111111111111',evidence='/api/demands/'+d.id+'/evidence';
 const uploaded=await app.handle(request(evidence,'POST',{images:[{imageId,jpeg}]},{Cookie:jcookie,'Content-Type':'application/json'}));
 assert.equal(uploaded.status,201);
 const submission=await uploaded.json();
 assert.equal((await app.handle(request(evidence+'/'+imageId,'GET'))).status,401);
 const image=await app.handle(request(evidence+'/'+imageId,'GET',null,{Cookie:cookie}));
 assert.equal(image.headers.get('content-type'),'image/jpeg');
 assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'),jpeg);
 const done=await app.handle(request('/api/demands/'+d.id,'PATCH',{version:submission.version},{Cookie:cookie,'Content-Type':'application/json'}));
 assert.equal(done.status,200);
 assert.equal(JSON.parse(await done.text()).state,'done');
 repo.close();
});

test('ots 应用: 旧数据迁移回滚（invalid legacy）',t=>{
 const {app,repo}=boot();
 assert.throws(()=>app.service.importLegacy({'gongying.addedFilms.v1':JSON.stringify([{work:{id:100,title:'可迁移电影',year:2020,status:'watched',watchedDates:['2026-10-11']}},{work:{id:101,title:'无效电影',watchedDates:['bad']}}])},'puppy'));
 assert.equal(app.service.snapshot('puppy').works.length,10);
 assert.equal(repo.meta('legacy-imported'),null);
 repo.close();
});
