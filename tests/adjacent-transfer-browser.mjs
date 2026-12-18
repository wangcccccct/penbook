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
    export class Plugin {
      constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage.value);}
      async saveData(value){this.storage.value=structuredClone(value);this.storage.writes++;}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(){} registerEvent(){}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(){}
    }
    export class Modal{} export class PluginSettingTab{} export class SecretComponent{} export class Setting{}
    export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:true,isAndroidApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {DEFAULTS} from './src/main';
 import {Platform} from 'obsidian';

 import {PenbookView} from './src/view'; import {DEFAULT_INK,newPage,stroke,item,clone} from './src/model';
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

 const pointer=(el,type,id,x,y,pressure=.5,kind='pen',ts=1000)=>{
   const e=new PointerEvent(type,{pointerId:id,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerType:kind,bubbles:true,cancelable:true,pressure});
   Object.defineProperty(e,'timeStamp',{value:ts});
   el.dispatchEvent(e);
 };

 const run=async()=>{
   const content=el('div');document.body.append(content);
   const app={scope:{},workspace:{},vault:{}};
   const v=new PenbookView({app,contentEl:content},{settings:{...DEFAULTS}});
   v.valid=true;v.tool='lasso';v.zoom=.9;v.root=content.createDiv('pb-root');v.root.style.cssText='width:850px;height:565px';
   v.contextRow=v.root.createDiv('pb-context-row');v.contextWrap=v.contextRow.createDiv('pb-context-wrap');v.contextEl=v.contextWrap.createDiv('pb-toolbar');
   v.stage=v.root.createDiv('pb-stage');v.pagesEl=v.stage.createDiv('pb-pages');
   v.drawSidebar=()=>{};v.drawFooter=()=>{};v.updateSelectionBar=()=>{};v.updateHistory=()=>{};v.render=()=>v.drawPages();
   const first=v.book.pages[0],second=newPage('blank'),third=newPage('blank');
   Object.assign(first,{width:370,height:225,paper:'blank'});
   Object.assign(second,{width:300,height:195,paper:'blank',background:{resource:'pdf',page:0},backgroundRotation:90,backgroundCrop:{x:.1,y:.16,w:.76,h:.7}});
   Object.assign(third,{width:330,height:400,paper:'blank'});
   v.book.pages.push(second,third);
   v.book.resources.pdf={name:'fixture.pdf',type:'pdf',mime:'application/pdf',data:'${pdfBase64}'};
   const base={...item('shape',52,62,72,35,'#115533'),id:'m',shape:'arrow',rotation:22,points:[[7,9,.5],[64,28,.5]],shapeMirror:1,group:'group-a'};
   const group={...item('text',105,52,58,23,'#091119'),id:'g',text:'随组移动',group:'group-a'};
   const still={...item('shape',25,125,55,20,'#331f43'),id:'remain',shape:'rectangle'};
   const other={...item('shape',104,133,33,26,'#242433'),id:'other',shape:'ellipse'};
   const fresh=async(place='spread')=>{
     v.layout=place;v.tool='lasso';v.index=0;v.undoStack=[];v.redoStack=[];
     for(const [i,p] of v.book.pages.entries())p.items=clone(i===0?[base,group,still]:i===1?[other]:[]);
     v.stage.scrollTop=0;v.stage.scrollLeft=0;v.selection=new Set(['m','g']);v.drawPages();
     await wait(()=>v.surfaces[0]?.backgroundReady&&v.surfaces[1]?.backgroundReady,'both page surfaces ready');
     v.repaint();await tick();
   };
   const point=(surface,x,y)=>{const b=surface.sheet.getBoundingClientRect();return [b.left+x*b.width/surface.page.width,b.top+y*b.height/surface.page.height];};
   const press=(id,kind='mouse')=>{const s=v.surfaces[0],pos=point(s,91,73);
     pointer(s.ui,'pointerdown',id,...pos,.5,kind,1000);
     check(v.gesture?.mode==='move'&&!!v.gesture.pageDrag,'source should be active lasso move');return s;};
   const event=(s,id,type,xy,kind='mouse')=>pointer(s.ui,type,id,...xy,type==='pointerup'?0:.5,kind,type==='pointermove'?1400:1450);
   await fresh();
   let s=press(101),target=v.surfaces[1],landing=point(target,140,84);
   event(s,101,'pointermove',point(s,131,95));
   check(v.book.pages[0].items[0].x>base.x,'same-page live preview preserved');await tick();
   event(s,101,'pointermove',landing);
   check(target.sheet.hasClass('pb-page-drop-target')&&v.book.pages[1].items.length===1&&v.book.pages[0].items[0].x===base.x&&v.undoStack.length===0,
     'actual captured pointer highlights second page, restores local preview and does not commit yet');
   event(s,101,'pointerup',landing);await tick();
   let sourcePage=v.book.pages[0],targetPage=v.book.pages[1];
   const arrived=targetPage.items.at(-2),partner=targetPage.items.at(-1);
   check(sourcePage.items.map(o=>o.id).join(',')==='remain'&&targetPage.items.map(o=>o.id).join(',')==='other,m,g','one move, no duplicate, existing objects unchanged');
   check(arrived.shapeMirror===1&&arrived.rotation===base.rotation&&JSON.stringify(arrived.points)===JSON.stringify(base.points)&&close(partner.x-arrived.x,group.x-base.x,.001)&&close(arrived.x,base.x+49,.1),
     'unequal page width and rotated/cropped page land in page coords with retained transforms '+JSON.stringify({arrived,partner,base}));
   check(v.index===1&&v.selection.has('m')&&v.selection.has('g')&&!target.sheet.hasClass('pb-page-drop-target')&&v.undoStack.length===1,'active target, selected group and one undo');
   check(targetPage.backgroundRotation===90&&targetPage.backgroundCrop.y===.16,'background metadata unchanged');
   await v.undo();await tick();
   check(v.book.pages[0].items.map(o=>o.id).join(',')==='m,g,remain'&&v.book.pages[0].items[0].x===base.x&&v.book.pages[1].items.length===1,'actual single undo restores source and destination');
   await v.redo();await tick();
   check(v.book.pages[0].items.length===1&&v.book.pages[1].items.length===3,'actual redo repeats grouped move');
   await fresh();s=press(102,'pen');target=v.surfaces[1];landing=point(target,145,82);
   event(s,102,'pointermove',landing,'pen');check(target.sheet.hasClass('pb-page-drop-target'),'pen highlight');
   event(s,102,'pointercancel',landing,'pen');await tick();
   check(!target.sheet.hasClass('pb-page-drop-target')&&v.index===0&&v.undoStack.length===0&&v.book.pages[0].items[0].x===base.x,'pen cancellation untouched');
   await fresh();s=press(103);target=v.surfaces[1];landing=point(target,140,81);
   event(s,103,'pointermove',landing);target.page.locked=true;
   event(s,103,'pointerup',landing);
   check(v.book.pages[0].items[0].x===base.x&&v.book.pages[1].items.length===1&&v.undoStack.length===0&&!target.sheet.hasClass('pb-page-drop-target'),'destination changed lock, invalid release cancels before any mutation');
   target.page.locked=false;
   await fresh();s=press(104);target=v.surfaces[1];landing=point(target,140,81);
   event(s,104,'pointermove',point(s,150,95));event(s,104,'pointerup',[-30,-30]);await tick();
   check(v.book.pages[0].items[0].x===base.x&&v.undoStack.length===0,'page-outside release restores already-rendered local preview');
   await fresh();v.book.pages[0].items[1].pdfAnnotationId='R42';s=press(105);target=v.surfaces[1];landing=point(target,140,81);
   event(s,105,'pointermove',landing);check(!target.sheet.hasClass('pb-page-drop-target'),'PDF article blocks entire group');
   event(s,105,'pointerup',landing);check(v.book.pages[0].items.length===3&&v.book.pages[1].items.length===1,'protected annotation and its group stay');
   await fresh();s=press(106);target=v.surfaces[1];landing=point(target,140,81);
   event(s,106,'pointermove',landing);content.addEventListener('keydown',e=>v.key(e));
   s.ui.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await tick();event(s,106,'pointerup',landing);
   check(v.book.pages[0].items.length===3&&!v.gesture&&v.undoStack.length===0&&!target.sheet.hasClass('pb-page-drop-target'),'Escape after hover never commits stale release');
   await fresh();s=press(110);target=v.surfaces[1];landing=point(target,140,81);
   event(s,110,'pointermove',landing);event(s,110,'lostpointercapture',landing);await tick();event(s,110,'pointerup',landing);
   check(v.book.pages[0].items.length===3&&!v.gesture&&v.undoStack.length===0&&!target.sheet.hasClass('pb-page-drop-target'),'lost capture retires highlighted drop');
   await fresh();s=press(111);target=v.surfaces[1];landing=point(target,140,81);
   event(s,111,'pointermove',landing);check(target.sheet.hasClass('pb-page-drop-target'),'visible page initially highlighted');
   const blocker=el('div');blocker.style.cssText='position:fixed;left:'+(landing[0]-10)+'px;top:'+(landing[1]-10)+'px;width:28px;height:28px;z-index:1000;background:red';document.body.append(blocker);
   event(s,111,'pointermove',landing);check(!target.sheet.hasClass('pb-page-drop-target'),'overlaid UI blocks a hidden drop point');
   event(s,111,'pointerup',landing);blocker.remove();
   check(v.book.pages[0].items.length===3&&v.undoStack.length===0,'occluded target never moves items');
   await fresh();s=press(112);target=v.surfaces[1];landing=point(target,140,81);
   event(s,112,'pointermove',landing);v.goTo(1,'instant');await tick();event(s,112,'pointerup',landing);
   check(v.book.pages[0].items.length===3&&!v.gesture&&v.undoStack.length===0&&!target.sheet.hasClass('pb-page-drop-target'),'navigation while holding cancels');
   await fresh();s=press(107);target=v.surfaces[1];landing=point(target,140,81);
   event(s,107,'pointermove',landing);v.setTool('pen');await tick();event(s,107,'pointerup',landing);
   check(v.book.pages[0].items.length===3&&v.undoStack.length===0&&!target.sheet.hasClass('pb-page-drop-target'),'tool switch while holding cancels');
   await fresh('continuous');s=press(108,'pen');target=v.surfaces[1];landing=point(target,160,61);
   event(s,108,'pointermove',landing,'pen');check(target.sheet.hasClass('pb-page-drop-target'),'true clipped continuous target is selectable with pen');
   const far=v.surfaces[2],farLanding=point(far,60,50);
   event(s,108,'pointermove',farLanding,'pen');check(!target.sheet.hasClass('pb-page-drop-target')&&!far.sheet.hasClass('pb-page-drop-target'),'nonadjacent page never accepted');
   event(s,108,'pointerup',landing,'pen');
   check(v.book.pages[1].items.length===3&&v.book.pages[2].items.length===0&&v.undoStack.length===1,'continuous real release routing and no offscreen commit');
   v.zoom=1.08;v.plugin.settings.scrollDirection='horizontal';
   await fresh('continuous');s=press(113);target=v.surfaces[1];landing=point(target,117,72);
   event(s,113,'pointermove',landing);check(target.sheet.hasClass('pb-page-drop-target'),'zoomed horizontal continuous target is visible');
   event(s,113,'pointerup',landing);await tick();
   const movedHere=v.book.pages[1].items.find(o=>o.id==='m');
   check(movedHere&&v.index===1&&close(movedHere.x,base.x+26,.1),'horizontal at independent zoom preserves logical offset');
   v.drawContext();v.selectionBar.querySelector('[aria-label="更多对象操作"]').click();const oldDialog=document.querySelector('.pb-selection-more [aria-label="移动或复制选区到其他页"]');
   check(oldDialog,'original keyboard-accessible move/copy dialog stays available');document.querySelector('.pb-popover:not([inert]) [aria-label="关闭"]').click();
   const reverseStart=point(target,movedHere.x+39,movedHere.y+11);
   pointer(target.ui,'pointerdown',114,...reverseStart,.5,'mouse',2200);
   check(v.gesture?.pageDrag&&v.gesture.mode==='move','reverse drag on newly moved selection');
   const reverseLanding=point(v.surfaces[0],80,75);
   event(target,114,'pointermove',reverseLanding);
   check(v.surfaces[0].sheet.hasClass('pb-page-drop-target'),'reverse direction highlights original sheet');
   event(target,114,'pointerup',reverseLanding);await tick();
   check(v.index===0&&v.book.pages[0].items.some(o=>o.id==='m')&&!v.book.pages[1].items.some(o=>o.id==='m'),'reverse keeps ownership zero duplicates');
   v.plugin.settings.scrollDirection='vertical';v.zoom=.9;
   await fresh();s=press(109);event(s,109,'pointermove',point(s,101,80));event(s,109,'pointerup',point(s,131,95));await tick();
   check(v.book.pages[0].items.length===3&&close(v.book.pages[0].items[0].x,base.x+40,.1)&&v.undoStack.length===1,'ordinary same-page move preserved and uses final pointer sample');
   v.releaseSurfaces();await v.pdfs.clear();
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
  console.log('PASS adjacent page drag: actual clipped spread/continuous hit under capture, mouse/pen, lock/native/occlusion/cancel, history and page coordinates.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
