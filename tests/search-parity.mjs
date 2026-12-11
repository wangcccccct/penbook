import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { build } from 'esbuild';
import * as storage from '../src/storage-v2/doc.mjs';

const compiled=await build({
  stdin:{contents:`
    export * from './src/search';
    export { installHooks } from './src/storage-v2/hooks';
    export { newBook, newPage, item, parseBook } from './src/model';
    export { SnapshotStore } from './src/history';
  `,resolveDir:process.cwd()},
  bundle:true,platform:'node',format:'esm',write:false,
});
const {indexNotebook,indexPage,matchPage,matchNotebook,normalizeQuery,findHitObject,installHooks,newBook,newPage,item,parseBook,SnapshotStore}=
  await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
installHooks(storage);

const dir=await mkdtemp(join(tmpdir(),'penbook-noteshelf-search-'));
try{
  const source=newBook('物理教材');
  source.tags=['课堂'];
  source.pages=Array.from({length:2000},()=>newPage());
  const p=source.pages[1999];
  p.title='引理';
  p.tags=['向量'];
  p.pdfText='nested   PDF   text';
  p.ocr='扫描教材';
  const target=item('text',43,558,121,70,'#034d42');
  target.text='规范量　ＣＡＦＥ́'; // Unicode full-width + combining accent.
  p.items=[{...target,id:'other-note',text:'附注'},target];
  source.pages[477].items.push({...target,id:'more-hits'});
  const legacy=parseBook(JSON.stringify(source));
  const expected=indexNotebook(legacy,'课堂一');
  await storage.createDoc(join(dir,'fixture.penbook'),source);
  const doc=await storage.openDoc(join(dir,'fixture.penbook'));
  try{
    assert.ok(doc.book.pages.every(storage.pendingPage));
    const indexStart=performance.now();
    const index=indexNotebook(doc.book,'课堂一');
    assert.deepEqual(index,expected);
    assert.ok(doc.book.pages.every(storage.pendingPage),'metadata indexing cannot materialize any page');
    const searchStart=performance.now();
    const query=normalizeQuery('Ｃａｆé');
    const results=[...matchNotebook(index,query)];
    const searchMs=performance.now()-searchStart;
    assert.deepEqual(results,[
      {kind:'item',pageId:source.pages[477].id,index:477},
      {kind:'item',pageId:p.id,index:1999},
    ]);
    const hitPage=doc.book.pages[results[1].index];
    const snapshots=new SnapshotStore();
    const before=snapshots.capture(doc.book);
    assert.ok(doc.book.pages.every(storage.pendingPage),'history must not load unvisited pages');
    const hit=findHitObject(hitPage,query);
    assert.equal(hit.id,target.id);
    assert.equal(hit.y,558);
    assert.equal(doc.book.pages.filter(x=>!storage.pendingPage(x)).length,1,'opening the hit may materialize only that page');
    assert.deepEqual(indexPage(hitPage,1999),index.pages[1999]);
    for(const [input,kind] of [['向量','page'],['引理','page'],['2000','page'],['PDF TEXT','pdf'],['教材','ocr'],['规范量','item']]){
      const q=normalizeQuery(input);
      assert.equal(matchPage(index.pages[1999],q)?.kind,kind);
      assert.equal(matchPage(indexPage(hitPage,1999),q)?.kind,kind);
    }
    assert.deepEqual([...matchNotebook(index,normalizeQuery('课堂一'))],[{kind:'book'}]);
    assert.equal(normalizeQuery('   A\t B \n C'),'a b c');
    assert.equal([...matchNotebook(index,normalizeQuery('empty match'))].length,0);
    Object.assign(doc.book,structuredClone(before));
    doc.book.pages.forEach(page=>doc.restore(page));
    assert.ok(doc.book.pages.every(storage.pendingPage),'restoring a snapshot leaves its pages lazy');
    assert.deepEqual(indexNotebook(doc.book,'课堂一'),expected,'restoring the history must not erase search terms');
    assert.ok(doc.book.pages.every(storage.pendingPage),'undo search keeps pages lazy');
    await doc.save(doc.capture());
    const reopened=await storage.openDoc(join(dir,'fixture.penbook'));
    try{assert.deepEqual(indexNotebook(reopened.book,'课堂一'),expected,'undo/save/reopen keeps the same search terms');}
    finally{await reopened.close();}
    console.log(`PASS: 2,000 pages, V1/V2 equality, Unicode, title/tag/PDF/OCR/object, multiple pages, lazy page access, history and reload; cold metadata indexing ${(searchStart-indexStart).toFixed(1)} ms, query ${searchMs.toFixed(2)} ms.`);
  }finally{await doc.close();}
}finally{
  await rm(dir,{recursive:true,force:true});
}
