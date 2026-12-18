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
if(!browser){console.log('Skip selection handle appearance test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}register(){}registerEvent(){}registerDomEvent(el,t,fn){el.addEventListener(t,fn);}}
    export class Scope {register(){}}
    export class Notice {constructor(s){throw Error(s)}}
    export class Plugin {
      constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage.value);}
      async saveData(value){this.storage.value=structuredClone(value);this.storage.writes++;}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(){} registerEvent(){}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(){}
    }
    export class Modal{constructor(app){this.app=app;this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');this.contentEl.className='modal';this.modalEl=this.contentEl;}
      open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}} export class PluginSettingTab{}
    export class Setting{
      constructor(host){this.row=host.createDiv();}
      setName(name){this.name=name;this.row.createSpan({text:name});return this;}
      addButton(fn){const input=this.row.createEl('button');const f={setButtonText(v){input.textContent=v;return f;},setCta(){return f;},onClick(v){input.onclick=v;return f;}};fn(f);return this;}
      addText(fn){const inputEl=this.row.createEl('input',{attr:{'aria-label':this.name}});const f={inputEl,setValue(v){inputEl.value=v;return f;},onChange(cb){inputEl.oninput=()=>cb(inputEl.value);return f;}};fn(f);return this;}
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
 import {PenbookView} from './src/view'; import {item} from './src/model';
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
   const app={scope:{},workspace:{on:()=>{},getActiveViewOfType:()=>undefined},vault:{on:()=>{}},loadLocalStorage:()=>null},content=el('div');
   content.style.cssText='width:710px;height:540px';document.body.append(content);
   const plugin=new PenbookPlugin(app,{value:{},writes:0});await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);view.drawSidebar=()=>{};view.valid=true;
   const page=view.book.pages[0];Object.assign(page,{width:560,height:480,paper:'blank'});
   const object={...item('shape',120,110,80,80,'#448afb'),shape:'rectangle',width:3,rotation:32};
   page.items.push(object);view.tool='lasso';
   let saved=JSON.stringify(view.book);view.raw=saved;view.file={path:'handles.penbook',basename:'handles'};
   app.vault.process=async(_file,update)=>{saved=update(saved);};view.render();
   view.selection=new Set([object.id]);view.updateSelectionBar();
   const match=(v,w,tol=.0001)=>Math.abs(v-w)<=tol;
   const armed=async(w,h,z,sideDots,cornerSize)=>{
     view.zoom=z;object.w=w/z;object.h=h/z;view.drawPages();
     const s=view.surfaces[0];await wait(()=>s?.visible&&s.ui.width>1,'real visible page ready');await tick();
     const ctx=s.ui.getContext('2d'),geometry=[];
     const arc=ctx.arc,rect=ctx.rect;
     ctx.arc=function(x,y,r,...rest){geometry.push([x*z,y*z,r*z]);return arc.call(this,x,y,r,...rest);};
     ctx.rect=function(x,y,w,h){geometry.push([(x+w/2)*z,(y+h/2)*z,w*z,h*z]);return rect.call(this,x,y,w,h);};
     try{view.paintUI(s);}finally{ctx.arc=arc;ctx.rect=rect;}
     const dot=(x,y)=>geometry.find(record=>match(record[0],x)&&match(record[1],y)&&record.length===3);
     const bar=(x,y)=>geometry.find(record=>match(record[0],x)&&match(record[1],y)&&record.length===4);
     for(const [x,y] of [[w/2,h/2],[-w/2,h/2],[-w/2,-h/2],[w/2,-h/2]]){
       check(match(dot(x,y)?.[2],cornerSize),'fixed corner radius in CSS px '+JSON.stringify({w,h,z,cornerSize,geometry}));
     }
     for(const [x,y,isDot,size] of [[0,h/2,sideDots[0],2],[0,-h/2,sideDots[0],2],[w/2,0,sideDots[1],3],[-w/2,0,sideDots[1],3]]){
       check(isDot?match(dot(x,y)?.[2],3.5)&&!bar(x,y):match(bar(x,y)?.[size],14)&&!dot(x,y),'each side uses its own actual screen threshold '+JSON.stringify({w,h,z,x,y,geometry}));
     }
   };
   await armed(56,80,1,[false,false],5);
   await armed(55.9,80,1,[true,false],5);
   await armed(80,55.9,1,[false,true],5);
   await armed(56,80,2,[false,false],5);
   await armed(80,55.9,2,[false,true],5);
   await armed(30,80,1,[true,false],5);
   await armed(29.9,80,1,[true,false],3.5);
   await armed(11,80,1.25,[true,false],3.5);
   await armed(80,29.9,1.6,[false,true],3.5);
   // A deliberate side drag on a true circle follows the new one-edge rule.
   view.zoom=1;Object.assign(object,{shape:'ellipse',rotation:0,w:80,h:80,bw:80,bh:80,width:3,ellipseAxes:undefined});view.drawPages();await tick();
   const circleSurface=view.surfaces[0],board=circleSurface.sheet.getBoundingClientRect(),right=object.x+object.w,mid=object.y+object.h/2;
   const start=[board.left+right*board.width/page.width,board.top+mid*board.height/page.height],end=[start[0]+20*board.width/page.width,start[1]];
   pointer(circleSurface.ui,'pointerdown',87,...start);
   pointer(circleSurface.ui,'pointermove',87,...end);await tick();
   check(match(object.x,120,.25)&&match(object.y,110,.25)&&match(object.w,100,.25)&&match(object.h,80,.25)&&object.ellipseAxes&&match(object.width,3*Math.sqrt(1.25),.03),
     'dragging the side of a true circle changes only that edge and records the new one-value width '+JSON.stringify(object));
   pointer(circleSurface.ui,'pointerup',87,...end);await view.undo();
   const restored=view.page.items.find(o=>o.id===object.id);
   check(restored.w===80&&restored.h===80&&restored.width===3&&!restored.ellipseAxes,'undo restores original true circle and width');
   await view.onClose();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-table-place-'));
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
  const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-features=HeliumNoise','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS measured selection canvas: each edge threshold independently, exactly two corner diameters, rotated shape and CSS-equivalent page zoom.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
