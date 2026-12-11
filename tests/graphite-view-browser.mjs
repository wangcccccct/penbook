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
if(!browser){console.log('Skip graphite view browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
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
 import {DEFAULT_INK,parseBook} from './src/model';
 import {PenbookView} from './src/view';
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
   content.style.cssText='width:690px;height:500px';document.body.append(content);
   const plugin=new PenbookPlugin(app,{value:{},writes:0});await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);view.drawSidebar=()=>{};view.valid=true;
   const p=view.book.pages[0];Object.assign(p,{width:560,height:430,paper:'blank'});view.render();
   const fixed=label=>view.root.querySelector('[aria-label="'+label+'"]'),pencil=fixed('标准型铅笔');
   check(pencil,'real toolbar pencil exists');pencil.click();await wait(()=>view.pen==='pencil','toolbar actually activates pencil');
   const s=view.surfaces[0];await wait(()=>s.visible&&s.ui.width>1,'editable surface available');view.width=6;
   const spot=(x,y)=>{const b=s.sheet.getBoundingClientRect();return [b.left+x*b.width/p.width,b.top+y*b.height/p.height];};
   const sample=y=>{const sx=s.ui.width/p.width,sy=s.ui.height/p.height;const data=s.ui.getContext('2d').getImageData(Math.floor(65*sx),Math.floor((y-4)*sy),Math.ceil(121*sx),Math.ceil(8*sy)).data;
     return data.filter((v,i)=>i%4===3&&v>10);};
   const measure=async(y,force,id,expected)=>{
     pointer(s.ui,'pointerdown',id,...spot(60,y),force);
     for(let x=63;x<210;x+=3)pointer(s.ui,'pointermove',id,...spot(x,y),force);
     await tick();const alpha=sample(y);
     check(alpha.length>10&&p.items.length===expected,'real live canvas contains provisional grains with no commit yet');
     pointer(s.ui,'pointerup',id,...spot(210,y),0);await tick();
     check(p.items.length===expected+1&&p.items[expected].pen==='pencil','pointerup commits the same pencil brush');
     check(p.items[expected].points.some(q=>Math.abs(q[2]-force)<.05),'retained true pressure');
     return alpha.reduce((a,b)=>a+b,0);
   };
   const light=await measure(90,.13,44,0),heavy=await measure(130,.92,45,1);
   check(heavy>light*1.7,'true live pointer pressure, not opacity alone');
   await wait(()=>view.root.querySelectorAll('.pb-vector-ink path[fill-opacity], svg path[fill-opacity]').length>=4,'committed graphite is vector DOM');
   check(sample(130).length===0,'preview cleared after commit');
   const before=JSON.stringify(p.items);view.repaint();await tick();
   check(JSON.stringify(p.items)===before,'repaint does not mutate stored graphite');
   // Compare old pixels as the pen draws away from an already laid footprint,
   // including rebasing the item's bounding box on a reverse turn.
   const capture=(x,y,w,h)=>{
     const sx=s.ui.width/p.width,sy=s.ui.height/p.height,
       c=s.ui.getContext('2d').getImageData(Math.floor(x*sx),Math.floor(y*sy),Math.ceil(w*sx),Math.ceil(h*sy)).data;
     return c.filter((v,i)=>i%4===3);
   };
   const stats=(a,b)=>({different:a.filter((v,i)=>Math.abs(v-b[i])>3).length,ink:a.filter(v=>v>10).length,
     delta:a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)});
   const trace=[[190,215,.66],[196,215,.67],[212,215,.7],[241,215,.7],[267,215,.8],[302,215,.9],
     [325,215,.35],[325,230,.9],[325,266,.2],[325,312,.55],[299,312,.7],[241,312,.65],[170,312,.79],[143,312,.75],[143,280,.79],[143,240,.6]];
   const id=77,frames=[],sampleDown=()=>capture(185,209,9,12),sampleFirst=()=>capture(192,209,74,12);
   pointer(s.ui,'pointerdown',id,...spot(...trace[0]),trace[0][2]);await tick();
   const down=sampleDown();
   let first;
   for(const [idx,[x,y,force]] of trace.entries()){
     if(!idx)continue;
     pointer(s.ui,'pointermove',id,...spot(x,y),force);await tick();
     const inkNow=sampleFirst();
     if(idx===5)first=inkNow;
     const pointOrder=view.gesture.points;
     check(pointOrder.length===idx+1&&pointOrder.every(([px,py],i)=>close(px,trace[i][0],.8)&&close(py,trace[i][1],.8)),'raw samples preserve down-to-current order at frame '+idx+' '+JSON.stringify({pointOrder,trace,ui:s.ui.getBoundingClientRect().toJSON(),sheet:s.sheet.getBoundingClientRect().toJSON()}));
     if(first)frames.push({idx,...stats(first,inkNow)});
   }
   const beforeRelease=sampleFirst();
   pointer(s.ui,'pointerup',id,...spot(...trace.at(-1)),0);await tick();
   const drawn=p.items.at(-1);
   check(drawn.pen==='pencil'&&drawn.pencilDeposit===true&&drawn.points.length===trace.length&&drawn.points.every(([px,py],i)=>close(px+drawn.x,trace[i][0],.8)&&close(py+drawn.y,trace[i][1],.8)),'full pencil point order committed');
   const scene=async()=>{
     const svg=view.root.querySelector('.pb-vector-ink'), blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'});
     const url=URL.createObjectURL(blob);
     try{const im=new Image();im.src=url;await im.decode();
       const c=el('canvas');c.width=Math.round(p.width*2);c.height=Math.round(p.height*2);const ctx=c.getContext('2d');ctx.drawImage(im,0,0,c.width,c.height);
       return ctx.getImageData(0,0,c.width,c.height).data;
     }finally{URL.revokeObjectURL(url);}
   };
   await wait(()=>s.vectorInk.el.querySelectorAll('path[fill-opacity]').length>=7,'completed graphite present as editable SVG');
   const persisted=JSON.stringify(view.book),onPaper=await scene();
   check(onPaper.some((v,i)=>i%4===3&&v>15),'committed SVG paints');
   view.book=JSON.parse(persisted);view.render();await wait(()=>view.root.querySelectorAll('.pb-vector-ink path[fill-opacity]').length>=7,'reopened SVG available');
   const afterReload=await scene();
   check(onPaper.length===afterReload.length&&onPaper.every((v,i)=>v===afterReload[i]),'committed shape/texture do not jump after reopen');
   const observed={down:down.filter(v=>v>10).length,frames, release:stats(first,beforeRelease)};
   check(observed.down>0&&frames.every(frame=>frame.different<=2),'land at down; early pixels must stay still: '+JSON.stringify(observed));
   await view.undo();check(view.page.items.length===2,'normal undo removes just last completed pencil stroke');
   view.pen='pencil';view.penNib=undefined;view.width=6;view.setTool('pen');plugin.settings.inkProfiles.pencil={...DEFAULT_INK,autoShape:true,style:'solid'};
   await tick();const pencilPage=view.page,inkSurface=view.surfaces[0],viewSamples=[],count=pencilPage.items.length;
   const paint=view.renderer.draw.bind(view.renderer);view.renderer.draw=(ctx,o,...rest)=>{if(o.kind==='shape'&&o.pen==='pencil')viewSamples.push(o);return paint(ctx,o,...rest);};
   const draft=JSON.stringify(plugin.settings.inkProfiles.pencil);
   const inkAt=(x,y)=>{const b=inkSurface.sheet.getBoundingClientRect();return [b.left+x*b.width/pencilPage.width,b.top+y*b.height/pencilPage.height];};
   const pen=(type,id,x,y)=>pointer(inkSurface.ui,type,id,...inkAt(x,y),type==='pointerup'?0:.65);
   pen('pointerdown',894,45,204);pen('pointermove',894,84,204);pen('pointermove',894,145,204);
   await wait(()=>view.gesture?.heldShown?.pen==='pencil','real pencil keeps graphite when automatic hold snaps');
   pen('pointermove',894,166,213);await tick();
   const graphiteHeld=view.gesture.heldShown,previewPaths=view.renderer.graphiteShape(graphiteHeld).texture.paths;
   check(viewSamples.includes(graphiteHeld)&&previewPaths.every(p=>p.length>0)&&graphiteHeld.shape==='line'&&graphiteHeld.width>6,'painted preview uses actual graphite curve and resized width');
   const preview=inkSurface.ui.getContext('2d').getImageData(0,Math.floor(inkSurface.ui.height*.44),inkSurface.ui.width,Math.floor(inkSurface.ui.height*.1)).data;
   check(preview.some((v,i)=>i%4===3&&v>25),'preview canvas actually painted graphite');
   pen('pointerup',894,166,213);await tick();
   const committed=pencilPage.items.at(-1);
   check(pencilPage.items.length===count+1&&committed===graphiteHeld&&committed.pen==='pencil'&&committed.kind==='shape'&&view.pen==='pencil'&&view.tool==='pen'&&JSON.stringify(plugin.settings.inkProfiles.pencil)===draft,'one graphite shape commits exact displayed item and leaves tool settings alone');
   await wait(()=>inkSurface.vectorInk.el.lastElementChild?.querySelectorAll('path[fill-opacity]').length===3,'committed shape uses all three actual editable SVG graphite layers');
   const restoredPencil=parseBook(JSON.stringify(view.book)).pages[0].items.at(-1);
   check(JSON.stringify(view.renderer.graphiteShape(restoredPencil).texture.paths)===JSON.stringify(previewPaths),'V1 reopened graphite has the very same pigment path as the last painted preview');
   view.setTool('shape');view.automaticShape=true;
   const curve=Array.from({length:45},(_,i)=>[60+2*i,259+15*Math.sin(i/44*2*Math.PI)]);
   pen('pointerdown',895,...curve[0]);for(const xy of curve.slice(1,-1))pen('pointermove',895,...xy);
   pen('pointerup',895,...curve.at(-1));await tick();
   check(pencilPage.items.at(-1).kind==='shape'&&pencilPage.items.at(-1).pen==='pencil'&&pencilPage.items.at(-1).fittedPath.smooth.length>=3,'dedicated free fit retains pencil and smooth editable geometry');
   view.pen='highlighter';view.penNib=undefined;view.width=8;view.color='#ffe200';
   pen('pointerdown',896,50,340);pen('pointermove',896,155,340);pen('pointerup',896,155,340);await tick();
   const hi=pencilPage.items.at(-1);
   check(hi.kind==='shape'&&hi.pen==='highlighter'&&hi.opacity===.3&&hi.color==='#ffe200','AutoShape retains the highlighted color and transparent compositing metadata');
   const drawnHighlighter=inkSurface.vectorInk.el.lastElementChild;
   check(drawnHighlighter?.getAttribute('style')?.includes('mix-blend-mode:multiply'),'committed highlighted AutoShape keeps the existing SVG multiply mode');
   view.renderer.draw=paint;
   await view.onClose();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-graphite-view-'));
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
  console.log('PASS actual Penbook pencil toolbar, live pressure canvas, 16 anchored reverse-turn preview frames, committed SVG, reopened pixels, undo, and rendered AutoShape pencil/highlighter preservation.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
