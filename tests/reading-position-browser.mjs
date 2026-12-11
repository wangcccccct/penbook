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
if(!browser){console.log('Skip reading position browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;this.leaf=leaf;}registerEvent(){}registerDomEvent(el,k,f){el.addEventListener(k,f);}register(){}async onUnloadFile(){}}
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
 import {PenbookView} from './src/view';
 import {documentBackend} from './src/storage-v2/bridge';
 import PenbookPlugin from './src/main';
 import {TFile} from 'obsidian';
 import {Library} from './src/library';
 import {newBook,newPage} from './src/model';
 import {readingPosition,clearReadingPositions,explicitReadingOpen,rememberReadingPosition,readingEpoch} from './src/reading-position';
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
   const local=new Map(),listeners=new Map(),vaultEvents=new Map();
   const bus=target=>({on(name,fn){const a=target.get(name)??[];a.push(fn);target.set(name,a);return {};},fire(name,...args){for(const f of target.get(name)??[])f(...args);}});
   const localWrites=[],vaultWrites=[],files=[];
   let active;
   const workspace={...bus(listeners),getActiveViewOfType:()=>active?.view};
   const activate=tab=>{active=tab;workspace.fire('active-leaf-change',tab);};
   const vault={...bus(vaultEvents),read:async f=>f.source,readBinary:async()=>new TextEncoder().encode('penbook').buffer,getFileByPath:path=>files.find(x=>x.path===path),getFiles:()=>files,process(...args){vaultWrites.push(args);throw Error('unexpected note write');}};
   const app={scope:{},workspace,vault,loadLocalStorage:key=>structuredClone(local.get(key)),saveLocalStorage:(key,data)=>{localWrites.push(data);local.set(key,structuredClone(data));}};
   const state={value:{library:{keepHistory:false}},writes:0},plugin=new PenbookPlugin(app,state);await plugin.onload();
   const book=newBook('Synthetic only');book.pages=Array.from({length:8},(_,i)=>({...newPage('blank'),id:'pg-'+i,width:820+i*32,height:1150+i*30}));
   const file=Object.assign(new TFile(),{path:'fixture/Book.penbook',basename:'Book',extension:'penbook',stat:{size:100,mtime:1},source:JSON.stringify(book)});files.push(file);
   const made=[];
   const viewOf=async({layout='continuous',hidden=false,zoom=.8,deep=false,docFile=file,owner=plugin,reuse}={})=>{
     if(reuse){
       const old=reuse.view;await old.onUnloadFile(old.file);old.file=docFile;
       await old.onLoadFile(docFile);return reuse;
     }
     const panel=el('div');panel.style.cssText='width:720px;height:510px';if(hidden)panel.hidden=true;document.body.append(panel);
     const leaf={app,contentEl:panel},view=new PenbookView(leaf,owner);leaf.view=view;view.drawSidebar=()=>{};
     view.file=docFile;view.layout=layout;view.zoom=zoom;made.push(leaf);if(!hidden)activate(leaf);
     await view.onOpen();
     const release=deep?explicitReadingOpen(leaf,docFile.path):undefined;
     try{await view.onLoadFile(docFile);if(deep){check(view.index===0,'explicit route bypasses reading cache before first render');view.goToId('pg-2');}}finally{release?.();}
     return leaf;
   };
   if(${process.argv.includes('--mobile-v2')}) {
     const fs=new Map();let clock=10;const mk=b=>({b:new Uint8Array(b).slice(),time:++clock});const adapter={
       stat:async p=>fs.has(p)?{type:'file',size:fs.get(p).b.length,mtime:fs.get(p).time}:null,exists:async p=>fs.has(p),
       readBinary:async p=>fs.get(p).b.slice().buffer,writeBinary:async(p,b)=>{if(fs.has(p))throw Error('overwrite');fs.set(p,mk(b));},
       rename:async(a,b)=>{if(fs.has(b))throw Error('collision');fs.set(b,fs.get(a));fs.delete(a);},remove:async p=>fs.delete(p),
       appendBinary:async(p,b)=>{const prev=fs.get(p).b,out=new Uint8Array(prev.length+b.byteLength);out.set(prev);out.set(new Uint8Array(b),prev.length);fs.set(p,mk(out));}
     };vault.adapter=adapter;vault.readBinary=f=>adapter.readBinary(f.path);
     await documentBackend(app).createDoc(file.path,book);file.stat=await adapter.stat(file.path);
     const leaf=await viewOf({layout:'single'}),v=leaf.view;check(v.valid&&v.store,'actual mobile open V2: '+leaf.contentEl.textContent);
     const surf=v.surfaces.find(s=>s.page===v.page);await wait(()=>surf.visible&&surf.ui.width>1,'surface');
     const bounds=surf.ui.getBoundingClientRect(),paint=(type,i)=>pointer(surf.ui,type,23,bounds.left+90+i*12,bounds.top+80+i*3);
     paint('pointerdown',0);paint('pointermove',1);paint('pointerup',2);await wait(()=>v.page.items.length===1,'ink');
     const id=v.page.items[0].id;await v.onUnloadFile(file);await v.onLoadFile(file);
     check(v.valid&&v.page.items.length===1&&v.page.items[0].id===id,'saved stroke survives actual mobile-mode close/open');
     await v.onUnloadFile(file);return;
   }
   const viewport=v=>v.readingViewport();
   const pose=(v,id)=>{
      const sheet=v.surfaces.find(x=>x.page.id===id)?.sheet,rect=sheet?.getBoundingClientRect(),vp=viewport(v);
      if(!rect||!vp)return;
      return {x:(vp.left-rect.left)/rect.width,y:(vp.top-rect.top)/rect.height};
   };
   const pan=async(v,id,x,y)=>{
      const sheet=v.surfaces.find(s=>s.page.id===id)?.sheet;
      const rect=sheet.getBoundingClientRect(),vp=viewport(v);
      v.stage.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:15}));
      v.stage.scrollTo({left:Math.max(0,v.stage.scrollLeft+rect.left+rect.width*x-vp.left),top:Math.max(0,v.stage.scrollTop+rect.top+rect.height*y-vp.top),behavior:'instant'});
      await tick();
   };
   let leaf=await viewOf(),v=leaf.view;
   await pan(v,'pg-2',.16,.26);v.flushReadingPosition();
   check(readingPosition(app,file.path)?.pageId==='pg-2','independent device resume defaults on even when history is off');
   check(!plugin.settings.library.keepHistory&&!state.value.library.recent?.length,'default resume never turns on recent history');
   const privacy=new Library(plugin);privacy.open();
   const findCheckbox=(modal,label)=>[...modal.contentEl.querySelectorAll('label')].find(x=>x.textContent===label)?.control;
   const historyToggle=findCheckbox(privacy,'保留最近打开和已使用的搜索词'),resumeToggle=findCheckbox(privacy,'记住上次阅读位置');
   check(historyToggle&&!historyToggle.checked&&resumeToggle?.checked,'separate checked states and accessible labels');
   historyToggle.click();plugin.rememberLibrarySearch('synthetic query');
   historyToggle.click();
   check(!plugin.settings.library.keepHistory&&!plugin.settings.library.terms.length&&resumeToggle.checked&&readingPosition(app,file.path)?.pageId==='pg-2','disabling history clears only recent terms/notebooks');
   await pan(v,'pg-3',.06,.1);resumeToggle.click();
   await new Promise(r=>setTimeout(r,400));
   v.flushReadingPosition();check(!readingPosition(app,file.path),'device opt-out clears and blocks queued saves');
   await pan(v,'pg-1',.06,.1);v.flushReadingPosition();
   check(!readingPosition(app,file.path)&&!plugin.settings.library.keepHistory,'turning resume off neither saves a new position nor changes history');
   resumeToggle.click();privacy.close();
   check(!readingPosition(app,file.path),'turning resume back on does not restore old positions');
   await pan(v,'pg-4',.12,.37);
   await wait(()=>readingPosition(app,file.path)?.pageId==='pg-4','debounced continuous page save after user scroll');
   const first=readingPosition(app,file.path);
   check(Math.abs(first.y-.37)<.015&&Math.abs(first.x-.12)<.03,'real normalized 2D anchor '+JSON.stringify(first));
   check(vaultWrites.length===0&&!JSON.stringify(state.value).includes('pg-4'),'no source or plugin sync writes');
   await v.onClose();leaf.contentEl.remove();

   // Stable ID survives reordering; a hidden split restores only on measuring.
   const re=structuredClone(book);[re.pages[1],re.pages[4]]=[re.pages[4],re.pages[1]];file.source=JSON.stringify(re);
   leaf=await viewOf({hidden:true,zoom:.62});v=leaf.view;
   for(let i=0;i<7;i++)await tick();
   check(v.page.id==='pg-4'&&v.stage.clientWidth===0,'page identity chosen before background layout');
   leaf.contentEl.hidden=false;activate(leaf);
   await wait(()=>Math.abs(pose(v,'pg-4')?.y-first.y)<.02,'hidden split restoration retries with measured page');
   check(v.index===1,'stable ID beats old index after reorder');
   await v.onClose();leaf.contentEl.remove();

   // The explicit deep link cannot inherit the stored offset, even before loading.
   leaf=await viewOf({deep:true});v=leaf.view;
   await wait(()=>v.page.id==='pg-2','explicit link owns page selection');
   await wait(()=>Math.abs(pose(v,'pg-2')?.y??1)<.095,'explicit link settles near target without old scroll anchor');
   await v.onClose();leaf.contentEl.remove();

   // If a page is removed, clamp index and reset intra-page scroll.
   rememberReadingPosition(app,file.path,{...first,index:99},readingEpoch(app));
   re.pages=re.pages.filter(p=>p.id!=='pg-4');file.source=JSON.stringify(re);
   leaf=await viewOf({layout:'single'});v=leaf.view;
   await wait(()=>v.page.id===re.pages.at(-1).id,'removed ID index fallback (single, clamp)');
   check(Math.abs(pose(v,v.page.id)?.y??1)<.01,'removed page does not inherit its offset');
   await pan(v,v.page.id,0,.42);v.flushReadingPosition();
   const single=readingPosition(app,file.path);
   check(single?.y>.38,'single page independent vertical scroll recorded');
   await v.onClose();leaf.contentEl.remove();

   // A spread and a horizontal continuous view both keep legit visible anchors.
   plugin.settings.scrollDirection='horizontal';
   rememberReadingPosition(app,file.path,{pageId:'pg-5',index:0,x:.20,y:.23},readingEpoch(app));
   leaf=await viewOf({layout:'spread'});v=leaf.view;
   await wait(()=>v.page.id==='pg-5'&&Math.abs(pose(v,'pg-5')?.y-.23)<.018,'spread restores selected page and Y');
   await v.onClose();leaf.contentEl.remove();
   leaf=await viewOf();v=leaf.view;
   await wait(()=>v.page.id==='pg-5'&&Math.abs(pose(v,'pg-5')?.x-.20)<.02,'horizontal continuous X restoration');

   // Closing a background copy must not override the newer active tab.
   const bg=leaf;await pan(bg.view,'pg-6',.1,.16);const alt=await viewOf();
   check(readingPosition(app,file.path)?.pageId==='pg-6','active handoff captures outgoing visible page before debounce');
   await pan(alt.view,'pg-1',.1,.19);alt.view.flushReadingPosition();
   check(readingPosition(app,file.path)?.pageId==='pg-1','new active tab saves its page');
   await bg.view.onClose();bg.contentEl.remove();
   check(readingPosition(app,file.path)?.pageId==='pg-1','inactive close cannot overwrite newer reading position');

   // Pending samples are invalidated by the actual Library Clear History control.
   await pan(alt.view,'pg-3',.1,.24);
   const library=new Library(plugin);library.open();
   const clear=[...library.contentEl.querySelectorAll('button')].find(b=>b.textContent==='清除历史');
   check(clear&&!clear.disabled&&!plugin.settings.library.keepHistory,'Clear history is actionable with history off');clear.click();
   check(findCheckbox(library,'记住上次阅读位置').checked,'clear does not disable reading position');library.close();
   await new Promise(r=>setTimeout(r,400));alt.view.flushReadingPosition();
   check(!readingPosition(app,file.path),'old queued scroll cannot re-add cleared location');

   await pan(alt.view,'pg-1',.15,.23);alt.view.flushReadingPosition();
   const old=file.path;file.path='Moved/Book.penbook';vault.fire('rename',file,old);
   check(!readingPosition(app,old)&&readingPosition(app,file.path)?.pageId==='pg-1','real rename event remaps on-device data');
   files.splice(files.indexOf(file),1);vault.fire('delete',file);
   alt.view.flushReadingPosition();
   check(!readingPosition(app,file.path)&&vaultWrites.length===0,'deleted active file cannot resurrect a reading record');
   clearReadingPositions(app);activate(undefined);await alt.view.onClose();alt.contentEl.remove();

   // From here writes are to two isolated in-memory fixtures only.
   const a=Object.assign(new TFile(),file,{path:'fixture/A.penbook',source:JSON.stringify(book)});
   const b=Object.assign(new TFile(),file,{path:'fixture/B.penbook',source:JSON.stringify(book)});
   files.push(a,b);
   vault.process=async(f,update)=>{f.source=update(f.source);return f.source;};
   plugin.settings.scrollDirection='vertical';
   plugin.settings.penEnabled=true;
   plugin.settings.penFavorites=[{id:'named',name:'Named fountain',pen:'fountain',color:'#123456',width:5.2,ink:{...plugin.settings.inkProfiles.fountain,autoShape:false,sensitivity:43}}];
   const physicallyDraw=async(v,pointX=125)=>{
     const s=v.surfaces.find(z=>z.page===v.page);
     await wait(()=>s?.visible&&s.ui.width>1,'top synthetic page ready for pen');
     const bounds=s.ui.getBoundingClientRect();
     const emit=(event,i)=>s.ui.dispatchEvent(new PointerEvent(event,{pointerId:20,pointerType:'pen',bubbles:true,button:0,buttons:event==='pointerup'?0:1,pressure:.62,
       clientX:bounds.left+pointX+i*16,clientY:bounds.top+180+i*5}));
     const size=v.page.items.length;
     emit('pointerdown',0);emit('pointermove',1);emit('pointerup',2);
     await wait(()=>v.page.items.length===size+1,'real pointer pipeline persisted ink');v.flushReadingPosition();
   };
   const mode=(v,value)=>{const select=v.footer.querySelector('select');select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));};
   let pane=await viewOf({docFile:a,layout:'single'});v=pane.view;mode(v,'single');
   v.setZoom(1.25);check(v.zoom===1.25,'real zoom set before sampling');
   await v.applyInkFavorite('named');
   await physicallyDraw(v);
   check(readingPosition(app,a.path)?.pen?.presetId==='named','real committed draw records current named preset');
   v.setTool('eraser');v.color='#aabbcc';v.width=10;
   v.goToId('pg-3');await tick();v.flushReadingPosition();
   const inA=readingPosition(app,a.path);
   check(inA?.zoom===1.25&&inA?.pageId==='pg-3'&&inA.pen?.color==='#123456'&&inA.pen.width===5.2&&inA.pen.ink.sensitivity===43,'A keeps actual last used pen, not temporary eraser/UI changes');

   pane=await viewOf({docFile:b,reuse:pane});v=pane.view;
   check(v.zoom===.8&&v.pen==='fountain'&&v.color===plugin.settings.penColor&&v.tool==='pen','same leaf switching notebooks restores real defaults absent records');
   check(v.layout==='continuous','new notebook uses continuous rather than inheriting A layout');
   mode(v,'single');v.setZoom(.66);
   await v.choosePenNib('ballpoint','gel');v.color='#7890ab';v.width=4.6;
   await physicallyDraw(v,220);v.goToId('pg-1');await tick();v.flushReadingPosition();
   const inB=readingPosition(app,b.path);
   check(inB?.zoom===.66&&inB?.pageId==='pg-1'&&inB.layout==='single'&&inB.pen?.ink.nib==='gel'&&!inB.pen.presetId,'B has independent zoom/page/unnamed gel');
   await v.onClose();pane.contentEl.remove();

   // New application + view object over the same persistent map, with an edited preset.
   const app2={...app},newState={value:structuredClone(state.value),writes:0},restarted=new PenbookPlugin(app2,newState);await restarted.onload();
   restarted.settings.penFavorites=plugin.settings.penFavorites.map(x=>({...x,width:21}));
   pane=await viewOf({docFile:a,owner:restarted,layout:'single',deep:true});v=pane.view;
   check(v.page.id==='pg-2'&&v.zoom===1.25&&v.color==='#123456'&&v.width===5.2&&v.activePenFavorite.id==='named','deep link overrides only page; stored brush snapshot wins over edited preset');
   pane=await viewOf({docFile:b,reuse:pane});v=pane.view;
   check(v.page.id==='pg-1'&&v.zoom===.66&&v.pen==='ballpoint'&&v.currentNib==='gel'&&v.width===4.6&&v.layout==='single','B restores all fields in a fresh plugin');
   const changeBefore=JSON.stringify(newState.value);
   const settingsLibrary=new Library(restarted);settingsLibrary.open();
   [...settingsLibrary.contentEl.querySelectorAll('button')].find(b=>b.textContent==='清除历史').click();settingsLibrary.close();
   await pan(v,'pg-1',0,.25);v.flushReadingPosition();
   check(!readingPosition(app,b.path)?.pen&&!readingPosition(app,a.path),'explicit clear never republishes an old pen without using it again');
   check(!changeBefore.includes('#123456')&&!JSON.stringify(newState.value).includes('#7890ab'),'per-book brush data not saved in syncable settings');
   activate(undefined);await v.onClose();pane.contentEl.remove();

   const massive=structuredClone(book);massive.pages=Array.from({length:2000},(_,i)=>({...newPage('blank'),id:'big-'+i}));
   const huge=Object.assign(new TFile(),a,{path:'fixture/Huge.penbook',source:JSON.stringify(massive)});files.push(huge);
   const largeA=await viewOf({docFile:huge});largeA.view.goTo(1500,'instant');largeA.view.setZoom(1.18);
   await wait(()=>readingPosition(app,huge.path)?.pageId==='big-1500','long viewport records virtualized far page');
   await largeA.view.onClose();largeA.contentEl.remove();
   const largeB=await viewOf({docFile:huge});
   await wait(()=>largeB.view.surfaces.some(s=>s.page.id==='big-1500'&&s.visible),'long reopen restores deep page before painting');
   check(largeB.view.zoom===1.18&&largeB.view.surfaces.length<8,'deep resume keeps correct zoom and only nearby pages mounted');
   const stage=largeB.view.stage,rect=stage.getBoundingClientRect();
   for(let i=0;i<12;i++)stage.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,deltaY:-4,clientX:rect.left+350,clientY:rect.top+140}));
   await wait(()=>readingPosition(app,huge.path)?.zoom>1.18,'record settles to the committed trackpad zoom');
   check(Math.abs(readingPosition(app,huge.path).zoom-largeB.view.zoom)<1e-6,'stored zoom equals the committed, not the preview, scale');
   await largeB.view.onClose();largeB.contentEl.remove();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-reading-position-view-'));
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
  if(process.argv.includes('--mobile-v2'))console.log('PASS mobile-mode plug-in onload, V2 open, pen input, save on close, reopen in browser without Node.js');else console.log('PASS real reader restore: sessions, two notebooks, actual used pen+preset/nib, zoom, stable page, explicit jump, local opt-out, clear and rename/delete.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
