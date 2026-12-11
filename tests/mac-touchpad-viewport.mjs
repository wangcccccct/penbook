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
    export const Platform={isDesktopApp:false,isMacOS:true};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {PenbookView} from './src/view'; import {newPage,stroke,encode} from './src/model';
 import PenbookPlugin from './src/main';import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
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
  const baseline=${process.env.PENBOOK_VIEWPORT_BASELINE==='1'},content=el('div');document.body.append(content);content.style.cssText='width:1080px;height:755px';
  Object.defineProperty(window,'activeDocument',{get:()=>document});
  const fake={scope:{},workspace:{on:()=>{}},vault:{on:()=>{}},keymap:{pushScope(){},popScope(){}}};
  const plugin=new PenbookPlugin(fake,{value:{},writes:0});await plugin.onload();
  const v=new PenbookView({app:fake,contentEl:content},plugin);
  const pdf=await PDFDocument.create(),pdfPage=pdf.addPage([500,670]),font=await pdf.embedFont(StandardFonts.Helvetica);
  pdfPage.drawText('Touchpad PDF and ink',{x:60,y:550,font,size:25});
  const buf=await pdf.save();v.book.resources.test={type:'pdf',mime:'application/pdf',name:'synthetic.pdf',data:encode(buf)};
  v.book.pages=Array.from({length:2000},(_,i)=>{const p=newPage('blank');Object.assign(p,{width:500,height:650+(i%4)*15,title:'Synthetic '+(i+1)});return p;});
  for(const i of [1,2,1000]){
    const page=v.book.pages[i];page.background={resource:'test',page:0};
    page.items.push(stroke([[100,140,.4],[175,180,.7],[218,256,.8]],'#361716',5,'ballpoint'));
  }
  v.valid=true;v.zoom=1.2;v.render();await tick();v.goTo(1,'instant');await tick();v.stage.scrollTop+=350;await tick();
  const s=v.stage,page1=v.pageShells[1].sheet,page2=v.pageShells[2].sheet;
  await wait(()=>v.pageShells[1].surface?.backgroundReady&&v.pageShells[2].surface?.backgroundReady,'two active PDF surfaces not mounted');
  const anchor=()=>{const r=page1.getBoundingClientRect(),sr=s.getBoundingClientRect();return{x:r.left+r.width/2,y:Math.min(r.bottom-80,sr.top+230)}};
  const ratios=()=>({scale:window.visualViewport.scale,dpr:window.devicePixelRatio});
  const geometric=()=>{const a=page1.getBoundingClientRect(),b=page2.getBoundingClientRect();return {width:a.width,top:a.top,second:b.top,gap:b.top-a.bottom,preview:v.pagesEl.hasClass('pb-zoom-preview')};};
  const deltas=[];
  const wheel=(dy,target=anchor())=>s.dispatchEvent(new WheelEvent('wheel',{deltaY:dy,ctrlKey:true,clientX:target.x,clientY:target.y,bubbles:true,cancelable:true}));
  const measure=async()=>{
    const g0=geometric(),samples=[],target=anchor(),before=v.zoom,h0=ratios();
    let active=true;
    const poll=(ts)=>{samples.push({...geometric(),ts});if(active)requestAnimationFrame(poll);};
    requestAnimationFrame(poll);
    const delta=-100*Math.log(1.2)/72;
    for(let i=0;i<72;i++){const now=performance.now();wheel(delta,target);deltas.push(performance.now()-now);await new Promise(ok=>setTimeout(ok,8));}
    await new Promise(ok=>setTimeout(ok,210));await tick();active=false;
    const g1=geometric(),prior=samples.findLast(f=>f.preview),frames=samples.filter(f=>f.preview);
    check(prior&&frames.length>=8,'observed preview frames, not just synchronous dispatch');
    const frameGaps=frames.slice(1).map((f,i)=>f.ts-frames[i].ts).sort((a,b)=>a-b);
    return {inputSteps:72,expectedRatio:1.2,appliedRatio:v.zoom/before,lastFrameWidthChange:g1.width-prior.width,nearPageSettle:g1.top-prior.top,nextPageSettle:g1.second-prior.second,
       gapBefore:g0.gap,gapLive:prior.gap,gapAfter:g1.gap,previewFrames:frames.length,medianFrameMs:frameGaps[Math.floor(frameGaps.length/2)],p95FrameMs:frameGaps[Math.floor(frameGaps.length*.95)],hostBefore:h0,hostAfter:ratios(),dispatchMaxMs:Math.max(...deltas)};
  };
  const cadence=await measure();
  const start=v.zoom,w0=geometric().width;wheel(-.025);await tick();const w1=geometric().width;
  await new Promise(ok=>setTimeout(ok,190));await tick();
  const micro={before:start,after:v.zoom,previewWidthChange:w1-w0,reboundPixels:geometric().width-w1};
  const beforeCoarse=v.zoom,target=anchor();
  s.dispatchEvent(new WheelEvent('wheel',{deltaY:-1,deltaMode:1,metaKey:true,clientX:target.x,clientY:target.y,bubbles:true,cancelable:true}));
  await new Promise(ok=>setTimeout(ok,175));await tick();
  const coarse=v.zoom/beforeCoarse;
  check(Math.abs(coarse-Math.exp(.04))<.0001,'preserve line-based Cmd+wheel response');
  let host;
  if(${process.env.PENBOOK_VIEWPORT_CDP==='1'}){
    const counters={w:0,ctrl:0,prevented:0,notCancelable:0};
    s.addEventListener('wheel',e=>{if(!e.isTrusted)return;counters.w++;if(e.ctrlKey)counters.ctrl++;if(e.defaultPrevented)counters.prevented++;if(!e.cancelable)counters.notCancelable++;});
    const point=anchor();window.__pinch={x:point.x,y:point.y};const initial={...ratios(),zoom:v.zoom};
    const response=await fetch('/native-pinch');const driver=await response.json();
    await new Promise(ok=>setTimeout(ok,215));await tick();
    host={driver,counts:counters,before:initial,after:{...ratios(),zoom:v.zoom}};
  }
  if(!baseline){
    check(Math.abs(cadence.appliedRatio-1.2)<.0001,'matches continuous macOS scale: '+JSON.stringify(cadence));
    check(Math.abs(cadence.nextPageSettle)<1.5&&Math.abs(cadence.lastFrameWidthChange)<1,'no next page movement after settle: '+JSON.stringify(cadence));
    check(micro.after>micro.before&&Math.abs(micro.reboundPixels)<.04,'fine step kept, no visual snapback '+JSON.stringify(micro));
    if(host&&host.counts.ctrl)check(host.after.scale===host.before.scale&&host.after.dpr===host.before.dpr&&Math.abs(host.after.zoom/host.before.zoom-1.15)<.001,'matching editor scale, not host plus editor: '+JSON.stringify(host));
  }
  v.releaseSurfaces();await v.pdfs.clear();return {cadence,micro,coarse,host};
 };
 run().then(r=>fetch('/result',{method:'POST',body:JSON.stringify(r)}),e=>fetch('/result',{method:'POST',body:'ERROR '+e.stack}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-mac-fine-zoom-'));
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
  if(req.url==='/native-pinch'){
    let out;
    try{const {send}=await cdp();
      const {result}=await send('Runtime.evaluate',{expression:'window.__pinch',returnByValue:true});
      const {x,y}=result.value;
      await send('Input.synthesizePinchGesture',{x,y,scaleFactor:1.15,relativeSpeed:190,gestureSourceType:'mouse'});
      out={method:'Input.synthesizePinchGesture:mouse'};
    }catch(error){out={error:String(error)};}
    res.end(JSON.stringify(out));return;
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
  const proc=spawn(browser,['--headless','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{const report=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),60000))]);assert(report.startsWith('{'),report);console.log(report);}
  finally{clearTimeout(stop);client?.close();proc.kill();await closed.catch(()=>{});}
  console.log('PASS fine macOS touchpad cadence and compositor settle fixture.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
