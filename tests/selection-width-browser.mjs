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
if(!browser){console.log('Skip selection width browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export const getLanguage=()=>globalThis.__penbookTestLocale??'zh-CN';
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}}
    export class Scope {register(){}}
    export class Notice {constructor(s){window.notices=(window.notices??[]).concat(s);}}
    export class Plugin {
      constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage.value);}
      async saveData(value){this.storage.value=structuredClone(value);this.storage.writes++;}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(){} registerEvent(){}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(){}
    }
    export class Modal{} export class PluginSettingTab{}
    export class SecretComponent{} export class Setting{
      constructor(host){this.row=host.createDiv();}
      setName(name){this.name=name;this.row.createSpan({text:name});return this;}
      addToggle(fn){const input=this.row.createEl('input',{attr:{type:'checkbox','aria-label':this.name}});
        const field={setValue(value){input.checked=value;return field;},onChange(cb){input.onchange=()=>cb(input.checked);return field;}};
        fn(field);return this;}
    }
    export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {PenbookView} from './src/view'; import {item,stroke} from './src/model';
 import PenbookPlugin from './src/main';
 import {widthInMm,mmToDocumentWidth} from './src/pen-width';
 const check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const tick=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
 const wait=async(condition,msg)=>{const end=performance.now()+7000;while(!condition()&&performance.now()<end)await new Promise(ok=>setTimeout(ok,10));check(condition(),msg);};
 const set=(el,o={})=>{if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);return el;};
 const el=(tag,o)=>set(document.createElement(tag),o);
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
   window.__penbookTestLocale='zh-CN';window.__penbookTestEn=false;
   const pseudo=async(target,mode)=>{const r=await fetch('/pseudo?target='+target+'&mode='+mode);check(r.ok,'Chromium native input '+await r.text());};
   const byLabel=(root,title)=>root.querySelector('[aria-label="'+title+'"]');
   const panel=()=>document.querySelector('.pb-popover:not([inert])');
   const wf={path:'width-fixture.penbook',basename:'width-fixture',extension:'penbook',stat:{size:100}};
   const wHost=el('div');wHost.style.cssText='width:695px;height:710px';document.body.replaceChildren(wHost);
   const wApp={scope:{},workspace:{on:()=>{},getActiveViewOfType:()=>w},vault:{on:()=>{},
     readBinary:async()=>new TextEncoder().encode(raw).buffer,read:async()=>raw,getFileByPath:()=>wf,
     process:async(f,write)=>{check(f===wf,'fixture-only write');raw=write(raw);return raw;}
   }};
   const wPlugin=new PenbookPlugin(wApp,{value:{},writes:0});await wPlugin.onload();
   const w=new PenbookView({app:wApp,contentEl:wHost},wPlugin);w.drawSidebar=()=>{};w.file=wf;
   w.book.pages[0].items=[
     {...item('shape',105,130,105,62,'#174ab7'),id:'width-shape',shape:'rectangle',width:2,strokeStyle:'dotted'},
     {...stroke([[165,241,.8],[240,249,.8],[304,250,.8]],'#00a067',3,'ballpoint'),id:'width-ink'},
     {...item('shape',323,135,66,65,'#921158'),id:'locked-shape',shape:'ellipse',width:4,locked:true},
     {...item('sticky',29,97,60,35,'#222222'),id:'sticky',text:'note',stickyShape:'fold'}
   ];
   Object.assign(w.book.pages[0],{width:500,height:585,paper:'blank'});
   let raw=JSON.stringify(w.book);await w.onLoadFile(wf);check(w.valid,'real V1 width fixture open');
   const get=id=>w.page.items.find(o=>o.id===id);
   const pick=(...ids)=>{w.setTool('lasso');w.selection=new Set(ids);w.updateSelectionBar();};
   const widthPanel=()=>{
     const button=byLabel(w.selectionBar,'修改图形线条')??byLabel(w.selectionBar,'修改选区线宽');check(button,'eligible line width tool');
     button.click();const r=byLabel(panel(),'线宽');check(r?.type==='range','native accessible line width');
     r.dataset.pbIconSample='width';
     return r;
   };
   const inkSvg=()=>w.surfaces[0]?.vectorInk.el,shapePath=()=>inkSvg()?.querySelector('[stroke="#174ab7"]');
   const inkPath=()=>inkSvg()?.querySelector('[fill="#00a067"]')?.getAttribute('d');
   const update=(input,value)=>{input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));};
   pick('sticky');
   const stickyButton=byLabel(w.selectionBar,'更改所选便签外形');
   check(stickyButton.querySelector('svg')&&!stickyButton.textContent,'sticky shape toolbar is icon only');
   stickyButton.click();check(panel().textContent.includes('右下折角'),'sticky submenu retains named choices');byLabel(panel(),'关闭').click();
   const read=w.toolbar.querySelector('[data-pb-writing-tool=reading]');
   check(read.querySelector('svg')&&!read.textContent,'reading control is icon only');read.click();check(w.reading,'reading icon toggles');
   w.toolbar.querySelector('[data-pb-writing-tool=reading]').click();
   const fit=byLabel(w.footer,'适合宽度');
   check(fit?.querySelector('svg')&&!fit.textContent,'fit width is icon only');const oldZoom=w.zoom;fit.click();check(w.zoom!==oldZoom,'fit icon applies actual page zoom');
   pick('width-ink');const inkOnly=widthPanel();check(inkOnly&&!panel().textContent.includes('应用线型'),'ink-only width does not expose an Apply button');
   byLabel(panel(),'关闭').click();
   pick('width-shape','width-ink','locked-shape');await wait(()=>shapePath()&&inkPath(),'SVG items visible');
   const pathBefore=inkPath(),undoBase=w.undoStack.length,width=widthPanel();
   await pseudo('width','width-start');await pseudo('width','width-move');
   const changedWidth=Number(width.value);
   await wait(()=>Number(shapePath()?.getAttribute('stroke-width'))===changedWidth&&inkPath()!==pathBefore,'actual mixed SVG geometry changes during native drag');
   check(changedWidth>2&&width.getAttribute('aria-valuetext')===widthInMm(changedWidth)&&get('width-shape').width===2&&get('width-ink').width===3&&w.undoStack.length===undoBase,'live preview shows change before release without editing model or undo '+JSON.stringify({changedWidth,aria:width.getAttribute('aria-valuetext'),display:width.value,shape:get('width-shape').width,ink:get('width-ink').width,stack:w.undoStack.length,undoBase}));
   await pseudo('width','width-end');await wait(()=>get('width-shape').width===changedWidth,'release applies without confirmation');
   check(get('width-ink').width===changedWidth&&get('locked-shape').width===4&&get('width-shape').strokeStyle==='dotted'&&w.undoStack.length===undoBase+1,'one undo, batch eligibility, line pattern remains');
   await w.undo();
   check(get('width-shape').width===2&&get('width-ink').width===3,'single undo restores distinct original widths');
   await w.redo();pick('width-shape','width-ink');await wait(()=>shapePath(),'redrawn');
   const canvasSurface=w.surfaces[0],vectorPaint=canvasSurface.vectorInk.paint;canvasSurface.vectorInk.paint=()=>false;w.repaint();await tick();
   const pixels=()=>{const {width,height}=canvasSurface.ink;return canvasSurface.ink.getContext('2d').getImageData(0,0,width,height).data.reduce((v,c,i)=>i%4===3?v+c:v,0);};
   const oldPixels=pixels(),keyboard=widthPanel();keyboard.focus();
   keyboard.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));update(keyboard,8);update(keyboard,5);
   await tick();check(pixels()!==oldPixels&&get('width-shape').width===changedWidth,'live Canvas fallback preview and keyboard gesture has not committed');
   keyboard.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowLeft',bubbles:true}));await tick();
   check(get('width-shape').width===5&&get('width-ink').width===5&&w.undoStack.length===undoBase+2,'one keyboard adjustment undo, current style retained');
   const cancel=byLabel(panel(),'线宽');
   pointer(cancel,'pointerdown',90,2,2);update(cancel,14);pointer(cancel,'pointercancel',90,2,2);await tick();
   check(get('width-shape').width===5&&w.undoStack.length===undoBase+2,'pointer cancellation discards preview');byLabel(panel(),'关闭').click();
   canvasSurface.vectorInk.paint=vectorPaint;
   const pending=widthPanel();pointer(pending,'pointerdown',91,2,2);update(pending,11);
   // Programmatic deselection while a popup remains open must not edit stale targets.
   w.selection=new Set(['locked-shape']);w.updateSelectionBar();byLabel(panel(),'关闭').click();
   check(get('width-shape').width===5&&get('width-ink').width===5,'stale target receives no edit');
   pick('width-shape','width-ink');const last=widthPanel();pointer(last,'pointerdown',92,2,2);update(last,9);
   await w.savePendingEdits();check(!panel()&&get('width-shape').width===9&&w.undoStack.length===undoBase+3,'view save/close finalizes exactly once');
   check(JSON.parse(raw).pages[0].items.find(o=>o.id==='width-shape').width===9,'committed change persisted to file fixture');
   await w.onLoadFile(wf);check(w.valid&&get('width-ink').width===9&&get('width-shape').width===9&&get('width-shape').strokeStyle==='dotted','actual reopen retains new widths and old line pattern');
   pick('width-ink');let beforeTyped=w.undoStack.length;const typed=widthPanel();
   const numeric=byLabel(panel(),'线宽 (mm)');check(numeric?.value==='2.38'&&typed.getAttribute('aria-valuetext')==='2.38 mm','reopen width in mm, no rounding persisted');
   numeric.value='2.38';numeric.dispatchEvent(new Event('change'));check(get('width-ink').width===9&&w.undoStack.length===beforeTyped,'unchanged display does not round existing stroke');
   numeric.value='1.75';numeric.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await tick();
   check(Math.abs(get('width-ink').width-mmToDocumentWidth(1.75))<.00001&&w.undoStack.length===beforeTyped+1&&typed.getAttribute('aria-valuetext')==='1.75 mm','native mm input converts and commits once');
   await w.undo();
   check(get('width-ink').width===9,'typed width undone once');
   const process=wApp.vault.process,startingHash=raw;
   let started,release;const inDisk=new Promise(ok=>started=ok),complete=new Promise(ok=>release=ok);
   wApp.vault.process=async()=>{started();await complete;throw Error('injected V1 write failure');};
   w.page.items.find(o=>o.id==='width-ink').width=10;w.dirty=true;
   const auto=w.flush();await inDisk;
   w.page.items.find(o=>o.id==='width-ink').width=11;w.dirty=true;
   const failed=w.onClose().then(()=>false,()=>true);release();
   check(await failed,'in-flight V1 failure interrupts close');await auto.catch(()=>{});
   check(raw===startingHash&&w.raw===startingHash&&w.dirty&&w.valid&&!w.closed,'failed V1 flush keeps previous durable baseline and current edits');
   wApp.vault.process=process;await w.onClose();
   check(JSON.parse(raw).pages[0].items.find(o=>o.id==='width-ink').width===11,'retry writes latest V1 edits and closes');

 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-selection-width-'));
