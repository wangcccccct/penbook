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
if(!browser){console.log('Skip ruler delete browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export const getLanguage=()=>globalThis.__penbookTestLocale??'zh-CN';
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
 import {PenbookView} from './src/view'; import {item,newPage} from './src/model'; import {rulerGeometry,RULER_DEPTH} from './src/ruler';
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
   const clickNative=async name=>{const r=await fetch('/click?name='+name);check(r.ok,'native ruler input '+await r.text());};
   const host=el('div');host.style.cssText='width:800px;height:710px';document.body.append(host);
   let raw;
   const app={scope:{},workspace:{on:()=>{},getActiveViewOfType:()=>v},vault:{on:()=>{},process:async(file,update)=>{check(file.path==='ruler.penbook','fixture-only write');raw=update(raw);return raw;}},loadLocalStorage:()=>null};
   const plugin=new PenbookPlugin(app,{value:{},writes:0});await plugin.onload();
   const v=new PenbookView({app,contentEl:host},plugin);v.drawSidebar=()=>{};v.valid=true;v.layout='single';
   const first=v.book.pages[0],second=newPage('blank');
   for(const page of [first,second])Object.assign(page,{width:550,height:570,paper:'blank'});
   const shape={...item('shape',35,60,70,60,'#cc3502'),shape:'rectangle',fill:true,width:3};first.items.push(shape);
   v.book.pages.push(second);v.file={path:'ruler.penbook',basename:'ruler'};v.raw=raw=JSON.stringify(v.book);v.render();await wait(()=>v.surfaces[0]?.visible,'first real page visible');
   const getButton=(name)=>v.root.querySelector('[aria-label="'+name+'"]');
   const toggle=()=>getButton('显示或隐藏标尺');
   const remove=()=>getButton('移除当前标尺');
   const ruler=()=>v.root.querySelector('.pb-ruler');
   const handles=()=>[...ruler().querySelectorAll('.pb-ruler-handle')];
   const shown=el=>getComputedStyle(el).display!=='none';
   const hiddenControls=()=>!shown(remove())&&handles().length===2&&handles().every(h=>!shown(h));
   const clickBody=()=>clickNative('body');
   const edge=()=>v.root.querySelector('.pb-zoom-ruler > rect');
   const sampleBand=(coords,inside,outside)=>{
     const g=rulerGeometry(v.rulerPage.guide);
     for(const f of [.04,.23,.5,.77,.96]){
       for(const offset of [1,RULER_DEPTH*.24,RULER_DEPTH*.75,RULER_DEPTH-1]){
         const p=coords(g.length*f,offset);
         check(inside(document.elementFromPoint(...p)), 'painted ruler band never falls through at '+[f,offset,p]);
       }
     }
     for(const offset of [-2,RULER_DEPTH+2])check(outside(document.elementFromPoint(...coords(g.length*.48,offset))),'paper beyond either long edge remains available');
   };
   const pageCoords=(along,normal)=>{
     const g=rulerGeometry(v.rulerPage.guide),r=v.surfaces[0].sheet.getBoundingClientRect();
     return [r.left+(g.a[0]+g.ux*along+g.nx*normal)*r.width/first.width,r.top+(g.a[1]+g.uy*along+g.ny*normal)*r.height/first.height];
   };
   const mainHit=()=>sampleBand(pageCoords,el=>!!el?.closest('.pb-ruler'),el=>el===v.surfaces[0].ui);
   const guided=()=>{
     const g=rulerGeometry(v.rulerPage.guide),s=v.surfaces[0],r=s.sheet.getBoundingClientRect();
     const at=(x,y)=>[r.left+x*r.width/first.width,r.top+y*r.height/first.height];
     const coords=(t,n)=>at(g.a[0]+g.ux*t+g.nx*n,g.a[1]+g.uy*t+g.ny*n);
     const before=first.items.length;
     pointer(s.ui,'pointerdown',10,...coords(22,-1),.27);
     pointer(s.ui,'pointermove',10,...coords(70,-3),.85);
     pointer(s.ui,'pointerup',10,...coords(105,-4),0);
     check(first.items.length===before+1,'deselected ruler still guides real pen');
     const mark=first.items.at(-1);
     check(mark.points.every(p=>p[2]===.5)&&mark.points.length>1,'guided stroke ignores pressure and keeps projected points');
     return mark;
   };
   check(!ruler()&&!remove(),'no stray overlays or ruler actions initially');
   toggle().click();check(ruler()&&hiddenControls(),'new ruler band visible but endpoints and trash hidden');
   const angle=getButton('标尺角度（度）');angle.value='12';angle.dispatchEvent(new Event('change',{bubbles:true}));
   mainHit();
   await clickBody();
   check(ruler().classList.contains('pb-ruler-selected')&&handles().every(shown)&&shown(remove()),'native body click activates outline, two handles, and trash');
   mainHit();
   const end=handles()[1],original=[...v.rulerPage.guide.b],endRect=end.getBoundingClientRect(),x=endRect.left+endRect.width/2,y=endRect.top+endRect.height/2;
   pointer(end,'pointerdown',17,x,y,.5,'mouse');pointer(end,'pointermove',17,x+16,y+8,.5,'mouse');pointer(end,'pointercancel',17,x+16,y+8,0,'mouse');
   const moved=v.rulerPage.guide.b;
   check(Math.hypot(moved[0]-original[0],moved[1]-original[1])>12,'existing endpoint drag works after selection');
   const y0=moved[1];end.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
   check(v.rulerPage.guide.b[1]===y0+3,'keyboard movement of revealed endpoint works');
   const blank=v.root.querySelector('.pb-stage');
   pointer(blank,'pointerdown',18,12,12,.5,'mouse');
   check(ruler()&&hiddenControls()&&!ruler().classList.contains('pb-ruler-selected'),'tapping elsewhere hides handles without hiding band');
   mainHit();
   const mark=guided();
   const focusGuide=rulerGeometry(v.rulerPage.guide);
   pointer(v.surfaces[0].ui,'pointermove',22,...pageCoords(focusGuide.length/2,-2),.5,'mouse');
   getButton('放大书写').click();await tick();
   check(edge()&&!edge().classList.contains('pb-zoom-hidden')&&edge().getBBox().height===RULER_DEPTH,'active lens mirrors the same ruler');
   check(hiddenControls(),'a lens open does not reselect ruler');
   const lens=v.root.querySelector('.pb-zoom-pane'),area=lens.querySelector('.pb-zoom-vector'),box=area.getAttribute('viewBox').split(' ').map(Number),bounds=area.getBoundingClientRect();
   const local=(along,normal)=>{
     const g=rulerGeometry(v.rulerPage.guide);
     return [bounds.left+(g.a[0]+g.ux*along+g.nx*normal-box[0])*bounds.width/box[2],bounds.top+(g.a[1]+g.uy*along+g.ny*normal-box[1])*bounds.height/box[3]];
   };
   const g=rulerGeometry(v.rulerPage.guide),insideLens=([x,y])=>x>=bounds.left+1&&x<=bounds.right-1&&y>=bounds.top+1&&y<=bounds.bottom-1;
   const pupil=[.15,.33,.55,.77,.9].map(f=>g.length*f).find(d=>[-2,1,RULER_DEPTH*.5,RULER_DEPTH-1,RULER_DEPTH+2].every(n=>insideLens(local(d,n))));
   check(pupil!==undefined,'visible lens contains a ruler cross section');
   for(const n of [1,RULER_DEPTH*.5,RULER_DEPTH-1])check(document.elementFromPoint(...local(pupil,n))===edge(),'lens visible band owns pointer '+JSON.stringify({n,point:local(pupil,n),hit:document.elementFromPoint(...local(pupil,n))?.outerHTML?.slice(0,160),style:getComputedStyle(edge()).pointerEvents,shape:edge().outerHTML,box,bounds}));
   for(const n of [-2,RULER_DEPTH+2])check(document.elementFromPoint(...local(pupil,n))===lens,'paper just outside lens ruler belongs to ordinary writing');
   const [lx,ly]=local(pupil,RULER_DEPTH*.5),lx0=g.a[0];
   pointer(edge(),'pointerdown',19,lx,ly,.5,'mouse');pointer(lens,'pointermove',19,lx+12,ly+4,.5,'mouse');pointer(lens,'pointerup',19,lx+12,ly+4,0,'mouse');
   check(shown(remove())&&edge().classList.contains('pb-ruler-selected')&&v.rulerPage.guide.a[0]>lx0+2&&first.items.includes(mark),'lens drag selects and moves guide without adding ink');
   const originalBook=JSON.stringify(v.book),h0=v.undoStack.length;
   await clickBody();
   check(shown(remove())&&remove().querySelector('svg path'),'delete is a standard icon-only toolbar action');
   remove().click();
   check(!ruler()&&!remove()&&edge().classList.contains('pb-zoom-hidden')&&getButton('关闭放大书写'),'removes main and lens overlay immediately without closing magnifier');
   check(JSON.stringify(v.book)===originalBook&&v.undoStack.length===h0&&first.items.includes(mark)&&first.items.includes(shape),'removal edits no document object or undo state');
   getButton('关闭放大书写').click();toggle().click();check(hiddenControls(),'newly opened guide does not inherit selection');
   ruler().querySelector('.pb-ruler-body').click();check(shown(remove()),'keyboard activation of native body button can select');
   v.toolbar.querySelector('[data-pb-writing-tool=shape]').click();check(ruler()&&hiddenControls(),'tool switch deselects and retains paper guide');
   ruler().querySelector('.pb-ruler-body').click();v.goToId(second.id);await tick();check(!ruler()&&!shown(remove()),'page change clears selection');
   v.goToId(first.id);await wait(()=>ruler(),'returning to first page restores available transient guide');
   check(hiddenControls(),'returning page does not restore selections');
   v.toolbar.querySelector('[data-pb-writing-tool=lasso]').click();await tick();check(!remove()&&!ruler(),'no unrelated trash override in lasso');
   const s=v.surfaces[0],paperBounds=s.sheet.getBoundingClientRect(),sx=paperBounds.left+63*paperBounds.width/first.width,sy=paperBounds.top+91*paperBounds.height/first.height;
   pointer(s.ui,'pointerdown',21,sx,sy,.5,'mouse');pointer(s.ui,'pointerup',21,sx,sy,0,'mouse');
   await wait(()=>v.root.querySelector('[aria-label="删除选区（可撤销）"]'),'public lasso click reveals normal delete');
   getButton('删除选区（可撤销）').click();await tick();
   check(!first.items.includes(shape)&&first.items.includes(mark)&&v.undoStack.length===h0+1,'ordinary trash still deletes only selected object');
   await v.undo();check(v.page.items.some(o=>o.id===shape.id)&&v.page.items.some(o=>o.id===mark.id),'normal object Undo remains unchanged');
   await v.onClose();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-ruler-delete-'));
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
const server=createServer(async(req,res)=>{
  if(req.url==='/click?name=body'){
    try{
      const {send}=await cdp();
      const {result:{value:{x,y,visible}}}=await send('Runtime.evaluate',{expression:`(()=>{const b=document.querySelector('.pb-ruler-body'),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,visible:b.contains(document.elementFromPoint(x,y))}})()`,returnByValue:true});
      assert(visible,'native ruler body unobscured');
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1});
      res.end('ok');
    }catch(error){res.writeHead(500).end(String(error));}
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
  const proc=spawn(browser,['--headless','--window-size=1000,900','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);client?.close();proc.kill();await closed.catch(()=>{});}
  console.log('PASS real ruler selection, hidden/revealed handles, keyboard/drag, main/lens delete, unchanged ink and ordinary object trash.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
