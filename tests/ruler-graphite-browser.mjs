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
if(!browser){console.log('Skip ruler graphite browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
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
 import {PenbookView} from './src/view'; import {DEFAULT_INK,parseBook} from './src/model'; import {rulerGeometry,RULER_DEPTH} from './src/ruler';
 import PenbookPlugin from './src/main';
 import {rectangularHighlighterRings} from './src/rectangle-highlighter';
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
   const host=el('div');host.style.cssText='width:790px;height:700px';document.body.append(host);
   const file={path:'Synthetic graphite.penbook',extension:'penbook',basename:'Synthetic graphite',stat:{size:104}};
   const app={scope:{},workspace:{on:()=>{},getActiveViewOfType:()=>v},vault:{on:()=>{},
     readBinary:async()=>new TextEncoder().encode(raw).buffer,read:async()=>raw,getFileByPath:()=>file,
     process:async(f,write)=>{check(f===file,'fixture-only write');raw=write(raw);return raw;}
   }};
   const defaults={...DEFAULT_INK,sensitivity:81,autoShape:true,straight:true,style:'solid'};
   const plugin=new PenbookPlugin(app,{value:{inkProfiles:{pencil:defaults}},writes:0});await plugin.onload();
   const v=new PenbookView({app,contentEl:host},plugin);v.drawSidebar=()=>{};v.file=file;v.layout='single';
   Object.assign(v.book.pages[0],{width:690,height:655,paper:'blank'});
   let raw=JSON.stringify(v.book);await v.onLoadFile(file);check(v.valid,'synthetic V1 file opened');
   await wait(()=>v.surfaces[0]?.visible,'real page draws');
   const page=v.page,surface=()=>v.surfaces[0],query=name=>v.root.querySelector('[aria-label="'+name+'"]');
   const badge=()=>v.root.querySelector('.pb-ruler-gesture-length,.pb-zoom-ruler-length');
   let shown;const paintUI=v.paintUI.bind(v);
   v.paintUI=(s,o,...rest)=>{if(o?.kind==='stroke')shown=o;paintUI(s,o,...rest);};
   const logical=(g,a,n)=>[g.a[0]+g.ux*a+g.nx*n,g.a[1]+g.uy*a+g.ny*n];
   const project=(logicalPoint,pane)=>{
     if(!pane){const b=surface().sheet.getBoundingClientRect();return[b.left+logicalPoint[0]*b.width/page.width,b.top+logicalPoint[1]*b.height/page.height];}
     const area=pane.querySelector('.pb-zoom-vector'),b=area.getBoundingClientRect(),q=area.getAttribute('viewBox').split(' ').map(Number);
     return[b.left+(logicalPoint[0]-q[0])*b.width/q[2],b.top+(logicalPoint[1]-q[1])*b.height/q[3]];
   };
   const point=(o,x,y)=>[o.x+x,o.y+y];
   const pigments=o=>v.renderer.graphite(o).texture.paths.map(path=>[...path.matchAll(/[ML]([-+.e\\d]+),([-+.e\\d]+)/g)].map(m=>point(o,Number(m[1]),Number(m[2]))));
   const prefix=(prev,next,msg)=>prev.forEach((band,i)=>{
     const drift=Math.max(0,...band.map(([x,y],j)=>next[i][j]?Math.hypot(next[i][j][0]-x,next[i][j][1]-y):Infinity));
     check(drift<.000001,msg+' at particle prefix in density band '+i+': '+drift);
   });
   const start=o=>point(o,o.points[0][0],o.points[0][1]);
   const compareStart=(original,o)=>check(start(o).every((n,i)=>Math.abs(n-original[i])<1e-9),'same paper touch-down anchor stays put');
   const draw=async(pane,edge,id)=>{
     const g=rulerGeometry(v.rulerPage.guide),along=g.length*.47,normal=edge==='top'?-2.5:RULER_DEPTH+2,outside=edge==='top'?-1:1;
     const at=(a,n)=>project(logical(g,a,n),pane),canvas=pane??surface().ui;
     const step=(method,a,n,p)=>pointer(canvas,method,id,...at(a,n),p);
     v.pen='pencil';v.width=7;v.color='#293746';shown=undefined;
     const old=page.items.length,undo=v.undoStack.length;
     const [screenX,screenY]=at(along,normal),hit=document.elementFromPoint(screenX,screenY);
     if(pane)check(hit===pane,'adjacent lens paper receives pen rather than ruler: '+[screenX,screenY,hit?.className]);
     else check(hit===canvas,'adjacent main paper receives pen rather than ruler: '+[screenX,screenY,hit?.className]);
     step('pointerdown',along,normal,.09);
     // Same-point high pressure must not add material or move the first grain.
     // Our isolated base uses pointermove for first preview; parent also paints on down.
     step('pointermove',along,normal,.95);await wait(()=>shown,'first visible neutral deposit');
     const dry=pigments(shown),origin=start(shown);
     const beforeGeometry=JSON.stringify(shown.points);
     step('pointermove',along,normal,.20);await tick();
     check(JSON.stringify(shown.points)===beforeGeometry,'pressure-only packet cannot alter previous geometry');
     check(JSON.stringify(pigments(shown))===JSON.stringify(dry),'pressure-only packet cannot lay new graphite');
     step('pointermove',along+16,normal+outside*6,.45);await tick();
     const first=pigments(shown);prefix(dry,first,'extension adds but never moves dry grains');compareStart(origin,shown);
     step('pointermove',along+34,normal+outside*8,.92);await tick();
     const second=pigments(shown);prefix(first,second,'forward adds but never stretches');compareStart(origin,shown);
     const length=badge()?.textContent;
     check(length?.includes('34.0'),'visible span readout persists along pencil edge '+length);
     // If preferences move mid-gesture, splay must still belong to the initially latched tip.
     v.width=15;v.color='#bd0000';
     step('pointermove',along+18,normal+outside*3,.33);await tick();
     const turn=pigments(shown);prefix(second,turn,'new reverse traversal adds, never repacks pigment');compareStart(origin,shown);
     check(shown.width===7&&shown.color==='#293746'&&shown.points.every(p=>p[2]===.5),'tip width/color and uniform pressure were latched');
     check(badge()?.textContent===length,'folding within existing span leaves measurement unchanged');
     step('pointermove',along-16,normal+outside*9,.83);await tick();
     const backwards=pigments(shown);prefix(turn,backwards,'reverse past touch-down changes bounds without moving old particles');
     compareStart(origin,shown);check(badge()?.textContent.includes('50.0'),'updated visible span includes newly covered paper');
     await new Promise(ok=>setTimeout(ok,410));check(!v.gesture.snapped&&!v.gesture.holdShape,'ruler ignores Auto Shape even after dwell');
     step('pointerup',along-23,normal+outside*8,0);await tick();
     const item=page.items.at(-1);
     check(page.items.length===old+1&&v.undoStack.length===undo+1&&item.pencilDeposit&&item.width===7&&item.pen==='pencil'&&item.color==='#293746','single real stroke and Undo entry replaces preview');
     const final=pigments(item);prefix(backwards,final,'release only adds final passage');compareStart(origin,item);
     check(item.points.every(p=>p[2]===.5)&&!('ruler' in item)&&!('pencil' in item),'only neutral points and existing graphite tag persist');
     const signed=final.flat().map(([x,y])=>((x-g.a[0])*g.nx+(y-g.a[1])*g.ny-(edge==='top'?0:RULER_DEPTH))*outside);
     const near=Math.min(...signed);
     check(near>=-.012&&near<1.35,'visible grain tracks ruler without moving or painting under: '+near);
     check(!badge(),'length badge clears after commit');return{item,near};
   };
   query('显示或隐藏标尺').click();const angle=query('标尺角度（度）');angle.value='21';angle.dispatchEvent(new Event('change',{bubbles:true}));
   const main=await draw(undefined,'top',71);
   const g=rulerGeometry(v.rulerPage.guide),[hx,hy]=project(logical(g,g.length*.47,RULER_DEPTH+2));
   pointer(surface().ui,'pointermove',74,hx,hy,.5,'mouse');query('放大书写').click();await tick();
   const lens=await draw(v.root.querySelector('.pb-zoom-pane'),'bottom',72);
   query('关闭放大书写').click();
   const gfx=ids=>ids.map(o=>pigments(o));
   const before=gfx([main.item,lens.item]);await v.savePendingEdits();
   check(parseBook(raw).pages[0].items.length===2,'real fixture persisted without capture tail');
   await v.onLoadFile(file);check(v.valid&&v.page.items.length===2,'reopened original synthetic file');
   check(JSON.stringify(gfx(v.page.items))===JSON.stringify(before),'reopening preserves original grains, directions and fixed ruler alignment');
   v.pen='pencil';v.width=7;v.color='#293746';v.plugin.settings.inkProfiles.pencil.straight=false;
   const ordinary=s=>[s.left+s.width*.43,s.top+s.height*.66],rect=surface().sheet.getBoundingClientRect(),[x,y]=ordinary(rect),old=v.page.items.length;
   pointer(surface().ui,'pointerdown',81,x,y,.25);pointer(surface().ui,'pointermove',81,x+27,y-14,.78);pointer(surface().ui,'pointerup',81,x+33,y-21,0);await tick();
   const free=v.page.items.at(-1);
   check(v.page.items.length===old+1&&free.pencilDeposit&&new Set(free.points.map(p=>p[2])).size>1,'ordinary free pencil still keeps original pressure behavior');
   query('荧光笔').click();await wait(()=>v.pen==='highlighter','real highlighter selected');query('笔宽 4.76 mm').click();
   await wait(()=>v.width===18,'wide highlighter preset selected');
   if(!v.rulerShown)query('显示或隐藏标尺').click();
   const markerRuler=rulerGeometry(v.rulerPage.guide),mid=markerRuler.length*.45;
   const markerStep=(type,a,n,pressure)=>pointer(surface().ui,type,88,...project(logical(markerRuler,a,n)),pressure);
   markerStep('pointerdown',mid,-4,.18);markerStep('pointermove',mid+58,-2,.84);await tick();
   const live=v.gesture.penPreview;
   check(v.gesture.ruler&&live.rectHighlighter&&live.width===18&&live.opacity===.3,'wide highlighter uses ruler with same preview width and opacity');
   markerStep('pointerup',mid+58,-2,0);await tick();
   const high=v.page.items.at(-1),highRings=rectangularHighlighterRings(high);
   const exterior=highRings.flat().map(([x,y])=>-((x+high.x-markerRuler.a[0])*markerRuler.nx+(y+high.y-markerRuler.a[1])*markerRuler.ny));
   check(high.width===18&&JSON.stringify(high.points)===JSON.stringify(live.points)&&Math.abs(Math.min(...exterior))<1e-6&&Math.abs(Math.max(...exterior)-18)<1e-6,'wide stroke lies flush outside ruler and matches measured width after lift');
   await v.onClose();
   return[Math.round(main.near*1000)/1000,Math.round(lens.near*1000)/1000];
 };
 run().then(values=>fetch('/result',{method:'POST',body:'pass '+JSON.stringify(values)}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-ruler-graphite-'));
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
  const proc=spawn(browser,['--headless','--window-size=1000,900','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{const result=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]);assert.match(result,/^pass /,result);console.log(result);}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS real main+writing lens ruled pencil fixed deposits, folding and release, stable edge, badge, reload and unchanged free pencil.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
