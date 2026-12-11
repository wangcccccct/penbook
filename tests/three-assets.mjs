// Use the exact released CommonJS plugin with an isolated vault and a minimal
// Obsidian API adapter. No app windows, real clipboard, real notes or sidecars.
import assert from 'node:assert/strict';
import Module,{createRequire} from 'node:module';
import {createReadStream} from 'node:fs';
import {copyFile,mkdtemp,readFile,readdir,rm,writeFile,mkdir,stat,open} from 'node:fs/promises';
import {join,resolve,basename,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {openDoc,formatOf} from '../src/storage-v2/doc.mjs';

const installed=resolve(process.argv[2]??'release/current/penbook'),dir=await mkdtemp(join(tmpdir(),'penbook-three-assets-'));
const req=createRequire(import.meta.url),origin=Module._load;
class FileSystemAdapter{constructor(base){this.base=base;}getFullPath(path){return join(this.base,path);}async exists(path){return stat(this.getFullPath(path)).then(()=>true,()=>false);}}
class TFile{constructor(path,bytes){this.path=path;this.extension=path.split('.').at(-1);this.basename=basename(path,'.'+this.extension);this.stat={size:bytes};}}
let makeView;
class Plugin{constructor(app){this.app=app;this.manifest={id:'penbook'};}loadData(){return Promise.resolve(undefined);}
 register(){} registerView(_type,factory){makeView=factory;}registerExtensions(){}addRibbonIcon(){}addCommand(){}registerEvent(){}registerObsidianProtocolHandler(){}registerMarkdownCodeBlockProcessor(){}addSettingTab(){}}
class Notice{constructor(){} hide(){}}
const normalizePath=x=>String(x).replace(/\/{2,}/g,'/').replace(/^\//,'').replace(/\/$/,'');
const mock={FileSystemAdapter,TFile,Plugin,Notice,normalizePath,FileView:class{constructor(leaf){this.app=leaf.app;this.contentEl={setText(){},win:{clearTimeout}};}},Scope:class{register(){}},Modal:class{},PluginSettingTab:class{},addIcon(){},Platform:{isDesktopApp:true}};
let plugin;
try{
 assert.deepEqual((await readdir(installed)).sort(),['main.js','manifest.json','styles.css']);
 const root=join(dir,'Vault'),install=join(root,'.obsidian','plugins','penbook');await mkdir(install,{recursive:true});
 for(const name of await readdir(installed))await copyFile(join(installed,name),join(install,name));
 const main=join(install,'main.js');
 Module._load=function(name,parent,isMain){if(name==='obsidian')return mock;assert.notEqual(basename(name),'storage.cjs','a community install has no sidecar');return origin.call(this,name,parent,isMain)};
 const adapter=new FileSystemAdapter(root);
 const vault={adapter,on(){return{};},getAbstractFileByPath(file){const real=adapter.getFullPath(file);try{return new TFile(file,req('node:fs').statSync(real).size);}catch{return null;}},
   async createFolder(path){await mkdir(adapter.getFullPath(path),{recursive:true});},
   async create(path,string){await writeFile(adapter.getFullPath(path),string,{flag:'wx'});return this.getAbstractFileByPath(path);}};
 const workspace={on(){return{}},onLayoutReady(){},layoutReady:false,getLeavesOfType(){return[];},getActiveViewOfType(){return null},getLeaf(){return{async openFile(){},view:null};}};
 const Penbook=req(main).default;plugin=new Penbook({vault,workspace});await plugin.onload();
 const pos=join(root,'手写笔记','Bundled penbook.penbook');
 const seed={format:'penbook',version:1,title:'Bundled penbook',pages:[{id:'a',title:'Test',width:500,height:600,items:[]}],resources:{}};
 await plugin.createNotebook(seed.title,seed);
 assert.equal(await formatOf(pos),'v2');
 const result=await openDoc(pos);assert.deepEqual(result.book.pages[0].items,[]);await result.close();

 // Create a streaming legacy sample; a full 2.15 GB PDF fixture requires --large.
 const large=process.argv.includes('--large'),count=large?2000:20,pdf=join(dir,'source.pdf'),v1=join(root,'legacy.penbook');
 const made=spawnSync('python3',['experiments/storage-v2/fixture.py',pdf,String(count),large?'1050':'128']);assert.equal(made.status,0,made.stderr?.toString());
 const sourceHash=createHash('sha256'),origHash=createHash('sha256');
 const legacy={...seed,pages:Array.from({length:count},(_,i)=>({id:'p'+i,width:400,height:500,background:{resource:'source',page:i},items:i+1===count?[{id:'last',kind:'text',text:'Penbook 迁移保留'}]:[]})),resources:{source:{mime:'application/pdf',type:'pdf',name:'source.pdf'}}};
 const handle=await open(v1,'wx');
 const write=async text=>{origHash.update(text);await handle.writeFile(text);};
 try{
   await write(JSON.stringify(legacy).slice(0,-3)+',"data":"');
   let trailing=Buffer.alloc(0);
   for await(const bytes of createReadStream(pdf,{highWaterMark:512*1024})){
     sourceHash.update(bytes);const joined=trailing.length?Buffer.concat([trailing,bytes]):bytes,n=joined.length-joined.length%3;
     await write(joined.subarray(0,n).toString('base64'));trailing=Buffer.from(joined.subarray(n));
   }
   if(trailing.length)await write(trailing.toString('base64'));
   await write('"}}}');
 }finally{await handle.close();}
 const legacyFile=vault.getAbstractFileByPath('legacy.penbook');
 const scan=makeView({app:plugin.app});scan.render=()=>{};scan.file=legacyFile;
 await scan.onLoadFile(legacyFile); // startup/restored or programmatic opening
 assert.equal(await formatOf(v1),'v1');
 assert.equal((await readdir(root)).some(n=>n.startsWith('.penbook-v1-')),false);
 workspace.layoutReady=true;
 const opening={view:{containerEl:{}},async openFile(file){const actual=makeView({app:plugin.app});actual.file=file;actual.render=()=>{};this.view=actual;await actual.onLoadFile(file);} };
 const start=performance.now();
 await plugin.openNotebook(opening,legacyFile,true);
 assert.equal(opening.view.valid,true,opening.view.contentEl.textContent);
 await opening.view.store.close();
 const migrated=vault.getAbstractFileByPath('legacy.penbook'),migratedTo=adapter.getFullPath(migrated.path),book=await openDoc(migratedTo);
 const stage=(await readdir(root)).find(n=>n.startsWith('.penbook-v1-txn-'));
 const originalBackup=join(root,stage,'original.v1-backup');
 const elapsed=performance.now()-start;
 let actualReadBytes=0, editSaveMs=0;
 try{
   // Use the same bundled view load and queued save as the editor.
   const view=makeView({app:plugin.app});view.render=()=>{};
   const sample=Array.from({length:5000},(_,i)=>({id:`ink-${i}`,kind:'stroke',x:i,y:i,width:3,points:[[0,0,.125],[1.2345678912345,3,1]]}));
   view.file=migrated;await view.onLoadFile(migrated);assert.equal(view.valid,true);
   try{
     view.book.pages.at(-1).items.push(...sample,{id:'unicode',kind:'text',text:'笔迹 📄 مرحبا'});
     const edit=performance.now();view.dirty=true;await view.saveForMigration();editSaveMs=performance.now()-edit;
   }finally{await view.store.close();}
   const reopened=await openDoc(migratedTo);
   try{
     assert.deepEqual(reopened.book.pages.at(-1).items,[...legacy.pages.at(-1).items,...sample,{id:'unicode',kind:'text',text:'笔迹 📄 مرحبا'}]);
     assert.ok(reopened.book.pages.at(-1).background.resource==='source');
     actualReadBytes=reopened.h.d.readBytes;
     assert.ok(actualReadBytes<8*1024*1024);
   }finally{await reopened.close();}
 }catch(error){await book.close();throw error;}

 try{
   assert.equal(book.book.pages.length,count);assert.deepEqual(book.book.pages.at(-1).items,legacy.pages.at(-1).items);
   const source=book.source('source'),digest=createHash('sha256');
   for(let at=0;at<source.size;at+=512*1024)digest.update(await source.read(at,Math.min(512*1024,source.size-at)));
   assert.equal(digest.digest('hex'),sourceHash.digest('hex'));
   const untouched=createHash('sha256');for await(const bytes of createReadStream(originalBackup))untouched.update(bytes);
   assert.equal(untouched.digest('hex'),origHash.digest('hex'));
   console.log(JSON.stringify({autoMigrationAtOriginalPath:true,starterViewUnchanged:true,version:JSON.parse(await readFile(join(install,'manifest.json'),'utf8')).version,pages:count,pdfBytes:source.size,migratedFileBytes:(await stat(migratedTo)).size,migrationMs:elapsed,peakRSS:process.resourceUsage().maxRSS*1024,readReopen:true,originalUnchanged:true,usingActualThreeAssets:true,readAfterEditBytes:actualReadBytes,editSaveMs,verifiedStrokes:5000},null,2));
 }finally{await book.close();}
}finally{Module._load=origin;await rm(dir,{recursive:true,force:true});}
