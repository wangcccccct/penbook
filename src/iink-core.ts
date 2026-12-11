import {t} from './i18n';
import {normalizeLiveInk,LIVE_POINT_LIMIT,type LiveInkStroke} from './live-ink';
import {coveredByTape} from './ink-concealment';
import type {Item,Page} from './model';
export type IinkMode='recognizer'|'legacy';
export type IinkTask='Text'|'Math';
export type IinkAuth={method:'unset'}|{method:'none'}|{method:'bearer';tokenRef:string}|{method:'myscript';appRef:string;hmacRef:string};
export type IinkDevice='desktop'|'android'|'ios'|'other';
export interface IinkPrefs{enabled:boolean;allowIOS:boolean;externalScratch:boolean;url:string;mode:IinkMode;auth:IinkAuth;language:string}
export const IINK_OFF:IinkPrefs={enabled:false,allowIOS:false,externalScratch:false,url:'',mode:'recognizer',auth:{method:'unset'},language:'zh_CN'};
type Stroke={x:number[];y:number[]};
type Ink={strokes:Stroke[];countPoints:number};
export interface IinkRuntime{fetch:typeof fetch;crypto:Crypto;getSecret:(reference:string)=>string|null|undefined;timeoutMs?:number;timers?:{setTimeout:typeof setTimeout;clearTimeout:typeof clearTimeout}}
const MAX_STROKES=256,MAX_POINTS=16000,MAX_BYTES=384*1024,MAX_RESULT=256*1024,MAX_TEXT=32000;
const DPI=96, SCALE=25.4/DPI;
const JIIX='application/vnd.myscript.jiix', LATEX='application/x-latex';
const textEncoder=new TextEncoder();
const kindPaths={recognizer:'recognize',legacy:'batch'} as const;
type IssueCode='disabled'|'invalid-url'|'empty-selection'|'unsupported-selection'|'too-large'|'secret'|'network'|'timeout'|'cancelled'|'forbidden'|'server'|'format';
const message:Record<IssueCode,string>={
 disabled:'未在此设备开启外部笔迹识别。','invalid-url':'请输入无用户名、密码、参数或片段的 HTTPS 识别服务地址。',
 'empty-selection':'选区没有可识别的完整手写笔迹。','unsupported-selection':'选区含有已擦除、不可见、非手写笔迹或过期对象，请重新选取。','too-large':'选区或返回结果过大，请缩小选区。',secret:'所选密钥不可用或未配置。',
 network:'无法连接识别服务。请检查 HTTPS 证书、地址和浏览器跨域设置；不允许跳转。',timeout:'识别请求超时。',cancelled:t("识别已取消。"),
 forbidden:'识别服务未接受认证，请检查选择的密钥或服务权限。',server:'识别服务未成功处理请求。',format:'识别服务返回了不支持的结果。'
};
export class IinkIssue extends Error{constructor(readonly code:IssueCode){super(t(message[code]));this.name='IinkIssue';}}
export function eligibleDevice(prefs:IinkPrefs,device:IinkDevice){
 return prefs.enabled===true&&(device==='desktop'||device==='android'||device==='ios'&&prefs.allowIOS===true);
}
export function iinkEndpoint(raw:string,mode:IinkMode):URL{
 const path=kindPaths[mode],v=raw.trim();let url:URL;
 if(!path || !v || v.length>1000 || /[\s\\%?#]/u.test(v)||!/^https:\/\//i.test(v))throw new IinkIssue('invalid-url');
 try{url=new URL(v)}catch{throw new IinkIssue('invalid-url')}
 if(url.protocol!=='https:'||url.username||url.password||url.origin==='null'||url.search||url.hash)throw new IinkIssue('invalid-url');
 const base=url.pathname.replace(/\/+$/,'');
 const exact=/\/api\/v4\.0\/iink\/(batch|recognize)$/.exec(base);
 if(exact&&exact[1]!==path)throw new IinkIssue('invalid-url');
 url.pathname=exact?base+'/':/\/api\/v4\.0\/iink$/.test(base)?base+'/'+path+'/':base+'/api/v4.0/iink/'+path+'/';
 return url;
}
/**
 * Only currently selected, visible, complete centerline strokes are submitted.
 * Frozen/partly erased and dashed ink could expose hidden input if restored, so
 * skip them instead of pretending an unclipped original is the selected ink.
 */
export function snapshotSelectedInk(page:Pick<Page,'width'|'height'|'items'>,selected:ReadonlySet<string>):Ink{
 if(!selected.size)throw new IinkIssue('empty-selection');
 if(selected.size>MAX_STROKES)throw new IinkIssue('too-large');
 const strokes:Stroke[]=[];const seen=new Set<string>();let countPoints=0,minX=Infinity,minY=Infinity;
 for(const item of page.items){
  if(!selected.has(item.id))continue;
  if(!eligible(item)||seen.has(item.id)||coveredByTape(item,page.items))throw new IinkIssue('unsupported-selection');
  seen.add(item.id);
  const pts=item.points!;
  if(pts.length>MAX_POINTS||countPoints+pts.length>MAX_POINTS)throw new IinkIssue('too-large');
  const transformed=worldStroke(item,pts,page);
  if(!transformed)throw new IinkIssue('unsupported-selection');
  for(let i=0;i<transformed.x.length;i++){minX=Math.min(minX,transformed.x[i]);minY=Math.min(minY,transformed.y[i]);}
  strokes.push(transformed);countPoints+=pts.length;
 }
 if(seen.size!==selected.size)throw new IinkIssue('unsupported-selection');
 if(!strokes.length)throw new IinkIssue('empty-selection');
 const q=(a:number)=>Math.round(a*1000)/1000;
 for(const stroke of strokes){stroke.x=stroke.x.map(v=>q(v-minX));stroke.y=stroke.y.map(v=>q(v-minY));}
 return {strokes,countPoints};
}
function eligible(o:Item){
 const style=o.strokeStyle??o.ink?.style??'solid',color=(o.color??'').trim().toLowerCase();
 // Accept Penbook's color values only when they are visibly nontransparent.
 const visible=/^#[0-9a-f]{3}$|^#[0-9a-f]{6}$|^#[0-9a-f]{4}$|^#[0-9a-f]{8}$/.test(color)
  &&!(color.length===5&&color.endsWith('0')||color.length===9&&color.endsWith('00'));
 return visible&&o.kind==='stroke'&&!o.locked&&!o.group&&Number.isFinite(o.opacity)&&o.opacity>0&&!o.resolved&&!o.pdfNative&&!o.pdfMarkup&&!o.resource&&
  o.pen!=='highlighter'&&style==='solid'&&!o.frozenInk&&!o.eraseMasks?.length&&
  Array.isArray(o.points)&&o.points.length>0&&o.w>0&&o.h>0&&o.bw>0&&o.bh>0;
}
function worldStroke(item:Item,points:NonNullable<Item['points']>,page:Pick<Page,'width'|'height'>):Stroke|undefined{
 const {x,y,w,h,bw,bh,rotation}=item,rad=rotation*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
 if(![x,y,w,h,bw,bh,c,s,page.width,page.height].every(Number.isFinite))return;
 const wx:number[]=[],wy:number[]=[];
 for(const [px,py] of points){
  const dx=px*w/bw-w/2,dy=py*h/bh-h/2,vx=x+w/2+dx*c-dy*s,vy=y+h/2+dx*s+dy*c;
  if(!Number.isFinite(vx)||!Number.isFinite(vy)||vx<0||vy<0||vx>page.width||vy>page.height)return;
  wx.push(vx);wy.push(vy);
 }
 return {x:wx,y:wy};
}
const hasUnsafeControl=(value:string,allowWhitespace=false)=>[...value].some(c=>{const n=c.charCodeAt(0);return n===127||n<32&&(!allowWhitespace||n!==9&&n!==10&&n!==13);});
function utf8(s:string){return textEncoder.encode(s);}
async function credentials(runtime:IinkRuntime,auth:IinkAuth,body:string):Promise<Record<string,string>>{
 const get=(ref:string)=>{
  const value=runtime.getSecret(ref);
  if(!ref||!value||value.length>4096||hasUnsafeControl(value))throw new IinkIssue('secret');
  return value;
 };
 if(auth.method==='none')return {};
 if(auth.method==='unset')throw new IinkIssue('secret');
 try{
  if(auth.method==='bearer'){const val=get(auth.tokenRef);if(!/^[A-Za-z0-9._~+/-]+=*$/u.test(val))throw new IinkIssue('secret');return {Authorization:'Bearer '+val};}
  if(auth.method!=='myscript')throw new IinkIssue('secret');
  const app=get(auth.appRef),secret=get(auth.hmacRef);
  if(!/^[\x21-\x7e]+$/u.test(app))throw new IinkIssue('secret');
  const key=await runtime.crypto.subtle.importKey('raw',utf8(app+secret),{name:'HMAC',hash:'SHA-512'},false,['sign']);
  const mac=await runtime.crypto.subtle.sign('HMAC',key,utf8(body));
  return {applicationKey:app,hmac:Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,'0')).join('')};
 }catch{throw new IinkIssue('secret')}
}
function bodyOf(task:IinkTask,prefs:IinkPrefs,ink:Ink){
 // Written page units are 96 logical px/in nominally, not physical screen pixels;
 // PDF inputs can later choose explicit units carried by their verified geometry.
 const common={contentType:task,configuration:task==='Text'?{lang:/^[a-z]{2}_[A-Z]{2}$/.test(prefs.language)?prefs.language:'zh_CN'}:{}};
 return JSON.stringify(prefs.mode==='legacy'
  ? {...common,xDPI:DPI,yDPI:DPI,strokeGroups:[{strokes:ink.strokes}]}
  : {...common,scaleX:SCALE,scaleY:SCALE,strokes:ink.strokes});
}
async function decodeResponse(res:Response,max:number){
 const n=Number(res.headers.get('Content-Length'));
 if(n>max){void res.body?.cancel().catch(()=>{});throw new IinkIssue('too-large');}
 const stream=res.body;
 if(!stream)throw new IinkIssue('format');
 const reader=stream.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,out='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>max)throw new IinkIssue('too-large');
   out+=decoder.decode(value,{stream:true});
  }
  return out+decoder.decode();
 }catch(error){void reader.cancel().catch(()=>{});throw error;}
 finally{reader.releaseLock();}
}
const member=(val:unknown,key:string):unknown=>val&&typeof val==='object'&&!Array.isArray(val)?(val as Record<string,unknown>)[key]:undefined;
function safeResult(task:IinkTask,type:string,raw:string){
 let value:unknown;
 if(task==='Math'&&type===LATEX||task==='Text'&&type==='text/plain')value=raw;
 else if(type===JIIX||type==='application/json'){
  let data:unknown;
  try{data=JSON.parse(raw)}catch{throw new IinkIssue('format')}
  value=task==='Text'&&member(data,'type')==='Text'?member(data,'label')
   : task==='Math'?member(data,'latex'):undefined;
 }
 if(typeof value!=='string'||!value.trim()||value.length>MAX_TEXT||hasUnsafeControl(value,true))throw new IinkIssue('format');
 // The result is a string, not HTML markup or executable Markdown. Callers must
 // display and insert literally, never as HTML or a command; Math is LaTeX text.
 return {text:value,format:task==='Math'?'latex':'text'} as const;
}
async function sendIink(url:URL,auth:IinkAuth,body:string,accept:string,signal:AbortSignal|undefined,runtime:IinkRuntime,timeoutMs:number,maxResponse=MAX_RESULT){
 const headers={'Content-Type':'application/json','Accept':accept,...await credentials(runtime,auth,body)};
 if(signal?.aborted)throw new IinkIssue('cancelled');
 const controller=new AbortController(),cancel=()=>controller.abort();
 signal?.addEventListener('abort',cancel,{once:true});
 if(signal?.aborted)cancel();
 let expired=false;
 const timers=runtime.timers??{setTimeout,clearTimeout};
 const timer=timers.setTimeout(()=>{expired=true;cancel();},runtime.timeoutMs??timeoutMs);
 const abort=controller.signal;
 try{
  const res=await runtime.fetch(url.href,{method:'POST',headers,body,redirect:'error',credentials:'omit',cache:'no-store',mode:'cors',referrerPolicy:'no-referrer',signal:abort});
  if(res.redirected||res.type==='opaqueredirect'||res.url&&res.url!==url.href){void res.body?.cancel().catch(()=>{});throw new IinkIssue('network');}
  if(!res.ok){void res.body?.cancel().catch(()=>{});throw new IinkIssue(res.status===401||res.status===403?'forbidden':'server');}
  const type=res.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()??'';
  if(![JIIX,LATEX,'text/plain','application/json'].includes(type)){void res.body?.cancel().catch(()=>{});throw new IinkIssue('format');}
  const raw=await decodeResponse(res,maxResponse);if(abort.aborted)throw new IinkIssue('cancelled');
  return {type,raw};
 }catch(error){
  if(signal?.aborted)throw new IinkIssue('cancelled');
  if(expired)throw new IinkIssue('timeout');
  if(error instanceof IinkIssue)throw error;
  throw new IinkIssue('network');
 }finally{timers.clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}

export async function recognizeSelection(request:{prefs:IinkPrefs;device:IinkDevice;page:Pick<Page,'items'|'width'|'height'>;selected:ReadonlySet<string>;task:IinkTask;signal?:AbortSignal},runtime:IinkRuntime){
 const {prefs,device,page,selected,task,signal}=request;
 if(signal?.aborted)throw new IinkIssue('cancelled');
 if(!eligibleDevice(prefs,device))throw new IinkIssue('disabled');
 if(task!=='Text'&&task!=='Math')throw new IinkIssue('format');
 const url=iinkEndpoint(prefs.url,prefs.mode),ink=snapshotSelectedInk(page,selected),body=bodyOf(task,prefs,ink);
 if(utf8(body).length>MAX_BYTES)throw new IinkIssue('too-large');
 const accept=task==='Math'?LATEX+',application/json':'text/plain,'+JIIX+',application/json';
 const {type,raw}=await sendIink(url,prefs.auth,body,accept,signal,runtime,15000);
 return safeResult(task,type,raw);
}

/** New handwritten input only. The existing note is never included in this request. */
export async function recognizeLiveIinkText(req:{prefs:IinkPrefs;device:IinkDevice;strokes:readonly LiveInkStroke[];signal?:AbortSignal},runtime:IinkRuntime){
 const {prefs,device,signal}=req;
 if(signal?.aborted)throw new IinkIssue('cancelled');
 if(!eligibleDevice(prefs,device))throw new IinkIssue('disabled');
 const raw=normalizeLiveInk(req.strokes);
 if(!raw.length)throw new IinkIssue('empty-selection');
 const strokes=raw.map(({x,y})=>({x,y})); // Compatibility: no invented time/pressure or note context.
 const body=bodyOf('Text',prefs,{strokes,countPoints:strokes.reduce((n,s)=>n+s.x.length,0)});
 if(utf8(body).length>MAX_BYTES)throw new IinkIssue('too-large');
 const url=iinkEndpoint(prefs.url,prefs.mode),{type,raw:response}=await sendIink(url,prefs.auth,body,'text/plain,'+JIIX+',application/json',signal,runtime,15000);
 return safeResult('Text',type,response).text;
}
export function useExternalScratch(prefs:IinkPrefs,device:IinkDevice){
 return prefs.externalScratch===true&&prefs.mode==='recognizer'&&eligibleDevice(prefs,device);
}
const IINK_TEXT_GESTURES=['scratch','surround','top-bottom'] as const;
type IinkTextGesture=typeof IINK_TEXT_GESTURES[number];
/** Keep public REST JIIX shape labels distinct from native MyScript SDK callbacks. */
export async function classifyLiveIinkGesture(req:{prefs:IinkPrefs;device:IinkDevice;stroke:LiveInkStroke;signal?:AbortSignal},runtime:IinkRuntime):Promise<IinkTextGesture|undefined>{
 const {prefs,device,signal}=req;
 if(signal?.aborted)throw new IinkIssue('cancelled');
 if(!eligibleDevice(prefs,device)||prefs.mode!=='recognizer')throw new IinkIssue('disabled');
 const st=normalizeLiveInk([req.stroke])[0];if(!st)return;
 const body=JSON.stringify({contentType:'Gesture',scaleX:SCALE,scaleY:SCALE,strokes:[{x:st.x,y:st.y}]});
 if(utf8(body).length>MAX_BYTES)return;
 const url=iinkEndpoint(prefs.url,'recognizer'),{type,raw}=await sendIink(url,prefs.auth,body,JIIX+',application/json',signal,runtime,2500,16*1024);
 if(type!==JIIX&&type!=='application/json')return;
 const value:unknown=JSON.parse(raw);
 if(!onlyObjectKeys(value,['version','id','type','bounding-box','gestures'])||member(value,'type')!=='Gesture')return;
 const items=member(value,'gestures');
 if(!Array.isArray(items)||items.length!==1)return;
 const result:unknown=items[0],strokes=member(result,'strokes'),label=member(result,'type');
 if(!onlyObjectKeys(result,['id','type','bounding-box','strokes'])||strokes!==undefined&&(!Array.isArray(strokes)||strokes.length!==1))return;
 return IINK_TEXT_GESTURES.find(l=>l===label);
}
/** Preserve the original canvas scope and fail-closed boolean without affecting the text tool. */
export async function classifyExternalScratch(req:{prefs:IinkPrefs;device:IinkDevice;points:readonly (readonly [number,number,number?])[];hasLocalTarget:boolean;signal?:AbortSignal},runtime:IinkRuntime):Promise<boolean>{
 if(!req.hasLocalTarget||!useExternalScratch(req.prefs,req.device)||req.points.length>LIVE_POINT_LIMIT)return false;
 try{return await classifyLiveIinkGesture({...req,stroke:req.points.map(([x,y])=>({x,y}))},runtime)==='scratch';}catch{return false;}
}
function onlyObjectKeys(value:unknown,keys:string[]){
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
}
