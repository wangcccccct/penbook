import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const {outputFiles:[bundle]}=await build({stdin:{contents:"export * from './src/held-shape';export * from './src/shape-resize';export * from './src/shape-contour';export {item,parseBook,newBook} from './src/model';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {item,startHeldShape,moveHeldShape,objectFrame,resizeHandles,resizeHandleAt,resizeFactors,resizeFromFrame,movedResizeHandle,axisResizable,parseBook,newBook,moveContourNode,contourWorldNodes,closedCubics}=await import('data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'));
const make=(shape,w,h,rotation=0,points)=>({...item('shape',100,100,w,h,'#613cc0'),id:shape,shape,rotation,points,width:4});
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const center=(obj,f)=>{eq(obj.x+obj.w/2,f.cx);eq(obj.y+obj.h/2,f.cy);};
const cases=[make('line',100,1,0,[[0,0,.5],[100,0,.5]]),make('triangle',100,60,33,[[0,60,.5],[50,0,.5],[100,60,.5]]),make('ellipse',80,80,23),make('rectangle',100,60,78),make('ellipse',110,60,45)];
for(const shape of cases){
 const f=objectFrame(shape),axes=axisResizable(shape),handles=resizeHandles(f,axes);
 assert.equal(handles.length,8);assert.equal(handles.filter(h=>h.axis!=='uniform').length,axes?4:0);
 for(const h of handles){
  const start=movedResizeHandle(f,h,[1,1]);
  const held=startHeldShape(shape,[...start,.5]);assert.deepEqual(moveHeldShape(held,[...start,.5]).shape,shape);
  assert.deepEqual(resizeHandleAt(f,start,axes,4),h);
  for(const n of [.5,1.8,-1]){
   const desired=h.axis==='width'?[n,1]:h.axis==='height'?[1,n]:[n,n],pt=movedResizeHandle(f,h,desired);
   const got=moveHeldShape(held,[...pt,.5]).shape;
   center(got,f);eq(got.w,shape.w*Math.max(.05,desired[0]));eq(got.h,shape.h*Math.max(.05,desired[1]));
   assert.equal(got.rotation,shape.rotation);assert.strictEqual(got.points,shape.points);
  }
 }
}
const ellipse=cases.at(-1),f=objectFrame(ellipse),h=resizeHandles(f,true).find(h=>h.axis==='width');
const circleSize=movedResizeHandle(f,h,[ellipse.h/ellipse.w,1]);
const sf=resizeFactors(f,h,movedResizeHandle(f,h,[1,1]),circleSize);
const sized={...ellipse,...resizeFromFrame(ellipse,f,sf)};eq(sized.w,sized.h);
const original=contourWorldNodes(sized),smooth=moveContourNode(sized,5,17,-18),edited=contourWorldNodes(smooth),curves=closedCubics(smooth.points);
assert.equal(curves.length,8);assert.deepEqual(curves.at(-1).slice(4),smooth.points[0].slice(0,2));
for(const [i,p] of edited.entries()){eq(p[0],original[i][0]+(i===5?17:0));eq(p[1],original[i][1]-(i===5?18:0));}
const book=newBook();book.pages[0].items=[sized,cases[2],smooth];const [reopened,circle]=parseBook(JSON.stringify(book)).pages[0].items;
assert.ok(axisResizable(reopened)&&!axisResizable(circle),'ellipse at equal size keeps mode after serialization while a true old circle does not');
const temp=await mkdtemp(join(tmpdir(),'penbook-resize-v2-'));
try{
 const path=join(temp,'resize.penbook');
 await createDoc(path,book);
 const v2=await openDoc(path);
 try{const [ov,ci,contour]=v2.book.pages[0].items;assert.ok(axisResizable(ov)&&!axisResizable(ci));center(ov,f);eq(ov.rotation,ellipse.rotation);assert.equal(contour.smoothContour,true);assert.deepEqual(contourWorldNodes(contour),edited);}
 finally{await v2.close();}
}finally{await rm(temp,{recursive:true,force:true});}
console.log('PASS held/selected geometry: fixed center, rotated local axes, four corners, both signs, no flips or legacy ellipse confusion');
