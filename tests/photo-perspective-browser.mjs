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
if(!browser){console.log('Skip photo perspective browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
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
    export class SecretComponent{} export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {PenbookView} from './src/view';
 import {item,newPage} from './src/model';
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
   let raw;const app={scope:{},workspace:{on:()=>{},getActiveViewOfType:()=>view},vault:{on:()=>{},process:async(file,write)=>{check(file===view.file,'synthetic photo fixture only');raw=write(raw);return raw;}},loadLocalStorage:()=>null},storage={value:undefined,writes:0};
   const content=el('div');content.style.cssText='width:700px;height:500px';document.body.append(content);
   const plugin=new PenbookPlugin(app,storage);await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);
   view.drawSidebar=()=>{};view.valid=true;
   const c=document.createElement('canvas');c.width=260;c.height=180;const ctx=c.getContext('2d');
   ctx.fillStyle='#fc8c39';ctx.fillRect(0,0,260,180);ctx.fillStyle='#1c8b9a';ctx.fillRect(100,10,150,150);
   ctx.strokeStyle='#344076';for(let k=20;k<260;k+=20){ctx.beginPath();ctx.moveTo(k,0);ctx.lineTo(k,180);ctx.stroke();}
   const original=c.toDataURL().split(',')[1];
   const p=view.book.pages[0];p.paper='blank';view.book.resources.original={type:'image',mime:'image/png',name:'source.png',data:original};
   const image={...item('image',40,50,265,215,'#000000'),resource:'original',rotation:22,crop:{x:.1,y:.06,w:.8,h:.8}};
   const peer={...item('image',300,90,100,110,'#000000'),resource:'original'};
   p.items=[image,peer];p.background={resource:'original'};view.book.pages.push(newPage());
   view.file={path:'photo-fixture.penbook',basename:'photo-fixture'};view.raw=raw=JSON.stringify(view.book);
   view.setTool('lasso');view.selection=new Set([image.id]);view.render();await tick();
   const modal=()=>document.querySelector('.modal');
   const menu=()=>{const open=document.querySelector('.pb-popover:not([inert])');if(open)open.querySelector('[aria-label="关闭"]')?.click();
     const more=view.selectionBar.querySelector('[aria-label="更多对象操作"]');check(more,'real lower object toolbar');more.click();
     return document.querySelector('.pb-popover:not([inert])');};
   const entry=()=>menu()?.querySelector('[aria-label="校正照片透视"]');
   const button=name=>[...modal().querySelectorAll('button')].find(b=>b.textContent===name);
   const key=(comp,name,shift=false)=>comp.dispatchEvent(new KeyboardEvent('keydown',{key:name,shiftKey:shift,cancelable:true,bubbles:true}));
   const open=async()=>{entry().click();await wait(()=>modal()?.querySelector('[role=status]')?.textContent.includes('尚未替换'),'decoded photo preview');return modal();};
   const start=JSON.stringify(view.book),trail=view.undoStack.length;
   await open();
   check(modal().querySelector('svg polygon').ownerDocument===document,'SVG creation uses owner document');
   check(JSON.stringify(view.book)===start,'opening/preview never modifies notebook');
   const source=modal().querySelector('.pb-perspective-stage canvas'),corner=modal().querySelector('.pb-perspective-corner');
   corner.focus();key(corner,'ArrowRight',true);key(corner,'ArrowDown',true);await tick();
   check(document.activeElement===corner&&corner.getAttribute('aria-label').includes('5%'),'keyboard moves corner and retains focus');
   const rect=source.getBoundingClientRect();
   pointer(corner,'pointerdown',1,rect.left+rect.width*.05,rect.top+rect.height*.05,.5,'touch');
   pointer(corner,'pointermove',1,rect.left+rect.width*.24,rect.top+rect.height*.16,.5,'touch');
   pointer(corner,'pointerup',1,rect.left+rect.width*.24,rect.top+rect.height*.16,0,'touch');
   await tick();check(corner.getAttribute('aria-label').includes('24%')&&corner.getAttribute('aria-label').includes('16%'),'drag uses current cropped source coords');
   check(!button('替换为校正图片').disabled,'valid quad enabled');
   button('取消').click();
   check(!modal()&&JSON.stringify(view.book)===start&&view.undoStack.length===trail,'cancel no resource/history change');
   await open();view.goTo(1);button('替换为校正图片').click();await tick();
   check(modal().textContent.includes('已经改变')&&JSON.stringify(view.book)===start,'stale page cannot apply');button('取消').click();
   view.goTo(0);view.selection=new Set([image.id]);view.updateSelectionBar();
   const bitmap=window.createImageBitmap;window.createImageBitmap=undefined;
   await open();window.createImageBitmap=bitmap;const sw=modal().querySelector('.pb-perspective-stage canvas');
   const r=sw.getBoundingClientRect(),first=modal().querySelector('.pb-perspective-corner');
   pointer(first,'pointerdown',2,r.left,r.top,.5,'mouse');pointer(first,'pointerup',2,r.right,r.bottom,0,'mouse');await tick();
   check(button('替换为校正图片').disabled&&modal().textContent.includes('交叉'),'non-convex or overlapping handles visibly rejected');
   button('重置四角').click();await tick();key(first,'ArrowRight',true);await tick();button('替换为校正图片').click();
   await wait(()=>!modal(),'explicit PNG replacement');
   check(image.resource!=='original'&&!image.crop&&image.rotation===22&&image.x+image.w/2===40+265/2&&image.y+image.h/2===50+215/2,'derived image fits rest of scene with existing center and rotation');
   check(view.book.resources.original.data===original&&view.book.resources[image.resource].data!==original&&peer.resource==='original'&&p.background.resource==='original'&&view.undoStack.length===trail+1,'derived only, original/other instance/background intact, one undo');
   await view.undo();await tick();const restored=view.page.items.find(o=>o.id===image.id);
   check(restored.resource==='original'&&restored.crop.x===.1&&restored.rotation===22&&view.book.resources.original.data===original,'undo restores original crop, asset, rotation');
   restored.locked=true;view.selection=new Set([restored.id]);view.updateSelectionBar();check(!entry(),'locked ordinary image cannot edit');
   restored.locked=false;restored.pdfNative={};view.updateSelectionBar();check(!entry(),'PDF annotation omitted');
   document.querySelector('.pb-popover:not([inert])')?.querySelector('[aria-label="关闭"]')?.click();
   await view.onClose();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-perspective-'));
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
  console.log('PASS actual photo correction modal/pointer/keyboard/preview, capped geometry, stale page, undo and source bytes.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
