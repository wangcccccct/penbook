// Penbook ZIP64 container. Entries and payload CRCs are handled by zip.js.
import { open, unlink, link } from 'node:fs/promises';
import { Buffer } from 'node:buffer';
import {readSync} from 'node:fs';
import * as zlib from 'node:zlib';
import { createHash, randomUUID } from 'node:crypto';
import { ZipWriter, ZipReader, Reader, Uint8ArrayWriter, Uint8ArrayReader } from '@zip.js/zip.js';
const MAGIC = Buffer.from('PENBOOK-ZIP-END2'), W=65536, MAX_CD=32*1024*1024;
const U=(b,o)=>Number(b.readBigUInt64LE(o));
const set=(b,v,o)=>b.writeBigUInt64LE(BigInt(v),o);
const sha=b=>createHash('sha256').update(b).digest();
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let bit=0;bit<8;bit++)i=(i>>>1)^((i&1)?0xedb88320:0);
  return i;
});
const crc32=typeof zlib.crc32==='function'?zlib.crc32:bytes=>{
  let crc=-1;for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255];
  return (crc^-1)>>>0;
};
export const jsonReader = value=>new Uint8ArrayReader(Buffer.from(JSON.stringify(value)));
export class Disk {
  constructor(f,size){this.f=f;this.size=size;this.readBytes=0;this.writtenBytes=0;this.reads=0;this.maxRead=0}
  static async open(path,flag='r'){const f=await open(path,flag);return new Disk(f,(await f.stat()).size)}
  async read(at,n){if(!Number.isSafeInteger(at)||!Number.isSafeInteger(n)||at<0||n<0||at+n>this.size)throw Error('invalid range '+at+'+'+n+'/'+this.size);
    const b=Buffer.alloc(n); for(let i=0;i<n;){const {bytesRead:k}=await this.f.read(b,i,n-i,at+i);if(!k)throw Error('unexpected EOF');i+=k}
    this.readBytes+=n;this.reads++;this.maxRead=Math.max(this.maxRead,n);return b}
  async append(b){for(let i=0;i<b.length;){const {bytesWritten:k}=await this.f.write(b,i,b.length-i,this.size);if(!k)throw Error('short append');i+=k;this.size+=k;this.writtenBytes+=k}}
  close(){return this.f.close()}
}
class R extends Reader {
  constructor(d,size){super();this.d=d;this.size=size}
  readUint8Array(at,n){return this.d.read(at,n)}
}
function records(cd){
 const entries=new Map();for(let o=0;o<cd.length;){if(o+46>cd.length||cd.readUInt32LE(o)!==0x02014b50)throw Error('bad CDFH');
   const nl=cd.readUInt16LE(o+28),n=46+nl+cd.readUInt16LE(o+30)+cd.readUInt16LE(o+32);
   if(o+n>cd.length)throw Error('short CDFH'); const name=cd.toString('utf8',o+46,o+46+nl);
   if(entries.has(name))throw Error('duplicate '+name);entries.set(name,cd.subarray(o,o+n));o+=n}
 return entries
}
async function stdDir(read,end,origin=0){const last=await read(end-42,42);
 if(last.readUInt32LE(0)!==0x07064b50||last.readUInt32LE(20)!==0x06054b50)throw Error('ZIP64 footer expected');
 const z=await read(U(last,8)-origin,56);if(z.readUInt32LE(0)!==0x06064b50)throw Error('ZIP64 EOCD');
 const len=U(z,40), at=U(z,48)-origin;if(len>MAX_CD)throw Error('directory too large');return {at,cd:await read(at,len)}
}
function footer(at,cd,count,gen,prev){const b=Buffer.alloc(56+20+22+80),z=0,l=56,e=76,c=98;
 b.writeUInt32LE(0x06064b50,z);set(b,44,z+4);b.writeUInt16LE(45,z+12);b.writeUInt16LE(45,z+14);
 set(b,count,z+24);set(b,count,z+32);set(b,cd.length,z+40);set(b,at,z+48);
 b.writeUInt32LE(0x07064b50,l);set(b,at+cd.length,l+8);b.writeUInt32LE(1,l+16);
 b.writeUInt32LE(0x06054b50,e);b.writeUInt16LE(0xffff,e+8);b.writeUInt16LE(0xffff,e+10);b.writeUInt32LE(0xffffffff,e+12);b.writeUInt32LE(0xffffffff,e+16);b.writeUInt16LE(80,e+20);
 set(b,gen,c);set(b,prev,c+8);set(b,at,c+16);set(b,cd.length,c+24);
 sha(Buffer.concat([b.subarray(0,c+32),cd])).copy(b,c+32);MAGIC.copy(b,c+64); return b
}
async function verifyMarker(d,end){if(end<178)return; const b=await d.read(end-178,178);
 if(!b.subarray(162).equals(MAGIC))return; const gen=U(b,98),prev=U(b,106),at=U(b,114),len=U(b,122);
 if(![gen,prev,at,len].every(Number.isSafeInteger)||gen<1||prev>at||len>MAX_CD||at+len!==end-178)return;
 const cd=await d.read(at,len);if(!sha(Buffer.concat([b.subarray(0,130),cd])).equals(b.subarray(130,162)))return;
 const entries=records(cd); if(!footer(at,cd,entries.size,gen,prev).equals(b))return;return {gen,prev,at,end,entries,hash:b.subarray(130,162).toString('hex')}
}
export async function latest(d){let high=d.size;while(high>=MAGIC.length){const low=Math.max(0,high-W),chunk=await d.read(low,high-low);
 for(let i=chunk.lastIndexOf(MAGIC);i>=0;){const c=await verifyMarker(d,low+i+MAGIC.length);if(c)return c;if(i===0)break;i=chunk.lastIndexOf(MAGIC,i-1)}
 if(low===0)break;high=low+MAGIC.length-1}
 throw Error('No complete committed Penbook v2 generation')}
