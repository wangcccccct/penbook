import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,stat,appendFile,rename,unlink,access,open,copyFile,mkdir} from 'node:fs/promises';
import {createReadStream} from 'node:fs';import {Readable} from 'node:stream';
import {join} from 'node:path';import {tmpdir} from 'node:os';import {PDFDocument} from 'pdf-lib';
import {randomBytes,createHash} from 'node:crypto';
import {mobileStore} from '../src/storage-v2/mobile.mjs';import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const dir=await mkdtemp(join(tmpdir(),'pb-v2-mob-test-')),path='notebook.penbook',p=n=>join(dir,n),real=p(path);const exists=async n=>{try{await access(p(n));return true}catch{return false}};
let fullReads=0,peak=0,copies=0;
const a={exists,mkdir:n=>mkdir(p(n)),rmdir:(n,recursive)=>rm(p(n),{recursive,force:true}),getResourcePath:n=>'capacitor://localhost/'+encodeURIComponent(n),copy:async(x,y)=>{copies++;await copyFile(p(x),p(y))},stat:async n=>{if(!await exists(n))return null;const x=await stat(p(n));return {type:'file',size:x.size,mtime:x.mtimeMs}},readBinary:async n=>{const f=await stat(p(n));assert.ok(f.size<=8*1024*1024,'whole file read');fullReads++;return Uint8Array.from(await readFile(p(n))).buffer;},writeBinary:async(n,b)=>writeFile(p(n),Buffer.from(b)),appendBinary:async(n,b)=>appendFile(p(n),Buffer.from(b)),rename:async(x,y)=>rename(p(x),p(y)),remove:async n=>unlink(p(n))};
const ranged=async(url,opts)=>{
 const n=decodeURIComponent(new URL(url).pathname.slice(1)),size=(await stat(p(n))).size;
 const [,a,b]=opts.headers.Range.match(/^bytes=(\d+)-(\d+)$/).map(Number),length=b-a+1;peak=Math.max(peak,length);
 assert.ok(length<=1024*1024);const f=await open(p(n),'r');
 try{const out=new Uint8Array(length);assert.equal((await f.read(out,0,length,a)).bytesRead,length);return new Response(out,{status:206,headers:{'Content-Range':`bytes ${a}-${b}/${size}`,'Content-Length':String(length)}})}finally{await f.close()}
};
const android=async (url,opts)=>{
 assert.equal(opts.headers,undefined,'never trust Android 206');
 const n=decodeURIComponent(new URL(url).pathname.slice(1)),s=await stat(p(n));
 return new Response(Readable.toWeb(createReadStream(p(n),{highWaterMark:128*1024})),{status:200,headers:{'Content-Length':String(s.size)}})
};
const iphone=async(url,opts)=>new URL(url).pathname.endsWith('.m4a')?ranged(url,opts):new Response('legacy refuses non-media',{status:200});
const api=mobileStore(a,globalThis,{fetcher:ranged}),pdf=randomBytes(123456),book={title:'手机兼容',format:'penbook',version:1,pages:[{width:800,height:1100,id:'page1',title:'甲',items:[],background:{resource:'pdf'}}],resources:{pdf:{type:'pdf',data:pdf.toString('base64'),mime:'application/pdf',name:'sample.pdf'}}};
try{
 await createDoc(real,book);const s=await api.openDoc(path),stale=await api.openDoc(path),orig=await readFile(real);assert.equal(s.book.title,'手机兼容');assert.deepEqual(Buffer.from(await s.source('pdf').read(0,pdf.length)),pdf);
 s.book.pages[0].items.push({kind:'text',id:'first',text:'中文'});const plan=s.capture();s.book.pages[0].items[0].text='later';await s.save(plan);
 const committed=await openDoc(real);assert.equal(committed.book.pages[0].items[0].text,'中文');assert.deepEqual(Buffer.from(await committed.source('pdf').read(0,pdf.length)),pdf);await committed.close();
 let bytes=await readFile(real);assert.ok(bytes.subarray(0,orig.length).equals(orig));assert.ok(bytes.length-orig.length<pdf.length);await assert.rejects(()=>stale.save(stale.capture()),/其他操作/);await stale.close();
 await s.save(s.capture());const old=await openDoc(real);old.book.title='Mac edit';await old.save(old.capture());await old.close();await assert.rejects(()=>s.save(s.capture()),/其他操作/);
 const s2=await api.openDoc(path);assert.equal(s2.book.title,'Mac edit');s2.book.title='interrupt';const append=a.appendBinary;let writes=0;a.appendBinary=async(n,b)=>{if(++writes===2){await append(n,b.slice(0,40));throw Error('test power failure')}return append(n,b)};
 await assert.rejects(()=>s2.save(s2.capture()),/test power/);a.appendBinary=append;const restored=await api.openDoc(path);assert.equal(restored.book.title,'Mac edit');restored.book.title='recovered';await restored.save(restored.capture());const dr=await openDoc(real);assert.equal(dr.book.title,'recovered');await dr.close();
 const key=Symbol.for('penbook.v2.mobile.writes');globalThis[key].add(path);await assert.rejects(()=>restored.save(restored.capture()),/正在同步/);globalThis[key].delete(path);
 await api.createDoc('fresh.penbook',book);const fr=await openDoc(p('fresh.penbook'));assert.equal(fr.book.title,'手机兼容');await fr.close();await assert.rejects(()=>api.createDoc('fresh.penbook',book),/其他操作/);
 const bigpdf=await PDFDocument.create();bigpdf.addPage([612,792]);await bigpdf.attach(randomBytes(70*1024*1024),'padding.bin');const giant=await bigpdf.save();assert.ok(giant.byteLength>64*1024*1024);
 const bigName='big.penbook',big={...book,resources:{pdf:{...book.resources.pdf,data:Buffer.from(giant).toString('base64')}}};
 await createDoc(p(bigName),big);
 for(const [name,settings] of [['Android',{android:true,fetcher:android}],['iOS',{iOS:true,fetcher:iphone}]]){
   const readMode=mobileStore(a,globalThis,settings),origSize=(await stat(p(bigName))).size,live=await readMode.openDoc(bigName);
   live.book.pages[0].items.push({id:name,kind:'text',text:name+' save'});await live.save(live.capture());
   assert.deepEqual(Buffer.from(await live.source('pdf').read(giant.length-4096,4096)),Buffer.from(giant.subarray(giant.length-4096)));
   await live.close();
   const reader=await openDoc(p(bigName));assert.equal(reader.book.pages[0].items.at(-1).text,name+' save');assert.ok((await stat(p(bigName))).size-origSize<64*1024);await reader.close();
 }
 assert.ok(peak<=1024*1024&&copies>0,'bounded reader; iOS native copy fallback exercised');
 const sha=new Uint8Array(createHash('sha256').update(giant).digest());
 const verify=await mobileStore(a,globalThis,{iOS:true,fetcher:iphone}).openDoc(bigName);
 const hash=createHash('sha256'),slices=verify.source('pdf');
 for(let pos=0;pos<slices.size;pos+=1024*1024)hash.update(await slices.read(pos,Math.min(1024*1024,slices.size-pos)));
 assert.deepEqual(new Uint8Array(hash.digest()),sha);await verify.close();
 const from=await api.openDoc(path),fromBig=await api.openDoc(bigName);const linked=fromBig.book.resources.pdf;
 from.book.resources.second=linked;await from.save(from.capture());await fromBig.close();
 assert.deepEqual(Buffer.from(await from.source('second').read(123,17)),Buffer.from(giant.subarray(123,140)));await from.close();
 const noRange=mobileStore(a,globalThis,{fetcher:async()=>new Response(null,{status:200})});
 await assert.rejects(()=>noRange.openDoc(bigName),/Bounded mobile/);
 const good=await mobileStore(a,globalThis,{android:true,fetcher:android}).openDoc(bigName);good.book.title='recover large';let seq=0;const writer=a.appendBinary;
 a.appendBinary=async(n,b)=>{if(n===bigName&&++seq===2){await writer(n,b.slice(0,73));throw Error('large simulated power loss')}return writer(n,b)};
 await assert.rejects(()=>good.save(good.capture()),/power loss/);a.appendBinary=writer;await good.close();
 const after=await mobileStore(a,globalThis,{iOS:true,fetcher:iphone}).openDoc(bigName);assert.equal(after.book.title,book.title);assert.equal(after.book.pages[0].items.at(-1).text,'iOS save');await after.close();
 console.log(JSON.stringify({pdfMiB:(giant.length/1024/1024).toFixed(2),maxRange:peak,wholeReadsForSmallFiles:fullReads,iosSnapshots:copies}));
 await Promise.all([s,s2,restored].map(doc=>doc.close()));console.log('PASS desktop ↔ mobile creation, incremental saving, frozen snapshot, PDF preservation, conflicting edits, shared write lock, crash before footer and recovery, bounded public adapter');
}finally{await rm(dir,{recursive:true,force:true})}
