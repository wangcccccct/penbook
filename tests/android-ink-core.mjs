import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto as wc} from 'node:crypto';
import {build} from 'esbuild';
const {outputFiles:[compiled]}=await build({entryPoints:['src/android-ink.ts'],bundle:true,write:false,format:'esm'});
const core=await import('data:text/javascript;base64,'+Buffer.from(compiled.text).toString('base64'));
const fixture=JSON.parse(await readFile(new URL('android-ink-fixtures.json',import.meta.url)));
const base='http://127.0.0.1:39124';
const prefs={enabled:true,url:base,keyRef:'test-pairing'};
const s={prefs,device:'android'},g={...s,hasLocalTarget:true,stroke:fixture.plain.gesture.strokes[0]};
const canonical=Buffer.from(fixture.wire.request.nonce,'base64url');
const crypto={subtle:wc.subtle,getRandomValues:a=>(a.set(canonical),a)};
const key=await wc.subtle.importKey('raw',Buffer.from(fixture.keyBase64Url,'base64url'),{name:'AES-GCM'},false,['encrypt','decrypt']);
const err=(code)=>e=>e.code===code&&!/SECRET|malformed-input|39124/.test(e.message);
const decode=(s)=>Buffer.from(s,'base64url');
const fetchJson=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});
const r=(fetch,options={})=>({fetch,crypto,getSecret:id=>{assert.equal(id,'test-pairing');return fixture.keyBase64Url},timers:{setTimeout,clearTimeout},now:()=>fixture.clock,...options});
function headersSafe(url,options,route='recognize'){
 assert.ok(url===base+'/v1/'+route);
 assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');assert.equal(options.mode,'cors');assert.equal(options.referrerPolicy,'no-referrer');
 assert.equal(options.headers.Authorization,undefined);
 assert.ok(!options.body?.includes(fixture.keyBase64Url));
}
const jsonSeal=async(v,nonce)=>{const iv=new Uint8Array(12).fill(19);const data=await wc.subtle.encrypt({name:'AES-GCM',iv,tagLength:128,additionalData:new TextEncoder().encode('penbook-ink-v1:response:'+nonce)},key,new TextEncoder().encode(JSON.stringify(v)));return {nonce:Buffer.from(iv).toString('base64url'),ciphertext:Buffer.from(data).toString('base64url')}};
const unpack=async e=>JSON.parse(new TextDecoder().decode(await wc.subtle.decrypt({name:'AES-GCM',iv:decode(e.nonce),tagLength:128,additionalData:new TextEncoder().encode('penbook-ink-v1:request')},key,decode(e.ciphertext))));
assert.deepEqual(await core.sealAndroidInkRequest(fixture.plain.gesture,key,crypto),fixture.wire.request);
assert.deepEqual(await core.openAndroidInkResponse(fixture.wire.response,fixture.wire.request.nonce,key,crypto),fixture.plain.fakeResult);
await assert.rejects(core.openAndroidInkResponse(fixture.wire.response,Buffer.alloc(12,5).toString('base64url'),key,crypto),err('auth'));
await assert.rejects(core.openAndroidInkResponse({...fixture.wire.response,ciphertext:fixture.wire.response.ciphertext+'='},fixture.wire.request.nonce,key,crypto),err('response'));
const wrongKey=await wc.subtle.importKey('raw',Buffer.alloc(32,1),{name:'AES-GCM'},false,['decrypt']);
await assert.rejects(core.openAndroidInkResponse(fixture.wire.response,fixture.wire.request.nonce,wrongKey,crypto),err('auth'));
const actualRandom1=await core.sealAndroidInkRequest(fixture.plain.gesture,key,wc),actualRandom2=await core.sealAndroidInkRequest(fixture.plain.gesture,key,wc);
assert.notEqual(actualRandom1.nonce,actualRandom2.nonce);
assert.equal(core.androidInkBase(base+'/'),base+'/v1');
assert.equal(core.androidInkBase(base+'/penbook/local/v1'),base+'/penbook/local/v1');
for(const url of ['http://localhost:5000','https://127.0.0.1:5000','http://127.1:5000','http://0x7f000001:1234','http://127.0.0.1:999','http://127.0.0.1:65536','http://127.0.0.1:3901@host.invalid','http://127.0.0.1:3901?q=x','http://127.0.0.1:3901/%2e','http://127.0.0.1:5000/../evil','http://127.0.0.2:5000','http://192.168.0.12:5000'])assert.throws(()=>core.androidInkBase(url),err('invalid-address'));
assert.deepEqual(core.normalizeAndroidInk({...prefs,url:base,secret:'SECRET'}),{...prefs,url:base+'/v1'});
assert.deepEqual(core.normalizeAndroidInk({...prefs,url:'http://localhost:1234'}),{...prefs,enabled:false,url:''});
assert.deepEqual(core.androidGestureTrajectory([[-5,90,.56],[10,89,.77]]),{x:[0,15],y:[1,0]});
assert.equal(core.androidGestureTrajectory([[NaN,8]]),undefined);
const mustNotRun=r(()=>assert.fail('unsafe fetch'));
await assert.rejects(core.androidInkHealth({...s,device:'desktop'},mustNotRun),err('disabled'));
await assert.rejects(core.androidInkCapabilities({...s,prefs:{...prefs,enabled:false}},mustNotRun),err('disabled'));
assert.equal(await core.androidInkClassifyGesture({...g,hasLocalTarget:false},mustNotRun),false);
assert.equal(await core.androidInkClassifyGesture({...g,stroke:{x:[3,4],y:[8,7],t:[15,12]}},mustNotRun),false);
assert.equal(await core.androidInkClassifyGesture({...g,stroke:{x:[],y:[]}},mustNotRun),false);
await assert.rejects(core.androidInkRecognizeText({...s,locale:'en-x-gesture',strokes:fixture.plain.handwriting.strokes},mustNotRun),err('invalid-input'));
await assert.rejects(core.androidInkRecognizeText({...s,locale:'en',strokes:Array(129).fill(g.stroke)},mustNotRun),err('invalid-input'));
await assert.rejects(core.androidInkCapabilities(s,r(()=>assert.fail('unsafe fetch'),{getSecret:()=>fixture.keyBase64Url+'='})),err('key'));
await assert.rejects(core.androidInkCapabilities(s,r(()=>assert.fail('unsafe fetch'),{crypto:{}})),err('crypto'));
assert.deepEqual(await core.androidInkHealth(s,r(async(url,options)=>{headersSafe(url,options,'health');assert.equal(options.method,'GET');assert.equal(options.body,undefined);return fetchJson({protocol:'penbook-ink-v1',status:'ready'});})),{protocol:'penbook-ink-v1',status:'ready'});
const reply=(value,check=()=>{})=>r(async(url,options)=>{headersSafe(url,options);assert.equal(options.method,'POST');const box=JSON.parse(options.body);assert.deepEqual(Object.keys(box),['nonce','ciphertext']);const input=await unpack(box);check(input);return fetchJson(await jsonSeal(value,box.nonce));});
assert.equal(await core.androidInkClassifyGesture(g,reply(fixture.plain.fakeResult,input=>assert.deepEqual(input,fixture.plain.gesture))),true);
for(const invalid of [fixture.plain.writingResult,{...fixture.plain.fakeResult,candidates:[]},
 {...fixture.plain.fakeResult,candidates:[{label:'scribble',score:.2},{label:'writing',score:.2}]},
 {...fixture.plain.fakeResult,candidates:[{label:'scribble',score:.2},{label:'writing',score:.1}]},
 {...fixture.plain.fakeResult,candidates:[{label:'scratch'}]},
 {...fixture.plain.fakeResult,candidates:[{label:'unknown'}]},
 {...fixture.plain.fakeResult,contentType:'Math'},
 {...fixture.plain.fakeResult,model:'en'}])assert.equal(await core.androidInkClassifyGesture(g,reply(invalid)),false);
