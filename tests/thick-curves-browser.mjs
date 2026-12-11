/* Analytic fitting controls and original-Mac headless raster/vector parity. */
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const fixtures=String.raw`
const arc=(radius,n=880)=>Array.from({length:n+1},(_,i)=>{
 // Uneven cadence, as in actual pen input.
 const u=(i/n)**1.28-.5,a=u*1.65;
 return [radius*Math.sin(a),radius*(1-Math.cos(a)),.5];
});
const angular=()=>{
 const nodes=[[0,0],[135,0],[258,32],[369,96],[448,175]];
 return nodes.flatMap(([x,y],i)=>i===0?[[x,y,.5]]:Array.from({length:75},(_,j)=>{
   const [a,b]=nodes[i-1],t=(j+1)/75;return[a+(x-a)*t,b+(y-b)*t,.5];
 }));
};
const commands=o=>shapeCommands(shapeGeometry(o)).map(c=>c[0]);
const controls=()=>{
 let cases=0,sparseCases=0,min=Infinity,max=0;
 for(const radius of [45,120,300,700])for(const zoom of [.5,1,2,4,8]){
   const raw=arc(radius),ordinary=fitFreeShape(raw,'#111111',2,zoom),thick=fitFreeShape(raw,'#111111',30,zoom),bits=commands(thick);
   if(bits.length<4||bits.slice(1).some(op=>op!=='C'))throw Error('analytic arc flattened '+radius+'/'+zoom+' to '+bits.join(''));
   if(JSON.stringify(ordinary.points)!==JSON.stringify(thick.points)||commands(ordinary).join()!==bits.join())throw Error('fitting depends on width');
   cases++;min=Math.min(min,bits.length-1);max=Math.max(max,bits.length-1);
   const line=Array.from({length:200},(_,i)=>[i/zoom,(.06*Math.sin(i*17))/zoom,.5]);
   if(commands(fitFreeShape(line,'#000000',30,zoom)).join('')!=='ML')throw Error('sample noise bent a straight line');
 }
 for(const n of [42,64,96])for(const radius of [300,700]){
   const o=fitFreeShape(arc(radius,n),'#111111',30,8),bits=commands(o);
   if(bits.slice(1).some(op=>op!=='C'))throw Error('sparse shallow arc flattened '+n+'/'+radius+' to '+bits.join(''));
   sparseCases++;
 }
 for(const zoom of [.5,1,4,8]){
   const corners=fitFreeShape(angular(),'#111111',30,zoom),bits=commands(corners);
   if(bits.length!==5||bits.join('')!=='MLLLL')throw Error('real shallow angular joins were smoothed: '+zoom+'/'+bits.join(''));
 }
 return {cases,sparseCases,min,max};
};
`;
const imports="import {fitFreeShape} from './src/fit-shape'; import {shapeCommands,shapeGeometry} from './src/shape-path';";
const compile=(contents,extra)=>build({stdin:{contents,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,...extra});
const unit=await compile(imports+fixtures+'export {controls};',{platform:'node',format:'esm'});
const checkUnit=await import('data:text/javascript;base64,'+Buffer.from(unit.outputFiles[0].text).toString('base64'));
const pure=checkUnit.controls();
assert.equal(pure.cases,20);assert.equal(pure.sparseCases,6);
console.log('PASS thick curve fit geometry:',pure);
const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip raster/vector curve browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}

