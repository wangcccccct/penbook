// Browser-only counterpart of container.mjs. A commit is a signed-by-digest
// (not authenticated) directory plus the 178-byte Penbook ZIP64 end record.
import {ZipReader,ZipWriter,Reader} from '@zip.js/zip.js';
const te=new TextEncoder(), td=new TextDecoder('utf-8',{fatal:true});
const magic=te.encode('PENBOOK-ZIP-END2'),M=1024*1024;
export const JSON_MAX=8*M;
const CD_MAX=8*M;
export function ok(v,msg){if(!v)throw Error(msg)}
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const u16=(b,p)=>view(b).getUint16(p,true),u32=(b,p)=>view(b).getUint32(p,true),u64=(b,p)=>{const n=Number(view(b).getBigUint64(p,true));ok(Number.isSafeInteger(n),'Invalid ZIP64 offset');return n};
const eq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
export const concat=(...bb)=>{const out=new Uint8Array(bb.reduce((s,b)=>s+b.length,0));let p=0;for(const b of bb){out.set(b,p);p+=b.length}return out};
export const sha=async b=>new Uint8Array(await crypto.subtle.digest('SHA-256',b));
export const hex=async b=>[...await sha(typeof b==='string'?te.encode(b):b)].map(n=>n.toString(16).padStart(2,'0')).join('');
const fileNames=/^(?:notebook\.json|pages\/[0-9a-f]{64}\.json|resources\/[0-9a-f]{64}\.(?:pdf|bin))$/;
function records(cd){const entries=new Map();for(let at=0;at<cd.length;){ok(at+46<=cd.length&&u32(cd,at)===0x02014b50,'Invalid ZIP directory');const nl=u16(cd,at+28),end=at+46+nl+u16(cd,at+30)+u16(cd,at+32);ok(end<=cd.length,'Truncated ZIP directory');const name=td.decode(cd.subarray(at+46,at+46+nl));ok(fileNames.test(name)&&!entries.has(name)&&entries.size<20001,'Invalid/duplicate V2 entry');entries.set(name,cd.subarray(at,end));at=end}return entries}
async function footer(at,cd,count,generation,previous,verifiedHash){const b=new Uint8Array(178),v=view(b),s=(p,n)=>v.setUint16(p,n,true),l=(p,n)=>v.setUint32(p,n,true),q=(p,n)=>v.setBigUint64(p,BigInt(n),true);l(0,0x06064b50);q(4,44);s(12,45);s(14,45);q(24,count);q(32,count);q(40,cd.length);q(48,at);l(56,0x07064b50);q(64,at+cd.length);l(72,1);l(76,0x06054b50);s(84,65535);s(86,65535);l(88,0xffffffff);l(92,0xffffffff);s(96,80);q(98,generation);q(106,previous);q(114,at);q(122,cd.length);b.set(verifiedHash??await sha(concat(b.subarray(0,130),cd)),130);b.set(magic,162);return b}
export const bytesSource=b=>({size:b.length,read:async(a,n)=>b.subarray(a,a+n)});
export class RangeReader extends Reader {
 constructor(source){super();this.size=source.size;this.source=source}
 readUint8Array(a,n){return this.source.read(a,n)}
}
export async function latest(file){
 let high=file.size;
 while(high>=178){const low=Math.max(0,high-65536),bytes=await file.read(low,high-low);
  for(let i=bytes.lastIndexOf(magic[15]);i>=15;i=bytes.lastIndexOf(magic[15],i-1)){
   if(!eq(bytes.subarray(i-15,i+1),magic))continue;
   const end=low+i+1;if(end<178)continue;const b=end-178>=low?bytes.subarray(i+1-178,i+1):await file.read(end-178,178);
   let gen,prev,at,n;try{[gen,prev,at,n]=[98,106,114,122].map(p=>u64(b,p))}catch{continue}
   if(gen<1||prev>at||n>CD_MAX||at+n!==end-178)continue;
   const cd=await file.read(at,n),h=b.subarray(130,162);
   if(!eq(await sha(concat(b.subarray(0,130),cd)),h))continue;
   const entries=records(cd);if(!eq(await footer(at,cd,entries.size,gen,prev,h),b))continue;
   return {gen,prev,end,at,entries,hash:[...h].map(n=>n.toString(16).padStart(2,'0')).join('')};
  }
  if(!low)break;high=low+15;
 }throw Error('No complete Penbook V2 generation')
}
export async function openArchive(file){
 const rev=await latest(file),zr=new ZipReader(new RangeReader({size:rev.end,read:(a,n)=>file.read(a,n)}),{useWebWorkers:false}),entries=new Map();
 try{const list=await zr.getEntries();ok(list.length===rev.entries.size,'Directory mismatch');
 for(const e of list){const n=e.filename;ok(rev.entries.has(n)&&!entries.has(n)&&!e.directory&&!e.encrypted,'Invalid archive member');
  const a=e.offset,us=e.uncompressedSize,cs=e.compressedSize;
  ok([a,us,cs].every(x=>Number.isSafeInteger(x)&&x>=0)&&a+30<rev.at&&a+cs<=rev.at,'Invalid archive offset');
  ok(n.endsWith('.json')?us<=JSON_MAX&&cs<=JSON_MAX+65536&&[0,8].includes(e.compressionMethod):e.compressionMethod===0&&cs===us,'Unsupported V2 entry');
  entries.set(n,e);
 }
 const local=async e=>{const h=await file.read(e.offset,30);ok(u32(h,0)===0x04034b50,'Invalid ZIP local member');const nl=u16(h,26),start=e.offset+30+nl+u16(h,28);ok(nl<128&&start+e.compressedSize<=rev.at&&td.decode(await file.read(e.offset+30,nl))===e.filename&&u16(h,8)===e.compressionMethod,'Entry bounds mismatch');return start};
 const get=n=>{const e=entries.get(n);ok(e,'Missing entry: '+n);return e};
 async function verify(n,collect=false){const e=get(n);await local(e);const buf=collect?new Uint8Array(e.uncompressedSize):undefined;let len=0;
  await e.getData(new WritableStream({write(chunk){ok(len+chunk.length<=e.uncompressedSize,'Archive expanded beyond declared size');buf?.set(chunk,len);len+=chunk.length}}),{checkSignature:true,useWebWorkers:false});ok(len===e.uncompressedSize,'Incomplete archive member');return buf
 }
 return {rev,entries,verify,close:()=>zr.close(),source(n){const e=get(n);let at;return {size:e.uncompressedSize,async read(a,len){ok(Number.isSafeInteger(a)&&Number.isSafeInteger(len)&&a>=0&&len>=0&&a+len<=e.uncompressedSize,'Resource range');at??=await local(e);return file.read(at+a,len)}}}};
 }catch(e){await zr.close();throw e}
}
const opts={zip64:true,useWebWorkers:false,extendedTimestamp:false};
export async function encodeDelta(output,base,changed){
 const w=new ZipWriter(new WritableStream({write:output}),{...opts,offset:base});
 for(const [name,src]of changed)await w.add(name,new RangeReader(src),{level:name.endsWith('.json')?6:0});
 await w.close();
}
export async function sealDelta(delta,base,old,names){
 const tail=await delta.read(delta.size-42,42);ok(u32(tail,0)===0x07064b50,'ZIP64 locator missing');
 const z=await delta.read(u64(tail,8)-base,56);ok(u32(z,0)===0x06064b50,'ZIP64 end missing');
 const at=u64(z,48)-base,n=u64(z,40);ok(n<=CD_MAX,'ZIP directory exceeds memory budget');
 const fresh=records(await delta.read(at,n)),merged=new Map(old?.entries);
 for(const k of merged.keys())if(!names.has(k))merged.delete(k);for(const [k,v] of fresh)merged.set(k,v);
 const cd=concat(...merged.values());ok(cd.length<=CD_MAX,'ZIP directory exceeds memory budget');
 return {at,cd,footer:await footer(base+at,cd,merged.size,(old?.gen??0)+1,old?.end??0)};
}
