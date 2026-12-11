/* Mac headless Chromium only. Host DOM shims; real Penbook view/input/render and PDF.js. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip highlight readability browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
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
 import {PenbookView} from './src/view'; import {newPage,encode,parseBook} from './src/model'; import { PDFDocument, StandardFonts,rgb } from 'pdf-lib';
 import PenbookPlugin from './src/main';
 const check=(ok,msg)=>{if(!ok)throw Error(msg);};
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
   let current;const app={scope:{},workspace:{on(){},getActiveViewOfType:()=>current},vault:{on(){}},loadLocalStorage:()=>null};
   const launch=async()=>{
     const content=el('div');content.style.cssText='width:880px;height:380px;--interactive-accent:blue';document.body.append(content);
     const plugin=new PenbookPlugin(app,{value:{},writes:0});await plugin.onload();const v=new PenbookView({app,contentEl:content},plugin);
     current=v;v.drawSidebar=()=>{};v.valid=true;v.zoom=1;v.layout='single';return v;
   };
   const view=await launch(),scan=createEl('canvas');scan.width=260;scan.height=160;
   const ctx=scan.getContext('2d');ctx.fillStyle='#eeeeee';ctx.fillRect(0,0,260,160);
   // Synthetic outlined broad I: 6 px gray scanned edge plus solid black interior.
   ctx.fillStyle='#808080';ctx.fillRect(89,34,32,79);ctx.fillRect(74,34,62,20);ctx.fillRect(74,93,62,20);
   ctx.fillStyle='#151515';ctx.fillRect(95,40,20,67);ctx.fillRect(80,40,50,8);ctx.fillRect(80,99,50,8);
   ctx.fillStyle='#b05d5d';ctx.fillRect(150,55,24,48);
   const pdf=await PDFDocument.create(),image=await pdf.embedPng(scan.toDataURL('image/png'));
   pdf.addPage([260,160]).drawImage(image,{x:0,y:0,width:260,height:160});
   const native=pdf.addPage([260,160]),font=await pdf.embedFont(StandardFonts.HelveticaBold);
   native.drawText('PDF text',{x:78,y:74,font,size:27,color:rgb(.08,.08,.08)});
   view.book.resources.scan={type:'pdf',mime:'application/pdf',name:'synthetic.pdf',data:encode(await pdf.save())};
   const p=Object.assign(newPage('blank'),{width:260,height:160,background:{resource:'scan',page:0}});view.book.pages=[p];view.render();
   const surface=()=>view.surfaces.find(s=>s.page===view.page);
   await wait(()=>surface()?.backgroundReady,'scan loaded');
   const sourceText=await view.pdfs.withDocument('scan',view.book,async(pdf)=>(await (await pdf.getPage(1)).getTextContent()).items);
   check(sourceText.length===0,'scan must have no text layer or hidden OCR');
   await tick();
   // The screenshot must sample a genuine page canvas + live overlay, not a reconstructed compositor.
   const samples=[['paper',40,75],['gray',92,75],['dark',100,75],['colored',160,75]];
   const pixels=s=>samples.map(([n,x,y])=>[n,...s.getContext('2d').getImageData(x,y,1,1).data]);
   function shot(name){
     const r=surface().sheet.getBoundingClientRect();
     return fetch('/shot',{method:'POST',body:JSON.stringify({name,coords:samples.map(([n,x,y])=>[n,r.x+x,r.y+y])})}).then(r=>r.json());
   }
   const value=await view.pdfs.canvas(p,view.book,view.renderer,1,'background');
   const base=pixels(value);
   const rect=${process.env.PENBOOK_TEST_RECT_HIGHLIGHTER==='1'};
   view.pen='highlighter';view.penNib=rect?'flat':'round';view.width=24;view.color='#e53935';
   const send=(k,x)=>{const r=surface().sheet.getBoundingClientRect();pointer(surface().ui,k,10,r.left+x,r.top+75,.5,'pen');};
   send('pointerdown',20);send('pointermove',210);await tick();const live=await shot('live');
   send('pointerup',215);await wait(()=>p.items.length===1,'committed');
   await tick();const committed=await shot('committed');
   if(rect)check(p.items[0].rectHighlighter===true,'actual flat rectangle brush selected, not round compatibility');
   else check(!p.items[0].rectHighlighter,'round highlight remains legacy-compatible');
   const first=p.items[0];
   // A deliberate retrace within one gesture still represents a single marker pass.
   p.items.length=0;view.repaint();await tick();
   send('pointerdown',20);send('pointermove',210);send('pointermove',20);send('pointermove',210);
   await tick();const foldedLive=await shot('foldedLive');
   send('pointerup',215);await wait(()=>p.items.length===1,'folded commit');await tick();
   const folded=await shot('folded');
   check(p.items[0].points.length>=4,'real folded stroke, not collapsed by a straight-line option');
   p.items[0]=first;view.repaint();await tick();
   const png=await view.pdfs.canvas(p,view.book,view.renderer,1);
   const decoded=new Image();decoded.src=png.toDataURL('image/png');await decoded.decode();
   const pngDecoded=createEl('canvas');pngDecoded.width=260;pngDecoded.height=160;pngDecoded.getContext('2d').drawImage(decoded,0,0);
   const exported=await view.pdfs.export(view.book,[p],view.renderer,'all');
   view.book.resources.export={type:'pdf',mime:'application/pdf',name:'export.pdf',data:encode(exported)};
   const pdfPixels=pixels(await view.pdfs.canvas({...p,items:[],background:{resource:'export',page:0}},view.book,view.renderer,1));
   const nativePage={...p,items:p.items,background:{resource:'scan',page:1}};
   const nativeCanvas=await view.pdfs.canvas(nativePage,view.book,view.renderer,1);
   const nativeBare=await view.pdfs.canvas(nativePage,view.book,view.renderer,1,'background');
   const glyphs=(c)=>{const a=c.getContext('2d').getImageData(78,64,80,22).data;let count=0;for(let i=0;i<a.length;i+=4)if(Math.max(a[i],a[i+1],a[i+2])<65)count++;return count;};
   const reopen=parseBook(JSON.stringify(view.book));
   check(Boolean(reopen.pages[0].items[0].rectHighlighter)===rect,'the selected geometry survives reopen');
   const roundTrip=pixels(await view.pdfs.canvas(reopen.pages[0],reopen,view.renderer,1));
   const report={rect,base,live,committed,foldedLive,folded,png:pixels(pngDecoded),pdf:pdfPixels,reopened:roundTrip,nativeDarkGlyphs:[glyphs(nativeBare),glyphs(nativeCanvas)]};
   const lab=(rows,key)=>rows.find(r=>r[0]===key).slice(1,4),luma=([r,g,b])=>.2126*r+.7152*g+.0722*b;
   for(const image of [live,committed,foldedLive,folded,report.png,report.pdf,roundTrip]){
     check(image.every((row,i)=>row.slice(1).every((v,j)=>Math.abs(committed[i][j+1]-v)<=3)),'preview/export semantic parity');
     const before=luma(lab(base,'paper'))-luma(lab(base,'gray')),after=luma(lab(image,'paper'))-luma(lab(image,'gray'));
     check(after/before>.68,'gray contour contrast retained: '+JSON.stringify(image));
     check(luma(lab(image,'dark'))<=luma(lab(base,'dark'))+3,'body not brightened/obscured');
     check(luma(lab(image,'paper'))<luma(lab(base,'paper'))-12,'highlight actually visible');
   }
   // Different colors retain a dark contour. Preserve exact per-application multiplicative overlap.
   const colors=['#faf125','#292860'];
   const colorCases=[];
   for(const color of colors){
     const first={...p.items[0],color},second={...first,id:first.id+'-repeat'};
     const one=pixels(await view.pdfs.canvas({...p,items:[first]},view.book,view.renderer,1));
     const two=pixels(await view.pdfs.canvas({...p,items:[first,second]},view.book,view.renderer,1));
     for(const [i,actual] of [one,two].entries()){
       const amount=i+1;
       for(const [name]of base){
         const source=color.slice(1).match(/../g).map(h=>parseInt(h,16)),expected=lab(base,name).map((v,j)=>Math.round(v*(.7+.3*source[j]/255)**amount));
         check(lab(actual,name).every((v,j)=>Math.abs(v-expected[j])<=3),'same/opposed color composition order '+JSON.stringify({actual,expected,color,amount}));
       }
     }
     colorCases.push({color,one,two});
   }
   report.colorCases=colorCases;
   check(nativeBare&&report.nativeDarkGlyphs[0]>0&&report.nativeDarkGlyphs[1]>=report.nativeDarkGlyphs[0],'vector PDF glyphs remain readable');
   return report;
 };
 run().then(value=>fetch('/result',{method:'POST',body:JSON.stringify(value)}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-hi-reading-'));
let result;const done=new Promise(ok=>result=ok);
let cdpBase;
const server=createServer(async(req,res)=>{
  if(req.url==='/shot'){
    try{
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const {coords}=JSON.parse(Buffer.concat(chunks));
      let port;
      for(let i=0;i<100&&!port;i++){try{[port]=(await readFile(join(dir,'profile','DevToolsActivePort'),'utf8')).split('\n');}catch{await new Promise(ok=>setTimeout(ok,25));}}
      const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json(),tab=tabs.find(t=>t.url===cdpBase);
      const ws=new WebSocket(tab.webSocketDebuggerUrl);
      const data=await new Promise((ok,fail)=>{
        const tm=setTimeout(()=>fail(Error('Screenshot timed out')),7000);
        ws.onopen=()=>ws.send(JSON.stringify({id:1,method:'Page.captureScreenshot',params:{format:'png'}}));
        ws.onerror=()=>{clearTimeout(tm);fail(Error('CDP failed'));};
        ws.onmessage=e=>{const r=JSON.parse(e.data);if(r.id===1){clearTimeout(tm);if(r.error)fail(Error(r.error.message));else ok(r.result.data);}};
      }).finally(()=>ws.close());
      const image=await loadImage(Buffer.from(data,'base64')),ctx=createCanvas(image.width,image.height).getContext('2d');ctx.drawImage(image,0,0);
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify(coords.map(([label,x,y])=>[label,...ctx.getImageData(Math.round(x),Math.round(y),1,1).data])));
    }catch(error){res.writeHead(500).end(JSON.stringify({error:String(error)}));}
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
  cdpBase=url;const proc=spawn(browser,['--headless','--remote-debugging-port=0','--force-device-scale-factor=1','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-features=HeliumNoise','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{const value=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]);assert.ok(value.startsWith('{'),value);console.log(value);}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS scanned text contrast while drawing, commit, PNG, PDF and reopened appearance.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
