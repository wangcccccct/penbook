import {createReadStream} from 'node:fs';
import {Readable} from 'node:stream';
import {Buffer} from 'node:buffer';
import {open,readFile,mkdtemp,rm,link,unlink,stat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {parserStream} from 'stream-json';
import Assembler from 'stream-json/assembler.js';
import {Reader} from '@zip.js/zip.js';
import {create,openBook,transact,jsonReader} from './container.mjs';
export {unlockInterrupted} from './container.mjs';
const M=1024*1024, PAGE=24*M, INDEX=20*M,CH=256*1024;
const hash=x=>createHash('sha256').update(x).digest('hex');
const pkey=id=>'pages/'+hash(String(id))+'.json';
const rkey=(id,r)=>'resources/'+hash(String(id))+(r.type==='pdf'?'.pdf':'.bin');
const searchable=p=>{const x=lazyPages.get(p);return x&&!x.items?x.search:(p.items??[]).map(i=>i.kind==='shape'&&typeof i.shapeLabel==='string'?[i.text??'',i.shapeLabel].filter(Boolean).join(' '):i.text??'').join(' ')};
const digest=o=>hash(JSON.stringify(o));
const omit=(obj,...fields)=>Object.fromEntries(Object.keys(obj).filter(k=>!fields.includes(k)).map(k=>[k,obj[k]]));
const limited=(o,max)=>{const s=JSON.stringify(o);if(Buffer.byteLength(s)>max)throw Error('条目超出安全大小限制，原文件未修改');return o};
export class RangeReader extends Reader{constructor(source){super();this.size=source.size;this.src=source}readUint8Array(a,n){return this.src.read(a,n)}}
export async function fileSource(path){const f=await open(path,'r');return {size:(await f.stat()).size,read:async(a,n)=>{const b=Buffer.alloc(n);for(let i=0;i<n;){const {bytesRead:k}=await f.read(b,i,n-i,a+i);if(!k)throw Error('source ended');i+=k}return b},close:()=>f.close()}}
export function blobSource(blob){return {size:blob.size,read:async(a,n)=>new Uint8Array(await blob.slice(a,a+n).arrayBuffer())}}
function baseSource(data){if(typeof data!=='string'||data.length%4)throw Error('资源不是有效 Base64');const size=Buffer.byteLength(data,'base64');return {size,read:async(a,n)=>{const k=Math.floor(a/3);return Buffer.from(data.slice(4*k,4*Math.ceil((a+n)/3)),'base64').subarray(a-k*3,a-k*3+n)}}}
async function shaSource(src){const h=createHash('sha256');for(let a=0;a<src.size;a+=CH)h.update(await src.read(a,Math.min(CH,src.size-a)));return h.digest('hex')}
export async function formatOf(path){const f=await open(path,'r');try{const b=Buffer.alloc(4),{bytesRead}=await f.read(b,0,4,0);return bytesRead===4&&b.readUInt32LE(0)===0x04034b50?'v2':'v1'}finally{await f.close()}}
function metaFor(book,descs){const pages=book.pages.map(p=>omit(p,'items'));if(!pages.length||pages.length>10000||new Set(pages.map(p=>p.id)).size!==pages.length||pages.some(p=>!p.id||typeof p.id!=='string'))throw Error('笔记本页面数量或标识不正确');return limited({format:'penbook',version:2,notebook:omit(book,'pages','resources','version','format'),pages,resources:descs,inkText:Object.fromEntries(book.pages.map(p=>[p.id,searchable(p)]))},INDEX)}
function resourceDesc(id,r,size){return {metadata:omit(r,'data'),entry:rkey(id,r),byteLength:size}}
async function publish(dest,body){const tmp=join(dirname(dest),'.penbook-'+randomUUID()+'.tmp');try{await body(tmp);await link(tmp,dest);const dir=await open(dirname(dest),'r');try{await dir.sync()}finally{await dir.close()}}finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e})}}
export async function createDoc(dest,book,overrides=new Map()){
 const descs=Object.create(null),sources=new Map(),expected=new Map();
 for(const [id,r]of Object.entries(book.resources)){const s=overrides.get(id)??sourceFor(r)??baseSource(r.data);sources.set(id,s);descs[id]=resourceDesc(id,r,s.size);expected.set(id,await shaSource(s))}
 const meta=metaFor(book,descs);
 async function* contents(){yield ['notebook.json',jsonReader(meta),6];for(const p of book.pages)yield [pkey(p.id),jsonReader(limited({id:p.id,items:p.items},PAGE)),6];for(const [id,s]of sources)yield [descs[id].entry,new RangeReader(s),0]}
 await publish(dest,async tmp=>{await create(tmp,contents());const check=await openBook(tmp);try{const got=await check.readJSON('notebook.json');if(digest(got)!==digest(meta))throw Error('索引回读不一致');for(const p of book.pages){const test=await check.readJSON(pkey(p.id));if(test.id!==p.id||digest(test.items)!==digest(p.items))throw Error('笔迹回读不一致');}for(const[id,sha]of expected){if(await shaSource(await check.rangeResource(descs[id].entry))!==sha)throw Error('资源校验失败：'+id)}}finally{await check.close()}})
}
export async function migrateV1(src,dest,source){
 if(!source&&await formatOf(src)!=='v1')throw Error('已经是 V2');const original=source?.handle,inspect=()=>original?original.stat({bigint:true}):stat(src,{bigint:true}),stamp=await inspect(),dir=await mkdtemp(join(dirname(dest),'.penbook-migrate-')),outs=new Map(),sources=new Map();let active=null,carry='',parts=[],chars=0,padded=false;
 const hash=original?createHash('sha256'):null;
 async function* pinnedChunks(){
  const size=Number(stamp.size);
  if(!Number.isSafeInteger(size)||size<0)throw Error('无效文件大小');
  for(let pos=0;pos<size;){
   const chunk=Buffer.allocUnsafe(Math.min(CH,size-pos)),{bytesRead}=await original.read(chunk,0,chunk.length,pos);
   if(!bytesRead)throw Error('原件读取不完整');
   const bytes=chunk.subarray(0,bytesRead);hash.update(bytes);
   if(pos===0)await source.firstChunk?.();
   pos+=bytesRead;yield bytes;
  }
 }
 const a=new Assembler(),s=original?Readable.from(pinnedChunks(),{objectMode:false,highWaterMark:CH}):createReadStream(src,{highWaterMark:CH}),
  tokens=s.pipe(parserStream({packKeys:true,streamKeys:false,packStrings:false,streamStrings:true,packNumbers:true,streamNumbers:false}));s.on('error',e=>tokens.destroy(e));
 try{for await(const t of tokens){const {name,value}=t;if(name==='keyValue'&&['__proto__','constructor','prototype'].includes(value))throw Error('不支持的 JSON 键');if(name==='startString'){parts=[];carry='';padded=false;const path=a.path;if(path.length===2&&path[0]==='resources'&&a.key==='data'){const id=path[1];if(outs.has(id))throw Error('资源数据键重复');const file=join(dir,randomUUID());const f=await open(file,'wx');active={id,f,file,chunks:[],len:0};outs.set(id,active)}}
 else if(name==='stringChunk'){if(active){if((padded&&value.length)||/[^A-Za-z0-9+/=]/.test(value))throw Error('无效 Base64');const all=carry+value,n=all.length-all.length%4,seg=all.slice(0,n);if(seg.includes('=')){if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)$/.test(seg))throw Error('无效资源结尾');padded=true}if(n){active.chunks.push(seg);active.len+=seg.length;if(active.len>=CH){await active.f.writeFile(Buffer.from(active.chunks.join(''),'base64'));active.chunks=[];active.len=0}}carry=all.slice(n)}else{chars+=Buffer.byteLength(value);if(chars>48*M)throw Error('V1 非资源内容超过 48 MiB；原文件保留，未迁移');parts.push(value)}}
 else if(name==='endString'){if(active){if(carry)throw Error('资源文本不完整');if(active.len)await active.f.writeFile(Buffer.from(active.chunks.join(''),'base64'));await active.f.close();active=null;a.stringValue('')}else a.stringValue(parts.join(''));parts=[]}
 else{chars+=name==='keyValue'?Buffer.byteLength(value)+8:16;if(chars>48*M)throw Error('V1 页面与元数据超过 48 MiB；原文件保留，未迁移');if(a[name])a[name](value)}}
 const book=a.current;if(!a.done||book?.format!=='penbook'||book.version!==1||!Array.isArray(book.pages)||!book.resources||book.pages.some(p=>!Array.isArray(p.items)))throw Error('原笔记本无效');for(const[id,x]of outs)sources.set(id,await fileSource(x.file));for(const id of Object.keys(book.resources))if(!sources.has(id))throw Error('资源缺少 data：'+id);
 const after=await inspect();if(stamp.dev!==after.dev||stamp.ino!==after.ino||stamp.mtimeNs!==after.mtimeNs||stamp.ctimeNs!==after.ctimeNs||stamp.size!==after.size)throw Error('原件正被修改，已取消迁移');
 await createDoc(dest,book,sources);
 if(source&&hash)source.sha256=hash.digest('hex');
 }finally{s.destroy();tokens.destroy();if(active)await active.f.close().catch(()=>{});for(const x of sources.values())await x.close();await rm(dir,{recursive:true,force:true})}
}

