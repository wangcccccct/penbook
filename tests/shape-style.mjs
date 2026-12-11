import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const result=await build({stdin:{contents:"export * from './src/shape-style';export {item,newBook,parseBook} from './src/model';export {selectionClipboard,pasteItems} from './src/selection-clipboard';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {item,newBook,parseBook,normalizedFillColor,shapeFill,canFillShape,shapeMirrorSigns,selectedLocalShapes,flipSelectedShapes,selectionClipboard,pasteItems}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
const alpha=item('shape',80,60,104,37,'#103040');
Object.assign(alpha,{shape:'arrow',rotation:29,bw:80,bh:52,group:'f',points:[[11,4,.4],[76,42,.9]]});
const beta=item('shape',200,20,113,35,'#423000');
Object.assign(beta,{shape:'triangle',rotation:-49,bw:45,bh:29,group:'f',points:[[5,0,.5],[37,11,.5],[4,25,.5]],fill:true,fillColor:'#AABBCC'});
const book=newBook();book.pages[0].items=[alpha,beta];
const old=JSON.stringify(book);
const select=new Set([alpha.id]);assert.deepEqual(selectedLocalShapes(book.pages[0].items,select),[alpha,beta]);
for(const blocked of [{locked:true},{kind:'stroke'},{pdfAnnotationId:'native'},{pdfMarkup:{subtype:'Square'}},{pdfNative:{id:'native'}}]){
  assert.deepEqual(selectedLocalShapes([alpha,{...beta,...blocked}],select),[]);
}
function world(o,p){
  const [mx,my]=shapeMirrorSigns(o), t=o.rotation*Math.PI/180, dx=(p[0]*o.w/o.bw-o.w/2)*mx,dy=(p[1]*o.h/o.bh-o.h/2)*my;
  return [o.x+o.w/2+dx*Math.cos(t)-dy*Math.sin(t),o.y+o.h/2+dx*Math.sin(t)+dy*Math.cos(t)];
}
for(const side of ['horizontal','vertical']){
  const axis=side==='horizontal'?0:1,changed=flipSelectedShapes([alpha,beta],side),again=flipSelectedShapes(changed,side);
  const points=[...alpha.points,...beta.points],before=[...alpha.points.map(p=>world(alpha,p)),...beta.points.map(p=>world(beta,p))];
  const after=[...alpha.points.map(p=>world(changed[0],p)),...beta.points.map(p=>world(changed[1],p))];
  const sum=before[0][axis]+after[0][axis];
  points.forEach((_,i)=>{near(before[i][axis]+after[i][axis],sum);near(before[i][1-axis],after[i][1-axis]);});
  again.forEach((o,i)=>{const before=[alpha,beta][i];assert.equal(o.rotation,before.rotation);near(o.x,before.x);near(o.y,before.y);assert.ok(!('shapeMirror' in o));});
  const parsed=parseBook(JSON.stringify({...book,pages:[{...book.pages[0],items:changed}]}));
  assert.deepEqual(parsed.pages[0].items,changed);
}
assert.equal(JSON.stringify(book),old);
assert.equal(normalizedFillColor('#012ABC'),'#012abc');
assert.equal(normalizedFillColor('url(https://example.org)'),undefined);
assert.equal(normalizedFillColor('#123" style="x'),undefined);
assert.equal(shapeFill(beta),'#aabbcc');
assert.equal(shapeFill({...beta,fillColor:'url(#x)'}),beta.color);
assert.equal(shapeFill({...beta,pdfNative:{id:'native'}}),beta.color);
assert.equal(shapeFill({...beta,pdfAnnotationId:'from Penbook archive'}),'#aabbcc');
assert.equal(shapeFill({...alpha,fill:true,fillColor:'#00ff21'}),undefined);
const oldPolyline={...alpha,shape:'polyline',fill:true,fillColor:'#00ff21'};
assert.equal(canFillShape(oldPolyline),false);assert.equal(shapeFill(oldPolyline),oldPolyline.color);
const flipped=flipSelectedShapes([alpha,beta],'vertical');
const document=newBook('Flip round trip');document.pages[0].items=flipped;
const copied=pasteItems(selectionClipboard(flipped,document),document,0);
assert.ok(copied.every((o,i)=>o.id!==flipped[i].id&&o.shapeMirror===2&&o.fillColor===flipped[i].fillColor));
assert.equal(copied[0].group,copied[1].group);assert.notEqual(copied[0].group,flipped[0].group);
const d=await mkdtemp(join(tmpdir(),'penbook-shape-style-v2-'));
try{
  const path=join(d,'mirror.penbook');
  await createDoc(path,document);const db=await openDoc(path);
  const page=db.book.pages[0];assert.deepEqual(page.items,flipped);
  page.items=flipSelectedShapes(page.items,'horizontal');
  assert.ok(page.items.every(o=>o.shapeMirror===3));
  const edit=structuredClone(page.items);await db.save(db.capture());await db.close();
  const reopened=await openDoc(path);try{assert.deepEqual(reopened.book.pages[0].items,edit);}finally{await reopened.close();}
}finally{await rm(d,{recursive:true,force:true});}
console.log('PASS shape style: atomic groups, rotated/nonuniform reflection on both page axes, no unsafe colors, exact legacy object and wire behavior');
