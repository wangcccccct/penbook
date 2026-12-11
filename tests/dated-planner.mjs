import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createCanvas} from '@napi-rs/canvas';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {PDFDocument,PDFDict,PDFName} from 'pdf-lib';
import {openDoc,migrateV1} from '../src/storage-v2/doc.mjs';
const b=await build({stdin:{contents:"export * from './src/dated-planner';export * from './src/model';export * from './src/page-crop';export * from './src/pdf-annotations';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const draft={title:'计划',startMonth:'2023-12',endMonth:'2024-02',weekStart:0,includeWeeks:true,locale:'zh-CN'};
const plan=api.plannerOutline(draft);
assert.deepEqual(plan.months.map(m=>m.end-m.first+1),[31,31,29]);
assert.equal(api.isPlannerLeapYear(1900),false);assert.equal(api.isPlannerLeapYear(2000),true);
assert.equal(api.plannerOutline({...draft,weekStart:1}).weeks[0],plan.weeks[0]+1);
for(const range of [{startMonth:'2024-13'}, {startMonth:'2026-11'}, {startMonth:'2024-2'}, {startMonth:'1899-01'}, {endMonth:'2060-12'}])assert.throws(()=>api.plannerOutline({...draft,...range}));
assert.throws(()=>api.plannerOutline({...draft,endMonth:'2028-12'}),/最多/);
const pages=(opts)=>api.makePlanner(opts).pages;
const book=api.makePlanner(draft),m=book.pages.filter(p=>p.datedPlanner.kind==='month');
const week=book.pages.find(p=>p.datedPlanner.kind==='week'&&p.pdfLinks?.length===2);
assert.ok(week,'cross-month/week present');
const links=p=>(p.pdfLinks??[]).map(l=>l.page);
assert.ok(book.pages.some(p=>p.datedPlanner.kind==='week'&&links(p).includes(m[0].id)&&links(p).includes(m[1].id)),'week across New Year');
for(const row of m){
 assert.ok(row.pdfLinks.length<=8);
 for(const weekPage of book.pages.filter(p=>links(row).includes(p.id)&&p.datedPlanner.kind==='week'))assert.ok(links(weekPage).includes(row.id));
}
assert.deepEqual(Object.keys(book.resources),[]);
assert.equal(new Set(book.pages.map(p=>p.id)).size,book.pages.length);
assert.equal(book.pages.length,plan.total);
const only=pages({...draft,includeWeeks:false});assert.equal(only.length,3);assert.ok(only.every(p=>p.datedPlanner.kind==='month'));
function values(p){
 const canvas=createCanvas(p.width,p.height),ctx=canvas.getContext('2d'),col=[];
 const old=ctx.fillText.bind(ctx);ctx.fillText=(txt,...rest)=>{col.push([txt,...rest]);old(txt,...rest);};
 assert.equal(api.drawDatedPlanner(ctx,p),true);
 return col;
}
const labels=values(m[2]);assert.ok(labels.some(([s])=>s==='29'));assert.ok(!labels.some(([s])=>s==='30'));
assert.ok(values(pages({...draft,includeWeeks:false,locale:'zh-TW'})[0]).length);
const oldTz=process.env.TZ;process.env.TZ='America/Los_Angeles';const west=values(m[2]);process.env.TZ='Asia/Shanghai';const east=values(m[2]);assert.deepEqual(west,east);if(oldTz===undefined)delete process.env.TZ;else process.env.TZ=oldTz;
const rotated=structuredClone(m[2]);const first=rotated.pdfLinks[0],before={...first};api.rotateCrop(rotated);[rotated.width,rotated.height]=[rotated.height,rotated.width];rotated.backgroundRotation=90;
assert.equal(first.x,m[2].height-before.y-before.h);
assert.ok(values(rotated).some(([s,x,y])=>s===first.label&&x===first.x+first.w/2&&y===first.y+first.h/2));
const exported=await PDFDocument.create(),mp=exported.addPage([m[0].width,m[0].height]),wp=exported.addPage([week.width,week.height]);
const nearby=book.pages.find(p=>links(p).includes(week.id));
assert.ok(nearby);
api.writePdfNavigation(exported,[{page:nearby,target:mp},{page:week,target:wp}]);
const out=await PDFDocument.load(await exported.save());
const a=out.getPage(0).node.Annots().asArray().map(ref=>out.context.lookup(ref,PDFDict));
assert.equal(a.length,1);assert.equal(a[0].get(PDFName.of('Dest')).asArray()[0].toString(),out.getPage(1).ref.toString());

const dir=await mkdtemp(join(tmpdir(),'penbook-dated-plan-'));
try{
 const file=join(dir,'planner-v1.penbook'),v2=join(dir,'planner-v2.penbook');
 assert.ok(api.parseBook(JSON.stringify(book)).pages[0].datedPlanner);
 await writeFile(file,JSON.stringify(book));await migrateV1(file,v2);
 let store=await openDoc(v2);
 const page=store.book.pages.find(p=>p.id===week.id),ink=api.stroke([[100,100,.5],[145,116,.6]],'#333333',2,'pen');
 page.items.push(ink);await store.save(store.capture());await store.close();
 store=await openDoc(v2);try{const reopened=store.book.pages.find(p=>p.id===week.id);assert.deepEqual(reopened.items,[ink]);assert.deepEqual(reopened.datedPlanner,week.datedPlanner);assert.deepEqual(reopened.pdfLinks,week.pdfLinks);}finally{await store.close();}
}finally{await rm(dir,{recursive:true,force:true});}
console.log('PASS civil month/date caps, 1900/2000/leap February, Sunday/Monday, locale+timezone, cross-year month links, rotated positions, PDF subset links, V1/V2 writable reopening.');
