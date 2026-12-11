import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip local paper gallery browser test');process.exit(0);}

const stub={name:'host-shim',setup(b){
 b.onResolve({filter:/^(obsidian|[.][/](pdf|render|dialogs))$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:
 a.path==='obsidian'?`export class TFile {constructor(path){this.path=path;this.name=path.substring(path.lastIndexOf('/')+1);this.parent={path:path.substring(0,path.lastIndexOf('/'))};this.stat={size:1,mtime:1};}} export class Notice{} export class Modal {constructor(app){this.app=app;this.contentEl=document.createElement('div');this.titleEl=document.createElement('h2');}open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}}`:
 a.path.includes('dialogs')?`export const form=async(_a,name)=>name==='重命名图库副本'?(typeof window.renameFixture==='function'?window.renameFixture():window.renameFixture):({title:'用户明确选择的纸张'});export const confirmAction=async()=>window.confirmFixture;`:
 a.path.includes('render')?`export class Renderer{clear(){}}`:
 `export class PDFs{clear(){return Promise.resolve();} renderBackground(c){c.getContext('2d').fillRect(0,0,2,2);return Promise.resolve();}}`
 }));}};
const source=`
import {TFile} from 'obsidian';
import {CustomPaperGallery} from './src/custom-paper-gallery';
import {CUSTOM_PAPER_FOLDER,makeCustomPaper,paperFileName} from './src/custom-paper';
const assert=(x,m)=>{if(!x)throw Error(m)};
const tick=()=>new Promise(r=>setTimeout(r,20));
async function until(f){for(let i=0;i<100;i++){const o=f();if(o)return o;await tick();}throw Error('timeout '+document.body.textContent);}
const set=(el,o={})=>{if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);return el;};
Object.assign(HTMLElement.prototype,{createEl(t,o){const e=set(document.createElement(t),o);this.append(e);return e;},createDiv(o){return this.createEl('div',o)},createSpan(o){return this.createEl('span',o)},setText(t){this.textContent=t},empty(){this.replaceChildren()}});
const buttons=()=>[...document.querySelectorAll('button')];
const find=t=>buttons().find(e=>e.textContent===t);
async function run(){
 const canvas=document.createElement('canvas');canvas.width=48;canvas.height=36;
 const png=new File([await new Promise(ok=>canvas.toBlob(ok,'image/png'))],'a.png',{type:'image/png'});
 const generated=await makeCustomPaper(png,'本地图',async ()=>({width:48,height:36}));
 const contents=new Map(),files=[],trashed=[],renamed=[];
 const make=(path,raw)=>{const f=new TFile(path);f.stat.size=raw.length;contents.set(f,raw);files.push(f);return f;};
 const good=make(CUSTOM_PAPER_FOLDER+'/'+paperFileName(generated),JSON.stringify(generated));
 const alien=new TFile('其他笔记/'+paperFileName(generated));
 const duplicate=await makeCustomPaper(png,'其他图库纸',async()=>({width:48,height:36}));make(CUSTOM_PAPER_FOLDER+'/'+paperFileName(duplicate),JSON.stringify(duplicate));
 files.push(alien);
 let reads=0,lastFolder,inserted=[];
 const folder={children:files}, app={vault:{adapter:{exists:async p=>files.some(f=>f.path===p)||p.endsWith("--"+window.collisionFixture+".penbook"),stat:async p=>{const f=files.find(v=>v.path===p);return f?{...f.stat,type:'file'}:null;}},
 getFolderByPath:p=>{lastFolder=p;assert(p===CUSTOM_PAPER_FOLDER,'out-of-scope folder');return folder;},getFileByPath:p=>files.find(v=>v.path===p),
 getAbstractFileByPath:p=>{assert(p===CUSTOM_PAPER_FOLDER||p.startsWith(CUSTOM_PAPER_FOLDER+'/'),'unexpected file path');return p===CUSTOM_PAPER_FOLDER?folder:files.find(f=>f.path===p);},
 rename:async(f,path)=>{assert(f===good&&path.startsWith(CUSTOM_PAPER_FOLDER+'/')&&!files.some(other=>other.path===path),'rename outside scope or conflict');renamed.push([f.path,path]);f.path=path;f.name=path.slice(path.lastIndexOf('/')+1);},
 getFiles:()=>{throw Error('whole vault enumeration')},
 read:async f=>{reads++;assert(f!==alien,'reading unrelated content');return contents.get(f);},
 create:async(p,raw)=>{assert(p.startsWith(CUSTOM_PAPER_FOLDER+'/'),'write out of scope');return make(p,raw);}
 },fileManager:{trashFile:async f=>{assert(f===good,'wrong trash');files.splice(files.indexOf(f),1);trashed.push(f);}}};
 const open=()=>new CustomPaperGallery(app,v=>inserted.push(v),()=>true);
 let g=open();g.open();assert(reads===0&&lastFolder===CUSTOM_PAPER_FOLDER&&buttons().filter(x=>x.textContent.includes('本地图')).length===1,'no eager reads; non-owned excluded');
 buttons().find(x=>x.textContent.includes('本地图')).click();await until(()=>find('插入这张纸'));
 assert(reads===1&&document.querySelector('canvas').width===48&&!inserted.length,'preview only');
 find('插入这张纸').click();await until(()=>inserted.length===1);
 assert(inserted[0].customPaper.id===generated.customPaper.id&&!trashed.length,'explicit insert');
 g=open();g.open();buttons().find(x=>x.textContent.includes('本地图')).click();await until(()=>find('移至回收站…'));
 const previous=good.path,body=contents.get(good);
 window.renameFixture=null;find('重命名图库副本…').click();await tick();assert(!renamed.length&&good.path===previous,'cancel performed rename');
 window.renameFixture={title:'其他图库纸'};find('重命名图库副本…').click();await until(()=>document.body.textContent.includes('已有同名的图库纸张'));
 assert(!renamed.length&&good.path===previous,'same display name was overwritten');
 window.collisionFixture='磁盘已有';window.renameFixture={title:'磁盘已有'};find('重命名图库副本…').click();
 await until(()=>document.body.textContent.includes('已有同名文件'));assert(!renamed.length&&good.path===previous,'colliding physical path was overwritten');
 window.renameFixture=()=>{good.path='其他笔记/'+good.name;return {title:'失效测试'};};
 find('重命名图库副本…').click();await tick();assert(!renamed.length,'expired choice performed rename');good.path=previous;
 window.renameFixture={title:'改名后显示'};find('重命名图库副本…').click();await until(()=>document.querySelector('.pb-custom-paper-preview strong')?.textContent==='改名后显示');
 assert(renamed.length===1&&contents.get(good)===body&&inserted[0].title==='本地图'&&buttons().some(x=>x.textContent.includes('改名后显示')),'rename did not preserve bytes/scope/title authority');
 window.confirmFixture=false;find('移至回收站…').click();await tick();assert(!trashed.length,'trash ran without confirmation');
 window.confirmFixture=true;find('移至回收站…').click();await until(()=>trashed.length===1);assert(files.includes(alien),'unrelated file removed');
 const chooser=document.querySelector('input[type=file]'),data=new DataTransfer();data.items.add(png);chooser.files=data.files;
 chooser.dispatchEvent(new Event('change',{bubbles:true}));await until(()=>buttons().find(x=>x.textContent.includes('用户明确选择的纸张')));
 assert(files.length===3&&inserted.length===1,'import did not also write active notebook');
}
run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-templates-'));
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
  console.log('PASS bounded gallery DOM: no eager vault content, actual file input, preview, insertion, cancel/stale/duplicate guards, byte-identical owned rename and scoped explicit trash.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
