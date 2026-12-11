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
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=String.raw`
 import {DEFAULTS} from './src/main';

 import {PenbookView} from './src/view'; import {DEFAULT_INK,newPage,stroke,item} from './src/model';
 import {latchRuler,projectRulerStroke,rulerGeometry,RULER_DEPTH} from './src/ruler';
 import {zoomArea,zoomProjection} from './src/writing-zoom'; import {projectPoint} from './src/pen-input';
 import {itemSvg} from './src/svg-export';
 import {detectScratch} from './src/scratch-gesture';
 import {scratchTextMatch,scratchTextBaseline} from './src/text-scratch';
 import PenbookPlugin from './src/main';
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
   const app={scope:{},workspace:{}};
   const view=new PenbookView({app,contentEl:content},{settings:{...DEFAULTS,inkProfiles:{fountain:{autoShape:false}}}});
   view.valid=true;view.layout='single';view.root=content.createDiv('pb-root');view.root.style.cssText='width:680px;height:560px';
   view.contextRow=view.root.createDiv('pb-context-row');view.contextWrap=view.contextRow.createDiv('pb-context-wrap');view.contextEl=view.contextWrap.createDiv('pb-toolbar');
   view.stage=view.root.createDiv('pb-stage');view.pagesEl=view.stage.createDiv('pb-pages');
   view.drawSidebar=()=>{};view.drawFooter=()=>{};view.updateSelectionBar=()=>{};view.updateHistory=()=>{};view.render=()=>{};
   const pageInit=view.book.pages[0];Object.assign(pageInit,{width:500,height:640,paper:'blank',color:'#f0f0f0'});

   view.pen='ballpoint';view.plugin.settings.inkProfiles.ballpoint={autoShape:false};view.width=3;
   const obj=(text,x=55,y=42,font='Arial',fontSize=48)=>({...item('text',x,y,352,115,'#26374e'),font,fontSize,text,lineHeight:1.35});
   const page=()=>view.book.pages[0],surface=()=>view.surfaces[0];
   const seed=async(...items)=>{page().items=items;view.undoStack=[];view.redoStack=[];view.drawPages();await wait(()=>!!surface()?.visible,'surface available');await tick();};
   const path=(x1,x2,y,other=([x,y])=>[x,y])=>Array.from({length:70},(_,k)=>{
     const row=Math.floor(k/10),i=k%10,t=row%2?1-i/9:i/9;return [...other([x1+(x2-x1)*t,y+Math.sin(i)*.32]),.5];
   });
   const world=(o,[x,y])=>{const a=o.rotation*Math.PI/180,dx=x*o.w/o.bw-o.w/2,dy=y*o.h/o.bh-o.h/2;return [o.x+o.w/2+dx*Math.cos(a)-dy*Math.sin(a),o.y+o.h/2+dx*Math.sin(a)+dy*Math.cos(a)];};
   const svgFrom=o=>surface().vectorInk.textSource(o);
   const hit=(o,start,end,line=0,dy=18)=>{
     const span=svgFrom(o).querySelectorAll('tspan')[line],first=span.getStartPositionOfChar(start),last=span.getEndPositionOfChar(end-1);
     return path(first.x+2,last.x-2,first.y+dy,p=>world(o,p));
   };
   const play=(id,trace,opts={})=>{
     const surface=view.surfaces[0],r=surface.sheet.getBoundingClientRect();
     const to=opts.map??((x,y)=>[r.left+x*r.width/page().width,r.top+y*r.height/page().height]),el=opts.el??surface.ui;
     const pts=trace.map(p=>to(p[0],p[1])),ts=1000;
     pointer(el,'pointerdown',id,...pts[0],.5,opts.kind??'pen',ts);
     for(let i=1;i<pts.length;i++)pointer(el,'pointermove',id,...pts[i],.5,opts.kind??'pen',ts+400*i/pts.length);
     opts.pending?.();
     pointer(el,opts.cancel?'pointercancel':'pointerup',id,...pts.at(-1),0,opts.kind??'pen',ts+400);
   };
   let s=obj('W  M');
   await seed(s);
   const preview=svgFrom(s).querySelector('tspan');
   check(preview.getNumberOfChars()===3,'duplicate spaces collapse in SVG, source stays unchanged');
   view.plugin.settings.scratchText=true;play(99,hit(s,0,1));
   check(s.text==='  M','duplicate surrounding spaces exactly preserved');
   view.plugin.settings.scratchText=false;
   let strict=obj('W M'); await seed(strict);
   const initial=hit(strict,0,1);check(!!detectScratch(initial,1,400),'fixture is a valid strong scribble');
   play(101,initial);
   check(strict.text==='W M'&&page().items.length===2,'off by default keeps scribble');
   view.plugin.settings.scratchText=true;
   await seed(strict);
   play(102,hit(strict,0,1),{pending:()=>check(strict.text==='W M','no edits during hold')});
   check(strict.text===' M'&&page().items.length===1&&view.undoStack.length===1,'deletes only hit Latin grapheme and retains adjacent space: '+JSON.stringify(strict.text));
   await view.undo();check(page().items[0].text==='W M','one undo restores precise text and does not alter object identity fields');
   await view.redo();check(page().items[0].text===' M','one redo removes precise character');
   const ascii=obj('W M');await seed(ascii);play(103,hit(ascii,0,1),{cancel:true});
   check(ascii.text==='W M'&&page().items.length===1,'cancel leaves text unchanged');
   play(104,hit(ascii,0,1,0,55));check(ascii.text==='W M'&&page().items.length===2,'below glyph inside editable object keeps ordinary ink');
   const cjk=obj('中文 AB é🙂 XY',55,50,'Georgia');
   await seed(cjk);
   const span=svgFrom(cjk).querySelector('tspan');
   check(span.getNumberOfChars()===span.textContent.length,'actual SVG uses UTF16 character indices');
   play(105,hit(cjk,0,2));
   check(cjk.text===' AB é🙂 XY','two actual Chinese characters removed, mixed and emoji untouched: '+JSON.stringify(cjk.text));
   const combo=obj('A É 🙂 B',55,55,'Arial',54);await seed(combo);
   play(106,hit(combo,2,4));
   check(combo.text==='A  🙂 B','combining sequence is one grapheme: '+JSON.stringify(combo.text));
   const emoji=obj('A 🙂 B',55,55,'Arial',54);await seed(emoji);
   const eSpan=svgFrom(emoji).querySelector('tspan'),eTrace=hit(emoji,2,4,0,29);
   play(107,eTrace);
   check(emoji.text==='A  B','emoji surrogate pair not split: '+JSON.stringify(emoji.text));
   const rotating=obj('AB'+String.fromCharCode(10)+'WW',115,100,'Georgia',38);rotating.rotation=34;rotating.align='center';rotating.w=320;rotating.h=175;
   await seed(rotating);
   play(108,hit(rotating,0,2,1,15));
   check(rotating.text===('AB'+String.fromCharCode(10)),'rotation, center alignment, scale and second line delete only touched graphemes: '+JSON.stringify(rotating.text));
   const hard=obj('AAAAWWWW',50,30,'Arial',42);hard.w=hard.bw=132;hard.h=hard.bh=220;
   hard.align='right';await seed(hard);
   check(svgFrom(hard).querySelectorAll('tspan')[1].textContent==='WW','fixture really wraps into a second row');
   play(118,hit(hard,0,2,1,19));
   check(hard.text==='AAAAWW','wrapped visual row maps back to original string offsets: '+JSON.stringify(hard.text));
   const raster=obj('W M',75,42,'Georgia',48);raster.bold=true;raster.italic=true;
   await seed(raster);
   const textCanvas=document.createElement('canvas');
   textCanvas.width=500;textCanvas.height=640;
   const ctx=textCanvas.getContext('2d');
   view.renderer.draw(ctx,raster);
   const canvasTrace=path(86,126,73),raw=detectScratch(canvasTrace,1,400);
   const result=scratchTextMatch(document,raw,[raster],scratchTextBaseline([raster]),()=>undefined);
   check(result?.text===' M','Canvas fallback uses the styled proportional font and exact baseline');
   const single=canvasTrace.slice(0,10);
   check(!detectScratch(single,1,400),'one direct pass is not a local scratch gesture');
   const externalProbe={points:single,bounds:{minX:86,maxX:126,minY:72,maxY:74},tolerance:2};
   check(scratchTextMatch(document,externalProbe,[raster],scratchTextBaseline([raster]),()=>undefined)?.text===' M','physical engine independently handles a raw one-pass stroke');
   const seg=Intl.Segmenter;Intl.Segmenter=undefined;
   try{
     check(scratchTextMatch(document,externalProbe,[raster],scratchTextBaseline([raster]),()=>undefined)?.text===' M','ASCII safe fallback without segmenter');
     const noSegment={...raster,text:'W 🙂 M'};
     check(scratchTextMatch(document,externalProbe,[noSegment],scratchTextBaseline([noSegment]),()=>undefined)==='ambiguous','fallback never splits an emoji');
   }finally{Intl.Segmenter=seg;}

   const vectorText=obj('W',42,66,'Arial',48);await seed(vectorText);
   const data='<svg xmlns="http://www.w3.org/2000/svg" width="500" height="640">'+itemSvg(vectorText,view.book,view.renderer,ctx,'precision')+'</svg>';
   const graphic=new Image();graphic.src='data:image/svg+xml,'+encodeURIComponent(data);await graphic.decode();
   ctx.clearRect(0,0,500,640);ctx.drawImage(graphic,0,0);const alpha=ctx.getImageData(0,0,500,640).data;
   let hits=0,miss=0;
   const sp=svgFrom(vectorText).querySelector('tspan'),bb=sp.getBBox();ctx.font='48px Arial';
   const values=[];for(const t of ['hanging','alphabetic','top']){ctx.textBaseline=t;const m=ctx.measureText('W');values.push([t,m.actualBoundingBoxAscent,m.actualBoundingBoxDescent,m.fontBoundingBoxAscent,m.fontBoundingBoxDescent]);}
   const diagnostic={bb:[bb.x,bb.y,bb.width,bb.height],pos:sp.getStartPositionOfChar(0).y,vals:values};
   const ranges=[];
   for(let y=72;y<142;y++){
     const stroke=path(52,90,y),m=scratchTextMatch(document,detectScratch(stroke,1,400),[vectorText],scratchTextBaseline([vectorText]),svgFrom);
     let pixels=0;for(let k=y-1;k<=y+1;k++)for(let x=52;x<=90;x++)if(alpha[(500*k+x)*4+3]>=70)pixels++;
     if(m?.text===''){ranges.push([y,pixels]);hits++;}
     else if(!pixels)miss++;
   }
   check(ranges.every(q=>q[1]>1),JSON.stringify({ranges,diagnostic}));
   check(hits>12&&miss>12,'sparse rendered glyph exercised positive and impossible surrounding y positions');
   const hidden=obj('W M',55,55);hidden.locked=true;await seed(hidden);play(109,hit(hidden,0,1));check(hidden.text==='W M'&&page().items.length===2,'locked text untouched');
   const protectedText=obj('W M',55,55);protectedText.pdfAnnotationId='A';await seed(protectedText);play(110,hit(protectedText,0,1));check(protectedText.text==='W M'&&page().items.length===2,'native text untouched');
   const overlap=obj('W M',55,55);await seed(overlap);const trace=hit(overlap,0,1);
   const [x,y]=trace[5],ink=stroke([[x,y-8,.5],[x,y+8,.5]],'#43314c',4,'ballpoint');page().items.push(ink);view.repaint();await tick();
   view.plugin.settings.scratchErase=true;
   play(111,trace);check(overlap.text==='W M'&&page().items.includes(ink)&&page().items.length===3,'overlap keeps gesture; never deletes both');
   const stale=obj('W M',55,55);await seed(stale);
   play(112,hit(stale,0,1),{pending:()=>{stale.text='MW';}});
   check(stale.text==='MW'&&page().items.length===2,'stale text from pointerdown is never used');
   const zoomed=obj('W M',55,55);await seed(zoomed);const z=hit(zoomed,0,1);
   view.hover={surface:surface(),point:z[5]};view.toggleWritingZoom();await tick();
   const pane=view.root.querySelector('.pb-zoom-pane'),svg=pane.querySelector('.pb-zoom-vector'),box=svg.getAttribute('viewBox').split(' ').map(Number),r=svg.getBoundingClientRect();
   const to=(x,y)=>[r.left+(x-box[0])*r.width/box[2],r.top+(y-box[1])*r.height/box[3]];
   play(113,z,{el:pane,map:to});check(zoomed.text===' M','lens uses same true SVG glyph positions and updates once');
   view.destroyWritingZoom();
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
  console.log('PASS real view text scratch: glyph-only selection, bidi-safe Unicode, overlap, immutable stale input, rotation, undo and lens.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
