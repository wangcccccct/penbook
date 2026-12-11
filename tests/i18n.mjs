import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import ts from 'typescript';
import {build} from 'esbuild';

const dictionaryFile='src/i18n-en.ts',dictionary=ts.createSourceFile(dictionaryFile,await readFile(dictionaryFile,'utf8'),ts.ScriptTarget.Latest,true);
const english=new Map();
const args=s=>Array.from(s.matchAll(/\{(\d+)\}/g),m=>Number(m[1]));
const visit=(n,fn)=>{fn(n);ts.forEachChild(n,c=>visit(c,fn));};
visit(dictionary,n=>{
  if(!ts.isPropertyAssignment(n)||!ts.isStringLiteral(n.name)||!ts.isStringLiteral(n.initializer))return;
  const k=n.name.text,v=n.initializer.text;
  assert.ok(v.trim(),k+' is blank');
  assert.ok(!english.has(k),'duplicate key '+k);
  assert.deepEqual(args(v).sort(),args(k).sort(),'placeholder parity '+k);
  english.set(k,v);
});
assert.ok(english.size>1000);
const validate=(key,where,span)=>{
  assert.ok(english.has(key),'missing English '+JSON.stringify(key)+' in '+where);
  if(span!==undefined)assert.equal((args(key).length?Math.max(...args(key))+1:0),span,'argument count '+key+' in '+where);
};
let calls=0;
for(const file of (await readdir('src',{recursive:true})).filter(x=>/\.(?:ts|mts)$/.test(x)&&!x.startsWith('i18n'))){
  const ast=ts.createSourceFile(file,await readFile('src/'+file,'utf8'),ts.ScriptTarget.Latest,true);
  const names=new Set();
  for(const stmt of ast.statements){
    if(!ts.isImportDeclaration(stmt)||!ts.isStringLiteral(stmt.moduleSpecifier)||!/(?:^|\/)i18n$/.test(stmt.moduleSpecifier.text))continue;
    const bindings=stmt.importClause?.namedBindings;
    if(bindings&&ts.isNamedImports(bindings))for(const spec of bindings.elements)if((spec.propertyName??spec.name).text==='t')names.add(spec.name.text);
  }
  visit(ast,n=>{if(!ts.isCallExpression(n)||!ts.isIdentifier(n.expression)||!names.has(n.expression.text))return;
    const key=n.arguments[0];
    if(key&&(ts.isStringLiteral(key)||ts.isNoSubstitutionTemplateLiteral(key))){validate(key.text,file,n.arguments.length-1);calls++;}
  });
  if(['shortcuts.ts','writing-toolbar.ts','lasso-options.ts','templates.ts','sticky-appearance.ts','shape-style.ts'].includes(file)){
    visit(ast,n=>{
      if(!ts.isVariableDeclaration(n)||!n.initializer||!['SHORTCUTS','WRITING_TOOLS','lassoKinds','PAPER_NAMES','STICKY_SHAPES','SHAPE_TYPE_LABELS'].includes(n.name.getText(ast)))return;
      visit(n.initializer,c=>{if(ts.isStringLiteral(c)&&/\p{Script=Han}/u.test(c.text))validate(c.text,file+' shared labels');});
    });
  }
}
assert.ok(calls>850);
const {outputFiles:[code]}=await build({stdin:{contents:"export * from './src/i18n';",resolveDir:process.cwd()},write:false,bundle:true,format:'esm',platform:'node'});
const {t,errorText,setLocaleSource}=await import('data:text/javascript;base64,'+Buffer.from(code.text).toString('base64'));
let locale='zh';
setLocaleSource(()=>locale);
assert.equal(t('新建 Penbook'),'新建 Penbook');
locale='en';
assert.equal(t('新建 Penbook'),'New Penbook');
assert.equal(t('第 {0} 页',5),'Page 5');
assert.equal(t('已复制：{0}','个人笔记/课程.penbook'),'Copied: 个人笔记/课程.penbook');
assert.equal(errorText(Error('资源校验失败：附件')),'Resource verification failed: 附件');
assert.equal(errorText(Error('Third-party failed: 中文原文')),'Third-party failed: 中文原文');
assert.equal(t('constructor'),'constructor');
locale='fr';assert.equal(t('新建 Penbook'),'New Penbook');
locale='zh-TW';assert.equal(t('新建 Penbook'),'新建 Penbook');
console.log('PASS bilingual glossary: '+english.size+' unique keys, '+calls+' literal calls, exact placeholders, fallback locale, stable labels, untranslated user paths and external errors.');
