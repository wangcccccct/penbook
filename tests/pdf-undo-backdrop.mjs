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
if(!browser){console.log('Skip viewport zoom browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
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
 import {PenbookView} from './src/view'; import {newPage,stroke,encode} from './src/model';
 import {canReuseHistoryPages} from './src/history'; import PenbookPlugin from './src/main';import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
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
  const old=${process.env.PENBOOK_VIEWPORT_BASELINE==='1'},content=el('div');document.body.append(content);content.style.cssText='width:1100px;height:810px';
  Object.defineProperty(window,'activeDocument',{get:()=>document});
  const fake={scope:{},workspace:{on:()=>{}},vault:{on:()=>{}},keymap:{pushScope(){},popScope(){}}};
  const plugin=new PenbookPlugin(fake,{value:{},writes:0});await plugin.onload();
  const v=new PenbookView({app:fake,contentEl:content},plugin);
  const pdf=await PDFDocument.create(),pdfPage=pdf.addPage([500,670]),font=await pdf.embedFont(StandardFonts.Helvetica);
  pdfPage.drawText('Viewport PDF vector text',{x:60,y:550,font,size:25});
  pdfPage.drawRectangle({x:75,y:60,width:220,height:330,color:rgb(.2,.38,.6)});
  const buf=await pdf.save();v.book.resources.test={type:'pdf',mime:'application/pdf',name:'synthetic.pdf',data:encode(buf)};
  const raster=${process.env.PENBOOK_UNDO_RASTER==='1'};
  if(raster){
    v.pdfs.cachedVectorBackground=()=>undefined;v.pdfs.vectorBackground=async()=>undefined;
    const paint=v.pdfs.background.bind(v.pdfs);
    // Slow worker/decode is realistic on raster-heavy pages; stretch async gap deterministically.
    v.pdfs.background=async(...args)=>{await new Promise(r=>setTimeout(r,85));return paint(...args);};
  }
  const penPage=Object.assign(newPage('blank'),{width:500,height:670,background:{resource:'test',page:0}});
  const lazy={...penPage};Object.defineProperty(lazy,'items',{enumerable:true,get(){throw Error('undo eligibility loaded a V2 page');}});
  check(canReuseHistoryPages([lazy],[penPage]),'lazy compatible');check(!canReuseHistoryPages([lazy],[{...penPage,backgroundRotation:90}]),'rotation invalidates retention');
  v.book.pages=[penPage,...Array.from({length:260},()=>newPage('blank'))];
  v.zoom=1.3;
  v.valid=true;v.render();
  const surface=()=>v.surfaces.find(s=>s.page===v.page);
  const rasterColor=s=>s?.bg.width>1?Array.from(s.bg.getContext('2d').getImageData(s.bg.width*.2,s.bg.height*.6,1,1).data).join(','):'';
  await wait(()=>raster?!!rasterColor(surface()):surface()?.pdfSvg.hasChildNodes(),'PDF background not ready');
  const lastShell=v.pageShells.at(-1),initialLast=lastShell.page;
  check(!lastShell.surface,'far lazy page hydrated too early');
  const baselinePixel=rasterColor(surface()),bg=raster?surface().bg:surface().pdfSvg,stage=v.stage,r=surface().ui.getBoundingClientRect();
  if(raster)check(/^5[12],9[67],15[34],255$/.test(baselinePixel),'sampled PDF paint pixel '+baselinePixel);
  stage.scrollTop=25;
  pointer(surface().ui,'pointerdown',1,r.x+100,r.y+120);
  pointer(surface().ui,'pointermove',1,r.x+160,r.y+140);
  pointer(surface().ui,'pointerup',1,r.x+200,r.y+150);
  await wait(()=>v.page.items.length===1,'ink not committed');
  let blanks=0,frames=0;
  const sample=()=>{frames++;const tx=surface();if(raster?rasterColor(tx)!==baselinePixel:!tx?.pdfSvg.hasChildNodes()&&(!tx?.bg||tx.bg.width<=1))blanks++;};
  for(const [act,n] of [['undo',0],['redo',1],['undo',0]]){
    await wait(()=>surface()?.backgroundReady,act+' initial backdrop missing');
    await v[act]();sample();
    for(let i=0;i<5;i++){await new Promise(ok=>requestAnimationFrame(ok));sample();}
    check(v.page.items.length===n,act+' item count wrong');
  }
  const result={raster,frames,blanks,stable:bg===(raster?surface().bg:surface().pdfSvg)&&stage===v.stage,scroll:stage.scrollTop,zoom:v.zoom,page:v.index};
  if(!${process.env.PENBOOK_UNDO_BASELINE==='1'}){
    check(result.stable&&blanks===0&&result.scroll===25&&result.zoom===1.3&&result.page===0,JSON.stringify(result));
    check(v.pageShells.at(-1)===lastShell&&lastShell.page!==initialLast&&!lastShell.surface,'far page retains only updated shell');
    const active=v.page,far=lastShell.attach();
    check(far.page===v.book.pages.at(-1)&&far.page!==initialLast,'lazy attach uses the restored model');
    v.activate(far);check(v.page===far.page,'activation of a rebound lazy page follows new model');
    v.activate(v.surfaces.find(s=>s.page===active));
    if(raster){
      const pdf2=await PDFDocument.create();
      pdf2.addPage([500,670]).drawRectangle({x:75,y:60,width:220,height:330,color:rgb(.7,.15,.1)});
      v.book.resources.test={...v.book.resources.test,data:encode(await pdf2.save())};
      await v.redo();await wait(()=>surface()?.backgroundReady,'new same-key PDF not ready');
      check(surface().bg!==bg&&rasterColor(surface())!==baselinePixel,'same-key backing must invalidate source/cache');
    }
    const before=v.snapshot();delete v.page.background;v.changed(before);v.drawPages();
    await v.undo();await wait(()=>surface()?.backgroundReady,'PDF restore not ready');
    check(!!v.page.background&&(raster?!!rasterColor(surface()):true),'actual new background is restored');
    const restored=surface().bg;
    await v.redo();await wait(()=>surface()?.backgroundReady,'paper redraw not ready');
    check(!v.page.background&&restored!==surface().bg&&!surface().pdfSvg.hasChildNodes(),'actual removal rebuilds background');
  }
  return result;
 };
 run().then(x=>fetch('/result',{method:'POST',body:JSON.stringify(x)}),e=>fetch('/result',{method:'POST',body:e.stack??String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-undo-backdrop-'));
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
  const proc=spawn(browser,['--headless','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{const report=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),60000))]);assert(report.startsWith('{'),report);console.log(report);}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS PDF backdrop through undo and redo.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
