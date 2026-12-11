// Audit the actual standalone plugin asset, without starting Obsidian.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import ts from 'typescript';
import {prepareWorkers,workerKinds,workerVersion} from '../build-pdf-workers.mjs';

function dataFrom(node){
 if(ts.isStringLiteralLike(node))return node.text;
 if(ts.isNumericLiteral(node))return Number(node.text);
 if(ts.isParenthesizedExpression(node))return dataFrom(node.expression);
 if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken){const a=dataFrom(node.left),b=dataFrom(node.right);assert.ok(typeof a==='string'&&typeof b==='string');return a+b;}
 if(ts.isArrayLiteralExpression(node))return node.elements.map(dataFrom);
 if(ts.isObjectLiteralExpression(node)){
  const record=Object.create(null);
  for(const part of node.properties){
   assert.ok(ts.isPropertyAssignment(part)&&(ts.isStringLiteral(part.name)||ts.isIdentifier(part.name)));
   assert.ok(!Object.hasOwn(record,part.name.text));record[part.name.text]=dataFrom(part.initializer)
  }return record
 }
 throw Error('Bundled PDF worker pack is not a plain data literal: '+ts.SyntaxKind[node.kind]);
}
export async function pdfWorkersFromBundle(file){
 const source=await readFile(file,'utf8');
 assert.ok(!source.includes('PDF.js sparse worker signature changed:'),'Worker patching must never be shipped as runtime code');
 const ast=ts.createSourceFile(file,source,ts.ScriptTarget.ESNext,false,ts.ScriptKind.JS);
 const picks=new Set();
 function findSelections(node){
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='createPDFWorkerBlob'){
   const arg=node.arguments[0];
   if(arg&&ts.isConditionalExpression(arg)&&ts.isStringLiteral(arg.whenTrue)&&ts.isStringLiteral(arg.whenFalse))
    picks.add(arg.whenTrue.text+':'+arg.whenFalse.text);
  }
  ts.forEachChild(node,findSelections);
 }
 findSelections(ast);
 assert.ok(picks.has('android-display:display')&&picks.has('android-indexed:indexed'),'The bundled PDF runtime did not select both verified Android variants');
 for(const statement of ast.statements){
  if(!ts.isVariableStatement(statement))continue;
  for(const decl of statement.declarationList.declarations){
   if(!decl.initializer||!ts.isObjectLiteralExpression(decl.initializer))continue;
   const tag=decl.initializer.properties.find(p=>ts.isPropertyAssignment(p)&&
    (ts.isStringLiteral(p.name)||ts.isIdentifier(p.name))&&p.name.text==='format'&&ts.isStringLiteral(p.initializer)&&p.initializer.text==='penbook-pdf-workers-v1');
   if(!tag)continue;
   const pack=dataFrom(decl.initializer),result={};
   assert.equal(pack.version,workerVersion);
   assert.deepEqual(Object.keys(pack.variants).sort(),[...workerKinds].sort());
   for(const kind of workerKinds){
    const variant=pack.variants[kind];
    const selected=variant.indices.map(i=>{assert.ok(Number.isSafeInteger(i)&&i>=0&&i<pack.pieces.length);return pack.pieces[i]});
    const blob=new Blob(selected,{type:'text/javascript'}),bytes=Buffer.from(await blob.arrayBuffer());
    assert.equal(variant.bytes,bytes.length);assert.equal(variant.sha256,createHash('sha256').update(bytes).digest('hex'));
    result[kind]=bytes.toString('utf8')
   }
   return result
  }
 }
 throw Error('Standalone plugin is missing the bundled PDF worker pack');
}
export async function auditBundledWorkers(file){
 const names=await pdfWorkersFromBundle(file),expected=await prepareWorkers();
 assert.deepEqual(names,expected,'Final main.js workers differ from the verified build-time output');
 const low=names['android-display'],indexed=names['android-indexed'];
 for(const s of [low,indexed]){
  assert.match(s,/super\(new Uint8Array\(length>=0\?0:length\)/);
  assert.match(s,/length,chunkSize,this\._loadedChunks,33554432,16777216\)/);
  assert.ok(s.includes('penbookDecodeImage(() => PDFImage.buildImage'));
 }
 assert.ok(indexed.includes('start + length > this.progressiveDataLength && !(length >= 65536'));
 assert.ok(!low.includes('start + length > this.progressiveDataLength && !(length >= 65536'));
 console.log('PDF worker asset audit: four variants byte-identical to build-time sources; Android display/index remain sparse.');
 return names;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
 await auditBundledWorkers(process.argv[2]||'release/current/penbook/main.js');