// The existing editor consumes Page.items synchronously. Only an accessed page's
// bounded DEFLATE entry is decoded; the manifest and undo use immutable references.
const lazyPages=new WeakMap(),lazyResources=new WeakMap();
export const pendingPage=p=>{const x=lazyPages.get(p);return x&&!x.items?x.ref:null};
export const pageSearchText=p=>lazyPages.get(p)?.search??'';
export const sourceFor=r=>lazyResources.get(r)?.source;
export const snapshotStub=p=>{const ref=pendingPage(p);return ref?{...omit(p,'items'),items:[],_pbSnapshotRef:ref,_pbSnapshotSearch:pageSearchText(p)}:null};
export async function openDoc(path){
 const h=await openBook(path);try{
 const meta=await h.readJSON('notebook.json');if(meta.format!=='penbook'||meta.version!==2||!Array.isArray(meta.pages)||!meta.pages.length||meta.pages.length>10000)throw Error('无效 V2 索引');
 let revision=h.revision,closed=false,pinId=null;const resMap=new Map(),pageMap=new Map(),touch=new Map(),book={...meta.notebook,format:'penbook',version:1,pages:[],resources:Object.create(null)};
 const deleteOld=protect=>{if(touch.size<2)return;let weight=0;for(const x of [...touch.keys()].reverse()){if(x===protect||x.id===pinId)continue;if(!x.items){touch.delete(x);continue}weight+=x.ref.us;if(weight<16*M&&touch.size<24)continue;if(digest(x.items)===x.digest){x.items=null;touch.delete(x)}}};
 function page(p,ref,search=''){const x={id:p.id,items:null,ref,digest:null,search};
 Object.defineProperty(p,'items',{enumerable:true,configurable:true,get(){if(!x.items){const val=JSON.parse(h.syncData(x.ref,PAGE));if(val.id!==p.id||!Array.isArray(val.items))throw Error('页面数据无效');x.items=val.items;x.digest=digest(x.items)}touch.delete(x);touch.set(x,true);deleteOld(x);return x.items},set(v){x.items=v;touch.set(x,true)}});lazyPages.set(p,x);return p}
 function resource(id,md,ref){const r={...md.metadata};const src={size:md.byteLength,read:async(a,n)=>{if(!Number.isSafeInteger(a)||!Number.isSafeInteger(n)||a<0||n<0||a+n>src.size||n>32*M)throw Error('无效资源读取范围');const f=closed?await fileSource(path):null;const read=f?f.read.bind(f):h.d.read.bind(h.d);try{const head=await read(ref.offset,30);if(head.readUInt32LE(0)!==0x04034b50||ref.method!==0||ref.cs!==src.size)throw Error('资源不是 STORE 条目');return await read(ref.offset+30+head.readUInt16LE(26)+head.readUInt16LE(28)+a,n)}finally{await f?.close()}}};
 Object.defineProperty(r,'data',{enumerable:true,configurable:true,get(){return h.syncData(ref,32*M).toString('base64')}});
 lazyResources.set(r,{source:src,md,ref,id});return r}
 for(const p of meta.pages){if(pageMap.has(p.id))throw Error('重复页面');const ref=h.descriptor(pkey(p.id));pageMap.set(p.id,ref);book.pages.push(page({...p},ref,meta.inkText?.[p.id]??''))}
 for(const [id,md]of Object.entries(meta.resources)){const ref=h.descriptor(md.entry);if(md.byteLength!==ref.us||ref.method!==0)throw Error('资源索引错误');resMap.set(id,{ref,md});book.resources[id]=resource(id,md,ref)}
 const capture=()=>{const resources=Object.create(null),adds=[],desired=new Set(['notebook.json']),pages=[];for(const p of book.pages){const x=lazyPages.get(p),entry=pkey(p.id),ref=pageMap.get(p.id),changedRef=!x||!ref||x.ref.offset!==ref.offset;
 desired.add(entry);
 if(!changedRef&&!x.items)continue;
 // A save plan owns serialized bytes, not a second decoded copy of every dirty page.
 // Track the committed digest even if another edit occurs before save(plan) finishes.
 const value=JSON.stringify(p.items),savedDigest=hash(value);
 if(!changedRef&&savedDigest===x.digest)continue;
 const prefix='{"id":'+JSON.stringify(p.id)+',"items":';
 if(Buffer.byteLength(prefix)+Buffer.byteLength(value)+1>PAGE)throw Error('条目超出安全大小限制，原文件未修改');
 const bytes=Buffer.from(prefix+value+'}');
 adds.push([entry,new RangeReader(baseBytes(bytes)),6]);pages.push([p,entry,savedDigest]);}
 const applied=[];for(const [id,r]of Object.entries(book.resources)){const old=lazyResources.get(r);const data=old?.source??baseSource(r.data);const md=resourceDesc(id,r,data.size);resources[id]=md;desired.add(md.entry);if(!old||old.md.entry!==md.entry||old.ref!==resMap.get(id)?.ref){adds.push([md.entry,new RangeReader(data),0]);applied.push([id,r,md])}}
 const md=metaFor(book,resources);adds.push(['notebook.json',jsonReader(md),6]);const drops=[...pageMap.keys()].map(pkey).concat([...resMap.values()].map(v=>v.md.entry)).filter(n=>!desired.has(n));return {adds,drops,applied,pages,md}};
 return {book,capture,h,pin(id){pinId=id},restore(p){if('_pbSnapshotRef' in p){const ref=p._pbSnapshotRef;delete p._pbSnapshotRef;const search=p._pbSnapshotSearch??'';delete p._pbSnapshotSearch;page(p,ref,search)}return p},
 async save(plan){if(closed)throw Error('笔记本已关闭');const {adds,drops,applied,pages,md}=plan;const result=await transact(path,revision,adds,drops);const fresh=await openBook(path);try{if(fresh.generation!==result.generation)throw Error('存在并发写入，请重新打开');h.d.size=fresh.d.size;revision=fresh.revision;for(const [p,n,savedDigest]of pages){const ref=fresh.descriptor(n);pageMap.set(p.id,ref);const x=lazyPages.get(p);if(x){x.ref=ref;x.digest=savedDigest;x.search=md.inkText?.[p.id]??''}else if(digest(p.items)===savedDigest)page(p,ref,md.inkText?.[p.id]??'')}
 for(const [id,r,md]of applied){const ref=fresh.descriptor(md.entry);resMap.set(id,{ref,md});if(book.resources[id]===r)book.resources[id]=resource(id,md,ref)}
 const alive=new Set(md.pages.map(p=>p.id));for(const id of pageMap.keys())if(!alive.has(id))pageMap.delete(id);for(const id of resMap.keys())if(!(id in md.resources))resMap.delete(id);
 }finally{await fresh.close()}return result},
 source(id){return sourceFor(book.resources[id])},attach(r,source){lazyResources.set(r,{source,md:{},ref:null})},async close(){closed=true;await h.close()}}
 }catch(e){await h.close();throw e}
}
function baseBytes(b){return{size:b.length,read:async(a,n)=>b.subarray(a,a+n)}}