async function seal(d,entries,gen,prev,hook){const at=d.size,cd=Buffer.concat([...entries.values()]);
 await d.append(cd);await d.f.sync(); await hook?.('directory',d);const b=footer(at,cd,entries.size,gen,prev);
 await d.append(b.subarray(0,90));await hook?.('partial-footer',d);await d.append(b.subarray(90));await d.f.sync();return d.size}
const opts={zip64:true,useWebWorkers:false,extendedTimestamp:false};
export async function create(path,items){
 const d=await Disk.open(path,'wx+'); try{const w=new ZipWriter(new WritableStream({write:b=>d.append(b)}),opts);
 for await(const [n,r,level] of items)await w.add(n,r,{level});await w.close();
 const {cd}=await stdDir((a,n)=>d.read(a,n),d.size);await seal(d,records(cd),1,0)}finally{await d.close()}
}
export async function appendPage(path,name,value,hook){const d=await Disk.open(path,'r+');try{
 const old=await latest(d),base=d.size;if(!old.entries.has(name)||!/^pages\/[^/]+\.json$/.test(name))throw Error('expected existing page'); const w=new ZipWriter(new Uint8ArrayWriter(),{...opts,offset:base});
 await w.add(name,jsonReader(value),{level:6});const delta=Buffer.from(await w.close());
 const {at,cd}=await stdDir((a,n)=>delta.subarray(a,a+n),delta.length,base);const fresh=records(cd);
 if(fresh.size!==1||!fresh.has(name))throw Error('delta');const cut=hook?Math.floor(at/2):at;await d.append(delta.subarray(0,cut));await hook?.('partial-data',d);if(cut<at)await d.append(delta.subarray(cut,at));await hook?.('data',d);
 const map=new Map(old.entries);map.set(name,fresh.get(name));const end=await seal(d,map,old.gen+1,old.end,hook);return {end,written:d.writtenBytes,generation:old.gen+1}
 }finally{await d.close()}}
