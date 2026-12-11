// Build-time transforms only. Never run any source matching inside Obsidian.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {sparseWorker} from './src/storage-v2/pdf-sparse-worker.mjs';
import {patchWorker} from './src/storage-v2/pdf-index-worker.mjs';
import {androidPdfMemory} from './src/android-pdf-budget.mjs';

const library='node_modules/pdfjs-dist';
export const workerVersion='6.4.299';
export const workerKinds=['display','indexed','android-display','android-indexed'];
const decoders=['jbig2_nowasm_fallback.js','openjpeg_nowasm_fallback.js'];
const digest=s=>createHash('sha256').update(s).digest('hex');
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

export async function prepareWorkers(){
 const {version}=JSON.parse(await readFile(library+'/package.json','utf8'));
 if(version!==workerVersion)throw Error('Audit the PDF.js worker transforms for '+version);
 const raw=await readFile(library+'/legacy/build/pdf.worker.mjs','utf8');
 const fallback=Object.fromEntries(await Promise.all(decoders.map(async file=>[file,await readFile(library+'/wasm/'+file,'utf8')])));
 const needle='`\${WasmImage.#wasmUrl}\${this._noWasmFilename}`';
 const prelude='const localDecoderFiles = '+JSON.stringify(fallback)+';\n'+
   'const localDecoderUrls = new Map();\n'+
   'function localDecoderUrl(name) { if (!Object.hasOwn(localDecoderFiles, name)) throw Error("Missing packaged decoder"); const found = localDecoderUrls.get(name); if (found) return found; const url = URL.createObjectURL(new Blob([localDecoderFiles[name]], {type:"text/javascript"})); localDecoderUrls.set(name, url); return url; }\n';
 const includeDecoders=code=>{
   if(code.split(needle).length!==2)throw Error('PDF.js software decoder fallback signature changed');
   return prelude+code.replace(needle,'localDecoderUrl(this._noWasmFilename)');
 };
 const desktop=sparseWorker(raw),android=constrainedWorker(raw);
 return {"display":includeDecoders(desktop),"indexed":includeDecoders(patchWorker(desktop)),
   "android-display":includeDecoders(android),"android-indexed":includeDecoders(patchWorker(android))};
}

// Store common chunks once. Each variant is a list of exact chunk IDs;
// constructing the Blob needs neither diff logic nor any source patching.
export async function packWorkers(){
 const variants=await prepareWorkers(),base=variants.display.match(/[^\n]*\n|[^\n]+$/g)??[];
 const anchors=[];for(let i=0;i<base.length;i+=64)anchors.push(base.slice(i,i+64).join(''));
 const pieces=[],registry=new Map();
 const register=text=>{if(!registry.has(text)){registry.set(text,pieces.length);pieces.push(text)}return registry.get(text)};
 const variantsByName={};
 for(const name of workerKinds){
   const text=variants[name],indices=[];let cursor=0;
   for(const anchor of anchors){
     if(!anchor)continue;
     const offset=text.indexOf(anchor,cursor);if(offset<0)continue;
     if(offset>cursor)indices.push(register(text.slice(cursor,offset)));
     indices.push(register(anchor));cursor=offset+anchor.length;
   }
   if(cursor<text.length)indices.push(register(text.slice(cursor)));
   if(indices.map(i=>pieces[i]).join('')!==text)throw Error('Pack changed PDF worker bytes: '+name);
   variantsByName[name]={indices,sha256:digest(text),bytes:Buffer.byteLength(text)};
 }
 return {format:'penbook-pdf-workers-v1',version:workerVersion,pieces,variants:variantsByName};
}
