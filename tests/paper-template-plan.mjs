import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundled=await build({entryPoints:['src/paper-template-plan.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {paperOnlyTemplate}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const source={id:'private',paper:'grid',color:'#223344',spacing:24,width:640,height:480,locked:true,title:'private title',tags:['secret'],pdfText:'secret text',ocr:'secret',background:{resource:'private-pdf'},pdfLinks:[{x:1}],pdfBookmarks:[{title:'private',level:0}],get items(){throw Error('paper must not read private ink');}};
const blank=paperOnlyTemplate(source,'Reusable paper');assert.equal(blank.title,'Reusable paper');assert.deepEqual(blank.resources,{});
assert.deepEqual(Object.keys(blank.pages[0]).sort(),['id','title','width','height','paper','color','spacing','items','bookmark','tags','ocr','pdfText'].sort());assert.equal(blank.pages[0].id===source.id,false);assert.equal(blank.pages[0].paper,'grid');assert.equal(blank.pages[0].width,640);
assert.throws(()=>paperOnlyTemplate(source,'  '),/名称/);
console.log('PASS layout-only template keeps dimensions/styles, does not read annotations, and cannot carry source PDF or private content.');
