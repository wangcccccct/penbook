import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundled=await build({
  stdin:{contents:`
    export * from './src/ruler';
    export * from './src/selection-layout';
    export * from './src/pen-input';
    export { SnapshotStore } from './src/history';
    export { item, newBook } from './src/model';
  `,resolveDir:process.cwd()},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {initialRuler,moveRulerHandle,moveRulerBody,latchRuler,projectRulerStroke,rulerGeometry,setRulerAngle,RULER_DEPTH,corners,layoutSelection,movableUnits,movingEdges,targetEdges,snapOffset,polygonHits,appendInkPacket,appendRelease,SnapshotStore,item,newBook}=
  await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'));

const ruler=initialRuler(250,250);
assert.ok(moveRulerHandle(ruler,'b',[123,123,.5],250,250));
assert.deepEqual(ruler.b,[123,123,.5]);
assert.ok(!moveRulerHandle(ruler,'a',[123,124,.5],250,250),'ruler must not collapse');
assert.ok(moveRulerHandle(ruler,'a',[-20,300,.5],250,250));
assert.deepEqual(ruler.a,[0,250,.5],'handle stays on the page');
const horizontal={a:[0,100,.5],b:[200,100,.5]},eps=1e-9;
for(const zoom of [.15,.25,1,2.5,4,8]){
  const top=[50,96-9/zoom,.37],bottom=[50,132+9/zoom,.42];
  const high=latchRuler(top,horizontal,zoom,4),low=latchRuler(bottom,horizontal,zoom,4);
  assert.equal(high?.edge,'top');assert.equal(low?.edge,'bottom');
  assert.deepEqual(projectRulerStroke(top,high),[50,96,.37]);
  assert.deepEqual(projectRulerStroke(bottom,low),[50,132,.42]);
  assert.deepEqual(projectRulerStroke(top,low),[50,132,.37],'do not switch latched edge');
  assert.equal(latchRuler([50,96-11/zoom,.42],horizontal,zoom,4),undefined);
  assert.equal(latchRuler([201+10/zoom,100,.4],horizontal,zoom,4),undefined);
}
assert.equal(latchRuler([50,100+RULER_DEPTH/2,.5],horizontal,.15,1)?.edge,'top','ties deterministic');
const body=initialRuler(250,250),original=structuredClone(body);assert.ok(moveRulerBody(body,original,15,23,250,250));
assert.deepEqual(body.a,[75,130.5,.5]);assert.equal(rulerGeometry(body).length,rulerGeometry(original).length);
assert.ok(setRulerAngle(body,37.125,250,250));
assert.ok(Math.abs(rulerGeometry(body).degrees-37.125)<eps);assert.ok(Math.abs(rulerGeometry(body).length-rulerGeometry(original).length)<eps);
assert.ok(moveRulerBody(body,structuredClone(body),100,100,250,250));const fitted=rulerGeometry(body);
assert.ok(fitted.b[0]<=250+eps&&fitted.b[1]+fitted.ny*RULER_DEPTH<=250+eps);
assert.equal(setRulerAngle(body,NaN,250,250),false);
assert.equal(setRulerAngle({a:[0,0,.5],b:[240,0,.5]},90,250,100),false,'do not shrink guide to enter target angle');
const angled={a:[0,0,.5],b:[100,100,.5]},rect={left:0,top:0,width:200,height:200};
const latched=latchRuler([1,1,.4],angled,1,0);
const points=[[1,1,.4]],snap=p=>projectRulerStroke(p,latched);
appendInkPacket({clientX:999,clientY:999,pressure:.5,getCoalescedEvents:()=>[
  {clientX:31,clientY:29,pressure:.28},{clientX:68,clientY:36,pressure:.71},
]},points,rect,200,200,1,snap);
appendRelease(points,snap([80,94,.05]),0);
for(const [x,y] of points)assert.equal(x,y,'all real samples, including release, remain on the same ruler line');
assert.deepEqual(points.map(p=>p[2]),[.4,.28,.71,.71]);
assert.equal(points.length,4);

function make(id,x,y,w,h,props={}){
  return {...item('shape',x,y,w,h,'#333333'),id,...props};
}
const a=make('a',10,8,15,12),b=make('b',51,26,19,8,{group:'move-together'}),
  b2=make('b2',55,29,8,2,{group:'move-together'}),c=make('c',110,32,12,5),
  locked=make('locked',-100,12,10,8,{group:'locked-group',locked:true}),
  lockedGroupMember=make('pairLocked',60,70,16,7,{group:'locked-group'});
const items=[a,b,b2,c,locked,lockedGroupMember],selection=new Set(['a','b','c','pairLocked']);
const units=movableUnits(items,selection);
assert.deepEqual(units.map(u=>u.items.map(o=>o.id)),[['a'],['b','b2'],['c']]);
const aligned=layoutSelection(units,'x','min');
assert.equal(aligned.get(b),-41);
assert.equal(aligned.get(b2),-41);
assert.ok(!aligned.has(locked)&&!aligned.has(lockedGroupMember));
assert.equal(layoutSelection(units,'x','gap').get(b),7);
const book=newBook('undo fixture');
book.pages[0].items=items;
const history=new SnapshotStore(),before=history.capture(book);
for(const [o,dx] of aligned)o.x+=dx;
const after=history.capture(book);
assert.equal(b.x,10);
assert.equal(b2.x,14);
assert.equal(lockedGroupMember.x,60);
book.pages=structuredClone(before.pages);
assert.equal(book.pages[0].items.find(o=>o.id==='b').x,51);
book.pages=structuredClone(after.pages);
assert.equal(book.pages[0].items.find(o=>o.id==='b2').x,14);
assert.equal(book.pages[0].items.find(o=>o.id==='locked').x,-100);

const source=movingEdges([a]),targets=targetEdges([make('neighbor',110,32,12,5),locked]);
assert.equal(snapOffset(84,'x',source,targets.x,0,2),85);
assert.equal(snapOffset(82,'x',source,targets.x,0,2),82);
assert.equal(snapOffset(16,'x',source,[],10,2),15);
assert.equal(snapOffset(11,'x',source,[],0,20),11);
const rotating=make('diagonal',20,20,60,10,{rotation:45}),poly=corners(rotating);
assert.equal(poly.length,4);
assert.ok(polygonHits(rotating,[[48,5,.5],[52,5,.5],[52,55,.5],[48,55,.5]]),'crossing only an edge still selects a rotated object');
assert.ok(polygonHits(rotating,[[49,24,.5],[51,24,.5],[51,26,.5],[49,26,.5]]),'polygon fully inside item selects');
assert.ok(!polygonHits(rotating,[[-20,0,.5],[-10,0,.5],[-10,10,.5],[-20,10,.5]]));
console.log('PASS: ruler reachability and pressure-preserving coalesced snap at 0.15× to 8×; rotated polygon hit test, grid/object snapping, group alignment/distribution and locked-safe undo/redo.');

const {readFile}=await import('node:fs/promises');
const viewCode=(await readFile('src/view.ts','utf8')).replace(/^import .*;\n/gm,'');
const {outputFiles:[vBundle]}=await build({stdin:{contents:`
import { projectPoint,appendInkPacket,appendRelease } from './src/pen-input';
import { projectRulerStroke } from './src/ruler';
import { defaultLassoFilters,lassoSelection } from './src/lasso-options';
const t=(key,...args)=>args.reduce((text,value,index)=>text.split('{'+index+'}').join(value??''),key);
const FileView=class{};
`+viewCode,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'node'});
const {PenbookView}=await import('data:text/javascript;base64,'+Buffer.from(vBundle.text).toString('base64'));
const view=Object.create(PenbookView.prototype);
const page={id:'ruler-page',width:200,height:200,items:[rotating,make('far',160,160,35,25)]};
const surface={sheet:{getBoundingClientRect:()=>rect},page,ui:{style:{}}};
let gestureCommitted=false,paints=0;
Object.assign(view,{zoom:1,tool:'pen',book:{pages:[page]},index:0,touches:new Map(),plugin:{settings:{pressure:1}},
gesture:{surface,pointer:7,tool:'pen',points:[[1,1,.4]],last:[1,1,.4],ruler:latched},
scheduleShape(){},queuePreview(){},finishGesture(commit){gestureCommitted=commit;},run(fn){return fn();},paintUI(){paints++;},updateSelectionBar(){},repaint(){}});
const pe={pointerType:'pen',pointerId:7,preventDefault(){},clientX:35,clientY:25,pressure:.58};
view.pointerMove(pe,surface);
view.pointerUp({...pe,clientX:60,clientY:80,pressure:0});
assert.ok(gestureCommitted);
assert.deepEqual(view.gesture.points.map(([x,y,p])=>[Math.round(x*1e9)/1e9,Math.round(y*1e9)/1e9,p]),[[1,1,.4],[30,30,.58],[70,70,.58]]);
delete view.gesture;
view.polygonPoint(surface,[17,7,.5]);
view.polygonPoint(surface,[82,7,.5]);
view.polygonPoint(surface,[50,60,.5]);
view.polygonPoint(surface,[17,7,.5]);
assert.deepEqual([...view.selection],['diagonal'],'clicking the first vertex closes, selects, and discards the pending polygon');
assert.ok(!view.polygon);
assert.equal(paints,3);
console.log('PASS: actual view ruler drag-stroke path, release and polygon closure.');
