import {constrainedWorker} from '../build-pdf-workers.mjs';
import {pdfWorkersFromBundle} from '../scripts/check-pdf-worker-bundle.mjs';
// Native Mac Node worker-code and format test, not a mobile host simulation.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {androidPdfMemory,exceedsPdfBudget} from '../src/android-pdf-budget.mjs';
import {rasterDimensions} from '../src/raster-header.mjs';
import {PDFDocument,PDFName,PDFNumber} from 'pdf-lib';
import {createCanvas} from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {rangedPDF} from '../src/pdf-range.mjs';
import {androidPdfOptions} from '../src/android-pdf-budget.mjs';
const stock=await readFile('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-native-pdf-budget-'));
try{
 const originalPath=join(dir,'stock.mjs'),mobilePath=join(dir,'bounded.mjs');
 const expose='\nexport {ChunkedStream};\n';
 await writeFile(originalPath,stock+expose);
 const packaged=process.env.PENBOOK_BUNDLED_WORKERS?await pdfWorkersFromBundle(process.env.PENBOOK_BUNDLED_WORKERS):null;
 await writeFile(mobilePath,(packaged?.['android-display']??constrainedWorker(stock))+expose);
 const {ChunkedStream:Plain}=await import(pathToFileURL(originalPath));
 const {ChunkedStream:Bounded}=await import(pathToFileURL(mobilePath));
 const length=256*1024*1024,block=65536;
 const baseline=new Plain(length,block,null),safe=new Bounded(length,block,null);
 assert.equal(baseline.bytes.buffer.byteLength,length);
 assert.equal(safe.bytes.length,length);assert.equal(safe.bytes.pages.size,0);
 for(let a=0;a<40*1024*1024;a+=block)safe.onReceiveData(a,new Uint8Array(block).fill(a/block%256).buffer);
 assert.equal(safe.bytes.pages.size*block,androidPdfMemory.cache);
 assert.equal(safe.hasChunk(0),false);assert.equal(safe.getByteRange(10*1024*1024,10*1024*1024+1)[0],160);
 assert.throws(()=>safe.getByteRange(0,androidPdfMemory.operation+block),e=>exceedsPdfBudget(e)||e.name==='MissingDataException');
 assert.throws(()=>safe.bytes.subarray(0,androidPdfMemory.operation+1),exceedsPdfBudget);
 const png=Uint8Array.of(137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,2,0,0,0,2,0,0);
 assert.deepEqual(rasterDimensions(png),[131072,131072]);assert.equal(rasterDimensions(png.subarray(0,18)),null);
 const jpeg=Uint8Array.of(255,216,255,192,0,8,8,0,16,0,32,1);assert.deepEqual(rasterDimensions(jpeg),[32,16]);
 const pdf=await PDFDocument.create(),page=pdf.addPage([400,500]),img=await pdf.embedPng(createCanvas(1,1).toBuffer('image/png'));
 page.drawImage(img,{x:20,y:20,width:100,height:100});
 await img.embed();const imageObject=pdf.context.lookup(img.ref);
 imageObject.dict.set(PDFName.of('Width'),PDFNumber.of(12000));imageObject.dict.set(PDFName.of('Height'),PDFNumber.of(12000));
 const sample=await pdf.save();pdfjs.GlobalWorkerOptions.workerSrc=pathToFileURL(mobilePath).href;
 const loading=rangedPDF(pdfjs,{size:sample.length,read:async(a,n)=>sample.subarray(a,a+n)},androidPdfOptions,androidPdfMemory);
 try{const doc=await loading.promise,p=await doc.getPage(1);const list=await p.getOperatorList().catch(e=>{assert.ok(exceedsPdfBudget(e));return null});assert.ok(!list?.fnArray.includes(pdfjs.OPS.paintImageXObject));}
 finally{await loading.destroy()}
 console.log(JSON.stringify({stockReservedBytes:baseline.bytes.buffer.byteLength,boundedInitialBytes:0,boundedAfter40MiB:safe.bytes.pages.size*block,decodedImageBudgetPixels:androidPdfMemory.decodedImagePixels,guardedRasterHeaders:true}));
}finally{await rm(dir,{recursive:true,force:true})}
