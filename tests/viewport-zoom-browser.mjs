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
 import {PenbookView} from './src/view'; import {newPage,stroke,encode,item} from './src/model';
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
  const old=${process.env.PENBOOK_VIEWPORT_BASELINE==='1'},content=el('div');document.body.append(content);content.style.cssText='width:1100px;height:810px';
  Object.defineProperty(window,'activeDocument',{get:()=>document});
  const fake={scope:{},workspace:{on:()=>{}},vault:{on:()=>{}},keymap:{pushScope(){},popScope(){}}};
  const plugin=new PenbookPlugin(fake,{value:{},writes:0});await plugin.onload();
  const v=new PenbookView({app:fake,contentEl:content},plugin);
  const pdf=await PDFDocument.create(),pdfPage=pdf.addPage([500,670]),font=await pdf.embedFont(StandardFonts.Helvetica);
  pdfPage.drawText('Viewport PDF vector text',{x:60,y:550,font,size:25});
  pdfPage.drawRectangle({x:75,y:60,width:220,height:330,color:rgb(.2,.38,.6)});
  const buf=await pdf.save();v.book.resources.test={type:'pdf',mime:'application/pdf',name:'synthetic.pdf',data:encode(buf)};
  v.book.pages=Array.from({length:2000},(_,i)=>{const p=newPage('blank');Object.assign(p,{width:500+(i%3)*10,height:670+(i%5)*10,title:'Synthetic '+(i+1)});return p;});
  for(const i of [1,2,1000,1999]){
    const page=v.book.pages[i];page.background={resource:'test',page:0};
    page.items.push(stroke([[100,140,.4],[175,180,.7],[218,256,.8]],'#361716',5,'ballpoint'));
  }
  v.zoom=1.8;v.valid=true;const t0=performance.now();v.render();const initialMs=performance.now()-t0;await tick();await tick();v.goTo(1,'instant');
  const find=()=>v.surfaces.find(s=>s.page===v.book.pages[1]);
  await wait(()=>find()?.backgroundReady&&find()?.vectorInk.el.hasChildNodes(),'initial PDF and ink did not load');
  const stage=v.stage;
  const draw=v.drawPages.bind(v);let draws=0;v.drawPages=()=>{draws++;draw();};
  const normal=new WheelEvent('wheel',{deltaY:5,bubbles:true,cancelable:true});stage.dispatchEvent(normal);check(!normal.defaultPrevented,'two-finger ordinary wheel remains native');
  // Put anchor in the centre of page and control the client point, not viewport centre.
  v.goTo(1,'instant');const rect=find().sheet.getBoundingClientRect(),target={x:rect.left+185,y:rect.top+205};
  const ruler=()=>{const r=find().sheet.getBoundingClientRect();return [r.left,r.top,r.width,r.height];};
  const coord=r=>[(target.x-r[0])/r[2],(target.y-r[1])/r[3]];
  const anchored=coord(ruler()),trialStart=performance.now(),stepTimes=[];
  const first=find().sheet,ink=find().vectorInk.el;
  const clickZoom=(n)=>stage.dispatchEvent(new WheelEvent('wheel',{deltaY:n,clientX:target.x,clientY:target.y,ctrlKey:true,bubbles:true,cancelable:true}));
  for(let batch=0;batch<6;batch++){
    const t=performance.now();for(let i=0;i<3;i++)clickZoom(-6.5);
    stepTimes.push(performance.now()-t);await tick();
  }
  await new Promise(r=>setTimeout(r,190));await tick();
  const duration=performance.now()-trialStart,after=coord(ruler());
  const initialSurfaces=v.surfaces.length,stable=find().sheet===first&&find().vectorInk.el===ink;
  const anchorDrift=Math.hypot((after[0]-anchored[0])*500,(after[1]-anchored[1])*670);
  const result={initialMs,initialSurfaces,stepTimes,duration,zoom:v.zoom,draws,anchorDrift};
  if(old)return result;
  check(v.layout==='continuous'&&stage.querySelectorAll('.pb-sheet').length===2000,'retains continuous 2,000 page flow');
  check(initialSurfaces<10&&stable&&draws===0&&anchorDrift<2,JSON.stringify({...result,stable}));
  check(Math.abs(v.zoom-1.8*Math.exp(6.5*18*.0025))<.001,'continuous delta strength rather than sign ticks');
  const current=find(),u=current.ui.getBoundingClientRect(),p1={x:u.left+100,y:u.top+100},p2={x:u.left+210,y:u.top+190};
  const fire=(kind,id,q)=>pointer(current.ui,kind,id,q.x,q.y,.5,'touch');
  v.setTool('hand');
  const tape=item('tape',34,35,105,105,'#ea9'),page=current.page;
  page.items.push(tape);v.repaint();
  const pdfLink={x:34,y:35,w:105,h:105,url:'https://example.invalid/'};
  page.pdfLinks=[pdfLink,{...pdfLink,x:160}];let links=0,edits=0;
  v.openLink=()=>{links++;};
  const changed=v.changed.bind(v);v.changed=(...args)=>{edits++;return changed(...args);};
  const point=(x=51,y=51)=>{const r=current.sheet.getBoundingClientRect();return {x:r.left+x*v.zoom,y:r.top+y*v.zoom};};
  const event=(type,q,id=70,kind='mouse',primary=true,button=0)=>{
    current.ui.dispatchEvent(new PointerEvent(type,{pointerId:id,clientX:q.x,clientY:q.y,button,buttons:type==='pointermove'||type==='pointerdown'?1:0,pointerType:kind,isPrimary:primary,bubbles:true,cancelable:true}));
  };
  const click=q=>event('click',q);
  v.setTool("pen");const hand=content.querySelector('.pb-toolbar [data-pb-writing-tool="hand"]');
  check(hand,'real toolbar hand button');hand.click();
  let a=point();event('pointerdown',a);check(!tape.revealed&&edits===0,'mouse down alone does not reveal');
  const y=stage.scrollTop;event('pointermove',{x:a.x+2,y:a.y+1});event('pointerup',a);click(a);
  check(tape.revealed&&edits===1&&stage.scrollTop===y&&links===0,'mouse micro jitter is one tap, not pan/PDF link');
  const drag=(kind='mouse',id=70)=>{
    const start=point(),scroll=stage.scrollTop;event('pointerdown',start,id,kind);
    event('pointermove',{x:start.x,y:start.y-45},id,kind);
    check(stage.scrollTop>=scroll+40,kind+' actually pans when beginning on tape');
    event('pointermove',start,id,kind);event('pointerup',start,id,kind);click(start);
    check(edits===1&&tape.revealed&&links===0,kind+' drag-return neither reveals nor opens covered link');
  };
  drag();drag('touch',71);
  for(const type of ['pointercancel','lostpointercapture']){
    a=point();event('pointerdown',a,71,'touch');event(type,a,71,'touch');event('pointerup',a,71,'touch');click(a);
    check(tape.revealed&&edits===1&&links===0,type+' cannot reveal or open covered link');
  }
  a=point();event('pointerdown',a,71,'touch');event('pointerdown',{x:a.x+25,y:a.y},72,'touch',false);event('pointerup',{x:a.x+25,y:a.y},72,'touch',false);event('pointerup',a,71,'touch');
  check(tape.revealed&&edits===1,'one to two fingers and back does not reveal');
  a=point();event('pointerdown',a,71,'touch');event('pointerup',a,71,'touch');click(a);
  check(!tape.revealed&&edits===2&&links===0,'single touch toggles on release only');
  a=point();event('pointerdown',a,70,'mouse',true,2);event('pointerup',a,70,'mouse',true,2);
  event('pointerdown',a,72,'touch',false);event('pointerup',a,72,'touch',false);
  check(!tape.revealed&&edits===2,'non-primary operations cannot flip tape');
  a=point(165,51);event('pointerdown',a);event('pointerup',a);click(a);
  check(links===1,'uncovered PDF link still opens');
  const beforePan=stage.scrollTop;event('pointerdown',a);event('pointermove',{x:a.x,y:a.y-30});event('pointerup',{x:a.x,y:a.y-30});
  check(stage.scrollTop>beforePan+20&&edits===2,'ordinary hand motion still pans');
  v.setTool('lasso');a=point();event('pointerdown',a);event('pointerup',a);
  check(!tape.revealed&&edits===2,'lasso does not flip tape');
  page.items=page.items.filter(o=>o!==tape);page.pdfLinks=undefined;v.repaint();v.setTool('hand');
  fire('pointerdown',21,p1);fire('pointerdown',22,p2);
  const docBefore={x:(p1.x+p2.x)/2,y:(p1.y+p2.y)/2},bounds=current.sheet.getBoundingClientRect(),u0=(docBefore.x-bounds.left)/bounds.width,v0=(docBefore.y-bounds.top)/bounds.height;
  const q1={x:p1.x+5,y:p1.y-12},q2={x:p2.x+45,y:p2.y+22};
  fire('pointermove',21,q1);fire('pointermove',22,q2);await tick();check(v.pagesEl.hasClass('pb-zoom-preview'),'pinch batches into preview transform');
  fire('pointerup',22,q2);fire('pointerup',21,q1);await tick();
  const box=current.sheet.getBoundingClientRect();
  const delta=Math.hypot(box.left+box.width*u0-(q1.x+q2.x)/2,box.top+box.height*v0-(q1.y+q2.y)/2);
  check(delta<2&&draws===0&&v.touches.size===0,'pinch moves the original PDF point with centroid '+delta);
  check(!v.pagesEl.hasClass('pb-zoom-preview'),'pinch committed and clears compositor state');
  v.setPageZoomLocked(true);const locked=v.zoom;clickZoom(-60);await tick();
  check(v.zoom===locked&&!v.zoomDrag,'lock prevents wheel and preserves committed view');v.setPageZoomLocked(false);
  v.goTo(1000,'instant');await wait(()=>v.surfaces.some(s=>s.page===v.book.pages[1000]&&s.backgroundReady),'distant PDF jump');
  await wait(()=>v.surfaces.length<12&&v.index===1000&&!first.querySelector('canvas'),'distant scroll did not detach previous sheets: '+JSON.stringify({surfaces:v.surfaces.length,page:v.index,old:!!first.querySelector('canvas')}));
  v.plugin.settings.scrollDirection='horizontal';v.drawPages();v.goTo(1000,'instant');await tick();stage.scrollTop=150;await tick();
  const h=v.surfaces.find(s=>s.page===v.book.pages[1000]),r=h.sheet.getBoundingClientRect();
  const cursor={x:r.left+180,y:r.top+210},x0=(cursor.x-r.left)/r.width,y0=(cursor.y-r.top)/r.height;
  stage.dispatchEvent(new WheelEvent('wheel',{deltaY:4,deltaMode:1,clientX:cursor.x,clientY:cursor.y,metaKey:true,bubbles:true,cancelable:true}));
  await new Promise(r=>setTimeout(r,190));await tick();
  const hrect=h.sheet.getBoundingClientRect(),horizontalDrift=Math.hypot(hrect.left+hrect.width*x0-cursor.x,hrect.top+hrect.height*y0-cursor.y);
  check(horizontalDrift<2,'horizontal zoom anchor '+horizontalDrift);
  const final=v.surfaces.find(s=>s.page===v.book.pages[1000]);
  v.setTool('pen');const bounds2=final.sheet.getBoundingClientRect(),start=[bounds2.left+bounds2.width*.35,bounds2.top+bounds2.height*.6];
  const before=v.book.pages[1000].items.length;pointer(final.ui,'pointerdown',99,...start);pointer(final.ui,'pointermove',99,start[0]+30,start[1]+30);pointer(final.ui,'pointerup',99,start[0]+30,start[1]+30);await tick();
  await wait(()=>v.book.pages[1000].items.length===before+1,'writing edits correct page after settle: '+JSON.stringify({page:v.index,old:before,new:v.book.pages[1000].items.length,tool:v.tool}));
  v.releaseSurfaces();await v.pdfs.clear();return {...result,pinchAnchorPixels:delta,horizontalAnchorPixels:horizontalDrift};
 };
 run().then(r=>fetch('/result',{method:'POST',body:JSON.stringify(r)}),e=>fetch('/result',{method:'POST',body:'ERROR '+e.stack}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-viewport-ui-'));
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
async function nativeInteraction(target,mode){
  assert(['swatch','trash','touch'].includes(target));
  assert(['hover','active','clear','tap'].includes(mode));
  const {send}=await cdp(),selector='[data-pb-icon-sample="'+target+'"]';
  const evaluated=await send('Runtime.evaluate',{expression:`(()=>{const b=document.querySelector('${selector}'),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,visible:b.contains(document.elementFromPoint(x,y))}})()`,returnByValue:true});
  const {x,y,visible}=evaluated.result.value;
  if(mode!=='clear')assert(visible,'icon target obscured '+target+' '+JSON.stringify({x,y}));
  if(mode==='tap'){
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    try{
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await new Promise(r=>setTimeout(r,100));
    }finally{await send('Emulation.setTouchEmulationEnabled',{enabled:false});}
  }else if(mode==='clear'){
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1,y:1,button:'left',clickCount:1});
  }else if(mode==='hover'){
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  }else{
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  }
}

const server=createServer(async(req,res)=>{
  if(req.url?.startsWith('/pseudo?')){
    const p=new URL(req.url,'http://localhost').searchParams;
    try{await nativeInteraction(p.get('target'),p.get('mode'));res.end('ok');}catch(error){res.writeHead(500).end(String(error));}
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
  const proc=spawn(browser,['--headless','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{const report=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),60000))]);assert(report.startsWith('{'),report);console.log(report);}
  finally{clearTimeout(stop);client?.close();proc.kill();await closed.catch(()=>{});}
  console.log('PASS 2,000 page viewport, native wheel, mouse-anchored precision, real two-pointer zoom, locked zoom and ink after settle.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
