// Browser-only counterpart of container.mjs. A commit is a signed-by-digest
// (not authenticated) directory plus the 178-byte Penbook ZIP64 end record.
import {ZipReader,ZipWriter,Uint8ArrayReader} from '@zip.js/zip.js';
const te=new TextEncoder(), td=new TextDecoder('utf-8',{fatal:true});
const magic=te.encode('PENBOOK-ZIP-END2'),M=1024*1024;
export const MAX=32*M,JSON_MAX=8*M,EXPAND_MAX=64*M;
export function ok(v,msg){if(!v)throw Error(msg)}
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const u16=(b,p)=>view(b).getUint16(p,true),u32=(b,p)=>view(b).getUint32(p,true),u64=(b,p)=>{const n=Number(view(b).getBigUint64(p,true));ok(Number.isSafeInteger(n),'Invalid ZIP64 offset');return n};
const eq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
export const concat=(...bb)=>{const out=new Uint8Array(bb.reduce((s,b)=>s+b.length,0));let p=0;for(const b of bb){out.set(b,p);p+=b.length}return out};
export const sha=async b=>new Uint8Array(await crypto.subtle.digest('SHA-256',b));
export const hex=async b=>[...await sha(typeof b==='string'?te.encode(b):b)].map(n=>n.toString(16).padStart(2,'0')).join('');
const fileNames=/^(?:notebook\.json|pages\/[0-9a-f]{64}\.json|resources\/[0-9a-f]{64}\.(?:pdf|bin))$/;
function records(cd){const entries=new Map();for(let at=0;at<cd.length;){ok(at+46<=cd.length&&u32(cd,at)===0x02014b50,'Invalid ZIP directory');const nl=u16(cd,at+28),end=at+46+nl+u16(cd,at+30)+u16(cd,at+32);ok(end<=cd.length,'Truncated ZIP directory');const name=td.decode(cd.subarray(at+46,at+46+nl));ok(fileNames.test(name)&&!entries.has(name)&&entries.size<20001,'Invalid/duplicate V2 entry');entries.set(name,cd.subarray(at,end));at=end}return entries}
async function footer(at,cd,count,generation,previous){const b=new Uint8Array(178),v=view(b),s=(p,n)=>v.setUint16(p,n,true),l=(p,n)=>v.setUint32(p,n,true),q=(p,n)=>v.setBigUint64(p,BigInt(n),true);l(0,0x06064b50);q(4,44);s(12,45);s(14,45);q(24,count);q(32,count);q(40,cd.length);q(48,at);l(56,0x07064b50);q(64,at+cd.length);l(72,1);l(76,0x06054b50);s(84,65535);s(86,65535);l(88,0xffffffff);l(92,0xffffffff);s(96,80);q(98,generation);q(106,previous);q(114,at);q(122,cd.length);b.set(await sha(concat(b.subarray(0,130),cd)),130);b.set(magic,162);return b}
export async function latest(bytes){
 for(let i=bytes.lastIndexOf(magic[15]);i>=177;i=bytes.lastIndexOf(magic[15],i-1)){
  if(!eq(bytes.subarray(i-15,i+1),magic))continue;
  const end=i+1,b=bytes.subarray(end-178,end);let gen,prev,at,n;try{[gen,prev,at,n]=[98,106,114,122].map(p=>u64(b,p))}catch{continue}
  if(gen<1||prev>at||at+n!==end-178)continue;
  const cd=bytes.subarray(at,at+n);if(!eq(await sha(concat(b.subarray(0,130),cd)),b.subarray(130,162)))continue;
  const entries=records(cd);if(!eq(await footer(at,cd,entries.size,gen,prev),b))continue;
  return {gen,prev,end,at,entries};
 }throw Error('No complete Penbook V2 generation')
}
export async function decode(bytes){
 const rev=await latest(bytes),zr=new ZipReader(new Uint8ArrayReader(bytes.subarray(0,rev.end)),{useWebWorkers:false});const data=new Map();
 try{const list=await zr.getEntries(),seen=new Set();ok(list.length===rev.entries.size,'Directory mismatch');let total=0;const ranges=[];
 for(const e of list){const n=e.filename;ok(rev.entries.has(n)&&!seen.has(n)&&!e.directory&&!e.encrypted,'Invalid archive member');seen.add(n);
  const a=e.offset,us=e.uncompressedSize,cs=e.compressedSize;total+=us;
  ok([a,us,cs].every(x=>Number.isSafeInteger(x)&&x>=0)&&a+30<=rev.at&&u32(bytes,a)===0x04034b50&&total<=EXPAND_MAX,'Invalid or oversized contents');
  const nl=u16(bytes,a+26),start=a+30+nl+u16(bytes,a+28);ok(start+cs<=rev.at&&td.decode(bytes.subarray(a+30,a+30+nl))===n&&u16(bytes,a+8)===e.compressionMethod,'Entry bounds mismatch');ranges.push([a,start+cs]);
  const json=n.endsWith('.json');ok(json?us<=JSON_MAX&&[0,8].includes(e.compressionMethod):e.compressionMethod===0&&cs===us,'Unsupported entry or mobile size limit');
  // Bounded output: never trust an uncompressed-size field alone.
  const buf=json?new Uint8Array(us):bytes.subarray(start,start+cs);let len=0;
  await e.getData(new WritableStream({write(chunk){ok(len+chunk.length<=us,'Archive expanded beyond declared size');if(json)buf.set(chunk,len);len+=chunk.length}}),{checkSignature:true,useWebWorkers:false});ok(len===us,'Incomplete archive member');data.set(n,buf)
 }ranges.sort((a,b)=>a[0]-b[0]);for(let i=1;i<ranges.length;i++)ok(ranges[i][0]>=ranges[i-1][1],'Overlapping entries');
 return {rev,data}
 }finally{await zr.close()}
}
export async function encode(base,old,changed,names){
 const parts=[];let len=0;const writer=new ZipWriter(new WritableStream({write(chunk){len+=chunk.length;ok(base+len<=MAX,'手机端笔记本上限为 32 MiB；原件未被替换。');parts.push(chunk)}}),{zip64:true,offset:base,useWebWorkers:false,extendedTimestamp:false});
 for(const [name,b] of changed)await writer.add(name,new Uint8ArrayReader(b),{level:name.endsWith('.json')?6:0});
 await writer.close();const raw=concat(...parts);ok(u32(raw,raw.length-42)===0x07064b50,'ZIP64 locator missing');const z=u64(raw,raw.length-34)-base;ok(u32(raw,z)===0x06064b50,'ZIP64 end missing');const at=u64(raw,z+48)-base,n=u64(raw,z+40),fresh=records(raw.subarray(at,at+n)),merged=new Map(old?.entries);
 for(const k of merged.keys())if(!names.has(k))merged.delete(k);for(const [k,v] of fresh)merged.set(k,v);
 const cd=concat(...merged.values()),body=concat(raw.subarray(0,at),cd),tail=await footer(base+at,cd,merged.size,(old?.gen??0)+1,old?.end??0);
 ok(base+body.length+tail.length<=MAX,'手机端笔记本上限为 32 MiB；原件未被替换。');return {body,tail}
}
