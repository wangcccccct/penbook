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
if(!browser){console.log('Skip ink hover browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}register(){}registerEvent(){}registerDomEvent(el,t,fn){el.addEventListener(t,fn);}}
    export class Scope {register(){}}
    export class Notice {constructor(s){throw Error(s)}}
    export class Plugin {
      constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage.value);}
      async saveData(value){this.storage.value=structuredClone(value);this.storage.writes++;}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(){} registerEvent(){}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(){}
    }
    export class Modal{constructor(app){this.app=app;this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');this.contentEl.className='modal';this.modalEl=this.contentEl;}
      open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}} export class PluginSettingTab{}
    export class Setting{
      constructor(host){this.row=host.createDiv();}
      setName(name){this.name=name;this.row.createSpan({text:name});return this;}
      addButton(fn){const input=this.row.createEl('button');const f={setButtonText(v){input.textContent=v;return f;},setCta(){return f;},onClick(v){input.onclick=v;return f;}};fn(f);return this;}
      addText(fn){const inputEl=this.row.createEl('input',{attr:{'aria-label':this.name}});const f={inputEl,setValue(v){inputEl.value=v;return f;},onChange(cb){inputEl.oninput=()=>cb(inputEl.value);return f;}};fn(f);return this;}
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
 import {PenbookView} from './src/view'; import {newPage} from './src/model';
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

 const testPixels=(ctx,x=0,y=0,w=ctx.canvas.width,h=ctx.canvas.height,min=2)=>{
   const rgba=ctx.getImageData(x,y,w,h).data, mask=new Float32Array(w*h);
   let x0=w,y0=h,x1=-1,y1=-1,total=0;
   for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){
     const i=yy*w+xx,alpha=rgba[4*i+3];if(alpha<min)continue;
     mask[i]=alpha/255;x0=Math.min(x0,xx);y0=Math.min(y0,yy);x1=Math.max(x1,xx);y1=Math.max(y1,yy);total+=alpha/255;
   }
   return {mask,w:x1-x0+1,h:y1-y0+1,x:(x1+x0)/2,y:(y1+y0)/2,total};
 };
 const compare=(a,b)=>{
   let intersection=0,union=0;
   for(let i=0;i<a.mask.length;i++){
     intersection+=Math.min(a.mask[i],b.mask[i]);union+=Math.max(a.mask[i],b.mask[i]);
   }
   return intersection/union;
 };
 const run=async()=>{
   let current;const handlers=new Map();
   const app={scope:{},workspace:{on(type,cb){handlers.set(type,cb);},getActiveViewOfType:()=>current},vault:{on:()=>{}},loadLocalStorage:()=>null},content=el('div');
   content.style.cssText='width:980px;height:780px;--interactive-accent:blue;--text-muted:#666;--background-primary:white';document.body.append(content);
   const plugin=new PenbookPlugin(app,{value:{},writes:0});await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);current=view;view.drawSidebar=()=>{};view.valid=true;
   await view.onOpen();
   view.book.pages=Array.from({length:4},()=>Object.assign(newPage('blank'),{width:620,height:780}));
   view.zoom=1;view.layout='continuous';view.render();await tick();
   const surfaceAt=(x,y)=>view.surfaces.find(s=>s.ui===document.elementFromPoint(x,y));
   const tooltip=()=>document.querySelector('.pb-ink-hover');
   const center=(fallback)=>{
      const tip=tooltip();
      if(tip){const r=tip.getBoundingClientRect(),ink=testPixels(tip.getContext('2d'));return !tip.hidden&&ink.total>0?{x:r.x+r.width/2,y:r.y+r.height/2}:undefined;}
      const old=fallback.ui,r=old.getBoundingClientRect(),pts=testPixels(old.getContext('2d'));
      return pts.total>0?{x:r.x+pts.x*r.width/old.width,y:r.y+pts.y*r.height/old.height}:undefined;
   };
   const p={x:460,y:340};
   const native=async(type,data)=>{const q=await fetch('/native',{method:'POST',body:JSON.stringify({type,data})});check(q.ok,await q.text());await tick();};
   const before=surfaceAt(p.x,p.y);check(before,'first paper surface');
   await wait(()=>before.backgroundReady,'paper ready');
   await native('mouseMoved',p);
   const at=center(before);
   check(at&&close(at.x,p.x,2)&&close(at.y,p.y,2),'initial pen tip at mouse '+JSON.stringify(at));
   const stages=[],previousPages=[];
   for(const deltaY of [90,126,109,112,160,145]){
     const prior=view.stage.scrollTop,priorZoom=view.zoom;
     await native('mouseWheel',{...p,deltaX:0,deltaY});
     await wait(()=>view.stage.scrollTop>prior,'native plain wheel scroll advances page');await tick();
     check(view.zoom===priorZoom,'ordinary wheel must not zoom');
     const page=surfaceAt(p.x,p.y),live=center(page??before);
     stages.push({top:view.stage.scrollTop,page:page?.page.id,live});
     if(page){
       previousPages.push(page.page.id);
       check(live&&close(live.x,p.x,.75)&&close(live.y,p.y,.75),'stationary pen tip drifted after plain wheel '+JSON.stringify(stages));
     }else check(!live,'ink-hover visible over a gap '+JSON.stringify(stages));
   }
   check(new Set(previousPages).size>=2,'swept more than one page');
   check(view.book.pages.every(q=>!q.items.length),'scroll does not create ink');
   const cross=view.surfaces.find(s=>s.page===view.book.pages[1]);
   const gapY=cross.sheet.getBoundingClientRect().top-10;
   view.stage.scrollTop+=gapY-p.y;await tick();
   check(!surfaceAt(p.x,p.y)&&tooltip().hidden,'hidden in interpage gap without pointer motion');
   view.stage.scrollTop+=36;await tick();
   check(surfaceAt(p.x,p.y)&&!tooltip().hidden,'restores on next sheet without pointer motion');
   await native('mouseMoved',{x:6,y:8});check(tooltip().hidden,'hidden when pointer leaves stage');
   const fitO=async(zoom,pen,nib,width,pressure)=>{
     view.zoom=zoom;view.layout='continuous';view.drawPages();view.goTo(0,'instant');view.setTool('pen');
     view.pen=pen;Object.assign(view.ink,{nib,style:'solid',sensitivity:62,stability:0,flatness:pen==='fountain'?48:0,straight:false});view.width=width;
     await tick();
     const stage=view.stage.getBoundingClientRect(),s=view.surfaces[0],box=s.sheet.getBoundingClientRect();
     const x=Math.round(Math.max(stage.left,box.left)+165),y=Math.round(Math.max(stage.top,box.top)+115);
     check(surfaceAt(x,y)===s,'paper nib sample '+JSON.stringify({x,y,pen,zoom}));await wait(()=>s.visible&&s.ui.width>1,'sample surface ready');
     if(pressure===undefined)await native('mouseMoved',{x,y});else{pointer(s.ui,'pointermove',102,x,y,pressure,'pen');await tick();}
     const c=tooltip(),hover=testPixels(c.getContext('2d')),css=c.getBoundingClientRect().width/c.width;
     check(!c.hidden&&hover.total>0,'paint tip '+pen);
     const count=s.page.items.length;
     pointer(s.ui,'pointerdown',102,x,y,pressure??.5,'pen');
     check(c.hidden,'idle mark hidden during contact');
     const mark=view.gesture?.penPreview,ctx=el('canvas').getContext('2d');
     check(mark&&mark.pen===pen,'paint actual brush on pointerdown');
     const pos=view.gesture.points[0];
     ctx.canvas.width=c.width;ctx.canvas.height=c.height;
     ctx.translate(c.width/2,c.height/2);ctx.scale(zoom/css,zoom/css);ctx.translate(-pos[0],-pos[1]);view.renderer.draw(ctx,mark);
     const drawn=testPixels(ctx);check(Math.abs(hover.w-drawn.w)<=1&&Math.abs(hover.h-drawn.h)<=1&&compare(hover,drawn)>.985,
        'same pen footprint (both axes and texture) '+JSON.stringify({pen,nib,width,zoom,hover:[hover.w,hover.h],dab:[drawn.w,drawn.h],overlap:compare(hover,drawn)}));
     const ui=s.ui.getContext('2d'),paintSize=ui.canvas.width/s.page.width;
     const visible=pen==='highlighter'?s.highlightPreview.getContext('2d'):ui;
     const pix=visible.getImageData(Math.round(pos[0]*paintSize),Math.round(pos[1]*paintSize),1,1).data[3];
     check(pix>0,'canvas actual live first dab '+pen);
     pointer(s.ui,'pointerup',102,x,y,0,'pen');await tick();
     check(s.page.items.length===count+1&&s.page.items.at(-1).width===width,'paste no extra mark and same width');
     if(!c.hidden)check(c.getBoundingClientRect().width===0,'no duplicate tip over last committed mark');
     return [hover.w*css,hover.h*css];
   };
   const sizes=[];
   for(const [zoom,pen,nib,width,pressure] of [[.8,'ballpoint','round',3],[1.4,'ballpoint','gel',12],[1.3,'fountain','round',12],[1.2,'pencil','round',14],[2.2,'pencil','round',14],[.9,'highlighter','flat',15],[1.75,'highlighter','round',15],[1.1,'fountain','round',9,.23],[1.1,'fountain','round',9,.85]])
     sizes.push([pen,zoom,await fitO(zoom,pen,nib,width,pressure)]);
   check(sizes.at(-1)[2][0]>sizes.at(-2)[2][0],'real pressure range affects initial dab, not a fixed circle');
   view.width=9;view.zoom=1.3;view.drawPages();view.goTo(0,'instant');await tick();
   const s=view.surfaces[0],box=s.sheet.getBoundingClientRect();
   const activeAt=(x,y)=>[Math.max(box.left,view.stage.getBoundingClientRect().left)+x,Math.max(box.top,view.stage.getBoundingClientRect().top)+y];
   const frameMask=(c)=>testPixels(c.getContext('2d'));
   const paintObject=(o,c)=>{
     const context=el('canvas').getContext('2d');context.canvas.width=c.width;context.canvas.height=c.height;
     context.scale(c.width/s.page.width,c.height/s.page.height);view.renderer.draw(context,o);return frameMask(context.canvas);
   };
   const svgObject=async(o,c)=>{
     const ink=s.sheet.querySelector('.pb-vector-ink'),svg=ink.cloneNode(true);
     svg.setAttribute('width',String(c.width));svg.setAttribute('height',String(c.height));svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
     const index=s.page.items.indexOf(o);
     check(svg.children.length===s.page.items.length&&index>=0,'actual persisted vector layer');
     for(const [i,child] of [...svg.children].entries())if(i!==index)child.remove();
     check(svg.children.length===1,'one actual persisted SVG node for '+o.pen);
     const blobUrl=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
     try{const img=new Image();img.src=blobUrl;await img.decode();const d=el('canvas');d.width=c.width;d.height=c.height;d.getContext('2d').drawImage(img,0,0);return frameMask(d);}
     finally{URL.revokeObjectURL(blobUrl);}
   };
   const liveScores=[];
   for(const [pen,nib,straight,style] of [['ballpoint','gel',false,'solid'],['pencil','round',false,'solid'],['fountain','round',false,'dashed'],['brush','round',true,'solid'],['highlighter','flat',true,'solid'],['highlighter','round',false,'solid']]){
     view.pen=pen;Object.assign(view.ink,{nib,style,straight,flatness:0});const beforeN=s.page.items.length;view.automaticShape=false;
     const [x,y]=activeAt(208,150),points=[[x+36,y-10],[x+74,y+56],[x+112,y+20]];
     pointer(s.ui,'pointerdown',115,x,y,.22,'pen');
     for(const [x2,y2] of points)pointer(s.ui,'pointermove',115,x2,y2,.69,'pen');await tick();
     const g=view.gesture,live=g.penPreview,c=s.highlightPreview??s.ui,liveInk=frameMask(c),dimensions={width:c.width,height:c.height};
     check(liveInk.total>0&&live,'actual pre-lift paint '+pen);
     const last=points.at(-1);pointer(s.ui,'pointerup',115,...last,0,'pen');await tick();
     const persisted=s.page.items.at(-1),actual=paintObject(persisted,dimensions),score=compare(liveInk,actual);
     check(s.page.items.length===beforeN+1&&persisted.pen===pen&&JSON.stringify(live.points)===JSON.stringify(persisted.points)&&score>.997,'preview vs commit '+JSON.stringify({pen,straight,style,score}));
     const committedSVG=await svgObject(persisted,dimensions),renderScore=compare(actual,committedSVG);
     check(renderScore>.97,'actual persisted SVG same ink '+JSON.stringify({pen,style,renderScore}));
     liveScores.push([pen,style,Boolean(straight),score,renderScore]);
     if(straight)check(persisted.points.length===2,'straight rendered as actual straight from first preview');
   }
   view.pen='fountain';view.penNib=undefined;view.drawContext();view.width=11.2;
   const strokePresetButtons=()=>[...view.contextEl.querySelectorAll('.pb-width-sample')];
   const presetNumbers=()=>strokePresetButtons().map(b=>Number(b.getAttribute('aria-label').split(' ').at(-1)));
   check(JSON.stringify(presetNumbers())===JSON.stringify([1.5,3,6]),'ordinary built-in presets unchanged');
   const highlight=view.contextEl.querySelector('[aria-label="荧光笔"]');check(highlight,'real marker toolbar button');highlight.click();await tick();
   check(view.pen==='highlighter'&&view.currentNib==='flat','new marker selection defaults to rectangular flat nib');
   check(view.width===11.2&&view.book.pages[0].items[0].width===3,'custom active width and existing strokes did not migrate or scale');
   check(JSON.stringify(presetNumbers())===JSON.stringify([4.5,9,18]),'actual highlighter toolbar labels show all tripled presets');
   const measured=[];
   for(const [i,w] of [4.5,9,18].entries()){
     const b=strokePresetButtons()[i];
     check(parseFloat(b.querySelector('span').style.height)===w,'preset swatch uses the actual width '+w);
     b.click();await wait(()=>view.width===w,'actual width button changed model setting');
     check(strokePresetButtons()[i].getAttribute('aria-pressed')==='true','preset becomes selected');
     const [px,py]=activeAt(255,330+i*45);
     await native('mouseMoved',{x:px,y:py});
     const tip=tooltip(),preview=testPixels(tip.getContext('2d')),tipScale=tip.getBoundingClientRect().width/tip.width;
     check(!tip.hidden&&Math.abs(preview.h*tipScale-w*view.zoom)<2,'cursor shows actual width at this zoom');
     const old=s.page.items.length;
     pointer(s.ui,'pointerdown',197,px,py,.5,'pen');pointer(s.ui,'pointermove',197,px+92,py,.5,'pen');
     await tick();
     check(view.gesture.penPreview.width===w&&view.gesture.penPreview.opacity===.3,'live marker preview uses chosen width without altering blend');
     pointer(s.ui,'pointerup',197,px+92,py,0,'pen');await tick();
     check(s.page.items.length===old+1&&s.page.items.at(-1).width===w&&s.page.items.at(-1).opacity===.3,'committed marker preserves width and translucency');
     measured.push([w,preview.h*tipScale]);
   }
   const [x,y]=activeAt(260,260),motion=[[x+65,y],[x+85,y+48],[x+85,y+21],[x+70,y-10]];
   const beforeRect=s.page.items.length;pointer(s.ui,'pointerdown',795,x,y,.65,'pen');
   for(const next of motion){pointer(s.ui,'pointermove',795,...next,.65,'pen');await tick();}
   const draft=view.gesture.penPreview,layer=s.highlightPreview,ink=frameMask(layer),size={width:layer.width,height:layer.height};
   check(draft.rectHighlighter&&ink.total>25,'actual live rectangular highlighter through a curve and reversal');
   pointer(s.ui,'pointerup',795,...motion.at(-1),0,'pen');await tick();
   const mark=s.page.items.at(-1),prepared=paintObject(mark,size);
   check(s.page.items.length===beforeRect+1&&compare(ink,prepared)>.997&&compare(prepared,await svgObject(mark,size))>.97,'one sweep geometry for rectangular live preview, saved stroke and SVG after release');
   window.summary={sizes,liveScores,measured,scrollSteps:stages.length,scrolledPages:new Set(previousPages).size};
 };
 run().then(()=>fetch('/result',{method:'POST',body:JSON.stringify(window.summary)}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-ink-hover-'));
let client,serial=0;
async function cdp(){
  if(client)return client;
  const portFile=join(dir,'profile','DevToolsActivePort');
  let port;for(let i=0;i<80&&!port;i++){try{[port]=String(await readFile(portFile)).split('\n');}catch{await new Promise(r=>setTimeout(r,30));}}
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const socket=new WebSocket(pages.find(page=>page.type==='page'&&page.url.startsWith('http://127.0.0.1:')).webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',fail,{once:true});});
  const pending=new Map();
  socket.addEventListener('message',e=>{const out=JSON.parse(e.data),job=pending.get(out.id);if(!job)return;pending.delete(out.id);clearTimeout(job.timer);if(out.error)job.fail(Error(out.error.message));else job.ok(out.result);});
  client={send(method,params){return new Promise((ok,fail)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);fail(Error('CDP timeout'));},5000);
    pending.set(id,{ok,fail,timer});socket.send(JSON.stringify({id,method,params}));});},close:()=>socket.close()};
  return client;
}
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{
  if(req.url==='/native'){
    try{const data=[];for await(const chunk of req)data.push(chunk);const event=JSON.parse(Buffer.concat(data).toString());
        const {send}=await cdp();await send('Input.dispatchMouseEvent',{type:event.type,...event.data});res.end('ok');}
    catch(e){res.writeHead(500).end(String(e));}return;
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
  const proc=spawn(browser,['--headless','--window-size=1020,820','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-features=HeliumNoise','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  let observed;
  try{const raw=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),45000))]);
    assert(raw.startsWith('{'),raw);observed=JSON.parse(raw);
  }
  finally{clearTimeout(stop);client?.close();proc.kill();await closed.catch(()=>{});}
  console.log('PASS native plain wheel stationary tip, true nib footprints and live-ink commit parity:',JSON.stringify(observed));
}finally{server.close();await rm(dir,{recursive:true,force:true});}
