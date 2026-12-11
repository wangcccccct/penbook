
import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawn} from 'node:child_process';import {createServer} from 'node:http';import {build} from 'esbuild';import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';import {createCanvas} from '@napi-rs/canvas';
const browser=process.env.PENBOOK_TEST_BROWSER;if(!browser){console.log('Skip nib browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const pdf=await PDFDocument.create(),page=pdf.addPage([225,180]),f=await pdf.embedFont(StandardFonts.Helvetica);page.drawRectangle({x:0,y:0,width:225,height:180,color:rgb(.92,.85,.74)});page.drawText('Crop fixture',{x:38,y:124,font:f,size:13});
const scans=createCanvas(180,126),sc=scans.getContext('2d');sc.fillStyle='#ac9262';sc.fillRect(0,0,180,126);sc.fillStyle='#807061';sc.fillRect(0,63,180,63);
const source=String.raw`import {moveContourNode} from './src/shape-contour';import {objectFrame,resizeSelectionItem} from './src/shape-resize';import {fitFreeShape} from './src/fit-shape';import {shapeCommands,shapeGeometry} from './src/shape-path';
import {snapConnector,refreshPageConnectors} from './src/connectors';import {PDFs} from './src/pdf';import {PDFDocument,PDFName,PDFDict,PDFNumber,decodePDFRawStream} from 'pdf-lib';import {Renderer} from './src/render';import {newBook,stroke,DEFAULT_INK,parseBook,encode} from './src/model';import {itemSvg} from './src/svg-export';import {flipSelectedShapes} from './src/shape-style';import {item} from './src/model';import {ANNOTATION_ATTACHMENT,importPdfPages} from './src/pdf-import';import {addObjectAnnotation} from './src/pdf-annotations';import {eraseStroke} from './src/erase';import {paintSelectionPng} from './src/selection-png';
window.createEl=tag=>document.createElement(tag);window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
const check=(ok,msg)=>{if(!ok)throw new Error(msg);};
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
// Estimate normal coverage continuously rather than counting only solid pixels at
// one orientation. Black on transparency and black on white give the same metric.
function measure(c,[x,y,nx,ny,width],z,offsetX=0,offsetY=0){
 const w=c.width,h=c.height,rgba=snapshot(c,w,h);
 const at=(u,v)=>{
   u=(u-offsetX)*z-.5;v=(v-offsetY)*z-.5;
   const a=Math.floor(u),b=Math.floor(v),fx=u-a,fy=v-b;
   const ink=(i,j)=>{if(i<0||i>=w||j<0||j>=h)return 0;const k=(i+j*w)*4;return (1-rgba[k]/255)*rgba[k+3]/255;};
   return (1-fy)*((1-fx)*ink(a,b)+fx*ink(a+1,b))+fy*((1-fx)*ink(a,b+1)+fx*ink(a+1,b+1));
 };
 let sum=0;for(let d=-width*2;d<=width*2;d+=.125/z)sum+=at(x+d*nx,y+d*ny)*.125;
 return sum;
}
const fixedWidth=async(r,graphics)=>{
 const book=newBook(),p=book.pages[0];p.width=560;p.height=385;p.paper='blank';p.color='#ffffff';
 const shape=(kind,x,y,w,h,bw,bh,rotation,width,strokeStyle)=>({...item('shape',x,y,w,h,'#000000'),shape:kind,bw,bh,rotation,width,strokeStyle});
 const a=shape('rectangle',24,26,100,70,100,70,0,5),
  b=shape('rectangle',216,42,210,40,70,80,29,5),
  c=shape('ellipse',42,220,160,48,64,96,-22,5),
  d=shape('rectangle',319,240,187,60,63,25,-24,5,'dashed'),
  e=shape('ellipse',451,46,21,19,84,76,16,5);
 p.items=[a,b,c,d,e];
 const local=(o,x,y,nx,ny)=>{
   const a=o.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),dx=x-o.w/2,dy=y-o.h/2;
   return [o.x+o.w/2+dx*c-dy*s,o.y+o.h/2+dx*s+dy*c,nx*c-ny*s,nx*s+ny*c,o.width];
 };
 const probes=[local(a,41,0,0,1),local(a,a.w,39,1,0),local(b,61,0,0,1),local(b,b.w,22,1,0),
  local(c,c.w/2,0,0,1),local(c,c.w,c.h/2,1,0),local(d,10,0,0,1),local(e,e.w/2,0,0,1)];
 const scaled=async(z)=>graphics.canvas(p,book,r,z);
 for(const z of [1,2]){
   const canvas=await scaled(z);
   const widths=probes.map(probe=>measure(canvas,probe,z));
   check(widths.every(value=>Math.abs(value-5*z)<.8),'document width and page zoom '+z+': '+JSON.stringify(widths));
   check(measure(canvas,local(d,25,0,0,1),z)<.3,'dash gap measured in document units');
 }
 const bg=await graphics.canvas(p,book,r,1,'background'),svg=await renderSvg(p,bg,book,r);
 const png=await paintSelectionPng(document,p,book,[c],2,r,new AbortController().signal);
 const u=URL.createObjectURL(png.blob);
 try{
   const image=await decode(u,png.crop.pixelWidth,png.crop.pixelHeight);
   const widths=probes.slice(4,6).map(probe=>measure(image,probe,2,png.crop.left,png.crop.top));
   check(widths.every(n=>Math.abs(n-10)<.8),'selection PNG keeps both document-space widths unclipped: '+widths);
 }finally{URL.revokeObjectURL(u);}
 const saved=await graphics.export(book,[p],r,'all');
 book.resources.fixture={data:encode(saved),name:'uniform-shapes.pdf',type:'pdf',mime:'application/pdf'};
 const pdf=await graphics.canvas({...p,items:[],background:{resource:'fixture',page:0}},book,r,1);
 for(const [name,image] of [['SVG',svg],['PDF',pdf]]){
   const widths=probes.map(probe=>measure(image,probe,1));check(widths.every(n=>Math.abs(n-5)<.9),name+' uniform outline '+JSON.stringify(widths));
   check(measure(image,local(d,25,0,0,1),1)<.4,name+' preserves dash lengths');
 }
 const back=await graphics.withDocument('fixture',book,doc=>importPdfPages(doc,'fixture','uniform-shapes.pdf',book));
 const status=back[0].items.map(o=>[o.shape,o.w,o.h,o.bw,o.bh,o.rotation,o.width,o.strokeStyle]);
 const want=p.items.map(o=>[o.shape,o.w,o.h,o.bw,o.bh,o.rotation,o.width,o.strokeStyle]);
 const restored=parseBook(JSON.stringify(book)).pages[0].items.map(o=>[o.shape,o.w,o.h,o.bw,o.bh,o.rotation,o.width,o.strokeStyle]);
 check(JSON.stringify(status)===JSON.stringify(want)&&JSON.stringify(restored)===JSON.stringify(want),'fixed width shape wire stays editable in PDF re-import and V1 JSON');
};
const run=async()=>{
 const r=new Renderer(),graphics=new PDFs(),w=180,h=126;
 await fixedWidth(r,graphics);await graphics.clear();
 {
  const b=newBook('AutoShape highlighter caps'),p=b.pages[0];Object.assign(p,{width:w,height:h,color:'#ffffff',paper:'blank'});
  const itemFor=(y,nib,style,shape='line')=>({...item('shape',40,y,90,shape==='rectangle'?18:1,'#46a01b'),shape,points:[[0,0,.5],[90,0,.5]],width:10,opacity:.3,pen:'highlighter',strokeStyle:style,ink:{...DEFAULT_INK,nib,style}});
  const flat=itemFor(15,'flat','solid'),round=itemFor(36,'round','solid'),dashes=itemFor(57,'flat','dashed');
  const closed=itemFor(81,'flat','solid','rectangle'),other={...closed,ink:{...closed.ink,nib:'round'}};
  p.items=[flat,round,dashes,closed];
  const canvas=await graphics.canvas(p,b,r,1),bg=await graphics.canvas(p,b,r,1,'background');
  const svg=await renderSvg(p,bg,b,r);
  const copy=await graphics.canvas({...p,items:[flat,round,dashes,other]},b,r,1);
  check(compare(snapshot(canvas,w,h),snapshot(copy,w,h)).mean===0,'closed solid highlighter geometry unaffected');
  const bytes=await graphics.export(b,[p],r,'all');
  b.resources.capPdf={type:'pdf',name:'caps.pdf',mime:'application/pdf',data:encode(bytes)};
  const pdf=await graphics.canvas({...p,items:[],background:{resource:'capPdf',page:0}},b,r,1);
  for(const [name,image] of [['Canvas',canvas],['SVG',svg],['PDF',pdf]]){
    const ctx=image.getContext('2d'),pix=(x,y)=>ctx.getImageData(x,y,1,1).data[0];
    check(pix(37,15)>248&&pix(37,36)<230&&pix(44,15)<230&&pix(44,36)<230&&pix(83,57)>245&&pix(77,57)<235,name+' preserves flat vs round tips and dash endpoints');
    check(pix(75,82)<240&&pix(75,90)>247,name+' closed outline does not fill');
  }
  await graphics.clear();
 }
 // A model resize assigns the new scalar width before export. Probe a
 // rotated shape's mutually perpendicular edges, not its pixel bbox.
 {
   const book=newBook('Selected scalar pen fixture'),p=book.pages[0];Object.assign(p,{width:500,height:330,paper:'blank',color:'#fff'});
   const old={...item('shape',122,113,80,55,'#000000'),shape:'rectangle',width:5,rotation:27};
   const f=objectFrame(old),o={...old,...resizeSelectionItem(old,f,{...f,w:f.w*1.6,h:f.h*1.3})};
   const expected=5*Math.sqrt(1.6*1.3);p.items=[o];
   check(Math.abs(o.width-expected)<1e-7,'one actual new width is in the model');
   const a=o.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cx=o.x+o.w/2,cy=o.y+o.h/2;
   const probes=[[cx+o.h*s/2,cy-o.h*c/2,-s,c,expected],[cx+o.w*c/2,cy+o.w*s/2,-c,-s,expected]];
   const measureBoth=(img,z,label)=>check(probes.every(p=>Math.abs(measure(img,p,z)-expected*z)<.9),label+' matches actual scalar width along both cross sections');
   measureBoth(await graphics.canvas(p,book,r,1),1,'Canvas');
   measureBoth(await graphics.canvas(p,book,r,2),2,'2x page zoom');
   check(Math.abs(o.width-expected)<1e-7,'rendering at 2x does not modify model width');
   const bg=await graphics.canvas(p,book,r,1,'background');
   measureBoth(await renderSvg(p,bg,book,r),1,'SVG');
   const bytes=await graphics.export(book,[p],r,'all');
   book.resources.saved={type:'pdf',name:'selected.pdf',mime:'application/pdf',data:encode(bytes)};
   measureBoth(await graphics.canvas({...p,items:[],background:{resource:'saved',page:0}},book,r,1),1,'PDF');
   const back=await graphics.withDocument('saved',book,d=>importPdfPages(d,'saved','selected.pdf',book));
   check(Math.abs(back[0].items[0].width-expected)<1e-7,'PDF annotation preserves updated editable scalar width');
   await graphics.clear();
 }
 const bent=fitFreeShape(Array.from({length:101},(_,i)=>[25+i,65+25*Math.sin(i/50*Math.PI),.5]),'#202020',3,1);
 const fitBook=newBook('Fitted SVG/PNG/PDF'),fitPage=fitBook.pages[0];
 Object.assign(fitPage,{width:w,height:h,paper:'blank',items:[bent]});
 for(const resize of [1,.65]){
   const o={...bent,w:bent.w*resize,h:bent.h*resize};fitPage.items=[o];
   const path=shapeCommands(shapeGeometry(o));const at=path.findIndex((c,i)=>i>2&&c[0]==='C'&&Math.hypot(c[5]-path[i-1].at(-2),c[6]-path[i-1].at(-1))>7);
   check(at>0,'fitted width fixture has a long cubic segment');
   const [ax,ay]=path[at-1].slice(-2),[,bx,by,cx,cy,dx,dy]=path[at];
   const x=o.x+(ax+3*bx+3*cx+dx)/8,y=o.y+(ay+3*by+3*cy+dy)/8;
   const tx=dx+cx-bx-ax,ty=dy+cy-by-ay,n=Math.hypot(tx,ty);
   for(const z of [1,2])check(Math.abs(measure(await graphics.canvas(fitPage,fitBook,r,z),[x,y,-ty/n,tx/n,o.width],z)-3*z)<.9,'renderer uses explicit width of imported fitted mark at any stored dimensions; zoom multiplies pixels');
 }
 fitPage.items=[bent];
 const fitCanvas=await graphics.canvas(fitPage,fitBook,r,1),fitPixels=snapshot(fitCanvas,w,h),fitBg=await graphics.canvas(fitPage,fitBook,r,1,'background');
 const fitSvg=compare(fitPixels,snapshot(await renderSvg(fitPage,fitBg,fitBook,r),w,h));
 const fitPng=compare(fitPixels,snapshot(await decode(fitCanvas.toDataURL(),w,h),w,h));
 const fitBytes=await graphics.export(fitBook,[fitPage],r,'all');
 const fitDoc=await PDFDocument.load(fitBytes),fitAnn=fitDoc.context.lookup(fitDoc.getPage(0).node.Annots().asArray()[0],PDFDict);
 const fitAp=new TextDecoder().decode(decodePDFRawStream(fitAnn.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N'))).decode());
 check((fitAp.match(/ c(?= |\n)/g)?.length??0)>=4,'fitted curve PDF contains vector cubic operators');
 fitBook.resources.fit={data:encode(fitBytes),name:'fit.pdf',type:'pdf',mime:'application/pdf'};
 const fitPdf=compare(fitPixels,snapshot(await graphics.canvas({...fitPage,items:[],background:{resource:'fit'}},fitBook,r,1),w,h));
 check(fitSvg.mean<1.4&&fitSvg.severe<.06&&fitPng.mean<.6&&fitPng.severe<.002&&fitPdf.mean<1.5&&fitPdf.severe<.025,'fitted export parity '+JSON.stringify({fitSvg,fitPng,fitPdf}));
 const fitBack=await graphics.withDocument('fit',fitBook,d=>importPdfPages(d,'fit','fit.pdf',fitBook));
 check(JSON.stringify(fitBack[0].items[0].fittedPath)===JSON.stringify(bent.fittedPath)&&JSON.stringify(fitBack[0].items[0].points)===JSON.stringify(bent.points),'fitted curve remains editable after PDF re-import');
 await graphics.clear();
 const shape=(shape,x,y,w,h,rotation,points,fillColor)=>Object.assign(item('shape',x,y,w,h,'#1b3d64'),{shape,rotation,points,fill:true,fillColor,width:2});
 const regular=shape('rectangle',12,17,25,13,15);
 const ellipse=shape('ellipse',62,13,32,18,44,undefined,'#21b055');
 // Storage and exporter parity: local command updates w/h but keeps original points/basis.
 Object.assign(ellipse,{w:42,h:27,x:57,y:8.5,ellipseAxes:true});
 const triangle=shape('triangle',45,44,61,35,-37,[[5,0,.5],[57,17,.5],[2,35,.5]],'#ec6618');
 const arrow=shape('arrow',116,57,47,28,24,[[2,11,.5],[44,25,.5]]);
 arrow.strokeStyle='dashed';
 const polygon=shape('polygon',32,84,38,30,-22,[[1,2,.5],[37,15,.5],[18,29,.5],[3,24,.5]],'#7c30e0');
 Object.assign(polygon,{bw:28,bh:22});
 const mirrored=flipSelectedShapes([triangle,arrow,polygon],'horizontal');
 check(mirrored.length===3&&mirrored.every(o=>o.shapeMirror===1),'reflected shape sequence');
 const oldArrow=shape('arrow',8,76,39,27,-4,[[4,23,.5],[38,1,.5]]);
 const oldLine=shape('line',74,12,35,39,8,[[32,3,.5],[0,38,.5]]);
 const smooth=moveContourNode({...ellipse,x:120,y:45,width:3},2,7,-4);
 const fixture=[regular,ellipse,...mirrored,oldArrow,oldLine];
 const source='__PDF__',scan='__SCAN__',differences={};
 try{
   for(const test of ['light','dark','scan','crop']){
     const book=newBook('shape style'),p=book.pages[0];p.width=w;p.height=h;p.paper='blank';p.color=test==='dark'?'#28364c':'#ffffff';p.items=fixture;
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
     check(d3.mean<1.5&&d3.severe<.025,'PDF appearance '+test+' '+JSON.stringify(d3));
     const doc=await PDFDocument.load(bytes),ann=doc.getPage(0).node.Annots().asArray().map(ref=>doc.context.lookup(ref,PDFDict));
     const aps=ann.map(d=>new TextDecoder().decode(decodePDFRawStream(d.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N'))).decode()));
     check(!aps[0].includes('/Fill gs 0.')&&aps[1].includes('/Fill gs 0.129411')&&!aps[3].includes('/Fill gs '),'legacy AP fill instructions untouched, custom color explicit and arrow unfilled');
     const reread=await graphics.withDocument('output',book,doc=>importPdfPages(doc,'output','saved.pdf',book));
     check(reread[0].items.length===fixture.length&&reread[0].items.every((o,i)=>o.kind===fixture[i].kind&&o.shape===fixture[i].shape&&o.shapeMirror===fixture[i].shapeMirror&&o.ellipseAxes===fixture[i].ellipseAxes&&o.smoothContour===fixture[i].smoothContour&&Math.abs(o.w-fixture[i].w)<1e-6&&Math.abs(o.h-fixture[i].h)<1e-6&&o.fillColor===fixture[i].fillColor&&JSON.stringify(o.points)===JSON.stringify(fixture[i].points)),'editable PDF archive preserves fields '+test);
     // Separate contours from overlapping mirrored legacy fixtures: simple
     // antialias overlap in PDF.js otherwise conflates contour and ink parity.
     const geometry={...p,items:[smooth]},geometryBook={...book,pages:[geometry]};
     const gCanvas=snapshot(await graphics.canvas(geometry,geometryBook,r,1),w,h);
     const gSvg=compare(gCanvas,snapshot(await renderSvg(geometry,bg,geometryBook,r),w,h));
     const gPng=compare(gCanvas,snapshot(await decode((await graphics.canvas(geometry,geometryBook,r,1)).toDataURL(),w,h),w,h));
     const gBytes=await graphics.export(geometryBook,[geometry],r,'all');
     const gDoc=await PDFDocument.load(gBytes),gPage=gDoc.getPage(0),gAnn=gDoc.context.lookup(gPage.node.Annots().asArray()[0],PDFDict);
     const contourAppearance=new TextDecoder().decode(decodePDFRawStream(gAnn.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N'))).decode());
     check((contourAppearance.match(/ c(?= |\n)/g)?.length ?? 0)===16 && !/(?:^|\s)[+-]?\d+(?:\.\d+)?[eE][+-]?\d+(?=\s|$)/.test(contourAppearance),'smooth filled contour PDF appearance uses 16 valid cubic pen operators and no exponent operands');
     book.resources.contourPdf={data:encode(gBytes),name:'contour.pdf',type:'pdf',mime:'application/pdf'};
     const gPdf=compare(gCanvas,snapshot(await graphics.canvas({...p,items:[],background:{resource:'contourPdf'},backgroundCrop:undefined},book,r,1),w,h));
     check(gSvg.mean<1.4&&gSvg.severe<.06&&gPng.mean<.6&&gPng.severe<.002&&gPdf.mean<1.5&&gPdf.severe<.025,'isolated contour Canvas/SVG/PNG/PDF '+test+' '+JSON.stringify({gSvg,gPng,gPdf}));
     const gBack=await graphics.withDocument('contourPdf',book,doc=>importPdfPages(doc,'contourPdf','contour.pdf',book));
     check(gBack[0].items[0]?.smoothContour===true&&JSON.stringify(gBack[0].items[0].points)===JSON.stringify(smooth.points),'contour stays editable and smooth after PDF roundtrip '+test);
     const a=shape('rectangle',20,20,35,25,0),b=shape('ellipse',110,62,40,35,0);
     const c={...item('shape',0,0,1,1,'#166844'),shape:'polyline',width:3,connector:{from:snapConnector([a],[55,31],6).end,to:snapConnector([b],[110,79],6).end,axis:'y',offset:11,bends:[[-20,-11],[2,22],[20,-10]]}};
     const wire={...p,items:[a,b,c]},wireBook={...book,pages:[wire]};refreshPageConnectors(wire.items);
     const wireCanvas=snapshot(await graphics.canvas(wire,wireBook,r,1),w,h);
     const wireSvg=compare(wireCanvas,snapshot(await renderSvg(wire,bg,wireBook,r),w,h));
     const wirePng=compare(wireCanvas,snapshot(await decode((await graphics.canvas(wire,wireBook,r,1)).toDataURL(),w,h),w,h));
     const wireBytes=await graphics.export(wireBook,[wire],r,'all');
     const wireDoc=await PDFDocument.load(wireBytes),wirePage=wireDoc.getPage(0),dict=wireDoc.context.lookup(wirePage.node.Annots().asArray()[2],PDFDict);
     check(dict.get(PDFName.of('Subtype')).toString()==='/PolyLine'&&dict.get(PDFName.of('Vertices')).size()===c.points.length*2,'full multi-bend connector is interoperable PDF polyline');
     book.resources.wirePdf={data:encode(wireBytes),name:'wire.pdf',type:'pdf',mime:'application/pdf'};
     const wirePDF=compare(wireCanvas,snapshot(await graphics.canvas({...p,items:[],background:{resource:'wirePdf'},backgroundCrop:undefined},book,r,1),w,h));
     check(wireSvg.mean<1.4&&wirePng.mean<.6&&wirePDF.mean<1.5&&wirePDF.severe<.025,'connector across Canvas/SVG/PNG/PDF '+JSON.stringify({wireSvg,wirePng,wirePDF}));
     const wireReopened=await graphics.withDocument('wirePdf',book,doc=>importPdfPages(doc,'wirePdf','wire.pdf',book));
     check(!wireReopened[0].items[2].connector&&JSON.stringify(wireReopened[0].items[2].points)===JSON.stringify(c.points),'PDF reimport retains ordinary polyline, not broken semantic IDs');
     if(test==='light'){
       const legacyPdf=await PDFDocument.create(),legacyPage=legacyPdf.addPage([w,h]);
       const legacyShape=await addObjectAnnotation(legacyPdf,legacyPage,p,oldLine,book,r);
       delete legacyShape.native.lineEndings;
       const archive={format:'penbook-annotations',version:1,resources:{},pages:[{width:w,height:h,annotations:[legacyShape]}]};
       await legacyPdf.attach(new TextEncoder().encode(JSON.stringify(archive)),ANNOTATION_ATTACHMENT,{mimeType:'application/json'});
       book.resources.legacy={data:encode(await legacyPdf.save()),name:'legacy.pdf',type:'pdf',mime:'application/pdf'};
       const legacyOpen=await graphics.withDocument('legacy',book,doc=>importPdfPages(doc,'legacy','legacy.pdf',book));
       check(legacyOpen[0].items[0].shape==='line'&&JSON.stringify(legacyOpen[0].items[0].points)===JSON.stringify(oldLine.points),'legacy Penbook archive without ending marker still restores exact unedited line');
       const box=(p)=>[Math.min(p[0],p[2]),Math.min(p[1],p[3]),Math.max(p[0],p[2]),Math.max(p[1],p[3])],get=(d,key)=>d.lookup(PDFName.of(key)).asArray().map(v=>d.context.lookup(v,PDFNumber).asNumber());
       const rawEdits=new Map();
       for(const [i,edit] of [[3,'opposite'],[5,'reverse']]){
         const d=ann[i],original=get(d,'L');
         const values=edit==='opposite'?[original[0],original[3],original[2],original[1]]:[original[2],original[3],original[0],original[1]];
         check(JSON.stringify(box(values))===JSON.stringify(box(original))&&JSON.stringify(original)!==JSON.stringify(values),'external edit intentionally keeps PDF.js normalized bounds');
         const beforeM=d.get(PDFName.of('M'));
         d.set(PDFName.of('L'),doc.context.obj(values));d.delete(PDFName.of('AP'));
         check(beforeM===d.get(PDFName.of('M')),'external edit does not change modification timestamp');
         rawEdits.set(i,values);
       }
       const edited=await doc.save({updateFieldAppearances:false});
       book.resources.external={data:encode(edited),name:'external.pdf',type:'pdf',mime:'application/pdf'};
       const external=await graphics.withDocument('external',book,doc=>importPdfPages(doc,'external','external.pdf',book));
       check([...rawEdits.keys()].every(i=>external[0].items[i].pdfNative?.subtype==='Line'&&!external[0].items[i].shape),'same-box native edits win instead of stale archived geometry');
       check(external[0].items[6].shape==='line','unchanged oblique native line remains editable');
       const rebuild=await graphics.export(book,external,r,'all'),copy=await PDFDocument.load(rebuild);
       const rep=copy.getPage(0).node.Annots().asArray().map(ref=>copy.context.lookup(ref,PDFDict));
       for(const [i,expected] of rawEdits){
         const reopened=rep.filter(d=>d.lookup(PDFName.of('Subtype')).toString()==='/Line');
         const current=(i===3?reopened[0]:reopened[1]);
         check(get(current,'L').every((n,j)=>Math.abs(n-expected[j])<1e-4),'native re-export retains ordered externally modified endpoints');
       }
       const nativeOnly=snapshot(await graphics.canvas({...p,items:[],background:{resource:'external',page:0}},book,r,1),w,h),afterUserEdit=compare(exported,nativeOnly);
       check(afterUserEdit.severe>.003,'external PDF actually paints a visibly changed appearance');
       const rereadPreview=snapshot(await graphics.canvas(external[0],book,r,1),w,h);
       const restyled=compare(nativeOnly,rereadPreview);
       check(restyled.mean<2&&restyled.severe<.035,'native edited appearance survives displayed round trip '+JSON.stringify(restyled));
     }
     const parsed=parseBook(JSON.stringify(book));
     check(parsed.pages[0].items.every((o,i)=>o.shapeMirror===fixture[i].shapeMirror&&o.ellipseAxes===fixture[i].ellipseAxes&&o.smoothContour===fixture[i].smoothContour&&Math.abs(o.w-fixture[i].w)<1e-6&&Math.abs(o.h-fixture[i].h)<1e-6&&o.fillColor===fixture[i].fillColor),'backward-compatible V1 wire '+test);
     differences[test]={svg:d1,pdf:d3,contourPdf:gPdf};await graphics.clear();
   }
 }finally{await graphics.clear();}
 return differences;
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
try{const output=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),45000))]);let summary;try{summary=JSON.parse(output)}catch{throw new Error(output);}assert.ok(summary.ok);console.log('PASS fixed document strokes at 1×/2×, mirrored shape and fill Canvas/SVG/PNG/PDF across backgrounds, editable PDF and V1:',JSON.stringify(summary.times));}
finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}}
finally{server.close();await rm(dir,{recursive:true,force:true});}
