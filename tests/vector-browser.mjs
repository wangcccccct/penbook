/* Optional Mac/local Chromium smoke; never uses a real browser profile or vault. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';
import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {createCanvas,loadImage} from '@napi-rs/canvas';

const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip vector-browser: set PENBOOK_TEST_BROWSER to a local Chromium binary');process.exit(0);}
const d=await PDFDocument.create(),font=await d.embedFont(StandardFonts.Helvetica);
const tile=createCanvas(6,4),tc=tile.getContext('2d');tc.fillStyle='#167c50';tc.fillRect(0,0,6,2);tc.fillStyle='#292c97';tc.fillRect(0,2,6,2);
const png=await d.embedPng(tile.toBuffer('image/png'));
for(let i=0;i<3;i++){
 const p=d.addPage([260,180]);
 if(i!==2){p.drawRectangle({x:14,y:15,width:174,height:23,color:rgb(.13,.2,.51)});p.drawText('Native glyphs 2026',{x:22,y:124,size:18,font});}
 if(i!==0)p.drawImage(png,{x:144,y:42,width:96,height:64});
}
const pdf=Buffer.from(await d.save()),footer=pdf.subarray(pdf.lastIndexOf('startxref')),dir=await mkdtemp(join(tmpdir(),'penbook-vector-browser-'));
const source=`
import {PDFs} from './src/pdf';import {Renderer} from './src/render';import {newBook,stroke,item} from './src/model';
import {installHooks} from './src/storage-v2/hooks';import {pageSvg,parseVectorMarkup,VectorInk} from './src/vector-ink';import {pdfVectorMarkup} from './src/pdf-vector.mjs';
window.createEl=tag=>document.createElement(tag);
window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
const check=(v,label)=>{if(!v)throw Error(label)};
const run=async()=>{
 const book=newBook('fixture'),r=new Renderer(),p=book.pages[0];
 const ink=pageSvg(260,180,'ink');ink.style.width='260px';ink.style.height='180px';document.body.append(ink);
 const ob=stroke([[5,14,.5],[33,20,.7],[128,56,.45]],'#b23814',4,'fountain'),painter=new VectorInk(ink);
 check(painter.paint([ob],[undefined],book,r),'real ink SVG paint');
 const live=ink.querySelector('path'),path=live?.getAttribute('d'),group=ink.firstElementChild;
 check(path?.startsWith('M')&&live.getBBox().width>110,'ink outline geometry');
 const firstBox=live.getBoundingClientRect();ink.style.width='1040px';ink.style.height='720px';
 check(live.getBoundingClientRect().width/firstBox.width>3.9,'native ink scales at 4x');
 check(painter.paint([ob],[undefined],book,r)&&ink.firstElementChild===group,'stable node reused');
 const second=stroke([[50,15,.4],[74,40,.75]],'#3a4c90',3,'fountain');
 check(painter.paint([second,ob],[undefined,undefined],book,r)&&ink.children[1]===group,'correct drawing order');
 ob.frozenInk=[[[0,0],[18,0],[18,5],[0,5]]];
 check(painter.paint([ob],[undefined],book,r)&&path!==ink.querySelector('path')?.getAttribute('d'),'erasure geometry invalidates SVG');
 const invalid={...ob,color:'url(https://example.invalid/unsafe)'};
 check(!painter.paint([invalid],[undefined],book,r),'external CSS paint cannot be used');
 check(!parseVectorMarkup('<svg onload="alert(1)"><script/></svg>'),'active SVG must not mount');
 check(!parseVectorMarkup('<image href="https://example.invalid/a.png"/>'),'external SVG image must not mount');
 // Per-pixel assertion well away from antialiased boundaries. The data SVG
 // is rendered by the browser, not a second approximation of Porter-Duff math.
 const px=(c,x,y)=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data.slice(0,3));
 const blend=(dest,source)=>dest.map((v,i)=>Math.round(v*(.7+.3*source[i]/255)));
 const compare=(actual,expected,label,tol=3)=>check(actual.every((v,i)=>Math.abs(v-expected[i])<=tol), label+': actual '+actual+' expected '+expected);
 const high=stroke([[10,25,.5],[128,25,.5]],'#20d020',20,'highlighter');
 const cross=stroke([[45,5,.5],[45,65,.5]],'#d02080',20,'highlighter');
 const graphics=new PDFs(),cases=[
   {color:'#ffffff',bg:[255,255,255]},
   {color:'#204060',bg:[32,64,96]},
   {color:'#ffffff',bg:[22,124,80],scan:true}
 ];
 book.resources.scan={data:'${tile.toBuffer('image/png').toString('base64')}',name:'scan.png',type:'image',mime:'image/png'};
 try{
  for(const test of cases){
   const bp={...p,paper:'blank',color:test.color,width:140,height:70,items:[high,cross],background:test.scan?{resource:'scan'}:undefined};
   const bg=await graphics.canvas(bp,book,r,1,'background'),raster=await graphics.canvas(bp,book,r,1);
   const vec=pageSvg(140,70,'ink'),vector=new VectorInk(vec),checkSvg=vector.paint(bp.items,[undefined,undefined],book,r);
   check(checkSvg&&vec.querySelectorAll('path').length===2,'SVG contains two editable vector outlines');
   check([...vec.children].every(n=>n.style.mixBlendMode==='multiply'),'committed SVG groups use multiply');
   const svg='<svg xmlns="http://www.w3.org/2000/svg" width="140" height="70"><image width="140" height="70" href="'+bg.toDataURL()+'"/>'+vec.innerHTML+'</svg>';
   const decodeImage=async uri=>{const im=new Image();im.src=uri;await im.decode();const c=document.createElement('canvas');c.width=140;c.height=70;c.getContext('2d').drawImage(im,0,0);return c;};
   const svgPixels=await decodeImage('data:image/svg+xml,'+encodeURIComponent(svg)), png=await decodeImage(raster.toDataURL());
   const backing=px(bg,30,25),one=blend(backing,[32,208,32]),two=blend(one,[208,32,128]);
   if(!test.scan)compare(backing,test.bg,'fixture background');
   for(const [key,c] of [['Canvas',raster],['PNG',png],['SVG',svgPixels]]){
    compare(px(c,30,25),one,key+' single highlight, '+test.color+' '+!!test.scan);compare(px(c,45,25),two,key+' overlap, '+test.color+' '+!!test.scan);
   }
   const exported=await graphics.export(book,[bp],r,'all');
   book.resources.rendered={name:'output.pdf',type:'pdf',mime:'application/pdf',data:btoa(Array.from(exported,b=>String.fromCharCode(b)).join(''))};
   const reopened=await graphics.canvas({...bp,items:[],background:{resource:'rendered'}},book,r,1,'all');
   compare(px(reopened,30,25),one,'PDF single highlight, '+test.color+' '+!!test.scan,4);
   compare(px(reopened,45,25),two,'PDF overlap, '+test.color+' '+!!test.scan,4);
   // The renderer cache indexes resources by persistent keys, as real notebooks do.
   await graphics.clear();
  }
 }finally{await graphics.clear();}
 book.resources.pdf={data:'${pdf.toString('base64')}',name:'fixture.pdf',type:'pdf',mime:'application/pdf'};
 const pdfs=new PDFs();
 const sig=new AbortController();
 try{
  for(let k=0;k<3;k++){
   const page={...p,width:260,height:180,background:{resource:'pdf',page:k}};
   const result=await pdfs.vectorBackground(page,book,sig.signal);
   if(k===2){check(!result,'scan-only page returns no SVG');continue}
   check(result,'native PDF scene '+k);
   const e=parseVectorMarkup(pdfVectorMarkup(result.scene,'p-'+k,result.viewport,result.crop,260,180));check(e,'parse native PDF SVG '+k);
   const view=pageSvg(260,180,'pdf');view.style.width='260px';view.style.height='180px';
   view.replaceChildren(...Array.from(e.children));document.body.append(view);
   check(view.querySelector('path[data-pb-glyph]')?.getBBox().width>0,'glyph outline is an actual path');
   check(k===0 ? !view.querySelector('image') : view.querySelector('image')?.getAttribute('href').startsWith('data:image/png;base64,'),'mixed source: native SVG glyphs with only original raster pixels');
   const b=view.querySelector('g').getBoundingClientRect();view.style.width='1040px';view.style.height='720px';
   check(view.querySelector('g').getBoundingClientRect().width/b.width>3.9,'PDF vectors retain geometry at 4x');
   check((await pdfs.vectorBackground(page,book,sig.signal))===result,'bounded vector scene cache reused across zoom');
  }
  // A valid PDF's xref points to the exact same offsets; repeat its tiny trailer
  // beyond a large, unreferenced space-filled gap, without allocating the gap.
  const head=Uint8Array.from(atob('${pdf.toString('base64')}'),c=>c.charCodeAt(0)),tail=Uint8Array.from(atob('${footer.toString('base64')}'),c=>c.charCodeAt(0));
  const base=91*1024*1024-tail.length,large={name:'range.pdf',type:'pdf',mime:'application/pdf'};
  Object.defineProperty(large,'data',{get(){throw new Error('large PDF cannot be read whole')}});
  let reads=0;
  const range={size:base+tail.length,read:async(a,n)=>{
    reads+=n;const b=new Uint8Array(n).fill(32);
    if(a<head.length)b.set(head.subarray(a,Math.min(head.length,a+n)));
    if(a+n>base){const j=Math.max(a,base);b.set(tail.subarray(j-base,a+n-base),j-a)}
    return b;
  }};
  installHooks({sourceFor:r=>r===large?range:undefined,pendingPage:()=>null,snapshotStub:()=>null,pageSearchText:()=>''});
  book.resources.large=large;
  const vector=await pdfs.vectorBackground({...p,width:260,height:180,background:{resource:'large',page:0}},book,sig.signal);
  check(vector?.scene&&reads<=512*1024,'large V2 PDF vector page read in bounded ranges: '+reads);
 }finally{await pdfs.clear();}
 // Screenshot real sheet stacking: one vector stroke underneath the single
 // transient highlight canvas. A separate strip shows that the live layer
 // does not replace the dark/colored page background or committed stroke.
 const sheet=document.createElement('div');sheet.className='pb-sheet';sheet.style.cssText='position:fixed;left:0;top:0;width:140px;height:70px;background:#204060;z-index:9999';
 const under=new VectorInk(pageSvg(140,70,'pb-vector-ink'));
 check(under.paint([high],[undefined],book,r),'committed SVG can receive transient ink');
 sheet.append(under.el);
 const front=document.createElement('canvas');front.width=140;front.height=70;front.className='pb-highlight-preview';sheet.append(front);
 r.draw(front.getContext('2d'),cross);document.body.append(sheet);
 await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
 document.body.dataset.result='pass';await fetch('/result',{method:'POST',body:'pass'});
};
run().catch(e=>{document.body.dataset.result='fail';void fetch('/result',{method:'POST',body:e.stack||e.message});});
`;
const bundle=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',plugins:[pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{
 const address=req.url||'';
 if(address==='/result'){const parts=[];for await(const chunk of req)parts.push(chunk);result(Buffer.concat(parts).toString());res.end('ok');return}
 if(address==='/test.css'){res.setHeader('Content-Type','text/css');res.end(await readFile('styles.css'));return}
 if(address==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/test.css"><body data-result="running"><script src="/test.js"></script>');return}
 if(address==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents);return}
 res.statusCode=404;res.end('');
});
try{
 await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok)});
 const url=`http://127.0.0.1:${server.address().port}/`;
 const proc=spawn(browser,['--headless','--remote-debugging-port=0','--force-device-scale-factor=1','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-component-extensions-with-background-pages','--disable-component-update','--disable-sync','--no-proxy-server','--no-first-run','--no-default-browser-check','--user-data-dir='+join(dir,'profile'),url]);
 let log='';proc.stderr.setEncoding('utf8').on('data',d=>log+=d);
 const close=new Promise((ok,fail)=>{proc.on('close',ok);proc.on('error',fail);});
 let stop;
 try{
  const output=await Promise.race([done,close.then(code=>'Browser exited before result ('+code+'): '+log),new Promise(ok=>stop=setTimeout(()=>ok('Browser timed out: '+log),25000))]);
  assert.equal(output,'pass');
  const [port]=(await readFile(join(dir,'profile','DevToolsActivePort'),'utf8')).split('\n');
  const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json(),tab=tabs.find(t=>t.url===url);
  assert.ok(tab,'headless fixture tab');
  const ws=new WebSocket(tab.webSocketDebuggerUrl);
  const {data}=await new Promise((ok,fail)=>{
    const timer=setTimeout(()=>fail(new Error('Screenshot timed out')),15000);
    const request=(id,method,params)=>ws.send(JSON.stringify({id,method,params}));
    ws.addEventListener('open',()=>request(1,'Runtime.evaluate',{
      expression:"new Promise(ok=>{const loop=()=>document.querySelector('.pb-sheet')&&document.body.dataset.result==='pass'?ok(true):requestAnimationFrame(loop);loop()})",
      awaitPromise:true
    }),{once:true});
    ws.addEventListener('message',event=>{
      const response=JSON.parse(event.data);
      if(response.error){clearTimeout(timer);fail(new Error(response.error.message));}
      else if(response.id===1)request(2,'Page.captureScreenshot',{format:'png'});
      else if(response.id===2){clearTimeout(timer);ok(response.result);}
    });
    ws.addEventListener('error',()=>{clearTimeout(timer);fail(new Error('Fixture screenshot connection failed'));},{once:true});
  }).finally(()=>ws.close());
  const c=createCanvas(140,70).getContext('2d');
  c.drawImage(await loadImage(Buffer.from(data,'base64')),0,0);
  const positions=[[3,3,[32,64,96]],[30,25,[24,60,71]],[45,25,[22,45,60]]];
  for(const [x,y,value] of positions){
    const actual=[...c.getImageData(x,y,1,1).data.slice(0,3)];
    assert.ok(actual.every((v,i)=>Math.abs(v-value[i])<=3),'live/committed sheet blend at '+x+','+y+': '+actual+' expected '+value);
  }
 }finally{clearTimeout(stop);proc.kill();await close.catch(()=>{});}
 console.log('PASS headless local Chromium: multiply across Canvas/PNG/SVG/PDF on light, dark and scanned backgrounds (single and overlap); screenshot confirms preview canvas blends over committed SVG; genuine SVG ink and glyph paths, mixed embedded raster, scan-only fallback, 4× zoom, cache/order, erasure, external paint rejection, bounded range read on 91 MiB V2 PDF');
}finally{server.close();await rm(dir,{force:true,recursive:true});}
