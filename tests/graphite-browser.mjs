
import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawn} from 'node:child_process';import {createServer} from 'node:http';import {build} from 'esbuild';import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip graphite browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}

const source=String.raw`import {PDFs} from './src/pdf';
import {PDFDocument,PDFName,PDFDict,decodePDFRawStream} from 'pdf-lib';
import {Renderer} from './src/render';import {newBook,stroke,DEFAULT_INK,parseBook,encode,item} from './src/model';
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
 const shapeBook=newBook('graphite shape fixture'),shapePage=shapeBook.pages[0];
 const pencil={...item('shape',26,35,128,66,'#221916'),shape:'ellipse',pen:'pencil',ellipseAxes:true,width:6,opacity:.72};
 Object.assign(shapePage,{width:w,height:h,color:'#ffffff',paper:'blank',items:[pencil]});
 const pencilCanvas=render([pencil],r,zoom),ballShape=render([{...pencil,pen:'ballpoint'}],r,zoom);
 const graphiteStats=stats(region(pencilCanvas,65,105,33,37,zoom)),ballStats=stats(region(ballShape,65,105,33,37,zoom));
 chk(graphiteStats.levels>ballStats.levels+14&&graphiteStats.d>9,'real shape has visibly distinct fine particles '+JSON.stringify({graphiteStats,ballStats}));
 const graphiteSvg=compare(pencilCanvas,await svg(shapePage,shapeBook,r,zoom));
 const graphitePng=compare(pencilCanvas,await decode(pencilCanvas.toDataURL('image/png'),zoom));
 const shapeBytes=await graphics.export(shapeBook,[shapePage],r,'all');
 shapeBook.resources.graphiteShapePdf={type:'pdf',name:'shape.pdf',mime:'application/pdf',data:encode(shapeBytes)};
 const shapePdf=compare(pencilCanvas,await graphics.canvas({...shapePage,items:[],background:{resource:'graphiteShapePdf'}},shapeBook,r,zoom,'background'));
 chk(graphiteSvg.mad<.08&&graphitePng.mad===0&&shapePdf.mad<2.4,'one editable graphite shape matches real Canvas/SVG/PNG/PDF '+JSON.stringify({graphiteSvg,graphitePng,shapePdf}));
 const shapeRestored=await graphics.withDocument('graphiteShapePdf',shapeBook,doc=>importPdfPages(doc,'graphiteShapePdf','shape.pdf',shapeBook));
 chk(shapeRestored[0].items[0].kind==='shape'&&shapeRestored[0].items[0].shape==='ellipse'&&shapeRestored[0].items[0].pen==='pencil','native annotation archive reopens as graphite ellipse');
 const graphiteLight=compare(pencilCanvas,render(shapeRestored[0].items,r,zoom));chk(graphiteLight.mad<.1,'reopened PDF reproduces graphite pixels '+JSON.stringify(graphiteLight));
 const newPencil={...pencil,pencilTexture:'grain'};
 const newBookView=newBook('new graphite test'),newPage=newBookView.pages[0];
 Object.assign(newPage,{width:w,height:h,color:'#ffffff',paper:'blank',items:[newPencil]});
 const naturalShape=render([newPencil],r,zoom),naturalShapeSVG=compare(naturalShape,await svg(newPage,newBookView,r,zoom));
 chk(naturalShapeSVG.mad<.08,'new grain shape SVG keeps canvas texture');
 const fineStroke={...make(129,.78),pencilTexture:'grain'};
 newPage.items.push(fineStroke);
 const newer=render(newPage.items,r,zoom);
 const finePdf=await graphics.export(newBookView,[newPage],r,'all');
 newBookView.resources.fine={type:'pdf',name:'fine.pdf',mime:'application/pdf',data:encode(finePdf)};
 const finePdfRaster=await graphics.canvas({...newPage,items:[],background:{resource:'fine'}},newBookView,r,zoom,'background');
 const finePdfDiff=compare(newer,finePdfRaster);
 chk(finePdfDiff.mad<2.4&&finePdfDiff.big<.04,'new graphite actual PDF optics '+JSON.stringify(finePdfDiff));
 const fineImport=await graphics.withDocument('fine',newBookView,doc=>importPdfPages(doc,'fine','fine.pdf',newBookView));
 chk(fineImport[0].items.every(o=>o.pen==='pencil'&&o.pencilTexture==='grain')&&compare(newer,render(fineImport[0].items,r,zoom)).mad<.08,'PDF reopens preserving new graphite');

 const naturalDiff=compare(pencilCanvas,naturalShape);
 chk(naturalDiff.mad>.10&&naturalDiff.big<.1,'new shape brush does not silently rewrite old strokes');
 const avg=v=>v.reduce((a,b)=>a+b,0)/v.length;
 const newDensities=[];
 for(const width of [2,6,16]){
   const pressureSweep=[];
   for(const pressure of [.1,.5,.9]){
     const raw=[[22,41,pressure],[182,41,pressure]];
     const old=graphiteTexture(raw,width,'solid',true);
     const fresh=graphiteTexture(raw,width,'solid',true,true);
     const measure=(ink,step)=>{
       const scale=8,view=canvas(scale),ctx=view.getContext('2d');ctx.fillStyle='#000';ctx.scale(scale,scale);
       ink.paths.forEach((d,i)=>{ctx.globalAlpha=[.18,.43,.76][i]*.72;ctx.fill(new Path2D(d));});
       const data=pixels(view),W=view.width,alpha=(x,y)=>data[(y*W+x)*4+3]/255;
       const profile=[];
       const first=45*scale,last=155*scale,min=32*scale,max=50*scale;
       const phase=Array.from({length:8},()=>[0,0]);
       for(let x=first;x<last;x++){
         let total=0;for(let y=min;y<max;y++){const a=alpha(x,y);profile[y-min]=(profile[y-min]??0)+a;total+=a;}
         const index=Math.floor((((x+.5)/scale-22)%step)/step*8);
         phase[index][0]+=total;phase[index][1]++;
       }
       const normalized=profile.map(n=>n/(last-first)),samples=phase.map(([v,n])=>v/n);
       const smoothed=normalized.map((val,i)=>(val*2+(normalized[i-1]??val)+(normalized[i+1]??val))/4);
       const peaks=smoothed.flatMap((v,i)=>i&&i<smoothed.length-1&&v>.03&&v>=smoothed[i-1]&&v>smoothed[i+1]?[i]:[]);
       const valleys=peaks.slice(1).map((i,j)=>Math.min(...smoothed.slice(peaks[j],i+1))/Math.min(smoothed[i],smoothed[peaks[j]]));
       return {density:avg(normalized),lanes:Math.min(1,...valleys),phase:(Math.max(...samples)-Math.min(...samples))/avg(samples)};
     };
     const a=measure(old,Math.max(.49,Math.min(1.18,width*.22))),b=measure(fresh,Math.max(.44,Math.min(.79,width*.145)));
     pressureSweep.push(b.density);
     if(width>=6){
       chk(b.lanes>.62&&b.phase<a.phase*.65,'new particle field removes fixed lanes/pulse '+JSON.stringify({width,pressure,a,b}));
       chk(b.density>=a.density*.55,'no reduction to invisible sparse particles');
       chk(fresh.marks>=old.marks*1.35,'wide texture adds independent grains rather than scaling old particles');
     }
     newDensities.push({width,pressure,old:a,grain:b});
   }
   chk(pressureSweep[2]>pressureSweep[1]*1.25&&pressureSweep[1]>pressureSweep[0]*1.3,'pencil gets denser across real pressure');
 }
 const naturalTrace=long.slice(0,200),naturalFrames=[1,2,15,44,120,200].map(n=>graphiteTexture(naturalTrace.slice(0,n),6,'solid',true,true).paths);
 chk(naturalFrames.slice(1).every((p,i)=>p.every((d,j)=>d.startsWith(naturalFrames[i][j]))),'new natural grain preserves all previous pigment');
 const naturalSvgCheck=compare(render([{...heavy,pencilTexture:'grain'}],r,zoom),await svg({...page,items:[{...heavy,pencilTexture:'grain'}]},book,r,zoom));
 chk(naturalSvgCheck.mad<.08,'new graphite PDF/SVG geometry follows the new recipe');
 const samples=Array.from({length:5000},(_,i)=>[i*.42,8+Math.sin(i*.028)*4,.3+(i%24)/40]);
 chk(graphiteTexture(samples,6,'solid').marks<=GRAPHITE_MAX_MARKS,'unbounded vector vertices prevented');
 const median=fn=>{const time=[];for(let i=0;i<9;i++){const t=performance.now();fn();time.push(performance.now()-t);}return time.sort((a,b)=>a-b)[4];};
 const cold=median(()=>{const c=canvas().getContext('2d');r.draw(c,stroke(samples,'#111111',4,'pencil'));});
 const thumb=canvas(),ctx=thumb.getContext('2d'),typical=stroke(samples.slice(0,300),'#111111',4,'pencil');
 const typicalLive=median(()=>r.draw(ctx,{...typical,points:[...typical.points]}));
 const small=Array.from({length:1200},(_,i)=>stroke([[i%25*8,4+i%600*.22,.72],[i%25*8+8,6+i%600*.22,.5]],'#242122',3,'pencil'));
 const view=new VectorInk(createSvg('svg'));document.body.append(view.el);
 const start=performance.now();chk(view.paint(small,[],book,r),'cold page') ;const coldPage=performance.now()-start;
 const naturalLive=median(()=>r.draw(ctx,{...typical,pencilTexture:'grain',points:[...typical.points]}));
 const broadLive=median(()=>{const a=stroke(samples.slice(0,300),'#111111',16,'pencil');r.draw(ctx,{...a,pencilTexture:'grain'});});
 chk(naturalLive<8&&broadLive<12,'current grain brush render budget '+JSON.stringify({naturalLive,broadLive}));
 const hotPage=median(()=>chk(view.paint(small,[],book,r),'cache page'));
 chk(cold<35&&typicalLive<8&&hotPage<35&&coldPage<900,'measured rendering budget '+JSON.stringify({cold,typicalLive,hotPage,coldPage}));
 await graphics.clear();return {l,p,b,edge,svgDiff,pdfDiff,darkSvg,cold,typicalLive,coldPage,hotPage,naturalLive,broadLive,naturalDiff,finePdfDiff,newDensities};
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