export async function openBook(path){const d=await Disk.open(path);try{const c=await latest(d);
 const zip=new ZipReader(new R(d,c.end),{useWebWorkers:false});const sizes=await zip.getEntries();const entries=new Map(sizes.map(e=>[e.filename,e]));
 async function readJSON(name){const e=entries.get(name);if(!e||e.uncompressedSize>24*1024*1024)throw Error('bad JSON entry');return JSON.parse(Buffer.from(await e.getData(new Uint8ArrayWriter(),{checkSignature:true})).toString())}
 async function rangeResource(name){const e=entries.get(name);if(!e||e.encrypted||e.compressionMethod!==0||e.compressedSize!==e.uncompressedSize)throw Error('range resource must be STORE');const header=await d.read(e.offset,30);if(header.readUInt32LE(0)!==0x04034b50)throw Error('local file header');const offset=e.offset+30+header.readUInt16LE(26)+header.readUInt16LE(28);
  return {size:e.uncompressedSize,read:(a,n)=>{if(a<0||n<0||a+n>e.uncompressedSize)throw Error('resource range');return d.read(offset+a,n)}}}
 function descriptor(name){const e=entries.get(name);if(!e||e.encrypted)throw Error('missing entry: '+name);return {offset:e.offset,cs:e.compressedSize,us:e.uncompressedSize,method:e.compressionMethod,crc:e.signature}}
 function syncData(ref,max){if(ref.us>max||ref.cs>max+65536)throw Error('此操作超出单次读取上限，请使用流式读取');const read=(at,n)=>{if(!Number.isSafeInteger(at)||!Number.isSafeInteger(n)||at<0||n<0||at+n>d.size)throw Error('bad local range');const b=Buffer.alloc(n);for(let i=0;i<n;){const k=readSync(d.f.fd,b,i,n-i,at+i);if(!k)throw Error('truncated');i+=k}d.reads++;d.readBytes+=n;d.maxRead=Math.max(d.maxRead,n);return b};const h=read(ref.offset,30);if(h.readUInt32LE()!==0x04034b50)throw Error('bad local header');const src=read(ref.offset+30+h.readUInt16LE(26)+h.readUInt16LE(28),ref.cs);const b=ref.method===0?src:ref.method===8?zlib.inflateRawSync(src,{maxOutputLength:max}):null;if(!b||b.length!==ref.us||crc32(b)!==ref.crc)throw Error('笔记条目校验失败');return b}
 const st=await d.f.stat();return {revision:{gen:c.gen,hash:c.hash,ino:st.ino,dev:st.dev},descriptor,syncData,generation:c.gen,end:c.end,d,readJSON,rangeResource,close:async()=>{await zip.close();await d.close()}}
 }catch(e){await d.close();throw e}}

// Write streamed changes only; do not remove previous committed directory.
// ZIP64 offsets are absolute, including after an interrupted append.
export async function transact(path,expected,adds,drops=[],hook){
 const lock=path+'.writing',token=lock+'.'+randomUUID(),guard=await open(token,'wx',0o600);let held=false,d;
 try{await guard.writeFile(JSON.stringify({pid:process.pid,host:(await import('node:os')).hostname()}));await guard.sync();
 try{await link(token,lock);held=true}catch(e){if(e.code==='EEXIST')throw Error('此笔记本已被锁定。若上次异常退出，请先使用“恢复中断保存”');throw e}
 await unlink(token);d=await Disk.open(path,'r+');const old=await latest(d),st=await d.f.stat();if(typeof expected==='number'?old.gen!==expected:old.gen!==expected.gen||old.hash!==expected.hash||st.ino!==expected.ino||st.dev!==expected.dev)throw Error('文件已有其他更新。请另存编辑或重新打开，不覆盖原文件。');const base=d.size;
 const w=new ZipWriter(new WritableStream({async write(b){await d.append(b);await hook?.('data-chunk',d)}}),{...opts,offset:base});for await(const[n,r,level]of adds)await w.add(n,r,{level});
 await w.close();await hook?.('entries-complete',d);const {cd}=await stdDir((a,n)=>d.read(a,n),d.size);const merged=new Map(old.entries);for(const n of drops)merged.delete(n);for(const [n,v]of records(cd))merged.set(n,v);
 const end=await seal(d,merged,old.gen+1,old.end,hook);return {generation:old.gen+1,end,written:d.writtenBytes}
 }finally{await d?.close();if(held)await unlink(lock);await guard.close();await unlink(token).catch(e=>{if(e.code!=='ENOENT')throw e})}}
export async function unlockInterrupted(path){
 const {readFile,lstat}=await import('node:fs/promises'),lock=path+'.writing';
 let data;try{data=await readFile(lock,'utf8')}catch(e){if(e.code==='ENOENT')return false;throw e}
 const info=JSON.parse(data);if(info.host!==(await import('node:os')).hostname()||!Number.isInteger(info.pid)||info.pid<1)throw Error('不能确定写入程序已退出，不会移除锁');
 try{process.kill(info.pid,0);throw Error('写入程序仍在运行，未移除锁')}catch(e){if(e.code!=='ESRCH')throw e}
 await unlink(lock);return true
}
