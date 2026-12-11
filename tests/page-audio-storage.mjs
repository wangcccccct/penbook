import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,writeFile,readFile,rename,stat,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as current from '../src/storage-v2/doc.mjs';
const output=await build({stdin:{contents:"export * from './src/model';export * from './src/page-audio';export * from './src/page-audio-session';export * from './src/history';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const api=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'));
const old=process.env.PENBOOK_PREVIOUS_DOC?await import(pathToFileURL(process.env.PENBOOK_PREVIOUS_DOC)):current;
const dir=await mkdtemp(join(tmpdir(),'penbook-audio-storage-'));
const id='deadbeef-1234-4432-9234-123456789abc';
const bytes=new Uint8Array([26,69,223,163,12,17]);
const ref=api.draftAudioRecord(id,new Blob([bytes],{type:'audio/webm'}),789,86);
let reads=0;
try{
 const v1=api.newBook('旧版笔记');
 const encoded=JSON.stringify(v1),input=join(dir,'v1.penbook'),output=join(dir,'v2.penbook');
 const path=join(dir,'recognized.webm');
 await writeFile(input,encoded);await writeFile(path,bytes);
 await old.migrateV1(input,output);const editing=await current.openDoc(output);
 try{
  const page=editing.book.pages[0];assert.equal(page.audio,undefined);
  const undo=current.snapshotStub(page);page.audio=[ref];await editing.save(editing.capture());
  { const s=await old.openDoc(output);try{assert.deepEqual(s.book.pages[0].audio,[ref]);}finally{await s.close()} }
  const undone=structuredClone(undo);editing.book.pages[0]=undone;editing.restore(undone);await editing.save(editing.capture());
  assert.equal(editing.book.pages[0].audio,undefined);assert.equal((await stat(path)).size,bytes.length);
  editing.book.pages[0].audio=[ref];await editing.save(editing.capture());
 } finally{await editing.close()}
 const moved=join(dir,'renamed.penbook');await rename(output,moved);
 const reopened=await current.openDoc(moved);
 try{
   const [page]=reopened.book.pages;assert.deepEqual(api.pageRecordings(page),[ref]);assert.equal(reopened.book.resources[ref.id],undefined);
   const io=async (p,n)=>{reads++;assert.equal(p,ref.path);assert.equal(n,bytes.length);const b=await readFile(path);return new Uint8Array(b).buffer};
   assert.equal(reads,0);assert.ok(await api.readForLocalPlayback(ref,io));
   await rename(path,join(dir,'renamed.webm'));
   assert.equal(await api.readForLocalPlayback(ref,async()=>undefined),undefined);
   assert.equal(await api.readForLocalPlayback({...ref,path:'../untrusted.webm'},io),undefined);
   assert.equal(await api.readForLocalPlayback({...ref,bytes:32*1024*1024+1},io),undefined);
   assert.equal(reads,1);
   const v1WithAudio=JSON.stringify({...v1,pages:[{...v1.pages[0],audio:[ref]}]});
   assert.deepEqual(api.parseBook(v1WithAudio).pages[0].audio,[ref]);
 }finally{await reopened.close();}
 assert.equal(await readFile(input,'utf8'),encoded);assert.ok((await readdir(dir)).includes('renamed.webm'));
 console.log('PASS V1/V2 optional audio metadata: old read, V2 undo/reopen, no embedded bytes, notebook rename works, missing attachment safe, untrusted/oversize path never read.');
}finally{await rm(dir,{recursive:true,force:true})}
