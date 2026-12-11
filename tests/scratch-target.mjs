import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const {outputFiles:[bundle]}=await build({stdin:{contents:`
export * from './src/scratch-target';
export * from './src/scratch-gesture';
export {Renderer} from './src/render';
export {stroke,item} from './src/model';
`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {scratchBaseline,scratchTargetIds,detectScratch,Renderer,stroke,item}=await import('data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'));
const p=[];
for(let pass=0;pass<7;pass++)for(let i=0;i<10;i++)p.push([35+60*(pass%2?1-i/9:i/9),22+Math.sin(i)*.45,.5]);
assert.ok(detectScratch(p,1,450));
const candidate=stroke(p,'#333333',3,'ballpoint'),render=new Renderer();
const pen=(id,x,y,w=4)=>Object.assign(stroke([[x,y-5,.5],[x,y+5,.5]],'#333333',w,'ballpoint'),{id});
const good=pen('good',53,22),near=pen('near',60,33),locked=Object.assign(pen('lock',54,22),{locked:true}),
 group=Object.assign(pen('group',56,22),{group:'group-a'}),
 pdf=Object.assign(pen('pdf',57,22),{pdfNative:{resource:'private',page:0}}),pdfMarked=Object.assign(pen('pdfMarked',58,22),{pdfMarkup:{subtype:'Highlight'}}),
 unpainted=Object.assign(pen('transparent',59,22),{opacity:0}),dotted=Object.assign(pen('dash',62,22),{strokeStyle:'dashed'}),
 resolved=Object.assign(pen('resolved',64,22),{resolved:true}),shape={...item('shape',44,20,9,9,'#000000'),id:'shape'},
 marker=Object.assign(pen('marker',70,22),{pen:'highlighter',opacity:.3}), rotated=Object.assign(pen('rot',78,22),{rotation:42}), insert=pen('later',80,22), replaced=pen('replaced',81,22);
const hole=Object.assign(pen('hole',0,0),{x:10,y:0,w:110,h:50,bw:110,bh:50,frozenInk:[[[0,0],[110,0],[110,50],[0,50]],[[10,10],[10,36],[100,36],[100,10]]]});
const masked=Object.assign(pen('mask',85,22),{eraseMasks:[[[[0,0],[100,0],[100,100],[0,100]]]]});
const nearBounds=Object.assign(pen('bbox',92,22),{x:30,y:20,w:90,h:70,bw:90,bh:70,frozenInk:[[[55,45],[58,45],[58,48],[55,48]]]});
const before=[good,near,locked,group,pdf,pdfMarked,unpainted,dotted,resolved,shape,marker,rotated,hole,masked,nearBounds,replaced],baseline=scratchBaseline(before);
const current=before.slice(0,-1).concat([{...replaced},insert]);
const previous=JSON.stringify(current),targets=scratchTargetIds(candidate,current,baseline,o=>render.strokeOutline(o));
assert.deepEqual([...targets],['good','marker','rot']);assert.equal(JSON.stringify(current),previous,'hit test never edits geometry');
assert.deepEqual([...scratchTargetIds(candidate,[near],baseline,o=>render.strokeOutline(o))],[]);
const clutter=Array.from({length:97},(_,i)=>pen('dense'+i,55,22));assert.equal(scratchTargetIds(candidate,clutter,scratchBaseline(clutter),o=>render.strokeOutline(o)).size,0);
const d=await mkdtemp(join(tmpdir(),'penbook-scratch-v2-'));
try{
 const path=join(d,'scratch.penbook');const seed={format:'penbook',version:1,title:'Gesture',pages:[{id:'p',items:[good,locked,near]},{id:'untouched',items:[pen('distant',55,22)]}],resources:{}};
 await createDoc(path,seed);const db=await openDoc(path);
 const a=db.book.pages[0];const undo=structuredClone(a.items);
 const ids=scratchTargetIds(candidate,a.items,scratchBaseline(a.items),o=>render.strokeOutline(o));assert.deepEqual([...ids],['good']);
 a.items=a.items.filter(o=>!ids.has(o.id));await db.save(db.capture());await db.close();
 const reopened=await openDoc(path);assert.deepEqual(reopened.book.pages[0].items.map(o=>o.id),['lock','near']);assert.equal(reopened.book.pages[1].items[0].id,'distant');
 reopened.book.pages[0].items=undo;await reopened.save(reopened.capture());await reopened.close();
 const restored=await openDoc(path);try{assert.deepEqual(restored.book.pages[0].items,seed.pages[0].items);}finally{await restored.close();}
}finally{await rm(d,{recursive:true,force:true});}
console.log('PASS scratch visible paths, rotated targets, preserved holes/masks, locked/grouped/imported/dashed exclusions, pre-gesture identity, V2 erase/reopen and undo-restore.');
