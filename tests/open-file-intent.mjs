import assert from 'node:assert/strict';
import {build} from 'esbuild';

const result=await build({entryPoints:['src/open-file-intent.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {OpenFileIntent}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
let now=0;
const intents=new OpenFileIntent(()=>now),main={},floating={},a='A/笔记.penbook',b='B/笔记.penbook';
assert.equal(intents.consume(a,main),false,'restored/background open without ticket');
assert(intents.mark({path:a},main));
assert.equal(intents.consume('a/笔记.penbook',main),false,'exact path, no case guessing');
assert.equal(intents.consume(b,main),false,'same name in another path does not consume');
assert.equal(intents.consume(a,floating),false,'popout cannot take main window ticket');
assert.equal(intents.consume(a),false,'missing window is not a match');
assert(intents.consume(a,main));
assert.equal(intents.consume(a,main),false,'one ticket consumes once');
assert(intents.mark(b,floating));assert(intents.consume({path:b},floating));
assert(intents.mark(a,main));now+=120;assert(intents.mark(b,main));assert.equal(intents.consume(a,main),false);
intents.clear(floating);assert(intents.consume(b,main),'closing other window preserves main intent');
assert(intents.mark(a,main));intents.clear(main);assert.equal(intents.consume(a,main),false);
assert(intents.mark(a,main));now+=1501;assert.equal(intents.consume(a,main),false,'ticket expires');
assert(intents.mark(a,main));now-=1;assert.equal(intents.consume(a,main),false,'invalid/reversed clock clears ticket');
for(const path of ['', '/A/a.penbook','A/../x.penbook','A//x.penbook','A\\x.penbook','A/x.penbook\n','A/x\u0000.penbook','file:x.penbook','https://example.invalid/x.penbook','A/x.md']){
  assert.equal(intents.mark(path),false,path);
}
assert(intents.mark({path:'literal#% name.penbook'}));assert(intents.consume('literal#% name.penbook',main),'exact TFile path preserves literal percent/hash');
intents.mark(a,main);intents.clear();assert.equal(intents.consume(a,main),false);
console.log('PASS safe opening intent: no implicit opening, exact path/window, once, expiring, lifecycle cleanup');
