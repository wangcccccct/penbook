import {readFile,readdir} from 'node:fs/promises';
import {sparseWorker} from './src/storage-v2/pdf-sparse-worker.mjs';

const pdfRoot='node_modules/pdfjs-dist';
const roots=['cmaps','standard_fonts','wasm'];
const fallbackFiles=['jbig2_nowasm_fallback.js','openjpeg_nowasm_fallback.js'];
const assetFiles=async dir=>(await readdir(`${pdfRoot}/${dir}`)).sort();
const chunked=s=>'[\n'+(s.match(/[\s\S]{1,4096}/g)??[]).map(piece=>JSON.stringify(piece)).join(',\n')+'\n].join("")';
export async function pdfAssetsPlugin(){
  const props=[];
  for(const dir of roots){
    for(const file of await assetFiles(dir)){
      if(dir==='cmaps'&&!file.endsWith('.bcmap')||dir==='standard_fonts'&&!/\.(?:ttf|pfb)$/i.test(file)||dir==='wasm'&&!file.endsWith('.wasm'))continue;
      const encoded=(await readFile(`${pdfRoot}/${dir}/${file}`)).toString('base64');
      props.push(JSON.stringify(dir+'/'+file)+':'+chunked(encoded));
    }
  }
  return {name:'embedded-pdf-assets',setup(builder){
    builder.onResolve({filter:/^penbook:pdf-assets$/},()=>({path:'assets',namespace:'penbook-pdf'}));
    builder.onLoad({filter:/.*/,namespace:'penbook-pdf'},()=>({loader:'js',contents:'export default Object.freeze({\n'+props.join(',\n')+'\n});'}));
  }};
}
export const pdfWorkerSourcePlugin={name:'pdf-worker-source',setup(builder){
  builder.onLoad({filter:/[/\\]pdf\.worker\.mjs$/},async({path})=>{
    const raw=await readFile(path,'utf8');
    const needle='${WasmImage.#wasmUrl}${this._noWasmFilename}';
    if(raw.split(needle).length!==2)throw Error('PDF.js software decoder fallback signature changed');
    // Keep the exact bundled decoder sources available inside the PDF worker
    // when evaluating a WASM decoder is unavailable. No external lookup.
    const fallback=Object.fromEntries(await Promise.all(fallbackFiles.map(async file=>[file,await readFile(`${pdfRoot}/wasm/${file}`,'utf8')])));
    const prelude='const localDecoderFiles = '+JSON.stringify(fallback)+';\n'+
      'const localDecoderUrls = new Map();\n'+
      'function localDecoderUrl(name) { if (!Object.hasOwn(localDecoderFiles, name)) throw Error("Missing packaged decoder"); const found = localDecoderUrls.get(name); if (found) return found; const url = URL.createObjectURL(new Blob([localDecoderFiles[name]], {type:"text/javascript"})); localDecoderUrls.set(name, url); return url; }\n';
    return {loader:'js',contents:'export default '+chunked(prelude+sparseWorker(raw).replace('`'+needle+'`','localDecoderUrl(this._noWasmFilename)'))+';'};
  });
}};
export async function licenseBanner(){
  const files=['LICENSE','THIRD_PARTY_NOTICES.md','node_modules/pdfjs-dist/LICENSE','node_modules/@zip.js/zip.js/LICENSE','node_modules/stream-json/LICENSE','node_modules/stream-chain/LICENSE','node_modules/@phosphor-icons/core/LICENSE','node_modules/pdf-lib/LICENSE.md','node_modules/@pdf-lib/standard-fonts/LICENSE.md','node_modules/@pdf-lib/upng/LICENSE','node_modules/perfect-freehand/LICENSE','node_modules/pako/LICENSE','node_modules/tslib/LICENSE.txt','node_modules/polygon-clipping/LICENSE.md','node_modules/robust-predicates/LICENSE','licenses/clipper-lib-BSL-1.0.txt','licenses/splaytree.txt'];
  for(const dir of roots)for(const file of await assetFiles(dir))if(file.startsWith('LICENSE'))files.push(`${pdfRoot}/${dir}/${file}`);
  const notices=await Promise.all(files.map(async file=>`--- ${file} ---\n${await readFile(file,'utf8')}`));
  return '/*!\n'+notices.join('\n\n').replace(/\*\//g,'* /')+'\n*/';
}
