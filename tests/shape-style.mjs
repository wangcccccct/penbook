import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const result=await build({stdin:{contents:"export * from './src/shape-style';export * from './src/connectors';export {axisResizable} from './src/shape-resize';export {item,newBook,parseBook} from './src/model';export {selectionClipboard,pasteItems} from './src/selection-clipboard';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {item,newBook,parseBook,normalizedFillColor,shapeFill,canFillShape,shapeMirrorSigns,selectedLocalShapes,flipSelectedShapes,selectionClipboard,pasteItems,ordinaryShapeType,replaceOrdinaryShape,axisResizable,pointAtConnector,snapConnector}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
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

const box={...item('shape',20,40,180,80,'#133452'),shape:'rectangle',bw:120,bh:40,rotation:53,shapeMirror:2,width:7,strokeStyle:'dashed',fill:true,fillColor:'#112233',text:'标签',fontSize:13};
const types=['rectangle','rounded','ellipse','circle','triangle','diamond'];
for(const start of types){
 const source=replaceOrdinaryShape(box,start)??box, before=structuredClone(source);
 for(const finish of types){
  const next=replaceOrdinaryShape(source,finish);
  if(start===finish){assert.equal(next,undefined);continue;}
  assert.equal(ordinaryShapeType(next),finish);
  for(const prop of ['id','rotation','shapeMirror','width','strokeStyle','color','fill','fillColor','text','fontSize','opacity'])assert.equal(next[prop],source[prop]);
  near(next.x+next.w/2,source.x+source.w/2);near(next.y+next.h/2,source.y+source.h/2);
  if(finish==='circle'){assert.equal(next.w,next.h);assert.equal(next.bw,next.bh);near(next.w*next.h,source.w*source.h);near(next.bw*next.bh,source.bw*source.bh);assert(!axisResizable(next));}
  else for(const prop of ['x','y','w','h','bw','bh'])assert.equal(next[prop],source[prop]);
  if(finish==='triangle')assert(!axisResizable(next)&&!next.points);
  if(finish==='ellipse')assert(axisResizable(next));
 }
 assert.deepEqual(source,before);
}
const capturedEnd=snapConnector([box],[box.x+box.w/2,box.y+box.h/2],Infinity).end;
assert.equal(capturedEnd.itemId,box.id);for(const type of types.slice(1)){
 const next=replaceOrdinaryShape(box,type),anchor=pointAtConnector(next,capturedEnd);
 assert(anchor?.every(Number.isFinite),type+' connector fallback must remain attached');
}
const measuredTriangle={...box,shape:'triangle',points:[[10,4,.5],[90,7,.6],[20,38,.7]]};
assert.equal(replaceOrdinaryShape(measuredTriangle,'triangle'),undefined);
assert(!replaceOrdinaryShape(measuredTriangle,'rounded').points);
for(const patch of [{locked:true},{group:'g'},{shape:'polygon',smoothContour:true},{shape:'polyline'},{shape:'line'},{shape:'arrow'},{kind:'text'},{pdfAnnotationId:'id'},{pdfMarkup:{subtype:'Square'}},{pdfNative:{id:'n'}},{connector:{}},{w:0},{rotation:Infinity}]){
 assert.equal(replaceOrdinaryShape({...box,...patch},'circle'),undefined);
}
assert.equal(replaceOrdinaryShape(box,'constructor'),undefined);
console.log('PASS closed shape replacement: identity, transform and style, real circle/ellipse dimensions, connector outline fallback, blocked unsupported edits');
