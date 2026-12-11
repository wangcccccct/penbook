// Direct Mac filesystem chunks and native streams, never a simulated mobile host.
import assert from 'node:assert/strict';
import {mkdtemp,open,readFile,mkdir,rm,writeFile,access} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {CHUNK,blockHash,blockName,checkedSnapshot,exactChunk} from '../src/storage-v2/mobile-cache.mjs';
const tmp=await mkdtemp(join(tmpdir(),'penbook-checked-chunks-'));
function diskStream(path){return Readable.toWeb(createReadStream(path,{highWaterMark:32871}))}
const initial=Buffer.alloc(CHUNK*2+27);for(let i=0;i<initial.length;i++)initial[i]=i%251;
const source=join(tmp,'original.penbook');await writeFile(source,initial);
const exists=async path=>{try{await access(path);return true}catch{return false}};
async function snapshot(name,onLoad=async()=>{}){
 const dir=join(tmp,name),bytes=await readFile(source);await mkdir(dir);
 const hashes=[];
 for(let a=0;a<bytes.length;a+=CHUNK){const part=bytes.subarray(a,a+CHUNK);await writeFile(join(dir,blockName(hashes.length)),part);hashes.push(await blockHash(part))}
 return {dir,size:bytes.length,hashes,load:async(i,n)=>{await onLoad(i);return exactChunk(diskStream(join(dir,blockName(i))),n)},close:async()=>rm(dir,{recursive:true})}
}
try{
 const first=await snapshot('first');
 const tail=join(first.dir,blockName(2));await writeFile(tail,Buffer.from([1,2,3]));
 await assert.rejects(()=>exactChunk(diskStream(tail),27),/3 bytes, expected 27/);
 await assert.rejects(()=>exactChunk(diskStream(join(first.dir,blockName(0))),27),/more bytes/);
 let rebuilt=0;
 const range=checkedSnapshot(first,{repair:()=>{rebuilt++;return snapshot('fresh')}});
 const previews=await Promise.all([range.read(CHUNK-7,13),range.read(2*CHUNK-9,36),range.read(0,21)]);
 for(const [j,a] of [CHUNK-7,2*CHUNK-9,0].entries())assert.deepEqual(Buffer.from(previews[j]),initial.subarray(a,a+previews[j].length));
 assert.equal(rebuilt,1);assert.equal(await exists(first.dir),false);await range.close();assert.equal(await exists(join(tmp,'fresh')),false);
 const isolated=await snapshot('isolated');const full=join(isolated.dir,blockName(1));const corrupt=Buffer.from(initial.subarray(CHUNK,CHUNK*2));corrupt[123]^=15;await writeFile(full,corrupt);
 const q=checkedSnapshot(isolated,{repair:()=>snapshot('changed')});const fd=await open(source,'r+');
 await fd.write(Uint8Array.of(247),0,1,1);await fd.close();
 await assert.rejects(()=>q.read(CHUNK,2),/Original archive changed/);
 assert.equal(await exists(join(tmp,'changed')),false);assert.equal(await exists(isolated.dir),true);
 await q.close();await writeFile(source,initial);
 let begin,continueIO;const started=new Promise(r=>begin=r),barrier=new Promise(r=>continueIO=r);
 const active=await snapshot('active',async()=>{begin();await barrier});
 const lease=checkedSnapshot(active),running=lease.read(10,10);await started;
 const stopped=lease.close();
 assert.equal(await exists(active.dir),true,'cannot delete a snapshot during physical disk I/O');
 await assert.rejects(()=>lease.read(0,1),{name:'AbortError'});
 continueIO();await running.catch(e=>{assert.equal(e.name,'AbortError')});await stopped;
 assert.equal(await exists(active.dir),false);assert.deepEqual(await readFile(source),initial);
 console.log('PASS exact and short/oversized tail, serialized physical reads, one verified repair, same-length source changes refused, close drains before deleting');
}finally{await rm(tmp,{recursive:true,force:true})}
