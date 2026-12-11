// Temporary Android read snapshots, outside the vault and its sync watchers.
// Use only when the WebView grants both disk-backed OPFS and named Web Locks.
// No handles enter IndexedDB, no notebook names/content leave the local device.
export class AndroidScratchError extends Error {}
const directory='penbook-v2-read-cache';
const isPrivateName=/^snapshot-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp$/;
const lockName=name=>directory+'/'+name;
const swept=new WeakSet();
async function sweep(folder,storage,locks){
 if(swept.has(storage)||typeof folder.values!=='function')return;
 swept.add(storage);
 for await(const child of folder.values()){
  if(child.kind!=='file'||!isPrivateName.test(child.name))continue;
  // Closing or crashed WebViews release their locks. Never delete active
  // snapshots, including another Penbook view sharing this storage origin.
  await locks.request(lockName(child.name),{ifAvailable:true},async lock=>{
   if(lock)await folder.removeEntry(child.name).catch(()=>{});
  });
 }
}
export async function openAndroidScratch(size,storage=typeof navigator==='undefined'?undefined:navigator.storage,locks=typeof navigator==='undefined'?undefined:navigator.locks){
 if(typeof storage?.getDirectory!=='function'||typeof locks?.request!=='function')return null;
 const name='snapshot-'+crypto.randomUUID()+'.tmp';
 let folder,writer,file,created=false,release,lease,closed=false;
 let ready;const gotLock=new Promise(resolve=>{ready=resolve});
 const retained=new Promise(resolve=>{release=resolve});
 const close=async()=>{
  if(closed)return;closed=true;file=undefined;
 try{
   await writer?.abort().catch(()=>{});
   if(created)await folder.removeEntry(name).catch(()=>{});
  }finally{release();await lease}
 };
 const io=async fn=>{try{return await fn()}catch(cause){throw new AndroidScratchError('Android private disk cache is unavailable',{cause})}};
 try{
  if(typeof storage.estimate==='function'){
   const {quota,usage}=await storage.estimate().catch(()=>({}));
   if(Number.isFinite(quota)&&Number.isFinite(usage)&&quota-usage<size)return null;
  }
  folder=await (await storage.getDirectory()).getDirectoryHandle(directory,{create:true});
  lease=locks.request(lockName(name),{ifAvailable:true},async lock=>{
   ready(!!lock);
   if(lock)await retained;
  }).catch(()=>ready(false));
  if(!await gotLock){await close();return null}
  const handle=await folder.getFileHandle(name,{create:true});created=true;
  if(typeof handle.createWritable!=='function'){await close();return null}
  writer=await handle.createWritable();
  void sweep(folder,storage,locks).catch(()=>{});
  return {close,
   write:bytes=>io(()=>writer.write(bytes)),
   finish:size=>io(async()=>{
    await writer.close();writer=undefined;file=await handle.getFile();
    if(file.size!==size)throw Error('Incomplete Android private disk snapshot');
   }),
   load:(index,length,chunkSize)=>io(async()=>{
    const at=index*chunkSize;
    return new Uint8Array(await file.slice(at,at+length).arrayBuffer());
   })
  }
 }catch{await close();return null}
}
