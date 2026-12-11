import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip PDF page selection browser test');process.exit(0);}
const stub={name:'test',setup(build){build.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'fake'}));build.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:
`export class Modal{constructor(){this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');}open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.titleEl.remove();this.contentEl.remove();this.onClose();}}`
}));}};
const source=`
import { selectPdfPages } from './src/page-export-dialog';
const check=(ok,error)=>{if(!ok)throw Error(error);};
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

async function run(){
 const pages=Array.from({length:2000},(_,i)=>({id:String(i),locked:i===997,title:'页面 '+i}));
 let picked;const result=selectPdfPages({},pages,'997').then(value=>picked=value);
 const rows=document.querySelector('.pb-export-list'),form=document.querySelector('form');
 const find=text=>Array.from(form.querySelectorAll('button')).find(b=>b.textContent===text);
 const submit=()=>form.requestSubmit();
 check(rows.querySelectorAll('input').length===24,'bounded to 24 rows');
 const locked=rows.querySelector('input[value="997"]');check(locked.checked&&locked.closest('label').textContent.includes('已锁定'),'locked allows export');
 find('下一组').click();check(!rows.querySelector('input[value="997"]'),'we really paginated');
 const second=rows.querySelector('input');second.click();
 find('上一组').click();check(rows.querySelector('input[value="997"]').checked,'selection survives paging');
 const range=form.querySelector('[name=pages]');
 range.value='2001';range.dispatchEvent(new Event('input',{bubbles:true}));
 find('应用页码（替换所选）').click();check(range.getAttribute('aria-invalid')==='true','invalid range surfaces error');
 submit();check(!picked&&rows.isConnected,'invalid un-applied range does not export previous choice');
 range.value='1,2000';range.dispatchEvent(new Event('input',{bubbles:true}));
 find('应用页码（替换所选）').click();
 check(document.querySelector('[role=status]').textContent.includes('2 / 2000'),'typed range replaces selection with exact count');
 find('清空').click();submit();check(!picked&&rows.isConnected,'empty does not export all');
 range.value='1,3-4,2000';range.dispatchEvent(new Event('input',{bubbles:true}));range.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
 form.querySelector('select').value='ink';submit();await result;
 check(picked?.mode==='ink'&&[...picked.ids].join(',')==='0,2,3,1999','exact mode and selected page IDs');
}
run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub]});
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
  console.log('PASS PDF selection dialog: 24-row bound, multi-group selection, locked page, invalid/empty blocked, exact output mode and stable IDs.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