let result;const done=new Promise(ok=>result=ok);
let client;let serial=0;
async function cdp(){
  if(client)return client;
  const [port]=String(await readFile(join(dir,'profile','DevToolsActivePort'),'utf8')).split('\n');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const session=new WebSocket(pages.find(page=>page.type==='page'&&page.url.startsWith('http://127.0.0.1:')).webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{session.addEventListener('open',ok,{once:true});session.addEventListener('error',fail,{once:true});});
  const waiting=new Map();session.addEventListener('message',e=>{
    const out=JSON.parse(e.data),hook=waiting.get(out.id);if(!hook)return;
    waiting.delete(out.id);clearTimeout(hook.timer);if(out.error)hook.fail(new Error(out.error.message));else hook.ok(out.result);
  });
  const send=(method,params={})=>new Promise((ok,fail)=>{
    const id=++serial,timer=setTimeout(()=>{waiting.delete(id);fail(Error('CDP timeout '+method));},2000);
    waiting.set(id,{ok,fail,timer});session.send(JSON.stringify({id,method,params}));
  });
  await send('DOM.enable');await send('CSS.enable');
  client={send,close:()=>session.close()};return client;
}
async function nativeInteraction(target,mode){
  assert.equal(target,'width');
  assert(['width-start','width-move','width-end'].includes(mode));
  const {send}=await cdp(),start=mode==='width-start';
  const evaluated=await send('Runtime.evaluate',{expression:`(()=>{const b=document.querySelector('[data-pb-icon-sample=width]'),r=b.getBoundingClientRect(),x=r.x+(${start}?8+(r.width-16)*(Number(b.value)-Number(b.min))/(Number(b.max)-Number(b.min)):r.width*.78),y=r.y+r.height/2;return {x,y,visible:b.contains(document.elementFromPoint(x,y))}})()`,returnByValue:true});
  const {x,y,visible}=evaluated.result.value;
  assert(visible,'range target obscured '+JSON.stringify({x,y}));
  await send('Input.dispatchMouseEvent',{type:mode==='width-start'?'mousePressed':mode==='width-move'?'mouseMoved':'mouseReleased',x,y,button:'left',buttons:mode==='width-end'?0:1,clickCount:1});
}

const server=createServer(async(req,res)=>{
  if(req.url?.startsWith('/pseudo?')){
    const p=new URL(req.url,'http://localhost').searchParams;
    try{await nativeInteraction(p.get('target'),p.get('mode'));res.end('ok');}catch(error){res.writeHead(500).end(String(error));}
    return;
  }
  if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);result(Buffer.concat(chunks).toString());res.end('ok');return;}
  if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);return;}
  if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(styles);return;}
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><script defer src="/test.js"></script>');return;}
  res.writeHead(404).end();
});
try{
  await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok);});
  const url='http://127.0.0.1:'+server.address().port+'/';
  const proc=spawn(browser,['--headless','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);client?.close();proc.kill();await closed.catch(()=>{});}
  console.log('PASS real range input, SVG/Canvas width preview, one undo, keyboard, cancellation/stale guard, real in-memory V1 save/reopen and independent existing line pattern.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
