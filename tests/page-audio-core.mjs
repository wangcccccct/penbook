import assert from 'node:assert/strict';
import {build} from 'esbuild';
const result=await build({stdin:{contents:"export * from './src/page-audio';export * from './src/page-audio-session';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {PageRecorder,readAudioRecording,draftAudioRecord,readForLocalPlayback,PageAudioSession}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
class Track extends EventTarget {
 readyState='live'; stop(){this.readyState='ended'} lose(){this.stop();this.dispatchEvent(new Event('ended'))}
}
class Recorder extends EventTarget {
 state='inactive'; mimeType='audio/webm;codecs=opus'; onStop=true;
 start(){this.state='recording'}
 stop(){this.state='inactive';if(this.onStop)queueMicrotask(()=>this.dispatchEvent(new Event('stop')))}
 part(bytes,mime='audio/webm'){const e=new Event('dataavailable');e.data=new Blob([new Uint8Array(bytes)],{type:mime});this.dispatchEvent(e)}
}
function fake(change) {
 const track=new Track(), recorder=new Recorder(), stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
 const timers=new Map(); let id=0, time=1;
 const calls=[];
 let env={request:async()=>stream,make:()=>recorder, supports:m=>m.includes('webm'),clock:()=>time,now:()=>42,
  timers:{setTimeout:(fn,ms)=>(timers.set(++id,{fn,ms}),id),clearTimeout:id=>timers.delete(id)}};
 if(change)env=change(env,stream,recorder);
 const r=new PageRecorder(env, s=>calls.push(s));
 return {r,track,recorder,calls,pass:n=>{time+=n}, fire:ms=>{for(const [k,v] of [...timers]) if(v.ms===ms){timers.delete(k);v.fn()}}};
}
const flush=async()=>{await Promise.resolve();await Promise.resolve()};
const ebml=[26,69,223,163,0,0];
{
 const {r,track,recorder,pass,calls}=fake(); await r.start(); pass(1280); recorder.part(ebml); r.stop(); assert.equal(track.readyState,'ended');
 await flush();assert.equal(r.ready.durationMs,1280);const ref=draftAudioRecord('deadbeef-1234-4432-9234-123456789abc',r.ready.blob,1280,42);
 assert.deepEqual(readAudioRecording(ref),ref);assert.ok(await readForLocalPlayback(ref,async(path,n)=>{assert.equal(n,6);assert.equal(path,ref.path);return new Uint8Array(ebml).buffer}));
 for(const path of ['https://evil.test/a.webm','Penbook Audio/../x.webm','Penbook Audio/%2e%2e/x.webm','/Penbook Audio/'+ref.id+'.webm','Penbook Audio/bye.webm'])assert.equal(await readForLocalPlayback({...ref,path},()=>assert.fail('untrusted path read')),undefined);
 assert.equal(await readForLocalPlayback(ref,async()=>new Uint8Array(6).buffer),undefined);
 r.cancel(); assert.deepEqual(calls,['requesting','recording','stopping','ready','idle']);
}
{
 const {r}=fake(env=>({...env,supports:()=>false,request:()=>assert.fail('requested mic without decoder')})); await r.start();assert.equal(r.error,'unsupported');
}
{
 const {r}=fake(env=>({...env,request:async()=>{throw new Error('denied')}}));await r.start();assert.equal(r.error,'permission');
}
{
 let resolve;const {r,track}=fake((env,stream)=>({...env,request:()=>new Promise(done=>{resolve=()=>done(stream)})}));const started=r.start();r.cancel();resolve();await started;assert.equal(track.readyState,'ended');assert.equal(r.state,'idle');
}
{
 const {r,track,pass,recorder}=fake((env,stream,rec)=>({...env,supports:m=>!m.includes('ogg'),make:(_,mime)=>{if(mime.includes('webm'))throw Error('reject');rec.mimeType='audio/mp4';return rec}}));
 await r.start();pass(1000);recorder.part([0,0],'audio/mp4');r.stop();await flush();assert.equal(r.ready.blob.type,'audio/mp4');assert.equal(track.readyState,'ended');
}
{
 const {r,track,pass,recorder}=fake();await r.start();pass(1000);recorder.part([]);r.stop();await flush();assert.equal(r.error,'empty');assert.equal(track.readyState,'ended');
}
{
 const {r,track,recorder,pass,fire}=fake(env=>({...env,maxMs:1000}));await r.start();recorder.part(ebml);pass(1000);fire(1000);
 await flush();assert.equal(track.readyState,'ended');assert.equal(r.ready.durationMs,1000);
}
{
 const {r,track,recorder,pass,fire}=fake();await r.start();recorder.onStop=false;pass(200);r.stop();assert.equal(track.readyState,'ended');fire(3000);assert.equal(r.error,'timeout');
}
{
 const {r,track,recorder}=fake(env=>({...env,maxBytes:6}));await r.start();recorder.part(ebml);recorder.part([1]);assert.equal(r.error,'too-large');assert.equal(track.readyState,'ended');
}
{
 const {r,track}=fake();await r.start();track.lose();assert.equal(r.error,'capture');assert.equal(r.ready,undefined);
}
{
 const {r,track,recorder,pass}=fake();await r.start();recorder.part(ebml);pass(100);r.stop();r.cancel();await flush();assert.equal(r.state,'idle');assert.equal(r.ready,undefined);assert.equal(track.readyState,'ended');
}
console.log('11 deterministic cases passed (none requested microphone or read vault)');
const id='deadbeef-1234-4432-9234-123456789abc', good=new Uint8Array([26,69,223,163,0,0]);
const stamp=()=>({blob:new Blob([good],{type:'audio/webm'}),durationMs:123,createdAt:42});
function scenario(adapt=io=>io){
 const a={id:'a'},b={id:'b'};let page=a,ops=[];
 const recorder={state:'idle',start:async()=>{recorder.state='recording'},stop:()=>{recorder.state='ready';recorder.ready=stamp()},cancel:()=>{recorder.ready=undefined;recorder.state='idle'}};
 const io={current:()=>page,id:()=>id,create:async(path,data)=>ops.push([path,data.byteLength]),read:async()=>good.buffer,attach:(p,r)=>{(p.audio??=[]).push(r)}};
 return {a,b,ops,recorder,s:new PageAudioSession(recorder,adapt(io)),switchPage:()=>page=b};
}
{
 const {s,a,ops}=scenario();await s.record();s.stop();const ref=await s.save();assert.equal(ref.path,'Penbook Audio/'+id+'.webm');assert.equal(a.audio.length,1);assert.equal(ops.length,1);assert.ok(await s.loadForPlayback(id));
}
{
 const {s,a,b,switchPage,ops}=scenario();await s.record();s.stop();switchPage();assert.equal(await s.save(),undefined);assert.deepEqual(ops,[]);assert.equal(a.audio,undefined);assert.equal(b.audio,undefined);
}
{
 let finish;const {s,a,b,switchPage}=scenario(io=>({...io,create:()=>new Promise(r=>finish=r)}));await s.record();s.stop();const saving=s.save();await new Promise(setImmediate);switchPage();finish();await assert.rejects(saving,/录音文件已保存/);assert.equal(a.audio,undefined);assert.equal(b.audio,undefined);
}
{
 let finish;const {s,a,switchPage}=scenario(io=>({...io,read:()=>new Promise(r=>finish=r)}));await s.record();s.stop();await s.save();const waiting=s.loadForPlayback(id);switchPage();finish(good.buffer);assert.equal(await waiting,undefined);assert.equal(a.audio.length,1);
}
{
 const {s,ops,recorder}=scenario();await s.record();s.stop();recorder.ready.blob=new Blob([new Uint8Array(6)],{type:'audio/webm'});await assert.rejects(s.save(),/录音格式无效/);assert.deepEqual(ops,[]);
}
console.log('5 page-attached recording/playback transaction tests passed');
