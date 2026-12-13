'use strict';
// Tablestore 客户端 worker：业务代码是同步的，这里用 worker 线程 + Atomics 把异步 SDK 包成同步命令。
// OTS_FAKE=1 时使用内存假客户端（语义与 Tablestore 相同，含条件写冲突与部分成功），仅用于本地测试。
const {parentPort,workerData}=require('node:worker_threads');
const {SAB,fake}=workerData;
const int32=new Int32Array(SAB);
const payload=new Uint8Array(SAB,16);
const PAYLOAD_CAP=payload.length;
const DOCS=workerData.docsTable;
const META=workerData.metaTable;
const T=(logical)=>logical==='meta'?META:DOCS;
const PK_DOCS=(bucket,id)=>[{bucket},{id}];
const rowKey=(bucket,id)=>bucket+'\u0000'+id;
const fail=(code,message)=>Object.assign(Error(message),{code});
// 真实 SDK 抛出的错误 .code 是 HTTP 状态码（数字），OTS 错误码嵌在 message 里，两种都认。
const isCondFail=(e)=>!!(e&&(e.code==='OTSConditionCheckFail'||String(e.message||'').includes('OTSConditionCheckFail')));
// 模块解析：先按常规解析；解析不到时用调用方指定的 workerData.modulePath（绝对路径，模块目录或入口文件）。
// 解析彻底失败不在此处崩溃（worker 一旦崩掉主线程只会超时），改为记错并在每条命令上如实上报。
let OTS=null,otsModuleError=null;
if(!fake){
 try{OTS=require('tablestore');}
 catch(e1){
  try{
   if(workerData.modulePath)OTS=require(workerData.modulePath);
   else throw e1;
  }catch(e2){otsModuleError=e2;}
 }
}

// ---------- 内存假客户端（与真实 Tablestore 相同的条件语义） ----------
const fakeTables=new Map();
const fakeTable=(name)=>{if(!fakeTables.has(name))fakeTables.set(name,new Map());return fakeTables.get(name);};
function fakeApply(op){
 const t=T(op.table);
 if(op.kind==='putNew'){
  if(fakeTable(t).has(rowKey(op.bucket,op.id)))throw fail('OTSConditionCheckFail','Condition check failed.');
  fakeTable(t).set(rowKey(op.bucket,op.id),{bucket:op.bucket,id:op.id,...op.columns});
 }else if(op.kind==='putUpdate'){
  const cur=fakeTable(t).get(rowKey(op.bucket,op.id));
  if(!cur||cur.version!==op.condVersion)throw fail('OTSConditionCheckFail','Condition check failed.');
  fakeTable(t).set(rowKey(op.bucket,op.id),{...cur,...op.columns});
 }else if(op.kind==='del'){
  fakeTable(t).delete(rowKey(op.bucket,op.id));
 }else if(op.kind==='metaSet'){
  fakeTable(T('meta')).set(op.key,{key:op.key,value:op.value});
 }else throw fail('OTSParameterInvalid','Unknown fake op kind.');
}
const fakeExec=(cmd)=>{
 if(cmd.op==='ensure')return {ok:true};
 if(cmd.op==='get'){
  const r=fakeTable(DOCS).get(rowKey(cmd.bucket,cmd.id));
  return r?{body:r.body,version:r.version,seq:r.seq}:null;
 }
 if(cmd.op==='list'){
  const out=[];
  for(const r of fakeTable(DOCS).values())if(r.bucket===cmd.bucket)out.push({body:r.body,version:r.version,seq:r.seq});
  return out;
 }
 if(cmd.op==='metaGet'){const r=fakeTable(META).get(cmd.key);return r?r.value:null;}
 if(cmd.op==='metaSet'){fakeApply({kind:'metaSet',table:'meta',key:cmd.key,value:cmd.value});return {ok:true};}
 if(cmd.op==='write'){fakeApply(cmd);return {ok:true};}
 if(cmd.op==='loadDocs'){
  const t=fakeTable(DOCS);let loaded=0,existed=0;
  for(const r of cmd.rows){
   const k=rowKey(r.bucket,r.id);
   if(t.has(k))existed++;else{t.set(k,{bucket:r.bucket,id:r.id,...r.columns});loaded++;}
  }
  return {loaded,existed};
 }
 if(cmd.op==='loadMeta'){
  const t=fakeTable(META);let loaded=0,existed=0;
  for(const p of cmd.pairs){
  if(t.has(p.key))existed++;else{t.set(p.key,{key:p.key,value:p.value});loaded++;}
  }
  return {loaded,existed};
 }
 if(cmd.op==='batch'){
  const results=[];
  for(const o of cmd.ops){
   try{fakeApply(o);results.push({isOk:true});}
   catch(e){results.push({isOk:false,errorCode:e.code||'OTSInternalError',errorMessage:e.message||String(e)});}
  }
  return results;
 }
 throw fail('OTSParameterInvalid','Unknown fake op.');
};

