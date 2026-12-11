
import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawn} from 'node:child_process';import {createServer} from 'node:http';import {build} from 'esbuild';import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip graphite browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}

const source=String.raw`import {PDFs} from './src/pdf';
import {PDFDocument,PDFName,PDFDict,decodePDFRawStream} from 'pdf-lib';
import {Renderer} from './src/render';import {newBook,stroke,DEFAULT_INK,parseBook,encode} from './src/model';
import {itemSvg} from './src/svg-export';import {VectorInk} from './src/vector-ink';
import {importPdfPages} from './src/pdf-import';import {eraseStroke,splitErasedStroke} from './src/erase';
import {GRAPHITE_MAX_MARKS,graphiteTexture} from './src/graphite';
window.createEl=tag=>document.createElement(tag);window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
const chk=(ok,msg)=>{if(!ok)throw Error(msg)};
const points=(y,p)=>Array.from({length:121},(_,i)=>[25+i*1.12,y+Math.sin(i*.09)*.6,p]);
const make=(y,p,pen='pencil')=>({...stroke(points(y,p),'#221916',6,pen),ink:{...DEFAULT_INK}});
const w=211,h=166;
const canvas=(scale=1)=>{const c=createEl('canvas');c.width=w*scale;c.height=h*scale;return c;};
const pixels=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
const render=(items,r,scale=1,color='#ffffff')=>{
 const c=canvas(scale),ctx=c.getContext('2d');ctx.scale(scale,scale);ctx.fillStyle=color;ctx.fillRect(0,0,w,h);
 for(const o of items)r.draw(ctx,o);return c;
};
const region=(c,x1,x2,y1,y2,scale)=>{const d=pixels(c);const rows=[];
 for(let x=Math.floor(x1*scale);x<Math.floor(x2*scale);x++)for(let y=Math.floor(y1*scale);y<Math.floor(y2*scale);y++)rows.push(d[(y*c.width+x)*4]);
 return rows;};
const stats=values=>({d:values.reduce((sum,v)=>sum+255-v,0)/values.length,levels:new Set(values).size,marked:values.filter(v=>v<235).length/values.length});
const compare=(a,b)=>{const x=pixels(a),y=pixels(b);let sum=0,big=0;for(let i=0;i<x.length;i+=4){const d=Math.abs(x[i]-y[i]);sum+=d;if(d>20)big++;}
 return {mad:sum/(x.length/4),big:big/(x.length/4)};};
const decode=async (url,scale=1)=>{const im=new Image();im.src=url;await im.decode();const c=canvas(scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c;};
async function svg(p,book,r,scale){
 const c=canvas();
 const raw='<svg xmlns="http://www.w3.org/2000/svg" width="'+p.width*scale+'" height="'+p.height*scale+'" viewBox="0 0 '+w+' '+h+'"><rect width="'+w+'" height="'+h+'" fill="'+p.color+'"/>'+p.items.map((o,i)=>itemSvg(o,book,r,c.getContext('2d'),'g'+i)).join('')+'</svg>';
 chk(raw.includes('fill-opacity')&&!raw.includes('<image')&&!raw.includes('<filter'),'actual vector geometry');
 return decode('data:image/svg+xml,'+encodeURIComponent(raw),scale);
}
const run=async()=>{
 const graphics=new PDFs(),r=new Renderer(),book=newBook('graphite fixture'),page=book.pages[0];Object.assign(page,{width:w,height:h,paper:'blank',color:'#ffffff'});
 const light=make(24,.13),heavy=make(48,.92),ball=make(74,.92,'ballpoint'),tap=stroke([[22,126,.72]],'#221916',6,'pencil');
 // Independently compare every shade-prefix under reverse direction and
 // subpixel bounds rebasing. Device input tests exercise the actual canvas.
 const long=Array.from({length:1501},(_,i)=>[90+i*.17,100+Math.sin(i*.027),.47+(i%13)/24]);
 const pathAt=(pts,width)=>graphiteTexture(pts,width,'solid',true).paths;
 const tapPaths=pathAt(long.slice(0,1),6),shortPaths=pathAt(long.slice(0,20),6),longPaths=pathAt(long,6);
 chk(tapPaths.every((e,i)=>shortPaths[i].startsWith(e))&&shortPaths.every((e,i)=>longPaths[i].startsWith(e)),'same physical graphite marks append in all shade layers');
 const reverse=[[10200,126,.8],[9200,126,.9],[20,126,.5],[20,190,.5]];
 const early=pathAt(reverse.slice(0,2),6),end=pathAt(reverse,6);
 chk(early.every((e,i)=>end[i].startsWith(e))&&end[0].includes('20,'),'extreme long path neither reassigns old particles nor loses its far endpoint');
 const legacyMark={...heavy,pencilDeposit:undefined};
 chk(graphiteTexture(legacyMark.points,6,'solid').marks<=GRAPHITE_MAX_MARKS&&rendererLegacy(legacyMark),'pre-fix pencil representation still supported');
 function rendererLegacy(o){return itemSvg(o,book,r,canvas().getContext('2d'),'legacy-graphite').includes('clip-path="url(#edge-legacy-graphite)');}
 const zoom=4,lightHeavy=render([light,heavy,ball,tap],r,zoom);
 const l=stats(region(lightHeavy,37,145,22,26,zoom)),p=stats(region(lightHeavy,37,145,46,50,zoom)),b=stats(region(lightHeavy,37,145,72,76,zoom)),edge=stats(region(lightHeavy,37,145,50,51,zoom));
 chk(p.d>l.d*2&&p.marked>l.marked*1.45,'pressure should change density, not global opacity '+JSON.stringify({l,p}));
 chk(p.d>24&&l.d>3&&b.d>p.d*1.2&&p.levels>b.levels+12&&edge.d<p.d*.65,'graphite is visible with distinct non-uniform grain and feathered edges '+JSON.stringify({l,p,b,edge}));
 chk(stats(region(lightHeavy,19,25,123,129,zoom)).d>3,'tap deposits a graphite stamp');
 const erased=make(101,.81);
 chk(!eraseStroke(erased,[80,101,.5],7,false,false,r.strokeOutline(erased))&&erased.frozenInk?.length,'real eraser clips graphite');
 const eraseImage=render([erased],r,zoom);
 const erasedCenter=stats(region(eraseImage,76,84,99,103,zoom)),erasedBeyond=stats(region(eraseImage,90,130,98,103,zoom));
 chk(erasedCenter.d===0&&erasedBeyond.d>15,'erased pixels stay empty and untouched graphite visible: '+JSON.stringify({erasedCenter,erasedBeyond}));
 const rotated={...erased,id:crypto.randomUUID(),y:129,rotation:-9};
 const split=splitErasedStroke(erased,r.strokeOutline(erased));
 chk(split.length===2,'disconnected erased pencil splits');
 chk(compare(render(split,r,zoom),eraseImage).mad<.1,'split preserves exact texture outside the gap');
 const dashed={...make(147,.78),strokeStyle:'dashed'};
 page.items=[light,heavy,ball,erased,rotated,dashed,tap];
 const canvasRef=render(page.items,r,zoom),repeat=render(page.items,new Renderer(),zoom);
 chk(compare(canvasRef,repeat).mad===0,'fresh render deterministic');
 const legacy=parseBook(JSON.stringify(book));chk(compare(canvasRef,render(legacy.pages[0].items,new Renderer(),zoom)).mad===0,'ordinary notebook JSON preserves the pencil recipe and exact pixels');
 const live=new VectorInk(createSvg('svg'));document.body.append(live.el);
 chk(live.paint(page.items,[],book,r)&&live.el.querySelectorAll('path').length>8&&!live.el.querySelector('image'),'actual committed vector layer accepts graphite');
 const native={...light,pdfMarkup:{subtype:'Ink'}};
 chk(!itemSvg(native,book,r,canvas().getContext('2d'),'native').includes('fill-opacity'),'no adoption of foreign/native PDF ink');
 const svgDiff=compare(canvasRef,await svg(page,book,r,zoom));
 const pngDiff=compare(canvasRef,await decode(canvasRef.toDataURL('image/png'),zoom));
 chk(svgDiff.mad<1.7&&svgDiff.big<.026&&pngDiff.mad<.5&&pngDiff.big===0,'zoom/PNG/SVG '+JSON.stringify({svgDiff,pngDiff}));
 const dark={...page,color:'#344052',items:page.items.map(o=>({...o,color:'#f0dac5'}))};
 const darkSvg=compare(render(dark.items,r,zoom,dark.color),await svg(dark,book,r,zoom));
 chk(darkSvg.mad<1.6&&darkSvg.big<.03,'dark theme and colored pencil fidelity');
 const bytes=await graphics.export(book,[page],r,'all');
 book.resources.saved={type:'pdf',name:'fixture.pdf',mime:'application/pdf',data:encode(bytes)};
 const exported=await graphics.canvas({...page,items:[],background:{resource:'saved'}},book,r,zoom,'background');
 const pdfDiff=compare(canvasRef,exported);
 chk(pdfDiff.mad<2.4&&pdfDiff.big<.04,'PDF appearances preserve graphite at zoom '+JSON.stringify(pdfDiff));
 const reopened=await graphics.withDocument('saved',book,doc=>importPdfPages(doc,'saved','graphite.pdf',book));
 chk(reopened[0].items[0].pen==='pencil'&&JSON.stringify(reopened[0].items[0].points)===JSON.stringify(light.points),'native AP and annotation archive preserve editable pencil');
 const pdf=await PDFDocument.load(bytes),ap=pdf.context.lookup(pdf.getPage(0).node.Annots().get(0),PDFDict).lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N'));
 chk(new TextDecoder().decode(decodePDFRawStream(ap).decode()).includes('/G2 gs'),'native AP uses vector tone layers');
 const samples=Array.from({length:5000},(_,i)=>[i*.42,8+Math.sin(i*.028)*4,.3+(i%24)/40]);
 chk(graphiteTexture(samples,6,'solid').marks<=GRAPHITE_MAX_MARKS,'unbounded vector vertices prevented');
 const median=fn=>{const time=[];for(let i=0;i<9;i++){const t=performance.now();fn();time.push(performance.now()-t);}return time.sort((a,b)=>a-b)[4];};
 const cold=median(()=>{const c=canvas().getContext('2d');r.draw(c,stroke(samples,'#111111',4,'pencil'));});
 const thumb=canvas(),ctx=thumb.getContext('2d'),typical=stroke(samples.slice(0,300),'#111111',4,'pencil');
 const typicalLive=median(()=>r.draw(ctx,{...typical,points:[...typical.points]}));
 const small=Array.from({length:1200},(_,i)=>stroke([[i%25*8,4+i%600*.22,.72],[i%25*8+8,6+i%600*.22,.5]],'#242122',3,'pencil'));
 const view=new VectorInk(createSvg('svg'));document.body.append(view.el);
 const start=performance.now();chk(view.paint(small,[],book,r),'cold page') ;const coldPage=performance.now()-start;
 const hotPage=median(()=>chk(view.paint(small,[],book,r),'cache page'));
 chk(cold<35&&typicalLive<8&&hotPage<35&&coldPage<900,'measured rendering budget '+JSON.stringify({cold,typicalLive,hotPage,coldPage}));
 await graphics.clear();return {l,p,b,edge,svgDiff,pdfDiff,darkSvg,cold,typicalLive,coldPage,hotPage};
};
run().then(result=>fetch('/result',{method:'POST',body:JSON.stringify({ok:true,result})}),error=>fetch('/result',{method:'POST',body:error.stack||String(error)}));`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',plugins:[pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const dir=await mkdtemp(join(tmpdir(),'penbook-nib-test-'));
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);result(Buffer.concat(chunks).toString());res.end('ok');}
else if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);}
else if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><script defer src="/test.js"></script>');}
else res.writeHead(404).end();});
try{await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok)});const url='http://127.0.0.1:'+server.address().port+'/';
// Only this disposable process serving synthetic loopback fixtures: getImageData must not be deliberately noised.
const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-features=HeliumNoise','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
let log='';proc.stderr.setEncoding('utf8').on('data',d=>log+=d);
const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});let stop;
try{const output=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),45000))]);let summary;try{summary=JSON.parse(output)}catch{throw new Error(output);}assert.ok(summary.ok);console.log('PASS graphite pressure, vector & exports, erasure, determinism, loaded legacy & timing:',JSON.stringify(summary.result));}
finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}}
finally{server.close();await rm(dir,{recursive:true,force:true});}
