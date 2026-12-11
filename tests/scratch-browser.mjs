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

 import {PenbookView} from './src/view'; import {DEFAULT_INK,newPage,stroke} from './src/model';
 import {latchRuler,projectRulerStroke,rulerGeometry,RULER_DEPTH} from './src/ruler';
 import {zoomArea,zoomProjection} from './src/writing-zoom'; import {projectPoint} from './src/pen-input';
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
   const paired='AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';let iinkPrefs,androidPrefs;
   const app={scope:{},workspace:{},secretStorage:{getSecret:()=>paired},loadLocalStorage:k=>k==='penbook-android-ink-v1'?androidPrefs:iinkPrefs};
   const view=new PenbookView({app,contentEl:content},{settings:{...DEFAULTS,inkProfiles:{fountain:{autoShape:false}}}});
   view.valid=true;view.layout='single';view.root=content.createDiv('pb-root');view.root.style.cssText='width:680px;height:560px';
   view.contextRow=view.root.createDiv('pb-context-row');view.contextWrap=view.contextRow.createDiv('pb-context-wrap');view.contextEl=view.contextWrap.createDiv('pb-toolbar');
   view.stage=view.root.createDiv('pb-stage');view.pagesEl=view.stage.createDiv('pb-pages');
   view.drawSidebar=()=>{};view.drawFooter=()=>{};view.updateSelectionBar=()=>{};view.updateHistory=()=>{};view.render=()=>{};
   const pageInit=view.book.pages[0];Object.assign(pageInit,{width:500,height:640,paper:'blank',color:'#f0f0f0'});
   const seed=(id,x,y,extra={})=>({...stroke([[x,y-5,.5],[x,y+5,.5]],'#333',3,'ballpoint'),...extra,id});
   const saved=[seed('target',65,24),seed('locked',70,24,{locked:true}),seed('near',75,41),seed('group',80,25,{group:'g'}),seed('line',40,80)];
   pageInit.items=saved.slice();view.drawPages();await tick();
   const page=()=>view.book.pages[0],items=()=>page().items.map(x=>x.id);
   const scribble=(id,kind,y,elapsed=400,keepEvent=true)=>{
    const surface=view.surfaces[0],r=surface.sheet.getBoundingClientRect(),to=(x,y)=>[r.left+x*r.width/page().width,r.top+y*r.height/page().height];
    const trace=[];
    for(let pass=0;pass<7;pass++)for(let i=0;i<10;i++)trace.push([35+75*(pass%2?1-i/9:i/9),y+Math.sin(i)*.45]);
    pointer(surface.ui,'pointerdown',id,...to(...trace[0]),.5,kind,1000);
    for(let i=1;i<trace.length;i++)pointer(surface.ui,'pointermove',id,...to(...trace[i]),.5,kind,1000+elapsed*i/trace.length);
    const before=items();check(before.includes('target'),'no deletion before pointerup');
    pointer(surface.ui,keepEvent?'pointerup':'pointercancel',id,...to(...trace.at(-1)),0,kind,1000+elapsed);
   };
   scribble(10,'pen',24);check(items().includes('target')&&items().length===6,'disabled by default keeps scribble');
   page().items=saved.slice();view.undoStack=[];
   view.plugin.settings.scratchErase=true;
   scribble(11,'mouse',24);check(items().includes('target')&&items().length===6,'mouse remains ordinary');
   page().items=saved.slice();view.undoStack=[];
   view.pen='highlighter';scribble(18,'pen',24);check(items().includes('target')&&items().length===6,'highlighter hatching remains ordinary ink');
   view.pen='fountain';page().items=saved.slice();view.undoStack=[];
   view.fingerInk=true;view.lastPen=0;scribble(19,'touch',24);
   check(items().includes('target')&&items().length===6,'finger ink does not erase');
   view.fingerInk=false;page().items=saved.slice();view.undoStack=[];
   scribble(12,'pen',160);check(items().includes('target')&&items().length===6,'no target preserves ordinary');
   page().items=saved.slice();view.undoStack=[];
   scribble(13,'pen',24,450,false);check(items().length===5&&view.undoStack.length===0,'cancel still leaves all old ink and adds nothing');
   page().items=saved.slice();view.undoStack=[];
   scribble(14,'pen',24,2200);check(items().includes('target')&&items().length===6,'slow drawing remains ordinary');
   page().items=saved.slice();view.undoStack=[];
   scribble(15,'pen',24);await tick();
   check(items().join(',')==='locked,near,group,line','only touched eligible stroke removed, no scribble deposited: '+items());
   check(view.undoStack.length===1,'one undo entry');await view.undo();check(items().join(',')==='target,locked,near,group,line','undo restores old stroke');
   await view.redo();check(items().join(',')==='locked,near,group,line','redo erases same stroke');
   await view.undo();
   // Restore visible surfaces because this fixture stubs full app render.
   view.drawPages();await tick();view.hover={surface:view.surfaces[0],point:[72,24,.5]};
   view.toggleWritingZoom();await tick();
   const pane=view.root.querySelector('.pb-zoom-pane'),svg=pane.querySelector('.pb-zoom-vector'),box=svg.getAttribute('viewBox').split(' ').map(Number),r=svg.getBoundingClientRect();
   const to=(x,y)=>[r.left+(x-box[0])*r.width/box[2],r.top+(y-box[1])*r.height/box[3]];
   const trace=[];
   for(let pass=0;pass<7;pass++)for(let i=0;i<10;i++)trace.push([35+65*(pass%2?1-i/9:i/9),24+Math.sin(i)*.25]);
   pointer(pane,'pointerdown',22,...to(...trace[0]),.5,'pen',5000);
   for(let i=1;i<trace.length;i++)pointer(pane,'pointermove',22,...to(...trace[i]),.5,'pen',5000+420*i/trace.length);
   check(items().includes('target'),'zoom preview does not delete');
   pointer(pane,'pointerup',22,...to(...trace.at(-1)),0,'pen',5420);
   check(items().join(',')==='locked,near,group,line','zoom uses same target and single commit');
   view.destroyWritingZoom();
   // No real address is used: the only target is intercepted in this browser.
   iinkPrefs={enabled:true,allowIOS:false,externalScratch:true,url:'https://ink.invalid',mode:'recognizer',auth:{method:'none'},language:'zh_CN'};
   let requests=[],respond;
   const network=window.fetch;
   window.fetch=(url,options)=>url.startsWith('https://ink.invalid/')?new Promise(ok=>{
      const parsed=JSON.parse(options.body);requests.push({parsed,options,url});
      respond=type=>ok(new Response(JSON.stringify({type:'Gesture',gestures:[{type}]}),{status:200,headers:{'content-type':'application/vnd.myscript.jiix'}}));
   }):network(url,options);
   const reset=()=>{page().items=saved.slice();view.undoStack=[];view.drawPages();};
   const short=(id,y)=>{
     const u=view.surfaces[0],r=u.sheet.getBoundingClientRect(),to=x=>[r.left+x*r.width/page().width,r.top+y*r.height/page().height];
     pointer(u.ui,'pointerdown',id,...to(42),.5,'pen',6000);
     pointer(u.ui,'pointermove',id,...to(66),.5,'pen',6010);
     pointer(u.ui,'pointerup',id,...to(105),0,'pen',6030);
   };
   reset();await tick();
   short(30,24);check(items().length===6&&items().includes('target'),'external pending stroke visible before verdict');
   await wait(()=>requests.length===1,'single/fast pass makes one real host request');
   const request=requests[0];
   check(request.parsed.contentType==='Gesture'&&request.parsed.strokes.length===1&&
      Object.keys(request.parsed.strokes[0]).sort().join(',')==='x,y'&&request.parsed.strokes[0].x[0]===0&&
      !JSON.stringify(request.parsed).includes('target'),'only raw relative XY, no pressure/clock/old ink');
   respond('scratch');await wait(()=>!items().includes('target'),'external positive removes exact target');
   check(items().join(',')==='locked,near,group,line'&&view.undoStack.length===1,'positive resolves original commit, not a second undo');
   await view.undo();check(items().join(',')==='target,locked,near,group,line','external undo restores one stroke and old snapshot');
   reset();await tick();short(31,24);await wait(()=>requests.length===2,'external writing test request');
   respond('writing');await tick();check(items().includes('target')&&items().length===6,'negative judgement keeps new ink');
   reset();await tick();short(32,160);await tick();check(requests.length===2&&items().length===6,'no actual target means no network');
   reset();await tick();scribble(33,'pen',24);await wait(()=>requests.length===3,'qualifying long stroke also uses external');
   respond('unrecognized');await tick();check(items().includes('target')&&items().length===6,'no geometric fallback in external mode');
   reset();await tick();short(34,24);await wait(()=>requests.length===4,'stale race pending');
   view.changed();check(requests[3].options.signal.aborted,'intervening edit aborts real transport');
   respond('scratch');await tick();check(items().includes('target')&&items().length===6,'late positive can never erase after edit');
   reset();page().items.push({...seed('covered',64,24),kind:'tape',revealed:false,x:42,y:13,w:65,h:23,bw:65,bh:23,points:undefined});await tick();
   short(35,24);await tick();check(requests.length===4&&items().includes('target'),'concealing tape keeps the request local and the old mark intact');
   // Switch the synthetic host to Android and serve an authenticated loopback reply.
   Platform.isAndroidApp=true;
   androidPrefs={enabled:true,externalScratch:true,url:'http://127.0.0.1:43120',keyRef:'paired',recognitionLocale:'zh-Hani-CN'};
   reset();await tick();short(36,24);await tick();
   check(requests.length===4&&items().length===6,'conflicting sources never send or silently use local fallback');
   iinkPrefs={...iinkPrefs,externalScratch:false};
   const decode=x=>Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
   const encode=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
   const signalKeys=await crypto.subtle.importKey('raw',decode(paired),'AES-GCM',false,['encrypt','decrypt']);
   const utf=new TextEncoder(),text=new TextDecoder();let androidRequests=0;
   window.fetch=async(url,options)=>{
     if(!url.startsWith('http://127.0.0.1:43120'))return network(url,options);
     check(url.endsWith('/v1/recognize')&&options.redirect==='error'&&options.credentials==='omit','one exact local endpoint');
     const wire=JSON.parse(options.body);
     check(Object.keys(wire).sort().join(',')==='ciphertext,nonce','plain ink/key not in HTTP envelope');
     const inData=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(wire.nonce),tagLength:128,additionalData:utf.encode('penbook-ink-v1:request')},signalKeys,decode(wire.ciphertext));
     const input=JSON.parse(text.decode(inData));androidRequests++;
     check(input.contentType==='Gesture'&&input.strokes.length===1&&Object.keys(input.strokes[0]).sort().join(',')==='x,y','encrypted Android Gesture carries only relative XY');
     const nonce=crypto.getRandomValues(new Uint8Array(12)),payload=utf.encode(JSON.stringify({contentType:'Gesture',model:'en-x-gesture',candidates:[{label:'scribble',score:.25}]}));
     const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,tagLength:128,additionalData:utf.encode('penbook-ink-v1:response:'+wire.nonce)},signalKeys,payload);
     return new Response(JSON.stringify({nonce:encode(nonce),ciphertext:encode(new Uint8Array(ciphertext))}),{headers:{'content-type':'application/json'}});
   };
   reset();await tick();short(37,24);await wait(()=>!items().includes('target'),'paired local gesture accepts official scribble label');
   check(androidRequests===1&&view.undoStack.length===1&&items().join(',')==='locked,near,group,line','external local companion is exact and one-undo');
   Platform.isAndroidApp=false;window.fetch=network;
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
  console.log('PASS real view scratch: opt-in pen only, never delete until release, exact target exclusions, single undo, cancellation/near-miss preserves ordinary behavior; local and external classification leave one undo and suppress stale/no-hit requests.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
