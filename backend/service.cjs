const {randomUUID,createHash}=require('node:crypto');
const {normalizeFilmFormat}=require('../frontend/film-metadata.js');
const people=['puppy','jammy'],kinds=['movie','book','game','other'];
function fail(message,status=400){throw Object.assign(Error(message),{status});}
function text(value,max=200,required=false){if(typeof value!=='string')value='';value=value.trim();if(value.length>max)fail('输入太长。');if(required&&!value)fail('请填写名称。');return value;}
function date(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||'')||!Number.isFinite(Date.parse(value))||new Date(value+'T12:00:00Z').toISOString().slice(0,10)!==value)fail('请选择有效日期。');return value;}
function eventTiming(input,state){const intent=input.dateIntent??(input.date?'dated':'unsure');if(!['dated','future','unsure'].includes(intent))fail('日期选项无效。');if(intent!=='dated'){if(state==='done')fail('做过的记录需要具体日期。');return {date:'',dateIntent:intent};}return {date:date(input.date),dateIntent:'dated'};}
function participants(value){if(!Number.isInteger(value)||value<1||value>3)fail('至少选择一位参与人。');return value;}
function member(value){if(!people.includes(value))fail('账号只能是 puppy 或 jammy。');return value;}
function revision(value){if(!Number.isInteger(value)||value<1)fail('缺少记录版本，请刷新重试。',409);return value;}
function episodeNumber(value,kind){
 if(value==null||value==='')return null;
 if(kind!=='movie'||!/^\d{1,4}$/.test(String(value))||!['string','number'].includes(typeof value)||Number(value)<1)fail('集数需为 1 到 9999 的整数。');
 return Number(value);
}
function jpegBytes(jpeg){
 if(typeof jpeg!=='string'||jpeg.length>131072||!/^[A-Za-z0-9+/]+={0,2}$/.test(jpeg))fail('请选择有效的图片。');
 const bytes=Buffer.from(jpeg,'base64');
 if(bytes.length<4||bytes.toString('base64')!==jpeg||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)fail('图片必须为有效的 JPEG。');
 return bytes;
}
function poster(value){
 if(value===null)return null;if(!value||typeof value!=='object'||Array.isArray(value))fail('海报格式无效。');
 let image,source;try{image=new URL(value.url);source=new URL(value.sourceUrl);}catch{fail('海报地址无效。');}
 if(image.protocol!=='https:'||!(image.hostname==='upload.wikimedia.org'||image.hostname==='media.themoviedb.org'||image.hostname==='image.tmdb.org'||/^img\d{0,2}\.doubanio\.com$/.test(image.hostname))||!/\.(jpg|jpeg|png|webp)$/i.test(image.pathname)||image.username||image.password||image.port||image.href.length>2000)fail('海报图片来源无效。');
 if(source.protocol!=='https:'||!['www.themoviedb.org','zh.wikipedia.org','en.wikipedia.org','commons.wikimedia.org','movie.douban.com'].includes(source.hostname)||source.username||source.password||source.port||source.href.length>2000)fail('海报资料来源无效。');
 return {url:image.href,sourceUrl:source.href,label:text(value.label,200),source:text(value.source,100)};
}
function createService(repo){
 function work(id){const w=repo.get('works',id);if(!w)fail('作品不存在。',404);return w;}
 function posterView(id,owner,value){return value?.uploadId?{url:'/api/posters/local/'+encodeURIComponent(id)+'/'+owner+'/'+value.uploadId,source:'本地上传'}:value;}
 function preservePoster(w,person){
  const history=w.posterHistory||{},current=w.posters?.[person];
  return current?{...history,[person]:[...(history[person]||[]),current]}:history;
 }
 function episodeSelection(w,owner,episode,url){
  const map=w.episodePosters||{};
  return {...map,[owner]:{...map[owner],[episode]:url}};
 }
 // Old records have no selection timestamp. Resolve ties once, without moving files
 // between owners. A shared choice is just a reference into the existing gallery.
 function sharedCovers(w){
  const choices=w.sharedCovers||{...w.episodePosters?.jammy,...w.episodePosters?.puppy};
  const available=new Set();
  for(const owner of people){
   for(const p of [...(w.posterHistory?.[owner]||[]),w.posters?.[owner]]){
    if(p)available.add(posterView(w.id,owner,p).url);
   }
  }
  const covers=Object.fromEntries(Object.entries(choices).filter(([,url])=>available.has(url)));
  if(!covers.default&&available.size){
   const owner=people.find(p=>w.posters?.[p]);
   covers.default=owner?posterView(w.id,owner,w.posters[owner]).url:available.values().next().value;
  }
  return covers;
 }
 function addPoster(w,owner,value,episode){
  const covers=sharedCovers(w);
  if(!value){
   const next={...w,posters:{...w.posters,[owner]:null},sharedCovers:covers};
   next.sharedCovers=sharedCovers(next);
   return next;
  }
  const url=posterView(w.id,owner,value).url;
  if(!episode)return {...w,posterHistory:preservePoster(w,owner),posters:{...w.posters,[owner]:value},sharedCovers:{...covers,default:url}};
  // Keep the series default stable when adding art for a single episode.
  const next=w.posters?.[owner]
   ?{...w,posterHistory:{...w.posterHistory,[owner]:[...(w.posterHistory?.[owner]||[]),value]}}
   :{...w,posters:{...w.posters,[owner]:value}};
  next.episodePosters=episodeSelection(w,owner,episode,url);
  next.sharedCovers={...covers,default:covers.default||url,[episode]:url};
  return next;
 }
 function publicWork(w){
  if(w.kind==='movie')w={...w,sharedCovers:sharedCovers(w),type:normalizeFilmFormat(w.type),status:w.status==='active'?'want':w.status};
  if(w.kind==='game')return {...w,gameImages:(w.gameImages||[]).map(image=>gameImageView(w.id,image))};
  if(w.posterHistory)w={...w,posterHistory:Object.fromEntries(Object.entries(w.posterHistory).map(([owner,list])=>[owner,list.map(item=>posterView(w.id,owner,item))]))};
  if(!Object.values(w.posters||{}).some(value=>value?.uploadId))return w;
  const posters=Object.fromEntries(Object.entries(w.posters).map(([person,value])=>[person,value?.uploadId?
   {url:'/api/posters/local/'+encodeURIComponent(w.id)+'/'+person+'/'+value.uploadId,source:'本地上传'}:value]));
  return {...w,posters};
 }
 function uploadPoster(id,input,person){
  member(person);
  const w=work(id);
  revision(input.version);
  if(w.kind!=='movie'||w.deleted)fail('请选择有效的电影。');
  if(w.version!==input.version)fail('记录已更新，请刷新后重试。',409);
  const episode=episodeNumber(input.episode,w.kind);
  const jpeg=input.jpeg;
  jpegBytes(jpeg);
  const uploadId=randomUUID();
  repo.put('posterUploads',uploadId,{jpeg});
  let updated;
  try{updated=repo.put('works',id,addPoster(w,person,{uploadId},episode),input.version);}
  catch(error){
   // A remote write can succeed before its response is lost.
   try{const live=repo.get('works',id);if(live?.posters?.[person]?.uploadId!==uploadId&&!live?.posterHistory?.[person]?.some(p=>p.uploadId===uploadId))repo.remove('posterUploads',uploadId);}catch{}
   throw error;
  }
  return publicWork(updated);
 }
 function discardPoster(value){
  if(value?.uploadId)try{repo.remove('posterUploads',value.uploadId);}catch{}
 }
 function readPoster(id,person,uploadId){
  member(person);
  const w=work(id);
  const current=w.posters?.[person];
  const upload=!w.deleted&&(current?.uploadId===uploadId||w.posterHistory?.[person]?.some(item=>item.uploadId===uploadId))&&repo.get('posterUploads',uploadId);
  if(!upload)fail('海报不存在。',404);
  return Buffer.from(upload.jpeg,'base64');
 }
 function uploadDay(ms){return new Date(ms+8*3600000).toISOString().slice(0,10);}
 function gameImageView(id,image){
  // Legacy files are immutable. Read only their original write time, never the game's update time.
  if(!image.eventId&&!image.uploadDate&&repo.gameImageTimestamp){
   try{
    const stamp=repo.gameImageTimestamp(gameImageKey(id,image));
    if(stamp)image={...image,uploadDate:uploadDay(stamp)};
   }catch{ /* Missing metadata must not prevent opening the gallery. */ }
  }
  return {...image,url:'/api/games/'+encodeURIComponent(id)+'/images/'+image.id};
 }
 function gameImageKey(id,image){return id+':'+image.owner+':'+image.id;}
 function photoEvent(id){
  const event=repo.get('events',id);
  if(!event||event.deleted||!['book','other'].includes(event.kind)||event.workId&&work(event.workId).deleted)fail('日程不存在。',404);
  return event;
 }
 function uploadEventImage(id,input,person){
  member(person);
  const event=photoEvent(id),images=event.images||[],imageId=input.imageId;
  if(typeof imageId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(imageId))fail('图片标识无效。');
  const existing=images.find(i=>i.id===imageId);
  if(existing&&existing.owner!==person)fail('图片冲突，请重试。',409);
  if(!existing&&images.length>=30)fail('每条日程最多保存 30 张图片。');
  jpegBytes(input.jpeg);
  const key=gameImageKey(id,{owner:person,id:imageId}),file=repo.get('eventImageFiles',key);
  if(file&&file.jpeg!==input.jpeg)fail('图片冲突，请重试。',409);
  if(existing)return existing;
  const image={id:imageId,owner:person,url:'/api/events/'+encodeURIComponent(id)+'/images/'+imageId};
  if(!file)repo.put('eventImageFiles',key,{jpeg:input.jpeg});
  repo.put('events',id,{...event,images:[...images,image]},event.version);
  return image;
 }
 function readEventImage(id,imageId){
  const image=photoEvent(id).images?.find(i=>i.id===imageId);
  const file=image&&repo.get('eventImageFiles',gameImageKey(id,image));
  if(!file)fail('图片不存在。',404);
  return Buffer.from(file.jpeg,'base64');
 }
 function uploadGameImage(id,input,person){
  member(person);
  const w=work(id);
  if(w.kind!=='game'||w.deleted)fail('请选择有效的游戏。',404);
  if(typeof input.imageId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(input.imageId))fail('图片标识无效。');
  const images=w.gameImages||[],existing=images.find(image=>image.id===input.imageId);
  if(existing){
   if(existing.owner!==person||existing.eventId!==(input.eventId||undefined))fail('图片冲突，请重试。',409);
   return gameImageView(id,existing);
  }
  if(images.length>=30)fail('每个游戏最多保存 30 张图片。');
  jpegBytes(input.jpeg);
  const event=input.eventId?repo.get('events',input.eventId):null;
  if(input.eventId&&(!event||event.deleted||event.kind!=='game'||event.workId!==id))fail('游戏记录不存在。',404);
  const image={id:input.imageId,owner:person,...(event?{eventId:event.id}:{uploadDate:uploadDay(Date.now())})},key=gameImageKey(id,image);
  const file=repo.get('gameImageFiles',key);
  if(file&&file.jpeg!==input.jpeg)fail('图片冲突，请重试。',409);
  if(!file)repo.put('gameImageFiles',key,{jpeg:input.jpeg});
  // Keep the uploaded bytes on a version conflict so a retry can attach them to the latest record.
  repo.put('works',id,{...w,gameImages:[...images,image]},w.version);
  return gameImageView(id,image);
 }
 function setCover({kind,id,imageId,version,episode},person){
  member(person);
  revision(version);
  if(typeof id!=='string'||typeof imageId!=='string')fail('请选择封面。');
  if(kind==='poster'){
   const w=work(id);
   if(w.deleted||w.kind!=='movie')fail('影视作品不存在。',404);
   const owner=people.find(p=>[...(w.posterHistory?.[p]||[]),w.posters?.[p]].some(photo=>photo&&posterView(id,p,photo).url===imageId));
   if(!owner)fail('海报不存在。',404);
   const number=episodeNumber(episode,w.kind);
   const next={...w,sharedCovers:{...sharedCovers(w),[number||'default']:imageId}};
   if(owner===person){
    if(number)next.episodePosters=episodeSelection(w,person,number,imageId);
    else{
     const photos=[...(w.posterHistory?.[person]||[]),w.posters?.[person]].filter(Boolean);
     const [selected]=photos.splice(photos.findIndex(photo=>posterView(id,person,photo).url===imageId),1);
     next.posters={...w.posters,[person]:selected};
     next.posterHistory={...w.posterHistory,[person]:photos};
    }
   }
   return publicWork(repo.put('works',id,next,version));
  }
  let record,field,bucket;
  if(kind==='game'){
   record=work(id);
   if(record.kind!=='game'||record.deleted)fail('游戏不存在。',404);
   field='gameImages';
   bucket='works';
  }else if(kind==='event'){
   record=photoEvent(id);
   field='images';
   bucket='events';
  }else if(kind==='evidence'){
   record=getDemand(id);
   if(record.target!==person||record.state==='done')fail('无法修改证据封面。',403);
   field='evidence';
   bucket='demands';
  }else fail('图片类型无效。');
  const photos=[...(record[field]||[])];
  const index=photos.findIndex(photo=>photo.id===imageId);
  if(index<0)fail('图片不存在。',404);
  const [selected]=photos.splice(index,1);
  photos.unshift(selected);
  const saved=repo.put(bucket,id,{...record,[field]:photos},version);
  if(kind==='evidence')return publicDemand(saved);
  return kind==='game'?publicWork(saved):saved;
 }
 function removeRecordImage(kind,id,imageId,person){
  member(person);
  const game=kind==='games',record=game?work(id):photoEvent(id);
  if(game&&(record.kind!=='game'||record.deleted))fail('游戏不存在。',404);
  const field=game?'gameImages':'images',list=record[field]||[];
  const image=list.find(item=>item.id===imageId);
  if(!image)return {ok:true};
  if(image.owner!==person)fail('只能删除自己上传的图片。',403);
  repo.put(game?'works':'events',id,{...record,[field]:list.filter(item=>item.id!==imageId)},record.version);
  repo.remove(game?'gameImageFiles':'eventImageFiles',gameImageKey(id,image));
  return {ok:true};
 }
 function readGameImage(id,imageId){
  const w=work(id),image=w.kind==='game'&&!w.deleted&&w.gameImages?.find(item=>item.id===imageId);
  const file=image&&repo.get('gameImageFiles',gameImageKey(id,image));
  if(!file)fail('图片不存在。',404);
  return Buffer.from(file.jpeg,'base64');
 }
 function seed(snapshot){if(repo.meta('seeded'))return;repo.transaction(()=>{for(const f of snapshot.films){const id='film-'+f.id;repo.put('works',id,{id,legacyId:f.id,kind:'movie',title:f.title,en:f.en||'',year:f.year||null,type:f.type||'电影',genre:f.genre||'',director:f.director||'',language:f.language||'',country:f.country||'',synopsis:f.synopsis||'',nameSourceUrl:f.nameSourceUrl||'',status:f.status==='watched'?'done':'want',participants:3,finished:false,reveal:false,deleted:false,by:f.by,douban:snapshot.doubanSources[f.id]||null});for(const [i,d]of (f.watchedDates||[]).entries())repo.put('events','seed-'+f.id+'-'+i,{workId:id,kind:'movie',title:f.title,date:d,state:'done',participants:3,note:'',deleted:false});for(let i=0;i<2;i++)if(f.scores?.[i]!=null)repo.put('reviews',id+':'+people[i],{workId:id,person:people[i],score:f.scores[i],note:'',submitted:false});}repo.meta('seeded','1');});}
 function setAvatar(input,person){
  member(person);
  jpegBytes(input.jpeg);
  const saved=repo.put('avatars',person,{jpeg:input.jpeg});
  return {person,version:saved.version};
 }
 function readAvatar(person){
  const avatar=repo.get('avatars',member(person));
  if(!avatar)fail('还没有头像。',404);
  return jpegBytes(avatar.jpeg);
 }
 function saveDayNote(input,person){
  member(person);
  const day=date(input.date);
  // Accept the caller's local calendar day across time zones.
  const now=Date.now();
  if(day<new Date(now-12*3600000).toISOString().slice(0,10)||day>new Date(now+14*3600000).toISOString().slice(0,10))fail('只能修改今天的留言。');
  const id=day+':'+person,current=repo.get('dayNotes',id);
  if(current)revision(input.version);
  if(input.remove){
   if(!current||current.version!==input.version)fail('留言已更新，请刷新后重试。',409);
   repo.remove('dayNotes',id);
   return {removed:true};
  }
  const message=text(input.message,80);
  if(!message)fail('请填写留言。');
  return repo.put('dayNotes',id,{date:day,person,message},input.version);
 }
 function snapshot(person){member(person);const reviews=repo.listReviewsWithTime?.()||repo.list('reviews'),demands=repo.list('demands');
  const works=repo.list('works'),byId=new Map(works.map(w=>[w.id,w])),events=repo.list('events');
  const sessions=new Map(repo.list('eventReviews').map(r=>[r.eventId+':'+r.person,r]));
  const singleEvents=new Map();
  for(const event of events){
   if(event.deleted||event.state!=='done'||!['movie','book'].includes(event.kind))continue;
   singleEvents.set(event.workId,event.episode||singleEvents.has(event.workId)?null:event.id);
  }
  const general=new Map();
  for(const {writtenAt,...r} of reviews){
   general.set(r.workId+':'+r.person,r);
   // Only a first write has a trustworthy creation timestamp. Never guess between sessions.
   if(singleEvents.get(r.workId)||r.scope||r.version!==1||!Number.isFinite(writtenAt)||writtenAt<=0)continue;
   const day=uploadDay(writtenAt);
   const matches=events.filter(e=>e.workId===r.workId&&e.date===day&&e.state==='done');
   if(matches.length!==1||matches[0].deleted)continue;
   const eventId=matches[0].id,key=eventId+':'+r.person;
   if(!sessions.has(key))sessions.set(key,{eventId,workId:r.workId,person:r.person,score:r.score,note:r.note,submitted:r.submitted});
  }
  function pairFor(w,source,id){
   const single=singleEvents.get(w.id);
   const pair=Object.fromEntries(people.map(p=>{
    let r=source.get(id+':'+p);
    // Link a single viewing or reading to the original review, keeping its edit target.
    if(!r&&single&&(source===general||id===single)){
     const linked=source===general?sessions.get(single+':'+p):general.get(w.id+':'+p);
     if(linked)r={...linked,reviewTarget:linked.eventId||'work'};
    }
    return [p,r?.workId===w.id?r:{person:p,score:null,note:'',submitted:false}];
   }));
   // Older and quick-entry reviews can have saved text without a submission flag.
   if(w.reveal)for(const p of people){
    if(pair[p].note?.trim())pair[p]={...pair[p],submitted:true};
   }
   if(w.reveal&&!people.every(p=>pair[p].submitted)){
    for(const p of people)if(p!==person)pair[p]={person:p,submitted:pair[p].submitted,hidden:true};
   }
   return pair;
  }
  const completed=new Map(demands.filter(d=>d.state==='done').map(d=>[d.id,d]));
  return {
  avatars:Object.fromEntries(repo.list('avatars').map(a=>[a.id,a.version])),
  dayNotes:repo.list('dayNotes'),
  works:works.map(w=>({...publicWork(w),reviews:pairFor(w,general,w.id)})),
  // The demand is authoritative so approval and the timeline update share one persisted write.
  events:events.map(event=>{
   const w=byId.get(event.workId);
   if(w)return {...event,reviews:pairFor(w,sessions,event.id)};
   const demand=completed.get(event.demandId);
   return demand?{...event,date:demand.date,dateIntent:'dated',state:'done'}:event;
  }),chances:repo.list('chances'),demands:demands.map(publicDemand)
 };}
 function createWork(input,person){const kind=input.kind;if(!['movie','book','game'].includes(kind))fail('请选择电影、图书或游戏。');const title=text(input.title,160,true),year=input.year==null||input.year===''?null:Number(input.year);if(year!==null&&(!Number.isInteger(year)||year<1000||year>2100))fail('年份无效。');const douban=input.douban?.id&&/^\d{5,12}$/.test(input.douban.id)?{id:input.douban.id,rating:typeof input.douban.rating==='number'&&input.douban.rating>0&&input.douban.rating<=10?input.douban.rating:null,ratingNote:text(input.douban.ratingNote||'来源资料快照，非实时',200),checkedAt:text(input.douban.checkedAt||'',40)}:null;
  const existing=repo.list('works').find(w=>w.kind===kind&&!w.deleted&&(douban?w.douban?.id===douban.id:w.title===title&&w.year===year));if(existing)return existing;
  const id=randomUUID();return repo.put('works',id,{kind,title,year,en:text(input.en),director:text(input.director,300),genre:text(input.genre,300),language:text(input.language),country:text(input.country),synopsis:text(input.synopsis,5000),type:kind==='movie'?normalizeFilmFormat(text(input.type)||'电影'):text(input.type||({book:'图书',game:'游戏'}[kind])),nameSourceUrl:/^https:\/\/(www\.wikidata\.org|en\.wikipedia\.org|www\.focusfeatures\.com|m\.1905\.com)\//.test(input.nameSourceUrl||'')?input.nameSourceUrl:'',status:'want',finished:false,participants:participants(input.participants??3),reveal:false,deleted:false,by:person,douban});}
 function createEvent(input,person){return repo.transaction(()=>{let w=null;if(input.workId)w=work(input.workId);else if(input.workTitle)w=createWork({...input,kind:input.kind,title:input.workTitle},person);const kind=w?.kind||input.kind;if(!kinds.includes(kind))fail('日程类别无效。');if(w?.deleted)fail('作品在回收站，请先恢复。');const state=input.state;if(!['plan','done'].includes(state))fail('请选择计划或做了。');const timing=eventTiming(input,state),p=participants(input.participants??3),id=randomUUID();const e=repo.put('events',id,{kind,workId:w?.id||null,title:w?.title||text(input.title,160,true),...timing,state,...(kind==='movie'?{episode:episodeNumber(input.episode,kind)}:{}),participants:p,note:text(input.note,2000),deleted:false,by:person});
  const note=text(input.reviewNote,2000),score=input.reviewScore??'';
  if(note||score!==''){
   if(!w)fail('个人感想需要关联作品。');
   review(w.id,{eventId:id,score, note,submitted:false},person);
  }
  if(w&&state==='done')repo.put('works',w.id,{...w,participants:w.participants|p,status:w.status==='done'?'done':w.kind==='movie'?'done':'active'},w.version);return e;});}
 function updateEvent(id,input,person){return repo.transaction(()=>{const e=repo.get('events',id);if(!e)fail('日程不存在。',404);if(e.chanceId||e.demandId&&Object.keys(input).some(k=>!['version','date','dateIntent'].includes(k)))fail('惩罚日程由机会和要求管理，不能取消或绕过完成权限。',403);revision(input.version);const next={...e};if(input.episode!==undefined)next.episode=episodeNumber(input.episode,e.kind);if(input.state!==undefined){if(!['plan','done'].includes(input.state))fail('状态无效。');next.state=input.state;}
  // Rescheduling changes the event only. Keep its reviews, images and identity intact.
  if(!e.demandId&&input.date!==undefined&&input.date!==e.date&&(!input.date||input.date>uploadDay(Date.now())))next.state='plan';
  if(input.date!==undefined||input.dateIntent!==undefined||input.state!==undefined)Object.assign(next,eventTiming({date:input.date??e.date,dateIntent:input.dateIntent??(input.date!==undefined?(input.date?'dated':'unsure'):e.dateIntent)},next.state));if(e.demandId){const d=repo.get('demands',e.demandId);if(d.owner!==person||d.state!=='requested')fail('只有提出要求的人可以改期。',403);repo.put('demands',d.id,{...d,date:next.date,dateIntent:next.dateIntent},d.version);}if(input.participants!==undefined)next.participants=participants(input.participants);if(input.note!==undefined)next.note=text(input.note,2000);if(input.deleted!==undefined)next.deleted=!!input.deleted;const result=repo.put('events',id,next,input.version);if(next.workId&&next.state==='done'&&!next.deleted){const w=work(next.workId);if(w.status!=='done')repo.put('works',w.id,{...w,status:w.kind==='movie'?'done':'active'},w.version);}return result;});}
 function updateWork(id,input,person){const w=work(id);revision(input.version);const next={...w};for(const key of ['title','en','director','genre','language','country','type','synopsis'])if(input[key]!==undefined)next[key]=text(input[key],key==='synopsis'?5000:key==='director'?300:200,key==='title');if(w.kind==='movie'&&input.type!==undefined)next.type=normalizeFilmFormat(next.type);if(input.year!==undefined){const y=input.year===''||input.year===null?null:Number(input.year);if(y!==null&&(!Number.isInteger(y)||y<1000||y>2100))fail('年份无效。');next.year=y;}if(input.status!==undefined){if(!['want','active','done'].includes(input.status))fail('状态无效。');next.status=w.kind==='movie'&&input.status==='active'?'want':input.status;}for(const key of ['finished','reveal','deleted'])if(input[key]!==undefined)next[key]=!!input[key];if(input.participants!==undefined)next.participants=participants(input.participants);if(input.removePosterUrl!==undefined){
 const all=[...(w.posterHistory?.[person]||[]),w.posters?.[person]].filter(Boolean);
 const index=all.findIndex(item=>posterView(id,person,item).url===input.removePosterUrl);
 if(index<0)fail('海报不存在。',404);
 const [removed]=all.splice(index,1);
 next.posters={...w.posters,[person]:all.pop()||null};
 next.posterHistory={...w.posterHistory,[person]:all};
 if(w.episodePosters?.[person])next.episodePosters={...w.episodePosters,[person]:Object.fromEntries(
  Object.entries(w.episodePosters[person]).filter(([,url])=>url!==input.removePosterUrl))};
 next.sharedCovers=sharedCovers(next);
 const saved=repo.put('works',id,next,input.version);discardPoster(removed);return publicWork(saved);
 }if(input.poster!==undefined){if(w.kind!=='movie')fail('海报仅用于电影。');member(person);Object.assign(next,addPoster(next,person,poster(input.poster),input.poster?episodeNumber(input.episode,w.kind):null));}const saved=repo.put('works',id,next,input.version);if(input.poster===null)discardPoster(w.posters?.[person]);return publicWork(saved);}
 function review(id,input,person){work(id);member(person);let score=input.score;if(score===''||score===null)score=null;else{score=Number(score);if(!Number.isFinite(score)||score<0||score>10||Math.abs(score*10-Math.round(score*10))>1e-8)fail('评分为 0–10 分，精确到 0.1。');}const note=text(input.note,2000),submitted=!!input.submitted;if(submitted&&!note)fail('请填写感想。');
  const scoped=input.eventId!==undefined;
  if(scoped){
   const event=typeof input.eventId==='string'&&repo.get('events',input.eventId);
   if(!event||event.deleted||event.workId!==id)fail('日程不存在或与作品不匹配。',404);
  }
  const bucket=scoped?'eventReviews':'reviews',key=(scoped?input.eventId:id)+':'+person;
  const current=repo.get(bucket,key);
  if(current)revision(input.version);
  const scope=scoped?{eventId:input.eventId}:{scope:'work'};
  return repo.put(bucket,key,{workId:id,...scope,person,score,note,submitted},current?input.version:undefined);}
 function grant(input,person){return repo.transaction(()=>{member(person);const owner=member(input.owner),target=owner==='puppy'?'jammy':'puppy',count=Number(input.count??1);if(!Number.isInteger(count)||count<1||count>20)fail('每次记录 1–20 次机会。');const c=repo.put('chances',randomUUID(),{owner,target,count,date:date(input.date),reason:text(input.reason,500),by:person,spent:0});repo.put('events','chance-'+c.id,{kind:'punishment',chanceId:c.id,title:owner+' 获得 '+count+' 次对 '+target+' 的机会',date:c.date,state:'done',participants:3,note:c.reason,deleted:false});return c;});}
 function demand(input,person){return repo.transaction(()=>{member(person);const key=text(input.requestId,100,true);const duplicate=repo.list('demands').find(d=>d.requestId===key&&d.owner===person);if(duplicate)return duplicate;const grant=repo.list('chances').find(c=>c.owner===person&&c.spent<c.count);if(!grant)fail('没有可使用的机会。');const title=text(input.title,500,true),timing=eventTiming(input,'plan');repo.put('chances',grant.id,{...grant,spent:grant.spent+1},grant.version);const item=repo.put('demands',randomUUID(),{requestId:key,owner:person,target:grant.target,title,...timing,state:'requested',chanceId:grant.id});repo.put('events','demand-'+item.id,{kind:'punishment',title:person+' → '+grant.target+'：'+title,...timing,state:'plan',participants:3,demandId:item.id,note:'',deleted:false});return item;});}
 function getDemand(id){const d=repo.get('demands',id);if(!d)fail('要求不存在。',404);return d;}
 function evidenceKey(id,imageId,digest){return id+':'+imageId+':'+digest;}
 function evidenceView(id,{id:imageId,uploadedAt}){return {id:imageId,uploadedAt,url:'/api/demands/'+encodeURIComponent(id)+'/evidence/'+imageId};}
 function publicDemand(d){return {...d,evidence:(d.evidence||[]).map(image=>evidenceView(d.id,image)),returnedEvidence:(d.returnedEvidence||[]).map(image=>evidenceView(d.id,image))};}
 function uploadEvidence(id,input,person){
  const d=getDemand(id);
  if(person!==d.target)fail('只有执行者可以上传证据。',403);
  if(!Array.isArray(input.images)||input.images.length<1||input.images.length>3)fail('一次请选择 1–3 张图片。');
  const files=new Map();
  for(const image of input.images){
   const imageId=image?.imageId;
   if(typeof imageId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(imageId)||files.has(imageId))fail('证据标识无效。');
   jpegBytes(image.jpeg);
   files.set(imageId,{jpeg:image.jpeg,digest:createHash('sha256').update(image.jpeg).digest('hex')});
  }
  if(d.state==='done')fail('已确认完成，证据已归档。',409);
  if(d.returnedEvidence?.some(image=>files.has(image.id)))fail('这批证据已打回，请重新选择图片。',409);
  const existing=d.evidence||[],seen=new Map(existing.map(image=>[image.id,image.digest]));
  const added=[...files.keys()].filter(imageId=>!seen.has(imageId));
  if(existing.length+added.length>18)fail('每条惩罚最多保存 18 张证据。');
  for(const [imageId,{jpeg,digest}] of files){
   const key=evidenceKey(id,imageId,digest),file=repo.get('demandEvidenceFiles',key);
   if(seen.has(imageId)&&seen.get(imageId)!==digest)fail('证据冲突，请重新选择图片。',409);
   if(!file)repo.put('demandEvidenceFiles',key,{jpeg});
  }
  if(!added.length)return publicDemand(d);
  const uploadedAt=new Date().toISOString(), evidence=[...existing,...added.map(imageId=>({id:imageId,uploadedAt,digest:files.get(imageId).digest}))];
  return publicDemand(repo.put('demands',id,{...d,evidence},d.version));
 }
 function removeEvidence(id,imageId,person){
  const d=getDemand(id);
  if(person!==d.target)fail('只有执行者可以删除证据。',403);
  if(d.state==='done')fail('已确认的证据已归档。',409);
  const image=d.evidence?.find(item=>item.id===imageId);
  if(!image)fail('证据不存在。',404);
  const saved=repo.put('demands',id,{...d,evidence:d.evidence.filter(item=>item!==image)},d.version);
  repo.remove('demandEvidenceFiles',evidenceKey(id,imageId,image.digest));
  return publicDemand(saved);
 }
 function readEvidence(id,imageId){
  const d=getDemand(id);
  const image=d.evidence?.find(item=>item.id===imageId)||d.returnedEvidence?.find(item=>item.id===imageId);
  const file=image&&repo.get('demandEvidenceFiles',evidenceKey(id,imageId,image.digest));
  if(!file)fail('证据不存在。',404);
  return Buffer.from(file.jpeg,'base64');
 }
 function returnDemandEvidence(id,input,person){
  const d=getDemand(id);
  if(person!==d.owner)fail('只有提出要求的人可以打回证据。',403);
  if(d.state!=='requested'||!d.evidence?.length)fail('当前没有待确认的证据。',409);
  revision(input.version);
  const returnedEvidence=[...(d.returnedEvidence||[]),...d.evidence];
  return publicDemand(repo.put('demands',id,{...d,evidence:[],returnedEvidence},input.version));
 }
 function completeDemand(id,input,person){
  const d=getDemand(id);
  if(person!==d.owner)fail('只有提出要求的人可以确认完成。',403);
  if(d.state==='done')return publicDemand(d);
  if(!d.evidence?.length)fail('请等执行者上传证据后再确认。',409);
  revision(input.version);
  const completedAt=new Date().toISOString();
  const completedDate=d.date||new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date(completedAt));
  return publicDemand(repo.put('demands',id,{...d,date:completedDate,dateIntent:'dated',state:'done',completedAt},input.version));
 }
 function importLegacy(storage,person){
  member(person);if(repo.meta('legacy-imported'))fail('旧浏览器数据已迁移，请勿重复导入。',409);
  let added,edits,deleted;try{added=JSON.parse(storage['gongying.addedFilms.v1']||'[]');edits=JSON.parse(storage['gongying.filmEdits.v1']||'{}');deleted=JSON.parse(storage['gongying.deletedFilms.v1']||'[]');}catch{fail('旧备份格式无效。');}
  if(!Array.isArray(added)||added.length>500||!edits||typeof edits!=='object'||Array.isArray(edits)||!Array.isArray(deleted))fail('旧备份格式无效。');
  return repo.transaction(()=>{
   const legacyMap=new Map(repo.list('works').filter(w=>w.legacyId).map(w=>[w.legacyId,w.id]));
   for(const r of added){
    const f=r.work;if(!f||!Number.isSafeInteger(f.id)||f.id<=10)fail('旧作品记录无效。');
    const oldId=legacyMap.get(f.id),w=oldId?work(oldId):createWork({...f,kind:'movie',participants:3,douban:r.douban},person);
    repo.put('works',w.id,{...w,legacyId:f.id,status:f.status==='watched'?'done':'want',deleted:false},w.version);legacyMap.set(f.id,w.id);
    for(const d of (f.watchedDates||[]))createEvent({workId:w.id,date:d,state:'done',participants:3},person);
    for(const [i,p]of people.entries())if(f.scores?.[i]!=null)review(w.id,{score:f.scores[i],note:i===0?f.note||'':'',submitted:false},p);
   }
   for(const current of repo.list('works')){
    const edit=edits[current.legacyId],patch={version:current.version};
    if(edit){
     for(const key of ['title','en','year','genre','language','director','country','synopsis','type'])if(edit[key]!==undefined)patch[key]=edit[key];
     if(edit.status)patch.status=edit.status==='watched'?'done':'want';
     if(edit.watchedDates!==undefined){
      if(!Array.isArray(edit.watchedDates))fail('旧日期格式无效。');
      const wanted=new Set(edit.watchedDates.map(date)),existing=repo.list('events').filter(e=>e.workId===current.id&&!e.deleted);
      for(const e of existing)if(!wanted.has(e.date))repo.put('events',e.id,{...e,deleted:true},e.version);
      for(const d of wanted)if(!existing.some(e=>e.date===d))createEvent({workId:current.id,date:d,state:'done',participants:3},person);
     }
     if(edit.plannedDate&&edit.status==='want'&&!repo.list('events').some(e=>e.workId===current.id&&e.state==='plan'&&e.date===edit.plannedDate))createEvent({workId:current.id,date:edit.plannedDate,state:'plan',participants:3},person);
     for(const [i,p]of people.entries())if(Array.isArray(edit.scores)){
      const old=repo.get('reviews',current.id+':'+p);review(current.id,{score:edit.scores[i]??null,note:old?.note||(i===0?edit.note||'':''),submitted:false,...(old?{version:old.version}:{})},p);
     }else if(edit.note){const old=repo.get('reviews',current.id+':puppy');review(current.id,{score:old?.score??null,note:edit.note,submitted:false,...(old?{version:old.version}:{})},'puppy');}
    }
    const latest=work(current.id);patch.version=latest.version;if(deleted.includes(current.legacyId))patch.deleted=true;updateWork(current.id,patch);
   }
   repo.meta('legacy-imported',new Date().toISOString());return {imported:true};
  });
 }
 function batchWorks(input){if(!Array.isArray(input.items)||input.items.length<1||input.items.length>500)fail('请选择 1–500 个作品。');return repo.transaction(()=>input.items.map(item=>updateWork(item.id,{version:item.version,deleted:!!input.deleted})));}
 return {seed,snapshot,setCover,setAvatar,readAvatar,saveDayNote,createWork,createEvent,updateEvent,updateWork,batchWorks,review,grant,demand,completeDemand,returnDemandEvidence,importLegacy,uploadPoster,readPoster,removeRecordImage,uploadGameImage,readGameImage,uploadEventImage,readEventImage,uploadEvidence,removeEvidence,readEvidence};
}
module.exports={createService,date,participants};
