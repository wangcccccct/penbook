
import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawn} from 'node:child_process';import {createServer} from 'node:http';import {build} from 'esbuild';import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';import {createCanvas} from '@napi-rs/canvas';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip nib browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const pdf=await PDFDocument.create(),page=pdf.addPage([225,180]),f=await pdf.embedFont(StandardFonts.Helvetica);page.drawRectangle({x:0,y:0,width:225,height:180,color:rgb(.92,.85,.74)});page.drawText('Crop fixture',{x:38,y:124,font:f,size:13});
const scans=createCanvas(180,126),sc=scans.getContext('2d');sc.fillStyle='#ac9262';sc.fillRect(0,0,180,126);sc.fillStyle='#807061';sc.fillRect(0,63,180,63);
const source=String.raw`import {PDFs} from './src/pdf';import {PDFDocument,PDFName,PDFDict,decodePDFRawStream} from 'pdf-lib';import {Renderer} from './src/render';import {newBook,stroke,DEFAULT_INK,parseBook,encode} from './src/model';import {itemSvg} from './src/svg-export';import {importPdfPages} from './src/pdf-import';import {eraseStroke} from './src/erase';import {roundPenContact,shortBallpoint} from './src/ballpoint-tap';import {getStroke} from 'perfect-freehand';import {rectangularSweep,usesRectHighlighter} from './src/rectangle-highlighter';
window.createEl=tag=>document.createElement(tag);window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
const check=(ok,msg)=>{if(!ok)throw new Error(msg);};
const profile=(nib)=>({...DEFAULT_INK,nib});
const dot=(r,c)=>Object.assign(stroke([[18,26,.3]],c,15,'highlighter'),{ink:profile(r)});
const make=(points,pen,nib,color,width)=>Object.assign(stroke(points,color,width,pen),{ink:profile(nib)});
const makePath=(points)=>{
 const path=new Path2D();if(points.length)path.moveTo(...points[0]);for(const p of points.slice(1))path.lineTo(...p);path.closePath();return path;
};
const snapshot=(c,w,h)=>c.getContext('2d').getImageData(0,0,w,h).data;
const compare=(a,b,filter,minDelta=12)=>{let n=0,sum=0,big=0;for(let i=0;i<a.length;i+=4){if(filter&&!filter(i/4))continue;n++;let mx=0;for(let j=0;j<3;j++){const d=Math.abs(a[i+j]-b[i+j]);sum+=d;mx=Math.max(d,mx);}if(mx>minDelta)big++;}
 return{mean:sum/(3*n),severe:big/n,n};};
const decode=async (url,w,h)=>{
 const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(im,0,0);return c;
};
const renderSvg=async(p,bg,book,r)=>{
 const c=bg.getContext('2d'),nodes=p.items.map((o,i)=>itemSvg(o,book,r,c,'nib-'+i));
 const raw='<svg xmlns="http://www.w3.org/2000/svg" width="'+p.width+'" height="'+p.height+'"><image width="'+p.width+'" height="'+p.height+'" href="'+bg.toDataURL()+'"/>'+nodes.join('')+'</svg>';
 return decode('data:image/svg+xml,'+encodeURIComponent(raw),p.width,p.height);
};
const run=async()=>{
 const r=new Renderer(),graphics=new PDFs(),w=180,h=126;
 {
   const b=newBook('Rotating rectangular highlighter'),p=b.pages[0];Object.assign(p,{width:w,height:h,paper:'blank',color:'#ffffff'});
   const mk=points=>({...make(points,'highlighter','flat','#e0ff18',18),rectHighlighter:true});
   const stationary=mk([[20,25,.1],[20,25,.95]]),corner=mk([[35,38,.8],[100,38,.1],[100,87,.9],[100,38,.8],[62,38,.5]]);
   const other=mk([[50,72,.88],[123,72,.02]]);
   const horizontal=rectangularSweep([[10,30],[40,30]],18)[0],v=rectangularSweep([[40,30],[40,60]],18)[0];
   check(horizontal[0][1]===21&&horizontal[3][1]===39&&v[0][0]===49&&v[3][0]===31,'long nib is orthogonal to the current input direction');
   check(usesRectHighlighter(corner)&&!usesRectHighlighter({...corner,rectHighlighter:undefined}),'existing files retain their old flat profile');
   p.items=[stationary,corner,other];
   const canvas=await graphics.canvas(p,b,r,1),bg=await graphics.canvas(p,b,r,1,'background'),svg=await renderSvg(p,bg,b,r);
   const jpg=await decode(canvas.toDataURL('image/png'),w,h),native=await graphics.export(b,[p],r,'all');
   b.resources.rectProof={data:encode(native),name:'rect.pdf',type:'pdf',mime:'application/pdf'};
   const nativeCanvas=await graphics.canvas({...p,items:[],background:{resource:'rectProof',page:0}},b,r,1);
   for(const [name,c] of [['Canvas',canvas],['SVG',svg],['PNG',jpg],['PDF',nativeCanvas]]){
     const at=(x,y)=>c.getContext('2d').getImageData(x,y,1,1).data[2];
     check(at(20,17)<220&&at(15,25)>248,name+' single stationary rectangular nib');
     check(at(55,38)<220&&Math.abs(at(55,38)-at(75,38))<3&&Math.abs(at(55,38)-at(100,58))<3,name+' one translucent footprint at nonoverlap/reversal/vertical');
     check(at(100,72)<at(55,38)-23&&at(50,52)>247,name+' separate strokes darken independently, corners do not paint away from their swept path');
   }
   const reopened=await graphics.withDocument('rectProof',b,d=>importPdfPages(d,'rectProof','rect.pdf',b));
   check(reopened[0].items.length===3&&reopened[0].items.every(usesRectHighlighter),'new optional recipe survives editable PDF round-trip');
   check(parseBook(JSON.stringify(b)).pages[0].items.every(usesRectHighlighter),'optional recipe survives V1');
   const cut={...corner};
   eraseStroke(cut,[100,62,.5],12,false,false,r.strokeOutline(cut));
   check(cut.frozenInk?.length,'eraser freezes only the real rectangular sweep and accepts more than one ring');
   await graphics.clear();
 }
 {
   const b=newBook('Ballpoint taps'),p=b.pages[0];Object.assign(p,{width:w,height:h,paper:'blank',color:'#ffffff'});
   const mark=(points,width,style='solid')=>({...stroke(points,'#202020',width,'ballpoint'),strokeStyle:style});
   const a=mark([[30,30,.12]],10),jitter=mark([[55,30,.9],[55.13,30.08,.2],[54.86,30.13,.9]],10);
   const dash=mark([[80,30,.4],[80.1,30.2,.5]],10,'dashed');
   const short=mark([[107,30,.5],[110,30,.5]],10);
   const frozen=mark([[131,30,.5],[131.1,30.2,.5]],10,'dotted');
   check(roundPenContact(a).r===5&&roundPenContact(jitter).r===5&&roundPenContact(dash).r===5&&!roundPenContact(short)&&roundPenContact({...a,ink:{...DEFAULT_INK,nib:'gel'}}).r<5,'solid and pattern taps are circles; true short paths retained, gel radius reflects pressure');
   check(r.strokeOutline(a).every(([x,y])=>Math.abs(Math.hypot(x-10,y-10)-5)<1e-6),'safe eraser approximation has the actual circular boundary');
   eraseStroke(frozen,[133,30,.5],2.4,true,false,r.strokeOutline(frozen));
   check(frozen.frozenInk?.length,'circular dab supports partial erasing');
   const gelTap={...mark([[145,30,.7]],10),ink:{...DEFAULT_INK,nib:'gel'}};
   const fountainTap={...stroke([[145,52,.65]],'#202020',10,'fountain'),ink:{...DEFAULT_INK,flatness:60}};
   const brushTap={...stroke([[145,77,.65]],'#202020',10,'brush'),ink:{...DEFAULT_INK,sensitivity:16}};
   p.items=[a,jitter,dash,short,frozen,gelTap,fountainTap,brushTap];
   const raster=await graphics.canvas(p,b,r,1),bg=await graphics.canvas(p,b,r,1,'background');
   const svg=await renderSvg(p,bg,b,r),png=await decode(raster.toDataURL('image/png'),w,h);
   const bytes=await graphics.export(b,[p],r,'all');b.resources.tapProof={data:encode(bytes),name:'taps.pdf',type:'pdf',mime:'application/pdf'};
   const pdf=await graphics.canvas({...p,items:[],background:{resource:'tapProof',page:0}},b,r,1);
   for(const [name,image] of [['Canvas',raster],['SVG',svg],['PNG',png],['PDF',pdf]]){
     const ctx=image.getContext('2d'),px=(x,y)=>ctx.getImageData(x,y,1,1).data[0];
     for(const cx of [30,55,80])check(px(cx,30)<45&&px(cx-4,30)<150&&px(cx+4,30)<150&&px(cx,26)<150&&px(cx,34)<150&&px(cx-6,30)>247&&px(cx+5,30)>247&&px(cx,24)>247&&px(cx,35)>247&&px(cx+4,34)>240,name+' exact diameter and no square/cap edges around '+cx);
     check(px(127,30)<65&&px(133,30)>244,name+' erased area does not regenerate as an analytic circle');
     for(const [x,y] of [[145,30],[145,52],[145,77]]){
       check(px(x,y)<50&&px(x+3,y)<150&&px(x-3,y)<150&&px(x,y+3)<150&&px(x,y-3)<150&&px(x+6,y)>247&&px(x,y+6)>247&&px(x+4,y+4)>195,name+' shows a pressure-adjusted round dot at '+y);
     }
   }
   const restored=parseBook(JSON.stringify(b)).pages[0].items;
   check(JSON.stringify(restored.slice(0,3).map(roundPenContact))===JSON.stringify([a,jitter,dash].map(roundPenContact)),'V1 preserves exact classified centers and diameters');
   const archive=await graphics.withDocument('tapProof',b,d=>importPdfPages(d,'tapProof','taps.pdf',b));
   check(archive[0].items.length===8&&roundPenContact(archive[0].items[0]).r===5&&archive[0].items[4].frozenInk?.length&&JSON.stringify(archive[0].items.slice(5).map(roundPenContact))===JSON.stringify([gelTap,fountainTap,brushTap].map(roundPenContact)),'PDF round-trip preserves circle input and erased region');
   await graphics.clear();
 }
 {
   const b=newBook('Short ballpoint'),p=b.pages[0],scale=10;
   Object.assign(p,{width:42,height:29,paper:'blank',color:'#ffffff'});
   const vectors=[
     [[7,6,.15],[9.1,6,.85]],[[17,6,.18],[18,6,.92]],[[28,6,.9],[29,6,.1]],
     [[9,17,.2],[10,17.95,.4],[9.5,18.8,.85],[10,17.95,.6],[9.82,17.78,.4]],
     [[25,17,.1],[27.7,17,.7]], // very fine real strokes are the worst legacy blow-up
   ];
   const widths=[1.5,1.5,3,2,.5];
   p.items=vectors.map((points,i)=>stroke(points,'#000000',widths[i],'ballpoint'));
   check(p.items.every(o=>shortBallpoint(o)&&!roundPenContact(o)),'the fix does not swallow nonzero paths as dots');
   const [sample]=p.items;
   for(const o of [{...sample,pen:'pencil'},{...sample,pen:'fountain'},{...sample,pen:'highlighter'},
     {...sample,ink:profile('gel')},{...sample,strokeStyle:'dashed'},{...sample,strokeStyle:'dotted'},stroke([[2,2,.5],[30,2,.5]],'#000000',1.5,'ballpoint')]){
     check(!shortBallpoint(o),'other pens, patterns and normal-length outlines stay untouched');
   }
   const expected=document.createElement('canvas');expected.width=p.width*scale;expected.height=p.height*scale;
   const cx=expected.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,expected.width,expected.height);cx.scale(scale,scale);
   cx.strokeStyle='#000';cx.lineCap='round';cx.lineJoin='round';
   for(let i=0;i<vectors.length;i++){cx.lineWidth=widths[i];cx.beginPath();vectors[i].forEach(([x,y],j)=>{if(j)cx.lineTo(x,y);else cx.moveTo(x,y);});cx.stroke();}
   const baseline=document.createElement('canvas');baseline.width=expected.width;baseline.height=expected.height;
   const bc=baseline.getContext('2d');bc.fillStyle='#fff';bc.fillRect(0,0,expected.width,expected.height);bc.scale(scale,scale);bc.fillStyle='#000';
   bc.fill(makePath(getStroke(vectors[0],{size:1.5,thinning:0,smoothing:.45,streamline:0,simulatePressure:false,last:true,start:{taper:0,cap:true},end:{taper:0,cap:true}})));
   const raw='<svg xmlns="http://www.w3.org/2000/svg" width="'+expected.width+'" height="'+expected.height+'" viewBox="0 0 '+p.width+' '+p.height+'"><rect width="100%" height="100%" fill="white"/>'+p.items.map((o,i)=>itemSvg(o,b,r,cx,'short-'+i)).join('')+'</svg>';
   const svg=await decode('data:image/svg+xml,'+encodeURIComponent(raw),expected.width,expected.height);
   const canvas=await graphics.canvas(p,b,r,scale),png=await decode(canvas.toDataURL('image/png'),expected.width,expected.height);
   const bytes=await graphics.export(b,[p],r,'all');b.resources.shortProof={data:encode(bytes),name:'short.pdf',type:'pdf',mime:'application/pdf'};
   const pdf=await graphics.canvas({...p,items:[],background:{resource:'shortProof',page:0}},b,r,scale);
   const metrics=(ref,img,cutoff=expected.width,bottom=expected.height)=>{
     const a=snapshot(ref,expected.width,expected.height),z=snapshot(img,expected.width,expected.height);let hit=0,total=0,first=0,second=0;
     for(let i=0;i<a.length/4;i++){if(i%expected.width>=cutoff||i>=bottom*expected.width)continue;const u=1-a[i*4]/255,v=1-z[i*4]/255;hit+=Math.min(u,v);total+=Math.max(u,v);first+=u;second+=v;}return{IoU:hit/total,area:second/first};
   };
   const old=metrics(expected,baseline,130,110);
   check(old.area>2&&old.IoU<.51,JSON.stringify({old}));
   for(const [kind,c] of [['Canvas',canvas],['PNG',png],['SVG',svg],['PDF',pdf]]){
     const measured=metrics(expected,c);check(measured.IoU>.91&&Math.abs(measured.area-1)<.06,JSON.stringify({kind,measured}));
   }
   const probe=structuredClone(p.items[3]),probeOutline=r.strokeOutline(probe);
   check(!eraseStroke(probe,[10,17.92,.5],.62,true,false,probeOutline)&&probe.frozenInk?.length&&!shortBallpoint(probe),'bend/retrace partial erasure freezes the clipped plot without regenerating the path');
   const reopened=parseBook(JSON.stringify(b)).pages[0].items;
   check(JSON.stringify(reopened.map(shortBallpoint))===JSON.stringify(p.items.map(shortBallpoint)),'V1 keeps exact centerline, width and samples');
   const archive=await graphics.withDocument('shortProof',b,d=>importPdfPages(d,'shortProof','short.pdf',b));
   check(archive[0].items.length===vectors.length&&archive[0].items.every(shortBallpoint),'editable PDF retains the original short centerline');
   await graphics.clear();
 }
 const legacy=stroke([[28,35,.25],[115,35,.75]],'#20c040',18,'highlighter'),same=make([[28,35,.25],[115,35,.75]],'highlighter','round','#20c040',18);
 const malformed=make([[28,35,.25],[115,35,.75]],'highlighter','<script>','#20c040',18);
 const sharedLegacy=JSON.stringify(r.strokeOutline(legacy));
 check(sharedLegacy===JSON.stringify(r.strokeOutline(same))&&sharedLegacy===JSON.stringify(r.strokeOutline(malformed)),'existing, explicit round and malformed nib retain exact legacy geometry');
 const data=new TextEncoder().encode(JSON.stringify(r.strokeOutline(legacy).map(p=>p.map(v=>Math.round(v*1e6)/1e6))));
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
 check(sha==='f1c30c80b28a8e316acbf4331ee7c4c830aeaf95e9a89981372cf18a1229cc80','original v0.3.10 round geometry hash');
 const malformedNumbers=make([[28,35,.25],[115,35,.75]],'highlighter','flat','#20c040',18);
 malformedNumbers.width=Infinity;
 Object.assign(malformedNumbers, {points:flatPoints(), ink:{...profile('flat'),flatness:160,stability:Infinity,sensitivity:-900}});
 function flatPoints(){return [[0,0,.15],[50,0,.8]];}
 check(r.strokeOutline(malformedNumbers).every(pair=>pair.every(Number.isFinite)),'malformed nib-specific numbers cannot emit nonfinite paths');
 check(!itemSvg(malformed,newBook(),r,document.createElement('canvas').getContext('2d'),'nib-safe').includes('<script>'),'arbitrary nib name never enters SVG or markup');
 check(r.strokeOutline(dot('flat','#208040')).length===4,'square finite stamp from stationary flat nib');
 const flat=make([[25,54,.2],[120,54,.65]],'highlighter','flat','#20c040',18),gel=make([[25,94,.1],[52,94,.1],[82,94,.98],[130,94,.98]],'ballpoint','gel','#bc1959',18);
 check(JSON.stringify(r.strokeOutline(flat))!==JSON.stringify(r.strokeOutline(legacy)),'flat profile visibly changes cap geometry');
 const dashed={...flat,id:crypto.randomUUID(),strokeStyle:'dashed'};
 check(JSON.stringify(r.strokeOutline(dashed))===JSON.stringify(r.strokeOutline({...dashed,ink:profile('round')})),'non-solid fallback is explicit round legacy shape');
 const standard=make([[25,94,.1],[52,94,.1],[82,94,.98],[130,94,.98]],'ballpoint',undefined,'#bc1959',18);
 check(JSON.stringify(r.strokeOutline(gel))!==JSON.stringify(r.strokeOutline(standard)),'gel profile has actual pressure-dependent geometry');
 const hi2=make([[75,20,.5],[75,78,.5]],'highlighter','flat','#c08020',18);
 const loop=make([[112,34,.4],[150,34,.4],[150,70,.4],[112,70,.4],[112,34,.4],[150,34,.4],[150,70,.4],[112,70,.4],[112,34,.4]],'highlighter','flat','#2040e0',18);
 const shape=makePath(r.strokeOutline(loop)),ctx=document.createElement('canvas').getContext('2d'),trap=[];
 for(let y=4;y<60;y++)for(let x=4;x<58;x++)if([[-1,0],[0,0],[1,0],[0,-1],[0,1]].every(([dx,dy])=>ctx.isPointInPath(shape,x+dx+.5,y+dy+.5,'nonzero')&&!ctx.isPointInPath(shape,x+dx+.5,y+dy+.5,'evenodd')))trap.push([loop.x+x,loop.y+y]);
 check(trap.length>12,'fixture exercises a real nonzero/evenodd difference');
 const loopErased=structuredClone(loop),remove=trap[50];eraseStroke(loopErased,[...remove,.5],3,false,false,r.strokeOutline(loopErased));
 const pathAfter=new Path2D();
 for(const ring of loopErased.frozenInk??[])pathAfter.addPath(makePath(ring));
 const keep=trap.at(-1);
 check(!ctx.isPointInPath(pathAfter,remove[0]-loop.x+.5,remove[1]-loop.y+.5,'evenodd')&&ctx.isPointInPath(pathAfter,keep[0]-loop.x+.5,keep[1]-loop.y+.5,'evenodd'),'erase removes touched overlap but not untouched repeated winding');
 const frozen=structuredClone(gel);frozen.id=crypto.randomUUID();frozen.x-=3;frozen.y+=12;const hit=eraseStroke(frozen,[80,106,.5],5,false,false,r.strokeOutline(frozen));
 check(!hit&&frozen.frozenInk?.length>0,'gel erase freezes specialized geometry');
 const frozenJson=JSON.stringify(frozen.frozenInk);frozen.ink.nib='round';check(JSON.stringify(r.strokeOutline(frozen))===JSON.stringify(frozen.frozenInk[0]),'erased nib retains frozen geometry rather than refitting');
 const source='__PDF__',scan='__SCAN__',differences={};
 try{
   for(const test of ['light','dark','scan','crop']){
     const book=newBook('test'),p=book.pages[0];p.width=w;p.height=h;p.paper='blank';p.color=test==='dark'?'#28364c':'#ffffff';
     const old=stroke([[19,10,.25],[63,10,.75]],'#755f42',12,'highlighter');p.items=[flat,hi2,gel,loop,frozen,old];
     if(test==='scan'){book.resources.img={data:scan,name:'scan.png',type:'image',mime:'image/png'};p.background={resource:'img'};}
     if(test==='crop'){book.resources.input={data:source,name:'crop.pdf',type:'pdf',mime:'application/pdf'};p.background={resource:'input',page:0};p.backgroundCrop={x:.1,y:.1,w:.8,h:.7};}
     const solid=await graphics.canvas(p,book,r,1),single=snapshot(solid,w,h),bg=await graphics.canvas(p,book,r,1,'background');
     const svg=snapshot(await renderSvg(p,bg,book,r),w,h),png=snapshot(await decode(solid.toDataURL(),w,h),w,h);
     const d1=compare(single,svg),d2=compare(single,png);
     check(d1.mean<1.4&&d1.severe<.06&&d2.mean<.6&&d2.severe<.002,'Canvas/SVG/PNG '+test+' '+JSON.stringify({d1,d2}));
     const bytes=await graphics.export(book,[p],r,'all');
     book.resources.output={data:encode(bytes),name:'saved.pdf',type:'pdf',mime:'application/pdf'};
     const exportRaster=await graphics.canvas({...p,items:[],background:{resource:'output'},backgroundCrop:undefined},book,r,1);
     const exported=snapshot(exportRaster,w,h),d3=compare(single,exported);
     check(d3.mean<1.5&&d3.severe<.025,'PDF geometry '+test+' '+JSON.stringify(d3));
     const traps=new Set(trap.map(([x,y])=>Math.floor(y)*w+Math.floor(x)));
     const winding=compare(single,exported,i=>traps.has(i));differences[test]={pdf:d3,overlap:winding};
     check(winding.mean<2.5&&winding.severe===0,'self-overlap winding '+test+' '+JSON.stringify(winding));
     const doc=await PDFDocument.load(bytes),ann=doc.getPage(0).node.Annots().asArray().map(ref=>doc.context.lookup(ref,PDFDict));
     const capModes=ann.map(d=>{const ap=d.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N'));return new TextDecoder().decode(decodePDFRawStream(ap).decode()).trimEnd().split('\n').at(-2);});
     check(capModes.join(',')==='f,f,f,f,f*,f*','new solid AP f; preserved frozen and legacy AP f*: '+capModes.join(','));
     const reread=await graphics.withDocument('output',book,doc=>importPdfPages(doc,'output','saved.pdf',book));
     const nibs=reread[0].items.map(o=>o.ink?.nib),roundTrip=reread[0].items.map(o=>o.points);
     check(nibs.slice(0,4).join(',')==='flat,flat,gel,flat'&&JSON.stringify(roundTrip[2])===JSON.stringify(gel.points)&&JSON.stringify(reread[0].items[4].frozenInk)===frozenJson,'editable PDF round trip '+test+' '+nibs.join(','));
     if(test==='crop')check(reread[0].pdfText.includes('Crop fixture')&&book.resources.input.data===source,'native glyphs and original crop source bytes preserved');
     if(test==='scan')check(book.resources.img.data===scan,'scan source bytes preserved');
     const parsed=parseBook(JSON.stringify(book));
     check(parsed.pages[0].items[0].ink.nib==='flat'&&parsed.pages[0].items[2].ink.nib==='gel','V1 wire preserved');
     await graphics.clear();
   }
   const samples=Array.from({length:5000},(_,i)=>[i*.2,Math.sin(i*.018)*8+60,.2+(i%30)/50]);
   const median=fn=>{const timings=[];for(let j=0;j<9;j++){const t=performance.now();fn();timings.push(performance.now()-t);}return timings.sort((a,b)=>a-b)[4];};
   const time=(pen,nib)=>median(()=>{const o=make(samples,pen,nib,'#304058',12);r.strokeOutline(o);check(r.strokeOutline(o)===r.strokeOutline(o),'hot stroke outline reused');});
   const times={round:time('highlighter',undefined),flat:time('highlighter','flat'),gel:time('ballpoint','gel')};
   check(times.flat<Math.max(30,times.round*4)&&times.gel<Math.max(30,times.round*4),'specialized geometry budget '+JSON.stringify(times));
   return {times,differences};
 }finally{await graphics.clear();}
};
run().then(times=>fetch('/result',{method:'POST',body:JSON.stringify({ok:true,times})}),error=>fetch('/result',{method:'POST',body:error.stack||String(error)}));`.replace('__PDF__',Buffer.from(await pdf.save()).toString('base64')).replace('__SCAN__',scans.toBuffer('image/png').toString('base64'));
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',plugins:[pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const dir=await mkdtemp(join(tmpdir(),'penbook-nib-test-'));
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);result(Buffer.concat(chunks).toString());res.end('ok');}
else if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);}
else if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><script defer src="/test.js"></script>');}
else res.writeHead(404).end();});
try{await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok)});const url='http://127.0.0.1:'+server.address().port+'/';
const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
let log='';proc.stderr.setEncoding('utf8').on('data',d=>log+=d);
const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});let stop;
try{const output=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),45000))]);let summary;try{summary=JSON.parse(output)}catch{throw new Error(output);}assert.ok(summary.ok);console.log('PASS nib rendering and editable PDF round trip, native glyphs/crop, legacy/frozen geometry, and cold 5k-sample medians (ms):',JSON.stringify(summary.times));}
finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}}
finally{server.close();await rm(dir,{recursive:true,force:true});}
