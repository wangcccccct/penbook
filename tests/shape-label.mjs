import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import * as store from '../src/storage-v2/doc.mjs';
const {outputFiles:[bundle]}=await build({stdin:{resolveDir:process.cwd(),contents:`
  export * from './src/shape-label';export * from './src/search';
  export {item,newBook,parseBook} from './src/model';export {installHooks} from './src/storage-v2/hooks';
  export {SnapshotStore} from './src/history';
`},write:false,format:'esm',platform:'node',bundle:true});
const a=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));a.installHooks(store);
const shape=(type,pts)=>({...a.item('shape',10,20,220,150,'#1b273e'),shape:type,points:pts?.map(([x,y])=>[x,y,.5])});
const assertInside=(f,inside)=>{for(let x=0;x<=10;x++)for(let y=0;y<=10;y++)assert.ok(inside(f.x+f.w*x/10,f.y+f.h*y/10));};
const box=shape('rectangle'),ellipse=shape('ellipse'),diamond=shape('diamond'),tri=shape('triangle');
assertInside(a.shapeLabelFrame(box),(x,y)=>x>0&&x<220&&y>0&&y<150);
assertInside(a.shapeLabelFrame(ellipse),(x,y)=>((x-110)/110)**2+((y-75)/75)**2<1);
assertInside(a.shapeLabelFrame(diamond),(x,y)=>Math.abs(x-110)/110+Math.abs(y-75)/75<1);
assertInside(a.shapeLabelFrame(tri),(x,y)=>y>0&&y<150&&Math.abs(x-110)<y*110/150);
const c=shape('polygon',[[0,0],[220,0],[220,45],[58,45],[58,105],[220,105],[220,150],[0,150]]);
const f=a.shapeLabelFrame(c);assertInside(f,(x,y)=>x<58||y<45||y>105);
const mirrored={...tri,shapeMirror:2};const reflected=a.reflectedLabelFrame(mirrored,a.shapeLabelFrame(mirrored));assert.ok(reflected.y<a.shapeLabelFrame(tri).y);
assert.ok(!a.canLabelShape(shape('arrow')));assert.ok(!a.canLabelShape({...tri,pdfAnnotationId:'9R'}));
assert.ok(a.canLabelShape({...tri,shapeLabel:'archived',pdfAnnotationId:'9R'}));
assert.ok(!a.canLabelShape({...tri,shapeLabel:'untrusted',pdfNative:{id:'9R'}}));
assert.equal(a.shapeLabelText({...box,text:'old shape with unannotated metadata'}),'');
assert.equal(a.sanitizeShapeLabel('A\x00\r\n国\ud800 🙂'),'A\n国 🙂');
assert.equal(a.sanitizeShapeLabel('a'.repeat(599)+'🙂'),'a'.repeat(599));
const text={...box,text:'untouched old payload',shapeLabel:'原始文字\nEnglish 👩‍👧 e\u0301'};
const measure=(value,size)=>Array.from(value).length*size*.65;
const layout=a.labelLayout(text,a.shapeLabelFrame(text),measure);
assert.deepEqual(layout.lines,text.shapeLabel.split('\n'));assert.ok(layout.size>=12);
const long={...tri,shapeLabel:'中文和英文都要排在图形内部 👩‍👧 test '.repeat(80)};
const t=a.labelLayout(long,a.shapeLabelFrame(long),measure);
assert.ok(t.lines.at(-1).endsWith('…'));assert.ok(t.lines.every(x=>!x.includes('\ud800')));
assert.ok(t.lines.length*t.lh<=a.shapeLabelFrame(long).h);
const note=a.newBook('shape-label'),p=note.pages[0];p.items=[text];const stored=JSON.stringify(note);
const parsed=a.parseBook(stored);assert.equal(parsed.pages[0].items[0].shapeLabel,text.shapeLabel);assert.equal(parsed.pages[0].items[0].text,'untouched old payload');
assert.equal(a.matchPage(a.indexPage(parsed.pages[0],0),'原始文字')?.kind,'item');
const history=new a.SnapshotStore(),prior=history.capture(note);note.pages[0].items[0].shapeLabel='替换';
assert.equal(prior.pages[0].items[0].shapeLabel,'原始文字\nEnglish 👩‍👧 e\u0301');assert.equal(prior.pages[0].items[0].w,220);
const dir=await mkdtemp(join(tmpdir(),'penbook-shape-label-storage-'));
try{
  const path=join(dir,'page.penbook');await store.createDoc(path,parsed);
  const doc=await store.openDoc(path);
  try{
    const page=doc.book.pages[0];
    assert.ok(store.pendingPage(page));
    assert.equal(a.matchPage(a.indexPage(page,0),'原始文字')?.kind,'item');
    assert.ok(store.pendingPage(page));assert.equal(a.shapeLabelText(page.items[0]),prior.pages[0].items[0].shapeLabel);
    page.items[0].shapeLabel='替换后汉字';await doc.save(doc.capture());
  }finally{await doc.close();}
  const reload=await store.openDoc(path);try{assert.equal(a.matchPage(a.indexPage(reload.book.pages[0],0),'替换后汉字')?.kind,'item');}finally{await reload.close();}
}finally{await rm(dir,{recursive:true,force:true});}
console.log('PASS shape label geometry, concave clipping, no mirrored glyphs, Unicode and V1/V2 searchable persistence/undo.');
