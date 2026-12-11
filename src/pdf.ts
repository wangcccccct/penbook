import {t} from './i18n';
import {datedPlannerBackgroundKey} from './dated-planner';
import {patchWorker} from './storage-v2/pdf-index-worker.mjs';
import {rangedPDF} from './pdf-range.mjs';
import {androidPdfMemory,androidPdfOptions,constrainedWorker} from './android-pdf-budget.mjs';
import {embeddedPdfOptions} from './pdf-assets';
import {pdfVectorScene,pdfImageRGBA,type PdfVectorPlacement,type PdfVectorScene} from './pdf-vector.mjs';
import {ranged} from './storage-v2/hooks';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerSource from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { PDFDocument, PDFPage, PDFName, PDFRef, PDFDict, degrees } from 'pdf-lib';
import { Notebook, Page, decode } from './model';
import { Renderer } from './render';
import { BudgetCache, RenderQueue } from './resources';
import { addObjectAnnotation, applyPdfCrop, writePdfNavigation } from './pdf-annotations';
import { ANNOTATION_ATTACHMENT, AnnotationArchive } from './pdf-import';
import { NativeAnnotations } from './pdf-native-export';
const opArgument=(args:unknown):unknown=>Array.isArray(args)?args[0] as unknown:undefined;
async function pngBytes(canvas:HTMLCanvasElement){try{const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error(t("无法编码页面图片"))),'image/png'));return new Uint8Array(await blob.arrayBuffer());}finally{canvas.width=canvas.height=1;}}

let androidSource:string|undefined;
const sourceForAndroid=()=>androidSource??=constrainedWorker(pdfWorkerSource);
interface DisplayPdf {promise:Promise<pdfjs.PDFDocumentProxy>;destroy:()=>Promise<void>}
export class PDFs {
  private docs = new Map<string,DisplayPdf>();
  private worker?:pdfjs.PDFWorker;
  private port?:Worker;
  private renders=new Set<pdfjs.RenderTask>();
  private queue:RenderQueue;
  private vectorQueue=new RenderQueue(1);
  private vectorCache=new BudgetCache<string,PdfVectorPlacement|null>(12*1024*1024);
  private backgrounds:BudgetCache<string,HTMLCanvasElement>;
  constructor(private constrained=false){
    this.queue=new RenderQueue(constrained?1:2);
    this.backgrounds=new BudgetCache<string,HTMLCanvasElement>((constrained?12:32)*1024*1024,canvas=>{canvas.width=canvas.height=1;});
  }
  private generation=0;
  private leases=new Map<string,number>();
  private sizes=new Map<string,number>();
  private disposing=new Set<Promise<unknown>>();
  private idleTimer?:number;

  async clear() {
    if(this.idleTimer!==undefined)window.clearTimeout(this.idleTimer);this.idleTimer=undefined;this.leases.clear();this.sizes.clear();
    this.generation++;for(const task of this.renders)task.cancel();this.renders.clear();this.backgrounds.clear();this.vectorCache.clear();
    const old=[...this.docs.values()],worker=this.worker,port=this.port;this.docs.clear();this.worker=undefined;this.port=undefined;
    await Promise.allSettled([...old.map(doc=>doc.destroy()),...this.disposing]);worker?.destroy();port?.terminate();
  }
  private ensureWorker(){if(!this.worker){
        const workerUrl=URL.createObjectURL(new Blob([this.constrained?sourceForAndroid():pdfWorkerSource],{type:'text/javascript'}));
        try{this.port=new Worker(workerUrl,{type:'module',name:'penbook-pdf'});this.worker=pdfjs.PDFWorker.create({port:this.port});}catch(error){URL.revokeObjectURL(workerUrl);this.port?.terminate();throw error;}
        void Promise.resolve(this.worker.promise as Promise<unknown>).then(()=>{URL.revokeObjectURL(workerUrl)},()=>{URL.revokeObjectURL(workerUrl)});
      }
      return this.worker}

