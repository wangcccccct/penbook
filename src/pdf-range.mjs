// Shared by the editor's worker and the native-canvas test; no full-PDF fallback.
export function rangedPDF(pdfjs,source,options={},budget){
 let stopped=false,rejectRange,destroyed,pending=0,waiting=0;
 const queue=[],failure=new Promise((_,reject)=>{rejectRange=reject});
 const fail=e=>{if(!stopped){rejectRange(e);void destroy().catch(()=>{})}};
 const pump=()=>{
  while(!stopped&&queue.length&&pending<(budget?2:Infinity)){
   const [begin,end]=queue.shift(),length=end-begin;pending++;
   void source.read(begin,length).then(bytes=>{if(!stopped)transport.onDataRange(begin,Uint8Array.from(bytes))}).catch(fail).finally(()=>{
    pending--;waiting-=length;pump();
   });
  }
 };
 const transport=new class extends pdfjs.PDFDataRangeTransport{
   constructor(){super(source.size,null)}
   requestDataRange(begin,end){
    if(stopped)return;const length=end-begin;
    if(budget&&(length>budget.transport||length+waiting>budget.queued||queue.length>=64)){
     fail(Error('Android PDF memory budget: too many pending ranges'));return;
    }
    waiting+=length;queue.push([begin,end]);pump();
   }
   abort(){stopped=true;queue.length=0}
 };
 const task=pdfjs.getDocument({...options,range:transport,rangeChunkSize:65536,disableAutoFetch:true,disableStream:true});
 const destroy=()=>destroyed??=(async()=>{transport.abort();await task.destroy()})();
 return {task,promise:Promise.race([task.promise,failure]),destroy};
}
