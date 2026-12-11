import {readFile,readdir} from 'node:fs/promises';
import {packWorkers} from './build-pdf-workers.mjs';

const pdfRoot='node_modules/pdfjs-dist';
const roots=['cmaps','standard_fonts','wasm'];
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
  builder.onResolve({filter:/^penbook:pdf-workers$/},()=>({path:'worker-pack',namespace:'penbook-pdf-workers'}));
  builder.onLoad({filter:/^worker-pack$/,namespace:'penbook-pdf-workers'},async()=>{
    const packed=await packWorkers();
    const literal=JSON.stringify(packed);
    return {loader:'js',contents:'const penbookPDFWorkerPack = '+literal+';\n'+
      'export function createPDFWorkerBlob(kind){const {pieces,variants}=penbookPDFWorkerPack; return new Blob(variants[kind].indices.map(i=>pieces[i]),{type:"text/javascript"});}'};
  });
}};
export async function licenseBanner(){
  const files=['LICENSE','THIRD_PARTY_NOTICES.md','node_modules/pdfjs-dist/LICENSE','node_modules/@zip.js/zip.js/LICENSE','node_modules/stream-json/LICENSE','node_modules/stream-chain/LICENSE','node_modules/@phosphor-icons/core/LICENSE','node_modules/pdf-lib/LICENSE.md','node_modules/@pdf-lib/standard-fonts/LICENSE.md','node_modules/@pdf-lib/upng/LICENSE','node_modules/perfect-freehand/LICENSE','node_modules/pako/LICENSE','node_modules/tslib/LICENSE.txt','node_modules/polygon-clipping/LICENSE.md','node_modules/robust-predicates/LICENSE','licenses/clipper-lib-BSL-1.0.txt','licenses/splaytree.txt'];
  for(const dir of roots)for(const file of await assetFiles(dir))if(file.startsWith('LICENSE'))files.push(`${pdfRoot}/${dir}/${file}`);
  const notices=await Promise.all(files.map(async file=>`--- ${file} ---\n${await readFile(file,'utf8')}`));
  return '/*!\n'+notices.join('\n\n').replace(/\*\//g,'* /')+'\n*/';
}
