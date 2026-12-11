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
const expectFailure=process.env.PENBOOK_TEST_CLOSE_BASELINE==='1';
const large=process.env.PENBOOK_TEST_LARGE_PDF==='1';
const xrefStream=process.env.PENBOOK_TEST_XREF_STREAM==='1';
const rootPromise=mkdtemp(join(tmpdir(),'penbook-desktop-save.'));
app.setActivationPolicy?.('prohibited');
app.disableHardwareAcceleration();
app.on('window-all-closed',()=>{});
const timeout=setTimeout(()=>app.exit(3),90000);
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
        class FileView{constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;this.containerEl=leaf.contentEl;}async onUnloadFile(){}
          register(){} registerEvent(){} registerDomEvent(){}}
        const stub={Platform:{isDesktopApp:true},Plugin,FileView,FileSystemAdapter,TFile,Notice:class{constructor(message){notices.push(message);}hide(){}},
          Scope:class{register(){}},PluginSettingTab:class{},Modal:class{},addIcon(){},normalizePath:s=>s.replace(/\\\\/g,'/').replace(/^\\/|\\/$/g,''),
          getLanguage:()=>'en'};
        const adapter=new FileSystemAdapter(),vault={adapter,on(){return{};},getAbstractFileByPath(name){const full=adapter.getFullPath(name);return fs.existsSync(full)?new TFile(name,fs.statSync(full).size):null;},
          async createFolder(name){await fsp.mkdir(adapter.getFullPath(name),{recursive:true});},
          async read(file){return fsp.readFile(adapter.getFullPath(file.path),'utf8');},
          async process(file,fn){const full=adapter.getFullPath(file.path);await fsp.writeFile(full,fn(await fsp.readFile(full,'utf8')));},
        };
        const quitHooks=[];let active;
        const leaf={contentEl:document.createElement('div'),view:null,async openFile(f){
          this.view=makeView(this);this.view.render=()=>{};this.view.file=f;await this.view.onLoadFile(f);checks.equal(this.view.valid,true,this.contentEl.textContent);}};
        const workspace={layoutReady:false,onLayoutReady(){},getLeavesOfType(){return [];},getActiveViewOfType(){return active;},getLeaf(){return leaf;},on(ev,fn){if(ev==='file-menu')registeredMenu=fn;else if(ev==='quit')quitHooks.push(fn);return{};}};
        leaf.app={vault,workspace};
        Object.defineProperty(HTMLElement.prototype,'doc',{get(){return document;}});
        HTMLElement.prototype.addClass=function(c){this.classList.add(c);};
        document.body.append(leaf.contentEl);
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
        await plugin.fromPdf(source);
        const f=leaf.view.file, original=await shaFile(adapter.getFullPath(source.path));
        await leaf.view.onUnloadFile(f);
        let targetFiles=[f.path];
        for(let i=1;i<4;i++){
          const name='case-'+i+'.penbook';await fsp.copyFile(adapter.getFullPath(f.path),adapter.getFullPath(name));targetFiles.push(name);
        }
        const marks=[];
        function bracket(o,k,name,stages){
          const original=o[k].bind(o);o[k]=async(...args)=>{
            const start=performance.now();try{return await original(...args);}finally{stages.push([name,+(performance.now()-start).toFixed(2)]);}
          };
        }
        async function ready(n,mode,stages){
          const file=vault.getAbstractFileByPath(targetFiles[n]);quitHooks.length=0;await leaf.openFile(file);
          const v=leaf.view;active=v;await v.onOpen();const quit=quitHooks.at(-1),phase='v'+n+':';
          for(const [o,k] of [[v,'savePendingEdits'],[v,'flush'],[v.pdfs,'clear'],[v.store,'save'],[v.store,'close']])bracket(o,k,phase+k,stages);
          const key=v.page.background.resource, bytes=v.store.source(key);
          let load;
          if(mode==='pending'){
            let started;
            const enters=new Promise(ok=>started=ok),read=bytes.read.bind(bytes);let first=true;
            bytes.read=async(...args)=>{if(first){first=false;started();await new Promise(ok=>setTimeout(ok,750));}return read(...args);};
            load=v.pdfs.withDocument(key,v.book,doc=>doc.getPage(1)).then(()=>true,()=>false);await enters;
          }else{
            await v.pdfs.withDocument(key,v.book,async doc=>{const p=await doc.getPage(1);await p.getTextContent();});
          }
          return {v,file,quit,load};
        }
        function add(r,id,page=0){
          const stroke={id,kind:'stroke',x:11,y:12,w:7,h:13,bw:7,bh:13,rotation:0,color:'#102030',width:3,opacity:1,pen:'ballpoint',points:[[0,0,.125],[1.23456789,8,1]]};
          r.v.book.pages[page].items.push(stroke);r.v.dirty=true;return stroke;
        }
        function lifecycle(r,mode){
          return mode==='tab'?r.v.onUnloadFile(r.file):r.v.onClose().then(()=>r.v.onUnloadFile(r.file));
        }
        for(const spec of [
          ['tab-clean','tab',1,false,false],['quit-clean','quit',1,false,false],['quit-dirty','quit',1,true,false],
          ['tab-dirty','tab',1,true,false],['quit-concurrent','quit',1,true,true],['quit-inflight','quit',1,true,'inflight'],['quit-4-dirty','quit',4,true,false],
          ['tab-pending-pdf','tab',1,false,false,'pending'],['quit-pending-pdf','quit',1,false,false,'pending']
        ])for(let rep=0;rep<2;rep++){
          const [name,mode,count,dirty,concurrent,pdf]=spec,stages=[],open=[],expected=[];
          for(let i=0;i<count;i++){
            const r=await ready(i,pdf,stages);open.push(r);
            if(dirty){expected.push({file:r.file,page:0,mark:add(r,name+'-'+rep+'-'+i)});expected.push({file:r.file,page:1,mark:add(r,name+'-'+rep+'-'+i+'-second-page',1)});}
          }
          const inflight=concurrent?open[0].v.flush():undefined;
          if(concurrent===true)expected.push({file:open[0].file,page:1,mark:add(open[0],name+'-latest-'+rep,1)});
          const start=performance.now();let taskCount=0;
          if(mode==='quit'){
            const tasks=[];for(const r of open)r.quit({add(fn){tasks.push(fn());}});taskCount=tasks.length;
            // Emulates waiting for the public Workspace quit tasks. This is not Obsidian UI.
            await Promise.all(tasks);stages.push(['quit-tasks',+(performance.now()-start).toFixed(2)]);
          }
          await Promise.all(open.map(r=>lifecycle(r,mode)));await inflight;
          const elapsed=+(performance.now()-start).toFixed(2);
          for(const {file,page,mark}of expected){
            const reader=await ready(targetFiles.indexOf(file.path),undefined,[]);
            checks.deepEqual(reader.v.book.pages[page].items.find(i=>i.id===mark.id),mark);
            checks.equal(await shaResource(reader.v.store.source(reader.v.page.background.resource)),original);
            await reader.v.onUnloadFile(reader.file);
          }
          for(const r of open)if(r.load){const result=await Promise.race([r.load,new Promise(ok=>setTimeout(()=>ok('timeout'),1000))]);
            if(!expectFailure)checks.equal(result,false,'cancelled display promise settled promptly');}
          if(!expectFailure){
            if(mode==='quit')checks.equal(taskCount,dirty?count:0,'register only needed saves');
            if(pdf==='pending')checks.ok(elapsed<350,'close is blocked on read latency: '+elapsed);
          }
          marks.push({name,rep,elapsed,taskCount,stages});
        }
        if(!expectFailure){
          const pending=await ready(0,'pending',[]);
          const pdfs=pending.v.pdfs,key=pending.v.page.background.resource;
          const closing=pdfs.clear(), newWorker=pdfs.withDocument(key,pending.v.book,p=>p.numPages);
          checks.equal(await pending.load,false);await closing;
          checks.equal(await newWorker,large?2000:2,'late old-worker disposal did not kill replacement');
          await pending.v.onUnloadFile(pending.file);
          const r=await ready(0,undefined,[]),ink=add(r,'after-retry',1),save=r.v.store.save.bind(r.v.store);
          r.v.store.save=async()=>{throw Error('simulated V2 disk error');};
          const tasks=[];r.quit({add(fn){tasks.push(fn());}});
          await checks.rejects(Promise.all(tasks),/simulated V2 disk error/);
          await checks.rejects(r.v.onClose(),/simulated V2 disk error/);
          await checks.rejects(r.v.onUnloadFile(r.file),/simulated V2 disk error/);
          checks.equal(r.v.valid,true);checks.equal(r.v.closed,false);checks.equal(r.v.dirty,true);
          checks.deepEqual(r.v.book.pages[1].items.find(i=>i.id===ink.id),ink);
          r.v.store.save=save;await r.v.onUnloadFile(r.file);
          const retry=await ready(0,undefined,[]);
          checks.deepEqual(retry.v.book.pages[1].items.find(i=>i.id===ink.id),ink);
          checks.equal(await shaResource(retry.v.store.source(retry.v.page.background.resource)),original);
          await retry.v.onUnloadFile(retry.file);
          const late=await ready(1,undefined,[]),first=add(late,'already-captured'),write=late.v.store.save.bind(late.v.store);
          let began,unblock;const captured=new Promise(ok=>began=ok),proceed=new Promise(ok=>unblock=ok);
          late.v.store.save=async(...args)=>{began();await proceed;return write(...args);};
          const quit=[];late.quit({add(fn){quit.push(fn());}});await captured;
          const after=add(late,'after-capture',1);unblock();await Promise.all(quit);await late.v.onUnloadFile(late.file);
          const recovered=await ready(1,undefined,[]);
          checks.deepEqual(recovered.v.book.pages[0].items.find(i=>i.id===first.id),first);
          checks.deepEqual(recovered.v.book.pages[1].items.find(i=>i.id===after.id),after);
          await recovered.v.onUnloadFile(recovered.file);
        }
        return {electron:process.versions.electron,marks};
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
