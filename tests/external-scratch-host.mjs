import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {setTimeout as tick} from 'node:timers/promises';
const {outputFiles:[m]}=await build({entryPoints:['src/external-scratch-host.ts'],bundle:true,write:false,format:'esm'});
const {externalScratchTrace,PendingExternalScratch}=await import('data:text/javascript;base64,'+Buffer.from(m.text).toString('base64'));
for(let passes=1;passes<=5;passes++){
  const input=Array.from({length:passes+1},(_,i)=>[i%2*14,i*2,.5]);
  const trace=externalScratchTrace(input,2);
  assert.equal(trace.points.length,passes+1);
  assert.notEqual(trace.points[0],input[0]);
  assert.equal(trace.tolerance,1);
}
assert.ok(externalScratchTrace([[1,2,.5]],1)); // permissible one-point sample if actual target exists
assert.ok(!externalScratchTrace([[NaN,2,.5]],1));
assert.ok(!externalScratchTrace(Array(4097).fill([1,2,.5]),1));
const queue=new PendingExternalScratch(),trace=[[1,2,.5]];
let source=0,generation=1,applied=0,release,firstSignal;
const run=(handler,version=generation)=>queue.enqueue(trace,handler,()=>generation===version,()=>{applied++;});
run((_,signal)=>{source++;firstSignal=signal;return new Promise(resolve=>{release=resolve;});});
assert.equal(source,1);
generation++;release(true);await tick(0);assert.equal(applied,0,'any intervening edit rejects the response');
run(async()=>false);await tick(0);assert.equal(applied,0);
run(async()=>{throw new Error('provider unavailable');});await tick(0);assert.equal(applied,0);
run((_,signal)=>{firstSignal=signal;return new Promise(resolve=>{release=resolve;});});
const stale=release;run(async()=>true);assert.equal(firstSignal.aborted,true);
stale(true);await tick(0);assert.equal(applied,1,'stale success does not interleave with new stroke');
run((_,signal)=>{firstSignal=signal;return new Promise(resolve=>{release=resolve;});});
queue.cancel();assert.equal(firstSignal.aborted,true);
release(true);await tick(0);assert.equal(applied,1,'cancellation cannot erase');
run(()=>assert.fail('stale must not upload'),generation-1);
console.log('PASS external scratch host: no geometric prefilter, strict positive, stale/cancelled/dead generation and no retry.');
