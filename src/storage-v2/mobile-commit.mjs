// Pure helpers used by the Android append path. Full reads are never returned
// to the caller, even when the host cannot seek.
export const BLOCK=1024*1024;
function demand(condition,text){if(!condition)throw Error(text)}
export function joinRanges(parts){
 const ends=[];let size=0;
 for(const p of parts){size+=p.size;demand(Number.isSafeInteger(size),'Invalid appended range');ends.push(size)}
 return {size,async read(at,n){
  demand(Number.isSafeInteger(at)&&Number.isSafeInteger(n)&&at>=0&&n>=0&&n<=size-at,'Invalid appending range');
  const out=new Uint8Array(n);let lo=0,hi=ends.length;
  while(lo<hi){const mid=lo+Math.floor((hi-lo)/2);if(ends[mid]<=at)lo=mid+1;else hi=mid}
  for(let i=lo,off=0;off<n;i++){const base=i?ends[i-1]:0,take=Math.min(n-off,ends[i]-at);
   const b=await parts[i].read(at-base,take);demand(b.length===take,'Incomplete temporary archive data');out.set(b,off);off+=take;at+=take;
  }return out
 }};
}
export async function checkStream(readable,size,ranges){
 const want=[...ranges].filter(r=>r.end>r.start).sort((a,b)=>a.start-b.start);let prev=0;
 for(const r of want){demand(Number.isSafeInteger(r.start)&&Number.isSafeInteger(r.end)&&r.start>=prev&&r.end<=size,'Invalid verification range');prev=r.end}
 const reader=readable.getReader();let off=0,ix=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;
  demand(value&&value.byteLength<=8*BLOCK&&off+value.byteLength<=size,'Unexpected Android archive stream');
  const next=off+value.length;
  while(ix<want.length&&want[ix].start<next){
   const r=want[ix],a=Math.max(off,r.start),end=Math.min(next,r.end);
   for(let p=a;p<end;){const n=Math.min(BLOCK,end-p),expected=await r.read(p,n);
    demand(expected.length===n,'Invalid expected commit bytes');
    for(let j=0;j<n;j++)if(expected[j]!==value[p-off+j])throw Error('Android append verification failed; previous version retained');
    p+=n;
   }
   if(next<r.end)break;ix++;
  }off=next;
 }
 demand(off===size&&ix===want.length,'Incomplete Android archive stream; previous version retained');
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
// Package chunks from the encoder into bounded adapter operations.
export function combineWrites(write){
 let block=new Uint8Array(BLOCK),used=0;
 return {async write(bytes){for(let off=0;off<bytes.length;){const n=Math.min(BLOCK-used,bytes.length-off);block.set(bytes.subarray(off,off+n),used);used+=n;off+=n;
  if(used===BLOCK){await write(block);block=new Uint8Array(BLOCK);used=0}
 }},async finish(){if(used){await write(block.subarray(0,used));used=0}}};
}
