import assert from 'node:assert/strict';
import {spawn} from 'node:child_process'; // Test-only SIGKILL/process race harness.
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {chmod,link,mkdir,mkdtemp,open,readFile,rename,rm,stat,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {autoMigrateV1,recoverAutoMigration} from '../src/storage-v2/auto-migrate.mjs';
import {formatOf,openDoc} from '../src/storage-v2/doc.mjs';

if(process.argv[2]==='worker'){
 const [, , ,path,phase]=process.argv;
 await autoMigrateV1(path,{checkpoint:stage=>{if(stage!==phase)return;console.log('pause:'+stage);return new Promise(resolve=>process.stdin.once('data',resolve));}});
 process.exit(0);
}
const sha=x=>createHash('sha256').update(x).digest('hex');
const pdf='JVBERi0xLjcKJURFTU8KJSVFT0Y=';
const pages=[{id:'one',title:'中文·Résumé 🖋',items:[{id:'a',kind:'text',text:'示例 👋'},{id:'b',kind:'stroke',points:[[10,20,.7],[20,30,.3]]}]},{id:'two',items:[]}];
const make=(title='原件')=>JSON.stringify({format:'penbook',version:1,title,pages,resources:{pdf:{name:'fixture.pdf',type:'pdf',mime:'application/pdf',data:pdf}}});
const resumable=new Set(['claim-durable','candidate-building','candidate-durable','before-retire','original-retired','retired-verified','published']);
const dir=await mkdtemp(join(tmpdir(),'pb-auto-migrate-'));
async function fixture(name){const f=join(dir,name+'.penbook');await writeFile(f,make());return f;}
async function isV2(f,expectedTitle='原件'){
 assert.equal(await formatOf(f),'v2');const {book,close,source}=await openDoc(f);
 try{
  assert.equal(book.title,expectedTitle);assert.deepEqual(book.pages,pages);
  const resource=source('pdf');assert.equal(sha(await resource.read(0,resource.size)),sha(Buffer.from(pdf,'base64')));
 }finally{await close();}
}
async function pause(path,phase){
 const p=spawn(process.execPath,[fileURLToPath(import.meta.url),'worker',path,phase],{stdio:['pipe','pipe','pipe']});
 const done=once(p,'exit');
 let stderr='',stdout='';p.stderr.setEncoding('utf8').on('data',x=>stderr+=x);
 await new Promise((ok,fail)=>{
  const timer=setTimeout(()=>{p.kill('SIGKILL');fail(Error('expected pause '+phase+' '+stdout+' '+stderr));},15000);
  p.stdout.setEncoding('utf8').on('data',x=>{stdout+=x;if(stdout.includes('pause:'+phase)){clearTimeout(timer);ok();}});
  p.once('exit',()=>{clearTimeout(timer);fail(Error('child exited before pause: '+stderr));});
 });
 return {p,done};
}
try{
 const untouched=await fixture('untouched');
 assert.equal((await recoverAutoMigration(untouched)).status,'absent');
 assert.equal(await readFile(untouched,'utf8'),make());
 const basic=await fixture('same-path');
 await chmod(basic,0o640);
 const [a,b]=await Promise.all([autoMigrateV1(basic,{vaultRoot:dir}),autoMigrateV1(basic)]);
 assert.equal(a.status,'migrated');assert.deepEqual(a,b);await isV2(basic);
 assert.equal(await readFile(a.backupPath,'utf8'),make());
 for(const saved of [basic,a.backupPath])assert.equal((await stat(saved)).mode&0o777,0o640);
 assert.equal((await autoMigrateV1(basic)).status,'v2');
 for(const phase of resumable){
  const path=await fixture('kill-'+phase),{p,done}=await pause(path,phase);
  const busy=await autoMigrateV1(path);assert.equal(busy.status,'busy',phase);
  p.kill('SIGKILL');assert.equal((await done)[1],'SIGKILL');
  const renewed=await recoverAutoMigration(path);
  assert.equal(renewed.status,'migrated',phase);await isV2(path);
  assert.equal(await readFile(renewed.backupPath,'utf8'),make(),phase);
 }
 const replaced=await fixture('replaced-at-swap'),incoming=join(dir,'incoming.tmp');
 const edit=make('新同步版本');await writeFile(incoming,edit);
 const move=await autoMigrateV1(replaced,{checkpoint:phase=>phase==='before-retire'?rename(incoming,replaced):undefined});
 assert.equal(move.status,'conflict');assert.equal(await readFile(replaced,'utf8'),edit);
 assert.equal(await readFile(move.backupPath,'utf8'),edit);await isV2(move.candidatePath);
 const newArrival=await fixture('post-retire-arrival');
 const conflict=await autoMigrateV1(newArrival,{checkpoint:phase=>phase==='retired-verified'?writeFile(newArrival,edit,{flag:'wx'}):undefined});
 assert.equal(conflict.status,'conflict');assert.equal(await readFile(newArrival,'utf8'),edit);
 assert.equal(await readFile(conflict.backupPath,'utf8'),make());await isV2(conflict.candidatePath);
 const modify=await fixture('before-retire-in-place');
 const inPlace=await autoMigrateV1(modify,{checkpoint:phase=>phase==='before-retire'?writeFile(modify,edit):undefined});
 assert.equal(inPlace.status,'conflict');assert.equal(await readFile(modify,'utf8'),edit);
 assert.equal(await readFile(inPlace.backupPath,'utf8'),edit);await isV2(inPlace.candidatePath);
 const late=await fixture('late-open-handle'),staleWriter=await open(late,'r+');
 try{
  const lateResult=await autoMigrateV1(late,{checkpoint:async phase=>{if(phase==='retired-verified'){await staleWriter.truncate();await staleWriter.writeFile(edit);await staleWriter.sync();}}});
  assert.equal(lateResult.status,'conflict');assert.equal(await readFile(late,'utf8'),edit);
  assert.equal(await readFile(lateResult.backupPath,'utf8'),edit);await isV2(lateResult.candidatePath);
 }finally{await staleWriter.close();}
 const pathGone=await fixture('killed-and-new-arrival'),w=await pause(pathGone,'original-retired');
 await writeFile(pathGone,edit,{flag:'wx'});w.p.kill('SIGKILL');await w.done;
 const recoveredConflict=await recoverAutoMigration(pathGone);
 assert.equal(recoveredConflict.status,'conflict');assert.equal(await readFile(pathGone,'utf8'),edit);assert.equal(await readFile(recoveredConflict.backupPath,'utf8'),make());await isV2(recoveredConflict.candidatePath);
 const linkPath=join(dir,'alias.penbook');await symlink(untouched,linkPath);
 await assert.rejects(autoMigrateV1(linkPath));assert.equal(await readFile(untouched,'utf8'),make());
 const aliasDir=join(dir,'alias-dir'),actualDir=join(dir,'actual-dir');
 await mkdir(actualDir);await symlink(actualDir,aliasDir);
 const nested=join(actualDir,'untouched.penbook');await writeFile(nested,make());
 await assert.rejects(autoMigrateV1(join(aliasDir,'untouched.penbook'),{vaultRoot:dir}),/symbolic link/);
 await assert.rejects(autoMigrateV1(nested,{vaultRoot:aliasDir}),/outside/);
 assert.equal(await readFile(nested,'utf8'),make());
 const aliasHard=join(dir,'alias-hard.penbook');await link(untouched,aliasHard);
 assert.equal((await autoMigrateV1(aliasHard,{vaultRoot:dir})).status,'conflict');
 assert.equal(await readFile(aliasHard,'utf8'),make());
 const bad=join(dir,'bad.penbook');await writeFile(bad,'not JSON');
 await assert.rejects(autoMigrateV1(bad));assert.equal(await readFile(bad,'utf8'),'not JSON');
 await writeFile(bad,make());
 const retried=await autoMigrateV1(bad);assert.equal(retried.status,'migrated');await isV2(bad);
 console.log('PASS same-path migration, V1 backup bytes, seven SIGKILL checkpoints, live owner busy, concurrent sync/replaced/in-place variants, verified candidate retained, invalid/symlink no replacement');
 const pagesLarge=Array.from({length:2000},(_,i)=>({id:'page-'+i,items:i===1999?pages[0].items:[]}));
 const big=join(dir,'large.penbook'), large=await open(big,'wx'),fullPdf=createHash('sha256'),orig=createHash('sha256');
 const total=Number(process.env.PENBOOK_MIGRATION_PDF_BYTES??80*1024*1024);
 const chunk=Buffer.alloc(768*1024,0x6b);
 async function emit(s){orig.update(s);await large.writeFile(s);}
 try{
  await emit('{"format":"penbook","version":1,"title":"大文件","pages":'+JSON.stringify(pagesLarge)+',"resources":{"pdf":{"type":"pdf","name":"large.pdf","data":"');
  let n=0;while(n<total){const coded=chunk.subarray(0,Math.min(chunk.length,total-n));if(n===0)coded.write('%PDF-1.7\n');await emit(coded.toString('base64'));fullPdf.update(coded);n+=coded.length;}
  await emit('"}}}');await large.sync();
 }finally{await large.close();}
 const start=performance.now(), migrated=await autoMigrateV1(big);assert.equal(migrated.status,'migrated');
 const took=performance.now()-start, book=await openDoc(big);
 try{
  assert.equal(book.book.pages.length,2000);assert.deepEqual(book.book.pages.at(-1).items,pagesLarge.at(-1).items);
  const resource=book.source('pdf'),got=createHash('sha256');
  assert.equal(resource.size,total);
  for(let i=0;i<total;i+=1024*1024)got.update(await resource.read(i,Math.min(1024*1024,total-i)));
  assert.equal(got.digest('hex'),fullPdf.digest('hex'));
 }finally{await book.close();}
 const original=await open(migrated.backupPath,'r'),shaOld=createHash('sha256');
 try{for await(const c of original.createReadStream({autoClose:false}))shaOld.update(c);}finally{await original.close();}
 assert.equal(shaOld.digest('hex'),orig.digest('hex'));
 console.log(JSON.stringify({syntheticPages:2000,resourceBytes:total,totalMs:Math.round(took),rssMiB:Math.round(process.resourceUsage().maxRSS/1024),V1AndResourceSHA256Unchanged:true}));
}finally{await rm(dir,{recursive:true,force:true});}
