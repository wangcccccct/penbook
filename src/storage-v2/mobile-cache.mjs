// A private temporary archive is not the source of truth. Check each block
// against the bytes ingested from the source, not cached filesystem metadata.
export const CHUNK=1024*1024;
export const blockName=i=>'chunk-'+i+'.bin';
export const blockHash=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
export const sameBlock=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
export async function exactChunk(body,length){
 if(!Number.isSafeInteger(length)||length<=0||length>CHUNK)throw new Error('Invalid private block size');
 const reader=body.getReader(),out=new Uint8Array(length);let written=0;
 try{
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   if(!value||value.byteLength>length-written)throw new Error('Temporary chunk returned more bytes than expected');
   out.set(value,written);written+=value.byteLength;
  }
  if(written!==length)throw new Error('Temporary chunk returned '+written+' bytes, expected '+length);
  return out
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
// Reuse a single 1 MiB block, without reading ahead or overlapping host writes.
export async function streamAndroidSnapshot(body,size,write,{prior,signal}={}){
 const reader=body.getReader(),hashes=[],block=new Uint8Array(CHUNK);let used=0,total=0;
 async function put(bytes){
  const index=hashes.length,sha=await blockHash(bytes);
  if(prior&&(!prior[index]||!sameBlock(prior[index],sha)))throw Error('Original bytes changed; Android cache was not rebuilt');
  await write(bytes,index);hashes.push(sha);
 }
 try{
  for(;;){
   signal?.throwIfAborted();
   const {done,value}=await reader.read();if(done)break;
   if(!value||value.byteLength>8*CHUNK||total+value.byteLength>size)throw Error('Unexpected or unbounded Android stream');
   for(let pos=0;pos<value.length;){
    const n=Math.min(CHUNK-used,value.length-pos);block.set(value.subarray(pos,pos+n),used);used+=n;pos+=n;total+=n;
    if(used===CHUNK){signal?.throwIfAborted();await put(block);used=0}
   }
  }
  signal?.throwIfAborted();if(used)await put(block.subarray(0,used));
  if(total!==size||hashes.length!==Math.ceil(size/CHUNK)||prior&&prior.length!==hashes.length)
   throw Error('Original file changed while reading');
  return hashes;
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
const abort=()=>new DOMException('Android archive reader closed','AbortError');
export function checkedSnapshot(initial,{repair,onCleanupError=()=>{}}={}){
 const controller=new AbortController(),size=initial.size;let backing=initial,chain=Promise.resolve(),cacheIndex=-1,cache,closing,stopping=false,repaired=false;
 async function cleanup(scope){try{await scope.close()}catch(error){onCleanupError(error)}}
 async function get(index){
  if(cacheIndex===index)return cache;
  const n=Math.min(CHUNK,size-index*CHUNK);
  const checked=async scope=>{
   const bytes=await scope.load(index,n);
   if(bytes.length!==n)throw new Error('Temporary chunk returned '+bytes.length+' bytes, expected '+n);
   if(!sameBlock(await blockHash(bytes),initial.hashes[index]))throw new Error('Temporary chunk checksum did not match the original bytes');
   return bytes
  };
  try{cache=await checked(backing)}
  catch(error){
   if(stopping)throw abort();
   if(!repair||repaired)throw new Error('Android temporary chunk '+(index+1)+' failed verification: '+String(error?.message??error),{cause:error});
   repaired=true;const fresh=await repair(controller.signal);
   if(fresh.size!==size||fresh.hashes.length!==initial.hashes.length||!fresh.hashes.every((h,i)=>sameBlock(h,initial.hashes[i]))){
    await cleanup(fresh);throw new Error('Original archive changed; Android cache was not replaced');
   }
   const stale=backing;backing=fresh;cache=undefined;cacheIndex=-1;await cleanup(stale);
   if(stopping)throw abort();
   cache=await checked(backing);
  }
  cacheIndex=index;return cache
 }
 return {
  size,
  async read(at,n){
   if(stopping)throw abort();
   if(!Number.isSafeInteger(at)||!Number.isSafeInteger(n)||at<0||n<0||n>32*CHUNK||at>size||n>size-at)throw new Error('Invalid mobile range');
   const work=chain.then(async()=>{
    if(stopping)throw abort();
    const out=new Uint8Array(n);
    for(let i=0;i<n;){
     if(stopping)throw abort();
     const pos=at+i,index=Math.floor(pos/CHUNK),within=pos%CHUNK,bytes=await get(index),amount=Math.min(n-i,bytes.length-within);
     out.set(bytes.subarray(within,within+amount),i);i+=amount;
    }return out
   });
   chain=work.then(()=>{},()=>{});return work
  },
  close(){
   if(closing)return closing;stopping=true;controller.abort();
   return closing=chain.then(async()=>{cache=undefined;await cleanup(backing)});
  }
 }
}
