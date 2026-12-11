// All PDF and ZIP I/O is positional and bounded. Never overwrite an existing
// notebook: pages and resources are appended before the verified commit footer.
import {JSON_MAX,bytesSource,encodeDelta,sealDelta,openArchive,hex,ok} from './mobile-zip.mjs';
import {openMobileRange,mobileStamp as stamp} from './mobile-range.mjs';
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
function from64(s){ok(typeof s==='string','Invalid base64 resource');return bytesSource(Uint8Array.from(atob(s),c=>c.charCodeAt(0)))}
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
function capture(book){const entries=[],mdPages=[],resources=[],inkText=Object.create(null);
 for(const p of book.pages){validId(p.id);const old=pages.get(p),bytes=old&&!old.items?old.bytes:te.encode(JSON.stringify({id:p.id,items:p.items}));ok(bytes.length<=JSON_MAX,'Mobile single-page JSON size limit');entries.push([p.id,bytes]);mdPages.push(omit(p,'items'));inkText[p.id]=old&&!old.items?old.search:searchable(p.items)}
 for(const [id,r] of Object.entries(book.resources)){validId(id);const src=sources.get(r)?.src??from64(r.data);resources.push([id,structuredClone(omit(r,'data')),src,r])}
 return {entries,resources,meta:structuredClone({format:'penbook',version:2,notebook:omit(book,'pages','resources','format','version'),pages:mdPages,inkText,resources:Object.create(null)})}
}
async function plan(snapshot,baseline){const changed=new Map(),keys=new Map(),binding=[];let weight=0;const add=async(n,b)=>{ok(!keys.has(n),'Duplicate entry');weight+=b.length;ok(weight<=EDITOR_CACHE,'移动编辑器的笔迹和图片数据超出内存预算');keys.set(n,b);if(!equalBytes(b,baseline?.get(n)))changed.set(n,bytesSource(b))};
 for(const [id,b] of snapshot.entries)await add(await pkey(id),b);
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
 async function persist(path,before,snapshot){
  return lock(realm,path,async()=>{
   await unlocked(path);ok(await current(path)===(before?.stamp??null),'文件已被其他操作更新，未覆盖。请重新打开或另存编辑。');
   const {changed,keys,binding}=await plan(snapshot,before?.keys);if(before&&!changed.size&&keys.size===before.keys.size)return before;
   ok(typeof adapter.appendBinary==='function','This mobile adapter cannot append safely');
   const stage=pathOf(path,'.m4a'),base=before?.size??0;
   let delta,final,oldSize=0;await adapter.writeBinary(stage,new ArrayBuffer(0));
   try{
    await encodeDelta(async chunk=>{
     for(let a=0;a<chunk.length;a+=WINDOW)oldSize=await append(stage,chunk.subarray(a,a+WINDOW),oldSize)
    },base,changed);
    delta=await read(stage);const sealed=await sealDelta(delta,base,before?.rev,keys);
    const tail=bytesSource(sealed.footer),cd=bytesSource(sealed.cd),at=sealed.at;
    const spans=[...(before?[before]:[]),{size:at,read:(a,n)=>delta.read(a,n)},cd,tail],full=spans.reduce((n,s)=>n+s.size,0);
    const overlay={size:full,async read(a,n){const b=new Uint8Array(n);let off=0;for(const s of spans){if(a>=s.size){a-=s.size;continue}const k=Math.min(n-off,s.size-a);b.set(await s.read(a,k),off);off+=k;a=0;if(off===n)return b}throw Error('Invalid overlay range')}};
    const staged=await openArchive(overlay);
    try{ok(staged.entries.size===keys.size&&[...keys.keys()].every(n=>staged.entries.has(n)),'Staged directory mismatch');
     for(const name of changed.keys())await staged.verify(name);
     await unlocked(path);ok(await current(path)===(before?.stamp??null),'文件已被其他操作更新，未覆盖。');
     final=before?path:pathOf(path,'.m4a');if(!before)await adapter.writeBinary(final,new ArrayBuffer(0));
     let len=base;
     for(let pos=base;pos<full-tail.size;){const n=Math.min(WINDOW,full-tail.size-pos);len=await append(final,await overlay.read(pos,n),len);pos+=n}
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
   }finally{await delta?.close();await remove(stage);if(final&&final!==path)await remove(final)}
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
   if(next!==before){const old=file;file=next;before=next;await old.close();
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
