import assert from 'node:assert/strict';
import {build} from 'esbuild';
const b=await build({entryPoints:['src/diagnostics.ts'],bundle:true,format:'esm',write:false});
const {IssueCounts}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const worker=new IssueCounts(),main=new IssueCounts();worker.add('clip');worker.add('erase');worker.add('erase');main.absorb(worker.drain());main.absorb(worker.drain());
assert.deepEqual(main.snapshot(),{clip:1,erase:2});main.absorb({path:'file',worker:-9,erase:Infinity});assert.deepEqual(main.snapshot(),{clip:1,erase:2});
assert.deepEqual(JSON.parse(main.report('0.3.7')),{plugin:'Penbook',version:'0.3.7',counts:{clip:1,erase:2}});console.log('Pass: no duplicate counts, finite fixed keys, report contains no input or location.');
