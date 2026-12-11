// The pinned pdf.js network/range reader reserves a contiguous typed array
// for the whole source before reading even one byte. Large documents need an
// actual sparse backing store in Electron, where a >2 GiB ArrayBuffer fails.
function sparseBytes(length,chunkSize,loaded,cacheBytes,maxRange){
  // Eviction's shared loaded Set makes PDF.js request missing chunks again.
  // Return independent ranges: image worker transfers must not detach a cache block.
  const slots=Math.max(1,Math.floor(cacheBytes/chunkSize));
  let active=-1;
  function keep(pages,chunk,page){
    pages.delete(chunk);pages.set(chunk,page);active=chunk;
    while(pages.size>slots){
      const stale=pages.keys().next().value;
      pages.delete(stale);loaded.delete(stale);
    }
  }
  return new class {
    pages = new Map();
    length = length;
    byteLength = length;
    set(data,offset){
      if(offset<0||offset+data.length>length)throw new RangeError('Invalid PDF range');
      while(data.length){
        const chunk=Math.floor(offset/chunkSize),index=offset-chunk*chunkSize;
        let page=this.pages.get(chunk);
        if(!page)page=new Uint8Array(Math.min(chunkSize,length-chunk*chunkSize));
        keep(this.pages,chunk,page);
        const size=Math.min(page.length-index,data.length);
        page.set(data.subarray(0,size),index);
        offset+=size;data=data.subarray(size);
      }
    }
    at(offset){
      const chunk=Math.floor(offset/chunkSize),page=this.pages.get(chunk);
      if(!page)throw new MissingDataException(offset,offset+1);
      if(active!==chunk)keep(this.pages,chunk,page);
      return page[offset%chunkSize];
    }
    subarray(begin,end){
      if(end<=begin)return new Uint8Array(0);
      if(!Number.isSafeInteger(begin)||!Number.isSafeInteger(end)||begin<0||end>length)throw new RangeError('Invalid PDF byte range');
      if(end-begin>maxRange)throw new RangeError('PDF requests too much data in one operation (limit '+maxRange/1024/1024+' MiB)');
      const bytes=new Uint8Array(end-begin);
      for(let offset=begin;offset<end;){
        const chunk=Math.floor(offset/chunkSize),page=this.pages.get(chunk);
        if(!page)throw new MissingDataException(offset,end);
        if(active!==chunk)keep(this.pages,chunk,page);
        const index=offset-chunk*chunkSize,size=Math.min(page.length-index,end-offset);
        bytes.set(page.subarray(index,index+size),offset-begin);offset+=size;
      }
      return bytes;
    }
  }();
}