// ---------- 真实客户端 ----------
let client=null;
function realClient(){
 if(!client)client=new OTS.Client({accessKeyId:workerData.ak,accessKeySecret:workerData.sk,endpoint:workerData.endpoint,instancename:workerData.instance});
 return client;
}
const call=(op,params)=>new Promise((resolve,reject)=>{
 try{realClient()[op](params,(err,data)=>err?reject(err):resolve(data));}catch(err){reject(err);}
});
const attrsOf=(row)=>{const out={};for(const a of row.attributes||[])out[a.columnName]=a.columnValue;return out;};
const cols=(obj)=>Object.entries(obj).map(([k,v])=>({[k]:v}));
async function realGetRangeAll(bucket){
 const rows=[];
 let start=[{bucket},{id:OTS.INF_MIN}];
 for(;;){
  const data=await call('getRange',{tableName:DOCS,direction:OTS.Direction.FORWARD,inclusiveStartPrimaryKey:start,exclusiveEndPrimaryKey:[{bucket},{id:OTS.INF_MAX}],limit:200});
  for(const r of data.rows){
   const a=attrsOf(r);rows.push({body:a.body,version:a.version,seq:a.seq,
    ...(bucket==='reviews'?{writtenAt:Number(r.attributes.find(attr=>attr.columnName==='version')?.timestamp)}:{})});
  }
  if(!data.nextStartPrimaryKey)break;
  start=data.nextStartPrimaryKey;
 }
 return rows;
}
async function realExec(cmd){
 const table=T(cmd.table);
 if(cmd.op==='imageTimestamp'){
  const {row}=await call('getRow',{tableName:DOCS,primaryKey:PK_DOCS('gameImageFiles',cmd.id),columnsToGet:['version'],maxVersions:1});
  const version=row?.attributes?.find(a=>a.columnName==='version');
  return Number(version?.columnValue)===1?Number(version.timestamp):null;
 }
 if(cmd.op==='ensure'){
  const {tableNames}=await call('listTable',{});
  if(!tableNames.includes(DOCS))await call('createTable',{tableMeta:{tableName:DOCS,primaryKey:[{name:'bucket',type:'STRING'},{name:'id',type:'STRING'}]},tableOptions:{timeToLive:-1,maxVersions:1},reservedThroughput:{capacityUnit:{read:0,write:0}}});
  if(!tableNames.includes(META))await call('createTable',{tableMeta:{tableName:META,primaryKey:[{name:'key',type:'STRING'}]},tableOptions:{timeToLive:-1,maxVersions:1},reservedThroughput:{capacityUnit:{read:0,write:0}}});
  return {ok:true};
 }
 if(cmd.op==='get'){
  const data=await call('getRow',{tableName:DOCS,primaryKey:PK_DOCS(cmd.bucket,cmd.id),maxVersions:1});
  const row=data.row;
  if(!row||!row.primaryKey||row.primaryKey.length===0)return null;
  const a=attrsOf(row);return {body:a.body,version:a.version,seq:a.seq};
 }
 if(cmd.op==='list')return realGetRangeAll(cmd.bucket);
 if(cmd.op==='metaGet'){
  const data=await call('getRow',{tableName:META,primaryKey:[{key:cmd.key}],maxVersions:1});
  if(!data.row||!data.row.primaryKey||data.row.primaryKey.length===0)return null;
  return attrsOf(data.row).value;
 }
 if(cmd.op==='metaSet'){
  await call('putRow',{tableName:META,condition:new OTS.Condition(OTS.RowExistenceExpectation.IGNORE,null),primaryKey:[{key:cmd.key}],attributeColumns:cols({value:cmd.value})});
  return {ok:true};
 }
 if(cmd.op==='write'){
  if(cmd.kind==='putNew')await call('putRow',{tableName:table,condition:new OTS.Condition(OTS.RowExistenceExpectation.EXPECT_NOT_EXIST,null),primaryKey:PK_DOCS(cmd.bucket,cmd.id),attributeColumns:cols(cmd.columns)});
  else if(cmd.kind==='putUpdate')await call('updateRow',{tableName:table,primaryKey:PK_DOCS(cmd.bucket,cmd.id),condition:new OTS.Condition(OTS.RowExistenceExpectation.EXPECT_EXIST,new OTS.SingleColumnCondition('version',cmd.condVersion,OTS.ComparatorType.EQUAL,false)),updateOfAttributeColumns:[{PUT:cols(cmd.columns)}]});
  else await call('deleteRow',{tableName:table,primaryKey:PK_DOCS(cmd.bucket,cmd.id),condition:new OTS.Condition(OTS.RowExistenceExpectation.IGNORE,null)});
  return {ok:true};
 }
 if(cmd.op==='loadDocs'){
  let loaded=0,existed=0;
  for(const r of cmd.rows){
   try{
    await call('putRow',{tableName:DOCS,condition:new OTS.Condition(OTS.RowExistenceExpectation.EXPECT_NOT_EXIST,null),primaryKey:PK_DOCS(r.bucket,r.id),attributeColumns:cols(r.columns)});
    loaded++;
   }catch(e){if(isCondFail(e))existed++;else throw e;}
  }
  return {loaded,existed};
 }
 if(cmd.op==='loadMeta'){
  let loaded=0,existed=0;
  for(const p of cmd.pairs){
   try{
    await call('putRow',{tableName:META,condition:new OTS.Condition(OTS.RowExistenceExpectation.EXPECT_NOT_EXIST,null),primaryKey:[{key:p.key}],attributeColumns:cols({value:p.value})});
    loaded++;
   }catch(e){if(isCondFail(e))existed++;else throw e;}
  }
  return {loaded,existed};
 }
 if(cmd.op==='batch'){
  const byTable=new Map();
  for(const o of cmd.ops){
   if(!byTable.has(T(o.table)))byTable.set(T(o.table),[]);
   byTable.get(T(o.table)).push(o);
  }
  const results=[];
  for(const [realTable,ops]of byTable){
   const rows=ops.map(o=>o.kind==='putNew'
    ?{type:'PUT',condition:new OTS.Condition(OTS.RowExistenceExpectation.EXPECT_NOT_EXIST,null),primaryKey:PK_DOCS(o.bucket,o.id),attributeColumns:cols(o.columns)}
    :o.kind==='putUpdate'
    ?{type:'UPDATE',condition:new OTS.Condition(OTS.RowExistenceExpectation.EXPECT_EXIST,new OTS.SingleColumnCondition('version',o.condVersion,OTS.ComparatorType.EQUAL,false)),primaryKey:PK_DOCS(o.bucket,o.id),attributeColumns:[{PUT:cols(o.columns)}]}
    :o.kind==='metaSet'
    ?{type:'PUT',condition:new OTS.Condition(OTS.RowExistenceExpectation.IGNORE,null),primaryKey:[{key:o.key}],attributeColumns:cols({value:o.value})}
    :{type:'DELETE',condition:new OTS.Condition(OTS.RowExistenceExpectation.IGNORE,null),primaryKey:PK_DOCS(o.bucket,o.id)});
   const data=await call('batchWriteRow',{tables:[{tableName:realTable,rows}]});
   const flat=(data.tables||[]).filter(r=>r.tableName===realTable);
   for(const o of ops)results.push(flat.shift());
  }
  return results;
 }
 throw fail('OTSParameterInvalid','Unknown op.');
}

// ---------- 命令循环 ----------
parentPort.on('message',async(cmd)=>{
 let status=1,body;
 try{
  if(!fake&&!OTS)throw fail('OTSModuleNotFound','tablestore 模块不可用'+(otsModuleError?('（'+(otsModuleError.code||'')+' '+(otsModuleError.message||'')+'）。请安装 tablestore 或用 OTS_MODULE_PATH 指定模块目录。'):'。'));
  const value=fake?fakeExec(cmd):await realExec(cmd);
  body=JSON.stringify({ok:true,value});
 }catch(err){
  status=2;
  body=JSON.stringify({ok:false,error:{code:err&&err.code||'OTSInternalError',message:err&&err.message||String(err)}});
 }
 const buf=Buffer.from(body,'utf8');
 if(buf.length>PAYLOAD_CAP){
  body=JSON.stringify({ok:false,error:{code:'OTSInternalError',message:'Reply too large for shared buffer.'}});
  status=2;
 }
 const out=Buffer.from(body,'utf8');
 int32[2]=out.length;
 payload.set(out);
 int32[1]=status;
 Atomics.store(int32,0,1);
 Atomics.notify(int32,0);
});
