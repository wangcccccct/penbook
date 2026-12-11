import assert from 'node:assert/strict';
import {build} from 'esbuild';
const {outputFiles:[bundle]}=await build({
  stdin:{contents:"export * from './src/ink-presets'; export { DEFAULT_INK, newBook, stroke } from './src/model';",resolveDir:process.cwd()},
  bundle:true,write:false,format:'esm',platform:'node',
});
const {INK_PRESET_LIMIT,QUICK_INK_PRESET_LIMIT,DEFAULT_INK,copyInkProfile,readInkPresets,editInkPresets,draftFromInkPreset,quickInkPresets,inkPresetNameKey,newBook,stroke}
  =await import('data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'));
const draft={pen:'fountain',color:'#C64',width:.5,ink:{...DEFAULT_INK,style:'dashed',sensitivity:29.5,flatness:12,stability:70,autoShape:false,straight:true}};
const book=newBook('Old handwritten fixture','blank');
const old=stroke([[20,28,.42],[44,72,.71]],'#123456',2,'highlighter');
old.ink={...DEFAULT_INK,flatness:15};book.pages[0].items.push(old);
const bookBefore=JSON.stringify(book),settingsDefaults={...DEFAULT_INK},defaultsBefore=JSON.stringify(settingsDefaults);

assert.deepEqual(readInkPresets(undefined),[]);
assert.deepEqual(readInkPresets({foo:1}),[]);
assert.equal(inkPresetNameKey('Ａcafé'),inkPresetNameKey('ACAFE\u0301'));
assert.equal(inkPresetNameKey('Straße'),inkPresetNameKey('STRASSE'));
assert.equal(inkPresetNameKey('ΟΣ'),inkPresetNameKey('οσ'));
assert.notEqual(inkPresetNameKey('Cafe'),inkPresetNameKey('Café'));
const created=editInkPresets([],{type:'create',id:'one',name:'  Ａcafe\u0301  日记 ',draft});
assert.ok(created.ok);
assert.equal(created.presets[0].name,'Ａcafé 日记');
assert.equal(created.presets[0].color,'#cc6644');
assert.equal(created.presets[0].width,.5);
assert.equal(created.presets[0].ink.autoShape,false);
assert.equal(created.presets[0].ink.style,'dashed');
assert.equal(created.presets[0].ink.sensitivity,29.5);
assert.equal(created.presets[0].ink.flatness,12);
assert.equal(created.presets[0].ink.stability,70);
assert.equal(created.presets[0].ink.straight,true);
assert.deepEqual(editInkPresets(created.presets,{type:'create',id:'two',name:'acafé　日记',draft}),{ok:false,error:'duplicate-name'});
assert.deepEqual(editInkPresets(created.presets,{type:'create',id:'one',name:'另存',draft}),{ok:false,error:'invalid-id'});
assert.deepEqual(editInkPresets(created.presets,{type:'create',id:'two',name:'a'.repeat(41),draft}),{ok:false,error:'invalid-name'});
assert.deepEqual(editInkPresets(created.presets,{type:'create',id:'two',name:'不\u202e接受',draft}),{ok:false,error:'invalid-name'});
assert.deepEqual(editInkPresets(created.presets,{type:'create',id:'two',name:'',draft}),{ok:false,error:'invalid-name'});
assert.deepEqual(editInkPresets(created.presets,{type:'create',id:'two',name:'另存',draft:{...draft,color:'url(example)'}}),{ok:false,error:'invalid-ink'});
draft.ink.autoShape=true;
created.preset.ink.style='dotted';
const activated=draftFromInkPreset(created.presets[0]);
activated.ink.flatness=0;
assert.equal(created.presets[0].ink.style,'dashed');
assert.equal(created.presets[0].ink.autoShape,false);
assert.equal(created.presets[0].ink.flatness,12);
assert.equal(JSON.stringify(book),bookBefore);
assert.equal(JSON.stringify(settingsDefaults),defaultsBefore);
assert.deepEqual(readInkPresets(JSON.parse(JSON.stringify(created.presets))),created.presets);
const restored=readInkPresets([null,42,{...created.presets[0],id:'unsafe!'},{...created.presets[0],id:'bad-color',color:'bogus'},created.presets[0],
  {...created.presets[0],id:'dupe-b',name:'Acafé 日记'},{...created.presets[0],id:'two',name:'寒潮',ink:{style:'invalid',stability:Infinity,sensitivity:1000,straight:false}}]);
