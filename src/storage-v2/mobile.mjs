// All PDF and ZIP I/O is positional and bounded. Never overwrite an existing
// notebook: pages and resources are appended before the verified commit footer.
import {JSON_MAX,bytesSource,encodeDelta,sealDelta,openArchive,hex,ok} from './mobile-zip.mjs';
import {openMobileRange,mobileStamp as stamp,verifyAndroidAppend,needsAndroidSequential} from './mobile-range.mjs';
import {joinRanges,combineWrites} from './mobile-commit.mjs';
const M=1024*1024, WINDOW=M, SMALL=8*M, EDITOR_CACHE=48*M;
const te=new TextEncoder(),td=new TextDecoder('utf-8',{fatal:true}),sources=new WeakMap(),pages=new WeakMap();
export const mobileHooks={
 snapshotStub(p){const s=pages.get(p);return s&&!s.items?{...omit(p,'items'),items:[],_pbSnapshotRef:{key:s.key,bytes:s.bytes,search:s.search},_pbSnapshotSearch:s.search}:null},
 pendingPage:p=>{const s=pages.get(p);return s&&!s.items?s:null},
 sourceFor:r=>sources.get(r)?.src,pageSearchText:p=>pages.get(p)?.search??'',
};
const ab=b=>b.byteOffset===0&&b.byteLength===b.buffer.byteLength?b.buffer:b.slice().buffer;
const omit=(o,...keys)=>Object.fromEntries(Object.keys(o).filter(k=>!keys.includes(k)).map(k=>[k,o[k]]));
export const blobSource=b=>({size:b.size,read:async(a,n)=>new Uint8Array(await b.slice(a,a+n).arrayBuffer())});
function base64(b){let s='';for(let i=0;i<b.length;i+=0x6000)s+=btoa(String.fromCharCode(...b.subarray(i,i+0x6000)));return s}
function from64(s){
 ok(typeof s==='string'&&s.length%4===0,'Invalid base64 resource');
 const size=s.length/4*3-(s.endsWith('==')?2:s.endsWith('=')?1:0);
 return {size,async read(a,n){
  ok(Number.isSafeInteger(a)&&Number.isSafeInteger(n)&&a>=0&&n>=0&&a+n<=size&&n<=8*M,'Invalid inline resource range');
  const block=Math.floor(a/3),last=Math.ceil((a+n)/3),offset=a-block*3;
  const bytes=Uint8Array.from(atob(s.slice(block*4,last*4)),c=>c.charCodeAt(0));
  return bytes.subarray(offset,offset+n);
 }}
}
const readable=x=>JSON.parse(td.decode(x));
const validId=id=>ok(typeof id==='string'&&id.length>0&&id.length<=512&&!['__proto__','constructor','prototype'].includes(id),'Invalid notebook identifier');
const pkey=async id=>'pages/'+await hex(id)+'.json',rkey=async(id,type)=>'resources/'+await hex(id)+(type==='pdf'?'.pdf':'.bin');
const searchable=items=>items.map(i=>i.kind==='shape'&&typeof i.shapeLabel==='string'?[i.text??'',i.shapeLabel].filter(Boolean).join(' '):i.text??'').join(' ');
function registerPage(p,s){
 pages.set(p,s);Object.defineProperty(p,'items',{enumerable:true,configurable:true,get(){if(!s.items){const val=readable(s.bytes);ok(val.id===p.id&&Array.isArray(val.items),'Invalid V2 page');s.items=val.items}return s.items},set(v){s.items=v}});
 return p
}
async function readIndex(h){
 const note=await h.verify('notebook.json',true),meta=readable(note);
 ok(meta?.format==='penbook'&&meta.version===2&&Array.isArray(meta.pages)&&meta.pages.length>0&&meta.pages.length<=10000&&meta.resources&&meta.notebook,'Invalid V2 notebook');
 return {note,meta}
}
const toBook=meta=>({...meta.notebook,version:1,format:'penbook',pages:[],resources:Object.create(null)});
async function batches(items,fn){
 const result=[];for(let i=0;i<items.length;i+=32)result.push(...await Promise.all(items.slice(i,i+32).map(fn)));return result
}
async function unpack(file){
 const h=await openArchive(file);
 try{const {note,meta}=await readIndex(h),book=toBook(meta),keys=new Map([['notebook.json',note]]),names=new Set(['notebook.json']),reads=[];
 let cached=note.length;
 const pageKeys=await batches(meta.pages,async p=>{validId(p.id);return pkey(p.id)});
 for(const [i,p] of meta.pages.entries()){
  const key=pageKeys[i];ok(!names.has(key)&&p.width>=10&&p.height>=10,'Invalid V2 page');names.add(key);
  const e=h.entries.get(key);ok(e,'Missing V2 page');cached+=e.uncompressedSize;
  const state={key,search:meta.inkText?.[p.id]??''};book.pages.push(registerPage({...p},state));
  reads.push({at:e.offset,key,assign:bytes=>{state.bytes=bytes;keys.set(key,bytes)}});
 }
 const resources=Object.entries(meta.resources);
 const resourceKeys=await batches(resources,async([id,r])=>{validId(id);return rkey(id,r.metadata.type)});
 for(const [i,[id,r]] of resources.entries()){
  const name=resourceKeys[i];ok(name===r.entry&&!names.has(name),'Invalid resource key');names.add(name);
  const src=h.source(name);ok(src.size===r.byteLength,'Invalid resource length');
  let image;if(r.metadata.type!=='pdf'){cached+=src.size;reads.push({at:h.entries.get(name).offset,key:name,assign:bytes=>{image=bytes}})}
  const item={...r.metadata};Object.defineProperty(item,'data',{enumerable:true,get:()=>image?base64(image):''});sources.set(item,{src,key:name});
  keys.set(name,src);book.resources[id]=item;
 }
 ok(cached<=EDITOR_CACHE,'此笔记本的笔迹和图片数据超出移动编辑器的内存预算。');
 ok(names.size===h.entries.size,'Unindexed entries; notebook not changed');
 // Append-only ZIP means page order no longer matches disk order. Read in
 // positional order to avoid evicting and re-reading the same adapter chunks.
 reads.sort((a,b)=>a.at-b.at);for(const {key,assign} of reads)assign(await h.verify(key,true));
 return {book,keys,rev:h.rev}
 }finally{await h.close()}
}
const equalBytes=(a,b)=>a===b||b instanceof Uint8Array&&a.length===b.length&&a.every((x,i)=>x===b[i]);
function capture(book){const entries=[],mdPages=[],resources=[],inkText=Object.create(null);let captured=0;
 for(const p of book.pages){validId(p.id);const old=pages.get(p),bytes=old&&!old.items?old.bytes:te.encode(JSON.stringify({id:p.id,items:p.items}));captured+=bytes.length;ok(bytes.length<=JSON_MAX&&captured<=EDITOR_CACHE,'移动编辑器的笔迹和图片数据超出内存预算');entries.push([p.id,bytes,old?.key]);mdPages.push(omit(p,'items'));inkText[p.id]=old&&!old.items?old.search:searchable(p.items)}
 for(const [id,r] of Object.entries(book.resources)){validId(id);const src=sources.get(r)?.src??from64(r.data);resources.push([id,structuredClone(omit(r,'data')),src,r])}
 return {entries,resources,meta:structuredClone({format:'penbook',version:2,notebook:omit(book,'pages','resources','format','version'),pages:mdPages,inkText,resources:Object.create(null)})}
}
async function plan(snapshot,baseline){const changed=new Map(),keys=new Map(),binding=[];let weight=0;const add=async(n,b)=>{ok(!keys.has(n),'Duplicate entry');weight+=b.length;ok(weight<=EDITOR_CACHE,'移动编辑器的笔迹和图片数据超出内存预算');keys.set(n,b);if(!equalBytes(b,baseline?.get(n)))changed.set(n,bytesSource(b))};
 for(const [id,b,key] of snapshot.entries)await add(key??await pkey(id),b);
 for(const [id,metadata,src,resource] of snapshot.resources){const entry=await rkey(id,metadata.type);snapshot.meta.resources[id]={metadata,entry,byteLength:src.size};if(metadata.type!=='pdf'){weight+=src.size;ok(weight<=EDITOR_CACHE,'移动编辑器的笔迹和图片数据超出内存预算')}keys.set(entry,src);if(baseline?.get(entry)!==src){changed.set(entry,src);binding.push({id,entry,resource,metadata})}}
 const index=te.encode(JSON.stringify(snapshot.meta));ok(index.length<=JSON_MAX,'Mobile index exceeds 8 MiB');await add('notebook.json',index);return {keys,changed,binding}
}
const registry=Symbol.for('penbook.v2.mobile.writes'),testRealm={};
async function lock(realm,path,fn){const held=realm[registry]??=new Set(),key=path.normalize('NFC');ok(!held.has(key),'此笔记本正在同步或保存；请稍后重试。');held.add(key);try{return await fn()}finally{held.delete(key)}}
export function mobileStore(adapter,realm=typeof window==='undefined'?testRealm:window,options={}){
 async function read(path){
  const stat=await adapter.stat(path);ok(stat?.type==='file','Notebook not found');
  // Strictly bounded convenience for small files. Above this threshold the
  // bridge MUST provide positional reads and never falls back to readBinary.
  if(stat.size>SMALL)return openMobileRange(adapter,path,options);
  const bytes=new Uint8Array(await adapter.readBinary(path));ok(bytes.length===stat.size&&stamp(await adapter.stat(path))===stamp(stat),'File changed during read');return {...bytesSource(bytes),stamp:stamp(stat),close:async()=>{}}
 }
 const current=async p=>stamp(await adapter.stat(p));
 const pathOf=(p,suffix)=>p.slice(0,p.lastIndexOf('/')+1)+'.penbook-entry-'+crypto.randomUUID()+suffix;
 const remove=async p=>{if(await adapter.exists(p))await adapter.remove(p)};
 const unlocked=async path=>ok(!await adapter.exists(path+'.writing'),'笔记本被另一写入操作锁定。');
 async function append(path,bytes,previous){
  await unlocked(path);const b=await adapter.stat(path);ok(stamp(b)&&b.size===previous,'文件在写入期间有其他更新；保留此前的提交。');
  await adapter.appendBinary(path,ab(bytes));const a=await adapter.stat(path);ok(stamp(a)&&a.size===previous+bytes.length,'无法确认完整追加；保留此前的提交。');return a.size
 }
 // Keep only newly appended bytes on disk; after a save the original
 // read session and already-open PDF ranges remain valid.
 async function createTemporaryParts(path){
  const folder=pathOf(path,'.parts');await adapter.mkdir(folder);
  let size=0,idx=-1,cache,closed=false;
  return {
   get size(){return size},
   async add(bytes){ok(size%WINDOW===0&&bytes.length>0&&bytes.length<=WINDOW,'Invalid temporary chunk');
    await adapter.writeBinary(folder+'/'+(size/WINDOW),ab(bytes));size+=bytes.length;
   },
   async read(a,n){
    ok(!closed&&a>=0&&n>=0&&a+n<=size,'Invalid retained append range');const out=new Uint8Array(n);
    for(let off=0;off<n;){const pos=a+off,i=Math.floor(pos/WINDOW),j=pos-i*WINDOW;
     if(i!==idx){const p=folder+'/'+i,expected=Math.min(WINDOW,size-i*WINDOW);ok((await adapter.stat(p))?.size===expected,'Retained data changed');
      const bytes=new Uint8Array(await adapter.readBinary(p));ok(bytes.length===expected,'Retained data incomplete');cache=bytes;idx=i;
     }
     const take=Math.min(cache.length-j,n-off);out.set(cache.subarray(j,j+take),off);off+=take;
    }return out
   },
   async close(){if(!closed){closed=true;cache=undefined;await adapter.rmdir(folder,true)}}
  };
 }
 async function retainAppend(path,source,base){
  const parts=await createTemporaryParts(path);
  try{for(let off=base;off<source.size;off+=WINDOW)await parts.add(await source.read(off,Math.min(WINDOW,source.size-off)));return parts}
  catch(e){await parts.close();throw e}
 }
 async function persist(path,before,snapshot){
  return lock(realm,path,async()=>{
   await unlocked(path);ok(await current(path)===(before?.stamp??null),'文件已被其他操作更新，未覆盖。请重新打开或另存编辑。');
   const {changed,keys,binding}=await plan(snapshot,before?.keys);if(before&&!changed.size&&keys.size===before.keys.size)return before;
   ok(typeof adapter.appendBinary==='function','This mobile adapter cannot append safely');
   const stage=pathOf(path,'.m4a'),base=before?.size??0,sequential=before?.androidSequential||await needsAndroidSequential(adapter,path,options);
   let delta,final,retained,oldSize=0;
   if(sequential)delta=await createTemporaryParts(path);else await adapter.writeBinary(stage,new ArrayBuffer(0));
   try{
    const buffered=combineWrites(async b=>{if(delta)await delta.add(b);else oldSize=await append(stage,b,oldSize)});
    await encodeDelta(b=>buffered.write(b),base,changed);await buffered.finish();
    delta??=await read(stage);const sealed=await sealDelta(delta,base,before?.rev,keys);
    const tail=bytesSource(sealed.footer),cd=bytesSource(sealed.cd),at=sealed.at;
    const spans=[...(before?[before]:[]),{size:at,read:(a,n)=>delta.read(a,n)},cd,tail],overlay=joinRanges(spans),full=overlay.size;
    const staged=await openArchive(overlay);
    try{ok(staged.entries.size===keys.size&&[...keys.keys()].every(n=>staged.entries.has(n)),'Staged directory mismatch');
     for(const name of changed.keys())await staged.verify(name);
     await unlocked(path);ok(await current(path)===(before?.stamp??null),'文件已被其他操作更新，未覆盖。');
     if(sequential&&full>SMALL)retained=await retainAppend(path,overlay,base);
     // Temporaries were written before the first mutation of the original.
     await unlocked(path);ok(await current(path)===(before?.stamp??null),'文件已被其他操作更新，未覆盖。');
     final=before?path:pathOf(path,'.m4a');if(!before)await adapter.writeBinary(final,new ArrayBuffer(0));
     let len=base;
     for(let pos=base;pos<full-tail.size;){const n=Math.min(WINDOW,full-tail.size-pos);len=await append(final,await overlay.read(pos,n),len);pos+=n}
     if(retained){
      // Older Capacitor Android cannot seek. Stream to the verifier once, but
      // neither write chunks for the old data again nor create a second snapshot.
      const verificationStamp=await current(final);
      await verifyAndroidAppend(adapter,final,len,verificationStamp,[
       ...(before?[{start:before.rev.at,end:before.rev.end,read:(a,n)=>before.read(a,n)}]:[]),
       {start:base,end:len,read:(a,n)=>retained.read(a-base,n)},
      ],options.fetcher);
      await unlocked(path);ok(await current(final)===verificationStamp,'File changed during Android append verification');
      len=await append(final,sealed.footer,len);
      if(!before){await unlocked(path);ok(!await adapter.exists(path),'A notebook already exists here');await adapter.rename(final,path);final=undefined}
      const parts=[...(before?(before.parts??[before]):[]),retained],joined=joinRanges(parts);
      ok(joined.size===len,'Invalid Android committed length');const stampNow=await current(path);ok(stampNow,'Could not confirm the saved notebook still exists');
      const next={...joined,stamp:stampNow,rev:staged.rev,keys,binding,parts,androidSequential:true,async close(){
       await Promise.all(parts.map(p=>p.close()));
      }};
      retained=undefined;return next;
     }
     // Read back staged disk bytes and the existing commit before publishing the
     // footer. A failed/partial append still leaves the prior directory readable.
     const have=await read(final);
     try{
      if(before){const old=await openArchive(have);try{ok(old.rev.hash===before.rev.hash,'Base commit changed while saving')}finally{await old.close()}}
      for(let a=base;a<have.size;){const n=Math.min(WINDOW,have.size-a);ok(await hex(await have.read(a,n))===await hex(await overlay.read(a,n)),'Mobile append verification failed');a+=n}
      ok(await current(final)===have.stamp,'File changed during verification');len=await append(final,sealed.footer,len);
     }finally{await have.close()}
     if(!before){await unlocked(path);ok(!await adapter.exists(path),'A notebook already exists here');await adapter.rename(final,path);final=undefined}
     const stampNow=await current(path);
     const verify=await read(path);
     try{const h=await openArchive(verify);try{ok(h.rev.hash===staged.rev.hash&&h.rev.end===len&&h.rev.end===verify.size&&verify.stamp===stampNow,'Published footer could not be verified')}finally{await h.close()}}
     catch(error){await verify.close();throw error}
     return {...verify,rev:staged.rev,keys,binding};
    }finally{await staged.close()}
   }finally{
    const cleanup=[retained?.close(),delta?.close(),remove(stage)];
    if(final&&final!==path)cleanup.push(remove(final));
    for(const step of await Promise.allSettled(cleanup))if(step.status==='rejected')console.warn('Penbook temporary storage cleanup',step.reason);
   }
  })
 }
 const format=async f=>{const b=await f.read(0,Math.min(4,f.size));return b[0]===80&&b[1]===75?'v2':'v1'};
 async function openDoc(path,checkFormat=false){
 let file=await read(path);try{
 if(checkFormat&&await format(file)!=='v2'){await file.close();return null}
 const liveReader={get size(){return file.size},read:(a,n)=>file.read(a,n)};
 const x=await unpack(liveReader);let before={...file,rev:x.rev,keys:x.keys},closed=false;const book=x.book;return {
  book,pin(){},restore(p){if(p._pbSnapshotRef){const s=p._pbSnapshotRef;delete p._pbSnapshotRef;delete p._pbSnapshotSearch;registerPage(p,{...s,items:undefined})}return p},
  source:id=>sources.get(book.resources[id])?.src,attach:(r,s)=>sources.set(r,{src:s}),capture:()=>capture(book),
  async save(snapshot){ok(!closed,'Notebook closed');const next=await persist(path,before,snapshot);
   if(next!==before){const old=file;file=next;before=next;if(!next.parts)await old.close();
    if(next.binding.length){const h=await openArchive(liveReader);try{
     for(const {id,entry,resource,metadata} of next.binding){const src=h.source(entry);next.keys.set(entry,src);if(book.resources[id]!==resource)continue;
      const image=metadata.type==='pdf'?null:await h.verify(entry,true),item={...metadata};Object.defineProperty(item,'data',{enumerable:true,get:()=>image?base64(image):''});sources.set(item,{src,key:entry});book.resources[id]=item}
    }finally{await h.close()}}
   }
  },async close(){closed=true;await file.close()}
 }}catch(e){await file.close();throw e}
 }
 return {
 async formatOf(path){const s=await read(path);try{return await format(s)}finally{await s.close()}},
 openDoc,
 async readMetadata(path){
  const file=await read(path);try{if(await format(file)!=='v2')return null;
   const h=await openArchive(file);try{const {meta}=await readIndex(h),book=toBook(meta);
    book.pages=meta.pages.map(p=>({...p,items:[],indexedText:meta.inkText?.[p.id]??''}));return book
   }finally{await h.close()}
  }finally{await file.close()}
 },
 async createDoc(path,book){await (await persist(path,null,capture(book))).close()},
 fileSource:read,blobSource
 };
}
