import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip Android ink browser test');process.exit(0);}

const stub={name:'obsidian',setup(build){build.onResolve({filter:/^obsidian$/},()=>({path:'stub',namespace:'no-host'}));build.onLoad({filter:/.*/,namespace:'no-host'},()=>({contents:
`export class Modal {
 constructor(app){this.app=app;this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');}
 open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}
 close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}
}
export const Platform={isDesktopApp:true,isAndroidApp:false,isIosApp:false};
export class SecretComponent {constructor(app,base){this.input=base.createEl('input',{attr:{'data-secret-id':''}});}
 setValue(v){this.input.value=v;return this;} onChange(f){this.input.addEventListener('input',()=>f(this.input.value));return this;}
 setDisabled(v){this.input.disabled=v;return this;}
}`
}));}};
const source=`
import { AndroidInkSettingsDialog,AndroidInkTextDialog } from './src/android-ink-dialog';
import { ANDROID_INK_DEVICE_KEY,loadAndroidInkPrefs } from './src/android-ink-device';
import fixture from './tests/android-ink-fixtures.json';
const ensure=(x,label)=>{if(!x)throw Error(label)};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(f){for(let i=0;i<100;i++){const x=f();if(x)return x;await wait(20)}throw Error('timeout '+document.body.textContent);}
function decorate(el,o={}){if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v] of Object.entries(o.attr||{}))el.setAttribute(k,v);return el;}
Object.assign(HTMLElement.prototype,{createEl(t,o){const e=decorate(document.createElement(t),o);this.append(e);return e;},createDiv(o){return this.createEl('div',o)},createSpan(o){return this.createEl('span',o)},setText(text){this.textContent=text},empty(){this.replaceChildren();}});
Object.defineProperty(HTMLElement.prototype,'win',{get(){return this.ownerDocument.defaultView}});
const find=s=>[...document.querySelectorAll('button')].find(e=>e.textContent===s);
const input=(part,val)=>{
 const e=[...document.querySelectorAll('label')].find(v=>v.textContent.includes(part)).querySelector('input');
 e.value=val;e.dispatchEvent(new Event('input',{bubbles:true}));return e;
};
const key=fixture.keyBase64Url,vals={},app={loadLocalStorage:k=>vals[k],saveLocalStorage:(k,v)=>vals[k]=v,secretStorage:{getSecret:id=>id==='ink-test'?key:null}};
const enc=new TextEncoder(),dec=new TextDecoder();
const raw=v=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const b64=b=>btoa(String.fromCharCode(...b)).replace(/[+]/g,'-').replace(/[/]/g,'_').replace(/=+$/,'');
const json=v=>new Response(JSON.stringify(v),{headers:{'Content-Type':'application/json'}});
const literal='<img src=x onerror=alert(1)>十';
let hits=[],delay,inserted=[],current=true;
const mock=async(url,o)=>{
 hits.push(url);ensure(o.targetAddressSpace==='loopback'&&o.redirect==='error'&&o.credentials==='omit','request policy');
 ensure(url.startsWith('http://127.0.0.1:39124/v1/'),'unexpected destination');
 if(o.signal.aborted)throw Error('canceled');
 if(url.endsWith('/health'))return json({protocol:'penbook-ink-v1',status:'ready'});
 const req=JSON.parse(o.body);ensure(Object.keys(req).join()==='nonce,ciphertext'&&!o.body.includes(key),'sealing');
 const k=await crypto.subtle.importKey('raw',raw(key),{name:'AES-GCM'},false,['encrypt','decrypt']);
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw(req.nonce),tagLength:128,additionalData:enc.encode('penbook-ink-v1:request')},k,raw(req.ciphertext));
 const body=JSON.parse(dec.decode(bytes));let response;
 if(body.operation==='capabilities'){ensure(!body.strokes,'test should not send ink');response=fixture.plain.capabilitiesResult;}
 else {
  ensure(body.contentType==='Text'&&body.locale==='zh-Hani-CN'&&Object.keys(body.strokes[0]).join()==='x,y','selected XY only');
  if(delay)await new Promise((resolve,reject)=>{
   if(o.signal.aborted)return reject(Error('aborted'));
   o.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});delay=resolve;
  });
  response={contentType:'Text',model:body.locale,candidates:[{label:literal}]};
 }
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv,tagLength:128,additionalData:enc.encode('penbook-ink-v1:response:'+req.nonce)},k,enc.encode(JSON.stringify(response)));
 return json({nonce:b64(iv),ciphertext:b64(new Uint8Array(sealed))});
};
const opts={device:'android',runtime:()=>({crypto,fetch:mock,getSecret:id=>app.secretStorage.getSecret(id),now:()=>fixture.clock,timers:window})};
function textOpts(extra){return {...opts,prefs:loadAndroidInkPrefs(app),strokes:fixture.plain.handwriting.strokes,isCurrent:()=>current,apply:t=>inserted.push(t),...extra};}
async function run(){
 const untouched=new AndroidInkSettingsDialog(app,{...opts,device:'ios'});untouched.open();
 ensure(find('测试连接和模型').disabled,'non Android unexpectedly enabled');untouched.close();
 const settings=new AndroidInkSettingsDialog(app,{...opts,externalGestureConfigured:()=>true});settings.open();
 ensure(hits.length===0&&!vals[ANDROID_INK_DEVICE_KEY],'opening settings used network/storage');
 ensure(document.body.textContent.includes('两者都不接收'),'dual disclosure');
 document.querySelector('input[type=checkbox]').click();input('Base URL','http://127.0.0.1:39124');
 const ref=document.querySelector('[data-secret-id]');ref.value='ink-test';ref.dispatchEvent(new Event('input',{bubbles:true}));
 find('测试连接和模型').click();await until(()=>document.body.textContent.includes('已配对。'));
 ensure(hits.length===2&&!vals[ANDROID_INK_DEVICE_KEY],'explicit health + capabilities should not save');
 find('应用设置').click();ensure(loadAndroidInkPrefs(app).enabled&&loadAndroidInkPrefs(app).keyRef==='ink-test','saved without callback');
 ensure(!JSON.stringify(vals).includes(key),'persisted private key');
 const dialog=new AndroidInkTextDialog(app,textOpts());dialog.open();
 ensure(hits.length===2&&inserted.length===0,'opening text dialog sent or inserted');
 find('发送选中笔迹').click();const preview=await until(()=>document.querySelector('textarea'));
 ensure(preview.value===literal&&preview.readOnly&&!document.querySelector('img')&&!inserted.length,'inert preview before insert');
 find('以文字替换选中笔迹').click();await until(()=>inserted.length===1);ensure(inserted[0]===literal,'literal write');
 const controller=new AbortController();delay=true;
 const aborted=new AndroidInkTextDialog(app,textOpts({signal:controller.signal}));aborted.open();find('发送选中笔迹').click();
 await until(()=>typeof delay==='function');current=false;controller.abort();await wait(50);
 ensure(!find('以文字替换选中笔迹')&&inserted.length===1,'stale response offered to insert');delay=undefined;
}
run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub]});
const styles='',dir=await mkdtemp(join(tmpdir(),'penbook-android-ink-'));
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{
  if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);result(Buffer.concat(chunks).toString());res.end('ok');return;}
  if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);return;}
  if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(styles);return;}
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><script defer src="/test.js"></script>');return;}
  res.writeHead(404).end();
});
try{
  await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok);});
  const url='http://127.0.0.1:'+server.address().port+'/';
  const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS Android ink in real DOM with injected cryptographic loopback mock: activation/test, explicit confirm, cancel/stale, display literal and separately insert.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
