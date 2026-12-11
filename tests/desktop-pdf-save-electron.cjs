// Run in an isolated, invisible Electron window:
// ELECTRON_DISABLE_SECURITY_WARNINGS is deliberately not used; only local
// fixture files are loaded, with the same Node/Chromium split as Obsidian.
const {app,BrowserWindow}=require('electron');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {spawnSync}=require('node:child_process');
const {join,resolve}=require('node:path');
const assert=require('node:assert/strict');
const {PDFDocument,StandardFonts}=require('pdf-lib');
const assets=resolve(process.env.PENBOOK_TEST_ASSETS??'release/current/penbook');
const expectFailure=process.env.PENBOOK_TEST_REPRO_ORIGINAL==='1';
const large=process.env.PENBOOK_TEST_LARGE_PDF==='1';
const xrefStream=process.env.PENBOOK_TEST_XREF_STREAM==='1';
const rootPromise=mkdtemp(join(tmpdir(),'penbook-desktop-save.'));
app.setActivationPolicy?.('prohibited');
app.disableHardwareAcceleration();
app.on('window-all-closed',()=>{});
const timeout=setTimeout(()=>app.exit(3),large?180000:60000);
const report=async()=>{
  const root=await rootPromise;
  const source=join(root,'source.pdf'),page=join(root,'test.html');
  if(large){
    const made=spawnSync('python3',['experiments/storage-v2/fixture.py',source,'2000','1050',...(xrefStream?['--xref-stream']:[])]);
    assert.equal(made.status,0,made.stderr?.toString());
  }else{
    const sample=await PDFDocument.create();
    const font=await sample.embedFont(StandardFonts.Helvetica);
    for(const n of [1,2])sample.addPage([400,500]).drawText('Penbook PDF fixture '+n,{x:35,y:400,font,size:24});
    await writeFile(source,await sample.save());
  }
  await writeFile(page,'<!doctype html><meta charset="utf-8"><title>Penbook isolated renderer fixture</title>');
  const win=new BrowserWindow({show:false,webPreferences:{nodeIntegration:true,nodeIntegrationInWorker:true,contextIsolation:false,backgroundThrottling:false}});
  try{
    await win.loadFile(page);
    assert.equal(win.isVisible(),false);
    const raw=await win.webContents.executeJavaScript(`
      (async (root,assets,expectFailure,large)=>{
        const checks=require('node:assert/strict'),path=require('node:path'), fs=require('node:fs'),fsp=require('node:fs/promises'), os=require('node:os');
        const {createHash}=require('node:crypto');
        const read=d=>fs.readFileSync(d);
        const shaFile=async name=>{const hash=createHash('sha256');for await(const buffer of fs.createReadStream(name,{highWaterMark:524288}))hash.update(buffer);return hash.digest('hex');};
        const shaResource=async source=>{const hash=createHash('sha256');for(let i=0;i<source.size;i+=524288)hash.update(await source.read(i,Math.min(source.size-i,524288)));return hash.digest('hex');};
        const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
        Object.defineProperty(HTMLElement.prototype,'win',{get(){return window;}});
        HTMLElement.prototype.setText=function(s){this.textContent=s;};
        window.createSvg=svg;
        window.activeWindow=window;window.activeDocument=document;
        const notices=[];let makeView, registeredMenu;
        class FileSystemAdapter{getFullPath(name){return path.join(root,name);}async exists(name){return fs.existsSync(this.getFullPath(name));}}
        class TFile{constructor(name,size){this.path=name;this.name=path.basename(name);this.extension=path.extname(name).slice(1);this.basename=path.basename(name,'.'+this.extension);this.stat={size};}}
        class Plugin{constructor(context){this.app=context;this.manifest={id:'penbook'};}loadData(){return Promise.resolve(undefined);}
          register(){} registerView(_type,factory){makeView=factory;}registerExtensions(){}addRibbonIcon(){}addCommand(){}registerEvent(){}
          registerObsidianProtocolHandler(){}registerMarkdownCodeBlockProcessor(){}addSettingTab(){}
        }
        class FileView{constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;this.containerEl=leaf.contentEl;}async onUnloadFile(){}}
        const stub={Platform:{isDesktopApp:true},Plugin,FileView,FileSystemAdapter,TFile,Notice:class{constructor(message){notices.push(message);}hide(){}},
          Scope:class{register(){}},PluginSettingTab:class{},Modal:class{},addIcon(){},normalizePath:s=>s.replace(/\\\\/g,'/').replace(/^\\/|\\/$/g,''),
          getLanguage:()=>'en'};
        const adapter=new FileSystemAdapter(),vault={adapter,on(){return{};},getAbstractFileByPath(name){const full=adapter.getFullPath(name);return fs.existsSync(full)?new TFile(name,fs.statSync(full).size):null;},
          async createFolder(name){await fsp.mkdir(adapter.getFullPath(name),{recursive:true});},
          async read(file){return fsp.readFile(adapter.getFullPath(file.path),'utf8');},
          async process(file,fn){const full=adapter.getFullPath(file.path);await fsp.writeFile(full,fn(await fsp.readFile(full,'utf8')));},
        };
        const leaf={contentEl:document.createElement('div'),view:null,async openFile(f){
          this.view=makeView(this);this.view.render=()=>{};this.view.file=f;await this.view.onLoadFile(f);checks.equal(this.view.valid,true,this.contentEl.textContent);}};
        const workspace={layoutReady:false,onLayoutReady(){},getLeavesOfType(){return [];},getActiveViewOfType(){return null;},getLeaf(){return leaf;},on(ev,fn){if(ev==='file-menu')registeredMenu=fn;return{};}};
        leaf.app={vault,workspace};
        // Electron's renderer evaluates CommonJS as Obsidian does; Node's ESM
        // loader is not supplied to new Function. This is what a Node-only
        // require smoke test cannot reproduce.
        const exports={};const module={exports};
        const files=read(path.join(assets,'main.js')).toString('utf8');
        const dynamicProbe=await new Function('return import("node:os")')().then(()=>'',e=>String(e));
        checks.match(dynamicProbe,/dynamically imported module.*node:os|scheme.*node|specif.*node:os/i);
        new Function('require','module','exports',files)(m=>m==='obsidian'?stub:require(m),module,exports);
        const plugin=new module.exports.default(leaf.app);await plugin.onload();
        const source=vault.getAbstractFileByPath('source.pdf');
        const count=large?2000:2, before=await shaFile(adapter.getFullPath(source.path));
        const runImport=()=>plugin.fromPdf(source);
        if(expectFailure){
          await checks.rejects(runImport,/Failed to fetch dynamically imported module: node:os/);
          checks.equal(await shaFile(adapter.getFullPath(source.path)),before);
          return {reproduced:true,sourcePdfUnchanged:true,dynamicProbe,electron:process.versions.electron};
        }
        const start=performance.now();await runImport();const importMillis=performance.now()-start;
        const f=leaf.view.file, importSize=fs.statSync(adapter.getFullPath(f.path)).size;
        const closeView=async()=>await leaf.view.onUnloadFile(leaf.view.file);
        const [existingPage]=leaf.view.book.pages;checks.equal(leaf.view.book.pages.length,count);
        const resource=existingPage.background.resource,byteSource=leaf.view.store.source(resource);
        checks.equal(await shaResource(byteSource),before);
        checks.equal(await shaFile(adapter.getFullPath(source.path)),before);
        await closeView();await leaf.openFile(f);
        checks.equal(leaf.view.book.pages.length,count);
        const ink={id:'preserve-ink',kind:'stroke',x:11,y:12,w:7,h:13,bw:7,bh:13,rotation:0,color:'#102030',width:3,points:[[0,0,.125],[1.23456789,8,1]]};
        leaf.view.book.pages[0].items.push(ink);
        leaf.view.dirty=true;await leaf.view.saveForMigration();
        checks.ok(fs.statSync(adapter.getFullPath(f.path)).size>importSize);
        await closeView();await leaf.openFile(f);
        checks.deepEqual(leaf.view.book.pages[0].items,[ink]);
        if(large){
          const renderPage=async(pdf,n)=>{
            const page=await pdf.getPage(n);
            const text=(await page.getTextContent()).items.map(item=>item.str).join('');
            const viewport=page.getViewport({scale:.25});
            const canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;
            const ctx=canvas.getContext('2d');
            await page.render({canvas,canvasContext:ctx,viewport}).promise;
            const [cx,cy]=viewport.convertToViewportPoint(200,237.5);
            const px=ctx.getImageData(Math.floor(cx),Math.floor(cy),1,1).data;
            return {text,center:px[0],opaque:px[3]===255};
          };
          await leaf.view.pdfs.withDocument(resource,leaf.view.book,async pdf=>{
            const first=await renderPage(pdf,1),tail=await renderPage(pdf,pdf.numPages);
            checks.match(first.text,/PENBOOK-PAGE-0001/);
            checks.match(tail.text,/PENBOOK-PAGE-2000/);
            checks.ok(first.opaque&&tail.opaque&&first.center<16&&tail.center>225,'First and last rendered pixels: '+JSON.stringify([first.center,tail.center,first.opaque,tail.opaque]));
          });
        }
        const now=leaf.view.store.source(resource);checks.equal(await shaResource(now),before);
        await closeView();
        // The separately reachable recovery handler must use compatible host
        // calls too. Recover a synthetic lock for an exited same-host process.
        const dead=require('node:child_process').spawnSync('/usr/bin/true').pid;
        checks.ok(dead>0);
        const lock=adapter.getFullPath(f.path)+'.writing';await fsp.writeFile(lock,JSON.stringify({pid:dead,host:os.hostname()}));
        const entries=[];registeredMenu({addItem(make){make({setTitle(name){this.title=name;return this;},setIcon(){return this;},onClick(fn){entries.push({fn,title:this.title});}});}},f);
        const recovery=entries.find(e=>e.title==='Recover an interrupted save lock');checks.ok(recovery);recovery.fn();for(let i=0;i<100&&fs.existsSync(lock);i++)await new Promise(r=>setTimeout(r,10));
        checks.equal(fs.existsSync(lock),false,notices.join('; '));
        // Legacy remains V1 and editable; this release does not auto-migrate it.
        const old={format:'penbook',version:1,title:'Legacy',resources:{},pages:[{id:'b',title:'Legacy page',width:300,height:500,items:[]}]};
        await fsp.writeFile(adapter.getFullPath('Legacy.penbook'),JSON.stringify(old));const oldFile=vault.getAbstractFileByPath('Legacy.penbook');
        await leaf.openFile(oldFile);checks.equal(leaf.view.store,undefined);
        leaf.view.book.pages[0].items.push(ink);leaf.view.dirty=true;await leaf.view.saveForMigration();await closeView();await leaf.openFile(oldFile);
        checks.equal(leaf.view.book.pages[0].items[0].id,ink.id);await closeView();
        checks.equal((await fsp.readdir(root)).some(name=>name.endsWith('.journal')),false);
        const autoMigration=process.env.PENBOOK_TEST_AUTOMIGRATE==='1';
        if(autoMigration){
          const original=await shaFile(adapter.getFullPath(oldFile.path));
          workspace.layoutReady=true;
          await plugin.openNotebook(leaf,oldFile,true);
          checks.ok(leaf.view.store);
          checks.equal(leaf.view.book.pages[0].items[0].id,ink.id);
          const stage=(await fsp.readdir(root)).find(name=>name.startsWith('.penbook-v1-txn-'));
          checks.equal(await shaFile(path.join(root,stage,'original.v1-backup')),original);
          checks.ok(entries.every(e=>!e.title.includes('V2 copy')));
          await closeView();await leaf.openFile(oldFile);
          checks.ok(leaf.view.store);await closeView();
        }
        return {electron:process.versions.electron,firstPdfImport:true,pages:count,originalPdfBytes:fs.statSync(adapter.getFullPath(source.path)).size,importMillis,reopenAndAppend:true,preservedPdfBytes:true,lockRecovery:true,v1Editable:true,autoMigration};
      })(${JSON.stringify(root)},${JSON.stringify(assets)},${JSON.stringify(expectFailure)},${JSON.stringify(large)})
    `);
    console.log(JSON.stringify(raw));
  }finally{win.destroy();await rm(root,{recursive:true,force:true});}
};
// Use a new explicit launcher profile, never Obsidian's profile.
const profile=process.env.PENBOOK_TEST_PROFILE;
if(!profile||!profile.startsWith(tmpdir())||!require('node:fs').statSync(profile).isDirectory()||
  require('node:fs').readdirSync(profile).some(x=>!['SingletonLock','SingletonCookie','SingletonSocket'].includes(x))){
 console.error('PENBOOK_TEST_PROFILE must point to a fresh temporary directory.');
 app.exit(2);
}else{
 app.setPath('userData',profile);
 app.setPath('sessionData',profile);
 app.whenReady().then(report).then(()=>{clearTimeout(timeout);app.exit(0);},e=>{console.error(e);app.exit(1);});
}
