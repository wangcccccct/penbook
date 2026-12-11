/* Mac headless Chromium only. Host DOM shims; real Penbook view/input/render and PDF.js. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {PDFDocument, StandardFonts,rgb} from 'pdf-lib';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip writing-zoom browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const pdf=await PDFDocument.create(),page=pdf.addPage([500,640]),font=await pdf.embedFont(StandardFonts.Helvetica);
page.drawRectangle({x:0,y:0,width:500,height:640,color:rgb(.91,.88,.92)});page.drawText('Zoom PDF vector', {x:40,y:520,font});
const pdfBase64=Buffer.from(await pdf.save()).toString('base64');
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}}
    export class Scope {register(){}}
    export class Notice {constructor(s){throw Error(s)}}
    export class Plugin{} export class Modal{} export class PluginSettingTab{} export class Setting{}
    export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {PenbookView} from './src/view'; import {newPage,stroke} from './src/model';
 import {zoomArea,zoomProjection} from './src/writing-zoom'; import {projectPoint} from './src/pen-input';
 import {DEFAULTS} from './src/main';
 const close=(a,b,tol=.01)=>Math.abs(a-b)<=tol,check=(ok,msg)=>{if(!ok)throw Error(msg);};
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
   const bounds={left:10,top:16,width:401,height:141},a=zoomArea(187,325,bounds.width,bounds.height,700,820,3);
   const rect=zoomProjection(a,bounds,700,820);
   check(close(projectPoint({clientX:10,clientY:16,pressure:.2},rect,700,820,1)[0],a.x),'origin map');
   check(close(projectPoint({clientX:411,clientY:157,pressure:.2},rect,700,820,1)[1],a.y+a.h),'corner map');
   const clamp=zoomArea(999,999,500,300,90,90,1.5);check(close(clamp.x+clamp.w,90)&&close(clamp.y+clamp.h,90),'edge clamp');
   const content=el('div');document.body.append(content);
   const view=new PenbookView({app:{scope:{},workspace:{}},contentEl:content},{settings:{...DEFAULTS,inkProfiles:{fountain:{autoShape:false}}}});
   view.valid=true;view.layout='single';view.root=content.createDiv('pb-root');view.root.style.cssText='width:680px;height:560px';
   view.contextRow=view.root.createDiv('pb-context-row');view.contextWrap=view.contextRow.createDiv('pb-context-wrap');view.contextEl=view.contextWrap.createDiv('pb-toolbar');
   view.stage=view.root.createDiv('pb-stage');view.pagesEl=view.stage.createDiv('pb-pages');
   view.drawSidebar=()=>{};view.drawFooter=()=>{};view.updateSelectionBar=()=>{};view.updateHistory=()=>{};
   const p=view.book.pages[0];Object.assign(p,{width:500,height:640,paper:'blank',color:'#f0f0f0',background:{resource:'pdf',page:0}});
   view.book.resources.pdf={name:'fixture.pdf',type:'pdf',mime:'application/pdf',data:'${pdfBase64}'};
   p.items.push(stroke([[24,38,.4],[130,48,.6]],'#a23c30',5,'fountain'));
   const second=newPage();view.book.pages.push(second);
   view.drawPages();await wait(()=>!!view.surfaces[0]?.pdfSvg.querySelector('path[data-pb-glyph]'),'actual PDF vector background');
   view.drawContext();const entry=view.contextEl.querySelector('[aria-label="放大书写"]');check(!!entry,'entry exists in the pen toolbar');entry.click();await tick();
   const pane=view.root.querySelector('.pb-zoom-pane'),panel=view.root.querySelector('.pb-zoom-panel');
   const vector=pane.querySelector('.pb-zoom-vector'),uses=Array.from(vector.querySelectorAll('use'));
   check(uses.length===2,'both referenced surfaces');for(const u of uses){const source=document.querySelector(u.getAttribute('href'));check(source?.isConnected&&!source.classList.contains('pb-vector-hidden'),'references the existing attached vector layers');}
   check(uses[0].getBBox().width>=499&&uses[1].getBBox().width>70&&uses[0].getScreenCTM().a>view.surfaces[0].pdfSvg.getScreenCTM().a*2,'actual magnified PDF and ink geometry');
   check(!pane.querySelector('path')&&pane.querySelector('.pb-zoom-raster').width===1,'no duplicate vector path tree or raster page buffer');
   const getArea=()=>vector.getAttribute('viewBox').split(' ').map(Number);
   const [x0,y0,w0,h0]=getArea(),r=vector.getBoundingClientRect();
   const x=r.left+r.width*.33,y=r.top+r.height*.48;
   const main=view.surfaces[0].ui;let leaked=0;
   main.addEventListener('pointerdown',()=>leaked++);
   pointer(pane,'pointerdown',11,x,y,.31);pointer(pane,'pointermove',11,x+32,y+16,.71);await tick();
   check(p.items.length===1&&pane.querySelector('.pb-zoom-preview').width>1,'magnified live preview must not commit a second stroke');
   pointer(pane,'pointerup',11,x+36,y+18,0);await tick();
   check(p.items.length===2&&view.undoStack.length===1&&leaked===0,'one commit and one history action; no underlying event');
   const saved=p.items.at(-1),first=saved.points[0],last=saved.points.at(-1);
   check(close(saved.x+first[0],x0+w0*.33,1)&&close(saved.y+first[1],y0+h0*.48,1),'retained original page coordinates');
   check(close(first[2],.31)&&close(last[2],.71),'retained pressure and last nonzero release');
   pointer(pane,'pointerdown',12,x,y,.5);pointer(pane,'pointermove',12,x+8,y+8,.5);pointer(pane,'pointercancel',12,x+8,y+8,0);await tick();
   check(view.gesture===undefined&&p.items.length===2&&pane.isConnected,'cancel leaves old ink and zoom open');
   panel.querySelector('[aria-label="向右移动书写区域"]').click();const afterPan=getArea();
   check(afterPan[0]>x0&&view.zoom===.8,'pan independent of page zoom');
   panel.querySelector('[aria-label="放大书写区域"]').click();check(getArea()[2]<afterPan[2],'independent magnification');
   const f=vector.getBoundingClientRect();pointer(pane,'pointerdown',13,f.left+30,f.top+24,.5,'touch');pointer(pane,'pointermove',13,f.left+5,f.top+12,.5,'touch');pointer(pane,'pointerup',13,f.left+5,f.top+12,0,'touch');
   check(p.items.length===2,'finger panning does not create strokes');
   const start=getArea(),b=vector.getBoundingClientRect();
   pointer(pane,'pointerdown',14,b.left+b.width*.81,b.top+b.height*.51,.5);
   pointer(pane,'pointermove',14,b.left+b.width*.94,b.top+b.height*.51,.5);
   pointer(pane,'pointerup',14,b.left+b.width*.96,b.top+b.height*.51,0);
   await tick();
   check(p.items.length===3&&(getArea()[0]>start[0]||getArea()[1]>start[1])&&view.page===p,'edge continuation pans only on the same page');
   panel.querySelector('[aria-label="切换书写到右边缘时自动前移"]').click();
   check(panel.querySelector('[aria-label="切换书写到右边缘时自动前移"]').getAttribute('aria-pressed')==='false','continuation can be disabled');
   // Page change closes the lens, so late events cannot reach the next page.
   view.layout='continuous';view.drawPages();view.goTo(1,'instant');check(!view.root.querySelector('.pb-zoom-panel')&&second.items.length===0,'page change cannot commit into the wrong page');
   view.releaseSurfaces();await view.pdfs.clear();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-zoom-'));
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
  console.log('PASS Mac headless Chromium: real view, single vector/PDF display source, original-page coordinates, pressure, one undo action, cancel, pan/zoom, automatic line continuation, and page guard.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
