import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {PDFDocument,PDFName,StandardFonts,degrees} from 'pdf-lib';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
import {createCanvas} from '@napi-rs/canvas';
const out=await build({stdin:{contents:"export * from './src/custom-paper'; export * from './src/model';export * from './src/page-transfer';",resolveDir:process.cwd()},format:'esm',bundle:true,write:false,platform:'node'});
const mod=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);
const p=source.addPage([300,400]);p.setRotation(degrees(90));p.setCropBox(12,15,230,330);p.drawText('Vector notebook template',{x:31,y:44,font});
p.node.set(PDFName.of('Annots'),source.context.obj([{Subtype:'Text',Contents:'metadata excluded'}]));
p.node.set(PDFName.of('AA'),source.context.obj({O:{S:'JavaScript',JS:'not copied'}}));
source.addPage([600,700]).drawText('Confidential second page');
const synthetic=await source.save(),original=Buffer.from(synthetic);
const file={size:synthetic.byteLength,arrayBuffer:async()=>synthetic.buffer};
const template=await mod.makeCustomPaper(file,'可重用 PDF',()=>assert.fail('PDF unexpectedly raster-decoded'));
assert.deepEqual(Buffer.from(synthetic),original);assert.equal(template.pages.length,1);
assert.deepEqual([template.pages[0].width,template.pages[0].height],[330,230]);
const resource=template.resources[template.pages[0].background.resource],pdf=await PDFDocument.load(mod.decode(resource.data));
assert.equal(pdf.getPageCount(),1);const native=pdf.getPage(0);
assert.equal(native.getRotation().angle,90);assert.deepEqual(native.getCropBox(),{x:12,y:15,width:230,height:330});
assert.ok(native.node.Contents());assert.ok(native.node.Resources().get(PDFName.of('Font')),'text still vector font resources');
assert.equal(native.node.get(PDFName.of('Annots')),undefined);assert.equal(native.node.get(PDFName.of('AA')),undefined);
assert.deepEqual(Object.values(pdf.context.enumerateIndirectObjects()).filter(([,o])=>o.constructor.name==='PDFPageLeaf').length,1);
assert.equal(resource.name,'纸张.pdf');assert.equal(template.pages[0].audio,undefined);
const name=mod.paperFileName(template),entry=mod.paperCandidate(name);
assert.throws(()=>mod.renamedPaperFileName(entry.id,entry.type,'..'));
assert.throws(()=>mod.renamedPaperFileName('not-a-template','pdf','invalid'));
const renamed=mod.paperCandidate(mod.renamedPaperFileName(entry.id,entry.type,'新纸名'));
assert.deepEqual(renamed,{...entry,name:'新纸名'});
assert.equal(entry.type,'pdf');assert.equal(entry.name,'可重用 PDF');assert.equal(mod.ownedPaper(mod.parseBook(JSON.stringify(template)),entry.id,entry.type),true);
assert.equal(mod.ownedPaper(mod.newBook('unrelated'),entry.id,entry.type),false);
const target=mod.newBook('User'),inserted=mod.copyPages(template.pages,template,target)[0];
assert.notEqual(inserted.id,template.pages[0].id);assert.ok(target.resources[inserted.background.resource].data===resource.data);assert.equal(inserted.audio,undefined);
const canvas=createCanvas(24,18);
for(const format of ['image/png','image/jpeg']){
 const bytes=canvas.toBuffer(format);let validate=0;
 const img=await mod.makeCustomPaper({size:bytes.byteLength,arrayBuffer:async()=>new Uint8Array(bytes).buffer},'纸',async b=>{validate++;assert.equal(b.type,format);return {width:24,height:18};});
 assert.equal(validate,1);assert.equal(img.customPaper.type,'image');assert.equal(img.pages[0].background.page,undefined);assert.equal(img.pages[0].width,24);assert.deepEqual(Buffer.from(mod.decode(img.resources[img.pages[0].background.resource].data)),bytes);
}
let reads=0;await assert.rejects(()=>mod.makeCustomPaper({size:mod.CUSTOM_PAPER_BYTES+1,arrayBuffer:async()=>{reads++;throw Error('size') }},'纸',()=>assert.fail()),/8 MiB/);assert.equal(reads,0);
await assert.rejects(()=>mod.makeCustomPaper({size:128,arrayBuffer:async()=>new Uint8Array(128).buffer},'纸',()=>assert.fail()),/仅支持 PNG、JPEG 或 PDF/);
const dir=await mkdtemp(join(tmpdir(),'penbook-local-template-roundtrip-'));
try{
 const path=join(dir,'document.penbook');target.pages.push(inserted);await createDoc(path,target);
 const r=await openDoc(path);try{
  const bg=r.book.pages[1].background;assert.equal(bg.page,0);assert.deepEqual(r.book.pages[1].items,[]);
  const source=r.source(bg.resource);const bytes=await source.read(0,source.size);
  assert.deepEqual(Buffer.from(bytes),Buffer.from(mod.decode(resource.data)));
 }finally{await r.close();}
}finally{await rm(dir,{recursive:true,force:true});}
console.log('PASS user-selected image/PDF bytes unchanged, native first PDF page/crop/rotation/text, metadata/annotations removed, scoped template ownership and insert, size caps.');
