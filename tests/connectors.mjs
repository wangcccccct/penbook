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
