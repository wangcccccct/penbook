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
    export const Platform={isDesktopApp:true,isIosApp:false,isAndroidApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=String.raw`
 import {DEFAULTS} from './src/main';
 import {Platform} from 'obsidian';

 import {PenbookView} from './src/view'; import {DEFAULT_INK,newPage,stroke,item} from './src/model';
 import {latchRuler,projectRulerStroke,rulerGeometry,RULER_DEPTH} from './src/ruler';
 import {zoomArea,zoomProjection} from './src/writing-zoom'; import {projectPoint} from './src/pen-input';
 import {itemSvg} from './src/svg-export';
 import {detectScratch} from './src/scratch-gesture';
 import {scribbleTextGeometry} from './src/text-scratch';
 import {scribbleToScreen} from './src/scribble-target';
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
 Node.prototype.instanceOf=function(kind){return this instanceof kind;};

 const pointer=(el,type,id,x,y,pressure=.5,kind='pen',ts=1000)=>{
   const e=new PointerEvent(type,{pointerId:id,isPrimary:true,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerType:kind,bubbles:true,cancelable:true,pressure});
   Object.defineProperty(e,'timeStamp',{value:ts});
   el.dispatchEvent(e);
 };
 const run=async()=>{
   const calls=[],config={enabled:true,allowIOS:false,externalScratch:false,url:'https://ink.fixture.invalid',mode:'recognizer',auth:{method:'none'},language:'zh_CN'};
   let label='surround',pending,handwriting='新字',failure=false;
   const native=window.fetch.bind(window);
   const enc=new TextEncoder(),dec=new TextDecoder(),decode=v=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
   const b64=v=>btoa(String.fromCharCode(...v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
   const key=b64(new Uint8Array(32).fill(11));
   const android={enabled:true,url:'http://127.0.0.1:39124',keyRef:'synthetic-ink',recognitionLocale:'zh-Hani-CN',gestureLocale:'zh-Hani-CN-x-gesture'};
   const aes=await crypto.subtle.importKey('raw',decode(key),{name:'AES-GCM'},false,['encrypt','decrypt']);
   const androidCalls=[];
   window.fetch=async(url,options)=>{
     if(String(url).startsWith('http://127.0.0.1:39124/')){
       check(options.targetAddressSpace==='loopback'&&options.redirect==='error','paired transport uses loopback');
       const box=JSON.parse(options.body),decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(box.nonce),additionalData:enc.encode('penbook-ink-v1:request'),tagLength:128},aes,decode(box.ciphertext));
       const request=JSON.parse(dec.decode(decoded));androidCalls.push(request);
       const payload={contentType:request.contentType,model:request.locale,candidates:[{label:request.contentType==='Gesture'?'caret:below':'手写'}]};
       const iv=crypto.getRandomValues(new Uint8Array(12));
       const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('penbook-ink-v1:response:'+box.nonce),tagLength:128},aes,enc.encode(JSON.stringify(payload)));
       return new Response(JSON.stringify({nonce:b64(iv),ciphertext:b64(new Uint8Array(encrypted))}),{headers:{'Content-Type':'application/json'}});
     }
     if(!String(url).startsWith('https://ink.fixture.invalid/'))return native(url,options);
     const body=JSON.parse(options.body);
     calls.push(body);
     if(pending)await pending;
     if(failure)throw Error('mock outage');
     if(body.contentType==='Gesture')return new Response(JSON.stringify({type:'Gesture',gestures:[{type:label}]}),{headers:{'Content-Type':'application/vnd.myscript.jiix'}});
     return new Response(handwriting,{headers:{'Content-Type':'text/plain'}});
   };
   const content=el('div');document.body.append(content);
   const app={scope:{},workspace:{},loadLocalStorage:id=>id==='penbook-android-ink-v1'?android:config,secretStorage:{getSecret:()=>key},keymap:{pushScope(){},popScope(){}}};
   const view=new PenbookView({app,contentEl:content},{settings:{...DEFAULTS,inkProfiles:{fountain:{autoShape:false}}}});
   app.workspace.getActiveViewOfType=()=>view;
   view.valid=true;view.layout='single';view.root=content.createDiv('pb-root');view.root.style.cssText='width:690px;height:670px';
   view.contextRow=view.root.createDiv('pb-context-row');view.contextWrap=view.contextRow.createDiv('pb-context-wrap');view.contextEl=view.contextWrap.createDiv('pb-toolbar');
   view.stage=view.root.createDiv('pb-stage');view.pagesEl=view.stage.createDiv('pb-pages');
   view.drawSidebar=()=>{};view.drawFooter=()=>{};view.updateSelectionBar=()=>{};view.updateHistory=()=>{};view.drawContext=()=>{};view.render=()=>{};
   const bookPage=view.book.pages[0];Object.assign(bookPage,{width:500,height:580,paper:'blank',color:'#fafafa'});
   const surface=()=>view.surfaces[0],button=(host,name)=>[...host.querySelectorAll('button')].find(b=>b.textContent===name);
   const initial=text=>({...item('text',56,48,330,144,'#26374e'),font:'sans-serif',fontSize:46,text,lineHeight:1.28});
   const seed=async(...items)=>{view.inlineEditor?.finish(false);view.cancelScribble();bookPage.items=items;view.undoStack=[];view.redoStack=[];view.drawPages();await wait(()=>!!surface()?.visible&&surface().backgroundReady,'surface available');await tick();};
   const layout=o=>scribbleTextGeometry(document,o,surface().vectorInk.textSource(o)??undefined);
   const withPage=(x,y,o)=>scribbleToScreen(x,y,surface().sheet.getBoundingClientRect(),bookPage,o);
   const blob=()=>document.querySelector('.pb-scribble-panel:not([inert])');
   const fire=(id,ps,opts={})=>{
     const el=opts.el??surface().ui;
     pointer(el,'pointerdown',id,ps[0].x,ps[0].y,.4,'pen',1000+id*100);
     for(let i=1;i<ps.length;i++)pointer(el,'pointermove',id,ps[i].x,ps[i].y,.45,'pen',1000+id*100+i);
     if(!opts.hold){const last=ps.at(-1);pointer(el,opts.cancel?'pointercancel':'pointerup',id,last.x,last.y,0,'pen',1400+id*100);}
   };
   const oval=(g,o)=>{
     const midX=(g.left+g.right)/2,midY=(g.top+g.bottom)/2,rx=(g.right-g.left)*.54+5,ry=(g.bottom-g.top)*.75+5;
     return Array.from({length:41},(_,i)=>{const a=i/40*2*Math.PI;return withPage(midX+rx*Math.cos(a),midY+ry*Math.sin(a),o);});
   };
   view.tool='pen';view.scribbleProvider='iink';
   const first=initial('AB 中文 é🙂');
   await seed(first);
   fire(1,[withPage(60,420),withPage(63,431),withPage(78,441)]);
   check(bookPage.items.length===2&&calls.length===0,'normal pen has ink and no Scribble requests');
   view.tool='text';
   let object=initial('中文 Text');
   await seed(object);
   let geo=layout(object);
   check(geo.glyphs.length>=6,'actual rendered CN/Latin shape boxes');
   const word=geo.glyphs.slice(0,2);
   const g={left:word[0].left,right:word[1].right,top:word[0].top,bottom:word[0].bottom};
   fire(2,oval(g,object));
   await wait(()=>document.activeElement?.classList.contains('pb-inline-text'),'circle must focus a real textarea; '+calls.length);
   let input=document.activeElement;
   check(input.value.slice(input.selectionStart,input.selectionEnd)==='中文','real selected substring '+[input.selectionStart,input.selectionEnd,input.value]);
   check(calls[0].contentType==='Gesture'&&!JSON.stringify(calls[0]).includes('中文')&&Object.keys(calls[0].strokes[0]).join()==='x,y','new ink only');
   input.setRangeText('猫',input.selectionStart,input.selectionEnd,'end');
   input.dispatchEvent(new InputEvent('input',{bubbles:true}));
   input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',metaKey:true,bubbles:true,cancelable:true}));
   check(object.text==='猫 Text','replace selected exact UTF-16 text');
   await view.undo();check(view.book.pages[0].items[0].text==='中文 Text','real replacement undo');

   object=initial('中文 Text');view.book.pages[0]=bookPage;view.tool='text';await seed(object);
   geo=layout(object);
   const a=geo.glyphs[0],cy=(a.top+a.bottom)/2;
   label='scratch';
   const line=Array.from({length:17},(_,i)=>withPage(a.left+(a.right-a.left)*(i%2?.86:.15),cy+(i-8)*.12,object));
   fire(3,line);
   await wait(()=>object.text==='文 Text','scratch only first real character; '+object.text);
   check(view.undoStack.length===1,'scratch is one history item');

   object=initial('一个完整段落');await seed(object);
   const blank=withPage(240,350);
   fire(4,[blank],{hold:true});
   await wait(()=>!!blob(),'hold opens inline pad');
   check(bookPage.items.length===1&&calls.length===2,'hold sends nothing and inserts nothing');
   const host=blob(),pad=host.querySelector('canvas'),r=pad.getBoundingClientRect();
   fire(5,[{x:r.left+15,y:r.top+20},{x:r.left+32,y:r.top+40},{x:r.left+59,y:r.top+20}],{el:pad});
   button(host,'识别').click();
   await wait(()=>!host.querySelector('textarea').hidden,'manual recognition preview');
   check(bookPage.items.length===1&&host.querySelector('textarea').value==='新字','preview has not modified document');
   check(Object.keys(calls.at(-1).strokes[0]).join()==='x,y'&&!JSON.stringify(calls.at(-1)).includes('一个完整段落'),'provider gets only pad stroke');
   button(host,'使用这段文字').click();
   check(bookPage.items.length===2&&bookPage.items[1].text==='新字','confirmation inserts a real text item');
   check(view.undoStack.length===1,'insertion is one edit');

   await seed(initial('取消保留'));
   fire(6,[withPage(200,330)],{hold:true});await wait(()=>!!blob(),'second hold opens');
   button(blob(),'关闭').click();
   check(bookPage.items.length===1&&!blob(),'close creates no blank object');
   fire(7,[withPage(140,350),withPage(148,359)],{cancel:true});
   check(bookPage.items.length===1&&!blob(),'pointer cancel makes no mutation');

   await seed(initial('旧字保留'));
   fire(8,[withPage(230,368),withPage(265,397),withPage(250,418)]);
   await wait(()=>!!blob(),'direct handwriting goes to the nearby preview pad');
   check(calls.at(-1).contentType==='Text','empty-space stroke does not ask gesture classifier');
   failure=true;const failed=blob();button(failed,'识别').click();
   await wait(()=>failed.innerText.includes('可以重试'),'failed request explicitly retains original strokes');
   check(bookPage.items.length===1&&!button(failed,'识别').disabled,'failed strokes are retryable');
   failure=false;button(failed,'识别').click();
   await wait(()=>!failed.querySelector('textarea').hidden,'retry with same new strokes');

   const count=calls.length;
   await seed(initial('甲乙'));
   const prev=layout(bookPage.items[0]).glyphs[0];
   let resolve;pending=new Promise(ok=>resolve=ok);label='surround';
   fire(9,oval(prev,bookPage.items[0]));
   await wait(()=>calls.length>count,'delayed external classifier');
   view.cancelScribble();resolve();pending=undefined;await tick();
   check(bookPage.items[0].text==='甲乙'&&!blob()&&!document.querySelector('.pb-inline-text'),'cancelled response never focuses or edits');

   view.zoom=1.2;
   const wrap={...initial('第一行\n第二行 Test'),fontSize:35};
   await seed(wrap);const wrapped=layout(wrap),group=wrapped.glyphs.filter(g=>g.line===1).slice(0,2);
   fire(10,oval({left:group[0].left,right:group[1].right,top:group[0].top,bottom:group[0].bottom},wrap));
   await wait(()=>document.activeElement?.classList.contains('pb-inline-text'),'second display line has real selected text');
   input=document.activeElement;
   check(input.value.slice(input.selectionStart,input.selectionEnd)==='第二','zoom and second wrapped row stay exact: '+input.value.slice(input.selectionStart,input.selectionEnd));
   view.inlineEditor?.finish(false);
   const top={...initial('甲'),x:50,y:40,w:85,bw:85,h:80,bh:80},near={...initial('乙'),x:116,y:40,w:90,bw:90,h:80,bh:80};
   await seed(top,near);
   const one=layout(top).glyphs[0],two=layout(near).glyphs[0];
   const groupAcross={left:one.left,right:near.x-top.x+two.right,top:Math.min(one.top,two.top),bottom:Math.max(one.bottom,two.bottom)};
   fire(11,oval(groupAcross,top));await wait(()=>!!blob(),'across distinct boxes keeps strokes without selecting one');
   check(!document.querySelector('.pb-inline-text')&&top.text==='甲'&&near.text==='乙','never enlarge or choose an arbitrary object across boxes');
   view.cancelScribble();
   Platform.isDesktopApp=false;Platform.isAndroidApp=true;view.scribbleProvider='android';view.zoom=.8;
   const edit=initial('ABC');await seed(edit);
   const stop=layout(edit).carets.find(p=>p.pos===1);check(stop,'real caret after A');
   fire(12,[withPage(stop.x-13,stop.y+18,edit),withPage(stop.x-5,stop.y+7,edit),withPage(stop.x,stop.y,edit),withPage(stop.x+6,stop.y+8,edit),withPage(stop.x+13,stop.y+18,edit)]);
   await wait(()=>!!blob(),'paired Android caret opens actual Penbook pad');
   check(androidCalls[0].contentType==='Gesture'&&!JSON.stringify(androidCalls[0]).includes('ABC'),'no old text in decrypted Android gesture');
   const ap=blob(),ar=ap.querySelector('canvas').getBoundingClientRect();
   check(button(ap,'识别').disabled,'insertion mark is not itself sent as the handwritten content');
   fire(13,[{x:ar.left+15,y:ar.top+20},{x:ar.left+50,y:ar.top+47}],{el:ap.querySelector('canvas')});
   button(ap,'识别').click();await wait(()=>!ap.querySelector('textarea').hidden,'paired Android text preview');
   check(edit.text==='ABC'&&androidCalls[1].contentType==='Text'&&!JSON.stringify(androidCalls[1]).includes('ABC'),'Android preview submits new ink only');
   button(ap,'使用这段文字').click();
   check(edit.text==='A手写BC'&&view.undoStack.length===1,'authenticated caret insertion targets the exact position without extra spaces: '+edit.text);
   view.cancelScribble();view.releaseSurfaces();await view.pdfs.clear();
 };
 window.addEventListener('error',e=>fetch('/result',{method:'POST',body:e.error?.stack??e.message}));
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
  console.log('PASS Penbook-only Scribble: native circle selection/replacement, zoom and wrapped row, isolated drawing, exact scratch/undo, local hold, preview/retry, and paired Android caret insertion.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
