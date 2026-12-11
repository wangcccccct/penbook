import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {pdfAssetsPlugin} from '../build-support.mjs';
import {createCanvas,Image,Path2D,DOMMatrix} from '@napi-rs/canvas';
import {PDFDocument,PDFDict,PDFName} from 'pdf-lib';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {mkdtemp,writeFile,mkdir,rm,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {migrateV1,openDoc} from '../src/storage-v2/doc.mjs';
const worker={name:'worker',setup(b){b.onResolve({filter:/pdf[.]worker[.]mjs$/},a=>({path:resolve('node_modules',a.path),namespace:'worker'}));b.onLoad({filter:/.*/,namespace:'worker'},async a=>({contents:await readFile(a.path,'utf8'),loader:'text'}));}};
const packageFile=resolve('release','sticky-test-api.mjs');
await mkdir('release',{recursive:true});
await build({stdin:{contents:"export * from './src/sticky-appearance';export * from './src/model';export * from './src/pdf';export * from './src/render';export * from './src/svg-export';export * from './src/pdf-import';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'node',packages:'external',outfile:packageFile,plugins:[await pdfAssetsPlugin(),worker]});
const canvas=(w=1,h=1)=>{const c=createCanvas(w,h);c.toBlob=callback=>callback(new Blob([c.toBuffer('image/png')]));return c;};
Object.assign(globalThis,{window:globalThis,createEl:()=>canvas(),Image,Path2D,DOMMatrix,requestAnimationFrame:f=>setTimeout(f,0)});
const dir=await mkdtemp(join(tmpdir(),'penbook-sticky-tests-'));
try{
const api=await import(pathToFileURL(packageFile).href);
const r=new api.Renderer(),pdfs=new api.PDFs(),book=api.newBook('Synthetic sticky'),p=book.pages[0];
[p.width,p.height,p.paper]=[540,220,'blank'];
const a={...api.item('sticky',20,40,130,112,'#292929'),text:'便签 🌱',backgroundColor:'#fff2a8',fontSize:20};
const round={...structuredClone(a),id:api.uid(),x:190,stickyShape:'round'};
const fold={...structuredClone(a),id:api.uid(),x:370,stickyShape:'fold',resolved:true};
p.items=[a,round,fold];
const pixel=(c,x,y)=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data);
const pixels=(c)=>[
 pixel(c,21,41),pixel(c,191,41),pixel(c,498,150),pixel(c,486,143),pixel(c,420,105)
];
const image=await pdfs.canvas(p,book,r,1,'all');
const sig=pixels(image);
assert.deepEqual(sig[0],[255,242,168,255]);assert.deepEqual(sig[1],[255,255,255,255]);assert.deepEqual(sig[2],[255,255,255,255]);
assert.ok(sig[3][0]<245&&sig[4][0]===255,'fold flap and body have distinct shading');
const svg=api.itemSvg(round,book,r,image.getContext('2d'),'sticker-fixture');
assert.ok(svg.includes(api.stickyPath('round',130,112).body)&&svg.includes('clipPath'));
const foldedSvg=api.itemSvg(fold,book,r,image.getContext('2d'),'fold-fixture');
assert.ok(foldedSvg.includes(api.stickyPath('fold',130,112).fold)&&foldedSvg.includes('🌱'));
const prior=structuredClone(a);prior.stickyShape='unknown-future';
assert.equal(api.itemSvg(a,book,r,image.getContext('2d'),'old'),api.itemSvg(prior,book,r,image.getContext('2d'),'old'));
assert.deepEqual(api.rememberStickyStyle([{shape:'fold',color:'#575757'}],'fold','#575757'),[{shape:'fold',color:'#575757'}]);
assert.deepEqual(Object.keys(api.rememberStickyStyle([],'round','#fff2a8')[0]),['shape','color']);
const bytes=await pdfs.export(book,[p],r,'all'),native=await PDFDocument.load(bytes);
const annotations=native.getPage(0).node.Annots().asArray().map(ref=>native.context.lookup(ref,PDFDict));
assert.equal(annotations.length,3);
for(const entry of annotations){assert.equal(entry.get(PDFName.of('Subtype')),PDFName.of('Text'));assert.ok(entry.get(PDFName.of('AP')));}
const source=await getDocument({data:bytes.slice(),standardFontDataUrl:resolve('node_modules/pdfjs-dist/standard_fonts')+'/'}).promise;
try{
 const page=await source.getPage(1),view=page.getViewport({scale:1}),rendered=canvas(view.width,view.height);
 await page.render({canvas:rendered,canvasContext:rendered.getContext('2d'),viewport:view}).promise;
 const checkPixels=pixels(rendered);assert.deepEqual(checkPixels,sig,'PDF.js displays shaped annotation appearance as canvas at interior/corner probes');
 const reopenedBook=api.newBook(),reopened=await api.importPdfPages(source,'synthetic','synthetic.pdf',reopenedBook);
 assert.deepEqual(reopened[0].items.map(o=>o.stickyShape),[undefined,'round','fold']);
 assert.ok(reopened[0].items[2].resolved&&reopened[0].items[2].text==='便签 🌱');
}finally{await source.loadingTask.destroy();await pdfs.clear();}
const raw=JSON.stringify(book),v1=join(dir,'old.penbook'),v2=join(dir,'new.penbook');
assert.equal(api.parseBook(raw).pages[0].items[0].stickyShape,undefined);
await writeFile(v1,raw);await migrateV1(v1,v2);
let store=await openDoc(v2);store.book.pages[0].items[1].text+=' 可编辑';await store.save(store.capture());await store.close();
store=await openDoc(v2);try{const items=store.book.pages[0].items;assert.equal(items[1].stickyShape,'round');assert.equal(items[1].text,'便签 🌱 可编辑');assert.equal(items[2].resolved,true);}finally{await store.close();}
console.log('PASS old square fallback; rounded/folded Canvas/PNG + SVG path, PDF.js pixels/AP + editable PDF import, V1/V2 and Unicode round trips.');
}finally{await rm(packageFile,{force:true});await rm(dir,{recursive:true,force:true});}
