import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip empty-tab browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-empty-test',setup(b){
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'empty-worker'}));
  b.onLoad({filter:/.*/,namespace:'empty-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'empty-host'}));
  b.onLoad({filter:/.*/,namespace:'empty-host'},()=>({loader:'js',contents:`
    const icons=new Set();
    export const addIcon=id=>icons.add(id);
    export const setIcon=(el,id)=>{if(!icons.has(id))throw Error('unknown icon '+id);const svg=createSvg('svg');svg.dataset.icon=id;el.append(svg);};
    export const getLanguage=()=>window.testLanguage;
    export class FileView{constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}}
    export class Scope{register(){}}
    export class Notice{constructor(text){throw Error(text);}}
    export class Plugin{
      callbacks=[];commands=new Map();constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage);}
      register(fn){this.callbacks.push(fn);}registerEvent(unsubscribe){this.register(unsubscribe);}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(command){this.commands.set(command.id,command);}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(tab){this.settingsTab=tab;}
      unload(){for(const fn of this.callbacks.splice(0).reverse())fn();}
    }
    export class Modal{
      constructor(app){this.app=app;this.modalEl=document.createElement('div');this.titleEl=this.modalEl.createEl('h2');this.contentEl=this.modalEl.createDiv();}
      open(){document.body.append(this.modalEl);this.onOpen();}
      close(){this.onClose();this.modalEl.remove();}
    }
    export class Setting{
      constructor(el){this.el=el;}
      addButton(callback){const button=this.el.createEl('button');const b={
        setButtonText:s=>{button.textContent=s;return b;},setCta:()=>b,onClick:fn=>{button.onclick=fn;return b;}
      };callback(b);return this;}
    }
    export class TFile{constructor(path){this.path=path;this.extension='penbook';}}
    export class PluginSettingTab{} export class SecretComponent{} export class FuzzySuggestModal{}
    export class Menu{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=s=>s;
  `}));
}};
const source=`
 import PenbookPlugin from './src/main';import {TFile} from 'obsidian';import {PenbookView} from './src/view';import {parseBook} from './src/model';
 const selector='button.pb-new-notebook-tab',core=['新建笔记','新建数据库','新建白板','打开文件','新建绘图'];
 const check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const tick=()=>new Promise(ok=>setTimeout(ok,0));
 const wait=async(fn,msg)=>{const stop=performance.now()+2500;while(!fn()&&performance.now()<stop)await tick();check(fn(),msg);};
 const installDom=win=>{
   const d=win.document;const el=(tag,opts={})=>{const e=d.createElement(tag);if(typeof opts==='string')e.className=opts;else{
     if(opts.cls)e.className=opts.cls;if(opts.text)e.textContent=opts.text;
     for(const[k,v]of Object.entries(opts.attr??{}))e.setAttribute(k,v);if('value'in opts)e.value=opts.value;
   }return e;};
   Object.defineProperty(win.HTMLElement.prototype,'win',{get(){return this.ownerDocument.defaultView;}});
   Object.assign(win.HTMLElement.prototype,{createEl(tag,o){const a=el(tag,o);this.append(a);return a;},
    createDiv(o){return this.createEl('div',o);},createSpan(o){return this.createEl('span',o);},addClass(...n){this.classList.add(...n);},
    setText(s){this.textContent=s;},toggleClass(n,v){this.classList.toggle(n,v);},empty(){this.replaceChildren();}
   });
   win.createEl=el;win.createSvg=tag=>d.createElementNS('http://www.w3.org/2000/svg',tag);
 };
 const bus=()=>{const hooks=new Map();return {on(name,callback){const list=hooks.get(name)??new Set();hooks.set(name,list);list.add(callback);return ()=>list.delete(callback);},emit(name){for(const fn of hooks.get(name)??[])fn();},count(){return [...hooks.values()].reduce((n,s)=>n+s.size,0);}};};
 const run=async()=>{
   installDom(window);window.testLanguage='zh';
   const leaves=[],opened=[],newLeaves=[],written=new Map(),folders=new Set();
   const blank=(d=document,type='empty')=>{
     const mount=d.body.createDiv('workspace-leaf-content');
     const leaf={type,mount,view:{getViewType:()=>leaf.type,containerEl:mount},getViewState:()=>({type:leaf.type}),
       async openFile(file){opened.push([leaf,file.path]);leaf.type='penbook';leaf.view=Object.create(PenbookView.prototype);mount.empty();workspace.emit('layout-change');}};
     const state=mount.createDiv('empty-state').createDiv('empty-state-container');
     const fill=()=>{
       const list=state.createDiv('empty-state-action-list');
       for(const label of core){const b=list.createEl('button','text-icon-button mod-pill empty-state-action');b.createSpan({cls:'text-button-icon',text:'·'});b.createSpan({cls:'text-button-label',text:label});}
       return list;
     };
     leaf.state=state;leaf.fill=fill;leaf.list=fill();leaves.push(leaf);return leaf;
   };
   let activeTab,layout;
   const workspace=Object.assign(bus(),{
     onLayoutReady(fn){layout=fn;},
     getLeavesOfType(type){return leaves.filter(l=>l.type===type);},
     getLeaf(mode){if(mode==='tab'){const l=blank();newLeaves.push(l);return l;}return activeTab??leaves[0];}
   });
   const vault=Object.assign(bus(),{
     adapter:{async exists(path){return written.has(path)||folders.has(path);}},
     async createFolder(path){folders.add(path);},
     async create(path,value){await tick();if(written.has(path))throw Error('would overwrite '+path);written.set(path,value);return new TFile(path);}
   });
   const old=blank(),markdown=blank(document,'markdown'),ignored=blank();ignored.list.classList.add('mod-unknown');
   const settings={folder:'课程/纸笔',paper:'grid'};
   let plugin=new PenbookPlugin({workspace,vault},settings);await plugin.onload();layout();await tick();
   const by=leaf=>leaf.mount.querySelector(selector);
   check(by(old)?.textContent==='新建 Penbook'&&by(old).querySelector('svg')?.dataset.icon==='pb-pen','existing empty tab shows named Penbook icon and Chinese label at layout ready');
   check(!by(markdown)&&!by(ignored),'no action in misleading nonempty and unknown containers');
   const peer=blank();workspace.emit('layout-change');await tick();
   check(by(peer)&&by(old)&&by(old)!==by(peer),'new tab has one owned button; existing tab unaffected');
   check([...peer.list.querySelectorAll('.text-button-label')].map(b=>b.textContent).join('|')===core.join('|')+'|新建 Penbook','native entries and Excalidraw remain untouched');
   const builtin=peer.list.firstElementChild;
   for(const theme of ['theme-light','theme-dark']){
     document.body.className=theme;
     const a=getComputedStyle(builtin),b=getComputedStyle(by(peer));
     check(a.color===b.color&&a.backgroundColor===b.backgroundColor&&a.borderRadius===b.borderRadius&&a.columnGap===b.columnGap,'Penbook uses same pill styles in '+theme);
   }
   const node=by(peer);peer.list.replaceChildren(...[...peer.list.children].filter(e=>e!==node));await tick();
   check(by(peer)===node&&peer.list.querySelectorAll(selector).length===1,'reinsert same owned node if core rebuilds list items');
   peer.list.remove();peer.list=peer.fill();await tick();
   check(by(peer)===node&&peer.list.querySelectorAll(selector).length===1,'handles whole action list being replaced without duplicate buttons');
   const frame=document.createElement('iframe');document.body.append(frame);installDom(frame.contentWindow);
   const popup=blank(frame.contentDocument);workspace.emit('window-open');await tick();
   check(by(popup)?.ownerDocument===frame.contentDocument,'pop-out window uses its own DOM and observer');
   popup.mount.remove();workspace.emit('window-close');await tick();
   const modal=()=>[...document.querySelectorAll('.pb-notebook-modal')].at(-1);
   const click=(m,label)=>[...m.querySelectorAll('button')].find(b=>b.textContent===label).click();
   const fill=(m,value)=>{const f=m.querySelector('input[aria-label=名称]');f.value=value;f.dispatchEvent(new InputEvent('input'));};
   const wizard=()=>{const m=modal();check(m?.querySelector('h2')?.textContent==='新建笔记本','launcher and command reuse actual notebook wizard');return m;};
   activeTab=markdown;by(old).click();const first=wizard();fill(first,'课堂');
   // A double press while the modal is open must not start a second write.
   by(old).click();check(document.querySelectorAll('.pb-notebook-modal').length===1,'prevents double launch');
   click(first,'创建笔记本');await wait(()=>opened.length===1,'created and opened from old tab');
   const one='课程/纸笔/课堂.penbook';
   check(opened[0][0]===old&&opened[0][1]===one&&!by(old)&&written.has(one),'opens requested current tab and configured path, not unrelated active leaf');
   const book=parseBook(written.get(one));
   check(book.title==='课堂'&&book.pages[0].paper==='grid'&&book.pages[0].items.length===0,'created actual editable notebook schema with configured page template');
   const a=blank(),b=blank();workspace.emit('layout-change');await tick();
   by(a).click();const ma=wizard();fill(ma,'课堂');
   by(b).click();const mb=wizard();fill(mb,'课堂');
   click(ma,'创建笔记本');click(mb,'创建笔记本');await wait(()=>opened.length===3,'simultaneous creations');
   check(opened[1][0]===a&&opened[1][1]==='课程/纸笔/课堂 1.penbook'&&opened[2][0]===b&&opened[2][1]==='课程/纸笔/课堂 2.penbook','name allocation avoids duplicate and preserves each target');
   by(peer).click();click(wizard(),'取消');await tick();check(opened.length===3&&!by(peer).disabled,'cancel creates nothing and clears pending');
   by(peer).click();const stale=wizard();fill(stale,'另开');peer.type='markdown';workspace.emit('layout-change');await tick();
   click(stale,'创建笔记本');await wait(()=>opened.length===4,'fallback tab');
   check(opened[3][0]===newLeaves[0]&&peer.type==='markdown'&&!by(peer),'preserves a tab which user filled during the modal');
   const keep=blank();workspace.emit('layout-change');await tick();by(keep).click();const pending=wizard();
   plugin.unload();check(!document.querySelector(selector)&&workspace.count()===0,'unload removes owned elements and listeners');
   click(pending,'创建笔记本');await tick();check(opened.length===4,'unloading cancels unconfirmed tab-owned writes');
   keep.list.replaceChildren();await tick();check(!by(keep),'unload also disconnects observers');
   window.testLanguage='fr';plugin=new PenbookPlugin({workspace,vault},settings);await plugin.onload();layout();await tick();
   check(by(keep)?.textContent==='New Penbook'&&keep.list.querySelectorAll(selector).length===1,'reload works, unsupported locale falls back to English without duplicates');
   check(plugin.commands.get('new-notebook').name==='New handwritten notebook'&&plugin.commands.get('pen').name.includes('Fountain pen tool'), 'command labels are English but IDs are stable');
   check(plugin.settingsTab.getSettingDefinitions().some(row=>row.heading==='Canvas shortcuts')&&plugin.settingsTab.getSettingDefinitions().some(row=>row.name==='External handwriting recognition'),'actual settings definitions render in English');
   activeTab=keep;plugin.commands.get('new-notebook').callback();const command=modal();
   check(command.querySelector('h2')?.textContent==='New notebook'&&command.querySelector('input[aria-label=Name]'),'real English creation wizard title, field and actions');
   const label=command.querySelector('input[aria-label=Name]');label.value='命令';label.dispatchEvent(new InputEvent('input'));click(command,'Create notebook');
   await wait(()=>opened.length===5,'command still shares original workflow');check(opened[4][0]===keep&&opened[4][1]==='课程/纸笔/命令.penbook','command respects selected configured folder');
   plugin.unload();
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const css=process.env.PENBOOK_EMPTY_HOST_CSS?await readFile(process.env.PENBOOK_EMPTY_HOST_CSS,'utf8'):`.theme-light{--pill:#fff;--tx:#222}.theme-dark{--pill:#171717;--tx:#eee}.text-icon-button.mod-pill{display:flex;border-radius:2em;gap:.5em;color:var(--tx);background:var(--pill)}`;
const dir=await mkdtemp(join(tmpdir(),'penbook-empty-tab-test-'));
let resolve;const done=new Promise(ok=>resolve=ok);
const server=createServer(async(req,res)=>{
  if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);resolve(Buffer.concat(chunks).toString());res.end('ok');return;}
  if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);return;}
  if(req.url==='/host.css'){res.setHeader('Content-Type','text/css');res.end(css);return;}
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/host.css"><script defer src="/test.js"></script>');return;}
  res.writeHead(404).end();
});
try{
  await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok);});
  const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-component-update','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),'http://127.0.0.1:'+server.address().port+'/']);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('timeout '+log),45000))]),'pass');}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS empty-tab lifecycle, host button styles light/dark, isolated pop-out, real creation wizard, same-tab opening, safe fallback, non-overwriting duplicate names and unload/reload.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
