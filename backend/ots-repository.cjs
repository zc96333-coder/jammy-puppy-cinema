'use strict';
// Tablestore 版 repository：与 backend/repository.cjs 相同接口（get/list/put/remove/meta/transaction/close），
// 数据落在 Tablestore；主线程同步调用，worker 线程跑异步 SDK（Atomics 同步化）。
// 环境变量：OTS_INSTANCE、OTS_ENDPOINT（缺省 https://<instance>.<OTS_REGION>.ots.aliyuncs.com）、
// OTS_AK、OTS_SK、OTS_TABLE_PREFIX（缺省无前缀）、OTS_TIMEOUT_MS（缺省 20000）、OTS_FAKE=1 内存假表（仅测试）、
// OTS_MODULE_PATH（可选：tablestore 模块目录或入口文件的绝对路径，当仓库内解析不到 tablestore 时由调用方指定）。
// 事务语义：事务内首次读某桶时整桶载入 overlay（数据量小），读到自己刚写的行；提交时 batchWriteRow 一次冲刷，
// 版本号条件写保证并发安全；失败回滚新建行并重抛。seq 列记录插入序号，list 按 seq 排序，保持与 SQLite 相同的"添加顺序"。
const path=require('node:path');
const {Worker}=require('node:worker_threads');

const fail=(message,status)=>Object.assign(Error(message),{status});
// worker 上报的错误：真实 SDK 的 OTS 错误码在 message 里（.code 是 HTTP 状态码），假客户端 .code 是字符串，两种都认。
const isCondFail=(e)=>!!(e&&(e.code==='OTSConditionCheckFail'||String(e.message||'').includes('OTSConditionCheckFail')));
const bodyOf=(record)=>{const s={...record};delete s.version;return JSON.stringify(s);};

