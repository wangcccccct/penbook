// Explicit Android page-store budgets, shared with the pinned worker tests.
import {sparseWorker} from './storage-v2/pdf-sparse-worker.mjs';
const MiB=1024*1024;
export const androidPdfMemory={cache:32*MiB,operation:16*MiB,transport:2*MiB,queued:24*MiB,decodedImagePixels:24_000_000,rasterPixels:1_600_000,canvasBytes:6*MiB};
export function constrainedWorker(source){
 let worker=sparseWorker(source,0,androidPdfMemory.cache,androidPdfMemory.operation);
 const replace=(what,withText)=>{if(worker.split(what).length!==2)throw Error('Android PDF worker signature changed: '+what);worker=worker.replace(what,withText)};
 // One large image decode at a time; avoid retaining full-page scanned
 // bitmaps in the shared document cache after a page leaves the viewport.
 replace('  addOp(fn, args) {\n    this.optimizer.push(fn, args);','  addOp(fn, args) {\n    this.penbookCount=(this.penbookCount??0)+1;if(this.penbookCount>150000)throw new Error("Android PDF memory budget: too many page operators");\n    this.optimizer.push(fn, args);');
 replace('    PDFImage.buildImage({','    penbookDecodeImage(() => PDFImage.buildImage({');
 replace('return this._sendImgData(objId, null, cacheGlobally);\n    });','return this._sendImgData(objId, null, cacheGlobally);\n    }));');
 replace('static MIN_IMAGES_TO_CACHE = 10;', 'static MIN_IMAGES_TO_CACHE = 0;');
 replace('static MAX_BYTE_SIZE = 5e7;', 'static MAX_BYTE_SIZE = 12000000;');
 replace('cacheGlobally = this.globalImageCache.shouldCache(imageRef, this.pageIndex);', 'cacheGlobally = w*h <= 2000000 && this.globalImageCache.shouldCache(imageRef, this.pageIndex);');
 return 'let penbookDecoded=Promise.resolve(),penbookImageJobs=0;const penbookDecodeImage=job=>{if(penbookImageJobs>=128)throw new Error("Android PDF memory budget: too many pending image decodes");penbookImageJobs++;penbookDecoded=penbookDecoded.then(job).catch(error=>console.warn(error)).finally(()=>{penbookImageJobs--});};\n'+worker;
}
export const androidPdfOptions={maxImageSize:androidPdfMemory.decodedImagePixels,canvasMaxAreaInBytes:androidPdfMemory.canvasBytes,stopAtErrors:true};
export function exceedsPdfBudget(e){
 const s=String(e?.message??e);
 return /PDF requests too much data in one operation|would buffer the entire large PDF|Android PDF memory budget|Image exceeded maximum allowed size/.test(s);
}
