import assert from 'node:assert/strict';
import {webcrypto,createHmac} from 'node:crypto';
import {build} from 'esbuild';
const {outputFiles:[core]}=await build({entryPoints:['src/iink-core.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {IINK_OFF,iinkEndpoint,snapshotSelectedInk,recognizeSelection,classifyExternalScratch,useExternalScratch}=await import('data:text/javascript;base64,'+Buffer.from(core.contents).toString('base64'));
assert.equal(iinkEndpoint('https://example.invalid:9443/prefix/api/v4.0/iink/','recognizer').href,'https://example.invalid:9443/prefix/api/v4.0/iink/recognize/');
const valid={id:'must-not-upload',kind:'stroke',color:'#333333',pen:'pen',points:[[10,10,0.75],[20,35,.68]],x:10,y:10,w:50,h:60,bw:50,bh:60,rotation:0,opacity:1,author:'holding-secret'};
const page={title:'PRIVATE',width:600,height:450,items:[
 {...valid,id:'outside',x:-50},
 valid,
 {...valid,id:'hidden',opacity:0},
 {...valid,id:'erased',eraseMasks:[[[[3,4],[5,6]]]]},
 {...valid,id:'frozen',frozenInk:[]},
 {...valid,id:'dash',strokeStyle:'dashed'},
 {...valid,id:'dash2',ink:{style:'dotted'}},
 {...valid,id:'transparent',color:'#33333300'},
 {...valid,id:'clip',pdfNative:{resource:'PRIVATE PDF'}},
 {...valid,id:'also-valid',rotation:90,x:30},
 {...valid,id:'not-found',x:500}
]};
let sent=0;
const selected=new Set(['also-valid','must-not-upload']);
const req={prefs:{...IINK_OFF,enabled:true,url:'https://recognition.example.test',language:'en_US',auth:{method:'none'}},device:'desktop',task:'Text',page,selected};
const runtime={crypto:webcrypto,getSecret:(id)=>({a:'fake-app',h:'fake-hmac',b:'fake-bearer'}[id]),fetch:async(url,opts)=>{
 sent++;
 assert.equal(url,'https://recognition.example.test/api/v4.0/iink/recognize/');
 assert.equal(opts.redirect,'error');assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.credentials,'omit');assert.equal(opts.mode,'cors');
 assert.equal(opts.headers.applicationKey,'fake-app');
 assert.equal(opts.headers.hmac,createHmac('sha512','fake-appfake-hmac').update(opts.body,'utf8').digest('hex'));
 assert.deepEqual(Object.keys(JSON.parse(opts.body)).sort(),['configuration','contentType','scaleX','scaleY','strokes']);
 assert.equal(JSON.parse(opts.body).strokes.length,2);
 assert.equal(Object.keys(JSON.parse(opts.body).strokes[0]).sort().join(''),'xy');
 assert.ok(!/PRIVATE|pressure|secret|must-not|also-valid|not-found/.test(opts.body));
 return new Response('选区结果',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
}};
const rejects=(r,code,rt=runtime)=>assert.rejects(recognizeSelection(r,rt),error=>error.code===code&&!/holding-secret|fake-app|evil/.test(error.message));
await rejects({...req,prefs:{...req.prefs,enabled:false}},'disabled');
await rejects({...req,device:'ios'},'disabled');await rejects({...req,device:'other'},'disabled');
await rejects({...req,selected:new Set()},'empty-selection');
for(const id of ['outside','hidden','erased','frozen','dash','dash2','transparent','clip','stale'])await rejects({...req,selected:new Set(['must-not-upload',id])},'unsupported-selection');
await rejects({...req,selected:new Set(Array.from({length:257},(_,i)=>String(i)))},'too-large');
assert.equal(sent,0);
const concealed={...page,items:[valid,{...valid,id:'overlay',kind:'tape'}]};
assert.throws(()=>snapshotSelectedInk(concealed,new Set([valid.id])),e=>e.code==='unsupported-selection');
assert.equal(snapshotSelectedInk({...concealed,items:[valid,{...concealed.items[1],revealed:true}]},new Set([valid.id])).strokes.length,1);
for(const hidden of [{group:'g'},{locked:true}])assert.throws(()=>snapshotSelectedInk({...page,items:[{...valid,...hidden}]},new Set([valid.id])),e=>e.code==='unsupported-selection');
const snap=snapshotSelectedInk(page,selected);assert.deepEqual(snap.strokes,[{x:[0,10],y:[0,25]},{x:[55,30],y:[5,15]}]);
const auth={method:'myscript',appRef:'a',hmacRef:'h'};
assert.deepEqual(await recognizeSelection({...req,prefs:{...req.prefs,auth}},runtime),{text:'选区结果',format:'text'});
assert.deepEqual(await recognizeSelection({...req,prefs:{...req.prefs,allowIOS:true,auth},device:'ios'},runtime),{text:'选区结果',format:'text'});
assert.equal(iinkEndpoint('https://recognition.example.test/incoming/','legacy').href,'https://recognition.example.test/incoming/api/v4.0/iink/batch/');
for(const u of ['http://evil.test','https://a:pass@evil.test','https://evil.test/path?v=3','https://evil.test/#a','https://evil.test/%2e%2e','https://evil.test/a\\b'])assert.throws(()=>iinkEndpoint(u,'recognizer'),e=>e.code==='invalid-url');
assert.throws(()=>iinkEndpoint('https://recognition.example.test/api/v4.0/iink/batch/','recognizer'),e=>e.code==='invalid-url');
const legacy={...req,device:'android',task:'Math',prefs:{...req.prefs,mode:'legacy',auth:{method:'bearer',tokenRef:'b'}}};
const value=await recognizeSelection(legacy,{...runtime,fetch:async(url,opts)=>{
 assert.ok(url.endsWith('/api/v4.0/iink/batch/'));assert.equal(opts.headers.Authorization,'Bearer fake-bearer');
 assert.equal(JSON.parse(opts.body).strokeGroups.length,1);assert.ok(opts.headers.Accept.startsWith('application/x-latex'));
 return new Response('x=7',{headers:{'Content-Type':'application/x-latex'}});
}});
assert.deepEqual(value,{text:'x=7',format:'latex'});
const jiix={...runtime,fetch:async()=>new Response(JSON.stringify({type:'Text',label:'example',children:[{type:'Text',label:'DO NOT read unrelated free text'}]}),{headers:{'Content-Type':'application/vnd.myscript.jiix'}})};
assert.deepEqual(await recognizeSelection(req,jiix),{text:'example',format:'text'});
const abort=new AbortController();abort.abort();await rejects({...req,signal:abort.signal},'cancelled');
await rejects({...req,prefs:{...req.prefs,auth:{method:'bearer',tokenRef:'missing'}}},'secret');
await rejects(req,'network',{...runtime,fetch:async()=>{throw Error('secret provider debug')}}); // never returns raw exception
await rejects(req,'network',{...runtime,fetch:async()=>Object.defineProperty(new Response('ignored'),'redirected',{value:true})}); // mock hardened below
await rejects(req,'forbidden',{...runtime,fetch:async()=>new Response('secret not logged',{status:403})});
await rejects(req,'format',{...runtime,fetch:async()=>new Response('<iframe>',{headers:{'Content-Type':'text/html'}})});
await rejects(req,'too-large',{...runtime,fetch:async()=>new Response(new Uint8Array(512*1024),{headers:{'Content-Type':'text/plain'}})});
await rejects(req,'timeout',{...runtime,timeoutMs:12,fetch:async(url,opts)=>new Promise((_,fail)=>{
 const timer=setTimeout(()=>fail(Error('never')),100);opts.signal.addEventListener('abort',()=>{clearTimeout(timer);fail(Error('timed out'));});
})});
console.log('PASS selection data minimization, auth and hardened transport, formats, explicit host/device gates, timeout, caps and errors');
const {outputFiles:[deviceSource]}=await build({entryPoints:['src/iink-device.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {saveIinkPrefs,loadIinkPrefs,iinkDevice}=await import('data:text/javascript;base64,'+Buffer.from(deviceSource.contents).toString('base64'));
const vals={};const host={saveLocalStorage:(k,v)=>vals[k]=v,loadLocalStorage:k=>vals[k]};
assert.equal(loadIinkPrefs(host).enabled,false);
assert.equal(saveIinkPrefs(host,{...req.prefs,auth:{method:'bearer',tokenRef:'local-key',private:'SECRET'}}).enabled,true);
assert.deepEqual(loadIinkPrefs(host).auth,{method:'bearer',tokenRef:'local-key'});
assert.ok(!JSON.stringify(vals).includes('SECRET'));
assert.equal(saveIinkPrefs(host,{...req.prefs,url:'https://x.test/?token=super-secret'}).url,'');
assert.ok(!JSON.stringify(vals).includes('super-secret'));
assert.equal(saveIinkPrefs(host,{enabled:true,url:'https://valid.example.test'}).enabled,false);
assert.equal(iinkDevice({isDesktopApp:false,isAndroidApp:false,isIosApp:true}),'ios');
console.log('PASS per-vault device storage default disabled, secret identifiers only, invalid URL discarded, iOS independently gated');
const stroke=(passes)=>Array.from({length:passes},(_,i)=>[[-34+(i%2)*42,62+i,.78],[8-(i%2)*42,64+i,.67]]).flat();
const scratch={prefs:{...req.prefs,externalScratch:true},device:'desktop',points:stroke(1),hasLocalTarget:true};
const payload=(items)=>JSON.stringify({version:'3',type:'Gesture',id:'MainBlock',gestures:items});
const positive=payload([{type:'scratch',strokes:[{id:'ignored', 'bounding-box':{x:0,y:0,width:30,height:2}}]}]);
let scratchRequests=0;
const service=(body=positive,mime='application/vnd.myscript.jiix',status=200)=>({...runtime,fetch:async(url,opts)=>{
 scratchRequests++;assert.equal(url,'https://recognition.example.test/api/v4.0/iink/recognize/');assert.equal(opts.headers.Accept,'application/vnd.myscript.jiix,application/json');
 const actual=JSON.parse(opts.body);assert.deepEqual(Object.keys(actual).sort(),['contentType','scaleX','scaleY','strokes']);
 assert.equal(actual.contentType,'Gesture');assert.equal(actual.strokes.length,1);assert.equal(Object.keys(actual.strokes[0]).sort().join(''),'xy');
 assert.equal(Math.min(...actual.strokes[0].x),0);assert.equal(Math.min(...actual.strokes[0].y),0);
 return new Response(body,{status,headers:{'Content-Type':mime}});
}});
for(let passes=1;passes<=4;passes++)assert.equal(await classifyExternalScratch({...scratch,points:stroke(passes)},service()),true);
assert.equal(scratchRequests,4,'short trajectories must be sent with no local pass ranking');
for(const fields of [{hasLocalTarget:false},{device:'ios'},{prefs:{...scratch.prefs,externalScratch:false}},{prefs:{...scratch.prefs,mode:'legacy'}},{prefs:{...scratch.prefs,enabled:false}},{points:[]},{points:stroke(2050)}])assert.equal(await classifyExternalScratch({...scratch,...fields},service()),false);
assert.equal(scratchRequests,4,'disabled, stale, wrong mode, over limit and off-target must not send');
assert.equal(useExternalScratch(scratch.prefs,'desktop'),true);assert.equal(useExternalScratch(scratch.prefs,'ios'),false);
assert.equal(useExternalScratch({...scratch.prefs,allowIOS:true},'ios'),true);
for(const candidate of [payload([]),payload([{type:'none'}]),payload([{type:'surround'}]),payload([{type:'scratch-out'}]),payload([{type:'SCRATCH'}]),payload([{type:'scratch'},{type:'scratch'}]),payload([{type:'scratch'},{type:'surround'}]),payload([{type:'scratch',candidates:['surround']}]),payload([{type:'scratch',strokes:[{id:'a'},{id:'b'}]}]),JSON.stringify({type:'Text',gestures:[{type:'scratch'}]}),'bad JSON'])
 assert.equal(await classifyExternalScratch(scratch,service(candidate)),false);
assert.equal(await classifyExternalScratch(scratch,service(positive,'text/plain')),false);
assert.equal(await classifyExternalScratch(scratch,service(positive,'application/json',403)),false);
assert.equal(await classifyExternalScratch(scratch,service(' '.repeat(16*1024+1),'application/json')),false);
const cancelled=new AbortController();cancelled.abort();
assert.equal(await classifyExternalScratch({...scratch,signal:cancelled.signal},service()),false);
assert.equal(await classifyExternalScratch(scratch,{...runtime,timeoutMs:5,fetch:async(_,opts)=>new Promise((_,fail)=>opts.signal.addEventListener('abort',()=>fail(Error('remote timeout'))))}),false);
assert.equal(loadIinkPrefs(host).externalScratch,false);
assert.equal(saveIinkPrefs(host,{...scratch.prefs}).externalScratch,true);
assert.equal(saveIinkPrefs(host,{...scratch.prefs,mode:'legacy'}).externalScratch,false);
console.log('PASS external scratch: one to four passes sent without feature gate; only single strict JIIX scratch true; scope/device/limits/failures keep ink');
