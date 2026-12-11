import {PDFArray,PDFDict,PDFDocument,PDFName,PDFNumber,PDFRef} from 'pdf-lib';
import {decode,type Resource} from './model';
import {ranged} from './storage-v2/hooks';

export const MAX_ORDERED_LINE_CHECK_BYTES=32*1024*1024;

async function loadBoundedSource(resource:Resource|undefined){
  if(resource?.type!=='pdf')return;
  try{
    const source=ranged(resource);
    let bytes:Uint8Array;
    if(source){
      if(!Number.isSafeInteger(source.size)||source.size<=0||source.size>MAX_ORDERED_LINE_CHECK_BYTES)return;
      bytes=await source.read(0,source.size);
      if(bytes.byteLength!==source.size)return;
    }else{
      if(!resource.data||resource.data.length>Math.ceil(MAX_ORDERED_LINE_CHECK_BYTES/3)*4)return;
      bytes=decode(resource.data);
    }
    if(bytes.byteLength>MAX_ORDERED_LINE_CHECK_BYTES)return;
    return await PDFDocument.load(bytes,{updateMetadata:false});
  }catch{/* Native geometry/appearance wins when exact verification is unavailable. */}
}

/** Read original ordered coordinates lazily; PDF.js only exposes their normalized bounds. */
export function orderedPdfLineReader(resource:Resource|undefined){
  let source:ReturnType<typeof loadBoundedSource>|undefined;
  let lastPage=-1,refs:Map<string,PDFRef>|undefined;
  return async(page:number,id:string):Promise<number[]|undefined>=>{
    if(!/^\d+R\d*$/.test(id))return;
    const doc=await (source??=loadBoundedSource(resource));if(!doc)return;
    try{
      if(!refs||lastPage!==page){
        const next=new Map<string,PDFRef>();
        for(const ref of doc.getPage(page).node.Annots()?.asArray()??[]){
          if(ref instanceof PDFRef)next.set(`${ref.objectNumber}R${ref.generationNumber||''}`,ref);
        }
        refs=next;lastPage=page;
      }
      const ref=refs.get(id);if(!ref)return;
      const dict=doc.context.lookup(ref,PDFDict);
      if(dict.get(PDFName.of('Subtype'))!==PDFName.of('Line'))return;
      const coords=dict.lookupMaybe(PDFName.of('L'),PDFArray);
      if(!coords||coords.size()!==4)return;
      const raw=coords.asArray().map(v=>doc.context.lookup(v,PDFNumber).asNumber());
      if(raw.every(Number.isFinite))return raw;
    }catch{/* Wrong reference, malformed array, or unsupported document. */}
  };
}
