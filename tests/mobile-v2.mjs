import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,stat,appendFile,rename,unlink,access} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';import {randomBytes} from 'node:crypto';
import {mobileStore,readMobile} from '../src/storage-v2/mobile.mjs';import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const dir=await mkdtemp(join(tmpdir(),'pb-v2-mob-test-')),path='notebook.penbook',p=n=>join(dir,n),real=p(path);const exists=async n=>{try{await access(p(n));return true}catch{return false}};
const a={exists,stat:async n=>{if(!await exists(n))return null;const x=await stat(p(n));return {type:'file',size:x.size,mtime:x.mtimeMs}},readBinary:async n=>Uint8Array.from(await readFile(p(n))).buffer,writeBinary:async(n,b)=>writeFile(p(n),Buffer.from(b)),appendBinary:async(n,b)=>appendFile(p(n),Buffer.from(b)),rename:async(x,y)=>rename(p(x),p(y)),remove:async n=>unlink(p(n))};
const api=mobileStore(a,globalThis),pdf=randomBytes(123456),book={title:'手机兼容',format:'penbook',version:1,pages:[{width:800,height:1100,id:'page1',title:'甲',items:[],background:{resource:'pdf'}}],resources:{pdf:{type:'pdf',data:pdf.toString('base64'),mime:'application/pdf',name:'sample.pdf'}}};
try{
 await createDoc(real,book);const s=await api.openDoc(path),stale=await api.openDoc(path),orig=await readFile(real);assert.equal(s.book.title,'手机兼容');assert.deepEqual(Buffer.from(await s.source('pdf').read(0,pdf.length)),pdf);
 s.book.pages[0].items.push({kind:'text',id:'first',text:'中文'});const plan=s.capture();s.book.pages[0].items[0].text='later';await s.save(plan);
 const committed=await openDoc(real);assert.equal(committed.book.pages[0].items[0].text,'中文');assert.deepEqual(Buffer.from(await committed.source('pdf').read(0,pdf.length)),pdf);await committed.close();
 let bytes=await readFile(real);assert.ok(bytes.subarray(0,orig.length).equals(orig));assert.ok(bytes.length-orig.length<pdf.length);await assert.rejects(()=>stale.save(stale.capture()),/其他操作/);await stale.close();
 await s.save(s.capture());const old=await openDoc(real);old.book.title='Mac edit';await old.save(old.capture());await old.close();await assert.rejects(()=>s.save(s.capture()),/其他操作/);
 const s2=await api.openDoc(path);assert.equal(s2.book.title,'Mac edit');s2.book.title='interrupt';const append=a.appendBinary;let writes=0;a.appendBinary=async(n,b)=>{if(++writes===2){await append(n,b.slice(0,40));throw Error('test power failure')}return append(n,b)};
 await assert.rejects(()=>s2.save(s2.capture()),/test power/);a.appendBinary=append;const restored=await api.openDoc(path);assert.equal(restored.book.title,'Mac edit');restored.book.title='recovered';await restored.save(restored.capture());const dr=await openDoc(real);assert.equal(dr.book.title,'recovered');await dr.close();
 const key=Symbol.for('penbook.v2.mobile.writes');globalThis[key].add(path);await assert.rejects(()=>restored.save(restored.capture()),/正在同步/);globalThis[key].delete(path);
 await api.createDoc('fresh.penbook',book);const fr=await openDoc(p('fresh.penbook'));assert.equal(fr.book.title,'手机兼容');await fr.close();await assert.rejects(()=>api.createDoc('fresh.penbook',book),/already exists/);
 let reads=0;await assert.rejects(()=>readMobile({stat:async()=>({type:'file',size:32*1024*1024+1}),readBinary:async()=>{reads++;throw Error()}},path),/32 MiB/);assert.equal(reads,0);
 await Promise.all([s,s2,restored].map(doc=>doc.close()));console.log('PASS desktop ↔ mobile creation, incremental saving, frozen snapshot, PDF preservation, conflicting edits, shared write lock, crash before footer and recovery, bounded public adapter');
}finally{await rm(dir,{recursive:true,force:true})}
