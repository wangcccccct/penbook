import assert from 'node:assert/strict';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {PDFDocument, StandardFonts, rgb, degrees, pushGraphicsState, popGraphicsState, rectangle, clip, endPath} from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {resolve} from 'node:path';
import {pdfVectorScene,pdfVectorMarkup} from '../src/pdf-vector.mjs';

const pdf=await PDFDocument.create(), font=await pdf.embedFont(StandardFonts.Helvetica), bold=await pdf.embedFont(StandardFonts.HelveticaBold);
const p=pdf.addPage([360,300]);p.drawRectangle({x:0,y:0,width:360,height:300,color:rgb(1,1,1)});
p.drawRectangle({x:22,y:29,width:104,height:72,borderWidth:2.75,color:rgb(.95,.7,.1),borderColor:rgb(.05,.25,.53),rotate:degrees(22)});
p.drawEllipse({x:89,y:170,xScale:31,yScale:46,color:rgb(.13,.55,.83),borderWidth:5,borderColor:rgb(.6,.2,0),opacity:.64,borderOpacity:.95});
p.drawText('Penbook glyph outlines 0123',{font,size:18,x:32,y:242,color:rgb(.25,.15,.55)});
p.drawText('Vector text!',{font:bold,size:18,x:186,y:136,rotate:degrees(12),color:rgb(.65,.18,.2)});
p.drawText('H y g i', {font,size:11,x:235,y:250,color:rgb(.13,.24,.54)});
p.pushOperators(pushGraphicsState(),rectangle(163,35,80,40),clip(),endPath());
p.drawLine({start:{x:128,y:38},end:{x:274,y:80},thickness:8,dashArray:[9,3],dashPhase:3,color:rgb(.83,.18,.23)});
p.pushOperators(popGraphicsState());
const q=pdf.addPage([360,300]);q.setRotation(degrees(90));const embedded=await pdf.embedPage(p,{left:0,bottom:15,right:350,top:280});q.drawPage(embedded,{x:20,y:20,width:330,height:235});
const a=pdf.addPage([50,50]),image=createCanvas(2,2);image.getContext('2d').fillRect(0,0,2,2);
const png=await pdf.embedPng(image.toBuffer('image/png'));a.drawImage(png,{x:0,y:0,width:50,height:50});
const bytes=await pdf.save(),opts={useSystemFonts:false,standardFontDataUrl:resolve('node_modules/pdfjs-dist/standard_fonts')+'/',disableFontFace:true,fontExtraProperties:true},open=pdfjs.getDocument({...opts,data:Uint8Array.from(bytes)});
const d=await open.promise;
function error(a,b){let sum=0,severe=0;for(let i=0;i<a.length;i+=4){let max=0;for(let c=0;c<3;c++){const delta=Math.abs(a[i+c]-b[i+c]);sum+=delta;max=Math.max(max,delta)}if(max>100)severe++}return {average:sum/(a.length*.75),severe:severe/(a.length*.25)}}
try {
 for(const [i,rotation,crop] of [[1,0,{x:0,y:0,w:1,h:1}],[2,90,{x:.05,y:.04,w:.86,h:.9}]]){
   const page=await d.getPage(i),ops=await page.getOperatorList(),scene=pdfVectorScene(pdfjs.OPS,ops,page.commonObjs);
   assert.ok(scene,`vector scene missing on page ${i}`);const vp=page.getViewport({scale:1,rotation});
   const logicalW=vp.width*crop.w,logicalH=vp.height*crop.h,content=pdfVectorMarkup(scene,'test-'+i,vp,crop,logicalW,logicalH);
   assert.match(content,/<path /);assert.match(content, /<path [^>]*data-pb-glyph=/);assert.match(content, /<clipPath/);assert.doesNotMatch(content, /<image|<foreignObject|<canvas|<script/);
   for(const zoom of [1,4,8]){
     const w=Math.round(logicalW*zoom),h=Math.round(logicalH*zoom),s=createCanvas(w,h),r=createCanvas(w,h);
     const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${logicalW} ${logicalH}"><rect width="100%" height="100%" fill="#fff"/>${content}</svg>`;
     const ctx=s.getContext('2d');ctx.drawImage(await loadImage(Buffer.from(svg)),0,0);
     await page.render({canvasContext:r.getContext('2d'),canvas:r,viewport:vp,transform:[w/logicalW,0,0,h/logicalH,-vp.width*crop.x*w/logicalW,-vp.height*crop.y*h/logicalH]}).promise;
     const difference=error(ctx.getImageData(0,0,w,h).data,r.getContext('2d').getImageData(0,0,w,h).data);
     console.log(`Page ${i}, ${zoom}× actual SVG paths/glyphs`,difference);
     assert.ok(difference.average<2.7&&difference.severe<.025, 'misplaced vector graphics');
   }
 }
 const scanned=await d.getPage(3);assert.equal(pdfVectorScene(pdfjs.OPS,await scanned.getOperatorList(),scanned.commonObjs),null,'scan must remain raster');
 const fake={fnArray:[pdfjs.OPS.shadingFill],argsArray:[[]]};assert.equal(pdfVectorScene(pdfjs.OPS,fake,{get:()=>undefined}),null,'unknown/unsupported op must never produce partial vector');
}finally{await open.destroy();}