function createOtsRepository(env=process.env){
 const fake=env.OTS_FAKE==='1';
 const prefix=env.OTS_TABLE_PREFIX||'';
 const docsTable=prefix+'documents';
 const metaTable=prefix+'meta';
 const instance=env.OTS_INSTANCE||'';
 const region=env.OTS_REGION||'cn-hangzhou';
 const endpoint=env.OTS_ENDPOINT||`https://${instance}.${region}.ots.aliyuncs.com`;
 const timeout=Number(env.OTS_TIMEOUT_MS||20000);
 if(!fake&&(!instance||!env.OTS_AK||!env.OTS_SK))throw fail('缺少 OTS_INSTANCE/OTS_AK/OTS_SK 环境变量。',500);
 const SAB=new SharedArrayBuffer(16+1536*1024);
 const int32=new Int32Array(SAB);
 const buf=new Uint8Array(SAB,16);
 const worker=new Worker(path.join(__dirname,'ots-repository-worker.cjs'),{workerData:{SAB,fake,docsTable,metaTable,instance,endpoint,ak:env.OTS_AK,sk:env.OTS_SK,modulePath:env.OTS_MODULE_PATH||null}});
 let closed=false,workerError=null;
 worker.on('error',(e)=>{workerError=workerError||e;closed=true;});
 worker.on('exit',()=>{closed=true;});
 function call(cmd){
  if(closed||workerError)throw fail(workerError?('存储服务启动失败：'+workerError.message):'存储服务不可用。',500);
  Atomics.store(int32,0,0);int32[1]=0;int32[2]=0;
  worker.postMessage(cmd);
  if(Atomics.wait(int32,0,0,timeout)==='timed-out')throw fail('存储服务响应超时。',504);
  let value;
  try{value=JSON.parse(Buffer.from(buf.subarray(0,int32[2])).toString('utf8'));}
  catch{throw fail('存储服务响应异常。',502);}
  if(!value.ok)throw Object.assign(Error(value.error.message),{status:500,code:value.error.code});
  return value.value;
 }
 call({op:'ensure'});
 const recordOf=(r)=>({...JSON.parse(r.body),version:r.version});
 // ---------- 事务 overlay ----------
 let depth=0;
 let tx=null; // {buckets:Map<bucket,Map<id,{orig,row,seq}>> , loaded:Set, meta:Map<key,{value,base,changed,loaded}>}
 const txRow=(bucket,id)=>{txEnsure(bucket);return tx.buckets.get(bucket).get(String(id));};
 function txEnsure(bucket){
  if(tx.loaded.has(bucket))return;
  tx.loaded.add(bucket);
  const rows=new Map();
  for(const r of call({op:'list',bucket})){
   const rec=recordOf(r);
   rows.set(rec.id,{orig:rec,row:rec,seq:r.seq||0});
  }
  tx.buckets.set(bucket,rows);
 }
 const txMeta=(key)=>{
  let m=tx.meta.get(key);
  if(!m){m={value:directMetaGet(key),base:null,changed:false,loaded:true};m.base=m.value;tx.meta.set(key,m);}
  return m;
 };
 // ---------- 直接读写（事务外） ----------
 const directGet=(bucket,id)=>{const r=call({op:'get',bucket,id:String(id)});return r?recordOf(r):null;};
 const directList=(bucket)=>call({op:'list',bucket}).sort((a,b)=>(a.seq||0)-(b.seq||0)).map(recordOf);
 const nextSeq=(bucket)=>{const n=(Number(directMetaGet('seq:'+bucket))||0)+1;directMetaSet('seq:'+bucket,String(n));return n;};
 function directPut(bucket,id,data,expected){
  const body={...data,id:String(id)};delete body.version;
  const current=directGet(bucket,id);
  if(current){
   if(expected!==undefined&&current.version!==expected)throw fail('记录已在其他页面更新，请刷新后重试。',409);
   try{call({op:'write',kind:'putUpdate',table:'documents',bucket,id:String(id),columns:{body:JSON.stringify(body),version:current.version+1},condVersion:current.version});}
   catch(e){if(e.code==='OTSConditionCheckFail')throw fail('更新冲突，请重试。',409);throw e;}
   return {...body,version:current.version+1};
  }
  if(expected!==undefined)throw fail('记录不存在。',404);
  const seq=nextSeq(bucket);
  try{call({op:'write',kind:'putNew',table:'documents',bucket,id:String(id),columns:{body:JSON.stringify(body),version:1,seq}});}
  catch(e){if(e.code==='OTSConditionCheckFail')throw fail('更新冲突，请重试。',409);throw e;}
  return {...body,version:1};
 }
 const directRemove=(bucket,id)=>{call({op:'write',kind:'del',table:'documents',bucket,id:String(id)});};
 const directMetaGet=(key)=>call({op:'metaGet',key});
 const directMetaSet=(key,value)=>{call({op:'metaSet',key,value:String(value)});};
 // ---------- 事务内 ----------
 const txGet=(bucket,id)=>{const e=txRow(bucket,id);return e&&e.row?e.row:null;};
 const txList=(bucket)=>{txEnsure(bucket);const out=[];for(const e of tx.buckets.get(bucket).values())if(e.row)out.push({rec:e.row,seq:e.seq});out.sort((a,b)=>a.seq-b.seq);return out.map(x=>x.rec);};
 const txNextSeq=(bucket)=>{const m=txMeta('seq:'+bucket);const n=(Number(m.value)||0)+1;m.value=String(n);m.changed=true;return n;};
 function txPut(bucket,id,data,expected){
  txEnsure(bucket);
  const body={...data,id:String(id)};delete body.version;
  const rows=tx.buckets.get(bucket);
  let e=rows.get(String(id));
  if(!e){e={orig:null,row:null,seq:0};rows.set(String(id),e);}
  if(e.row){
   if(expected!==undefined&&e.row.version!==expected)throw fail('记录已在其他页面更新，请刷新后重试。',409);
   e.row={...body,version:e.row.version+1};
  }else{
   if(expected!==undefined)throw fail('记录不存在。',404);
   e.seq=txNextSeq(bucket);
   e.row={...body,version:1};
  }
  return e.row;
 }
 const txRemove=(bucket,id)=>{const e=txRow(bucket,id);if(e)e.row=null;};
 // ---------- 提交与回滚 ----------
 function txOps(){
  const ops=[];
  for(const [bucket,rows]of tx.buckets){
   for(const e of rows.values()){
    if(e.row===null){if(e.orig)ops.push({kind:'del',table:'documents',bucket,id:e.orig.id});}
    else if(e.orig===null)ops.push({kind:'putNew',table:'documents',bucket,id:e.row.id,columns:{body:bodyOf(e.row),version:e.row.version,seq:e.seq}});
    else if(e.row.version!==e.orig.version)ops.push({kind:'putUpdate',table:'documents',bucket,id:e.row.id,columns:{body:bodyOf(e.row),version:e.row.version},condVersion:e.orig.version});
   }
  }
  for(const [key,m]of tx.meta)if(m.changed)ops.push({kind:'metaSet',table:'meta',key,value:m.value});
  return ops;
 }
 function txRollback(){
  try{
   const created=txOps().filter(o=>o.kind==='putNew');
   if(created.length)call({op:'batch',ops:created.map(o=>({kind:'del',table:'documents',bucket:o.bucket,id:o.id}))});
  }catch{/* 尽力回滚 */}
 }
 function txCommit(){
  const ops=txOps();
  if(!ops.length)return;
  const results=call({op:'batch',ops});
  for(const r of results){
   if(r.isOk)continue;
   txRollback();
   if(r.errorCode==='OTSConditionCheckFail')throw fail('更新冲突，请重试。',409);
   throw fail('存储服务写入失败，请重试。',500);
  }
 }
 const imageTimes=new Map();
 // ---------- 对外接口 ----------
 return {
  gameImageTimestamp(id){
   if(fake)return null;
   if(!imageTimes.has(id)){
    const stamp=call({op:'imageTimestamp',id});
    if(stamp)imageTimes.set(id,stamp);
   }
   return imageTimes.get(id);
  },
  get(bucket,id){return depth>0?txGet(bucket,id):directGet(bucket,id);},
  listReviewsWithTime(){return call({op:'list',bucket:'reviews'}).map(r=>({...recordOf(r),writtenAt:r.writtenAt}));},
  list(bucket){return depth>0?txList(bucket):directList(bucket);},
  put(bucket,id,data,expected){return depth>0?txPut(bucket,id,data,expected):directPut(bucket,id,data,expected);},
  remove(bucket,id){if(depth>0)txRemove(bucket,id);else directRemove(bucket,id);},
  meta(key,value){
   if(value===undefined){
    if(depth>0)return txMeta(key).value;
    return directMetaGet(key);
   }
   if(depth>0){const m=txMeta(key);m.value=String(value);m.changed=true;return;}
   directMetaSet(key,value);
  },
  transaction(fn){
   if(depth>0)return fn();
   depth=1;
   tx={buckets:new Map(),loaded:new Set(),meta:new Map()};
   try{
    const result=fn();
    txCommit();
    return result;
   }catch(e){
    txRollback();
    throw e;
   }finally{
    depth=0;tx=null;
   }
  },
  loadDocs(rows){return call({op:'loadDocs',rows});},
   loadMeta(pairs){return call({op:'loadMeta',pairs});},
   close(){try{worker.terminate();}catch{}closed=true;},
 };
}
module.exports={createOtsRepository};
