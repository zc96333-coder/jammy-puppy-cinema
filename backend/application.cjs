const {randomBytes,scryptSync,timingSafeEqual,createHash}=require('node:crypto');
const {createService}=require('./service.cjs');
const people=['puppy','jammy'];
const appearances=['original','pixel','paper','clay','midnight','riso'];
const digest=v=>createHash('sha256').update(v).digest('hex');
function createApplication({repository,seed,env=process.env,metadata={}}){
 const identityLogin=env.CINEMA_IDENTITY_LOGIN==='1';
 const passwordsConfigured=!!(env.PUPPY_PASSWORD&&env.JAMMY_PASSWORD);
 const configured=passwordsConfigured||identityLogin,production=env.NODE_ENV==='production';
 if(!!env.PUPPY_PASSWORD!==!!env.JAMMY_PASSWORD)throw Error('Configure both fixed-account passwords, not just one.');
 if(identityLogin&&passwordsConfigured)throw Error('Choose either identity login or fixed-account passwords.');
 if(passwordsConfigured&&env.PUPPY_PASSWORD===env.JAMMY_PASSWORD)throw Error('The two fixed accounts need different passwords.');
 if(production&&!configured)throw Error('Production requires PUPPY_PASSWORD and JAMMY_PASSWORD.');
 if(production&&!/^https:\/\//.test(env.PUBLIC_ORIGIN||''))throw Error('Production requires HTTPS PUBLIC_ORIGIN.');
 function verify(password,a){const actual=scryptSync(password,a.salt,32),expected=Buffer.from(a.hash,'hex');return actual.length===expected.length&&timingSafeEqual(actual,expected);}
 const service=createService(repository);service.seed(seed);
 function appearanceFor(person){
  const value=person&&repository.meta('appearance:'+person);
  return appearances.includes(value)?{appearance:value}:{};
 }
 if(passwordsConfigured)for(const p of people){const password=env[p.toUpperCase()+'_PASSWORD'];if(password.length<12||password.length>200)throw Error('Account passwords must contain 12–200 characters.');let account=repository.get('accounts',p);if(!account||!verify(password,account)){const salt=randomBytes(16).toString('hex');repository.put('accounts',p,{salt,hash:scryptSync(password,salt,32).toString('hex')});for(const session of repository.list('sessions'))repository.remove('sessions',session.id);}}
 const additionalOrigins=String(env.ALLOWED_ORIGINS||'').split(',').map(origin=>origin.trim()).filter(Boolean);
 const cookieSecure=origin=>production&&!(identityLogin&&additionalOrigins.includes(origin)&&origin.startsWith('http://'));
 const loginAttempts=new Map(),requests=new Map();
 function json(body,status=200,headers={}){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});}
 function identity(req){if(!configured){const p=req.headers.get('x-preview-person')||'puppy';return people.includes(p)?p:null;}const token=(req.headers.get('cookie')||'').match(/(?:^|;\s*)cinema_session=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)return null;const s=repository.get('sessions',digest(token));if(!s||s.expires<Date.now())return null;return s.person;}
 function rate(map,key,limit,ms){const now=Date.now();let entry=map.get(key);if(!entry||entry.until<now){entry={count:0,until:now+ms};map.set(key,entry);}if(++entry.count>limit)return false;if(map.size>2000)for(const [k,v]of map)if(v.until<now)map.delete(k);return true;}
 async function handle(req,client='local'){
  const u=new URL(req.url),person=identity(req),method=req.method;
  try{
   if(!rate(requests,client,200,60000))return json({error:'请求过快，请稍后重试。'},429);
   if(!['GET','POST','PATCH'].includes(method))return json({error:'不支持的方法。'},405);
   const origin=req.headers.get('origin');
   if(method!=='GET'){const allowed=new Set([env.PUBLIC_ORIGIN||u.origin,...additionalOrigins]);if((origin&&!allowed.has(origin))||production&&!origin||req.headers.get('sec-fetch-site')==='cross-site')return json({error:'拒绝跨站写入请求。'},403);if(!(req.headers.get('content-type')||'').startsWith('application/json'))return json({error:'需要 JSON 请求。'},415);}
   let b={};if(method!=='GET'){const content=await req.text();if(content.length>512000)return json({error:'请求太大。'},413);try{b=JSON.parse(content);}catch{return json({error:'JSON 格式无效。'},400);}if(!b||typeof b!=='object'||Array.isArray(b))return json({error:'请求格式无效。'},400);}
   if(u.pathname==='/api/session'&&method==='GET')return json({person,preview:!configured,...(identityLogin?{identityLogin:true}:{}),...appearanceFor(person)});
   if(u.pathname==='/api/login'&&method==='POST'){
    if(!configured)return json({error:'本地预览未设置密码；正式部署必须配置两个密码。'},400);
    if(!rate(loginAttempts,client,identityLogin?20:5,15*60000))return json({error:'尝试过多，请 15 分钟后重试。'},429);
    if(!people.includes(b.person)||(!identityLogin&&(typeof b.password!=='string'||b.password.length>200||!verify(b.password,repository.get('accounts',b.person)))))return json({error:'账号或密码错误。'},401);
    const appearance=appearanceFor(b.person),token=randomBytes(32).toString('hex');repository.put('sessions',digest(token),{person:b.person,expires:Date.now()+30*86400000});return json({person:b.person,...appearance},200,{'Set-Cookie':`cinema_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${cookieSecure(origin)?'; Secure':''}`});
   }
   if(u.pathname==='/api/logout'&&method==='POST'){const token=(req.headers.get('cookie')||'').match(/cinema_session=([a-f0-9]{64})/)?.[1];if(token)repository.remove('sessions',digest(token));return json({ok:true},200,{'Set-Cookie':'cinema_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+(cookieSecure(origin)?'; Secure':'')});}
   if(!person)return json({error:'请先登录。'},401);
   if(method==='PATCH'&&['/api/avatar','/api/day-note'].includes(u.pathname)){
    if(b.person!==person)return json({error:'当前账号已切换。'},403);
    return json(u.pathname==='/api/avatar'?service.setAvatar(b,person):service.saveDayNote(b,person));
   }
   const avatar=u.pathname.match(/^\/api\/avatar\/(puppy|jammy)$/);
   if(avatar&&method==='GET')return new Response(service.readAvatar(avatar[1]),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
   if(u.pathname==='/api/preferences/appearance'&&method==='PATCH'){
    if(b.person!==person)return json({error:'当前账号已切换。'},403);
    if(!appearances.includes(b.appearance))return json({error:'外观选项无效。'},400);
    repository.meta('appearance:'+person,b.appearance);
    return json({appearance:b.appearance});
   }
   if(method==='PATCH'&&u.pathname==='/api/cover')return json(service.setCover(b,person));
   const upload=u.pathname.match(/^\/api\/posters\/local\/([^/]+)$/);
   if(upload&&method==='POST')return json(service.uploadPoster(decodeURIComponent(upload[1]),b,person),201);
   const image=u.pathname.match(/^\/api\/posters\/local\/([^/]+)\/(puppy|jammy)\/([a-f0-9-]+)$/);
   if(image&&method==='GET')return new Response(service.readPoster(decodeURIComponent(image[1]),image[2],image[3]),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
   const eventImages=u.pathname.match(/^\/api\/events\/([^/]+)\/images(?:\/([a-f0-9-]+))?$/);
   if(eventImages){
    const id=decodeURIComponent(eventImages[1]),imageId=eventImages[2];
    if(method==='DELETE'&&imageId)return json(service.removeRecordImage('events',id,imageId,person));
    if(method==='POST'&&!imageId)return json(service.uploadEventImage(id,b,person),201);
    if(method==='GET'&&imageId)return new Response(service.readEventImage(id,imageId),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
   }
   const gameImages=u.pathname.match(/^\/api\/games\/([^/]+)\/images(?:\/([a-f0-9-]+))?$/);
   if(gameImages){
    const id=decodeURIComponent(gameImages[1]),imageId=gameImages[2];
    if(method==='DELETE'&&imageId)return json(service.removeRecordImage('games',id,imageId,person));
    if(method==='POST'&&!imageId)return json(service.uploadGameImage(id,b,person),201);
    if(method==='GET'&&imageId)return new Response(service.readGameImage(id,imageId),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
   }
   const evidence=u.pathname.match(/^\/api\/demands\/([^/]+)\/evidence(?:\/([a-f0-9-]+))?$/);
   if(evidence){
    const id=decodeURIComponent(evidence[1]),imageId=evidence[2];
    if(method==='DELETE'&&imageId)return json(service.removeEvidence(id,imageId,person));
    if(method==='POST'&&!imageId)return json(service.uploadEvidence(id,b,person),201);
    if(method==='GET'&&imageId)return new Response(service.readEvidence(id,imageId),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
   }
   if(u.pathname==='/api/state'&&method==='GET')return json(service.snapshot(person));
   if(u.pathname==='/api/export'&&method==='GET')return json({format:'shared-life-backup',version:1,exportedAt:new Date().toISOString(),...service.snapshot(person)});
   if(u.pathname==='/api/import-legacy'&&method==='POST')return json(service.importLegacy(b.storage||{},person));
   if(u.pathname==='/api/works'&&method==='POST')return json(repository.transaction(()=>service.createWork(b,person)),201);
   if(u.pathname==='/api/works/batch'&&method==='POST')return json(service.batchWorks(b));
   if(u.pathname==='/api/events'&&method==='POST')return json(service.createEvent(b,person),201);
   if(u.pathname==='/api/chances'&&method==='POST')return json(service.grant(b,person),201);
   if(u.pathname==='/api/demands'&&method==='POST')return json(service.demand(b,person),201);
   const redo=u.pathname.match(/^\/api\/demands\/([^/]+)\/redo$/);
   if(redo&&method==='PATCH')return json(service.returnDemandEvidence(decodeURIComponent(redo[1]),b,person));
   const route=u.pathname.match(/^\/api\/(works|events|reviews|demands)\/([^/]+)$/);
   if(route&&method==='PATCH'){const id=decodeURIComponent(route[2]);return json(route[1]==='works'?service.updateWork(id,b,person):route[1]==='events'?service.updateEvent(id,b,person):route[1]==='reviews'?service.review(id,b,person):service.completeDemand(id,b,person));}
   if(method==='GET'&&u.pathname==='/api/douban/catalog')return json({...metadata.snapshots,_unlinked:metadata.byTitle});
   if(method==='GET'&&u.pathname==='/api/douban/search'){const r=await metadata.searchSubjects(u.searchParams.get('q')||'');return json(r.body,r.status);}
   if(method==='GET'&&u.pathname==='/api/douban'){const r=await metadata.lookupSubject(u.searchParams.get('id')||'');return json(r.body,r.status);}
   if(method==='GET'&&u.pathname==='/api/metadata/search'){const r=await metadata.searchMetadata(u.searchParams.get('q')||'');return json(r.body,r.status);}
   if(method==='GET'&&u.pathname==='/api/posters/search'){const r=await metadata.searchPosters(u.searchParams.get('q')||'');return json(r.body,r.status);}
   return json({error:'接口不存在。'},404);
  }catch(error){return json({error:error.status?error.message:'服务暂时不可用，数据未保存。'},error.status||500);}
 }
 return {handle,service,configured,preview:!configured};
}
module.exports={createApplication};
