/* Mac headless Chromium only. Host DOM shims; real Penbook view/input/render and PDF.js. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const originalTextboxPath=[...(await readFile('node_modules/@phosphor-icons/core/assets/regular/textbox.svg','utf8')).matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map(m=>m[1]).join(' ');
const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip writing toolbar browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}}
    export class Scope {register(){}}
    export class Notice {constructor(s){throw Error(s)}}
    export class Plugin {
      constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage.value);}
      async saveData(value){this.storage.value=structuredClone(value);this.storage.writes++;}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(){} registerEvent(){}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(){}
    }
    export class Modal{constructor(app){this.app=app;this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');this.contentEl.className='modal';}
      open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}} export class PluginSettingTab{}
    export class Setting{
      constructor(host){this.row=host.createDiv();}
      setName(name){this.name=name;this.row.createSpan({text:name});return this;}
      addButton(fn){const input=this.row.createEl('button');const f={setButtonText(v){input.textContent=v;return f;},setCta(){return f;},onClick(v){input.onclick=v;return f;}};fn(f);return this;}
      addText(fn){const inputEl=this.row.createEl('input',{attr:{'aria-label':this.name}});const f={inputEl,setValue(v){inputEl.value=v;return f;},onChange(cb){inputEl.oninput=()=>cb(inputEl.value);return f;}};fn(f);return this;}
      addDropdown(fn){this.row.empty();this.row.addClass('setting-item');this.nameEl=this.row.createDiv('setting-item-info').createDiv({cls:'setting-item-name',text:this.name});this.controlEl=this.row.createDiv('setting-item-control');const select=this.controlEl.createEl('select');const b={addOptions(opts){for(const [value,label] of Object.entries(opts))select.createEl('option',{value,text:label});return b;},setValue(v){select.value=v;return b;},onChange(cb){select.onchange=()=>cb(select.value);return b;}};fn(b);return this;}
      addToggle(fn){this.row.empty();this.row.addClass('setting-item');this.nameEl=this.row.createDiv('setting-item-info').createDiv({cls:'setting-item-name',text:this.name});const button=this.row.createDiv('setting-item-control').createDiv('checkbox-container');const input=button.createEl('input',{attr:{type:'checkbox','aria-label':this.name}});
        const field={setValue(value){input.checked=value;button.toggleClass('is-enabled',value);return field;},onChange(cb){input.onchange=()=>cb(input.checked);return field;}};
        fn(field);return this;}
    }
    export class SecretComponent{} export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {PenbookView} from './src/view';
 import {LASER_ICON,PEN_ICONS} from './src/icons';
 import PenbookPlugin from './src/main';
 const close=(a,b,tol=.01)=>Math.abs(a-b)<=tol,check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const tick=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
 const wait=async(condition,msg)=>{const end=performance.now()+7000;while(!condition()&&performance.now()<end)await new Promise(ok=>setTimeout(ok,10));check(condition(),msg);};
 const set=(el,o={})=>{if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);if(o.value!==undefined)el.value=o.value;return el;};
 const el=(tag,o)=>set(document.createElement(tag),o);
 window.activeDocument=document;Node.prototype.instanceOf=function(c){return this instanceof c;};
 window.createEl=el;window.createSvg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
 Object.defineProperties(HTMLElement.prototype,{doc:{get(){return this.ownerDocument;}},win:{get(){return this.ownerDocument.defaultView;}}});
 Element.prototype.createSvg=function(tag){const a=createSvg(tag);this.append(a);return a;};
 Object.assign(HTMLElement.prototype,{
   createEl(tag,o){const e=el(tag,o);this.append(e);return e;},createDiv(o){return this.createEl('div',o);},createSpan(o){return this.createEl('span',o);},
   addClass(...names){this.classList.add(...names);},removeClass(...names){this.classList.remove(...names);},
   hasClass(n){return this.classList.contains(n);},toggleClass(n,enabled){this.classList.toggle(n,enabled);},
   setCssProps(props){for(const [k,v]of Object.entries(props))this.style.setProperty(k,v);},setText(s){this.textContent=s;},empty(){this.replaceChildren();}
 });
 // Synthetic pointer events do not establish a trusted pointer in Chromium.
 // Only capture is replaced; all Penbook handlers, mapping and commits are real.
 HTMLElement.prototype.setPointerCapture=function(){};
 const pointer=(el,type,id,x,y,pressure=.5,kind='pen')=>{
  const e=new PointerEvent(type,{pointerId:id,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerType:kind,bubbles:true,cancelable:true,pressure});
  el.dispatchEvent(e);
 };
 const run=async()=>{
   const fixtureFiles=new Map();
   const app={scope:{},workspace:{on:()=>{}},vault:{on:()=>{},process:async(file,update)=>{
     const bytes=fixtureFiles.get(file.path);check(bytes!==undefined,'only local synthetic fixture can be saved');
     const next=update(bytes);fixtureFiles.set(file.path,next);return next;
   }},loadLocalStorage:()=>null},content=el('div');
   const giveFile=(view,path)=>{view.file={path,basename:path,state:{}};view.raw=JSON.stringify(view.book);fixtureFiles.set(path,view.raw);};
   content.style.cssText='width:680px;height:480px';document.body.append(content);
   const storage={value:{toolbarBottom:true,leftHanded:true,writingToolbar:{order:['lasso','future-feature','pen','eraser','text'],hidden:['future-feature','lasso']}},writes:0};
   const plugin=new PenbookPlugin(app,storage);await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);app.workspace.getActiveViewOfType=()=>view;
   view.drawSidebar=()=>{};
   view.valid=true;
   const page=view.book.pages[0];Object.assign(page,{width:880,height:1640,paper:'blank'});
   const before=JSON.stringify(view.book);giveFile(view,'toolbar.penbook');
   view.render();
   check(view.root.hasClass('pb-left')&&view.root.hasClass('pb-bottom'),'preserve existing layout preferences');
   const center=()=>Array.from(view.toolbar.querySelectorAll('button')).map(b=>b.dataset.pbWritingTool);
   const fixed=label=>view.root.querySelector('[aria-label="'+label+'"]');
   const option=()=>fixed('笔记本与页面选项');
   const openEditor=()=>{
      option().click();const b=[...document.querySelectorAll('.pb-popover:not([inert]) .pb-settings-row')].find(e=>e.textContent==='自定书写工具栏');
      check(b,'fixed options expose editor');b.click();return document.querySelector('.modal');
   };
   const start=center();check(start[0]==='lasso'&&start.length===13&&new Set(start).size===13,'original order, no malformed/duplicate/pinned hide');
   const laser=view.toolbar.querySelector('[data-pb-writing-tool="laser"]'),glyphLaser=laser?.querySelector('svg path');
   check(laser?.getAttribute('aria-label')==='激光笔'&&glyphLaser?.getAttribute('d')===LASER_ICON&&
     glyphLaser.getAttribute('fill')==='currentColor'&&!Object.values(PEN_ICONS).includes(LASER_ICON),
     'distinct laser pointer vector in the original toolbar slot');
   check(glyphLaser.isPointInFill(new DOMPoint(135,123))&&glyphLaser.isPointInFill(new DOMPoint(196,62))&&
     !glyphLaser.isPointInFill(new DOMPoint(203,69)),'at icon size a focused dot is visibly separated from its ring and joined by a straight beam');

   let editor=openEditor(),up=editor.querySelector('[aria-label="上移钢笔"]');
   up.focus();up.click();
   check(document.activeElement.getAttribute('aria-label')==='下移钢笔'&&editor.querySelector('[role=status]').textContent.includes('第 1 位'),'button-trigger reorder keeps keyboard focus');
   check(editor.querySelector('[aria-label="显示钢笔"]').disabled,'recovery button cannot be hidden');
   editor.querySelector('[aria-label="显示文本框"]').click();
   [...editor.querySelectorAll('button')].find(b=>b.textContent==='应用').click();
   await wait(()=>storage.writes===1,'one persisted change after explicit apply');
   check(center()[0]==='pen'&&!center().includes('text')&&center().length===12&&document.activeElement===option(),'actual DOM and default tab order changed');
   check(storage.value.writingToolbar.order[1]==='future-feature'&&storage.value.writingToolbar.hidden.includes('future-feature'),'newer unknown choices preserved');
   const fresh=new PenbookPlugin(app,storage);await fresh.onload();
   check(fresh.settings.writingToolbar.order[0]==='pen'&&fresh.settings.writingToolbar.hidden.includes('text'),'stored preference reload');
   await view.executeShortcut('text',false,view.root);
   check(center().includes('text')&&view.toolbar.querySelector('[data-pb-writing-tool="text"]').getAttribute('aria-pressed')==='true','hidden active tool temporarily reachable');
   await view.executeShortcut('pen',false,view.root);
   check(!center().includes('text')&&['pen','eraser','lasso','hand','reading'].every(id=>center().includes(id)),'transient tool re-hidden and recovery preserved');
   editor=openEditor();[...editor.querySelectorAll('button')].find(b=>b.textContent==='恢复默认').click();
   [...editor.querySelectorAll('button')].find(b=>b.textContent==='取消').click();
   check(center()[0]==='pen'&&!center().includes('text')&&storage.writes===1,'cancel leaves no changes');
   editor=openEditor();[...editor.querySelectorAll('button')].find(b=>b.textContent==='恢复默认').click();
   [...editor.querySelectorAll('button')].find(b=>b.textContent==='应用').click();
   await wait(()=>storage.writes===2,'reset persisted exactly once');
   check(center().join(',')===start.join(',')&&storage.value.writingToolbar.hidden.includes('future-feature'),'default reset preserves newer entries');
   check(fixed('撤销（Ctrl/Cmd+Z）')&&fixed('下一页')&&option(),'fixed controls unaffected');
   option().click();check([...document.querySelectorAll('.pb-popover:not([inert]) .pb-settings-row')].some(e=>e.textContent==='旋转页面'),'rotation remains in fixed options');document.querySelector('.pb-popover:not([inert]) [aria-label="关闭"]').click();
   const lock=()=>view.footer.querySelector('[data-pb-zoom-lock]');
   const unlockedPath=lock().querySelector('path').getAttribute('d');
   check(lock().getAttribute('aria-pressed')==='false','default unlocked');
   fixed('放大').click();await tick();const old=view.zoom;check(old>.8,'actual footer zoom works');
   lock().click();check(document.activeElement===lock()&&!lock().textContent&&lock().getAttribute('aria-label')==='解锁页面缩放'&&lock().querySelector('path'),'persistent visible unlock and focus');
   check(lock().querySelector('path').getAttribute('d')!==unlockedPath,'locked and unlocked states have different glyphs');
   check(['放大','缩小','适合宽度'].every(s=>fixed(s).disabled),'explicit footer zoom actions disabled');
   const wheel=new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,deltaY:-45});view.stage.dispatchEvent(wheel);
   const mwheel=new WheelEvent('wheel',{bubbles:true,cancelable:true,metaKey:true,deltaY:-45});view.stage.dispatchEvent(mwheel);
   check(wheel.defaultPrevented&&mwheel.defaultPrevented&&view.zoom===old,'modified wheel stays local and cannot zoom');
   const k=new KeyboardEvent('keydown',{key:'=',code:'Equal',ctrlKey:true,bubbles:true,cancelable:true});
   check(view.key(k)&&k.defaultPrevented&&view.zoom===old,'notebook key consumed while locked');
   const outsider=el('button');document.body.append(outsider);outsider.focus();
   const outside=new KeyboardEvent('keydown',{key:'=',code:'Equal',metaKey:true,bubbles:true,cancelable:true});
   check(!view.key(outside)&&!outside.defaultPrevented,'no global/OS shortcut interference');view.root.focus();
   await view.executeShortcut('zoom-reset',false,view.root);check(view.zoom===old,'direct notebook command gated');
   const s=view.surfaces[0],surface=s.ui;
   view.stage.scrollTop=140;
   pointer(surface,'pointerdown',10,90,135,.5,'touch');pointer(surface,'pointermove',10,90,100,.5,'touch');
   check(view.stage.scrollTop>165,'locked one-finger scroll remains');
   pointer(surface,'pointerdown',11,180,150,.5,'touch');
   const pan=view.stage.scrollTop;
   pointer(surface,'pointermove',10,50,65,.5,'touch');pointer(surface,'pointermove',11,220,115,.5,'touch');
   check(view.stage.scrollTop>pan+20&&view.zoom===old,'locked pinch pans centroid without accidental zoom');
   pointer(surface,'pointerup',10,50,65,0,'touch');pointer(surface,'pointerup',11,220,115,0,'touch');await tick();
   const magnifier=view.contextEl.querySelector('[aria-label="放大书写"]');const zoomPath=magnifier.querySelector('path').getAttribute('d');
   const box=view.root.querySelector('button[aria-label="文本框"] path');
   check(!!box&&box.getAttribute('d').includes('M80 80H176V96H136V176H120V96H80Z'),'boxed T is the text tool');
   check(zoomPath===${JSON.stringify(originalTextboxPath)},'writing zoom reuses the exact former Textbox outline');
   magnifier.click();await tick();
   const lens=view.root.querySelector('.pb-zoom-vector'),area=lens.getAttribute('viewBox');
   view.root.querySelector('[aria-label="放大书写区域"]').click();await tick();
   check(lens.getAttribute('viewBox')!==area&&view.zoom===old,'independent writing magnifier still zooms');
   lock().click();check(lock().getAttribute('aria-pressed')==='false','unlock remains reachable');
   const wheel2=new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,deltaY:-45});view.stage.dispatchEvent(wheel2);
   await wait(()=>view.zoom>old,'unlocked wheel zoom settles');
   check(JSON.stringify(view.book)===before,'zoom did not change notebook/selection history');
   const noActionText=el=>[...el.querySelectorAll('button')].every(b=>!b.textContent.trim());
   check(noActionText(view.toolbarWrap)&&noActionText(view.contextEl)&&noActionText(view.footer),'fixed toolbar actions are pictograms, not words');
   const lasso=()=>view.toolbar.querySelector('[data-pb-writing-tool="lasso"]');
   const type=()=>view.contextEl.querySelector('button[aria-haspopup=dialog]');
   const glyph=el=>el.querySelector('path')?.getAttribute('d');
   const visiblePanel=()=>document.querySelector('.pb-popover:not([inert])');
   const rowNamed=(name)=>[...visiblePanel().querySelectorAll('.pb-settings-row')].find(x=>x.textContent===name);
   const buttons=['手绘套索','矩形框选','多边形套索'];
   const icons=new Set();
   lasso().click();
   for(const [mode,theme] of [['矩形框选','theme-dark'],['多边形套索','theme-light'],['手绘套索','theme-dark']]){
     document.body.classList.remove('theme-dark','theme-light');document.body.classList.add(theme);
     const menuButton=type();const dropdown=menuButton.querySelectorAll('svg')[1].querySelector('path').getAttribute('d');menuButton.click();
     for(const name of buttons)check(!rowNamed(name).querySelector('.pb-submenu-chevron'),'no false chevrons on any lasso option');
     check(rowNamed('选择所有符合筛选的对象').querySelectorAll('svg').length===0,'direct select-all needs no trailing arrow');
     const chosen=rowNamed(mode),next=glyph(chosen);icons.add(next);chosen.click();
     await wait(()=>type().getAttribute('aria-label')==='套索类型：'+mode,'mode title/accessibility after selecting '+mode);
     check(glyph(type())===next&&glyph(lasso())===next&&lasso().getAttribute('aria-label')==='套索类型：'+mode,'both actual toolbar SVG paths reflect '+mode);
     check(type().querySelectorAll('svg')[1].querySelector('path').getAttribute('d')===dropdown,'true dropdown keeps its arrow');
     check(glyph(type())!==dropdown&&document.activeElement===type()&&type().querySelector('path').getAttribute('fill')==='currentColor','focus restored and icon inherits theme color');
     type().click();
     check(rowNamed(mode).getAttribute('aria-pressed')==='true'&&rowNamed(mode).querySelectorAll('svg').length===2,'retains just the active mode check');
     check(buttons.filter(name=>rowNamed(name).getAttribute('aria-pressed')==='true').length===1,'single checked mode only');
     visiblePanel().querySelector('[aria-label="关闭"]').click();
   }
   check(icons.size===3,'all modes are visually distinct');
   option().click();
   const next=rowNamed('触控笔和防误触'),immediate=rowNamed('旋转页面');
   check(next.querySelector('.pb-submenu-chevron')?.getAttribute('aria-hidden')==='true'&&!immediate.querySelector('.pb-submenu-chevron'),'real submenu indicator only');
   next.click();check(visiblePanel().querySelector('h3').textContent==='触控笔和防误触','indicated submenu actually opens');
   visiblePanel().querySelector('[aria-label="关闭"]').click();
   await view.onClose();
   const legacy='#4c345a',ordinary='#9a2477',oldColor='#945331',newColor='#77ff33';
   const cases={penColor:legacy,customColors:['#304060'],presetColors:[ordinary,'#222333'],colorHistory:['#545455'],
      inkProfiles:{highlighter:{sensitivity:.2,autoShape:false}},penFavorites:[{id:'hi',name:'Marker',pen:'highlighter',color:'#ff41ae',width:12,ink:{nib:'flat'}}]};
   const state={value:structuredClone(cases),writes:0},pane=el('div');
   pane.style.cssText='width:680px;height:600px';document.body.append(pane);
   const initial=new PenbookPlugin(app,state);await initial.onload();
   let current=new PenbookView({app,contentEl:pane},initial);app.workspace.getActiveViewOfType=()=>current;
   const {stroke}=await import('./src/model');
   const open=()=>{current.drawSidebar=()=>{};current.valid=true;current.book.pages[0].paper='blank';giveFile(current,'palette.penbook');current.render();};
   current.book.pages[0].items.push(stroke([[24,35,.5],[109,35,.5]],oldColor,7,'highlighter'));
   open();
   const button=(label,root=current.contextEl)=>root.querySelector('[aria-label="'+label+'"]');
   const swatches=()=>[...current.contextEl.querySelectorAll('.pb-color-swatch')];
   const labels=()=>swatches().map(b=>b.getAttribute('aria-label'));
   const bg=()=>getComputedStyle(current.contextEl.querySelector('.pb-current-color')).backgroundColor;
   const labelFor=(color,marker)=> (marker?'荧光笔颜色 ':'墨水颜色 ')+color;
   const waitTool=(pen,tool='pen')=>wait(()=>current.pen===pen&&current.tool===tool,'tool selected: '+pen+'/'+tool);
   const choose=(color,marker)=>{const b=button(labelFor(color,marker));check(b,'quick-color slot '+color);b.click();};
   const panel=()=>document.querySelector('.pb-popover:not([inert])');
   const closePanel=()=>panel()?.querySelector('[aria-label="关闭"]').click();
   const textButton=(txt)=>[...panel().querySelectorAll('button')].find(b=>b.textContent===txt);
   const runKey=async(key,code)=>{current.root.focus();const e=new KeyboardEvent('keydown',{key,code,bubbles:true,cancelable:true});check(current.key(e)&&e.defaultPrevented,'existing shortcut '+key);await tick();};
   choose(ordinary,false);await wait(()=>current.color===ordinary,'regular color chosen');
   check(bg()==='rgb(154, 36, 119)'&&labels().includes(labelFor('#304060',false)),'existing ordinary colors and selected value');
   const savedNormal=JSON.stringify([initial.settings.presetColors,initial.settings.colorHistory]);
   button('荧光笔').click();await waitTool('highlighter');
   check(labels().length===8&&labels().every(x=>x.startsWith('荧光笔颜色 '))&&bg()==='rgb(255, 244, 92)'&&current.color==='#fff45c','independent default palette and current color');
   choose('#79ccff',true);await wait(()=>current.color==='#79ccff','blue quick highlight selected');
   check(button(labelFor('#79ccff',true)).getAttribute('aria-pressed')==='true','active color represented non-visually');
   button('添加常用荧光笔颜色').click();textButton('自定义').click();
   const hex=panel().querySelector('[aria-label="十六进制颜色"]');hex.value=newColor;hex.dispatchEvent(new Event('change',{bubbles:true}));
   panel().querySelector('[aria-label="添加到预设"]').click();check(labels()[0]===labelFor(newColor,true),'custom color enters visible highlighter shortcut row immediately');
   panel().querySelector('[aria-label="'+newColor+'"]').click();
   check(current.color===newColor&&bg()==='rgb(119, 255, 51)','custom preset uses actual color');
   textButton('历史').click();
   check(panel().querySelector('[aria-label="'+newColor+'"]')&&panel().querySelector('[aria-label="#79ccff"]')&&!panel().querySelector('[aria-label="'+ordinary+'"]'),'separate history');
   closePanel();
   const markerSheet=current.surfaces[0].ui,r=markerSheet.getBoundingClientRect();
   pointer(markerSheet,'pointerdown',52,r.left+76,r.top+80,.2);pointer(markerSheet,'pointermove',52,r.left+165,r.top+96,.85);pointer(markerSheet,'pointerup',52,r.left+194,r.top+101,0);
   await wait(()=>current.book.pages[0].items.length===2,'physical highlighter stroke committed');const mark=current.book.pages[0].items[1];
   check(mark.color===newColor&&mark.pen==='highlighter'&&mark.opacity===.3&&mark.rectHighlighter===true&&initial.settings.inkProfiles.highlighter.sensitivity===.2,'new marker keeps .3 opacity and does not overwrite old round pen profile');
   await runKey('e','KeyE');check(current.tool==='eraser','eraser key reaches original command');
   await runKey('p','KeyP');await waitTool('highlighter');check(current.color===newColor,'P returns to previously selected marker unchanged');
   button('笔').click();await waitTool('fountain');check(current.color===ordinary&&bg()==='rgb(154, 36, 119)'&&JSON.stringify([initial.settings.presetColors,initial.settings.colorHistory])===savedNormal,'ordinary colors/prefs recovered unchanged');
   const favorite=current.contextEl.querySelector('button[data-pb-favorite-id="hi"]');favorite.click();await waitTool('highlighter');
   check(current.color==='#ff41ae'&&labels()[0]===labelFor(newColor,true),'favorite uses saved color with marker shortcuts');
   choose('#ff839e',true);
   check(current.color==='#ff839e'&&initial.settings.highlighterPalette.color===newColor&&initial.settings.penFavorites[0].color==='#ff41ae','favorite edit stays in draft');
   button('笔').click();await waitTool('fountain');
   button('荧光笔').click();await waitTool('highlighter');
   check(current.color===newColor,'leaving favorite restores current marker, not draft');
   closePanel();await current.onClose();pane.replaceChildren();
   const freshPlugin=new PenbookPlugin(app,state);await freshPlugin.onload();
   current=new PenbookView({app,contentEl:pane},freshPlugin); open();
   check(freshPlugin.settings.penColor===legacy&&current.color===legacy&&JSON.stringify([freshPlugin.settings.presetColors,freshPlugin.settings.colorHistory])===savedNormal,'old regular defaults and private history survive reload');
   button('荧光笔').click();await waitTool('highlighter');
   check(current.color===newColor&&labels()[0]===labelFor(newColor,true),'independent settings survive fresh Plugin/loadData');
   check(initial.settings.penFavorites[0].color==='#ff41ae'&&mark.color===newColor&&mark.opacity===.3,'stroke and favorite saved separately');
   closePanel();await current.onClose();pane.remove();

 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-toolbar-'));
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{
  if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);result(Buffer.concat(chunks).toString());res.end('ok');return;}
  if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);return;}
  if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(styles);return;}
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><script defer src="/test.js"></script>');return;}
  res.writeHead(404).end();
});
try{
  await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok);});
  const url='http://127.0.0.1:'+server.address().port+'/';
  const proc=spawn(browser,['--headless','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS real Penbook toolbar: center DOM/tab order, keyboard reordering, active recovery, persisted preferences; page zoom isolation, pan, shortcuts and writing magnifier; separate highlighter swatches, customizations, history, strokes, favorites and reload.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
