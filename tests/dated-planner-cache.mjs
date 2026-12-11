import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {createCanvas,Image,Path2D,DOMMatrix} from '@napi-rs/canvas';
import {pdfAssetsPlugin} from '../build-support.mjs';
const deps={name:'worker',setup(b){b.onResolve({filter:/pdf\.worker\.mjs$/},a=>({path:resolve('node_modules',a.path),namespace:'worker'}));b.onLoad({filter:/.*/,namespace:'worker'},async a=>({contents:await readFile(a.path,'utf8'),loader:'text'}));}};
const built=await build({stdin:{contents:"export {PDFs} from './src/pdf';export {Renderer} from './src/render';export {makePlanner} from './src/dated-planner';",resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',packages:'external',plugins:[await pdfAssetsPlugin(),deps]});
// External imports can resolve only from a normal project file URL. Own test package lives in temp copy.
const tmp=resolve('release','test-dated-cache.mjs');
const {mkdir,writeFile,rm}=await import('node:fs/promises');
await mkdir('release',{recursive:true});await writeFile(tmp,built.outputFiles[0].text);
try{
 Object.assign(globalThis,{window:globalThis,createEl:()=>createCanvas(1,1),Image,Path2D,DOMMatrix});
 const {PDFs,Renderer,makePlanner}=await import(new URL('file://'+tmp).href);
 const pdfs=new PDFs(),renderer=new Renderer();
 const book=makePlanner({title:'Cache',startMonth:'2024-01',endMonth:'2024-02',weekStart:1,includeWeeks:true,locale:'en-US'});
 const months=book.pages.filter(p=>p.datedPlanner.kind==='month'),weeks=book.pages.filter(p=>p.datedPlanner.kind==='week');
 let calls=0;
 const draw=renderer.paper.bind(renderer);renderer.paper=(ctx,p)=>{calls++;return draw(ctx,p);};
 const render=async p=>{const canvas=createCanvas(250,350);await pdfs.background(canvas,p,book,renderer,0.3);return canvas.toBuffer('image/png');};
 const first=await render(months[0]),second=await render(months[1]);assert.notDeepEqual(first,second);
 assert.deepEqual(await render(months[0]),first);assert.equal(calls,2);
 const w0=await render(weeks[0]),w1=await render(weeks[1]);assert.notDeepEqual(w0,w1);assert.equal(calls,4);
 const changed=structuredClone(months[0]);changed.pdfLinks[0].x+=40;changed.pdfLinks[0].label='Moved';
 const updated=await render(changed);assert.notDeepEqual(updated,first);assert.equal(calls,5);
 assert.deepEqual(await render(changed),updated);assert.equal(calls,5);
 const nonPlanner=structuredClone(months[0]);delete nonPlanner.datedPlanner;
 await render(nonPlanner);nonPlanner.pdfLinks[0].label='Ignored';await render(nonPlanner);assert.equal(calls,6);
 await pdfs.clear();
 console.log('PASS one PDFs instance keeps month/week/date/changed-link paper backgrounds distinct; ordinary-page nav does not inflate cache key.');
}finally{await rm(tmp,{force:true});}
