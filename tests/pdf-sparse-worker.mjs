import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {sparseWorker} from '../src/storage-v2/pdf-sparse-worker.mjs';

const stock=await readFile('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs','utf-8');
const block=65536,size=2**31+2*block+31,worker=sparseWorker(stock,0,2*block);
const section=worker.slice(worker.indexOf('class ChunkedStream extends Stream {'),worker.indexOf('class ChunkedStreamManager {'));
class MissingDataException extends Error{constructor(begin,end){super('Missing PDF range');this.begin=begin;this.end=end;}}
class Stream{
  constructor(bytes,start,length,dict){this.bytes=bytes;this.start=start;this.pos=start;this.end=start+length;this.dict=dict;}
}
const ChunkedStream=new Function('Stream','MissingDataException',section+'; return ChunkedStream')(Stream,MissingDataException);
const bytes=new ChunkedStream(size,block,null),far=2**31;
const add=(start,count,value)=>bytes.onReceiveData(start,new Uint8Array(count).fill(value).buffer);
add(0,block,11);add(block,block,22);
assert.deepEqual([...bytes.getByteRange(block-1,block+1)],[11,22]);
bytes.pos=1;assert.equal(bytes.getByte(),11); // touch block 0 most recently
add(far,block,33);
assert.equal(bytes.hasChunk(0),true);
assert.equal(bytes.hasChunk(1),false);
bytes.pos=block;
assert.throws(()=>bytes.getByte(),e=>e instanceof MissingDataException&&e.begin===block);
assert.equal(bytes.pos,block,'a retry must start at the missing byte');
add(block,block,22);assert.equal(bytes.getByte(),22);
bytes.pos=far+5;assert.equal(bytes.getByte(),33);
const view=bytes.makeSubStream(far+2,5,{clone:()=>({})}),copy=view.clone();
assert.deepEqual([...view.getBytes(0)],[33,33,33,33,33]);
assert.equal(copy.pos,far+2);assert.equal(copy.getByte(),33);
const payload=copy.getBytes(1);structuredClone(payload,{transfer:[payload.buffer]});
assert.equal(copy.getByte(),33,'transferred payload must not detach shared cache');
add(far+2*block,31,44);
assert.equal(bytes.getByteRange(size-1,size)[0],44);
assert.throws(()=>bytes.bytes.subarray(0,65*1024*1024),/64 MiB/);
assert.equal(bytes.bytes.pages.size,2,'sparse bytes never allocate the rest of the logical >2 GiB document');
assert.throws(()=>sparseWorker(stock.replace('offset = offset << 8 | offsetByte;','// Signature intentionally changed')),/signature changed/);
console.log('PASS PDF sparse cache eviction and refill, cross-block reads, >2 GiB absolute offsets, independent clone cursor, short tail, transfer isolation and pinned build signature.');