const source=imports+fixtures+String.raw`
import {PDFDocument,PDFDict,PDFName,decodePDFRawStream} from 'pdf-lib';
import {PDFs} from './src/pdf';
import {Renderer} from './src/render';
import {moveContourNode} from './src/shape-contour';
import {newBook,item,encode,parseBook} from './src/model';
import {itemSvg} from './src/svg-export';
import {paintSelectionPng} from './src/selection-png';
window.createEl=tag=>document.createElement(tag);window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const decode=async(url,w,h)=>{
 const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=w;c.height=h;
 c.getContext('2d').drawImage(im,0,0,w,h);return c;
};
const read=(c,x=0,y=0,w=c.width,h=c.height)=>c.getContext('2d').getImageData(x,y,w,h).data;
function coverage(a,b){
 let inkA=0,inkB=0,delta=0;
 for(let i=0;i<a.length;i+=4){
   const l=(1-a[i]/255)*a[i+3]/255,r=(1-b[i]/255)*b[i+3]/255;
   inkA+=l;inkB+=r;delta+=Math.abs(l-r);
 }
 return {inkA,inkB,relative:delta/(Math.max(inkA,1))};
}
const run=async()=>{
 const book=newBook('Analytic thick-curve fixture'),page=book.pages[0],r=new Renderer(),graphics=new PDFs();
 Object.assign(page,{width:760,height:630,paper:'blank',color:'#ffffff'});
 const primitive=(shape,x,y,w,h,rotation)=>({...item('shape',x,y,w,h,'#111111'),shape,rotation,width:30});
 const circle=primitive('ellipse',75,62,116,116,0);
 const ellipse={...primitive('ellipse',297,101,183,65,-29),bw:84,bh:127,ellipseAxes:true};
 const rounded={...primitive('rounded',557,86,125,110,17),bw:92,bh:149};
 const edited=moveContourNode({...ellipse,x:476,y:282,rotation:24},3,24,18);
 const source=fitFreeShape(arc(300),'#111111',30,4);
 const fitted={...source,x:146,y:430,w:source.w*.90,h:source.h*1.32,rotation:-12};
 const poly={...primitive('polyline',62,290,184,75,-6),points:[[0,27,.5],[32,10,.5],[69,18,.5],[113,46,.5],[184,75,.5]]};
 page.items=[circle,ellipse,rounded,edited,fitted,poly];
 check(commands(edited).filter(c=>c==='C').length===8,'edited contour is eight cubics');
 check(commands(poly).join('')==='MLLLL','intentional polyline remains angular');
 const persisted=parseBook(JSON.stringify(book)).pages[0].items;
 check(JSON.stringify(persisted.map(commands))===JSON.stringify(page.items.map(commands)),'JSON round-trip retains native path kinds and old manual nodes');
 const one=await graphics.canvas(page,book,r,1),ctx=one.getContext('2d');
 const svgPieces=page.items.map((o,i)=>itemSvg(o,book,r,ctx,'smooth-'+i));
 check(svgPieces[0].includes('<ellipse')&&svgPieces[1].includes('<ellipse')&&svgPieces[2].includes(' rx="'),'screen SVG uses native curved primitives');
 check(svgPieces[3].includes(' C')&&svgPieces[4].includes(' C')&&!svgPieces[5].includes(' C'),'screen SVG fitted/edited cubic, important manual corner stays linear');
 const pdfBytes=await graphics.export(book,[page],r,'all'),pdf=await PDFDocument.load(pdfBytes);
 const aps=pdf.getPage(0).node.Annots().asArray().map(ref=>{
   const ann=pdf.context.lookup(ref,PDFDict),ap=ann.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N'));
   return new TextDecoder().decode(decodePDFRawStream(ap).decode());
 });
 const operators=aps.map(ap=>({c:(ap.match(/ c(?= |\n)/g)??[]).length,l:(ap.match(/ l(?= |\n)/g)??[]).length,form:/ 30 w 1 J 1 j/.test(ap)&&!/\/Image Do/.test(ap)}));
 check(JSON.stringify(operators.map(o=>o.c))===JSON.stringify([4,4,4,8,commands(fitted).length-1,0]),'actual PDF Form operators: '+JSON.stringify(operators));
 check(operators.every(o=>o.form)&&operators[5].l===4,'native line stroke, no flattened PDF image or rounded-away intentional vertices');
 book.resources.curves={name:'fixture.pdf',type:'pdf',mime:'application/pdf',data:encode(pdfBytes)};
 const metrics=[];
 for(const zoom of [1,2.5]){
   const canvas=await graphics.canvas(page,book,r,zoom),width=canvas.width,height=canvas.height;
   const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+page.width+' '+page.height+'"><rect width="100%" height="100%" fill="white"/>'+svgPieces.join('')+'</svg>';
   const svgPaint=await decode('data:image/svg+xml,'+encodeURIComponent(svg),width,height);
   const pdfPaint=await graphics.canvas({...page,items:[],background:{resource:'curves',page:0}},book,r,zoom);
   const a=read(canvas),svgParity=coverage(a,read(svgPaint)),pdfParity=coverage(a,read(pdfPaint));
   check(svgParity.relative<.025&&pdfParity.relative<.035,'renderers agree on actual ink coverage '+zoom+' '+JSON.stringify({svgParity,pdfParity}));
   const png=await paintSelectionPng(document,page,book,page.items,zoom,r,new AbortController().signal);
   const u=URL.createObjectURL(png.blob);
   try{
     const {left,top,pixelWidth,pixelHeight}=png.crop;
     const image=await decode(u,pixelWidth,pixelHeight);
     const pngParity=coverage(read(canvas,Math.round(left*zoom),Math.round(top*zoom),pixelWidth,pixelHeight),read(image));
     check(pngParity.relative<.016&&Math.abs(pngParity.inkA-pngParity.inkB)/pngParity.inkA<.009,'selection PNG retains exact thick curves '+zoom+' '+JSON.stringify(pngParity));
     metrics.push({zoom,svg:svgParity.relative,png:pngParity.relative,pdf:pdfParity.relative});
   }finally{URL.revokeObjectURL(u);}
 }
 await graphics.clear();
 return {operators,metrics};
};
run().then(report=>fetch('/result',{method:'POST',body:JSON.stringify(report)}),error=>fetch('/result',{method:'POST',body:error.stack||String(error)}));
`;
const obsidian={name:'test-obsidian',setup:b=>{
 b.onResolve({filter:/^obsidian$/},()=>({path:'obsidian-test',namespace:'stub'}));
 b.onLoad({filter:/.*/,namespace:'stub'},()=>({loader:'js',contents:'export const Platform={isDesktopApp:false};export const addIcon=()=>{};'}));
}};
const {outputFiles:[bundle]}=await compile(source,{platform:'browser',format:'iife',external:['node:*','fs','path'],plugins:[obsidian,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const dir=await mkdtemp(join(tmpdir(),'penbook-thick-curves-'));
let done;const wait=new Promise(resolve=>done=resolve);
const server=createServer(async(req,res)=>{
 if(req.url==='/result'){const chunks=[];for await(const c of req)chunks.push(c);res.end('ok');done(Buffer.concat(chunks).toString());return;}
 if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);return;}
 if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><script defer src="/test.js"></script>');return;}
 res.writeHead(404).end();
});
try{
 await new Promise((resolve,reject)=>{server.on('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const url='http://127.0.0.1:'+server.address().port+'/';
 const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
 const closed=new Promise((resolve,reject)=>{proc.on('error',reject);proc.on('close',resolve);});let deadline;
 const result=await Promise.race([wait,closed.then(code=>'Browser exited '+code),new Promise(resolve=>deadline=setTimeout(()=>resolve('Browser timeout'),30000))])
   .finally(async()=>{clearTimeout(deadline);proc.kill();await closed.catch(()=>{});});
 assert.match(result,/^\{/,result);console.log('PASS thick curve Canvas/SVG/PNG/native PDF:',result);
}finally{server.close();await rm(dir,{recursive:true,force:true});}