  // Dedicated PDF.js worker only for the metadata pass over large source PDFs.
  // Render, edits, export and ordinary reads retain the stock worker.
  async importDocument<T>(key:string,book:Notebook,work:(pdf:pdfjs.PDFDocumentProxy)=>Promise<T>){
    const source=ranged(book.resources[key]);if(!source||source.size<64*1024*1024)return this.withDocument(key,book,work);
    const url=URL.createObjectURL(new Blob([patchWorker(this.constrained?sourceForAndroid():pdfWorkerSource)],{type:'text/javascript'}));
    let port:Worker|undefined,worker:pdfjs.PDFWorker|undefined,task:ReturnType<typeof pdfjs.getDocument>|undefined;
    try{port=new Worker(url,{type:'module',name:'penbook-pdf-index'});worker=pdfjs.PDFWorker.create({port});await worker.promise;const loading=rangedPDF(pdfjs,source,{worker,...embeddedPdfOptions,...(this.constrained?androidPdfOptions:{})},this.constrained?androidPdfMemory:undefined);task=loading.task;return await work(await loading.promise)}
    finally{try{await task?.destroy()}finally{worker?.destroy();port?.terminate();URL.revokeObjectURL(url)}}
  }
  document(key: string, book: Notebook) {
    let session=this.docs.get(key);
    if(!session){
      const r=book.resources[key];if(!r||r.type!=='pdf')throw new Error(t("PDF 资源缺失"));
      const source=ranged(r),opts={worker:this.ensureWorker(),...embeddedPdfOptions,...(this.constrained?androidPdfOptions:{})};
      if(!source&&this.constrained&&r.data.length>Math.ceil(16*1024*1024/3)*4)
        throw Error('Android PDF memory budget: the legacy embedded PDF needs migration to V2');
      const range=source?rangedPDF(pdfjs,source,opts,this.constrained?androidPdfMemory:undefined):undefined;
      const task=range?.task??pdfjs.getDocument({...opts,data:decode(r.data)});
      let cancel!:()=>void,disposed:Promise<void>|undefined;
      const cancellation=new Promise<never>((_,reject)=>{cancel=()=>reject(new DOMException('PDF display closed','AbortError'));});
      const promise=Promise.race([range?.promise??task.promise,cancellation]);
      const entry:DisplayPdf={promise,destroy:()=>disposed??=(async()=>{
        cancel();
        await (range?range.destroy():task.destroy());
      })()};
      this.docs.set(key,entry);session=entry;
      this.sizes.set(key,source?.size??r.size??r.data.length*1.5);
      void promise.catch(()=>{
        if(this.docs.get(key)!==entry)return;
        this.docs.delete(key);this.sizes.delete(key);
        this.disposeDocument(entry);
      });
    }
    this.docs.delete(key);this.docs.set(key,session);return session.promise;
  }
  private disposeDocument(doc:DisplayPdf){
    const dispose=doc.destroy().catch(()=>{});this.disposing.add(dispose);void dispose.finally(()=>this.disposing.delete(dispose));
  }
  async withDocument<T>(key:string,book:Notebook,work:(pdf:pdfjs.PDFDocumentProxy)=>Promise<T>):Promise<T>{
    const generation=this.generation;this.leases.set(key,(this.leases.get(key)??0)+1);if(this.idleTimer!==undefined)window.clearTimeout(this.idleTimer);
    try{return await work(await this.document(key,book));}
    finally{if(generation===this.generation){this.leases.set(key,Math.max(0,(this.leases.get(key)??1)-1));this.trimDocuments();if(this.idleTimer!==undefined)window.clearTimeout(this.idleTimer);this.idleTimer=window.setTimeout(()=>void this.releaseIdleDocuments(),60000);}}
  }
  private async releaseIdleDocuments(){this.idleTimer=undefined;this.trimDocuments(true);const worker=this.worker,port=this.port;await Promise.allSettled([...this.disposing]);if(!this.docs.size&&this.worker===worker){worker?.destroy();port?.terminate();this.worker=undefined;this.port=undefined;}}
  private trimDocuments(all=false){
    let bytes=[...this.sizes.values()].reduce((sum,size)=>sum+size,0);
    for(const[key,doc]of this.docs){if(this.leases.get(key))continue;if(!all&&(this.docs.size<=1||!this.constrained&&this.docs.size<=3&&bytes<=96*1024*1024))break;this.docs.delete(key);bytes-=this.sizes.get(key)??0;this.sizes.delete(key);this.leases.delete(key);this.disposeDocument(doc);}
  }
  private awaitPdfObject<T>(cache:pdfjs.PDFPageProxy['commonObjs'],key:string,signal:AbortSignal):Promise<T|undefined>{
    if(signal.aborted)return Promise.resolve(undefined);
    if(cache.has(key))return Promise.resolve(cache.get(key) as T);
    return new Promise<T|undefined>(resolve=>{
      const done=(x?:T)=>{window.clearTimeout(timer);signal.removeEventListener('abort',abort);resolve(x)};
      const abort=()=>done(),timer=window.setTimeout(abort,750);
      signal.addEventListener('abort',abort,{once:true});
      try{cache.get(key,done)}catch{done()}
    });
  }
  private async vectorImages(page:pdfjs.PDFPageProxy,ops:Awaited<ReturnType<pdfjs.PDFPageProxy['getOperatorList']>>,signal:AbortSignal){
    const images=new Map<unknown,string>(),requests=new Set<unknown>();
    if(ops.fnArray.length>20000)return images;
    for(let i=0;i<ops.fnArray.length;i++)if(ops.fnArray[i]===pdfjs.OPS.paintImageXObject||ops.fnArray[i]===pdfjs.OPS.paintInlineImageXObject)requests.add(opArgument(ops.argsArray[i]));
    if(requests.size>12)return images;
    let pixels=0;
    for(const key of requests){
      if(signal.aborted)return images;
      type Img={width:number;height:number;bitmap?:ImageBitmap;data?:Uint8Array|Uint8ClampedArray;kind?:number};
      const source:Img|undefined=typeof key!=='string'?key as Img:await this.awaitPdfObject<Img>(key.startsWith('g_')?page.commonObjs:page.objs,key,signal);
      if(!source||signal.aborted)continue;
      const {width,height}=source;
      if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||width*height>1000000)continue;
      pixels+=width*height;if(pixels>2_000_000)break;
      const scratch=createEl('canvas');scratch.width=width;scratch.height=height;
      try{
        const ctx=scratch.getContext('2d')!;
        if(source.bitmap)ctx.drawImage(source.bitmap,0,0);
        else{const data=pdfImageRGBA(source);if(!data)continue;const image=ctx.createImageData(width,height);image.data.set(data);ctx.putImageData(image,0,0);}
        const png=scratch.toDataURL('image/png');if(png.length<1_250_000)images.set(key,png);
      }finally{scratch.width=scratch.height=1;}
    }
    return images;
  }
  // Drawing source geometry needs a separate PDF.js session with glyph outlines.
  // Keep the normal PDF.js renderer unmodified. The optional probe reads one
  // page with its own capped range budget, never a second full large document.
  private vectorKey(page:Page){const bg=page.background;return JSON.stringify([bg?.resource,bg?.page,page.backgroundRotation,page.backgroundCrop,page.pdfAnnotationIds]);}
  cachedVectorBackground(page:Page){return page.background?this.vectorCache.get(this.vectorKey(page)):undefined;}
  async vectorBackground(page:Page,book:Notebook,signal:AbortSignal):Promise<PdfVectorPlacement|null>{
    const bg=page.background,r=bg&&book.resources[bg.resource];
    if(this.constrained||!bg||!r||r.type!=='pdf')return null;
    const source=ranged(r);
    if(!source&&r.data.length*.75>24*1024*1024)return null;
    const key=this.vectorKey(page);
    const cached=this.vectorCache.get(key);if(cached!==undefined)return cached;
    try{return await this.vectorQueue.run(async()=>{
      const again=this.vectorCache.get(key);if(again!==undefined)return again;
      // A private port isolates the optional probe from the live display worker
      // and prevents a cancelled task from disrupting normal page rendering.
      const url=URL.createObjectURL(new Blob([pdfWorkerSource],{type:'text/javascript'}));
      let port:Worker|undefined,worker:pdfjs.PDFWorker|undefined;
      const release=()=>{worker?.destroy();port?.terminate();URL.revokeObjectURL(url);};
      try{
        port=new Worker(url,{type:'module',name:'penbook-pdf-vector'});
        worker=pdfjs.PDFWorker.create({port});
      }catch{release();return null}
      const opts={worker,...embeddedPdfOptions,useSystemFonts:false,disableFontFace:true,fontExtraProperties:true,ignoreErrors:false,maxImageSize:1_000_000,isOffscreenCanvasSupported:false,isImageDecoderSupported:false};
      let refuse:(error:Error)=>void;
      const stop=new Promise<never>((_,reject)=>refuse=reject);
      const abort=()=>refuse(new Error('Vector probe stopped'));
      let transferred=0;
      const range=source&&{size:source.size,read:async(start:number,length:number)=>{
        if(signal.aborted||transferred+length>8*1024*1024){
          const err=Error('Vector probe range budget');refuse(err);throw err;
        }
        transferred+=length;return source.read(start,length);
      }};
      let loading:ReturnType<typeof rangedPDF>|null,task:ReturnType<typeof pdfjs.getDocument>;
      try{
        loading=range?rangedPDF(pdfjs,range,opts):null;
        task=loading?.task??pdfjs.getDocument({...opts,data:decode(r.data)});
      }catch{release();return null;}
      let destroyed:Promise<void>|undefined;
      const close=()=>destroyed??=(loading?.destroy()??task.destroy()).catch(()=>{});
      const timeout=window.setTimeout(abort,6000);signal.addEventListener('abort',abort,{once:true});
      let value:PdfVectorPlacement|null=null,cacheable=true;
      try{
        if(signal.aborted)throw new DOMException('Cancelled','AbortError');
        const pdf=await Promise.race([loading?.promise??task.promise,stop]);
        const p=await Promise.race([pdf.getPage((bg.page??0)+1),stop]);
        const ops=await Promise.race([p.getOperatorList(),stop]);
        if(ops.fnArray.length>20000)return null;
        const fonts=new Set<string>();
        for(let i=0;i<ops.fnArray.length;i++){
          const first=opArgument(ops.argsArray[i]);
          if(ops.fnArray[i]===pdfjs.OPS.setFont&&typeof first==='string')fonts.add(first);
          if(ops.fnArray[i]===pdfjs.OPS.setGState&&Array.isArray(first))for(const entry of first as unknown[]){if(Array.isArray(entry)&&entry[0]==='Font'){const ref=opArgument(entry[1]);if(typeof ref==='string')fonts.add(ref);}}
        }
        if(fonts.size>256)return null;
        if(fonts.size)await Promise.race([Promise.all([...fonts].map(ref=>this.awaitPdfObject(p.commonObjs,ref,signal))),stop]);
        const excluded=page.pdfAnnotationIds;
        let scene:PdfVectorScene|null=pdfVectorScene(pdfjs.OPS,ops,p.commonObjs,{excluded});
        if(!scene&&!signal.aborted){
          const images=await Promise.race([this.vectorImages(p,ops,signal),stop]);
          if(images.size)scene=pdfVectorScene(pdfjs.OPS,ops,p.commonObjs,{excluded,images});
        }
        if(scene){
          const {width,height,transform}=p.getViewport({scale:1,rotation:(p.rotate+(page.backgroundRotation??0))%360});
          value={scene,viewport:{width,height,transform},crop:page.backgroundCrop??{x:0,y:0,w:1,h:1}};
        }
      }catch{cacheable=false;/* Temporary probe failure leaves the existing raster in place. */}
      finally{window.clearTimeout(timeout);signal.removeEventListener('abort',abort);try{await close()}finally{release();}}
      if(cacheable&&!signal.aborted)this.vectorCache.set(key,value,Math.max(256,value?.scene.weight??0));
      return value;
    },signal)}catch{return null}
  }
  async background(canvas: HTMLCanvasElement, page: Page, book: Notebook, renderer: Renderer, scale: number,signal?:AbortSignal) {
    const generation=this.generation;
    const base=[page.width,page.height,page.paper,page.color,page.spacing,page.background,page.backgroundRotation,page.backgroundCrop,page.pdfAnnotationIds,canvas.width,canvas.height];
    const planner=datedPlannerBackgroundKey(page);
    const key=JSON.stringify(planner?[...base,scale,planner]:base);
    signal?.throwIfAborted();
    const getContext=()=>{const ctx=canvas.getContext('2d');if(!ctx)throw Error(t('无法创建页面画布，请关闭不需要的笔记本后重试。'));return ctx;};
    const cached=this.backgrounds.get(key);if(cached){const ctx=getContext();ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(cached,0,0);return;}
    await this.queue.run(async()=>{
      if(generation!==this.generation)throw new DOMException('Cancelled','AbortError');
      const reused=this.backgrounds.get(key);if(reused){getContext().drawImage(reused,0,0);return;}
      await this.renderBackground(canvas,page,book,renderer,scale,signal);
      if(generation!==this.generation||signal?.aborted)return;
      const bytes=canvas.width*canvas.height*4;
      if(bytes<=this.backgrounds.budget){const copy=createEl('canvas');copy.width=canvas.width;copy.height=canvas.height;const cacheCtx=copy.getContext('2d');if(cacheCtx){cacheCtx.drawImage(canvas,0,0);this.backgrounds.set(key,copy,bytes);}else copy.width=copy.height=1;}
    },signal);
  }
  async renderBackground(canvas: HTMLCanvasElement, page: Page, book: Notebook, renderer: Renderer, scale: number,signal?:AbortSignal,cropOffset?:{left:number;top:number}) {
    const offset=cropOffset??{left:0,top:0};
    const ctx=canvas.getContext('2d');if(!ctx)throw Error(t('无法创建页面画布，请关闭不需要的笔记本后重试。'));ctx.clearRect(0,0,canvas.width,canvas.height);
    const bg=page.background;
    if(bg && book.resources[bg.resource]?.type==='pdf') {
      await this.withDocument(bg.resource,book,async pdf=>{const p=await pdf.getPage((bg.page??0)+1);
      if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
      const vp=p.getViewport({scale:1,rotation:(p.rotate+(page.backgroundRotation??0))%360});
      const crop=page.backgroundCrop??{x:0,y:0,w:1,h:1},sx=scale*page.width/(vp.width*crop.w),sy=scale*page.height/(vp.height*crop.h);
      const excluded=new Set<number>();if(page.pdfAnnotationIds?.length){const ids=new Set(page.pdfAnnotationIds),list=await p.getOperatorList();let hide=false;for(let i=0;i<list.fnArray.length;i++){if(list.fnArray[i]===pdfjs.OPS.beginAnnotation){const id=opArgument(list.argsArray[i]);hide=typeof id==='string'&&ids.has(id);}if(hide)excluded.add(i);if(list.fnArray[i]===pdfjs.OPS.endAnnotation)hide=false;}}
      signal?.throwIfAborted();
      const task=p.render({canvasContext:ctx,canvas,viewport:vp,transform:[sx,0,0,sy,-crop.x*vp.width*sx-offset.left*scale,-crop.y*vp.height*sy-offset.top*scale],operationsFilter:excluded.size?i=>!excluded.has(i):undefined});this.renders.add(task);
      const cancel=()=>task.cancel();signal?.addEventListener('abort',cancel,{once:true});
      try{await task.promise;}finally{signal?.removeEventListener('abort',cancel);this.renders.delete(task);p.cleanup();}
      });
    } else {
      if(cropOffset&&Math.max(page.width,page.height)>200_000)throw Error(t("纸张尺寸过大，无法包含背景导出；可改为透明选区。"));
      ctx.save();ctx.setTransform(scale,0,0,scale,-offset.left*scale,-offset.top*scale);renderer.paper(ctx,page);
      if(bg) { const img=await renderer.image(bg.resource,book),rotation=page.backgroundRotation??0;ctx.translate(page.width/2,page.height/2);ctx.rotate(rotation*Math.PI/180);const w=rotation%180?page.height:page.width,h=rotation%180?page.width:page.height;ctx.drawImage(img,-w/2,-h/2,w,h); }ctx.restore();
    }
  }
  async canvas(page:Page,book:Notebook,renderer:Renderer,scale=1.5, mode:'all'|'ink'|'background'='all',signal?:AbortSignal) {
    scale=Math.min(scale,Math.sqrt((this.constrained?4_000_000:16_000_000)/(page.width*page.height)),16384/page.width,16384/page.height);
    const canvas=createEl('canvas');canvas.width=Math.round(page.width*scale);canvas.height=Math.round(page.height*scale);
    try{
    if(mode!=='ink') await this.background(canvas,page,book,renderer,scale,signal);
    if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
    if(mode!=='background') { const ctx=canvas.getContext('2d')!;ctx.save();ctx.scale(scale,scale);await renderer.objects(ctx,page,book);ctx.restore(); }
    return canvas;
    }catch(error){canvas.width=canvas.height=1;throw error;}
  }
  async export(book:Notebook,pages:Page[],renderer:Renderer,mode:'all'|'ink'|'background') {
    const out=await PDFDocument.create(),archive:AnnotationArchive={format:'penbook-annotations',version:1,resources:{},pages:[]},records:{page:Page;target:import('pdf-lib').PDFPage}[]=[];
    const native=new Map<Page,PDFPage>(),nativeAnnotations=new NativeAnnotations(out,{...book,pages}),keys=new Set([...pages.filter(p=>mode!=='ink'&&p.background&&book.resources[p.background.resource]?.type==='pdf').map(p=>p.background!.resource),...pages.flatMap(p=>mode==='background'?[]:p.items.flatMap(o=>o.pdfNative?[o.pdfNative.resource]:[]))]);
    for(const key of keys){
      const resource=book.resources[key];
      if(!resource)throw Error(t("原生 PDF 资源缺失。"));
      // V2 editing can range-read a large PDF, but this native exporter needs
      // the whole original to preserve vector content and annotation appearance.
      const stream=ranged(resource);
      if(stream&&stream.size>32*1024*1024)throw new Error(mode==='ink'
        ?t("所选笔迹包含依赖大于 32 MiB 原始 PDF 的原生批注。当前无法保留这些批注并导出，请另选页面。")
        :t("所选页面需要读取大于 32 MiB 的原始 PDF。当前无法原样导出这些页面，不会自动转成图片。可尝试仅导出笔迹（不含依赖原文件的批注）。"));
    }
    for(const key of keys){
      const resource=book.resources[key];
      const source=await PDFDocument.load(decode(resource.data)),requested=pages.filter(p=>mode!=='ink'&&p.background?.resource===key),indices=[...new Set(requested.map(p=>p.background!.page??0))],copied=await out.copyPages(source,indices);nativeAnnotations.prepare(key,source);
      for(const page of requested){
        const index=page.background!.page??0,base=copied[indices.indexOf(index)],node=base.node.clone(out.context),target=PDFPage.of(node,out.context.register(node),out);target.setRotation(degrees((target.getRotation().angle+(page.backgroundRotation??0))%360));applyPdfCrop(target,page);
        const originals=source.getPage(index).node.Annots()?.asArray()??[],annotations=base.node.Annots()?.asArray()??[],ids=new Set(page.pdfAnnotationIds),keep:PDFRef[]=[],aliases=new Map<string,PDFRef>();
        annotations.forEach((ref,i)=>{const original=originals[i],originalDict=source.context.lookup(original),parent=originalDict instanceof PDFDict&&originalDict.get(PDFName.of('Parent'));if(original instanceof PDFRef&&ids.has(`${original.objectNumber}R${original.generationNumber||''}`)||originalDict instanceof PDFDict&&originalDict.get(PDFName.of('Subtype'))===PDFName.of('Popup')&&parent instanceof PDFRef&&ids.has(`${parent.objectNumber}R${parent.generationNumber||''}`)||page.pdfLinks&&originalDict instanceof PDFDict&&originalDict.get(PDFName.of('Subtype'))===PDFName.of('Link'))return;const copiedDict=out.context.lookup(ref);if(copiedDict instanceof PDFDict){const dictionary=copiedDict.clone(out.context);dictionary.set(PDFName.of('P'),target.ref);const registered=out.context.register(dictionary);aliases.set(ref.toString(),registered);keep.push(registered);}});
        for(const ref of keep){const d=out.context.lookup(ref,PDFDict);for(const key of['Parent','Popup','IRT']){const old=d.get(PDFName.of(key)),replacement=old&&aliases.get(old.toString());if(replacement)d.set(PDFName.of(key),replacement);}}
        node.set(PDFName.of('Annots'),out.context.obj(keep));native.set(page,target);
      }
      await new Promise<void>(r=>window.setTimeout(r,0));
    }
    for(const page of pages) {
      let target:PDFPage;
      // Copy native PDF pages and overlay ink; original text remains searchable.
      if(native.has(page)) {
        target=native.get(page)!;out.addPage(target);
      } else {
        target=out.addPage([page.width,page.height]);
        if(mode!=='ink'){const image=await out.embedPng(await pngBytes(await this.canvas(page,book,renderer,1.5,'background')));target.drawImage(image,{x:0,y:0,width:page.width,height:page.height});}
      }
      records.push({page,target});const saved:AnnotationArchive['pages'][number]={width:page.width,height:page.height,annotations:[]};archive.pages.push(saved);
      if(mode!=='background')for(const o of page.items){if(o.pdfNative){await nativeAnnotations.add(target,page,o,renderer);continue;}saved.annotations.push(await addObjectAnnotation(out,target,page,o,book,renderer));if(o.resource&&book.resources[o.resource]?.type==='image')archive.resources[o.resource]=book.resources[o.resource];}
      await new Promise<void>(r=>window.setTimeout(r,0));
    }
    writePdfNavigation(out,records);
    nativeAnnotations.finish();
    if(mode!=='background')await out.attach(new TextEncoder().encode(JSON.stringify(archive)),ANNOTATION_ATTACHMENT,{mimeType:'application/json',description:'Penbook editable annotation data'});
    return out.save();
  }
}
