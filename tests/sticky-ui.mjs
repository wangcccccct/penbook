/* Mac headless Chromium only. Host DOM shims; real Penbook view/input/render and PDF.js. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip shape-style UI browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}}
    export class Scope {register(){}}
    export class Notice {constructor(s){throw Error(s)}}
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
 import {PenbookView} from './src/view'; import {DEFAULT_INK,newPage,item,stroke} from './src/model';
 import PenbookPlugin from './src/main';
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
  const content=el('div');document.body.append(content);
  const app={scope:{},workspace:{on:()=>{}},vault:{on:()=>{}},keymap:{pushScope(){},popScope(){}}},storage={value:{},writes:0};
  const plugin=new PenbookPlugin(app,storage);await plugin.onload();
  const v=new PenbookView({app,contentEl:content},plugin);
  v.valid=true;v.layout='single';v.root=content.createDiv('pb-root');v.root.style.cssText='width:760px;height:620px';
  v.contextRow=v.root.createDiv('pb-context-row');v.contextWrap=v.contextRow.createDiv('pb-context-wrap');v.contextEl=v.contextWrap.createDiv('pb-toolbar');
  v.stage=v.root.createDiv('pb-stage');v.pagesEl=v.stage.createDiv('pb-pages');
  v.drawSidebar=()=>{};v.drawFooter=()=>{};v.updateHistory=()=>{};
  const p=v.book.pages[0];Object.assign(p,{width:500,height:640,paper:'blank'});
  const legacy={...item('sticky',25,20,100,70,'#292929'),text:'旧便签',backgroundColor:'#fff2a8'};
  p.items.push(legacy);v.drawPages();await tick();
  const byLabel=(root,title)=>root.querySelector('[aria-label="'+title+'"]');
  const button=(root,text)=>Array.from(root.querySelectorAll('button')).find(x=>x.textContent.trim()===text);
  const input=(value,confirm=true)=>{
    const area=document.querySelector('textarea[aria-label="便签文字"]');check(area,'native textarea absent');area.value=value;
    area.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
    if(confirm)area.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true,cancelable:true}));
    else area.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    return area;
  };
  v.setTool('sticky');await tick();check(byLabel(v.contextEl,'便签外形：直角').getAttribute('aria-pressed')==='true','default square');
  byLabel(v.contextEl,'便签外形：圆角').click();await tick();
  await v.insertObject('sticky',[80,200,.5]);
  check(document.querySelector('textarea').dataset.pbStickyShape==='round','rounded CSS absent during edit');
  input('不要保存',false);await tick();check(p.items.length===1&&!v.recentSticky.length,'cancelled content or style leaked');
  await v.insertObject('sticky',[100,210,.5]);input('保存 🌱');await tick();const created=p.items.at(-1);
  check(created.stickyShape==='round'&&created.text==='保存 🌱'&&v.undoStack.length===1,'created sticky or undo missing');
  const vector=v.surfaces[0].vectorInk.el;
  await wait(()=>!!vector.querySelector('path[fill="#fff2a8"]'),'round shape not rendered in vector view');
  v.setTool('lasso');v.selection=new Set([created.id]);v.updateSelectionBar();await tick();
  check(byLabel(v.selectionBar,'更改所选便签外形'),'missing sticky shape action: '+v.selectionBar.outerHTML.slice(0,1500));
  byLabel(v.selectionBar,'更改所选便签外形').click();
  button(document.querySelector('.pb-popover:not([inert])'),'右下折角').click();await tick();
  await wait(()=>!!vector.querySelector('[fill-opacity]'),'fold style does not invalidate live SVG');
  check(created.stickyShape==='fold'&&v.undoStack.length===2,'explicit restyle not single undo');
  const folded=async(angle,zoom)=>{
    created.rotation=angle;v.selection.clear();v.repaint();v.setZoom(zoom);await tick();await v.editItem(created);await tick();
    const area=document.querySelector('textarea'),frame=area.closest('.pb-fold-editor');
    check(area.dataset.pbStickyShape==='fold'&&frame&&document.activeElement===area,'fold uses focused native textarea');
    check(getComputedStyle(area).clipPath==='none','fold editor does not depend on CSS clip-path');
    const style=getComputedStyle(frame),w=parseFloat(style.width),h=parseFloat(style.height),
      left=parseFloat(style.left),top=parseFloat(style.top),corner=parseFloat(getComputedStyle(area).getPropertyValue('--pb-sticky-corner'));
    const project=(x,y)=>{
      const a=angle*Math.PI/180,dx=x-w/2,dy=y-h/2;
      return [left+w/2+dx*Math.cos(a)-dy*Math.sin(a),top+h/2+dx*Math.sin(a)+dy*Math.cos(a)];
    };
    const points={inside:project(w-20,h*.6),near:project(w-corner*.7,h-corner*.7),outside:project(w-4,h-4)};
    check(document.elementFromPoint(...points.inside)===area&&document.elementFromPoint(...points.near)===area,'fold cutoff wrongly blocks ordinary text and fold faces');
    const under=document.elementFromPoint(...points.outside);
    check(under!==area&&under?.closest('.pb-stage'),'cutout must pass pointer through to the page: '+under?.outerHTML.slice(0,170));
    const shot=await fetch('/fold-shot',{method:'POST',body:JSON.stringify(points)}).then(r=>r.json());
    check(shot.inside[0]>=247&&shot.inside[1]>=230&&shot.inside[2]<205,'painted yellow inside: '+JSON.stringify(shot));
    check(shot.near[0]<shot.inside[0]-12&&shot.near[2]<shot.inside[2]-8,'colored fold shade stays inside the diagonal');
    frame.style.opacity='0';await tick();
    const base=await fetch('/fold-shot',{method:'POST',body:JSON.stringify({outside:points.outside})}).then(r=>r.json());
    frame.style.removeProperty('opacity');
    check(shot.outside.every((v,i)=>Math.abs(v-base.outside[i])<=2),'cutout reveals identical underlying page pixels: '+JSON.stringify({shot,base}));
    return area;
  };
  await folded(0,.8);input('不保存旋转',false);await tick();
  check(!document.querySelector('.pb-fold-editor')&&created.text==='保存 🌱','cancel releases wrapper and leaves stored text');
  const area=await folded(29,1.2);
  area.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:''}));
  area.value='编辑 🐦';area.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
  area.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'编辑'}));await tick();
  input('编辑 🐦');await tick();check(created.text==='编辑 🐦'&&created.stickyShape==='fold'&&!document.querySelector('.pb-fold-editor'),'native IME/commit keeps fold and removes wrapper');
  v.setTool('lasso');v.selection=new Set([created.id]);v.updateSelectionBar();await tick();byLabel(v.selectionBar,'更多对象操作').click();const resolveButton=byLabel(document.querySelector('.pb-popover:not([inert])'),'标记或取消已解决');check(resolveButton,'missing expanded Resolve');resolveButton.click();await tick();
  check(created.resolved===true&&created.stickyShape==='fold','resolved action changed appearance metadata');
  const beforeZoom=created.stickyShape;v.setZoom(1.2);await tick();
  check(created.stickyShape===beforeZoom&&legacy.stickyShape===undefined,'zoom mutated sticky or legacy defaults');
  v.setTool('sticky');await tick();
  check(byLabel(v.contextEl,'本次会话中最近使用的便签样式'),'recent styles missing');
  check(JSON.stringify(v.recentSticky).includes('fold')&&!JSON.stringify(v.recentSticky).includes('编辑')&&!storage.writes,'session styles contained private text or were persisted');
  v.render=()=>{};await v.undo();check(v.book.pages[0].items.at(-1).resolved!==true,'Undo did not restore resolve');
  v.releaseSurfaces();await v.pdfs.clear();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-sticky-ui-'));
let result;const done=new Promise(ok=>result=ok);
let testURL;
const server=createServer(async(req,res)=>{
  if(req.url==='/fold-shot'){
    try{
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const points=JSON.parse(Buffer.concat(chunks)),[port]=(await readFile(join(dir,'profile','DevToolsActivePort'),'utf8')).split('\n');
      const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json(),tab=tabs.find(t=>t.url===testURL);
      const ws=new WebSocket(tab.webSocketDebuggerUrl);
      const png=await new Promise((ok,fail)=>{
        const timer=setTimeout(()=>fail(Error('Screenshot timed out')),5000);
        ws.onopen=()=>ws.send(JSON.stringify({id:1,method:'Page.captureScreenshot',params:{format:'png'}}));
        ws.onerror=()=>{clearTimeout(timer);fail(Error('Screenshot connection failed'));};
        ws.onmessage=e=>{const r=JSON.parse(e.data);if(r.id===1){clearTimeout(timer);if(r.error)fail(Error(r.error.message));else ok(r.result.data);}};
      }).finally(()=>ws.close());
      const image=await loadImage(Buffer.from(png,'base64')),ctx=createCanvas(image.width,image.height).getContext('2d');ctx.drawImage(image,0,0);
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify(Object.fromEntries(Object.entries(points).map(([name,[x,y]])=>[name,[...ctx.getImageData(Math.round(x),Math.round(y),1,1).data]]))));
    }catch(e){res.writeHead(500).end(String(e));}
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
  testURL=url;const proc=spawn(browser,['--headless','--remote-debugging-port=0','--force-device-scale-factor=1','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS real Penbook sticky UI: native edit/cancel, recent styles, selected restyle and SVG refresh, resolved state/zoom and Undo.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
