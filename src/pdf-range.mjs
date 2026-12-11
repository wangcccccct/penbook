// Shared by the editor's worker and the native-canvas test; no full-PDF fallback.
export function rangedPDF(pdfjs,source,options={}){
 let stopped=false,rejectRange,destroyed;
 const failure=new Promise((_,reject)=>{rejectRange=reject});
 const transport=new class extends pdfjs.PDFDataRangeTransport{
   constructor(){super(source.size,null)}
   requestDataRange(begin,end){void source.read(begin,end-begin).then(bytes=>{if(!stopped)this.onDataRange(begin,Uint8Array.from(bytes))}).catch(e=>{if(!stopped){rejectRange(e);void destroy().catch(()=>{})}})}
   abort(){stopped=true}
 };
 const task=pdfjs.getDocument({...options,range:transport,rangeChunkSize:65536,disableAutoFetch:true,disableStream:true});
 const destroy=()=>destroyed??=(async()=>{transport.abort();await task.destroy()})();
 return {task,promise:Promise.race([task.promise,failure]),destroy}
}