export function sparseWorker(source,threshold=2*1024*1024*1024,cacheBytes=128*1024*1024,maxRange=64*1024*1024){
  if(!Number.isSafeInteger(threshold)||threshold<0||!Number.isSafeInteger(cacheBytes)||cacheBytes<65536||!Number.isSafeInteger(maxRange)||maxRange<65536)throw new RangeError('Invalid sparse PDF limits');
  const replace=(text,needle,alternative,n=1)=>{
    if(text.split(needle).length!==n+1)throw new Error('PDF.js sparse worker signature changed: '+needle);
    return text.replaceAll(needle,alternative);
  };
  const start=source.indexOf('class ChunkedStream extends Stream {'),end=source.indexOf('class ChunkedStreamManager {',start);
  if(start<0||end<=start)throw new Error('PDF.js sparse worker class moved');
  let chunked=source.slice(start,end);
  chunked=replace(chunked,'super(new Uint8Array(length), 0, length, null);',`super(new Uint8Array(length>=${threshold}?0:length), 0, length, null);
    if(length>=${threshold})this.bytes=(${sparseBytes.toString()})(length,chunkSize,this._loadedChunks,${cacheBytes},${maxRange});`);
  chunked=replace(chunked,'return this.bytes[this.pos++];','const byte=this.bytes instanceof Uint8Array?this.bytes[pos]:this.bytes.at(pos);this.pos=pos+1;return byte;');
  chunked=replace(chunked,'    this.pos = endPos;\n    return this.bytes.subarray(pos, endPos);','    const value=this.bytes.subarray(pos,endPos);this.pos=endPos;return value;');
  chunked=replace(chunked,'if (begin >= end || end <= this.progressiveDataLength) {','if (begin >= end || (this.bytes instanceof Uint8Array && end <= this.progressiveDataLength)) {');
  chunked=replace(chunked,'  getBaseStreams() {',`  clone() {
    if(this.bytes instanceof Uint8Array)return super.clone();
    const copy=Object.create(this);
    copy.pos=copy.start=this.start;
    copy.end=this.end;
    copy.dict=this.dict?.clone();
    return copy;
  }
  getBaseStreams() {`);
  source=source.slice(0,start)+chunked+source.slice(end);
  source=replace(source,'    const endChunk = this.getEndChunk(end);\n    const chunks = [];',`    const endChunk = this.getEndChunk(end);
    if (!(this.stream.bytes instanceof Uint8Array) && (endChunk-beginChunk)*this.chunkSize>${maxRange})return Promise.reject(new Error("PDF requests too much data in one operation"));
    const chunks = [];`);
  source=replace(source,'  requestRanges(ranges = []) {\n    const chunksToRequest = [];',`  requestRanges(ranges = []) {
    if (!(this.stream.bytes instanceof Uint8Array)) {
      const wanted=new Set(), max=Math.floor(${maxRange}/this.chunkSize);
      for(const range of ranges){
        const first=this.getBeginChunk(range.begin),end=this.getEndChunk(Math.min(range.end,this.length));
        if(end-first>max)return Promise.reject(new Error("PDF requests too much data in one operation"));
        for(let i=first;i<end;i++){
          wanted.add(i);
          if(wanted.size>max)return Promise.reject(new Error("PDF requests too much data in one operation"));
        }
      }
      return this._requestChunks([...wanted].sort((a,b)=>a-b));
    }
    const chunksToRequest = [];`);
  source=replace(source,'    if (chunksNeeded.size === 0) {\n      return Promise.resolve();',`    if (!(this.stream.bytes instanceof Uint8Array) && chunksNeeded.size*this.chunkSize>${maxRange})return Promise.reject(new Error("PDF requests too much data in one operation"));
    if (chunksNeeded.size === 0) {
      return Promise.resolve();`);
  source=replace(source,'if (prevChunk >= 0 && prevChunk + 1 !== chunk) {','if (prevChunk >= 0 && (prevChunk + 1 !== chunk || (!(this.stream.bytes instanceof Uint8Array) && (chunk-beginChunk)*this.chunkSize>=2*1024*1024))) {');
  source=replace(source,'requestAllChunks(noFetch = false) {\n    if (!noFetch) {','requestAllChunks(noFetch = false) {\n    if (!noFetch && !(this.stream.bytes instanceof Uint8Array))return Promise.reject(new Error("This operation would buffer the entire large PDF"));\n    if (!noFetch) {');
  source=replace(source,'      this._promisesByRequest.delete(requestId);\n      capability.resolve();','      this._promisesByRequest.delete(requestId);\n      this.#chunksNeededByRequest.delete(requestId);\n      capability.resolve();');
  source=replace(source,'new Uint8Array(stream.bytes.buffer, stream.start, stream.end - stream.start)','stream.bytes instanceof Uint8Array?new Uint8Array(stream.bytes.buffer, stream.start, stream.end - stream.start):stream.getByteRange(stream.start,stream.end)');
  source=replace(source,'offset = offset << 8 | offsetByte;',`offset = offset * 256 + offsetByte;
          if (!Number.isSafeInteger(offset)) throw new FormatError("Invalid XRef offset");`);
  return source;
}