for(const label of ['arch:above','arch:below','caret:above','caret:below','circle','corner:downleft','scribble','strike','verticalbar','writing']){
 const payload={...fixture.plain.fakeResult,candidates:[{label,score:.1},{label:'writing',score:.7}]};
 assert.equal(await core.androidInkGestureLabel(g,reply(payload)),label);
}
assert.equal(await core.androidInkGestureLabel(g,reply({...fixture.plain.fakeResult,candidates:[{label:'unknown'},{label:'scribble'}]})),undefined);
assert.equal(await core.androidInkGestureLabel(g,reply({...fixture.plain.fakeResult,candidates:[{label:'caret:below',score:.2},{label:'writing',score:.2}]})),undefined);
const caps=await core.androidInkCapabilities(s,reply(fixture.plain.capabilitiesResult,input=>assert.deepEqual(input,fixture.plain.capabilities)));
assert.deepEqual(caps.supportedContentTypes,['Text','Gesture']);assert.deepEqual(caps.unsupportedContentTypes,['Math']);assert.equal(caps.textModels[0].state,'not-downloaded');
await assert.rejects(core.androidInkCapabilities(s,reply({...fixture.plain.capabilitiesResult,supportedContentTypes:['Text','Unknown']})),err('response'));
await assert.rejects(core.androidInkCapabilities(s,r(async()=>fetchJson({code:'unsupported-content-type'},422))),err('unsupported'));
const text=await core.androidInkRecognizeText({...s,locale:'zh-Hani-CN',strokes:fixture.plain.handwriting.strokes},reply({contentType:'Text',model:'zh-Hani-CN',candidates:[{label:'十'}]},input=>assert.deepEqual(input,fixture.plain.handwriting)));
assert.deepEqual(text,{text:'十',model:'zh-Hani-CN'});
const abort=new AbortController();abort.abort();
assert.equal(await core.androidInkClassifyGesture({...g,signal:abort.signal},mustNotRun),false);
await assert.rejects(core.androidInkHealth(s,r(async()=>Object.defineProperty(fetchJson({}), 'redirected',{value:true}))),err('unavailable'));
await assert.rejects(core.androidInkHealth(s,r(async()=>new Response(null,{headers:{'Content-Type':'application/json','Content-Length':'9999'}}))),err('limit'));
await assert.rejects(core.androidInkHealth(s,r(async()=>fetchJson({padding:'A'.repeat(300)}))),err('limit'));
assert.equal(await core.androidInkClassifyGesture(g,r(async()=>{throw Error('SECRET')})),false);
assert.equal(await core.androidInkClassifyGesture(g,r(async(_u,options)=>new Promise((yes,no)=>options.signal.addEventListener('abort',()=>no(Error('late')))),{timeoutMs:5})),false);
console.log('PASS canonical AES-GCM fixture bytes, unique nonce calls, pairing/AAD strictness, loopback/device guards, capability/text, ordered scribble and fail-closed response');
