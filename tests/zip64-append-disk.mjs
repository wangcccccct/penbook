// Run the portable commit/stream algorithms against Mac filesystem handles.
// This test never constructs or imitates an Obsidian / Capacitor host.
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {mkdtemp,open,rm,appendFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {BLOCK,checkStream,joinRanges,combineWrites} from '../src/storage-v2/mobile-commit.mjs';
import {openArchive,encodeDelta,sealDelta,bytesSource} from '../src/storage-v2/mobile-zip.mjs';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const dir=await mkdtemp(join(tmpdir(),'penbook-append-disk-')),path=join(dir,'book.penbook');
try{
 const book={title:'安全版本',format:'penbook',version:1,pages:[{id:'a',width:800,height:1100,items:[]}],resources:{pdf:{type:'pdf',name:'opaque.pdf',data:'',mime:'application/pdf'}}};
 const initial={size:40*BLOCK,read:async(a,n)=>new Uint8Array(n).fill(77)};
 await createDoc(path,book,new Map([['pdf',initial]]));
 const fd=await open(path,'r+');try{
  const size=(await fd.stat()).size;const original={size,async read(a,n){const b=new Uint8Array(n);assert.equal((await fd.read(b,0,n,a)).bytesRead,n);return b}};
  const h=await openArchive(original),meta=JSON.parse(new TextDecoder().decode(await h.verify('notebook.json',true))),newTitle='新版本';
  meta.notebook.title=newTitle;
  const parts=[],buffered=combineWrites(async b=>{assert.ok(b.length<=BLOCK);parts.push(bytesSource(b.slice()))});
  const changed=new Map([['notebook.json',bytesSource(new TextEncoder().encode(JSON.stringify(meta)))]]);
  await encodeDelta(b=>buffered.write(b),size,changed);await buffered.finish();assert.equal(parts.length,1);
  const delta=joinRanges(parts),sealed=await sealDelta(delta,size,h.rev,h.entries);
  const staged=joinRanges([original,{size:sealed.at,read:(a,n)=>delta.read(a,n)},bytesSource(sealed.cd),bytesSource(sealed.footer)]);
  const oldSeal={start:h.rev.at,end:h.rev.end,read:(a,n)=>original.read(a,n)};
  const footerAt=staged.size-sealed.footer.length,deltaLen=footerAt-size;
  await h.close();
  const modelStream=()=>Readable.toWeb(createReadStream(path,{highWaterMark:13_103}));
  const verifySuffix=()=>checkStream(modelStream(),footerAt,[oldSeal,{start:size,end:footerAt,read:(a,n)=>staged.read(a,n)}]);
  const b=await staged.read(size,deltaLen);await appendFile(path,b);
  await verifySuffix();
  const mutated=Uint8Array.of(b[5]^255);await fd.write(mutated,0,1,size+5);
  await assert.rejects(verifySuffix,/previous version retained/);
  const previous=await openDoc(path);assert.equal(previous.book.title,book.title);await previous.close();
  await fd.write(b,0,b.length,size);
  await verifySuffix();
  // Simulate power loss at each footer boundary: the previous committed
  // generation is still visible until the remaining marker bytes are written.
  await appendFile(path,sealed.footer.subarray(0,77));
  const beforeComplete=await openDoc(path);assert.equal(beforeComplete.book.title,book.title);await beforeComplete.close();
  await appendFile(path,sealed.footer.subarray(77));
  const next=await openDoc(path);assert.equal(next.book.title,newTitle);
  assert.equal((await next.source('pdf').read(20*BLOCK,1))[0],77);await next.close();
  assert.equal((await readFile(path)).length,staged.size);
  console.log(JSON.stringify({archiveMiB:(staged.size/BLOCK).toFixed(2),deltaBytes:staged.size-size,zipChunks:parts.length,corruptionRejected:true,priorGenerationAfterPartialFooter:true}));
 }finally{await fd.close()}
}finally{await rm(dir,{recursive:true,force:true})}
