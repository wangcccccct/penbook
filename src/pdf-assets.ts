import resources from 'penbook:pdf-assets';
import {decode} from './model';

const dirs=new Map([['cMapUrl','cmaps'],['standardFontDataUrl','standard_fonts'],['wasmUrl','wasm']]);
class EmbeddedPdfBinaryData {
  async fetch({kind,filename}:{kind:string;filename:string}):Promise<Uint8Array> {
    const dir=dirs.get(kind);
    const encoded=dir&&/^[A-Za-z0-9_.-]+$/.test(filename)&&resources[`${dir}/${filename}`];
    if(!encoded)throw Error('Missing bundled PDF.js resource');
    // PDF.js may transfer the buffer; decode a fresh buffer on each request.
    return decode(encoded);
  }
}
export const embeddedPdfOptions={BinaryDataFactory:EmbeddedPdfBinaryData,useWorkerFetch:false,cMapPacked:true,cMapUrl:'penbook-assets://cmaps/',standardFontDataUrl:'penbook-assets://fonts/',wasmUrl:'penbook-assets://wasm/'};
