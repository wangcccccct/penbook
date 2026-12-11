import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from 'esbuild';

const chrome=process.env.PENBOOK_TEST_BROWSER;
if(!chrome){console.log('SKIP: PENBOOK_TEST_BROWSER not configured');process.exit(0);}
function fixture(OpenFileIntent,installOpenFileIntents){
  const a='A/笔记.penbook', b='B/笔记.penbook', files=new Set([a,b,'A/white space.penbook','A/white%20space.penbook','A/one space.penbook']);
  let now=0, open=false, resolves=0, captured=0;
  const store=new OpenFileIntent(()=>now);
  const resolve={
    file(path){resolves++;return files.has(path)?{path}:null;},
    link(path,anchor){resolves++;return path==='../A/笔记.penbook'&&anchor.id==='relative'?{path:a}:null;},
    eligible:()=>!open,
  };
  const iframe=document.querySelector('iframe'),other=iframe.contentDocument;
  other.body.innerHTML='<section class="nav-files-container"><div style="height:26px" class="nav-file-title" data-path="B/笔记.penbook">Popout</div></section>';
  const unbind=installOpenFileIntents(document,store,resolve),offOther=installOpenFileIntents(other,store,resolve);
  document.addEventListener('click',e=>{if(e.isTrusted)captured++;if(e.target.closest('a'))e.preventDefault();});
  window.harness={
    tick:delta=>now+=delta, known:()=>[resolves,captured], other:()=>other,
    block:v=>open=v, off:unbind, offOther,
    mark:()=>store.mark({path:a}),
    use:(name,isOther)=>store.consume(name,isOther?other:document),
    synthetic:id=>document.querySelector(id).click(),
  };
}
const source="import {OpenFileIntent,installOpenFileIntents} from './src/open-file-intent';("+fixture.toString()+")(OpenFileIntent,installOpenFileIntents)";
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'iife',platform:'browser'});
const html='<!doctype html><meta charset=utf-8><style>div,a{display:block;height:26px}iframe{width:500px;height:75px}</style>'+
  '<section class=nav-files-container><div class=nav-file-title data-path="A/笔记.penbook" id=file><span>Notebook</span></div><div class=nav-folder-title data-path="B/笔记.penbook" id=folder>Folder</div><div class=nav-file-title data-path="A/other.md" id=other-ext>Markdown</div></section>'+
  '<div class=suggestion-item data-path="A/笔记.penbook" id=quick>Ambiguous quick picker</div><div class=nav-file-title data-path="A/笔记.penbook" id=foreign>Other view</div>'+
  '<article class=markdown-preview-view><a class=internal-link data-href="A/笔记.penbook#page" id=link href="#">Link</a><a class=internal-link data-href="../A/笔记.penbook" id=relative href="#">Relative</a><a class=internal-link href="/A/笔记.penbook" id=absolute>Absolute</a><a class=internal-link href="https://example.invalid/A/笔记.penbook" id=external>External</a><a class=internal-link href="A/white%20space.penbook" id=ambiguous>Ambiguous</a><a class=internal-link href="A/one%20space.penbook" id=encoded>Encoded</a><div contenteditable=true><a class=internal-link data-href="A/笔记.penbook" id=editor href="#">Editable</a></div></article>'+
  '<iframe></iframe><script src=/fixture.js></script>';
