/* Mac headless Chromium only. Host DOM shims; real Penbook view/input/render and PDF.js. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip iink browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}}
    export class Scope {register(){}}
    export class Notice {constructor(s){window.lastNotice=s;}}
    export class Plugin {
      constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage.value);}
      async saveData(value){this.storage.value=structuredClone(value);this.storage.writes++;}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(){} registerEvent(){}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(){}
    }
    export class Modal{constructor(app){this.app=app;this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');this.contentEl.className='modal';}
      open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}} export class PluginSettingTab{}
    export class Setting{
      constructor(host){this.row=host.createDiv();}
      setName(name){this.name=name;this.row.createSpan({text:name});return this;}
      addDropdown(fn){const b={addOptions(){return b;},setValue(){return b;},onChange(){return b;}};fn(b);return this;}
      addToggle(fn){const input=this.row.createEl('input',{attr:{type:'checkbox','aria-label':this.name}});
        const field={setValue(value){input.checked=value;return field;},onChange(cb){input.onchange=()=>cb(input.checked);return field;}};
        fn(field);return this;}
    }
    export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export class SecretComponent{constructor(app,host){this.input=host.createEl('input',{attr:{'aria-label':'选择密钥 ID'}});}setValue(v){this.input.value=v;return this;}onChange(fn){this.input.oninput=()=>fn(this.input.value);return this;}}
    export const Platform={isDesktopApp:true,isIosApp:false,isAndroidApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=String.raw`
 import {PenbookView} from './src/view';
 import {stroke,item} from './src/model';
 import {Platform} from 'obsidian';
 import PenbookPlugin from './src/main';
 const close=(a,b,tol=.01)=>Math.abs(a-b)<=tol,check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const tick=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
 const wait=async(condition,msg)=>{const end=performance.now()+7000;while(!condition()&&performance.now()<end)await new Promise(ok=>setTimeout(ok,10));check(condition(),msg);};
 const set=(el,o={})=>{if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);if(o.value!==undefined)el.value=o.value;return el;};
 const el=(tag,o)=>set(document.createElement(tag),o);
 window.activeDocument=document;Node.prototype.instanceOf=function(c){return this instanceof c;};
 window.createEl=el;window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
 Object.defineProperties(HTMLElement.prototype,{doc:{get(){return this.ownerDocument;}},win:{get(){return this.ownerDocument.defaultView;}}});
 Element.prototype.createSvg=function(tag){const a=createSvg(tag);this.append(a);return a;};
 Object.assign(HTMLElement.prototype,{
   createEl(tag,o){const e=el(tag,o);this.append(e);return e;},createDiv(o){return this.createEl('div',o);},createSpan(o){return this.createEl('span',o);},
   addClass(...names){this.classList.add(...names);},removeClass(...names){this.classList.remove(...names);},
   hasClass(n){return this.classList.contains(n);},toggleClass(n,enabled){this.classList.toggle(n,enabled);},
   setCssProps(props){for(const [k,v]of Object.entries(props))this.style.setProperty(k,v);},setText(s){this.textContent=s;},empty(){this.replaceChildren();}
 });
 // Synthetic pointer events do not establish a trusted pointer in Chromium.
 // Only capture is replaced; all Penbook handlers, mapping and commits are real.
 HTMLElement.prototype.setPointerCapture=function(){};
 const pointer=(el,type,id,x,y,pressure=.5,kind='pen')=>{
  const e=new PointerEvent(type,{pointerId:id,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerType:kind,bubbles:true,cancelable:true,pressure});
  el.dispatchEvent(e);
 };
 const run=async()=>{
   const realFetch=window.fetch.bind(window);
   let calls=[],reply='valid',pending,release,secrets=0;
   window.fetch=async(url,init)=>{
     if(url==='/result')return realFetch(url,init);
     calls.push({url,init,payload:JSON.parse(init.body)});
     if(reply==='fail')throw new TypeError('mock CORS error with secret detail');
     if(reply==='await')await new Promise(ok=>release=ok);
     if(reply==='abort'){pending=init.signal;await new Promise((ok,fail)=>init.signal.addEventListener('abort',()=>fail(Error('abort')),{once:true}));}
     if(reply==='math')return new Response('x^2 + <b>literal</b>',{headers:{'Content-Type':'application/x-latex'}});
     return new Response('中文 <img src=x onerror=alert(1)>',{headers:{'Content-Type':'text/plain'}});
   };
   const device=new Map(),store={value:undefined,writes:0};let localWrites=0,raw;
   const app={scope:{},workspace:{on:()=>{},getActiveViewOfType:()=>view},vault:{on:()=>{},process:async(file,write)=>{check(file===view.file,'synthetic iink fixture only');raw=write(raw);return raw;}},loadLocalStorage:k=>device.get(k),
     saveLocalStorage:(k,v)=>{device.set(k,structuredClone(v));localWrites++;},
     secretStorage:{getSecret:id=>{secrets++;return id==='dummy-bearer'?'FAKE_DO_NOT_PERSIST_TOKEN':null;}}};
   const content=el('div');content.style.cssText='width:680px;height:500px';document.body.append(content);
   const plugin=new PenbookPlugin(app,store);await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);
   view.drawSidebar=()=>{};view.valid=true;view.tool='lasso';
   const page=view.book.pages[0];Object.assign(page,{width:880,height:1640,paper:'blank'});view.book.title='PERSONAL_NOTE_NOT_TO_SEND';
   const a=stroke([[90,120,.5],[130,130,.6]],'#121212',4,'fountain'),b=stroke([[110,140,.45],[190,145,.8]],'#101010',5,'fountain'),unselected=item('text',70,220,100,100,'#444444');
   unselected.text='PRIVATE_UNSELECTED';page.items=[a,unselected,b];
   view.file={path:'iink-fixture.penbook',basename:'iink-fixture'};view.raw=raw=JSON.stringify(view.book);
   view.selection=new Set([a.id,b.id]);view.render();await tick();
   const command=name=>{view.selectionBar.querySelector('[aria-label="更多对象操作"]')?.click();document.querySelector('.pb-selection-more [aria-label="'+name+'"]')?.click();};
   const modal=()=>document.querySelector('.modal');
   const click=label=>[...modal().querySelectorAll('button')].find(b=>b.textContent===label)?.click();
   const field=label=>[...modal().querySelectorAll('label')].find(row=>row.textContent.startsWith(label))?.querySelector('input,select');
   const val=(el,v,event='input')=>{el.value=v;el.dispatchEvent(new Event(event));};
   check(calls.length===0&&secrets===0&&localWrites===0,'no automatic network, auth or settings write');
   command('手写转文本');check(modal()&&!field('在这台设备').checked&&!field('在 iPhone').checked&&!field('用外部').checked,'default off separate switches');
   field('在这台设备').click();val(field('MyScript 兼容 Base URL'),'https://example.invalid:9443/prefix/api/v4.0/iink/');
   val(field('认证'),'bearer','change');val(modal().querySelector('[aria-label="选择密钥 ID"]'),'dummy-bearer');
   click('保存设备设置');check(!modal()&&localWrites===1&&store.writes===0&&calls.length===0&&secrets===0,'settings never test network or read secret');
   check(!JSON.stringify([...device.values()]).includes('FAKE_DO_NOT_PERSIST_TOKEN'),'persist secret ID only');
   Platform.isIosApp=true;command('手写转文本');check(field('在 iPhone')&&!field('在 iPhone').checked,'iOS independent gate');click('取消');Platform.isIosApp=false;
   Platform.isDesktopApp=false;Platform.isAndroidApp=true;
   command('手写转文本');check(modal().textContent.includes('https://example.invalid')&&calls.length===0,'Android opens consent, never sends automatically');
   click('取消');Platform.isAndroidApp=false;Platform.isDesktopApp=true;
   command('手写转文本');click('发送识别');
   await wait(()=>modal()?.querySelector('pre')?.hidden===false,'literal text preview');
   check(calls.length===1&&secrets===1,'exactly one request after Send');
   const request=calls[0],pre=modal().querySelector('pre');
   check(request.url==='https://example.invalid:9443/prefix/api/v4.0/iink/recognize/'&&request.init.mode==='cors'&&request.init.redirect==='error'&&request.init.credentials==='omit','browser HTTPS/no redirects');
   check(request.init.headers.Authorization==='Bearer FAKE_DO_NOT_PERSIST_TOKEN','secret used only for consented request');
   check(request.payload.strokes.length===2&&Object.keys(request.payload.strokes[0]).sort().join(',')==='x,y'&&!request.init.body.includes('PRIVATE_')&&!request.init.body.includes('PERSONAL_'),'coordinates only');
   check(pre.textContent.includes('<img')&&!pre.querySelector('img')&&page.items.length===3&&view.undoStack.length===0,'preview inert and non-mutating');
   click('以文字替换');await tick();check(view.page.items.length===2&&view.page.items[0].text.includes('<img')&&view.page.items[1]===unselected&&view.undoStack.length===1,'expected object placement and one undo');
   await view.undo();await tick();check(view.page.items.length===3&&view.page.items.some(x=>x.id===b.id),'undo restores original ink');
   const active=view.page,ink=active.items.filter(o=>o.kind==='stroke');
   view.selection=new Set(ink.map(o=>o.id));view.updateSelectionBar();reply='math';
   command('数学识别');click('发送识别');await wait(()=>modal()?.querySelector('pre')?.hidden===false,'math preview');
   check(calls.at(-1).payload.contentType==='Math'&&modal().querySelector('pre').textContent.includes('<b>')&&!modal().querySelector('pre b'),'literal math LaTeX');
   click('取消');check(active.items.length===3&&!modal(),'cancel preserves ink');
   reply='fail';command('手写转文本');const before=JSON.stringify(active),callsBefore=calls.length;
   click('发送识别');await wait(()=>modal()?.textContent.includes('无法连接'),'sanitized CORS error');
   check(calls.length===callsBefore+1&&!modal().textContent.includes('secret detail')&&JSON.stringify(active)===before,'no retry, mutation, or error detail leak');
   click('取消');
   ink[0].locked=true;command('手写转文本');check(!modal()&&window.lastNotice.includes('解锁'),'locked refused');ink[0].locked=false;
   ink[0].frozenInk=[[[10,10],[20,20],[30,20]]];command('手写转文本');check(!modal()&&window.lastNotice.includes('已擦除'),'frozen refused');delete ink[0].frozenInk;
   view.selection.add(active.items.find(o=>o.kind==='text').id);view.updateSelectionBar();command('手写转文本');check(!modal()&&window.lastNotice.includes('非手写'),'mixed source content refused');
   view.selection=new Set(ink.map(o=>o.id));view.updateSelectionBar();
   reply='await';command('手写转文本');click('发送识别');await wait(()=>!!release,'pending fake request');
   view.selection.delete(ink[1].id);release();await wait(()=>modal()?.textContent.includes('已变化'),'stale selection after reply');
   check(active.items.length===3&&modal().querySelector('pre').hidden,'stale result not shown');click('取消');
   view.selection=new Set(ink.map(o=>o.id));view.updateSelectionBar();
   reply='abort';command('数学识别');click('发送识别');await wait(()=>!!pending,'abort signal captured');click('取消');await wait(()=>pending.aborted,'cancel aborts transport');
   check(!modal()&&active.items.length===3,'closed with no changes');
   await view.onClose();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-iink-ui-'));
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
  console.log('PASS external recognition browser: literal preview, device settings, explicit mock requests, stale/cancel and one Undo.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
