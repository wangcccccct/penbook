// Run in an isolated, invisible Electron window:
// ELECTRON_DISABLE_SECURITY_WARNINGS is deliberately not used; only local
// fixture files are loaded, with the same Node/Chromium split as Obsidian.
const {app,BrowserWindow}=require('electron');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const assert=require('node:assert/strict');
const assets=resolve(process.env.PENBOOK_TEST_ASSETS??'release/current/penbook');
const baseline=process.env.PENBOOK_VIEWPORT_BASELINE==='1';
const rootPromise=mkdtemp(join(tmpdir(),'penbook-desktop-save.'));
app.setActivationPolicy?.('prohibited');
app.disableHardwareAcceleration();
app.on('window-all-closed',()=>{});
const timeout=setTimeout(()=>app.exit(3),60000);
const report=async()=>{
  const root=await rootPromise;
  const page=join(root,'test.html');
  await writeFile(page,'<!doctype html><style>'+require('node:fs').readFileSync(join(assets,'styles.css'),'utf8')+'</style><title>Penbook gesture test</title>');
  const win=new BrowserWindow({show:false,width:1120,height:800,webPreferences:{nodeIntegration:true,nodeIntegrationInWorker:true,contextIsolation:false,backgroundThrottling:false}});
  try{
    await win.loadFile(page);
    assert.equal(win.isVisible(),false);
    await win.webContents.executeJavaScript(`
      (async(root,assets)=>{
        const fs=require('node:fs'),path=require('node:path');
        const Obs=
        {Plugin:class{constructor(app){this.app=app;}async loadData(){return{};}
          registerView(_view,factory){window.makePenbook=factory;}registerExtensions(){}addRibbonIcon(){}addCommand(){}registerEvent(){}register(){}registerObsidianProtocolHandler(){}registerMarkdownCodeBlockProcessor(){}addSettingTab(){}},
          FileView:class{constructor(leaf){this.leaf=leaf;this.app=leaf.app;this.containerEl=this.contentEl=leaf.contentEl;}},
          Scope:class{register(){}},Modal:class{},PluginSettingTab:class{},Notice:class{},TFile:class{},FileSystemAdapter:class{}, addIcon(){},Platform:{isDesktopApp:false,isMacOS:true},normalizePath:s=>s,getLanguage:()=>'en'};
        Object.defineProperties(HTMLElement.prototype,{doc:{get(){return this.ownerDocument;}},win:{get(){return this.ownerDocument.defaultView;}}});
        window.activeDocument=document;window.activeWindow=window;
        window.createEl=(tag,opts)=>add(document.createElement(tag),opts);
        window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
        function add(e,o){if(typeof o==='string')e.className=o;else if(o){if(o.cls)e.className=o.cls;if(o.text)e.textContent=o.text;for(const[k,v]of Object.entries(o.attr??{}))e.setAttribute(k,v);}return e;}
        Element.prototype.createSvg=function(tag){const e=window.createSvg(tag);this.append(e);return e;};
        Object.assign(HTMLElement.prototype,{createEl(tag,o){const e=createEl(tag,o);this.append(e);return e;},createDiv(o){return this.createEl('div',o);},
          createSpan(o){return this.createEl('span',o);},addClass(...a){this.classList.add(...a);},removeClass(...a){this.classList.remove(...a);},
          hasClass(x){return this.classList.contains(x);},toggleClass(x,y){this.classList.toggle(x,y);},empty(){this.replaceChildren();},
          setText(x){this.textContent=x;},setCssProps(props){for(const [k,v]of Object.entries(props))this.style.setProperty(k,v);}});
        const fake={scope:{},workspace:{on(){},getActiveViewOfType(){return null;}},vault:{on(){}},keymap:{pushScope(){},popScope(){}}};
        const exports={},module={exports};
        new Function('require','module','exports',fs.readFileSync(path.join(assets,'main.js'),'utf8'))(x=>x==='obsidian'?Obs:require(x),module,exports);
        const plugin=new module.exports.default(fake);await plugin.onload();
        const mount=document.createElement('div');mount.style.cssText='width:95vw;height:94vh';document.body.append(mount);
        const view=window.makePenbook({app:fake,contentEl:mount});window.v=view;
        const p=view.book.pages[0];
        view.book.pages=Array.from({length:500},(_,i)=>({...p,id:'p'+i,width:500,height:620,items:[]}));
        view.zoom=1.4;view.valid=true;view.render();
        window.wheels=[];
        document.addEventListener('wheel',e=>{window.wheels.push([e.deltaY,e.deltaMode,e.ctrlKey,e.metaKey,e.defaultPrevented,e.isTrusted,performance.now()]);});
        window.viewSnapshot=()=>{
          const a=view.pageShells[3].sheet.getBoundingClientRect(),b=view.pageShells[4].sheet.getBoundingClientRect(),s=view.stage.getBoundingClientRect();
          return {documentZoom:view.zoom,visualZoom:visualViewport.scale,previewZoom:view.zoomDrag?.zoom??null,pageWidth:a.width,
            x0:a.left,y0:a.top,px:b.left,py:b.top,nextGap:b.top-a.bottom,x:s.left+s.width/2,y:s.top+230,wheelCount:window.wheels.length};
        };
        view.goTo(3,'instant');window.customWheel=view.viewportWheel;return true;
      })(${JSON.stringify(root)},${JSON.stringify(assets)})
    `);
    win.webContents.setZoomFactor(1.25);
    await new Promise(r=>setTimeout(r,200));
    const snapshot=()=>win.webContents.executeJavaScript('viewSnapshot()');
    let up,down,fine;
    win.webContents.debugger.attach('1.3');
    const mode=process.env.PENBOOK_TRACKPAD_GESTURE??'mouse';
    await win.webContents.executeJavaScript("require('electron').webFrame.setVisualZoomLevelLimits(1,3)");
    for (const factor of [1.3,.8]){
      await win.webContents.executeJavaScript('window.wheels=[];v.goTo(3,"instant")');
      await new Promise(r=>setTimeout(r,55));const before=await snapshot();
      let error=null;
      try{await win.webContents.debugger.sendCommand('Input.synthesizePinchGesture',{x:before.x,y:before.y,scaleFactor:factor,gestureSourceType:mode,relativeSpeed:250});}
      catch(e){error=e.message;}
      await new Promise(r=>setTimeout(r,210));
      const after=await snapshot(),events=await win.webContents.executeJavaScript('window.wheels');
      const record={before,after,expected:factor,events,error};
      if(factor>1)up=record;else down=record;
    }
    // Trusted browser-dispatched control-wheel events, not DOM-dispatched untrusted events.
    await win.webContents.executeJavaScript('window.wheels=[];v.goTo(3,"instant")');
    await new Promise(r=>setTimeout(r,100));
    const before=await snapshot(),samples=[];
    const all=Array.from({length:60},(_,i)=>new Promise((ok,fail)=>setTimeout(()=>{
      win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseWheel',x:before.x,y:before.y,deltaX:0,deltaY:-.9,modifiers:2}).then(ok,fail);
    },Math.round(i*1000/120))));
    const monitor=setInterval(()=>{void snapshot().then(x=>samples.push(x),()=>{});},17);
    try{await Promise.all(all);}finally{clearInterval(monitor);}
    await new Promise(r=>setTimeout(r,35));const preCommit=await snapshot();await new Promise(r=>setTimeout(r,185));
    const after=await snapshot(),events=await win.webContents.executeJavaScript('window.wheels');
    fine={before,preCommit,after,events,samples};
    const exact=caseData=>{assert.ifError(caseData.error);assert.ok(caseData.events.every(e=>e[2]&&e[4]&&e[5]));assert.ok(caseData.events.length>=2);
      assert.equal(caseData.after.visualZoom,caseData.before.visualZoom);
      assert.ok(Math.abs(caseData.after.documentZoom/caseData.before.documentZoom-caseData.expected)<.001,JSON.stringify(caseData));
    };
    if(!baseline){exact(up);exact(down);
      assert.ok(Math.abs(fine.after.documentZoom/fine.before.documentZoom-Math.exp(.9*60/100))<.005);
      assert.ok(Math.abs(fine.preCommit.nextGap-fine.after.nextGap)<.06,JSON.stringify({before:fine.before,preCommit:fine.preCommit,after:fine.after}));
      assert.equal(fine.before.visualZoom,fine.after.visualZoom);
    }
    // Turn off Penbook's handler only in this synthetic view and let the same
    // driver update the built-in Chromium visual zoom instead.
    await win.webContents.executeJavaScript('v.viewportWheel=()=>{};window.wheels=[];v.goTo(3,"instant")');
    await new Promise(r=>setTimeout(r,90));const nativeBefore=await snapshot();
    await win.webContents.debugger.sendCommand('Input.synthesizePinchGesture',{x:nativeBefore.x,y:nativeBefore.y,scaleFactor:1.3,gestureSourceType:mode,relativeSpeed:250});
    await new Promise(r=>setTimeout(r,200));const nativeAfter=await snapshot();
    assert.ok(Math.abs(nativeAfter.visualZoom/nativeBefore.visualZoom-1.3)<.002,JSON.stringify({nativeBefore,nativeAfter}));
    assert.equal(nativeBefore.documentZoom,nativeAfter.documentZoom);
    const control={before:nativeBefore,after:nativeAfter};
    win.webContents.debugger.detach();
    const summary=c=>({ratio:c.after.documentZoom/c.before.documentZoom,visualRatio:c.after.visualZoom/c.before.visualZoom,events:c.events?.length,
      maxInterEventMs:c.events?.reduce((max,e,i)=>i?Math.max(max,e[6]-c.events[i-1][6]):max,0),firstEvent:c.events?.[0],lastEvent:c.events?.at(-1),
      gapDelta:c.preCommit?c.after.nextGap-c.preCommit.nextGap:undefined,nextPageSettle:c.preCommit?c.after.py-c.preCommit.py:undefined});
    const raw={up:summary(up),down:summary(down),fine:summary(fine),control:summary(control),hostZoom:win.webContents.getZoomFactor()};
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
