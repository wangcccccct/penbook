import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const bundle=await build({stdin:{contents:"export * from './src/graphite-shape';export * from './src/model';export * from './src/fit-shape';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm'});
const {graphiteShapeTexture,isGraphiteShape,fitFreeShape,newBook,parseBook,item}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const mark={...item('shape',35,42,170,60,'#472d23'),pen:'pencil',pencilTexture:'grain',shape:'ellipse',ellipseAxes:true,width:6,opacity:.72};
const curved={...fitFreeShape(Array.from({length:181},(_,i)=>[20+i,50+30*Math.sin(i/27),.5]),'#472d23',5,1),pen:'pencil',opacity:.72};
assert.equal(curved.kind,'shape');
assert.ok(curved.fittedPath.smooth.length);
assert.ok(isGraphiteShape(mark)&&!isGraphiteShape({...mark,pen:'fountain'}));
const fingerprint=o=>graphiteShapeTexture(o);
for(const o of [mark,curved]){
 const original=fingerprint(o);assert.ok(original.marks>100);assert.ok(original.paths.every(p=>p.length>0));
 assert.deepEqual(fingerprint({...o,rotation:31,x:55,y:61}),original,'pose does not reseed local graphite');
 assert.notDeepEqual(fingerprint({...o,w:o.w*1.2,width:o.width*1.1}),original,'geometry and width update local graphite');
}
const book=newBook();book.pages[0].items=[mark,curved];
assert.deepEqual(parseBook(JSON.stringify(book)).pages[0].items.map(fingerprint),[mark,curved].map(fingerprint));
const temp=await mkdtemp(join(tmpdir(),'penbook-graphite-shape-'));
try{
 const path=join(temp,'fixture.penbook');await createDoc(path,book);
 const store=await openDoc(path);try{
  assert.deepEqual(store.book.pages[0].items.map(fingerprint),[mark,curved].map(fingerprint));
  assert.deepEqual(store.book.pages[0].items.map(o=>o.pen),['pencil','pencil']);
  assert.deepEqual(store.book.pages[0].items.map(o=>o.pencilTexture),['grain',undefined]);
 }finally{await store.close();}
}finally{await rm(temp,{recursive:true,force:true});}
console.log('PASS editable pencil shapes retain deterministic graphite in V1/V2, through move/rotation and width/size changes');
