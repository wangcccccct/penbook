import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const output=await build({stdin:{contents:`
export * from './src/connectors';
export * from './src/model';
export * from './src/selection-clipboard';
export * from './src/page-transfer';
export * from './src/shape-contour';
`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {snapConnector,refreshConnector,refreshPageConnectors,pointAtConnector,connectorItemPath,connectorHit,foldedHandle,item,newBook,parseBook,selectionClipboard,pasteItems,copyPages,moveContourNode}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'));
const book=newBook(),p=book.pages[0],a={...item('shape',10,20,60,40,'#123abc'),shape:'rectangle'},b={...item('shape',180,80,80,40,'#123abc'),shape:'ellipse'};
const near=(p,q)=>p&&q&&Math.hypot(p[0]-q[0],p[1]-q[1])<1e-7;
assert.equal(snapConnector([a],[40,40],8),undefined);
assert.equal(snapConnector([b],[181,82],4),undefined,'outside of ellipse geometry is not its box');
const from=snapConnector([a],[72,37],4).end,to=snapConnector([b],[178,100],4).end;
const c={...item('shape',0,0,1,1,'#123abc'),shape:'polyline',connector:{from,to,axis:'y',offset:0}};
p.items.push(a,b,c);
assert(refreshPageConnectors(p.items));
let route=connectorItemPath(c);
assert(near(route[0],[70,37])&&near(route.at(-1),[180,100]));
assert(connectorHit(c,foldedHandle(route),1));
assert(!connectorHit(c,[130,56],1));
for(const o of [a,b]){o.x+=23;o.y-=11;o.rotation+=90;o.w*=1.7;o.h*=1.7;o.shapeMirror=1;}
assert(refreshPageConnectors(p.items));
route=connectorItemPath(c);
assert(near(route[0],pointAtConnector(a,from))&&near(route.at(-1),pointAtConnector(b,to)));
assert(!near(route[0],[93,26]),'rotation/mirror affect actual anchor');
c.connector.offset+=50;
assert(refreshPageConnectors(p.items));
const edited=connectorItemPath(c);
assert(near(edited[0],route[0])&&near(edited[5],route[5])&&Math.abs(foldedHandle(edited)[1]-foldedHandle(route)[1]-50)<1e-7);
assert(edited.every((q,i)=>!i||Math.abs(q[0]-edited[i-1][0])<1e-7||Math.abs(q[1]-edited[i-1][1])<1e-7));
Object.assign(b,moveContourNode(b,4,12,12));assert(refreshPageConnectors(p.items));
assert(near(connectorItemPath(c).at(-1),pointAtConnector(b,to)));
const all=pasteItems(selectionClipboard([c,b,a],book),book);
assert.equal(all[0].connector.from.itemId,all[2].id);
assert.equal(all[0].connector.to.itemId,all[1].id);
refreshPageConnectors(all);assert(near(connectorItemPath(all[0])[0],pointAtConnector(all[2],all[0].connector.from)));
const partial=pasteItems(selectionClipboard([c,b],book),book);
assert.equal(partial[0].connector,undefined);
assert.deepEqual(partial[0].points,c.points);
const [pageCopy]=copyPages([p],book,book);
const [copyA,copyB,copyC]=pageCopy.items;
assert.equal(copyC.connector.from.itemId,copyA.id);
assert.equal(copyC.connector.to.itemId,copyB.id);
const dir=await mkdtemp(join(tmpdir(),'penbook-connector-v2-'));
try {
  assert.deepEqual(parseBook(JSON.stringify(book)).pages[0].items[2].connector,c.connector);
  const path=join(dir,'fixture.penbook');await createDoc(path,book);const live=await openDoc(path);
  const items=live.book.pages[0].items;assert.deepEqual(items[2].connector,c.connector);
  items[0].x+=7;assert(refreshPageConnectors(items));const saved=structuredClone(items[2]);
  await live.save(live.capture());await live.close();
  const again=await openDoc(path);
  try{assert.deepEqual(again.book.pages[0].items[2],saved);}finally{await again.close();}
}finally{await rm(dir,{recursive:true,force:true});}
const prev=structuredClone(c);
assert(refreshPageConnectors([a,c],true));
assert.equal(c.connector,undefined);assert.deepEqual(c.points,prev.points);
assert.equal(refreshConnector(prev,new Map([[a.id,a]])),false,'non-edit fallback leaves connector metadata intact');
console.log('PASS connector snapping, shape transforms, perimeter conversion, fold editing, copy remap and orphan fallback');

for (const corrupted of [
  'wire',false,null,[],{...prev.connector,from:{...from,reference:'ab'}},
  {...prev.connector,from:{...from,reference:{length:2}}},{...prev.connector,from:{...from,reference:[Infinity,0]}},
  {...prev.connector,from:{...from,t:NaN}},{...prev.connector,offset:Infinity},{...prev.connector,offset:1e300},
  {...prev.connector,to:{...to,itemId:from.itemId}},{...prev.connector,axis:'z'},
]){
  const o={...structuredClone(prev),connector:corrupted};
  assert.equal(refreshConnector(o,new Map([[a.id,a],[b.id,b]])),false);
  assert(refreshPageConnectors([a,b,o],true));
  assert.equal(o.connector,undefined);assert.deepEqual(o.points,prev.points);
}
for(const broken of [{points:'abcdef'},{points:{length:6}},{points:[null,[],[NaN,0],[0,0],[0,0],[0,0]]},{bw:0},{x:Infinity},{rotation:NaN}]){
  const o={...prev,...broken};assert.equal(connectorItemPath(o),undefined);assert.equal(connectorHit(o,[65,30],5),false);
  assert(refreshConnector(o,new Map([[a.id,a],[b.id,b]])));assert(connectorItemPath(o));
}
console.log('PASS malformed connector records safely retain legacy geometry and do not block copy or edit');

const q=await build({stdin:{contents:`export * from './src/connectors';export * from './src/quick-diagram';`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {diagramPorts,planQuickDiagram,connectorLayout,connectorHandles,addBend,changedBend,MAX_CONNECTOR_BENDS,validConnector}=await import('data:text/javascript;base64,'+Buffer.from(q.outputFiles[0].contents).toString('base64'));
const demo=newBook(),sheet=demo.pages[0];
const original={...item('shape',100,160,70,50,'#104070'),shape:'rounded',rotation:28};
sheet.items=[original];
const ports=diagramPorts(original);
assert.equal(ports.length,4);assert(ports.every(port=>near(port.point,pointAtConnector(original,port.end))));
assert.equal(diagramPorts({...original,shape:'line'}).length,0);
const blockers={...item('shape',243,170,60,40,'#104070'),shape:'rectangle'};
sheet.items.push(blockers);
const nextPlan=planQuickDiagram(sheet,original,'right','triangle');
assert(nextPlan.x>blockers.x+blockers.w&&nextPlan.x+nextPlan.w<sheet.width);
assert.equal(planQuickDiagram({...sheet,width:150},original,'right','rectangle'),undefined);
assert.equal(planQuickDiagram({...sheet,locked:true},original,'right','rectangle'),undefined);
const next={...item('shape',nextPlan.x,nextPlan.y,nextPlan.w,nextPlan.h,'#104070'),shape:'triangle'};
const wire={...item('shape',0,0,1,1,'#123abc'),shape:'polyline',connector:{from:nextPlan.port.end,to:{...nextPlan.to,itemId:next.id},axis:'y',offset:9}};
sheet.items.push(next,wire);
const entries=new Map([[original.id,original],[next.id,next]]);
refreshConnector(wire,entries);
const base=connectorLayout(wire,entries);
assert.equal(base.points.length,6);assert.equal(base.handles.length,0);
for(let j=0;j<3;j++){
  const layout=connectorLayout(wire,entries);
  const segmentIndex=layout.points.slice(1).map((v,i)=>[i+1,Math.hypot(v[0]-layout.points[i][0],v[1]-layout.points[i][1])]).sort((a,b)=>b[1]-a[1])[0][0];
  const first=layout.points[segmentIndex-1],last=layout.points[segmentIndex],where=[(first[0]+last[0])/2,(first[1]+last[1])/2];
  const added=addBend(wire,layout,where,4);assert(added);
  wire.connector.bends=added.bends;
  wire.connector.bends=changedBend(wire.connector,added.index,[9+j,21-j]);
  assert(refreshConnector(wire,entries));
}
assert(wire.connector.bends.length>=3);
let laid=connectorLayout(wire,entries);
assert.equal(connectorHandles(wire).length,laid.handles.length);
assert(laid.points.every((q,i)=>!i||Math.abs(q[0]-laid.points[i-1][0])<1e-7||Math.abs(q[1]-laid.points[i-1][1])<1e-7));
assert(near(laid.points[0],base.points[0])&&near(laid.points.at(-1),base.points.at(-1)));
next.rotation+=44;next.x+=12;assert(refreshConnector(wire,entries));
laid=connectorLayout(wire,entries);assert(near(laid.points.at(-1),pointAtConnector(next,wire.connector.to)));
const copiedRoute=pasteItems(selectionClipboard([wire,next,original],demo),demo);
assert.deepEqual(copiedRoute[0].connector.bends,wire.connector.bends);
assert.equal(copiedRoute[0].connector.from.itemId,copiedRoute[2].id);
assert.equal(pasteItems(selectionClipboard([wire,next],demo),demo)[0].connector,undefined);
const retained=structuredClone(wire.points);wire.connector.bends?.splice(1,1);assert(refreshConnector(wire,entries));assert.notDeepEqual(wire.points,retained);
assert.equal(validConnector({...wire.connector,bends:Array.from({length:MAX_CONNECTOR_BENDS+1},()=>[0,0])}),false);
assert.equal(validConnector({...wire.connector,bends:[[Infinity,0]]}),false);
assert.equal(validConnector({...wire.connector,bends:'bad'}),false);
assert.equal(validConnector({...wire.connector,bends:[[1,2],[3,4]]}),true);
console.log('PASS quick diagram ports, short of edge/overlap rejection, multiple orthogonal bends, layout after anchoring transform, route-limit and validation');

const dirMany=await mkdtemp(join(tmpdir(),'penbook-custom-bends-v2-'));
try {
  const f=join(dirMany,'route.penbook');await createDoc(f,demo);const doc=await openDoc(f);
  try{
    const path=doc.book.pages[0].items.at(-1);assert.deepEqual(path.connector.bends,wire.connector.bends);assert.deepEqual(path.points,wire.points);
    assert(near(connectorItemPath(path).at(-1),pointAtConnector(doc.book.pages[0].items[2],path.connector.to)));
  }finally{await doc.close();}
}finally{await rm(dirMany,{recursive:true,force:true});}
