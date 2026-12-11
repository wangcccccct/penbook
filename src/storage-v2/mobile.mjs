// Obsidian DataAdapter only. Never writeBinary over an existing notebook.
// Readers recover the previous complete ZIP64 generation if an append is interrupted.
import {MAX,JSON_MAX,EXPAND_MAX,concat,decode,encode,hex,ok} from './mobile-zip.mjs';
const te=new TextEncoder(), td=new TextDecoder('utf-8',{fatal:true}), sources=new WeakMap();
export const mobileHooks={snapshotStub:()=>null,pendingPage:()=>null,sourceFor:r=>sources.get(r),pageSearchText:()=>''};
const ab=b=>b.byteOffset===0&&b.byteLength===b.buffer.byteLength?b.buffer:b.slice().buffer;
const omit=(o,...keys)=>Object.fromEntries(Object.keys(o).filter(k=>!keys.includes(k)).map(k=>[k,o[k]]));
const asSource=b=>({size:b.byteLength,async read(a,n){ok(Number.isSafeInteger(a)&&Number.isSafeInteger(n)&&a>=0&&n>=0&&a+n<=b.length,'Invalid byte range');return b.subarray(a,a+n)}});
export const blobSource=b=>({size:b.size,read:async(a,n)=>new Uint8Array(await b.slice(a,a+n).arrayBuffer())});
function base64(b){let s='';for(let i=0;i<b.length;i+=0x6000)s+=btoa(String.fromCharCode(...b.subarray(i,i+0x6000)));return s}
function from64(s){ok(typeof s==='string'&&s.length<=Math.ceil(MAX/3)*4,'Resource exceeds mobile limit');return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
const readable=x=>JSON.parse(td.decode(x));
const validId=id=>ok(typeof id==='string'&&id.length>0&&id.length<=512&&!['__proto__','constructor','prototype'].includes(id),'Invalid notebook identifier');
async function unpack(b){const {data,rev}=await decode(b),seen=new Set();const get=k=>{const v=data.get(k);ok(v&&!seen.has(k),'Missing or duplicate V2 entry: '+k);seen.add(k);return v};const meta=readable(get('notebook.json'));
 ok(meta?.format==='penbook'&&meta.version===2&&Array.isArray(meta.pages)&&meta.pages.length>0&&meta.pages.length<=10000&&meta.resources&&meta.notebook,'Invalid V2 notebook');
 const book={...meta.notebook,version:1,format:'penbook',pages:[],resources:Object.create(null)}, hashes=new Map();for(const [name,bytes] of data)hashes.set(name,await hex(bytes));
 for(const page of meta.pages){validId(page.id);const key='pages/'+await hex(page.id)+'.json',p=readable(get(key));ok(p.id===page.id&&Array.isArray(p.items)&&page.width>=10&&page.height>=10,'Invalid V2 page');book.pages.push({...page,items:p.items})}
 for(const [id,r] of Object.entries(meta.resources)){validId(id);const name='resources/'+await hex(id)+(r.metadata.type==='pdf'?'.pdf':'.bin');ok(name===r.entry,'Invalid resource key');const bytes=get(name);ok(bytes.length===r.byteLength,'Invalid resource length');const item={...r.metadata};Object.defineProperty(item,'data',{enumerable:true,get:()=>base64(bytes)});sources.set(item,asSource(bytes));book.resources[id]=item}
 ok(seen.size===data.size,'Unindexed entries; notebook not changed');return {book,hashes,rev}
}
function capture(book){const pages=[],mdPages=[],resources=[],inkText=Object.create(null);let jsonLen=0;
 for(const p of book.pages){validId(p.id);const bytes=te.encode(JSON.stringify({id:p.id,items:p.items}));jsonLen+=bytes.length;ok(bytes.length<=JSON_MAX&&jsonLen<=EXPAND_MAX,'Mobile JSON size limit');pages.push([p.id,bytes]);mdPages.push(omit(p,'items'));inkText[p.id]=p.items.map(i=>i.kind==='shape'&&typeof i.shapeLabel==='string'?[i.text??'',i.shapeLabel].filter(Boolean).join(' '):i.text??'').join(' ')}
 for(const [id,r] of Object.entries(book.resources)){validId(id);const src=sources.get(r)??asSource(from64(r.data));resources.push([id,omit(r,'data'),src])}
 // Freeze the metadata now, not after another edit or sync callback.
 return {pages,resources,meta:structuredClone({format:'penbook',version:2,notebook:omit(book,'pages','resources','format','version'),pages:mdPages,inkText,resources:Object.create(null)})}
}
async function plan(snapshot,baseline){const changed=new Map(),hashes=new Map();let length=0;const add=async(n,b)=>{ok(!hashes.has(n),'Duplicate notebook entry');length+=b.length;ok(length<=EXPAND_MAX,'Mobile expansion limit');const hash=await hex(b);hashes.set(n,hash);if(baseline?.get(n)!==hash)changed.set(n,b)};
 for(const [id,b] of snapshot.pages)await add('pages/'+await hex(id)+'.json',b);
 for(const [id,metadata,src] of snapshot.resources){ok(src.size<=MAX,'Mobile resource exceeds 32 MiB');const entry='resources/'+await hex(id)+(metadata.type==='pdf'?'.pdf':'.bin');snapshot.meta.resources[id]={metadata,entry,byteLength:src.size};await add(entry,await src.read(0,src.size))}
 const index=te.encode(JSON.stringify(snapshot.meta));ok(index.length<=JSON_MAX,'Mobile index exceeds 8 MiB');await add('notebook.json',index);return {hashes,changed}
}
const sizeCheck=n=>ok(Number.isSafeInteger(n)&&n>=0&&n<=MAX,'此笔记本超过移动端 32 MiB 读写上限；原件未被替换，请在桌面端打开。');
export async function readMobile(adapter,path){const stat=await adapter.stat(path);ok(stat?.type==='file','Notebook not found');sizeCheck(stat.size);const b=new Uint8Array(await adapter.readBinary(path));sizeCheck(b.length);const after=await adapter.stat(path);ok(after?.mtime===stat.mtime&&after?.size===stat.size&&b.length===stat.size,'File changed during read');return b}
const registry=Symbol.for('penbook.v2.mobile.writes'),testRealm={};
async function lock(realm,path,fn){const held=realm[registry]??=new Set(),key=path.normalize('NFC');ok(!held.has(key),'此笔记本正在同步或保存；请稍后重试。');held.add(key);try{return await fn()}finally{held.delete(key)}}
export function mobileStore(adapter,realm=typeof window==='undefined'?testRealm:window){const read=path=>readMobile(adapter,path);
 async function persist(path,before,snapshot){
  return lock(realm,path,async()=>{
   const unlocked=async()=>ok(!await adapter.exists(path+'.writing'),'笔记本被另一写入操作锁定。');
   async function check(expected){await unlocked();if(expected){const b=await read(path);ok(await hex(b)===expected,'文件已被其他操作更新，未覆盖。请重新打开或另存编辑。');return b}ok(!await adapter.exists(path),'A notebook already exists here');return new Uint8Array()}
   const original=await check(before?.hash);const {changed,hashes}=await plan(snapshot,before?.hashes);
   if(before&&!changed.size&&hashes.size===before.hashes.size)return before;
   const {body,tail}=await encode(original.length,before?.rev,changed,new Set(hashes.keys()));const staged=concat(original,body,tail);
   const verified=await unpack(staged);ok(verified.hashes.size===hashes.size&&[...hashes].every(([name,h])=>verified.hashes.get(name)===h),'Staged notebook verification failed');
   const finalHash=await hex(staged);
   if(before){const bodyHash=await hex(staged.subarray(0,staged.length-tail.length));await check(before.hash);ok(typeof adapter.appendBinary==='function','This mobile adapter cannot append safely');
    for(let off=0;off<body.length;off+=1024*1024){await unlocked();await adapter.appendBinary(path,ab(body.subarray(off,off+1024*1024)))}
    await check(bodyHash);await adapter.appendBinary(path,ab(tail));await check(finalHash)
   }else{const tmp=path.slice(0,path.lastIndexOf('/')+1)+'.penbook-entry-'+crypto.randomUUID()+'.tmp';try{await adapter.writeBinary(tmp,ab(staged));ok(await hex(await read(tmp))===finalHash,'New file failed read-back');await check();await adapter.rename(tmp,path);await check(finalHash)}finally{if(await adapter.exists(tmp))await adapter.remove(tmp)}}
   return {hash:finalHash,rev:verified.rev,hashes}
  })
 }
 return {async openDoc(path){const b=await read(path),x=await unpack(b);let before={rev:x.rev,hash:await hex(b),hashes:x.hashes},closed=false;const book=x.book;return {book,pin(){},restore:p=>p,source:id=>sources.get(book.resources[id]),attach:(r,s)=>sources.set(r,s),capture:()=>capture(book),async save(snapshot){ok(!closed,'Notebook closed');before=await persist(path,before,snapshot)},async close(){closed=true}}},
  async createDoc(path,book){await persist(path,null,capture(book))},async fileSource(path){return asSource(await read(path))},blobSource};
}