assert.deepEqual(restored.map(p=>p.id),['one','two']);
assert.deepEqual(restored[1].ink,{...DEFAULT_INK,sensitivity:100});
assert.equal(copyInkProfile({autoShape:false,reduceLatency:false}).reduceLatency,false);
const renamed=editInkPresets(restored,{type:'replace',id:'one',name:'ＡCAFÉ 日记',draft:activated});
assert.ok(renamed.ok);
assert.deepEqual(renamed.presets.map(p=>p.id),['one','two']);
assert.equal(renamed.presets[0].ink.flatness,0);
assert.equal(restored[0].ink.flatness,12);
assert.deepEqual(editInkPresets(renamed.presets,{type:'replace',id:'one',name:'寒潮',draft}),{ok:false,error:'duplicate-name'});
assert.deepEqual(editInkPresets(renamed.presets,{type:'replace',id:'gone',name:'Not written',draft}),{ok:false,error:'missing-id'});
const deleted=editInkPresets(renamed.presets,{type:'delete',id:'one'});
assert.ok(deleted.ok);
assert.deepEqual(deleted.presets.map(p=>p.id),['two']);
assert.deepEqual(editInkPresets(deleted.presets,{type:'reset'}),{ok:true,presets:[]});
assert.deepEqual(editInkPresets(deleted.presets,{type:'delete',id:'missing'}),{ok:false,error:'missing-id'});
const full=readInkPresets(Array.from({length:INK_PRESET_LIMIT+10},(_,i)=>({id:'id-'+i,name:'批注 '+i,...draft})));
assert.equal(full.length,INK_PRESET_LIMIT);
assert.deepEqual(quickInkPresets(full).visible.map(p=>p.id),Array.from({length:QUICK_INK_PRESET_LIMIT},(_,i)=>'id-'+i));
assert.equal(quickInkPresets(full).more,INK_PRESET_LIMIT-QUICK_INK_PRESET_LIMIT);
assert.deepEqual(editInkPresets(full,{type:'create',id:'overflow',name:'不可添加',draft}),{ok:false,error:'limit'});
assert.equal(editInkPresets(full,{type:'replace',id:'id-1',name:'仍可改名',draft}).ok,true);
console.log('PASS: isolated pen presets; Unicode duplicate names, corrupt/default settings, exact profile/hairline, explicit save/overwrite/delete/reset, cap, serialization and no old-note/global-default mutations.');

const nibSets=readInkPresets([
  {id:'legacy-nib',name:'旧荧光',pen:'highlighter',color:'#eecc20',width:4,ink:{style:'dashed'}},
  {id:'new-round',name:'圆头',pen:'highlighter',color:'#eecc20',width:5,ink:{nib:'round',style:'dotted'}},
  {id:'new-flat',name:'平头',pen:'highlighter',color:'#eecc20',width:6,ink:{nib:'flat',style:'dashed'}},
  {id:'new-gel',name:'啫喱',pen:'ballpoint',color:'#332211',width:3,ink:{nib:'gel',style:'dashed'}},
  {id:'bad-pair',name:'无效的平头铅笔',pen:'pencil',color:'#445566',width:3,ink:{nib:'flat',style:'dashed'}},
]);
assert.deepEqual(nibSets.map(p=>[p.ink.nib,p.ink.style]),[[undefined,'dashed'],['round','dotted'],['flat','solid'],['gel','solid'],[undefined,'dashed']]);
const savedNib=editInkPresets([],{type:'create',id:'nib',name:'平头收藏',draft:draftFromInkPreset(nibSets[2])});
assert.ok(savedNib.ok);assert.equal(savedNib.presets[0].ink.nib,'flat');assert.equal(savedNib.preset.ink.nib,'flat');
console.log('PASS: favorite nib compatibility, solid-only flat/Gel and exact legacy dashed/dotted settings.');
