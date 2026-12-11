import {patchWorker} from './src/storage-v2/pdf-index-worker.mjs';
import {build,context} from 'esbuild';
import {mkdir,copyFile,readFile} from 'node:fs/promises';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin,licenseBanner} from './build-support.mjs';

const pdfVersion=JSON.parse(await readFile('node_modules/pdfjs-dist/package.json','utf8')).version;
if(pdfVersion!=='6.4.299')throw Error('Audit the indexed-PDF worker for version '+pdfVersion);
patchWorker(await readFile('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs','utf8'));
const out=process.env.PENBOOK_OUT||'release/current/penbook';
await mkdir(out,{recursive:true});
const eraser=await build({entryPoints:['src/erase-worker.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022'});
const eraserSourcePlugin={name:'eraser-worker-source',setup(builder){
  builder.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'eraser',namespace:'eraser-source'}));
  builder.onLoad({filter:/.*/,namespace:'eraser-source'},()=>({contents:eraser.outputFiles[0].text,loader:'text'}));
}};
const options={entryPoints:['src/main.ts'],bundle:true,external:['obsidian','node:*','stream','string_decoder','events','buffer','fs','util'],loader:{'.svg':'text'},plugins:[pdfWorkerSourcePlugin,await pdfAssetsPlugin(),eraserSourcePlugin],format:'cjs',target:'es2022',platform:'browser',outfile:`${out}/main.js`,sourcemap:false,logLevel:'info',banner:{js:await licenseBanner()},define:{'process.env.NODE_ENV':'"production"'}};
for(const f of ['manifest.json','styles.css'])await copyFile(f,`${out}/${f}`);
if(process.argv.includes('--watch')){const ctx=await context(options);await ctx.watch()}else await build(options);
