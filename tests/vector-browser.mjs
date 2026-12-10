/* Optional Mac/local Chromium smoke; never uses a real browser profile or vault. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {createCanvas} from '@napi-rs/canvas';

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
 book.resources.pdf={data:'${pdf.toString('base64')}',name:'fixture.pdf',type:'pdf',mime:'application/pdf'};
 const pdfs=new PDFs(a=>location.origin+'/assets/'+a);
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
 document.body.dataset.result='pass';await fetch('/result',{method:'POST',body:'pass'});
};
run().catch(e=>{document.body.dataset.result='fail';void fetch('/result',{method:'POST',body:e.stack||e.message});});
`;
const plugin={name:'pdf-worker-source',setup(builder){builder.onLoad({filter:/[/\\]pdf\.worker\.mjs$/},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}));}};
const bundle=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',plugins:[plugin]});
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{
 const address=req.url||'';
 if(address==='/result'){const parts=[];for await(const chunk of req)parts.push(chunk);result(Buffer.concat(parts).toString());res.end('ok');return}
 if(address==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><body data-result="running"><script src="/test.js"></script>');return}
 if(address==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents);return}
 if(/^\/assets\/(cmaps|standard_fonts|wasm)\/[a-zA-Z0-9_.-]+$/.test(address)){
    try{res.end(await readFile(resolve('node_modules/pdfjs-dist',address.slice(8))));return}catch{/* Unavailable */}
 }
 res.statusCode=404;res.end('');
});
try{
 await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok)});
 const url=`http://127.0.0.1:${server.address().port}/`;
 const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-component-extensions-with-background-pages','--disable-component-update','--disable-sync','--no-proxy-server','--no-first-run','--no-default-browser-check','--user-data-dir='+join(dir,'profile'),url]);
 let log='';proc.stderr.setEncoding('utf8').on('data',d=>log+=d);
 const close=new Promise((ok,fail)=>{proc.on('close',ok);proc.on('error',fail);});
 let stop;
 try{
  const output=await Promise.race([done,close.then(code=>'Browser exited before result ('+code+'): '+log),new Promise(ok=>stop=setTimeout(()=>ok('Browser timed out: '+log),25000))]);
  assert.equal(output,'pass');
 }finally{clearTimeout(stop);proc.kill();await close.catch(()=>{});}
 console.log('PASS headless local Chromium: genuine SVG ink and glyph paths, mixed embedded raster, scan-only fallback, 4× zoom, cache/order, erasure, external paint rejection, bounded range read on 91 MiB V2 PDF');
}finally{server.close();await rm(dir,{force:true,recursive:true});}
