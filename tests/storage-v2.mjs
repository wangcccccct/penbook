import assert from 'node:assert/strict';import {spawnSync}from'node:child_process';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash,randomBytes} from 'node:crypto';import {mkdtemp,readFile,writeFile,rm,open,stat,appendFile,readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';import * as lib from '../src/storage-v2/doc.mjs';
const backend=process.argv[2]?createRequire(import.meta.url)(process.argv[2]):lib;
const {createDoc,openDoc,migrateV1,formatOf,pendingPage,snapshotStub}=backend,dir=await mkdtemp(join(tmpdir(),'penbook-v032-product-'));
try{
const pdf=randomBytes(203000),img=randomBytes(429),ink={id:'mark',kind:'stroke',points:[[10,20,.3],[25,50,.9]]};
const old={format:'penbook',version:1,title:'试验',cover:'#123',tags:['α'],created:'2020',modified:'2020',pages:[{id:'a',title:'old',width:640,height:480,items:[ink],background:{resource:'text',page:0},pdfLinks:[{page:'b'}]},{id:'b',width:640,height:480,items:[{kind:'image',resource:'image1'}]}],resources:{text:{type:'pdf',name:'扫描.pdf',mime:'application/pdf',data:pdf.toString('base64')},image1:{name:'img',data:img.toString('base64'),type:'image',mime:'image/png'}},extra:{a:[0,1,false,'备注']}};
const path=join(dir,'old.penbook'),dest=join(dir,'v2.penbook'),ss=JSON.stringify(old);await writeFile(path,ss);await migrateV1(path,dest);assert.equal(await readFile(path,'utf8'),ss);assert.equal(await formatOf(path),'v1');assert.equal(await formatOf(dest),'v2');
const s=await openDoc(dest),b=s.book;assert.ok(pendingPage(b.pages[0]));assert.ok(snapshotStub(b.pages[0])._pbSnapshotRef);assert.deepEqual(JSON.parse(JSON.stringify(b)),old);assert.deepEqual(Buffer.from(await s.source('text').read(37,130)),pdf.subarray(37,167));assert.deepEqual(b.pages[0].items[0],ink);
const conflict=await openDoc(dest);const before=(await stat(dest)).size;b.pages[1].items.push({kind:'text',text:'新增'});b.pages.reverse();b.pages.push({id:'c',width:640,height:480,items:[]});b.modified='changed';const expected=JSON.parse(JSON.stringify(b));await s.save(s.capture());await assert.rejects(()=>conflict.save(conflict.capture()),/其他更新/);await conflict.close();await s.close();
const reopened=await openDoc(dest);assert.deepEqual(JSON.parse(JSON.stringify(reopened.book)),expected);assert.ok((await stat(dest)).size-before<pdf.length);await reopened.close();
await assert.rejects(()=>migrateV1(path,dest),e=>e.code==='EEXIST');assert.equal(await readFile(path,'utf8'),ss);
const broken=join(dir,'bad.penbook'),target=join(dir,'never.penbook');await writeFile(broken,ss.replace(pdf.toString('base64').slice(0,12),'!!!!!!!!!!!!'));await assert.rejects(()=>migrateV1(broken,target));assert.equal((await readdir(dir)).includes('never.penbook'),false);
console.log('PASS migration original bytes, total preservation, page order & cross-links, range resource, lazy pages/history, update, concurrency rejection, reopen, collision, corrupt input rollback');
}finally{await rm(dir,{recursive:true,force:true})}
