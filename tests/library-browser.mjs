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
if(!browser){console.log('Skip library browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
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
    export class Modal {constructor(app){this.app=app;this.contentEl=document.createElement('div');this.modalEl=this.contentEl;this.titleEl=document.createElement('h2');}open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.contentEl.remove();this.titleEl.remove();}}
    export class PluginSettingTab{} export class SecretComponent{} export class Setting{}
    export class FuzzySuggestModal{} export class Menu{} export class TFile{constructor(path,basename,mtime){this.path=path;this.basename=basename;this.extension='penbook';this.stat={mtime,size:10};}} export class FileSystemAdapter{}
    export const getLanguage=()=>window.testLanguage??"zh-CN";export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=` import {Library} from './src/library';import {PenbookView} from './src/view'; import PenbookPlugin from './src/main';import {newBook} from './src/model';
 import {normalizeLibraryState,recordLibraryOpen,recordLibraryTerm,RECENT_LIMIT,TERM_LIMIT} from './src/library-state';
 import {TFile} from 'obsidian';
 const check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const wait=async(condition,msg)=>{const end=performance.now()+6000;while(!condition()&&performance.now()<end)await new Promise(ok=>setTimeout(ok,10));check(condition(),msg);};
 const set=(el,o={})=>{if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);if('value' in o)el.value=o.value;return el;};
 const el=(tag,o)=>set(document.createElement(tag),o);
 window.createEl=el;window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
 Object.defineProperties(HTMLElement.prototype,{doc:{get(){return this.ownerDocument;}},win:{get(){return this.ownerDocument.defaultView;}}});
 Object.assign(HTMLElement.prototype,{
   createEl(tag,o){const e=el(tag,o);this.append(e);return e;},createDiv(o){return this.createEl('div',o);},createSpan(o){return this.createEl('span',o);},
   addClass(...names){this.classList.add(...names);},setText(s){this.textContent=s;},empty(){this.replaceChildren();}
 });
 const run=async()=>{
   const capped=normalizeLibraryState({keepHistory:true,recent:Array.from({length:80},(_,i)=>({path:'f'+i+'.penbook',at:i})),terms:Array.from({length:60},(_,i)=>'q'+i)});
   check(capped.recent.length===RECENT_LIMIT&&capped.terms.length===TERM_LIMIT&&capped.recent[0].at===79,'retention caps');
   check(recordLibraryOpen(normalizeLibraryState(),'x.penbook').recent.length===0&&recordLibraryTerm(normalizeLibraryState(),'secret').terms.length===0,'history off');
   const files=Array.from({length:76},(_,i)=>new TFile('Folder/File '+i+'.penbook','File '+i,i));
   // Oversized V1-like books must still appear by path without a binary read.
   files[0].stat.size=2_151_000_000;
   const pages=new Map(files.map((file,i)=>{const book=newBook(i===75?'Alpha':i===74?'Zulu':file.basename);
    if(i===75){book.tags=['课程标签'];book.pages[0].title='第一章';book.pages[0].pdfText='very private synthetic needle';}
    return [file,book];}));
   let reads=0,enumerations=0,opened,location;const pathsRead=[];
   const bus=()=>{const listeners={};return{on(name,fn){listeners[name]=fn;},fire(name,...args){listeners[name]?.(...args);}};};
   const noteView=Object.create(PenbookView.prototype);noteView.goToSearchHit=(hit,term)=>{location={hit,term};};
   const workspace=Object.assign(bus(),{getLeaf:()=>({view:noteView,openFile:async file=>{opened=file;workspace.fire('file-open',file);}})});
   const vault=Object.assign(bus(),{getFiles:()=>{enumerations++;return files;},readBinary:async f=>{reads++;pathsRead.push(f.path);return new TextEncoder().encode('{}').buffer;},
     read:async f=>{await new Promise(ok=>setTimeout(ok,3));return JSON.stringify(pages.get(f));}});
   // Obsidian's mobile reader takes vault-relative paths and checks the byte count.
   vault.adapter={stat:async path=>{const f=files.find(x=>x.path===path);return f?{...f.stat,type:'file'}:null;},readBinary:async path=>{
     const f=files.find(x=>x.path===path);if(!f||f.stat.size>1024)throw Error('unexpected whole-file read');
     const bytes=new Uint8Array(f.stat.size);bytes.set(new Uint8Array(await vault.readBinary(f)));return bytes.buffer;}};
   const store={value:undefined,writes:0},app={vault,workspace};
   const plugin=new PenbookPlugin(app,store);await plugin.onload();
   const open=()=>{const lib=new Library(plugin);lib.open();return lib;};
   let lib=open();
   const within=css=>lib.contentEl.querySelector(css),cards=()=>lib.contentEl.querySelectorAll('.pb-library-card');
   const field=label=>[...lib.contentEl.querySelectorAll('label')].find(l=>l.textContent===label)?.control;
   const mode=value=>{const f=field('列表');f.value=value;f.dispatchEvent(new Event('change'));};
   const scope=value=>{const f=field('搜索范围');f.value=value;f.dispatchEvent(new Event('change'));};
   const sort=value=>{const f=field('排序');f.value=value;f.dispatchEvent(new Event('change'));};
   const query=value=>{const f=field('搜索笔记本');f.value=value;f.dispatchEvent(new InputEvent('input'));return f;};
   check(cards().length===40&&reads===0&&enumerations===1,'start screen metadata free, one enumeration and cap');
   check(document.activeElement===field('搜索笔记本'),'search takes initial focus');
   within('.pb-library-card+.pb-library-favorite').click();await wait(()=>store.writes===1,'favorite persisted');
   check(store.value.library.favorites[0]===files[75].path&&store.value.library.recent.length===0,'favorites path only, no unsolicited history');
   mode('favorites');check(cards().length===1&&reads===0&&enumerations===1,'favorites metadata free');
   scope('file');query('File 75');check(cards().length===1&&reads===0,'path scope metadata free');
   scope('pages');const f=query('needle');f.focus();f.setSelectionRange(1,3);
   await wait(()=>cards().length===1&&cards()[0].textContent.includes('第一章'),'page scope matches actual PDF metadata');
   check(reads<=2&&f.selectionStart===1&&f.selectionEnd===3&&document.activeElement===f,'no other-source reads and search caret preserved while loading');
   scope('name');query('File 75');
   await wait(()=>within('.pb-search-status').textContent.includes('没有匹配'),'notebook title scope excludes filename-only results');
   query('课程标签');await wait(()=>cards().length===1&&cards()[0].textContent.includes('Alpha'),'notebook title scope includes true book tags');
   query('Alpha');await wait(()=>cards().length===1&&cards()[0].textContent.includes('Alpha'),'notebook title scope includes true book title');
   scope('pages');query('needle');await wait(()=>cards().length===1&&cards()[0].textContent.includes('第一章'),'return to page results');
   f.focus();
   f.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
   check(document.activeElement===cards()[0],'keyboard reaches first result');
   cards()[0].click();await wait(()=>opened===files[75]&&location?.hit.kind==='pdf'&&location?.hit.index===0&&location.term==='needle','actual modal click opens the selected notebook and correct page/input via Workspace');
   check(store.value.library.recent.length===0&&store.value.library.terms.length===0,'opened/queried while disabled leaves no history');
   lib=open();const opt=field('保留最近打开和已使用的搜索词');opt.click();await wait(()=>store.value.library.keepHistory,'explicit opt-in');
   mode('favorites');scope('pages');query('needle');await wait(()=>cards()[0]?.textContent.includes('第一章'),'reopened search');
   cards()[0].click();await wait(()=>store.value.library.recent[0]?.path===files[75].path&&store.value.library.terms[0]==='needle','opt-in records chosen query and opened path');
   check(!JSON.stringify(store.value).includes('private synthetic'),'no notebook contents persisted');
   const reloaded=new PenbookPlugin({vault:bus(),workspace:bus()},store);await reloaded.onload();
   check(reloaded.settings.library.terms[0]==='needle'&&reloaded.settings.library.favorites[0]===files[75].path
      &&reloaded.settings.library.recent[0].path===files[75].path,'fresh plugin reopens persisted preferences via loadData');
   const old=files[75].path;files[75].path='Moved/File 75.penbook';vault.fire('rename',files[75],old);
   await wait(()=>store.value.library.favorites[0]===files[75].path&&store.value.library.recent[0].path===files[75].path,'public rename remaps favorite and recent');
   lib=open();mode('recent');check(cards().length===1&&cards()[0].textContent.includes('Moved/File 75'),'recent path resolved from vault');
   const button=[...lib.contentEl.querySelectorAll('button')].find(b=>b.textContent==='清除历史');button.click();
   await wait(()=>store.value.library.recent.length===0&&store.value.library.terms.length===0,'clear removes history');
   check(store.value.library.favorites.length===1,'history clear does not remove favorites');
   const beforeHydrate=reads;mode('all');
   await wait(()=>[...cards()].some(b=>b.textContent.includes('Alpha')&&b.textContent.includes('1 页')),'home progressively resolves real book title/cover and page count');
   await new Promise(ok=>setTimeout(ok,500));
   check(reads-beforeHydrate<=40&&cards().length===40,'home only hydrates rendered window');
   sort('title');await wait(()=>cards()[0]?.textContent.includes('Alpha'),'title sort uses book title');
   vault.fire('delete',{path:'Moved'});await wait(()=>store.value.library.favorites.length===0,'folder deletion removes descendant favorite');
   lib.close();
   // Close before the deferred read, then supersede an in-flight text search.
   const beforeClose=reads;
   lib=open();lib.close();await new Promise(ok=>setTimeout(ok,180));
   check(reads===beforeClose&&cards().length===0,'closing cancels deferred reads and empty cards stay empty');
   lib=open();scope('pages');query('needle');scope('file');query('nonexistent-unique');
   await new Promise(ok=>setTimeout(ok,200));
   check(cards().length===0,'superseded full-text results do not redraw path scope');
   lib.close();
   const last=pages.get(files[75]);last.pages=Array.from({length:2020},(_,i)=>({...last.pages[0],id:'k'+i,title:'cap-only synthetic'}));
   lib=open();scope('pages');query('cap-only');
   await wait(()=>within('.pb-search-status')?.textContent.includes('2000'),'large results visibly disclose cap');
   check(cards().length===40,'capped content keeps the first rendered window bounded');
   lib.close();
   const add=(path,title,evidence='')=>{
     const file=new TFile(path,path.split('/').at(-1),100+files.length),book=newBook(title);
     book.pages[0].title='共同章';book.pages[0].pdfText=evidence;
     files.push(file);pages.set(file,book);return file;
   };
   const root=add('Root.penbook','范围根');
   const one=add('课本/A.penbook','范围直接','范围共同证据');
   const child=add('课本/单元/练习/B.penbook','范围后代','范围共同证据');
   const peer=add('课本二/C.penbook','范围相似','范围共同证据');
   const ignored=add('不相关的目录/Skip.txt','范围非笔记本','范围共同证据');ignored.extension='txt';
   const paperFile='01234567-89ab-4cde-89ab-0123456789ab--p--范围纸张.penbook';
   const gallery=add('Penbook 自定义纸张/'+paperFile,'范围纸张不显示');
   const sameFile=add('普通目录/'+paperFile,'范围真实笔记');
   for(let i=0;i<10000;i++){
     const item=new TFile('大型合成/'+Math.floor(i/1000)+'/子目录/File '+i+'.penbook','Large '+i,i);
     item.stat.size=2_151_000_000;
     files.push(item);
   }
   plugin.updateLibrary({...plugin.settings.library,keepHistory:true,terms:[],favorites:[one.path,child.path,peer.path,root.path],recent:[one,child,peer].map((f,i)=>({path:f.path,at:100-i}))});
   const originalWrites=store.writes;
   const beforeFolderOpen=reads;lib=open();
   const folderClick=name=>{const select=field('文件夹'),option=[...select.options].find(o=>o.textContent===name);check(option,'folder option '+name);select.value=option.value;select.dispatchEvent(new Event('change'));};
   const nested=()=>field('包括子文件夹');
   check(![...field('文件夹').options].some(o=>o.textContent==='不相关的目录')&&nested().disabled,'folders from Penbook paths only, all is default');
   check(cards().length===40&&reads===beforeFolderOpen,'large unrelated notebooks never read on startup');
   check(![...field('文件夹').options].some(o=>o.textContent==='Penbook 自定义纸张'),'no templates-only folder');
   folderClick('课本');check(!nested().disabled&&nested().checked,'include descendants optional and discoverable');
   await wait(()=>[...cards()].some(c=>c.textContent.includes('范围后代'))&&[...cards()].some(c=>c.textContent.includes('范围直接')),'subtree progressive cover hydration');
   check(pathsRead.slice(beforeFolderOpen).length===2&&pathsRead.slice(beforeFolderOpen).every(x=>x===one.path||x===child.path),'hydration only reads two valid files');
   nested().click();check(cards().length===1&&cards()[0].textContent.includes('范围直接'),'direct only excludes descendant and similar prefix');
   mode('favorites');check(cards().length===1,'folder composes with Favorites');mode('recent');check(cards().length===1,'folder composes with Recent');
   mode('all');nested().click();scope('pages');query('范围共同证据');
   await wait(()=>cards().length===2&&[...cards()].every(c=>c.textContent.includes('共同章')),'folder composes with full PDF-text search');
   scope('name');query('范围后代');await wait(()=>cards().length===1&&cards()[0].textContent.includes('范围后代'),'folder composes with title query');
   folderClick('保管库根目录');if(nested().checked)nested().click();scope('file');query('Root');
   check(cards().length===1&&cards()[0].textContent.includes('Root'),'show only real root notebooks');
   query('');folderClick('课本/单元');check(cards().length===0,'parent folder without direct notes exact');
   nested().click();check(cards().length===1,'ancestor-only directory can include descendants');
   check(store.writes===originalWrites||store.writes===originalWrites+1,'scope never writes prefs or notes');
   lib.close();
   lib=open();scope('pages');folderClick('课本');const beforeRace=reads;query('范围共同证据');folderClick('课本二');
   await wait(()=>cards().length===1&&cards()[0].textContent.includes('范围相似'),'stale old-scope read cannot redraw after switch');
   check(pathsRead.slice(beforeRace).filter(p=>p===one.path||p===child.path).length<=1,'at most already-started metadata can finish after changing scope');
   check(pathsRead.slice(beforeFolderOpen).every(p=>[one.path,child.path,peer.path].includes(p)),'no read of note outside intended folders across fixtures');
   lib.close();lib=open();
   scope('file');query(paperFile);
   check(cards().length===1&&cards()[0].textContent.includes(sameFile.path)&&!pathsRead.includes(gallery.path),'exact owner path only; aliased name outside gallery remains visible');
   lib.close();
   window.testLanguage='en';
   lib=open();
   const input=field('Search notebooks'),filter=field('Search scope');
   check(input&&filter&&lib.titleEl.textContent==='Penbook · Notebooks','real English library title, search and scope');
   filter.value='name';filter.dispatchEvent(new Event('change'));
   const englishTitle='范围后代';input.value=englishTitle;input.dispatchEvent(new InputEvent('input'));
   await wait(()=>[...cards()].some(c=>c.textContent.includes(englishTitle)),'English search keeps user title unmodified');
   check(last.pages[0].title==='cap-only synthetic'&&child.path==='课本/单元/练习/B.penbook','library language change does not rewrite paths or saved data');
   lib.close();

 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-library-'));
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
  console.log('PASS Mac headless Chromium: real Library, instant first paint and bounded cover/title hydration, scoped search and page jump; caret and keyboard; title sort; opt-in history, favorites, rename/delete, retention caps, 10k-file folder scope and stale-scope cancellation.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
