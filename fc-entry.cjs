'use strict';
// 阿里云 FC 3.0 入口：内置 Node.js 运行时（nodejs20）+ HTTP 触发器。
// FC 3.0 内置运行时的 HTTP 触发器是事件式：handler(event, context) 返回 {statusCode, headers, body, isBase64Encoded}。
// event: {version, rawPath, body(string), isBase64Encoded, headers(键首字母大写), queryParameters(多值逗号分隔),
//         requestContext{domainName, http{method,path,sourceIp,userAgent}, requestId}}。
// 与 frontend/server.cjs 相同的静态文件白名单和 /api/* 路由，区别只是数据走 Tablestore（OTS_* 环境变量）。
// 函数环境变量：NODE_ENV=production、PUBLIC_ORIGIN=<FC 公网地址>、
// OTS_INSTANCE、OTS_AK、OTS_SK、OTS_ENDPOINT。
// 启动错误写入函数日志，客户端只收到通用错误。
const fs=require('node:fs'),path=require('node:path');
function lowerHeaders(h){
 const out={};
 for(const [k,v]of Object.entries(h||{}))out[k.toLowerCase()]=v;
 return out;
}
function ok(status,headers,body,base64){
 return {statusCode:status,headers:headers||{},body:body==null?'':body,isBase64Encoded:!!base64};
}
let repo=null,app=null,bootstrapError=null;
try{
 const {createOtsRepository}=require('./backend/ots-repository.cjs');
 const {createApplication}=require('./backend/application.cjs');
 const {lookupSubject,searchSubjects,snapshots}=require('./frontend/douban-lookup.cjs');
 const {byTitle}=require('./frontend/supplemental-metadata.cjs');
 const {searchMetadata}=require('./frontend/metadata-lookup.cjs');
 const {searchPosters}=require('./frontend/poster-lookup.cjs');
 const seed=require('./data/film-records-snapshot.json');
 repo=createOtsRepository(process.env);
 app=createApplication({repository:repo,seed,metadata:{lookupSubject,searchSubjects,snapshots,byTitle,searchMetadata,searchPosters}});
}catch(error){
 bootstrapError=error;
 console.error('FC bootstrap failed:',error&&(error.stack||error.message||String(error)));
}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8'};
const allowed=new Set(['index.html','life.js','composer.js','pixel-console.js','timeline-engine.js','life.css','style.css','backup.html','film-metadata.js','orbit-preview.html','orbit-preview.css','orbit-preview.js','orbit-geometry.js','pixel-schedule.html','poster-hall.css','recap.css','recap.js','winter-scene.js','schedule-motion.css','library-motion.css','interaction.css']);
const frontendDir=path.join(__dirname,'frontend');
function staticResponse(req,url){
 if(req.method!=='GET'){return ok(405,{},'',false);}
 const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
 if(!allowed.has(name)){return ok(404,{},'Not found',false);}
 const file=path.join(frontendDir,name);
 if(path.dirname(file)!==frontendDir){return ok(404,{},'Not found',false);}
 if(!fs.existsSync(file))return ok(404,{},'Not found',false);
 const buf=fs.readFileSync(file);
 return ok(200,{
  'Content-Type':types[path.extname(file)]||'application/octet-stream',
  'Cache-Control':'no-cache',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'same-origin',
  'X-Frame-Options':'DENY'
 },buf.toString('base64'),true);
}
exports.handler=async(event,context)=>{
 if(bootstrapError){
  return ok(500,{'Content-Type':'application/json; charset=utf-8'},JSON.stringify({error:'服务启动失败。'}),false);
 }
 try{
  let ev=event;
  if(Buffer.isBuffer(ev))ev=ev.toString('utf8');
  if(typeof ev==='string')ev=JSON.parse(ev);
  if(!ev||typeof ev!=='object')ev={};
  event=ev;
  const rc=(event&&event.requestContext)||{};
  const http=(rc.http)||{};
  const method=http.method||'GET';
  const headers=lowerHeaders(event.headers);
  let url;
  try{url=new URL(http.path||event.rawPath||'/','https://'+(rc.domainName||'cinema.fcapp.run'));}
  catch{url=new URL('/','https://cinema.fcapp.run');}
  for(const [k,v]of Object.entries((event.queryParameters)||{}))url.searchParams.set(k,String(Array.isArray(v)?v.join(','):v));
  if(url.pathname.startsWith('/api/')){
   let rawBody=null;
   if(method!=='GET'&&method!=='HEAD'&&event.body){
    rawBody=event.isBase64Encoded?Buffer.from(String(event.body),'base64'):Buffer.from(String(event.body),'utf8');
   }
   const requestHeaders={};
   const skip=new Set(['host','content-length','connection','accept-encoding','transfer-encoding','keep-alive','upgrade','x-forwarded-for','x-real-ip','x-forwarded-proto']);
   for(const [k,v]of Object.entries(headers))if(!skip.has(k)&&!k.startsWith('x-fc-'))requestHeaders[k]=v;
   const clientIP=((headers['x-forwarded-for']||'').split(',')[0]||'').trim()||http.sourceIp||'fc';
   const request=new Request(url,{method,headers:requestHeaders,...(rawBody?{body:rawBody}:{})});
   const response=await app.handle(request,clientIP);
   const out={};
   response.headers.forEach((value,name)=>{out[name]=value;});
   if(response.headers.get('content-type')==='image/jpeg'){
    return ok(response.status,out,Buffer.from(await response.arrayBuffer()).toString('base64'),true);
   }
   return ok(response.status,out,await response.text(),false);
  }
  return staticResponse({method},url);
 }catch(error){
  console.error('FC request failed:',error&&(error.stack||error.message||String(error)));
  return ok(500,{'Content-Type':'application/json; charset=utf-8'},JSON.stringify({error:'服务暂时不可用。'}),false);
 }
};
exports.close=()=>{try{if(repo)repo.close();}catch{}};
