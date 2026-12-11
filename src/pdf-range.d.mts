import type * as PDF from 'pdfjs-dist/legacy/build/pdf.mjs';
import type {ByteSource} from './storage-v2/bridge';
export function rangedPDF(pdfjs:typeof PDF,source:ByteSource,options?:object,budget?:{transport:number;queued:number}):{task:ReturnType<typeof PDF.getDocument>;promise:Promise<PDF.PDFDocumentProxy>;destroy():Promise<void>};
