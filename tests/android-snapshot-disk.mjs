// Mac/Node filesystem only: exercise the bounded streaming algorithm and ZIP64,
// without claiming to exercise Android WebView's origin-private filesystem.
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {mkdtemp,open,rm,mkdir,writeFile,readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {createDoc} from '../src/storage-v2/doc.mjs';
import {openArchive,hex} from '../src/storage-v2/mobile-zip.mjs';
import {CHUNK,blockName,checkedSnapshot,sameBlock,streamAndroidSnapshot} from '../src/storage-v2/mobile-cache.mjs';

const dir=await mkdtemp(join(tmpdir(),'penbook-android-snapshot-disk-'));
const original=join(dir,'synthetic.penbook'),privateFile=join(dir,'private.tmp'),parts=join(dir,'parts');
const pdfMiB=128;
const source={size:pdfMiB*CHUNK+19,async read(at,n){
 const out=Uint8Array.from({length:n},(_,i)=>(at+i)%251);
 if(!at)out.set(new TextEncoder().encode('%PDF-1.7\n'));
 return out;
}};
const book={format:'penbook',version:1,title:'Snapshot bench',
 pages:Array.from({length:250},(_,i)=>({id:'p'+i,width:816,height:1100,items:[],background:{resource:'pdf',page:i}})),
 resources:{pdf:{type:'pdf',name:'Synthetic stream payload.pdf',mime:'application/pdf',data:''}}};
const body=path=>Readable.toWeb(createReadStream(path,{highWaterMark:61639}));
const digest=async path=>{const hash=createHash('sha256');for await(const bytes of createReadStream(path))hash.update(bytes);return hash.digest('hex')};
const measure=async fn=>{const start=performance.now(),value=await fn();return {value,ms:Math.round(performance.now()-start)}};
async function complete(fd,bytes,at){
 for(let off=0;off<bytes.length;){
  const {bytesWritten}=await fd.write(bytes,off,bytes.length-off,at+off);
  assert.ok(bytesWritten);off+=bytesWritten;
 }
}
try{
 await createDoc(original,book,new Map([['pdf',source]]));await mkdir(parts);
 const src=await open(original,'r');
 const size=(await src.stat()).size;
 const baseline=await measure(()=>streamAndroidSnapshot(body(original),size,(bytes,index)=>writeFile(join(parts,blockName(index)),bytes)));
 const fd=await open(privateFile,'wx+');
 try{
  let largest=0,buffer;
  const streamed=await measure(()=>streamAndroidSnapshot(body(original),size,async(bytes,index)=>{
   largest=Math.max(largest,bytes.length);
   if(index===0)buffer=bytes.buffer;
   else assert.equal(bytes.buffer,buffer,'Use one shared block instead of allocating once per MiB');
   await complete(fd,bytes,index*CHUNK);
  },{prior:baseline.value}));
  assert.equal((await fd.stat()).size,size);
  assert.equal(largest,CHUNK);
  assert.ok(streamed.value.every((hash,i)=>sameBlock(hash,baseline.value[i])));
  const cache=checkedSnapshot({size,hashes:streamed.value,async load(i,n){
   const out=new Uint8Array(n);
   for(let off=0;off<n;){
    const {bytesRead}=await fd.read(out,off,n-off,i*CHUNK+off);assert.ok(bytesRead);off+=bytesRead;
   }
   return out;
  },async close(){}});
  const zip=await openArchive(cache);
  try{
   const meta=JSON.parse(new TextDecoder().decode(await zip.verify('notebook.json',true)));
   assert.equal(meta.notebook.title,book.title);assert.equal(meta.pages.length,250);
   const item=zip.source('resources/'+await hex('pdf')+'.pdf');
   assert.equal(item.size,source.size);
   for(const at of [0,2*CHUNK-12,124*CHUNK-16,source.size-36])
    assert.deepEqual(await item.read(at,36),await source.read(at,36));
  }finally{await zip.close();await cache.close();}
  await assert.rejects(streamAndroidSnapshot(body(original),size+1,async()=>{}),/changed while reading/);
  await assert.rejects(streamAndroidSnapshot(body(original),size,async()=>{throw Error('disk full')}),/disk full/);
  const abort=new AbortController();let writes=0;
  await assert.rejects(streamAndroidSnapshot(body(original),size,async()=>{writes++;abort.abort()},{signal:abort.signal}),{name:'AbortError'});
  assert.equal(writes,1);
  assert.equal(await digest(privateFile),await digest(original),'The full ZIP64 snapshot must be byte-identical');
  const blocks=(await readdir(parts)).length;assert.equal(blocks,Math.ceil(size/CHUNK));
  const first=await readFile(join(parts,blockName(0)));
  assert.deepEqual(Uint8Array.from(first.subarray(0,4)),Uint8Array.of(80,75,3,4));
  console.log(JSON.stringify({archiveMiB:(size/CHUNK).toFixed(2),perBlockCacheFiles:blocks,singleCacheFiles:1,macFilesystemMs:{perBlock:baseline.ms,single:streamed.ms},verifiedPageIndex:250,largestWriteBytes:largest}));
 }finally{await fd.close();await src.close();}
}finally{await rm(dir,{recursive:true,force:true})}
