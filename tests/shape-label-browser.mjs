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
if(!browser){console.log('Skip shape label browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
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
const source=String.raw`
 import {PenbookView} from './src/view';
 import PenbookPlugin from './src/main';
 import {item,encode} from './src/model';
 import {itemSvg} from './src/svg-export';
 import {importPdfPages} from './src/pdf-import';
 import {PDFDict,PDFDocument,PDFName,decodePDFRawStream} from 'pdf-lib';
 import {paintSelectionPng} from './src/selection-png';
 import {findHitObject} from './src/search';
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
   const app={scope:{},keymap:{pushScope(){},popScope(){}},workspace:{on:()=>{}},vault:{on:()=>{}},loadLocalStorage:()=>null},content=el('div');
   content.style.cssText='width:760px;height:560px';document.body.append(content);
   const plugin=new PenbookPlugin(app,{value:{},writes:0});await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);view.drawSidebar=()=>{};view.valid=true;
   const page=view.book.pages[0];Object.assign(page,{width:490,height:390,paper:'blank'});
   const shape={...item('shape',82,85,190,105,'#1a2b45'),shape:'rectangle',width:3,fill:true,fillColor:'#78c6cf',text:'original shape payload'};
   const noLabel={...item('shape',310,70,70,38,'#000000'),shape:'arrow'};
   page.items.push(shape,noLabel);view.render();view.setTool('lasso');
   const pose=o=>JSON.stringify([o.id,o.x,o.y,o.w,o.h,o.bw,o.bh,o.rotation,o.shape,o.points,o.fillColor,o.shapeMirror]);
   const original=pose(shape);
   const choose=o=>{view.selection=new Set([o.id]);view.updateSelectionBar();};
   const btn=label=>view.selectionBar.querySelector('[aria-label="'+label+'"]');
   choose(noLabel);check(!btn('添加形状文字'),'open geometry has no label');
   shape.locked=true;choose(shape);check(!btn('添加形状文字'),'locked shapes never claim editable label');shape.locked=false;
   shape.group='synthetic-group';choose(shape);check(!btn('添加形状文字'),'group members cannot accidentally receive label');delete shape.group;
   page.locked=true;choose(shape);check(!btn('添加形状文字'),'locked pages block the action');page.locked=false;
   choose(shape);check(btn('添加形状文字'),'direct lower object bar action');btn('添加形状文字').click();
   const input=()=>document.querySelector('textarea[aria-label="形状文字"]');
   const key=(name,flags={})=>input().dispatchEvent(new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...flags}));
   const setText=text=>{input().value=text;input().dispatchEvent(new InputEvent('input',{bubbles:true,data:text}));};
   check(input()&&document.activeElement===input()&&input().maxLength===600,'native enabled textarea');
   const clip=input().parentElement,stage=view.stage.getBoundingClientRect();
   check(clip.matches('.pb-shape-label-clip')&&getComputedStyle(clip).overflow==='hidden'&&clip.getBoundingClientRect().top>=stage.top,'zoomed absolute editor clips to actual viewport rather than stealing the toolbar');

   const live=()=>view.surfaces[0].vectorInk.el;
   await wait(()=>!!live().querySelector('rect'),'shape still rendered while editor is open');
   input().dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));setText('x');key('Enter',{ctrlKey:true,isComposing:true});
   check(input()&&shape.shapeLabel===undefined,'composition does not save partial candidate');
   input().value='字向右 F';input().dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'右'}));
   await new Promise(r=>setTimeout(r,25));key('Enter',{ctrlKey:true});
   check(!input()&&shape.shapeLabel==='字向右 F'&&shape.text==='original shape payload'&&pose(shape)===original,'save only label');
   await wait(()=>live().querySelector('text')?.textContent==='字向右 F','stored real SVG text');
   check(findHitObject(page,'字向右')===shape,'search click locates actual shape');
   choose(shape);btn('编辑形状文字').click();setText('discarded');
   await wait(()=>!!live().querySelector('rect')&&!live().querySelector('text'),'editing hides old text not shape');
   key('Escape');check(shape.shapeLabel==='字向右 F'&&!input(),'Escape discards just draft');
   await view.undo();const p=view.page,o=p.items[0];check(!o.shapeLabel&&o.text==='original shape payload'&&pose(o)===original,'one undo removes last committed label only');
   await view.redo();const pg=view.page,kept=pg.items[0];check(kept.shapeLabel==='字向右 F'&&pose(kept)===original,'redo restores just label');
   // Compare mirrored and unmirrored centered lettering at the actual native canvas pixel level.
   const r=view.renderer,w=490,h=390;
   const render=(objects,scale=1)=>{
     const a=el('canvas');a.width=w*scale;a.height=h*scale;const ctx=a.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);
     for(const o of objects)r.draw(ctx,o);return a;
   };
   const cut=(a,x,y,ww,hh)=>a.getContext('2d').getImageData(x,y,ww,hh).data;
   const compare=(one,two)=>{let total=0,n=0;for(let i=0;i<one.length;i+=4){total+=Math.abs(one[i]-two[i]);n++;}return total/n;};
   const textPixels=(a,withText)=>{
     const d=cut(a,100,106,150,55);let dark=0;for(let i=0;i<d.length;i+=4)if(d[i]<78&&d[i+1]<78)dark++;
     return withText?dark>50:dark===0;
   };
   const normal=render([kept]),flipped=render([{...kept,shapeMirror:3}]);
   check(textPixels(normal,true)&&textPixels(render([{...kept,shapeLabel:undefined}]),false),'Unicode label visible on Canvas and absent on blank');
   check(compare(cut(flipped,105,110,140,52),cut(normal,105,110,140,52))<.15,'mirroring does not mirror glyphs');
   const rotated={...kept,id:crypto.randomUUID(),x:251,y:180,w:153,h:103,rotation:-18,shapeMirror:1,shapeLabel:'旋转 Z'};
   pg.items.push(rotated);
   const svg=pg.items.map((o,i)=>itemSvg(o,view.book,r,normal.getContext('2d'),'label-'+i)).join('');
   check(svg.includes('字向右 F')&&svg.includes('旋转 Z')&&!svg.includes('<image')&&svg.includes('scale(-1 1)'),'SVG retains vector lettering and mirrored geometry');
   const png=await paintSelectionPng(document,pg,view.book,[kept,rotated],2,r,new AbortController().signal);
   const bitmap=await createImageBitmap(png.blob);check(bitmap.width>200&&bitmap.height>100,'actual selected PNG includes label bounds');bitmap.close();

   const bytes=await view.pdfs.export(view.book,[pg],r,'all');
   const pdf=await PDFDocument.load(bytes),annot=pdf.context.lookup(pdf.getPage(0).node.Annots().get(0),PDFDict);
   const ap=annot.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N'));
   const renderedAP=new TextDecoder().decode(decodePDFRawStream(ap).decode());
   check(renderedAP.includes('/Label Do')&&renderedAP.includes(' re')&&renderedAP.includes(' S')||renderedAP.includes('/Label Do')&&renderedAP.includes(' re\n'),'real PDF AP has vector shape and just a label image');
   view.book.resources.out={type:'pdf',mime:'application/pdf',name:'shape-label.pdf',data:encode(bytes)};
   const back=await view.pdfs.canvas({...pg,items:[],background:{resource:'out',page:0}},view.book,r,1,'background');
   check(textPixels(back,true),'actual PDF.js background composites the Unicode appearance');
   const reopen=await view.pdfs.withDocument('out',view.book,doc=>importPdfPages(doc,'out','shape-label.pdf',view.book));
   check(reopen[0].items[0].shapeLabel==='字向右 F'&&reopen[0].items[0].text==='original shape payload'&&reopen[0].items[0].pdfAnnotationId,'own PDF retains local vector editable shape and label');
   check(textPixels(render([reopen[0].items[0]]),true),'reopened vector layer retains archived label text');
   await view.onClose();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-shape-label-view-'));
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
  console.log('PASS real shape label lower toolbar/IME/undo, preserved geometry, true SVG, PNG and Unicode-only PDF AP, and editable PDF reopen.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
