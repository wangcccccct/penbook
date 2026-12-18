import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const {outputFiles:[bundle]}=await build({stdin:{contents:"export * from './src/held-shape';export * from './src/shape-resize';export * from './src/shape-contour';export {item,parseBook,newBook} from './src/model';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {item,startHeldShape,moveHeldShape,objectFrame,selectedResizeFrame,resizeSelectionItem,resizedShapeWidth,resizeHandles,resizeHandleAt,resizeFactors,resizeFromFrame,movedResizeHandle,axisResizable,parseBook,newBook,moveContourNode,contourWorldNodes,closedCubics}=await import('data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'));
const make=(shape,w,h,rotation=0,points)=>({...item('shape',100,100,w,h,'#613cc0'),id:shape,shape,rotation,points,width:4});
const eq=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const center=(obj,f)=>{eq(obj.x+obj.w/2,f.cx);eq(obj.y+obj.h/2,f.cy);};
const cases=[make('arrow',100,26,61,[[0,0,.5],[100,26,.5]]),make('triangle',100,60,33,[[0,60,.5],[50,0,.5],[100,60,.5]]),make('ellipse',80,80,23),make('rectangle',100,60,78),make('ellipse',110,60,45)];
for(const shape of cases){
 const f=objectFrame(shape),axes=axisResizable(shape),handles=resizeHandles(f,axes);
 assert.equal(handles.length,8);assert.equal(handles.filter(h=>h.axis!=='uniform').length,axes?4:0);
 for(const h of handles){
  const start=movedResizeHandle(f,h,[1,1]);
  const held=startHeldShape(shape,[...start,.5]);assert.deepEqual(moveHeldShape(held,[...start,.5]).shape,shape);
  assert.deepEqual(resizeHandleAt(f,start,axes,4),h);
  if(Math.hypot(start[0]-f.cx,start[1]-f.cy)<=held.dead)continue;
  for(const n of [.5,1.8,.001]){
   const desired=shape.shape==='ellipse'?[n,n]:h.axis==='width'?[n,1]:h.axis==='height'?[1,n]:[n,n],pt=movedResizeHandle(f,h,desired);
   const got=moveHeldShape(held,[...pt,.5]);
   assert.deepEqual(got.marker,pt);
   center(got.shape,f);eq(got.shape.w,shape.w*Math.max(.05,desired[0]));eq(got.shape.h,shape.h*Math.max(.05,desired[1]));
   eq(got.shape.rotation,shape.rotation);assert.strictEqual(got.shape.points,shape.points);
  }
  const ring=startHeldShape(shape,[...start,.5]);
  const move=(radius,degrees)=>{
    const dx=(start[0]-f.cx)*radius,dy=(start[1]-f.cy)*radius,d=degrees*Math.PI/180;
    return moveHeldShape(ring,[f.cx+dx*Math.cos(d)-dy*Math.sin(d),f.cy+dx*Math.sin(d)+dy*Math.cos(d),.5]);
  };
  for(const degrees of [28,100,176,192,243,319,355,364,373]){
    const moved=move(1.23,degrees).shape;
    center(moved,f);eq(moved.w,shape.w*(shape.shape==='ellipse'?1.23:h.axis==='height'?1:1.23));eq(moved.h,shape.h*(shape.shape==='ellipse'?1.23:h.axis==='width'?1:1.23));
    eq(moved.rotation,shape.rotation+(shape.shape==='ellipse'?0:degrees%360));assert.strictEqual(moved.points,shape.points);
  }
  const pos=f.cx-(start[0]-f.cx),neg=f.cy-(start[1]-f.cy);
  const across=startHeldShape(shape,[...start,.5]);
  const crossed=moveHeldShape(across,[pos,neg,.5]).shape;
  center(crossed,f);eq(crossed.rotation,shape.rotation);
  const startInside=startHeldShape(shape,[f.cx,f.cy,.5]);
  assert.equal(moveHeldShape(startInside,[...start,.5]).shape,shape);
  const liveAngle=startHeldShape(shape,[...start,.5]);
  const middle=moveHeldShape(liveAngle,[f.cx,f.cy,.5]).shape;
  center(middle,f);eq(middle.rotation,shape.rotation);
  eq(moveHeldShape(liveAngle,[pos,neg,.5]).shape.rotation,shape.rotation);
 }
}
const line=make('line',100,1,0,[[0,0,.5],[100,0,.5]]);
const anchor=(s)=>[s.x+s.points[0][0],s.y+s.points[0][1]],tip=s=>[s.x+s.points[1][0],s.y+s.points[1][1]];
const grab=[200.75,100.25,.5],stroke=startHeldShape(line,grab);
assert.equal(moveHeldShape(stroke,grab).shape,line,'an offset snapped tip does not jump when the hold begins');
for(const [px,py] of [[150,130],[100.75,100.25],[100.75,40],[65,122],[199,100]]){
 const move=moveHeldShape(stroke,[px,py,.5]);
 assert.deepEqual(move.marker,[px,py]);
 assert.deepEqual(anchor(move.shape),[100,100]);
 assert.deepEqual(tip(move.shape),[px-.75,py-.25]);
 assert.ok(move.shape.w>=1&&move.shape.h>=1);
 eq(move.shape.width,line.width*Math.max(.05,Math.hypot(px-.75-100,py-.25-100)/100));
}
const opposite=make('line',100,40,0,[[100,40,.5],[0,0,.5]]);
const reversed=moveHeldShape(startHeldShape(opposite,[100,100,.5]),[300,75,.5]).shape;
assert.deepEqual(anchor(reversed),[200,140],'drawing right-to-left fixes the actual first point, not smallest coordinate');
assert.deepEqual(tip(reversed),[300,75]);
const ellipse=cases.at(-1),f=objectFrame(ellipse),h=resizeHandles(f,true).find(h=>h.axis==='width');
const circleSize=movedResizeHandle(f,h,[ellipse.h/ellipse.w,1]);
const sf=resizeFactors(f,h,movedResizeHandle(f,h,[1,1]),circleSize);
const sized={...ellipse,...resizeFromFrame(ellipse,f,sf)};eq(sized.w,sized.h);
const original=contourWorldNodes(sized),smooth=moveContourNode(sized,5,17,-18),edited=contourWorldNodes(smooth),curves=closedCubics(smooth.points);
assert.equal(curves.length,8);assert.deepEqual(curves.at(-1).slice(4),smooth.points[0].slice(0,2));
for(const [i,p] of edited.entries()){eq(p[0],original[i][0]+(i===5?17:0));eq(p[1],original[i][1]-(i===5?18:0));}
const rotateState=startHeldShape(ellipse,[f.cx,f.cy+ellipse.h,.5]);
const rotated=moveHeldShape(rotateState,[f.cx-ellipse.h,f.cy,.5]).shape;
center(rotated,f);eq(rotated.rotation,ellipse.rotation);eq(rotated.width,ellipse.width);
const world=(f,x,y)=>[f.cx+x*Math.cos(f.angle)-y*Math.sin(f.angle),f.cy+x*Math.sin(f.angle)+y*Math.cos(f.angle)];
for(const angle of [0,22,45,90,121]){
 const ordinary=make('rectangle',100,65,angle),f=objectFrame(ordinary);
 for(const h of resizeHandles(f)){
   const dx=h.x?11*Math.sign(h.x):0,dy=h.y?26*Math.sign(h.y):0,from=world(f,h.x,h.y),to=world(f,h.x+dx,h.y+dy);
   const next=selectedResizeFrame(f,h,from,to),updated=resizeSelectionItem(ordinary,f,next),frame=objectFrame({...ordinary,...updated});
   eq(frame.w,f.w+Math.abs(dx));eq(frame.h,f.h+Math.abs(dy));eq(frame.angle,f.angle);
   const fixed=world(f,-h.x,-h.y),actual=world(frame,-Math.sign(h.x)*frame.w/2,-Math.sign(h.y)*frame.h/2);
   actual.forEach((p,i)=>eq(p,fixed[i]));
   eq(updated.width,ordinary.width*Math.sqrt(frame.w/f.w*(frame.h/f.h)));
   assert.deepEqual(resizeSelectionItem(ordinary,f,next),updated,'repainting the same input does not accumulate width');
   const stopped=selectedResizeFrame(f,h,from,world(f,-2*h.x,-2*h.y));
   assert.ok(stopped.w>0&&stopped.h>0);
 }
}
const group={cx:210,cy:170,w:200,h:120,angle:0},next={cx:240,cy:180,w:260,h:140,angle:0};
const keepA={...make('rectangle',35,24),x:110,y:110},keepB={...make('rectangle',45,50),x:265,y:180};
const aNew=resizeSelectionItem(keepA,group,next),bNew=resizeSelectionItem(keepB,group,next);
eq(aNew.x,110);eq(aNew.y,110);eq(bNew.x+bNew.w,370);eq(bNew.y+bNew.h,250);
const diag={...make('rectangle',100,100,45),x:160,y:120};
const dg=objectFrame(diag);dg.angle=0;dg.h=dg.w=Math.sqrt(2)*100;
const diagonalUpdate=resizeSelectionItem(diag,dg,{...dg,w:dg.w*1.6,cx:dg.cx+dg.w*.3});
assert.ok(Number.isFinite(diagonalUpdate.x)&&diagonalUpdate.w>0&&diagonalUpdate.h>0,'singular 45 degree object uses a finite no-shear fit');
assert.equal(diag.rotation,45);
assert.deepEqual(resizedShapeWidth({...keepA,kind:'stroke'},30,45),{});
const book=newBook();book.pages[0].items=[sized,cases[2],smooth,rotated,reversed,{...keepB,...bNew}];const [reopened,circle,,rotV1,lineV1,resizedV1]=parseBook(JSON.stringify(book)).pages[0].items;assert.deepEqual(anchor(lineV1),anchor(reversed));assert.deepEqual(tip(lineV1),tip(reversed));eq(resizedV1.width,bNew.width);eq(rotV1.rotation,rotated.rotation);center(rotV1,f);
assert.ok(axisResizable(reopened)&&!axisResizable(circle),'ellipse at equal size keeps mode after serialization while a true old circle does not');
const temp=await mkdtemp(join(tmpdir(),'penbook-resize-v2-'));
try{
 const path=join(temp,'resize.penbook');
 await createDoc(path,book);
 const v2=await openDoc(path);
 try{const [ov,ci,contour,rotV2,lineV2,resizedV2]=v2.book.pages[0].items;eq(resizedV2.width,bNew.width);assert.deepEqual(lineV2,reversed);eq(rotV2.rotation,rotated.rotation);center(rotV2,f);assert.ok(axisResizable(ov)&&!axisResizable(ci));center(ov,f);eq(ov.rotation,ellipse.rotation);assert.equal(contour.smoothContour,true);assert.deepEqual(contourWorldNodes(contour),edited);}
 finally{await v2.close();}
}finally{await rm(temp,{recursive:true,force:true});}
console.log('PASS held/selected geometry: start-anchored line, fixed center for other shapes, angle wrap and pivot crossover, ellipse axes, eight anchored handles, group layout and persisted scaling widths in V1/V2');
