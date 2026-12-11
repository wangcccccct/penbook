import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip dated planner browser test');process.exit(0);}

const stub={name:'host-shim',setup(b){
 b.onResolve({filter:/^obsidian$/},a=>({path:a.path,namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:
 `export class Modal{constructor(){this.contentEl=document.createElement('div');this.titleEl=document.createElement('h2');}open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}}`}));
}};
const source=`
import {datedPlannerWizard} from './src/dated-planner-dialog';
import {mountDatedPlannerLinks} from './src/dated-planner-navigation';
const assert=(x,m)=>{if(!x)throw Error(m)};
const set=(el,o={})=>{if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);return el;};
Object.assign(HTMLElement.prototype,{createEl(t,o){const e=set(document.createElement(t),o);this.append(e);return e;},createDiv(o){return this.createEl('div',o)},createSpan(o){return this.createEl('span',o)},setText(t){this.textContent=t},empty(){this.replaceChildren()},addClass(c){this.classList.add(c)},setCssProps(props){for(const[k,v]of Object.entries(props))this.style.setProperty(k,v)}});
const find=t=>[...document.querySelectorAll('button')].find(e=>e.textContent===t);
const input=(part,val)=>{const n=[...document.querySelectorAll('label')].find(l=>l.textContent.includes(part)).querySelector('input');n.value=val;n.dispatchEvent(new Event('input',{bubbles:true}));};
async function run(){
 let writes=0,book;
 let p=datedPlannerWizard({}).then(v=>{if(v){writes++;book=v;}});
 input('起始月份','2024-13');
 find('预览范围').click();assert(find('创建计划本').disabled&&document.querySelector('[role=alert]').textContent.includes('YYYY-MM'),'invalid month did not block create');
 find('取消').click();await p;assert(!writes,'cancel/invalid wrote file');
 p=datedPlannerWizard({}).then(v=>{if(v){writes++;book=v;}});
 input('起始月份','2023-12');input('结束月份','2024-02');
 const weekday=document.querySelector('select');weekday.value='0';weekday.dispatchEvent(new Event('change',{bubbles:true}));
 document.querySelector('input[type=checkbox]').click();
 assert(find('创建计划本').disabled,'unconfirmed create actor enabled');
 find('预览范围').click();
 assert(!writes&&document.querySelector('canvas')&&document.body.textContent.includes('月历 3 页'),'preview did not show date range');
 input('名称','手写计划本测试');assert(find('创建计划本').disabled,'stale preview not invalidated');
 find('预览范围').click();find('创建计划本').click();await p;
 assert(writes===1&&book.title==='手写计划本测试','wrong creator output');
 const month=book.pages[0],week=book.pages.find(v=>v.datedPlanner.kind==='week'&&v.pdfLinks.length===2);
 const surface=document.createElement('div');surface.className='pb-sheet';surface.style.cssText='width:400px;height:600px;';
 const ink=surface.createEl('canvas',{cls:'pb-interaction'}),host=surface.createDiv('pb-text-layer');document.body.append(surface);
 let go;
 mountDatedPlannerLinks(host,month,0.5,id=>{go=id;const p=book.pages.find(d=>d.id===id);mountDatedPlannerLinks(host,p,0.5,target=>go=target);});
 const anchors=[...host.querySelectorAll('a')];
 assert(anchors.length<=8&&anchors.length>=2,'one control per reserved nav area only');
 assert(getComputedStyle(host).display!=='none','links hidden while writing');
 const jump=anchors.find(a=>a.title.startsWith('周')&&month.pdfLinks.find(l=>l.label===a.title)?.page===week.id);
 assert(jump&&getComputedStyle(jump).pointerEvents==='auto','cross-month week link or tap region missing');
 jump.click();assert(go===week.id,'month link failed');
 const back=[...host.querySelectorAll('a')].find(a=>a.title===month.title);
 assert(back&&host.querySelectorAll('a').length===2,'cross-month week links failed');back.click();assert(go===month.id,'return to month failed');
 const stageBox=surface.getBoundingClientRect();
 assert(document.elementFromPoint(stageBox.x+250,stageBox.y+290)===ink,'date-cell writing was blocked');
}
run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-dated-planner-'));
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
  console.log('PASS dated planner actual wizard controls: explicit preview/create, invalid/cancel no write, month-week keyboard-link DOM and editable area.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
