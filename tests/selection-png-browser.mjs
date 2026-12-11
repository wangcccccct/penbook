import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawn} from 'node:child_process';import {createServer} from 'node:http';import {build} from 'esbuild';import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';import {createCanvas} from '@napi-rs/canvas';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip selection PNG browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const pdf=await PDFDocument.create(),page=pdf.addPage([225,180]),f=await pdf.embedFont(StandardFonts.Helvetica);page.drawRectangle({x:0,y:0,width:225,height:180,color:rgb(.92,.85,.74)});page.drawRectangle({x:90,y:0,width:40,height:180,color:rgb(.38,.72,.58)});page.drawRectangle({x:0,y:65,width:225,height:15,color:rgb(.20,.42,.72)});page.drawText('Crop fixture',{x:38,y:124,font:f,size:13});
const scans=createCanvas(180,126),sc=scans.getContext('2d');sc.fillStyle='#ac9262';sc.fillRect(0,0,180,126);sc.fillStyle='#807061';sc.fillRect(0,63,180,63);
const stub={name:'Obsidian dialog test',setup(b){b.onResolve({filter:/^obsidian$/},()=>({path:'host',namespace:'host'}));b.onLoad({filter:/.*/,namespace:'host'},()=>({loader:'js',contents:`
export class Modal{constructor(){this.contentEl=document.createElement('div');this.titleEl=document.createElement('h2');}open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}}
export class App{};export class Notice{constructor(text){window.lastNotice=text;}}
` }));}};
const source=String.raw`
import {PDFs} from './src/pdf';
import {item,newBook,stroke} from './src/model';
import {Renderer} from './src/render';
import {flipSelectedShapes} from './src/shape-style';
import {paintSelectionPng,selectionCrop} from './src/selection-png';
import {ownerElement} from './src/owner-element';
import {SelectionPngDialog} from './src/selection-png-dialog';
window.createEl=tag=>document.createElement(tag);
Object.defineProperty(HTMLElement.prototype,'win',{get(){return this.ownerDocument.defaultView;}});
Object.assign(HTMLElement.prototype,{setText(s){this.textContent=s;},empty(){this.replaceChildren();},createEl(tag,o={}){const el=document.createElement(tag);if(o.text)el.textContent=o.text;if(o.cls)el.className=o.cls;if(o.value!==undefined)el.value=o.value;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);this.append(el);return el;},createDiv(cls){return this.createEl('div',{cls});}});
const check=(yes,msg)=>{if(!yes)throw Error(msg);};
const rejects=async (fn,pattern)=>{try{await fn();}catch(e){check(pattern.test(e.message),String(e));return;}throw Error('accepted unexpected export');};
const pixels=(canvas,x=0,y=0,w=canvas.width,h=canvas.height)=>canvas.getContext('2d').getImageData(x,y,w,h).data;
const popout=document.createElement('iframe');
document.body.append(popout);
let ownerCanvases=0;
const popoutDoc=popout.contentDocument;
popout.contentWindow.Node.prototype.createEl=function(tag){
 const el=this.ownerDocument.createElement(tag);this.append(el);
 if(tag==='canvas')ownerCanvases++;
 return el;
};
const scratch=ownerElement(popoutDoc,'canvas');
check(scratch.ownerDocument===popoutDoc&&!scratch.isConnected&&ownerCanvases===1,'detached scratch renderer created in its owning popup realm');
const decode=async blob=>{const image=await createImageBitmap(blob),c=document.createElement('canvas');c.width=image.width;c.height=image.height;c.getContext('2d').drawImage(image,0,0);image.close();return c;};
const difference=(a,b)=>{let total=0,severe=0;for(let i=0;i<a.length;i++) {let d=Math.abs(a[i]-b[i]);total+=d;if(d>10)severe++;}return [total/a.length,severe/a.length];};
const wait=async predicate=>{for(let i=0;i<200;i++){if(predicate())return;await new Promise(ok=>setTimeout(ok,10));}throw Error('timed out');};
const run=async()=>{
 const pdf=new PDFs(),times={};
 try{
 for(const kind of ['light','dark','scan','pdf']){
   const r=new Renderer(),book=newBook(),page=book.pages[0];
   page.width=200;page.height=150;page.spacing=19;page.paper='grid';page.color=kind==='dark'?'#283245':'#fffefa';
   if(kind==='scan'){book.resources.paper={type:'image',mime:'image/png',data:'__SCAN__'};page.background={resource:'paper'};page.backgroundRotation=90;}
   if(kind==='pdf'){book.resources.pdf={type:'pdf',mime:'application/pdf',data:'__PDF__'};page.background={resource:'pdf',page:0};page.backgroundCrop={x:.1,y:.2,w:.8,h:.63};page.backgroundRotation=90;}
   const shape={...item('shape',51,34,52,40,'#26b91a'),shape:'triangle',rotation:33,width:6,fill:true};
   const high=stroke([[46,55,.4],[109,55,.4]],'#dbb821',12,'highlighter'),hi2=stroke([[82,33,.4],[82,84,.4]],'#f36715',12,'highlighter');
   const privateUnselected={...item('shape',44,42,22,22,'#e900ff'),shape:'rectangle',fill:true};
   const items=[shape,high,hi2];page.items=[shape,privateUnselected,high,hi2];
   const original=JSON.stringify(book),signal=new AbortController().signal;
   for(const overlay of [true,false]){
     const withBackground=overlay?undefined:(canvas,crop,sig)=>pdf.renderBackground(canvas,page,book,r,2,sig,crop);
     const {crop,blob}=await paintSelectionPng(document,page,book,items,2,r,signal,withBackground),actual=await decode(blob);
     check(blob.type==='image/png'&&actual.width===crop.pixelWidth&&actual.height===crop.pixelHeight,'dimensions');
     check(crop.left>=0&&crop.top>=0&&crop.width<100&&crop.height<100&&crop.left+crop.width<=page.width,'bounded visible geometry '+JSON.stringify(crop));
     const expectedCanvas=await pdf.canvas({...page,items},book,r,2,overlay?'ink':'all');
     const ds=difference(pixels(actual),pixels(expectedCanvas,crop.left*2,crop.top*2,actual.width,actual.height));
     times[kind+(overlay?'Overlay':'WithBg')]=ds;
     check(ds[0]<1.2&&ds[1]<.02,kind+' crop differs '+ds);
     const p=pixels(actual);check(!p.some((v,i)=>i%4===0&&v===233&&p[i+1]===0&&p[i+2]===255),'unselected penbook content leaked');
     if(overlay)check(p[3]===0&&p.some((v,i)=>i%4===3&&v>0),'PNG truly transparent except selected marks');
     if(kind==='pdf'&&!overlay){
       const wrongOrigin=difference(p,pixels(expectedCanvas,0,0,actual.width,actual.height));
       check(wrongOrigin[0]>10,'nonuniform rotated PDF fixture catches offset errors');
     }
     const full=await pdf.canvas(page,book,r,2,overlay?'ink':'all');
     check(difference(p,pixels(full,crop.left*2,crop.top*2,actual.width,actual.height))[0]>.15,'privacy fixture has positive control');
   }
   check(JSON.stringify(book)===original,'source non-mutating');
 }
 const r=new Renderer(),book=newBook(),page=book.pages[0],object=item('shape',8,8,20,24,'black');
 page.width=240;page.height=170;page.paper='blank';
 const poly={...item('shape',63,53,105,52,'#281859'),shape:'polygon',rotation:31,bw:100,bh:65,points:[[4,5,.5],[27,7,.5],[22,23,.5],[3,14,.5]],fill:true,fillColor:'#65e000',width:3};
 const arrow={...item('shape',60,51,98,54,'#bc3535'),shape:'arrow',rotation:-36,bw:120,bh:42,points:[[5,8,.5],[39,15,.5]],width:4,strokeStyle:'dashed'};
 for(const variant of [poly,arrow])for(const side of ['horizontal','vertical']){
   const mirrored=flipSelectedShapes([variant],side);
   const result=await paintSelectionPng(document,page,book,mirrored,2,r,new AbortController().signal);
   const png=await decode(result.blob),actual=pixels(png),full=await pdf.canvas({...page,items:mirrored},book,r,2,'ink');
   const {left,top}=result.crop,placement=pixels(full,left*2,top*2,png.width,png.height);
   const dx=difference(actual,placement),count=bytes=>bytes.filter((val,i)=>i%4===3&&val>0).length;
   check(count(actual)>100&&count(actual)===count(pixels(full))&&dx[0]<.7,
     'asymmetric mirrored '+variant.shape+' '+side+' crop preserves all ink '+JSON.stringify({crop:result.crop,dx,full:count(pixels(full)),cropInk:count(actual)}));
 }

 await rejects(()=>selectionCrop(page,[{...object,x:Infinity}],2),/无效/);
 await rejects(()=>selectionCrop(page,[{...object,x:-80}],2),/页面内/);
 await rejects(()=>selectionCrop({width:20000,height:20000},[{...object,w:5000,h:5000}],4),/过大/);
 const abort=new AbortController();
 await rejects(()=>paintSelectionPng(document,page,book,[object],1,r,abort.signal,async()=>abort.abort()),/abort/i);
 await rejects(()=>paintSelectionPng(document,page,book,[{...object,kind:'image',pdfNative:{}}],1,r,new AbortController().signal),/PDF 批注/);
 await rejects(()=>paintSelectionPng(document,page,book,[{...object,kind:'image'}],1,r,new AbortController().signal),/缺少图片资源/);
 const nativeImage={...object,kind:'image',resource:'native',pdfNative:{resource:'fixture'}};
 book.resources.native={type:'image',mime:'image/png',data:'__SCAN__'};
 const ap=await paintSelectionPng(popoutDoc,page,book,[nativeImage],1,r,new AbortController().signal);
 check(ownerCanvases===2&&!popoutDoc.querySelector('canvas'),'popup export used its own detached Canvas');popout.remove();
 check(pixels(await decode(ap.blob)).some((v,i)=>i%4===3&&v===255),'native annotation image representative rendered when present');
 let saveCount=0,copyCount=0;let valid=true;
 Object.defineProperty(navigator,'clipboard',{value:{write:async image=>{check((await image[0].getType('image/png')).type==='image/png','valid clipboard payload');copyCount++;}}});
 const dialog=new SelectionPngDialog({},()=>valid,(scale,background,signal)=>paintSelectionPng(document,page,book,[nativeImage],scale,r,signal,background?(canvas,crop,ss)=>pdf.renderBackground(canvas,page,book,r,scale,ss,crop):undefined),async blob=>{check(blob.type==='image/png','valid save payload');saveCount++;});
 dialog.open();
 const [saveBtn,copyBtn]=dialog.contentEl.querySelectorAll('button');
 await wait(()=>!saveBtn.disabled);
 check(saveCount===0&&copyCount===0,'preview has no side effects');
 saveBtn.click();await wait(()=>saveCount===1);check(copyCount===0,'save does not copy');
 copyBtn.click();await wait(()=>copyCount===1);check(saveCount===1,'copy does not save');
 valid=false;saveBtn.click();copyBtn.click();check(copyCount===1&&saveCount===1&&dialog.contentEl.querySelector('[role=status]').textContent.includes('已变更'),'stale output disabled at click');
 dialog.close();check(dialog.contentEl.querySelectorAll('*').length===0,'dialog cleanup');
 return times;
 }finally{await pdf.clear();}
};
run().then(times=>fetch('/result',{method:'POST',body:JSON.stringify({ok:true,times})}),error=>fetch('/result',{method:'POST',body:error.stack||String(error)}));`.replace('__PDF__',Buffer.from(await pdf.save()).toString('base64')).replaceAll('__SCAN__',scans.toBuffer('image/png').toString('base64'));
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const dir=await mkdtemp(join(tmpdir(),'penbook-selection-png-'));
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);result(Buffer.concat(chunks).toString());res.end('ok');}
else if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);}
else if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><script defer src="/test.js"></script>');}
else res.writeHead(404).end();});
try{await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok)});const url='http://127.0.0.1:'+server.address().port+'/';
const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
let log='';proc.stderr.setEncoding('utf8').on('data',d=>log+=d);
const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});let stop;
try{const output=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),45000))]);let summary;try{summary=JSON.parse(output)}catch{throw new Error(output);}assert.ok(summary.ok);console.log('PASS selection PNG crop pixels (transparent / light / dark / scanned / rotated/cropped PDF), bounds, stale, and dialog privacy:',JSON.stringify(summary.times));}
finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}}
finally{server.close();await rm(dir,{recursive:true,force:true});}
