import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip page audio browser test');process.exit(0);}

const source=`
import {PageAudioPanel} from './src/page-audio-panel';
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
function attr(el,o={}){if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v] of Object.entries(o.attr||{}))el.setAttribute(k,v);return el}
Object.defineProperty(HTMLElement.prototype,'win',{get(){return this.ownerDocument.defaultView}});
Object.assign(HTMLElement.prototype,{createEl(t,o){const el=attr(this.ownerDocument.createElement(t),o);this.append(el);return el;},createDiv(o){return this.createEl('div',o)},createSpan(o){return this.createEl('span',o)},setText(text){this.textContent=text},empty(){this.replaceChildren();}});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f){for(let i=0;i<120;i++){const x=f();if(x)return x;await wait(25)}throw Error('Timed out: '+document.body.textContent);}
const find=text=>[...document.querySelectorAll('.pb-local-audio:not([inert]) button')].find(b=>b.textContent===text);
async function run(){
 check(MediaRecorder.isTypeSupported('audio/webm;codecs=opus'),'expected real WebM available');
 const attachments=new Map(),page={id:'page'};let active=page,micRequest=0,request,track,panel;
 const realMedia=navigator.mediaDevices;
 check(realMedia,'synthetic localhost secure context');
 Object.defineProperty(realMedia,'getUserMedia',{configurable:true,value:(...args)=>{micRequest++;return request(...args)}});
 const ctx=new AudioContext(),anchor=document.createElement('div');
 const stream=()=>{const dest=ctx.createMediaStreamDestination(),osc=ctx.createOscillator();osc.connect(dest);osc.start();track=dest.stream.getAudioTracks()[0];return dest.stream;};
 document.body.append(anchor);
 const notices=[];
 const mount=(host=anchor)=>{panel=new PageAudioPanel(host,page,{current:()=>active,id:()=>crypto.randomUUID(),
  close:()=>panel.dispose(),notice:v=>notices.push(v),create:async(path,bytes)=>attachments.set(path,bytes),
  read:async(path,bytes)=>{const buffer=attachments.get(path);return buffer?.byteLength===bytes?buffer:undefined},
  attach:(p,r)=>{(p.audio??=[]).push(r)},removeReference:(p,id)=>p.audio=p.audio.filter(r=>r.id!==id)});};
 try{
  request=async()=>{throw new DOMException('denied','NotAllowedError')};mount();check(micRequest===0,'opening panel requested mic');find('开始录音').click();await until(()=>document.body.textContent.includes('无法使用麦克风'));check(attachments.size===0,'permission failure wrote');
  let release;request=()=>new Promise(r=>release=r);find('开始录音').click();await until(()=>release);panel.dispose();release(stream());await until(()=>track.readyState==='ended');check(attachments.size===0,'late grant wrote');
  request=async()=>{await ctx.resume();return stream()};mount();find('开始录音').click();await until(()=>find('停止录音'));await wait(780);
  find('停止录音').click();await until(()=>find('预览录音'));check(track.readyState==='ended','track left live');check(attachments.size===0,'preview implicitly saved');find('预览录音').click();
  let player=document.querySelector('audio');check(player?.src.startsWith('blob:')&&player.paused,'no autoplay');await player.play();await until(()=>player.currentTime>0.05);player.pause();
  find('保存到本页').click();await until(()=>page.audio?.length===1);check(attachments.size===1&&notices.some(n=>n.includes('录音已保存')),'attached once');check(!document.querySelector('audio'),'unused Blob URL still mounted');
  find('打开播放器').click();player=await until(()=>document.querySelector('audio'));await player.play();await until(()=>player.currentTime>0.05);player.pause();
  player.currentTime=0.4;await until(()=>!player.seeking);check(player.currentTime>0.35,'seek');
  find('移除此页关联').click();check(!page.audio.length&&attachments.size===1,'removing reference deleted audio');
  let accept;request=()=>new Promise(resolve=>accept=resolve);find('开始录音').click();await until(()=>accept);
  const adopted=document.createElement('iframe');document.body.append(adopted);
  adopted.contentDocument.body.append(panel.el);
  check(panel.owner!==panel.el.ownerDocument,'test needs real owner document adoption');
  accept(stream());await until(()=>track.readyState==='ended');
  await until(()=>!panel.el.isConnected);check(attachments.size===1,'adopted panel committed unexpected audio');
  adopted.remove();
  const popout=document.createElement('iframe');document.body.append(popout);
  const w=popout.contentWindow,doc=w.document;
  Object.defineProperty(w.HTMLElement.prototype,'win',{get(){return this.ownerDocument.defaultView}});
  for(const k of ['createEl','createDiv','createSpan','setText','empty'])w.HTMLElement.prototype[k]=HTMLElement.prototype[k];
  const hostInPopup=doc.createElement('div');doc.body.append(hostInPopup);
  let popupMic=0,popupUrls=0,popupRevoke=0,popupRecorder=0;
  Object.defineProperty(w.navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
   popupMic++;return stream();
  }});
  const Original=w.MediaRecorder;
  class LocalRecorder extends Original{constructor(...args){super(...args);popupRecorder++;}}
  Object.defineProperty(w,'MediaRecorder',{configurable:true,value:LocalRecorder});
  const makeUrl=w.URL.createObjectURL.bind(w.URL),revokeUrl=w.URL.revokeObjectURL.bind(w.URL);
  w.URL.createObjectURL=blob=>{popupUrls++;return makeUrl(blob);};
  w.URL.revokeObjectURL=url=>{popupRevoke++;revokeUrl(url);};
  const popButton=text=>[...doc.querySelectorAll('button')].find(b=>b.textContent===text);
  const mainRequests=micRequest;mount(hostInPopup);
  check(panel.owner===doc&&!popupMic,'popup opens without mic request');
  popButton('开始录音').click();await until(()=>popButton('停止录音'));await wait(500);
  popButton('停止录音').click();await until(()=>popButton('预览录音'));
  popButton('预览录音').click();check(doc.querySelector('audio')&&popupUrls===1&&popupRecorder===1&&popupMic===1&&micRequest===mainRequests,'capture, Blob URL, element and timer use popup owner, not main window');
  panel.dispose();check(popupRevoke===1&&attachments.size===1,'popup releases URL without unsolicited save');popout.remove();
  request=async()=>stream();mount();
  find('开始录音').click();await until(()=>find('停止录音'));active={id:'another-page'};window.dispatchEvent(new Event('pagehide'));await until(()=>track.readyState==='ended');check(attachments.size===1&&!document.querySelector('.pb-local-audio:not([inert])'),'detach leaked capture');
 }finally{panel?.dispose();await ctx.close();}
}
run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-audio-'));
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
  const proc=spawn(browser,['--headless','--disable-gpu','--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS local page audio: real WebM MediaRecorder and playback using synthetic Web Audio; denied permission and late-grant cancellation.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
