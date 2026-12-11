import assert from 'node:assert/strict';
import { build } from 'esbuild';
const pack=async(file)=>{const {outputFiles:[{text}]}=await build({entryPoints:[file],bundle:true,write:false,format:'esm',platform:'node'});return import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));};
const {appendInkPacket,appendRelease,projectPoint}=await pack('src/pen-input.ts');
const {InkMetrics}=await pack('src/ink-metrics.ts');
const rect={left:70,top:40,width:400,height:500},w=800,h=1000;
const event=(x,y,p,t)=>({clientX:x,clientY:y,pressure:p,timeStamp:t});
const a=event(70,40,.25,10),b=event(71,42,.5,11),c=event(71,42,.75,12);
let points=[projectPoint(a,rect,w,h,1)];
const aggregate={...event(999,999,1,13),getCoalescedEvents:()=>[b,c],getPredictedEvents:()=>{throw Error('predictions cannot be committed');}};
let result=appendInkPacket(aggregate,points,rect,w,h,1);
assert.deepEqual(points,[[0,0,.25],[2,4,.75]]);assert.deepEqual(result.latest,[2,4,.75]);assert.equal(result.latestTime,12);assert.equal(result.count,2);
appendInkPacket({...c,getCoalescedEvents:()=>[]},points,rect,w,h,1);assert.equal(points.length,2);
appendInkPacket(event(72,43,.7,14),points,rect,w,h,1);assert.deepEqual(points.at(-1),[4,6,.7]);
appendRelease(points,[6,8,.05],0);assert.deepEqual(points.at(-1),[6,8,.7]);
appendRelease(points,[6,8,.1],.1);assert.equal(points.length,4);
assert.deepEqual(projectPoint({clientX:70,clientY:40},rect,w,h,2),[0,0,.25]);
const metrics=new InkMetrics();metrics.packet(7);metrics.submitted(10,12,13);assert.match(metrics.summary(),/1 包 \/ 7 点/);assert.match(metrics.summary(),/3.0\/3.0 ms/);
for(let i=0;i<240;i++)metrics.submitted(i,i+2,i+6);assert.match(metrics.summary(),/6.0\/6.0 ms/);
const rounds=2000,groups=60,samples=4;
const stream=Array.from({length:groups},(_,i)=>{const vals=Array.from({length:samples},(_,j)=>event(70+(i*4+j)*.7,40+Math.sin((i*4+j)/24)*4,.45+j*.02,i*4+j));return {...vals.at(-1),getCoalescedEvents:()=>vals};});
const frame=[];let n=0;
for(let run=0;run<rounds;run++){points=[[0,0,.5]];const t=performance.now();for(const e of stream)appendInkPacket(e,points,rect,w,h,1);frame.push(performance.now()-t);n+=points.length;}
frame.sort((a,b)=>a-b);console.log(JSON.stringify({result:'pass',syntheticPacketsPerStroke:groups,samplesPerStroke:samples*groups,rounds,p50_ms:frame[Math.floor(rounds*.5)],p95_ms:frame[Math.floor(rounds*.95)],recordedPoints:n,scope:'input transform only; not device latency or visible frame time'}));
// Replay the registered view's actual pointer handlers (UI chrome only stubbed).
const {readFile}=await import('node:fs/promises');
const viewSrc=(await readFile('src/view.ts','utf8')).replace(/^import .*;\n/gm,'');
const {outputFiles:[bundle]}=await build({stdin:{contents:"import {projectPoint,appendRelease,appendInkPacket} from './src/pen-input'; const t=(key,...args)=>args.reduce((text,value,index)=>text.split('{'+index+'}').join(value??''),key); const FileView=class{},TextFileView=class{};"+viewSrc,loader:'ts',resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {PenbookView}=await import('data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'));
const v=Object.create(PenbookView.prototype);let boundsReads=0,queued,finished=false;
const surface={sheet:{getBoundingClientRect(){boundsReads++;return rect;}},page:{width:w,height:h}};
Object.assign(v,{touches:new Map(),tool:'pen',plugin:{settings:{pressure:1}},inkMetrics:new InkMetrics(),
gesture:{surface,pointer:4,tool:'pen',points:[[0,0,.25]],last:[0,0,.25]},scheduleShape(){},queuePreview(fn){queued=fn;},inkStroke(p){return p;},paintUI(){},finishGesture(commit){finished=commit;},run(fn){return fn();}});
const pe={pointerType:'pen',pointerId:4,preventDefault(){},...aggregate};
v.pointerMove(pe,surface);assert.equal(boundsReads,1,'packet has one layout read, not one per sample');assert.deepEqual(v.gesture.points,[[0,0,.25],[2,4,.75]]);
assert.deepEqual(v.gesture.last,[2,4,.75]);queued();assert.equal(v.inkMetrics.frames,1);
v.pointerUp({...pe,clientX:73,clientY:44,pressure:0});assert.equal(finished,true);assert.deepEqual(v.gesture.points.at(-1),[6,8,.75]);
console.log('Pass: actual view pointerMove/pointerUp, one layout read, editable real samples only.');
