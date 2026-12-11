// Direct filesystem/codec test; no Obsidian, Android, iOS, or browser host.
import assert from 'node:assert/strict';
import {mkdtemp,open,rm,appendFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
import {openArchive} from '../src/storage-v2/mobile-zip.mjs';
const M=1024*1024, dir=await mkdtemp(join(tmpdir(),'penbook-zip64-range-disk-')),path=join(dir,'book.penbook');
try{
 const book={format:'penbook',version:1,title:'范围',pages:Array.from({length:400},(_,i)=>({id:'pg-'+i,width:800,height:1100,items:[],title:String(i)})),resources:{pdf:{type:'pdf',name:'opaque test payload.pdf',mime:'application/pdf',data:''}}};
 const resource={size:76*M,read:async(a,n)=>new Uint8Array(n).fill(Math.floor(a/M)%10)};
 await createDoc(path,book,new Map([['pdf',resource]]));
 const editor=await openDoc(path);editor.book.pages.reverse();editor.book.title='更名';
 editor.book.pages[0].items.push({id:'note',kind:'text',text:'末页调整'});await editor.save(editor.capture());await editor.close();
 await appendFile(path,new Uint8Array(5200).fill(0x32));
 const fs=await open(path,'r');try{
  const size=(await fs.stat()).size;let bytes=0;
  const range={size,async read(at,n){const b=new Uint8Array(n);let off=0;while(off<n){const result=await fs.read(b,off,n-off,at+off);assert.ok(result.bytesRead);off+=result.bytesRead}bytes+=n;return b}};
  const zip=await openArchive(range);
  try{
   assert.ok(zip.rev.end<size);assert.equal(zip.rev.gen,2);
   const meta=JSON.parse(new TextDecoder().decode(await zip.verify('notebook.json',true)));
   assert.equal(meta.notebook.title,'更名');assert.equal(meta.pages[0].id,'pg-399');assert.equal(meta.inkText['pg-399'],'末页调整');
   assert.ok(bytes<512*1024);console.log(JSON.stringify({archiveMiB:(size/M).toFixed(2),metadataBytesRead:bytes,verifiedPreviousGeneration:true}));
  }finally{await zip.close()}
 }finally{await fs.close()}
}finally{await rm(dir,{recursive:true,force:true})}
