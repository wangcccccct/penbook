import {t} from './i18n';
export type AndroidInkDevice='desktop'|'android'|'ios'|'other';
export type AndroidInkPrefs={enabled:boolean;url:string;keyRef:string};
export const ANDROID_INK_OFF:AndroidInkPrefs={enabled:false,url:'',keyRef:''};
export type AndroidInkStroke={x:readonly number[];y:readonly number[];t?:readonly number[]};
export type AndroidInkRuntime={fetch:typeof fetch;crypto:Crypto;getSecret(ref:string):string|null|undefined;now():number;timers:Pick<Window,'setTimeout'|'clearTimeout'>;timeoutMs?:number};
type Envelope={nonce:string;ciphertext:string};
type Input={operation:'capabilities';issuedAtMs:number}|{contentType:'Text'|'Gesture';locale?:string;strokes:AndroidInkStroke[];issuedAtMs:number};
type Content='Text'|'Gesture';
type Model={id:string;state:'ready'|'not-downloaded'};
export type AndroidInkCapabilities={supportedContentTypes:Content[];unsupportedContentTypes:['Math'];gestureModels:Model[];textModels:Model[]};
export type AndroidInkText={text:string;model:string};
type Candidate={label:string;score?:number};
type ResponseCandidates={model:string;candidates:Candidate[]};
type RequestSettings={prefs:AndroidInkPrefs;device:AndroidInkDevice;signal?:AbortSignal};
type Failure='disabled'|'invalid-address'|'key'|'crypto'|'invalid-input'|'limit'|'cancel'|'timeout'|'unavailable'|'auth'|'unsupported'|'response';
const failures:Record<Failure,string>={
 disabled:'未在这台 Android 设备开启本地笔迹识别。','invalid-address':'请输入 Android 伴侣显示的 127.0.0.1 本机地址。',
 key:'配对密钥不可用。请在 Obsidian 密钥库里选择 Android 伴侣当前的配对密钥。',crypto:'此 WebView 无法使用安全的配对加密。',
 'invalid-input':'笔迹或模型不符合 Android 本地识别要求。',limit:'输入或返回结果超出安全大小。',
 cancel:'识别已取消。',timeout:'Android 本地识别超时。',unavailable:'无法访问 Android 伴侣，请确认它在运行且已允许 Obsidian。',
 auth:'无法验证 Android 伴侣响应，请检查配对密钥。',unsupported:'Android 伴侣不支持该识别类型或模型。',response:'Android 伴侣返回了无法验证的结果。'
};
export class AndroidInkError extends Error{constructor(readonly code:Failure){super(t(failures[code]));this.name='AndroidInkError';}}
const PROTOCOL='penbook-ink-v1';
const REQUEST_AAD=PROTOCOL+':request';
const RESPONSE_AAD=PROTOCOL+':response:';
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const MAX_PLAIN=192*1024,MAX_WIRE=Math.ceil((MAX_PLAIN+16)*4/3)+256,MAX_POINTS=4096;
const MODEL_ID=/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+){0,8}$/;
const KEY_REF=/^[a-z0-9-]{1,128}$/;
const err=(code:Failure):never=>{throw new AndroidInkError(code);};
export function androidInkBase(input:string):string{
 const raw=input.trim();
 const m=/^http:\/\/127\.0\.0\.1:([1-9][0-9]{3,4})((?:\/[A-Za-z0-9_-]{1,30}){0,4})\/?$/.exec(raw);
 if(!m||raw.length>180||Number(m[1])<1024||Number(m[1])>65535)return err('invalid-address');
 const path=m[2];
 return 'http://127.0.0.1:'+m[1]+(path.endsWith('/v1')?path:path+'/v1');
}
function obj(value:unknown):Record<string,unknown>|undefined{
 return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:undefined;
}
export function normalizeAndroidInk(v:unknown):AndroidInkPrefs{
 const input=obj(v);
 let url='';const candidate=input?.url;
 if(typeof candidate==='string')try{url=androidInkBase(candidate);}catch{/* do not retain malformed or non-loopback text */}
 const ref=input?.keyRef,keyRef=typeof ref==='string'&&KEY_REF.test(ref)?ref:'';
 return {enabled:input?.enabled===true&&!!url&&!!keyRef,url,keyRef};
}
export function canUseAndroidInk(prefs:AndroidInkPrefs,device:AndroidInkDevice){return device==='android'&&prefs.enabled===true&&!!prefs.url&&KEY_REF.test(prefs.keyRef);}
function ready(req:RequestSettings):string{
 if(req.signal?.aborted)return err('cancel');
 if(!canUseAndroidInk(req.prefs,req.device))return err('disabled');
 return androidInkBase(req.prefs.url);
}
function asBase64(b:Uint8Array){
 let s='';
 // Avoid variadic apply/spread call stack limits for a large ciphertext.
 for(let i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);
 return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function fromBase64(text:unknown,max:number):Uint8Array<ArrayBuffer>|undefined{
 if(typeof text!=='string'||text.length<2||text.length%4===1||text.length>Math.ceil(max*4/3)||!/^[A-Za-z0-9_-]+$/.test(text))return;
 let buffer:Uint8Array<ArrayBuffer>;
 try{buffer=Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));}catch{return}
 if(buffer.length>max||asBase64(buffer)!==text)return; // reject noncanonical pad bits
 return buffer;
}
function responseEnvelope(value:unknown){const e=obj(value);if(!e||Object.keys(e).length!==2)return;
 const n=fromBase64(e.nonce,12),c=fromBase64(e.ciphertext,MAX_PLAIN+16);
 if(n?.byteLength===12&&c&&c.byteLength>16)return {n,c};}
