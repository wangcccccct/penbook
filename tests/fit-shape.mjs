import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from 'esbuild';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const code=await build({stdin:{resolveDir:process.cwd(),contents:`
export {fitFreeShape} from './src/fit-shape';
export {contourWorldNodes,canEditContour,moveContourNode} from './src/shape-contour';
export {shapeCommands,shapeGeometry} from './src/shape-path';
export {newBook,parseBook} from './src/model';
`},write:false,bundle:true,format:'esm'});
const {fitFreeShape,contourWorldNodes,canEditContour,moveContourNode,shapeCommands,shapeGeometry,newBook,parseBook}=await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].text).toString('base64'));
const commands=o=>shapeCommands(shapeGeometry(o));
const samples=(v,n=16,noise=.28)=>v.slice(1).flatMap(([x,y],i)=>Array.from({length:n},(_,j)=>{
 const u=j/n;return [v[i][0]+(x-v[i][0])*u+noise*Math.sin(j*1.96),v[i][1]+(y-v[i][1])*u+noise*Math.cos(j*1.6),.2];
})).concat([[...v.at(-1),.5]]);
for(const z of [.5,1,3]){
 for(const turnCount of [3,9,25]){
  const verts=Array.from({length:turnCount+2},(_,i)=>[8+i*16,40+22*(i%2)]);
  const fitted=fitFreeShape(samples(verts).map(([x,y,p])=>[x/z,y/z,p]),'#333333',3,z);
  const points=contourWorldNodes(fitted).map(([x,y])=>[x*z,y*z]);
  assert.equal(fitted.shape,'polyline');
  for(const [x,y] of verts)assert.ok(points.some(q=>Math.hypot(q[0]-x,q[1]-y)<1.8),JSON.stringify({x,y,points}));
  assert.ok(points.length<=verts.length+2,JSON.stringify(points));assert.ok(commands(fitted).every(c=>c[0]!=='C'),JSON.stringify(fitted));
 }
}
const curve=Array.from({length:121},(_,i)=>[20+i,80+24*Math.sin(i/120*Math.PI*2),.5]);
const s=fitFreeShape(curve,'#212121',3,1);
assert.ok(commands(s).filter(c=>c[0]==='C').length>=5);
assert.ok(s.points.length<=15);
const mixed=fitFreeShape([...samples([[0,20],[40,20],[40,50]],12,0),...curve.map(([x,y,p])=>[x+20,y-30,p])],'#333333',3,1);
assert.ok(commands(mixed).some(c=>c[0]==='L'));assert.ok(commands(mixed).some(c=>c[0]==='C'));
assert.ok(contourWorldNodes(mixed).some(p=>Math.hypot(p[0]-40,p[1]-20)<1.5));
const closed=fitFreeShape(samples([[10,10],[75,10],[77,40],[48,62],[23,51],[10,10]],20,0),'#121212',3,1);
assert.equal(closed.shape,'polygon');assert.equal(commands(closed).at(-1)[0],'Z');
assert.equal(fitFreeShape([[1,1,.5],[1.1,1.1,.5]],'#000000',2,1),null);
assert.ok(!canEditContour({...s,fittedPath:{smooth:'x'}}));
assert.ok(commands({...s,fittedPath:{smooth:'x'}}).every(c=>c[0]!=='C'));
const o={...s,rotation:31,w:s.w*.8,h:s.h*1.7,shapeMirror:1};
const before=contourWorldNodes(o),move=moveContourNode(o,3,12,-6),after=contourWorldNodes(move);
assert.ok(canEditContour(o));assert.ok(commands(move).some(c=>c[0]==='C'));
for(let i=0;i<before.length;i++)assert.ok(Math.hypot(before[i][0]+(i===3?12:0)-after[i][0],before[i][1]-(i===3?6:0)-after[i][1])<.00001);
const b=newBook('fitted');b.pages[0].items=[s,mixed,closed,move];
assert.deepEqual(parseBook(JSON.stringify(b)).pages[0].items,b.pages[0].items.map(o=>JSON.parse(JSON.stringify(o))));
const temp=await mkdtemp(join(tmpdir(),'pb-fitted-test-'));
try{
 const target=join(temp,'test.penbook');await createDoc(target,b);
 const reopened=await openDoc(target);
 try{assert.deepEqual(reopened.book.pages[0].items.map(commands),b.pages[0].items.map(commands));}finally{await reopened.close();}
}finally{await rm(temp,{recursive:true,force:true});}
console.log('PASS shape fit with three scales/25 corners, S and mixed curves, closed and damaged fallback, transformed contour edits and V1/V2 reopen');