const server=createServer((req,res)=>{
  if(req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(bundle.contents);}else if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html);}
  else res.writeHead(404).end();
});
const dir=await mkdtemp(join(tmpdir(),'penbook-open-intent-browser-'));
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const url='http://127.0.0.1:'+server.address().port+'/';
const processChrome=spawn(chrome,['--headless','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+dir,url],{stdio:'ignore'});
const close=new Promise(ok=>processChrome.once('close',ok));
let socket;
try{
  const start=Date.now();let port,targets;
  while(Date.now()-start<8000){
    try{
      [port]=(await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n');
      targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
      if(targets.some(t=>t.url===url))break;
    }catch{/* Wait for Chromium listener. */}
    await new Promise(r=>setTimeout(r,100));
  }
  const target=targets?.find(t=>t.url===url);assert(target,'fixture browser target');
  socket=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',fail,{once:true});});
  let count=0;const calls=new Map();
  socket.addEventListener('message',e=>{
    const d=JSON.parse(e.data),pending=calls.get(d.id);if(!pending)return;
    calls.delete(d.id);clearTimeout(pending.timer);if(d.error)pending.fail(Error(d.error.message));else pending.ok(d.result);
  });
  const send=(method,params={})=>new Promise((ok,fail)=>{
    const id=++count,timer=setTimeout(()=>{calls.delete(id);fail(Error('Chromium timeout '+method));},3000);
    calls.set(id,{ok,fail,timer});socket.send(JSON.stringify({id,method,params}));
  });
  const evalJs=async expression=>{
    const r=await send('Runtime.evaluate',{expression,returnByValue:true});assert(!r.exceptionDetails,r.exceptionDetails?.exception?.description);
    return r.result.value;
  };
  while(!(await evalJs('Boolean(window.harness)'))&&Date.now()-start<8000)await new Promise(r=>setTimeout(r,100));
  assert(await evalJs('Boolean(window.harness)'));
  const take=(path,other=false)=>evalJs('harness.use('+JSON.stringify(path)+','+other+')');
  const click=async(id,button='left',modifiers=0)=>{
    const expr=id==='iframe'?"(()=>{const outer=document.querySelector('iframe').getBoundingClientRect(),r=harness.other().querySelector('.nav-file-title').getBoundingClientRect();return {x:outer.x+r.x+20,y:outer.y+r.y+8};})()"
      :"(()=>{const r=document.querySelector('#"+id+"').getBoundingClientRect();return {x:r.x+20,y:r.y+8};})()";
    const p=await evalJs(expr);await send('Input.dispatchMouseEvent',{type:'mousePressed',button,clickCount:1,modifiers,...p});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',button,clickCount:1,modifiers,...p});
  };
  const a='A/笔记.penbook',b='B/笔记.penbook';
  assert.equal(await take(a),false,'restore and programmatic paths start inert');
  await evalJs('harness.synthetic("#file");harness.synthetic("#link")');
  assert.deepEqual(await evalJs('harness.known()'),[0,0]);
  assert.equal(await take(a),false,'synthetic clicks are ignored before resolving a path');
  for(const id of ['folder','quick','foreign','external','absolute','ambiguous','editor','other-ext']){
    await click(id);assert.equal(await take(a),false,id);assert.equal(await take(b),false,id);
    assert.equal(await take('A/white space.penbook'),false,id);
    assert.equal(await take('A/white%20space.penbook'),false,id);
  }
  await click('file','right');assert.equal(await take(a),false,'context menu is not open');
  await click('file','left',8);assert.equal(await take(a),false,'selection range gesture is not open');
  await click('file');assert.equal(await take(b),false);assert.equal(await take(a,true),false);assert(await take(a));assert.equal(await take(a),false);
  await click('file','middle');assert(await take(a),'trusted middle button routes to tab');
  await click('link');assert(await take(a));
  await click('relative');assert(await take(a),'relative rendered link via verified source resolver');
  await click('encoded');assert(await take('A/one space.penbook'),'unambiguous encoded href resolved');
  await evalJs('document.querySelector("#link").focus()');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
  assert(await take(a),'browser-native keyboard activation on supported anchor');
  await evalJs('harness.block(true)');await click('file');assert.equal(await take(a),false,'already loaded view not ticketed');
  await evalJs('harness.block(false)');await click('file');await evalJs('harness.tick(1501)');assert.equal(await take(a),false);
  assert(await evalJs('harness.mark()'));assert(await take(a),'explicit Penbook picker callback can mark canonical TFile');
  await click('iframe');assert.equal(await take(b),false);assert(await take(b,true),'independent renderer document');
  await click('iframe');await evalJs('harness.offOther()');assert.equal(await take(b,true),false,'unmount clears pending scope');
  await click('iframe');assert.equal(await take(b,true),false,'unmounted listener does not issue new ticket');
  await click('file');await evalJs('harness.off()');assert.equal(await take(a),false);
  await click('file');assert.equal(await take(a),false);
  console.log('PASS real trusted click, keyboard link, native middle-click, scope and cleanup; skipped unresolved suggestions, background/restore, open sessions and synthetic events');
}finally{socket?.close();processChrome.kill();await close;await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
