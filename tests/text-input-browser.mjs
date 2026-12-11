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
if(!browser){console.log('Skip text input ownership browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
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
    export class SecretComponent{} export class Setting{
      constructor(host){this.row=host.createDiv();}
      setName(name){this.name=name;this.row.createSpan({text:name});return this;}
      addDropdown(fn){const b={addOptions(){return b;},setValue(){return b;},onChange(){return b;}};fn(b);return this;}
      addToggle(fn){const input=this.row.createEl('input',{attr:{type:'checkbox','aria-label':this.name}});
        const field={setValue(value){input.checked=value;return field;},onChange(cb){input.onchange=()=>cb(input.checked);return field;}};
        fn(field);return this;}
    }
    export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=String.raw`
 import {PenbookView} from './src/view';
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
 const run=async()=>{
   let scopes=0;
   const app={scope:{},workspace:{on:()=>{}},vault:{on:()=>{}},keymap:{pushScope:()=>scopes++,popScope:()=>scopes--}};
   const storage={value:{inkProfiles:{fountain:{autoShape:false}}},writes:0};
   const content=el('div');content.style.cssText='width:680px;height:480px';document.body.append(content);
   const plugin=new PenbookPlugin(app,storage);await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);
   view.drawSidebar=()=>{};view.flush=async()=>{};view.valid=true;
   const page=view.book.pages[0];Object.assign(page,{width:880,height:1640,paper:'blank'});
   view.render();await tick();
   const css=(name)=>view.root.querySelector('[aria-label="'+name+'"]');
   const pick=(name)=>css(name).click();
   const editor=()=>document.querySelector('textarea.pb-inline-text');
   const pt=(x,y)=>{const r=view.surfaces[0].sheet.getBoundingClientRect();return [r.left+x*view.zoom,r.top+y*view.zoom];};
   const send=(type,id,x,y,kind='pen')=>pointer(view.surfaces[0].ui,type,id,...pt(x,y),type==='pointerup'?0:.5,kind);
   const tap=(id,x,y,kind)=>{send('pointerdown',id,x,y,kind);send('pointerup',id,x,y,kind);};
   const input=(field,value,composing=false)=>{field.value=value;field.dispatchEvent(new InputEvent('input',{data:value,isComposing:composing,bubbles:true}));};
   const key=(field,key,options={})=>field.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}));
   pick('文本框');tap(1,90,100);await tick();
   let field=editor();check(field&&field===document.activeElement&&scopes===1,'text placement opens a real focused textarea');
   check(field.getBoundingClientRect().width>100&&parseFloat(field.style.minHeight)>20&&!field.hidden,'editor is visible at real dimensions');
   const noInk=page.items.length,undo=view.undoStack.length;
   pointer(field,'pointerdown',2,...pt(110,114),.5,'pen');pointer(field,'pointermove',2,...pt(150,114),.6,'pen');pointer(field,'pointerup',2,...pt(156,114),0,'pen');
   check(!view.gesture&&page.items.length===noInk,'native input pointer sequence never becomes ink');
   field.dispatchEvent(new CompositionEvent('compositionstart'));
   input(field,'nihao',true);
   key(field,'Enter',{ctrlKey:true,isComposing:true});
   check(editor()===field&&page.items.length===noInk,'IME Enter remains native');
   input(field,'你好，Apple Pencil。',true);field.dispatchEvent(new CompositionEvent('compositionend',{data:'你好，Apple Pencil。'}));
   key(field,'Enter',{ctrlKey:true});check(editor()===field,'WebKit ordering fallback ignores immediate key after compositionend');
   await new Promise(ok=>setTimeout(ok,15));
   input(field,'你好，Apple Pencil。\n第二行');
   key(field,'Enter',{ctrlKey:true});await tick();
   check(!editor()&&scopes===0&&page.items.length===1&&page.items[0].text==='你好，Apple Pencil。\n第二行'&&view.undoStack.length===undo+1,'real text commit is one history step');
   pick('文本框');tap(3,100,110);await tick();field=editor();check(field.value.includes('第二行'),'explicit text tool edits hit object instead of creating another');
   const baseline=JSON.stringify(page.items[0]),beforeHeight=page.items[0].h;
   input(field,'取消的内容');key(field,'Escape');
   check(!editor()&&JSON.stringify(page.items[0])===baseline&&view.undoStack.length===undo+1,'cancel does not alter content size or undo');
   tap(4,100,110);field=editor();
   const big=Array.from({length:12},(_,i)=>'日本語 中文 '+i).join('\n');
   input(field,big);
   check(field.getBoundingClientRect().height>beforeHeight*view.zoom+20,'native editor grows to changed content');
   tap(5,420,150);
   const [cx,cy]=pt(420,150);view.surfaces[0].ui.dispatchEvent(new MouseEvent('click',{clientX:cx,clientY:cy,bubbles:true}));
   view.surfaces[0].ui.dispatchEvent(new MouseEvent('dblclick',{clientX:cx,clientY:cy,bubbles:true}));
   await tick();check(!editor()&&page.items.length===1&&page.items[0].text===big&&page.items[0].h>beforeHeight&&view.undoStack.length===undo+2,'canvas handoff commits once, never opens another text box on same click');
   await view.undo();await tick();check(view.page.items[0].h===beforeHeight&&view.page.items[0].text.includes('第二行'),'undo restores both height and text');
   const active=view.page;
   tap(6,100,110);field=editor();input(field,'稳定文本');field.dispatchEvent(new CompositionEvent('compositionstart'));input(field,'稳定文本未完成',true);
   pick('钢笔');await tick();
   check(!editor()&&active.items[0].text==='稳定文本'&&view.tool==='pen'&&scopes===0,'toolbar handoff drops uncommitted IME fallback without stealing pen mode');
   send('pointerdown',7,325,170);send('pointermove',7,379,193);send('pointerup',7,401,196);await tick();
   check(active.items.length===2&&active.items.at(-1).kind==='stroke'&&!editor(),'pen writes normal vector ink');
   const draft=active.items[0];const [x1,y1]=pt(draft.x+8,draft.y+8);
   const dbl=()=>view.surfaces[0].ui.dispatchEvent(new MouseEvent('dblclick',{clientX:x1,clientY:y1,bubbles:true}));
   dbl();check(!editor(),'ink mode never edits a hit text object via incidental double click');
   pick('套索选择');tap(8,draft.x+8,draft.y+8);await tick();
   check(view.selection.has(draft.id)&&!editor(),'lasso selects text without entering native editor');
   const outside=el('input');document.body.append(outside);
   pick('文本框');tap(9,draft.x+8,draft.y+8);field=editor();input(field,'外部焦点');
   outside.focus();await tick();check(!editor()&&document.activeElement===outside&&draft.text==='外部焦点','focus moved to another field and not stolen back');
   tap(10,draft.x+8,draft.y+8);field=editor();input(field,'滚动保留');
   view.lastPen=0;view.stage.scrollTop=120;
   const [sx,sy]=pt(430,240),ui=view.surfaces[0].ui;
   pointer(ui,'pointerdown',11,sx,sy,.5,'touch');pointer(ui,'pointermove',11,sx,sy-35,.5,'touch');pointer(ui,'pointerup',11,sx,sy-35,0,'touch');await tick();
   check(!editor()&&view.stage.scrollTop>145&&draft.text==='滚动保留','finger scroll moves view without becoming text or ink');
   await view.onClose();check(scopes===0,'scope cleanup balanced');
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-scribble-'));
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
  console.log('PASS actual native textarea, CJK composition, one-undo commit, pointer handoff, pen/lasso/touch pan, cancel and viewport.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
