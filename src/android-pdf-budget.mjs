// Explicit Android page-store budgets, shared with the pinned worker tests.
const MiB=1024*1024;
export const androidPdfMemory={cache:32*MiB,operation:16*MiB,transport:2*MiB,queued:24*MiB,decodedImagePixels:24_000_000,rasterPixels:1_600_000,canvasBytes:6*MiB};
export const androidPdfOptions={maxImageSize:androidPdfMemory.decodedImagePixels,canvasMaxAreaInBytes:androidPdfMemory.canvasBytes,stopAtErrors:true};
export function exceedsPdfBudget(e){
 const s=String(e?.message??e);
 return /PDF requests too much data in one operation|would buffer the entire large PDF|Android PDF memory budget|Image exceeded maximum allowed size/.test(s);
}
