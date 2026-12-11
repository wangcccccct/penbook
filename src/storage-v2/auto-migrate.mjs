// One explicit-open migration transaction, never a vault scan.
// fs.rename cannot compare an inode atomically. We retire to private same-device
// storage, verify what actually moved, and publish/restore by no-replace links.
import {constants} from 'node:fs';
import {open,lstat,mkdir,mkdtemp,link,rename,unlink,rm,realpath} from 'node:fs/promises';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {hostname} from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
import {migrateV1} from './doc.mjs';

const protocol=1,limit=64,running=new Map(),serialKeys=['dev','ino','size','mtimeNs','ctimeNs'];
const nofollow=constants.O_RDONLY|constants.O_NOFOLLOW;
const missing=e=>e?.code==='ENOENT', occupied=e=>e?.code==='EEXIST';
const id=()=>randomUUID();
const sha=value=>createHash('sha256').update(value).digest('hex');
const stageRE=/^\.penbook-v1-txn-[a-zA-Z0-9]{6}$/;
const tokenRE=/^[a-f0-9-]{36}$/;
const sumRE=/^[a-f0-9]{64}$/;
const identity=s=>Object.fromEntries(serialKeys.map(k=>[k,String(s[k])]));
const same=(a,b,ctime=true)=>!!a&&!!b&&serialKeys.slice(0,ctime?5:4).every(k=>String(a[k])===String(b[k]));
const sameInode=(a,b)=>!!a&&!!b&&String(a.dev)===String(b.dev)&&String(a.ino)===String(b.ino);
const validStamp=s=>s&&serialKeys.every(k=>typeof s[k]==='string'&&/^-?\d{1,30}$/.test(s[k]));
const maybeStat=p=>lstat(p,{bigint:true}).catch(e=>{if(!missing(e))throw e;});
async function syncDirectory(path){const f=await open(path,nofollow);try{await f.sync();}finally{await f.close();}}
async function readRecord(path){
  let f;try{f=await open(path,nofollow);}catch(e){if(missing(e))return;throw e;}
  try{
    const info=await f.stat();
    if(!info.isFile()||info.size<2||info.size>8192)throw Error('Invalid Penbook migration record');
    const bytes=Buffer.alloc(info.size);
    if((await f.read(bytes,0,bytes.length,0)).bytesRead!==info.size)throw Error('Incomplete Penbook migration record');
    const value=JSON.parse(bytes.toString('utf8'));
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid Penbook migration record');
    return value;
  }finally{await f.close();}
}
async function writeRecord(path,value){
  const tmp=join(dirname(path),'write-'+id()),f=await open(tmp,'wx',0o600);
  try{
    await f.writeFile(JSON.stringify(value));await f.sync();await f.close();
    await link(tmp,path);await syncDirectory(dirname(path));
  }finally{await f.close().catch(()=>{});await unlink(tmp).catch(e=>{if(!missing(e))throw e;});}
}
async function fileHashFile(f,expect){
  const a=await f.stat({bigint:true});
  if(!a.isFile()||!same(a,expect,false))return;
  const hash=createHash('sha256'),buffer=Buffer.allocUnsafe(1024*1024);
  for(let pos=0;pos<Number(a.size);){
    const {bytesRead}=await f.read(buffer,0,Math.min(buffer.length,Number(a.size)-pos),pos);
    if(!bytesRead)return;
    hash.update(buffer.subarray(0,bytesRead));pos+=bytesRead;
  }
  if(same(a,await f.stat({bigint:true})))return hash.digest('hex');
}
async function bytes(path,expect,hash){
  const st=await maybeStat(path);
  if(!st?.isFile()||!same(st,expect,false))return false;
  let f;try{f=await open(path,nofollow);}catch(e){if(missing(e)||e.code==='ELOOP')return false;throw e;}
  try{return await fileHashFile(f,expect)===hash&&same(await f.stat({bigint:true}),await maybeStat(path));}finally{await f.close();}
}
async function fileKind(path){
  let f;try{f=await open(path,nofollow);}catch(e){if(missing(e))return 'absent';throw e;}
  try{
    if(!(await f.stat()).isFile())throw Error('Expected a regular Penbook file');
    const magic=Buffer.alloc(4),{bytesRead}=await f.read(magic,0,4,0);
    return bytesRead===4&&magic.readUInt32LE(0)===0x04034b50?'v2':'v1';
  }finally{await f.close();}
}
function owner(n){return 'owner-'+n+'.json';}
const validOwner=m=>m&&m.v===protocol&&Number.isSafeInteger(m.pid)&&m.pid>0&&typeof m.host==='string'&&tokenRE.test(m.token??'');
function recoverable(m){
  if(!validOwner(m)||m.host!==hostname())return false;
  try{process.kill(m.pid,0);return false;}catch(e){return e?.code==='ESRCH';}
}
const ownerRecord=()=>({v:protocol,pid:process.pid,host:hostname(),token:id()});
function result(status,backupPath,candidatePath){return {status,...backupPath?{backupPath}:{},...candidatePath?{candidatePath}:{}};}
async function restoreOrConflict(path,backup){
  if(!await maybeStat(backup))return;
  // Neither a newly created original path nor a conflicting sync version is replaced.
  try{await link(backup,path);await syncDirectory(dirname(path));}catch(e){if(!occupied(e))throw e;}
}
async function openTransaction(path,opts){
 const parent=dirname(path),key=sha(basename(path)),marker=join(parent,'.penbook-v1-'+key+'.journal');
 const checkpoint=async(name)=>{await opts?.checkpoint?.(name);};
 let rec=await readRecord(marker),first;
 if(!rec){
  if(opts?.recoverOnly)return result('absent');
  const initial=await fileKind(path);
  if(initial==='v2')return result('v2');
  if(initial==='absent'){
   // Another process may have just retired the original. Retry only this marker.
   rec=await readRecord(marker);if(!rec)return result('absent');
  }else{
   const stage=await mkdtemp(join(parent,'.penbook-v1-txn-')),stageStat=await maybeStat(stage);
   first=ownerRecord();
   const init={...first,name:basename(stage),file:basename(path),stage:identity(stageStat)};
   let claimed=false;
   try{
    const metadata=join(stage,owner(0));await writeRecord(metadata,init);
    try{await link(metadata,marker);claimed=true;await syncDirectory(parent);rec=init;}
    catch(e){if(claimed||!occupied(e))throw e;first=undefined;rec=await readRecord(marker);}
   }finally{if(!claimed)await rm(stage,{recursive:true,force:true});}
   if(!rec)return result('busy');
  }
 }
 if(!validOwner(rec)||rec.file!==basename(path)||!stageRE.test(rec.name??'')||!validStamp(rec.stage))return result('conflict');
 const stage=join(parent,rec.name),stageStats=await maybeStat(stage),backup=join(stage,'original.v1-backup');
 if(!stageStats?.isDirectory()||!sameInode(stageStats,rec.stage)||rec.host!==hostname())return result('conflict');
 const terminalResult=async()=>{
  const terminal=await readRecord(join(stage,'terminal.json'));
  if(terminal?.state==='done')return result(await fileKind(path)==='v2'?'v2':'conflict',await maybeStat(backup)?backup:undefined);
  if(terminal?.state==='conflict')return result('conflict',await maybeStat(backup)?backup:undefined,tokenRE.test(terminal.token??'')?join(stage,'candidate-'+terminal.token+'.v2'):undefined);
 };
 const terminal=await terminalResult();if(terminal)return terminal;
 let lease=first,slot=0,pastOwner;
 if(!lease){
  // An owner is replaced only after proven local exit or our own explicit release.
  // Slot allocation uses link (no replace). Each failed run may consume one slot.
  let prev=rec;
  for(slot=1;slot<limit;slot++){
   const next=await readRecord(join(stage,owner(slot)));
   if(next){if(!validOwner(next)||next.host!==rec.host)return result('conflict');prev=next;continue;}
   const released=await readRecord(join(stage,'release-'+(slot-1)+'.json'));
   if(released?.token!==prev.token&&!recoverable(prev))return result('busy');
   const proposed=ownerRecord();
   try{await writeRecord(join(stage,owner(slot)),proposed);lease=proposed;pastOwner=prev;break;}
   catch(e){if(!occupied(e))throw e;const winner=await readRecord(join(stage,owner(slot)));if(!validOwner(winner)||winner.host!==rec.host)return result('conflict');prev=winner;}
  }
  if(!lease)return result('conflict',await maybeStat(backup)?backup:undefined);
 }
 let ready,finished=false,newCandidate=false;
 const terminalize=async(state)=>{await writeRecord(join(stage,'terminal.json'),{state,token:ready?.token});finished=true;};
 const conflict=async(candidate)=>{
  await terminalize('conflict');
  return result('conflict',await maybeStat(backup)?backup:undefined,candidate);
 };
 try{
  const currentTerminal=await terminalResult();if(currentTerminal){finished=true;return currentTerminal;}
  if(pastOwner)await rm(join(stage,'decode-'+pastOwner.token),{recursive:true,force:true});
  await checkpoint('claim-durable');
  ready=await readRecord(join(stage,'ready.json'));
  if(!ready){
   if(await maybeStat(backup))return conflict();
   const kind=await fileKind(path);
   if(kind==='absent')return conflict();
   if(kind==='v2'){await terminalize('done');return result('v2');}
   const f=await open(path,nofollow),tmp=join(stage,'candidate-'+lease.token+'.v2'),scratch=join(stage,'decode-'+lease.token);
   try{
    const original=await f.stat({bigint:true});
    if(!original.isFile()||original.nlink!==1n||(original.mode&0o7000n)!==0n||!same(original,await maybeStat(path)))return conflict();
    await mkdir(scratch,{mode:0o700});
    const source={handle:f,sha256:undefined,firstChunk:opts?.checkpoint?()=>checkpoint('candidate-building'):undefined};
    const compiled=join(scratch,'compiled.v2');
    await migrateV1(path,compiled,source);
    await link(compiled,tmp);await unlink(compiled);await syncDirectory(stage);
    const owned=await open(tmp,nofollow);
    try{
      const st=await owned.stat({bigint:true});
      if(st.uid!==original.uid||st.gid!==original.gid)await owned.chown(Number(original.uid),Number(original.gid));
      if((st.mode&0o777n)!==(original.mode&0o777n))await owned.chmod(Number(original.mode&0o777n));
      await owned.sync();
    }finally{await owned.close();}
    const candidateInfo=await maybeStat(tmp);
    if(!same(original,await f.stat({bigint:true}))||!same(original,await maybeStat(path))||!sumRE.test(source.sha256??'')||!candidateInfo?.isFile()){
      // A verified candidate is deliberately retained even when the source changed.
      ready={token:lease.token};return conflict(tmp);
    }
    const cand=await open(tmp,nofollow);
    let candidateSha;try{candidateSha=await fileHashFile(cand,candidateInfo);}finally{await cand.close();}
    if(!candidateSha||!same(candidateInfo,await maybeStat(tmp))){ready={token:lease.token};return conflict(tmp);}
    ready={token:lease.token,original:identity(original),candidate:identity(candidateInfo),originalSha:source.sha256,candidateSha};
    newCandidate=true;
    await writeRecord(join(stage,'ready.json'),ready);
   }finally{await f.close();await rm(scratch,{recursive:true,force:true});}
   await checkpoint('candidate-durable');
  }
  if(!tokenRE.test(ready.token??'')||!validStamp(ready.original)||!validStamp(ready.candidate)||!sumRE.test(ready.originalSha??'')||!sumRE.test(ready.candidateSha??''))return conflict();
  const candidate=join(stage,'candidate-'+ready.token+'.v2');
  const atPath=await maybeStat(path),archived=await maybeStat(backup),output=await maybeStat(candidate);
  if(archived&&atPath?.isFile()&&output?.isFile()&&sameInode(atPath,output)&&sameInode(atPath,ready.candidate)){
   // A process may have linked an already verified candidate just before exiting.
   await syncDirectory(parent);await terminalize('done');await unlink(candidate).catch(e=>{if(!missing(e))throw e;});
   return result('migrated',backup);
  }
  if(!output?.isFile()||!same(output,ready.candidate)||!newCandidate&&!await bytes(candidate,ready.candidate,ready.candidateSha)){
   if(archived)await restoreOrConflict(path,backup);
   return conflict(output?candidate:undefined);
  }
  if(!archived){
   if(!atPath?.isFile()||!same(atPath,ready.original)||!newCandidate&&!await bytes(path,ready.original,ready.originalSha))return conflict(candidate);
   await checkpoint('before-retire');
   // The verified original is still at its live path during hashing.
   // The ownership journal is already durable. Verify the actual displaced inode
   // and link the verified candidate without scanning bytes while the path is
   // absent. Recheck the full archive on interrupted transactions.
   try{await rename(path,backup);}catch(e){if(missing(e))return conflict(candidate);throw e;}
   if(opts?.checkpoint){await syncDirectory(stage);await syncDirectory(parent);await checkpoint('original-retired');}
  }
  const checkedBackup=await maybeStat(backup);
  if(!checkedBackup?.isFile()||!same(checkedBackup,ready.original,false)||archived&&!await bytes(backup,ready.original,ready.originalSha)){
   await restoreOrConflict(path,backup);
   return conflict(candidate);
  }
  await checkpoint('retired-verified');
  // Re-read after async checks: detect stale bytes and unexpected candidate changes.
  if(!same(await maybeStat(candidate),ready.candidate)||!same(checkedBackup,await maybeStat(backup))){
   await restoreOrConflict(path,backup);return conflict(candidate);
  }
  try{await link(candidate,path);}catch(e){if(occupied(e))return conflict(candidate);throw e;}
  await syncDirectory(stage);await syncDirectory(parent);await checkpoint('published');
  await terminalize('done');
  await unlink(candidate).catch(e=>{if(!missing(e))throw e;});
  await syncDirectory(stage);
  return result('migrated',backup);
 }catch(e){
  // Best-effort bounded rollback only when we did not publish; retained journal is
  // authoritative if the process died or rollback itself could not finish.
  if(!finished&&await maybeStat(backup)&&!await maybeStat(path))await restoreOrConflict(path,backup).catch(()=>{});
  throw e;
 }finally{
  if(!finished)await writeRecord(join(stage,'release-'+slot+'.json'),{token:lease.token});
 }
}

export function recoverAutoMigration(path,options){return autoMigrateV1(path,{...options,recoverOnly:true});}

export async function autoMigrateV1(path,options){
 if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||!path.toLowerCase().endsWith('.penbook'))throw Error('Expected an absolute Penbook notebook path');
 if(!constants.O_NOFOLLOW)throw Error('Symlink-safe file access is unavailable on this platform');
 const parent=dirname(path);
 let canonical;
 if(options?.vaultRoot!==undefined){
   const root=resolve(options.vaultRoot),rel=relative(root,parent);
   if(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel))throw Error('Notebook path is outside the Penbook vault');
   const canonicalRoot=await realpath(root);
   canonical=await realpath(parent);
   if(canonical!==join(canonicalRoot,rel))throw Error('Notebook path traverses a symbolic link');
 }else canonical=await realpath(parent);
 path=join(canonical,basename(path));
 const existing=running.get(path);if(existing)return existing;
 const job=openTransaction(path,options);running.set(path,job);
 try{return await job;}finally{running.delete(path);}
}