async function keyFor(settings:RequestSettings,r:AndroidInkRuntime){
 if(!r.crypto?.subtle||!r.crypto?.getRandomValues||typeof btoa!=='function'||typeof atob!=='function')return err('crypto');
 let value:unknown;
 try{value=r.getSecret(settings.prefs.keyRef);}catch{return err('key')}
 const key=fromBase64(value,32);if(!key||key.byteLength!==32)return err('key');
 try{return await r.crypto.subtle.importKey('raw',key,{name:'AES-GCM'},false,['encrypt','decrypt']);}
 catch{return err('crypto')}finally{key.fill(0);}
}
export async function sealAndroidInkRequest(plaintext:Input,key:CryptoKey,crypto:Crypto):Promise<Envelope>{
 const body=encoder.encode(JSON.stringify(plaintext));
 if(body.byteLength>MAX_PLAIN)return err('limit');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,tagLength:128,additionalData:encoder.encode(REQUEST_AAD)},key,body);
 return {nonce:asBase64(iv),ciphertext:asBase64(new Uint8Array(data))};
}
export async function openAndroidInkResponse(value:unknown,requestNonce:string,key:CryptoKey,crypto:Crypto):Promise<unknown>{
 const unsealed=responseEnvelope(value);
 if(!unsealed)return err('response');
 const req=fromBase64(requestNonce,12);if(req?.length!==12||asBase64(unsealed.n)===requestNonce)return err('auth');
 let clear:ArrayBuffer;
 try{clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:unsealed.n,tagLength:128,additionalData:encoder.encode(RESPONSE_AAD+requestNonce)},key,unsealed.c);}
 catch{return err('auth')}
 try{return JSON.parse(decoder.decode(clear)) as unknown;}catch{return err('response')}
}
async function readBounded(res:Response,max:number){
 if(Number(res.headers.get('content-length'))>max){discard(res);return err('limit');}
 const stream=res.body;if(!stream)return err('response');
 const reader=stream.getReader(),text=new TextDecoder('utf-8',{fatal:true});
 let size=0,out='';
 try{
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>max)return err('limit');
   out+=text.decode(value,{stream:true});
  }
  return out+text.decode();
 }catch(e){void reader.cancel().catch(()=>{});throw e;}
 finally{reader.releaseLock();}
}
function discard(res:Response){void res.body?.cancel().catch(()=>{});}
async function fetchJson(url:string,method:'GET'|'POST',body:Envelope|undefined,s:RequestSettings,r:AndroidInkRuntime,max:number,ms:number){
 const ctl=new AbortController(),cancel=()=>ctl.abort();let expired=false;
 s.signal?.addEventListener('abort',cancel,{once:true});
 if(s.signal?.aborted)cancel();
 const timer=r.timers.setTimeout(()=>{expired=true;cancel();},r.timeoutMs??ms);
 try{
  if(ctl.signal.aborted)return err('cancel');
  const options:RequestInit&{targetAddressSpace:'loopback'}={method,body:body?JSON.stringify(body):undefined,
   targetAddressSpace:'loopback',
   headers:body?{'Content-Type':'application/json','Accept':'application/json'}:{'Accept':'application/json'},
   redirect:'error',credentials:'omit',mode:'cors',cache:'no-store',referrerPolicy:'no-referrer',signal:ctl.signal};
  const res=await r.fetch(url,options);
  if(res.redirected||res.type==='opaqueredirect'||res.url&&res.url!==url){discard(res);return err('unavailable')}
  if(!res.ok){discard(res);return err(res.status===422?'unsupported':res.status===401||res.status===403?'auth':'unavailable')}
  if(res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'){discard(res);return err('response')}
  const raw=await readBounded(res,max);
  if(ctl.signal.aborted)return err('cancel');
  try{return JSON.parse(raw) as unknown;}catch{return err('response')}
 }catch(e){
  if(s.signal?.aborted)return err('cancel');
  if(expired)return err('timeout');
  if(e instanceof AndroidInkError)throw e;
  return err('unavailable');
 }finally{r.timers.clearTimeout(timer);s.signal?.removeEventListener('abort',cancel);}
}
async function sealedExchange(s:RequestSettings,r:AndroidInkRuntime,request:Input,ms:number){
 const base=ready(s),key=await keyFor(s,r);
 if(s.signal?.aborted)return err('cancel');
 let encrypted:Envelope;
 try{encrypted=await sealAndroidInkRequest(request,key,r.crypto);}catch(e){if(e instanceof AndroidInkError)throw e;return err('crypto');}
 const answer=await fetchJson(base+'/recognize','POST',encrypted,s,r,MAX_WIRE,ms);
 const result=await openAndroidInkResponse(answer,encrypted.nonce,key,r.crypto);
 if(s.signal?.aborted)return err('cancel');
 return result;
}
export async function androidInkHealth(req:RequestSettings,r:AndroidInkRuntime):Promise<{protocol:'penbook-ink-v1';status:'ready'}>{
 const result=obj(await fetchJson(ready(req)+'/health','GET',undefined,req,r,256,2500));
 if(result?.protocol!==PROTOCOL||result.status!=='ready')return err('response');
 return {protocol:PROTOCOL,status:'ready'};
}
function epoch(r:AndroidInkRuntime){const value=r.now();if(!Number.isSafeInteger(value)||value<0)return err('invalid-input');return value;}
function modelId(id:unknown):id is string{return typeof id==='string'&&id.length<=70&&MODEL_ID.test(id);}
function models(value:unknown,gesture:boolean):Model[]{
 if(!Array.isArray(value)||value.length>256)return err('response');
 const seen=new Set<string>(),result:Model[]=[];
 for(const element of value as unknown[]){
  const x=obj(element),id=x?.id,state=x?.state;
  if(!modelId(id)||(state!=='ready'&&state!=='not-downloaded')||seen.has(id)||id.endsWith('-x-gesture')!==gesture)return err('response');
  seen.add(id);result.push({id,state});
 }
 return result;
}
export async function androidInkCapabilities(req:RequestSettings,r:AndroidInkRuntime):Promise<AndroidInkCapabilities>{
 const x=obj(await sealedExchange(req,r,{operation:'capabilities',issuedAtMs:epoch(r)},5000));
 if(!x||x.operation!=='capabilities'||!Array.isArray(x.supportedContentTypes)||!x.supportedContentTypes.length||x.supportedContentTypes.length>2||
  !Array.isArray(x.unsupportedContentTypes)||x.unsupportedContentTypes.length!==1||x.unsupportedContentTypes[0]!=='Math')return err('response');
 const supported:Content[]=[];
 for(const t of x.supportedContentTypes as unknown[]){if((t!=='Text'&&t!=='Gesture')||supported.includes(t))return err('response');supported.push(t);}
 const gestureModels=models(x.gestureModels,true),textModels=models(x.textModels,false);
 if(!supported.includes('Gesture')&&gestureModels.length||!supported.includes('Text')&&textModels.length)return err('response');
 return {supportedContentTypes:supported,unsupportedContentTypes:['Math'],gestureModels,textModels};
}
/** Support Penbook's [x,y,pressure] tuples without leaking pressure or fabricating time. */
export function androidGestureTrajectory(points:readonly (readonly [number,number,number?])[]):AndroidInkStroke|undefined{
 if(!points.length||points.length>MAX_POINTS)return;
 const x:number[]=[],y:number[]=[];let minX=Infinity,minY=Infinity;
 for(const point of points){
  const a=point[0],b=point[1];
  if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>50000||Math.abs(b)>50000)return;
  minX=Math.min(minX,a);minY=Math.min(minY,b);x.push(a);y.push(b);
 }
 return {x:x.map(a=>Math.round((a-minX)*1000)/1000),y:y.map(b=>Math.round((b-minY)*1000)/1000)};
}
function copyStrokes(strokes:readonly AndroidInkStroke[],max:number):AndroidInkStroke[]{
 if(strokes.length===0||strokes.length>max)return err('invalid-input');
 let points=0;const result:AndroidInkStroke[]=[];
 for(const stroke of strokes){
  const {x,y,t}=stroke;
  if(!Array.isArray(x)||!Array.isArray(y)||!x.length||x.length!==y.length||
    t!==undefined&&(!Array.isArray(t)||t.length!==x.length))return err('invalid-input');
  points+=x.length;if(points>MAX_POINTS)return err('limit');
  const xs:number[]=[],ys:number[]=[],times:number[]=[];let previous=-1;
  for(let i=0;i<x.length;i++){
   const a:unknown=x[i],b:unknown=y[i];if(typeof a!=='number'||typeof b!=='number'||!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<0||a>100000||b>100000)return err('invalid-input');
   xs.push(a);ys.push(b);
   if(t!==undefined){const n:unknown=t[i];if(typeof n!=='number'||!Number.isSafeInteger(n)||n<0||n<previous)return err('invalid-input');times.push(n);previous=n;}
  }
  result.push(t===undefined?{x:xs,y:ys}:{x:xs,y:ys,t:times});
 }
 return result;
}
function resultFor(value:unknown,task:Content,locale?:string):ResponseCandidates{
 const res=obj(value),model=res?.model,list=res?.candidates;
 if(!res||res.contentType!==task||!modelId(model)||(locale&&model!==locale)||
   !Array.isArray(list)||list.length>32)return err('response');
 const candidates:Candidate[]=[];
 for(const node of list as unknown[]){
  const n=obj(node),label=n?.label,score=n?.score;
  if(typeof label!=='string'||label.length>16000||!label.trim()||
   Array.from(label).some(c=>{const u=c.charCodeAt(0);return u<32&&u!==9&&u!==10&&u!==13||u===127;})||
   score!==undefined&&(typeof score!=='number'||!Number.isFinite(score)))return err('response');
  candidates.push({label,score:typeof score==='number'?score:undefined});
 }
 return {model,candidates};
}
export async function androidInkRecognizeText(req:RequestSettings&{locale:string;strokes:readonly AndroidInkStroke[]},r:AndroidInkRuntime):Promise<AndroidInkText>{
 ready(req);
 if(!modelId(req.locale)||req.locale.endsWith('-x-gesture'))return err('invalid-input');
 const input:Input={contentType:'Text',locale:req.locale,strokes:copyStrokes(req.strokes,128),issuedAtMs:epoch(r)};
 const result=resultFor(await sealedExchange(req,r,input,12000),'Text',req.locale);
 const best=result.candidates[0];if(!best)return err('response');
 return {text:best.label,model:result.model};
}
export const ANDROID_TEXT_GESTURES=['arch:above','arch:below','caret:above','caret:below','circle','corner:downleft','scribble','strike','verticalbar','writing'] as const;
export type AndroidTextGesture=typeof ANDROID_TEXT_GESTURES[number];
export async function androidInkGestureLabel(req:RequestSettings&{stroke:AndroidInkStroke;locale?:string},r:AndroidInkRuntime):Promise<AndroidTextGesture|undefined>{
 ready(req);
 if(req.locale!==undefined&&(!modelId(req.locale)||!req.locale.endsWith('-x-gesture')))return;
 const strokes=copyStrokes([req.stroke],1);
 const input:Input={contentType:'Gesture',...(req.locale?{locale:req.locale}:{}),strokes,issuedAtMs:epoch(r)};
 const result=resultFor(await sealedExchange(req,r,input,2500),'Gesture',req.locale);
 if(!result.model.endsWith('-x-gesture'))return;
 const [first,...rest]=result.candidates;
 if(!first||rest.some(n=>n.score!==undefined&&first.score!==undefined&&n.score<=first.score))return;
 // Respect the official candidate order and exact spelling; never promote a lower candidate.
 return ANDROID_TEXT_GESTURES.find(label=>label===first.label);
}
export async function androidInkClassifyGesture(req:RequestSettings&{hasLocalTarget:boolean;stroke:AndroidInkStroke;locale?:string},r:AndroidInkRuntime):Promise<boolean>{
 if(!req.hasLocalTarget)return false;
 try{return await androidInkGestureLabel(req,r)==='scribble';}catch{return false;}
}
