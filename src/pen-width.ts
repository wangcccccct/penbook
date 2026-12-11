// A document unit is a nominal CSS pixel (96 per inch), independent of
// monitor scale, page zoom, printer DPI, and the legacy stored pen widths.
const MM_PER_DOCUMENT_UNIT=25.4/96;
export const documentWidthToMm=(width:number)=>width*MM_PER_DOCUMENT_UNIT;
export const mmToDocumentWidth=(mm:number)=>mm/MM_PER_DOCUMENT_UNIT;
export const widthMmNumber=(width:number)=>documentWidthToMm(width).toFixed(2);
export const widthInMm=(width:number)=>widthMmNumber(width)+' mm';
