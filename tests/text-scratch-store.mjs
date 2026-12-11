import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'esbuild';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const {outputFiles:[source]}=await build({stdin:{contents:"export {newBook,item,parseBook} from './src/model';export {wrapTextRows,wrapText} from './src/table';export {SnapshotStore} from './src/history';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
const {newBook,item,parseBook,SnapshotStore,wrapText,wrapTextRows}=await import('data:text/javascript;base64,'+Buffer.from(source.text).toString('base64'));
const text=' A中 E\u0301  🙂  B\n\n  次行 🌈 ';
const rows=wrapTextRows(text,4,s=>Array.from(s).length);
assert.deepEqual(rows.map(r=>r.text),wrapText(text,4,s=>Array.from(s).length));
assert.ok(rows.every(r=>text.slice(r.start,r.end)===r.text),'wrapped row offsets refer to exact original UTF16 indices');
assert.equal(rows.map((r,i)=>r.text+text.slice(r.end,rows[i+1]?.start??text.length)).join(''),text);
const notebook=newBook(),p=notebook.pages[0];
const original={...item('text',70,45,260,180,'#304494'),text,font:'Georgia',fontSize:31,lineHeight:1.4,rotation:16};
p.items.push(original,{...original,id:'locked',locked:true});notebook.pages.push({...structuredClone(p),id:'other'});
const withoutOnlyHit=' A中   🙂  B\n\n  次行 🌈 ';
const history=new SnapshotStore(),before=history.capture(notebook);
p.items[0].text=withoutOnlyHit;
const saved=parseBook(JSON.stringify(notebook));
assert.deepEqual(saved.pages[0].items,[{...original,text:withoutOnlyHit},{...original,id:'locked',locked:true,text}]);
assert.equal(before.pages[0].items[0].text,text);
const dir=await mkdtemp(join(tmpdir(),'penbook-text-scratch-v2-'));
try{
  const file=join(dir,'Partial edit.penbook');await createDoc(file,{...notebook,pages:before.pages});
  const open=await openDoc(file);open.book.pages[0].items[0].text=withoutOnlyHit;await open.save(open.capture());await open.close();
  const recovered=await openDoc(file);try{
    assert.deepEqual(recovered.book.pages[0].items,saved.pages[0].items);
    assert.equal(recovered.book.pages[1].items[0].text,text);
  }finally{await recovered.close();}
}finally{await rm(dir,{recursive:true,force:true});}
console.log('PASS text scratch data: lossless wrap offsets, exact Unicode edits, immutable undo snapshot, V1/V2 and untouched page');
