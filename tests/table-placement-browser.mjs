/* Mac headless Chromium only. Host DOM shims; real Penbook view/input/render and PDF.js. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip table placement browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}register(){}registerEvent(){}registerDomEvent(el,t,fn){el.addEventListener(t,fn);}}
    export class Scope {register(){}}
    export class Notice {constructor(s){throw Error(s)}}
    export class Plugin {
      constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage.value);}
      async saveData(value){this.storage.value=structuredClone(value);this.storage.writes++;}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(){} registerEvent(){}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(){}
    }
    export class Modal{constructor(app){this.app=app;this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');this.contentEl.className='modal';this.modalEl=this.contentEl;}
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
    export class SecretComponent{} export class FuzzySuggestModal{} export class Menu{items=[];setUseNativeMenu(v){this.native=v;return this;}addSeparator(){return this;}addItem(f){const i={setTitle(s){i.title=typeof s==="string"?s:s.textContent;i.hasMarker=!!s.querySelector?.(".pb-menu-caption");return i;},setIcon(s){i.icon=s;return i;},setWarning(v){i.warning=v;return i;},onClick(cb){i.click=cb;return i;}};f(i);this.items.push(i);return this;}showAtMouseEvent(){window.menuProbe=this;}} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {PenbookView} from './src/view'; import {newPage} from './src/model';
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
   let current;const handlers=new Map();
   const app={scope:{},workspace:{on(type,cb){handlers.set(type,cb);},getActiveViewOfType:()=>current},vault:{on:()=>{}},loadLocalStorage:()=>null},content=el('div');
   content.style.cssText='width:960px;height:770px;--interactive-accent:blue';const host=el('div',{cls:'workspace-leaf-content'});host.style.display='block';content.classList.add('view-content');host.append(content);document.body.append(host);
   const status=el('div',{cls:'status-bar',text:'0 条反向链接'});status.style.cssText='position:absolute;left:825px;top:743px;width:135px;height:27px;right:auto;bottom:auto';document.body.append(status);
   const plugin=new PenbookPlugin(app,{value:{},writes:0});await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);current=view;view.valid=true;
   await view.onOpen();
   view.book.pages=[Object.assign(newPage('blank'),{width:500,height:500}),newPage('blank')];view.render();
   await tick();
   const footerAt=()=>view.footer.getBoundingClientRect(),controlAt=()=>view.footer.querySelector('[data-pb-zoom-lock]').getBoundingClientRect();
   check(close(footerAt().bottom,content.getBoundingClientRect().bottom,1),'no host padding strip below the footer');
   check(close(view.toolbarWrap.getBoundingClientRect().top,content.getBoundingClientRect().top,1),'no host padding strip above the top toolbar');
   const wide=status.getBoundingClientRect();check(footerAt().top<wide.bottom&&footerAt().bottom>wide.top&&controlAt().right<wide.left,'wide: footer shares a row with native backlinks without covering them');
   status.style.left='150px';status.style.width='810px';await tick();await tick();
   check(controlAt().bottom<=status.getBoundingClientRect().top,'long status bar never covers zoom controls');
   status.hidden=true;status.style.display='none';await tick();await tick();
   check(view.footer.style.getPropertyValue('--pb-host-status-below')==='0px','hidden native bar does not reserve a blank row');
   const panel=()=>document.querySelector('.pb-popover:not([inert])'),h=()=>view.undoStack.length;
   const button=(el,text)=>[...el.querySelectorAll('button')].find(b=>b.textContent===text);
   const press=async()=>{const b=view.root.querySelector('[data-pb-writing-tool="table"]');check(b,'table button');b.click();await wait(()=>view.tool==='table','table mode not entered');};
   const surface=()=>view.surfaces.find(s=>s.page===view.page),send=(name,id,x,y)=>{
     const s=surface(),b=s.sheet.getBoundingClientRect();
     pointer(s.ui,name,id,b.left+x*b.width/s.page.width,b.top+y*b.height/s.page.height,.5,'mouse');
   };
   const isPreview=()=>{const c=surface().ui,k=c.width/500,d=c.getContext('2d').getImageData(Math.round(79*k),Math.round(94*k),Math.ceil(3*k),Math.ceil(76*k)).data;return d.some((x,i)=>i%4===3&&x>0);};
   surface().ui.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
   check(window.menuProbe?.native===false&&window.menuProbe?.items.length>6&&window.menuProbe.items.every(i=>i.icon&&i.hasMarker),'host DOM context menu has a glyph for each command');
   const sideToggle=view.root.querySelector('[aria-label="显示或隐藏页面列表"]');check(sideToggle,'sidebar toggle');
   sideToggle.click();await wait(()=>view.sidebar.getBoundingClientRect().width<1,'sidebar closed');
   view.root.querySelector('[aria-label="显示或隐藏页面列表"]').click();await wait(()=>view.sidebar.getBoundingClientRect().width>100,'sidebar opened');
   const sb=view.stage,firstSheet=surface().sheet,firstRect=()=>firstSheet.getBoundingClientRect(),overlay=()=>view.contextRow.getBoundingClientRect();
   const bounds=e=>e.getBoundingClientRect(),historyBox=bounds(view.historyEl),toolBox=bounds(view.contextWrap);
   check(close(historyBox.top,overlay().top+1,1)&&close(historyBox.height,46,1)&&close(historyBox.top,toolBox.top,1)&&close(historyBox.bottom,toolBox.bottom,1),'right-hand toolbar follows unchanged undo/redo top and bottom: '+JSON.stringify([historyBox.toJSON(),toolBox.toJSON()]));
   const oldHeight=content.style.height;content.style.height='360px';await tick();sb.scrollTop=0;
   check(firstRect().top>=overlay().bottom&&overlay().top>=sb.getBoundingClientRect().top,'first sheet starts below floating tools');
   const initialY=firstRect().top,toolY=overlay().top;sb.scrollTop=110;await tick();
   check(sb.scrollTop>=64&&firstRect().top<overlay().bottom&&close(overlay().top,toolY,1)&&close(initialY-firstRect().top,sb.scrollTop,1),'paper scrolls freely under stationary tools');
   const was=view.tool;view.setTool('hand');await tick();
   const sheet=firstRect(),bar=overlay(),x=Math.max(sheet.left+2,bar.left+bar.width*.55),y=bar.top+bar.height/2;
   check(view.contextWrap.getBoundingClientRect().height===0&&document.elementFromPoint(x,y)?.closest('.pb-sheet')===firstSheet,'hand hits the paper through empty toolbar area');
   view.setTool(was);content.style.height=oldHeight;sb.scrollTop=0;await tick();
   const nav=(name)=>view.sidebar.querySelector('[aria-label="'+name+'"]');
   const pageRail=view.sidebar.querySelector('.pb-side-tabs'),pageTab=pageRail.querySelector('[aria-pressed=true]'),outer=pageRail.getBoundingClientRect(),inner=pageTab.getBoundingClientRect(),radius=el=>parseFloat(getComputedStyle(el).borderTopLeftRadius);
   check(close(inner.left-outer.left,inner.top-outer.top,0.5)&&close(outer.bottom-inner.bottom,inner.top-outer.top,0.5)&&close(radius(pageRail)-radius(pageTab),inner.top-outer.top,0.5),'page tab has concentric outer and inner corners');
   const thumbStyle=getComputedStyle(view.sidebar.querySelector('.pb-page-card.is-active canvas'));check(thumbStyle.boxShadow.includes('2px')&&thumbStyle.boxShadow.includes('4px'),'active paper has concentric gap and ring');
   const testSlide=(host,from,b,interrupt=false)=>{
     const old=host().querySelector('.pb-segment-indicator'),start=old.getBoundingClientRect().left-host().getBoundingClientRect().left;b.click();
     const bar=host(),pill=bar.querySelector('.pb-segment-indicator'),target=bar.querySelector('[aria-pressed=true]'),end=target.getBoundingClientRect().left-bar.getBoundingClientRect().left;
     if(matchMedia('(prefers-reduced-motion:reduce)').matches){check(!pill.getAnimations().length&&close(pill.getBoundingClientRect().left,target.getBoundingClientRect().left,1),'reduced motion selects directly');return;}
     const a=pill.getAnimations()[0];check(a,from+' starts sliding');a.pause();a.currentTime=0;const pos=()=>pill.getBoundingClientRect().left-bar.getBoundingClientRect().left;
     check(close(pos(),start,1),from+' starts at previous visible position');a.currentTime=65;
     check(pos()>Math.min(start,end)&&pos()<Math.max(start,end),from+' visibly moves between the two choices');if(!interrupt){a.finish();check(close(pos(),end,1),'indicator lines up with selected button');}
   };
   const sideRail=()=>view.sidebar.querySelector('.pb-side-tabs');
   testSlide(sideRail,'sidebar',nav('目录'),true);check(view.sidebar.querySelector('.pb-side-entry,.pb-side-empty'),'contents inside notebook');
   testSlide(sideRail,'interrupted sidebar',nav('附件'));check(view.sidebar.querySelector('.pb-side-empty'),'empty attachments');
   nav('页面').click();check(view.sidebar.querySelector('.pb-page-card'),'return to thumbnails');
   const searchToggle=()=>view.sidebar.querySelector('[data-pb-search-toggle]'),searchBox=()=>view.sidebar.querySelector('search'),term=()=>searchBox().querySelector('input');
   searchToggle().click();check(searchToggle().getAttribute('aria-expanded')==='true'&&document.activeElement===term(),'page search opens focused');
   if(matchMedia('(prefers-reduced-motion:no-preference)').matches){
     const anim=searchBox().getAnimations()[0];check(anim&&anim.animationName==='pb-page-search-in','opening animation exists');
     anim.pause();anim.currentTime=0;const beforeH=searchBox().getBoundingClientRect().height;
     anim.currentTime=55;const middleH=searchBox().getBoundingClientRect().height;anim.finish();
     check(beforeH<middleH&&middleH<searchBox().getBoundingClientRect().height,'field unfolds progressively and makes space');
   }else check(!searchBox().getAnimations().length,'reduced motion: no animation');
   term().value='test';term().dispatchEvent(new Event('input',{bubbles:true}));check(!searchBox().getAnimations().length&&document.activeElement===term(),'typing does not replay entrance');
   searchToggle().click();check(document.activeElement===searchToggle()&&searchToggle().getAttribute('aria-expanded')==='false','close restores magnifier focus');
   if(matchMedia('(prefers-reduced-motion:no-preference)').matches){const closing=searchBox().getAnimations()[0];check(closing&&searchBox().inert,'collapse is visible but inactive');closing.pause();closing.currentTime=0;const expanded=searchBox().getBoundingClientRect().height;closing.currentTime=65;check(searchBox().getBoundingClientRect().height<expanded,'search visibly collapses');closing.finish();}
   await wait(()=>searchBox().hidden,'search hidden after exit');
   const papers=[...view.sidebar.querySelectorAll('.pb-side-grid .pb-page-card')],frame=papers[0].getBoundingClientRect(),second=papers[1].getBoundingClientRect();
   check(Math.abs(frame.top-second.top)<1&&second.left>frame.right,'two pages share a thumbnail row');
   const reading=view.page,other=view.book.pages[1],thumb=view.sidebar.querySelectorAll('.pb-side-grid .pb-page-card')[1];const originallyBookmarked=other.bookmark;
   const testMenu=()=>{check(view.page===reading&&view.index===0,'menu must not change displayed page');check(window.menuProbe.items.filter(i=>i.warning).map(i=>i.title).join('|')==='清空页面内容…|删除页面…','destructive items only');};
   other.background={resource:'menuArtwork'};view.pageMenu(new MouseEvent('contextmenu'),other);testMenu();
   check(window.menuProbe.items.find(i=>i.title==='移除背景（可撤销）')?.warning===false,'remove background is present and neutral');delete other.background;
   thumb.dispatchEvent(new MouseEvent('contextmenu',{button:2,bubbles:true,cancelable:true}));testMenu();
   thumb.querySelector('button').click();testMenu();window.menuProbe.items.find(i=>i.title==='添加书签').click();check(view.page===reading&&other.bookmark&&!reading.bookmark,'context action applies to the other page');window.menuProbe.items.length=0;other.bookmark=originallyBookmarked;view.undoStack.length=0;view.drawSidebar();
   const synthetic={...other,title:'Calculus · 2',background:{resource:'pdfTest',page:1}};view.book.resources.pdfTest={name:'Calculus.pdf',type:'pdf'};check(view.sidebarPageTitle(synthetic)===''&&view.sidebarPageTitle({...synthetic,title:'积分方法'})==='积分方法','legacy automatic title hidden, manual title retained');delete view.book.resources.pdfTest;
   const pick=view.sidebar.querySelector('.pb-side-filter'),chevron=pick.parentElement.querySelector('svg');check(chevron?.getBoundingClientRect().width===13&&getComputedStyle(chevron).pointerEvents==='none','permanent filter chevron does not intercept clicks');pick.value='bookmarks';pick.dispatchEvent(new Event('change'));check(!view.sidebar.querySelector('.pb-page-card'),'bookmark filter');
   const again=view.sidebar.querySelector('.pb-side-filter');again.value='all';again.dispatchEvent(new Event('change'));nav('页面概览').click();check(view.sidebar.classList.contains('pb-overview'),'overview opens');view.sidebar.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));check(!view.sidebar.classList.contains('pb-overview'),'overview dismisses');
   const swatchMetrics=b=>{const r=b.getBoundingClientRect(),c=getComputedStyle(b);return [r.width,r.height,c.borderRadius,c.marginInlineStart,c.marginInlineEnd,c.outlineWidth,c.outlineOffset].join();};
   const inkSwatch=view.contextEl.querySelector('.pb-color-swatch.pb-color-selected'),inkSize=swatchMetrics(inkSwatch),prevTool=view.tool;
   view.setTool('sticky');const stickySelected=()=>view.contextEl.querySelector('.pb-sticky-swatch[aria-pressed=true]');
   check(swatchMetrics(stickySelected())===inkSize,'selected sticky and ink swatches have identical size, radius, gaps and selection ring');
   const alt=view.contextEl.querySelector('.pb-sticky-swatch[aria-pressed=false]');const altLabel=alt.getAttribute('aria-label');alt.click();await tick();
   check(stickySelected()?.getAttribute('aria-label')===altLabel,'sticky swatches retain their own palette and update selection');
   view.setTool('lasso');const mode=view.contextEl.querySelector('[data-pb-lasso-type]');check(mode.classList.contains('is-active')&&mode.getAttribute('aria-pressed')==='true','current lasso mode is highlighted in context strip');
   view.setTool(prevTool);
   view.penPanel(sideToggle);const penPane=panel();check(penPane,'pen settings');const advanced=button(penPane,'笔设置');check(advanced,'pen settings submenu');
   const aids=['笔设置','手写辅助','数学助手'].map(name=>button(penPane,name));
   const glyphs=aids.map(b=>b?.querySelector('svg.pb-leading-icon path')?.getAttribute('d'));
   check(glyphs.every(Boolean)&&new Set(glyphs).size===3,'three distinct settings glyphs, not the trailing chevrons');
   advanced.click();
   const pe=getComputedStyle(penPane),back=penPane.querySelector('button[aria-label="返回"]'),exit=penPane.querySelector('button[aria-label="关闭"]');
   if(document.body.hasAttribute('data-host-css')){
     const rect=node=>node.getBoundingClientRect(),mid=r=>(r.top+r.bottom)/2;
     const grp=penPane.querySelector('.pb-settings-group'),rows=[...grp.querySelectorAll('.setting-item')];
     check(rows.length===4,'four real switch rows');
     const assertCentered=()=>{const group=rect(grp);for(const row of rows){
       const r=rect(row),label=rect(row.querySelector('.setting-item-name')),control=rect(row.querySelector('.checkbox-container'));
       check(close(mid(label),mid(r),1)&&close(mid(control),mid(r),1),'label and switch centered on the row');
       check(close(label.left-group.left,group.right-control.right,1),'equal insets');
     }check(close(rect(rows[0]).top,group.top,1)&&close(rect(rows.at(-1)).bottom,group.bottom,1),'no leftover margin within group');};
     assertCentered();const label=rows[0].querySelector('.setting-item-name'),old=label.textContent;label.textContent='Long translated setting label that needs to take multiple lines instead of displacing the switch';assertCentered();label.textContent=old;
   }
   check(parseFloat(pe.borderRadius)===14&&[back,exit].every(el=>el&&getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(el).borderRadius==='10px'),'rounded panel and transparent toolbar-radius header buttons');exit.click();
   const savedPen=view.pen;
   for(const pen of ['pencil','highlighter']){
     view.pen=pen;view.penPanel(sideToggle);const p=panel(),nav=p.querySelector('[data-pb-align-entry]');
     const textSize=el=>getComputedStyle(el).fontSize,rootSize=textSize(p.querySelector('.setting-item-name'));
     check(textSize(nav.querySelector('span'))===rootSize,'switch and navigation text use the same size');
     nav.click();check(textSize(p.querySelector('.setting-item-name'))===rootSize&&!p.querySelector('canvas'),'subpage matches root label size');
     p.querySelector('button[aria-label="返回"]').click();check(document.activeElement===p.querySelector('[data-pb-align-entry]'),'restores focus to alignment row');
     p.querySelector('button[aria-label="关闭"]').click();
   }view.pen=savedPen;
   view.colorPanel(sideToggle);const palette=panel(),rail=()=>palette.querySelector('.pb-segments');
   const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches,animation=reduced?'none':'pb-popup-enter';
   check(getComputedStyle(palette).animationName===animation,'palette movement follows motion preference');
   const ordinary=document.body.createDiv('menu'),owned=document.body.createDiv('menu');owned.createSpan('pb-menu-caption');
   check(getComputedStyle(ordinary).animationName!=='pb-popup-enter'&&getComputedStyle(owned).animationName===animation,'only plugin menus have custom motion');ordinary.remove();owned.remove();
   for(let i=0;i<3;i++){if(i>0)testSlide(rail,'palette',rail().children[i]);check(getComputedStyle(rail()).borderRadius==='14px'&&[...rail().children].every(el=>getComputedStyle(el).borderRadius==='11px'&&getComputedStyle(el).boxShadow==='none'),'concentric 14px rail and inset 11px tab without an uneven shadow');}
   const sampler=()=>palette.querySelector('.pb-eyedropper'),sampleEvent=(name,kind,id,x,y)=>{const s=surface(),r=s.ui.getBoundingClientRect();pointer(s.ui,name,id,r.left+x*r.width/500,r.top+y*r.height/500,.5,kind);};
   const original=view.color,paper=view.page.color.toUpperCase(),getLens=()=>document.querySelector('.pb-picker-lens');
   sampler().click();check(palette.isConnected&&sampler().getAttribute('aria-pressed')==='true','palette stays visible and signals sampling');
   sampleEvent('pointermove','mouse',30,120,140);await wait(()=>getLens()?.querySelector('.pb-picker-label').textContent===paper,'mouse hover samples actual rendered paper');
   winEscape();check(!getLens()&&view.color===original&&panel()===palette,'Escape cancels sample without closing palette or applying color');
   sampler().click();sampleEvent('pointerdown','touch',31,138,141);sampleEvent('pointermove','touch',31,142,162);
   await wait(()=>getLens()?.querySelector('.pb-picker-label').textContent===paper,'touch hold previews');
   check(view.color===original&&getLens().getBoundingClientRect().bottom<surface().sheet.getBoundingClientRect().top+162*surface().sheet.getBoundingClientRect().height/500,'touch preview above finger; no commit until release');
   sampleEvent('pointerup','touch',31,142,162);await wait(()=>!view.sampleColor,'release applies');check(view.color.toUpperCase()===paper&&panel()===palette,'touch applies sampled color and retains palette');
   view.chooseColor(original,false);
   function winEscape(){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));}
   palette.querySelector('button[aria-label="关闭"]').click();if(!reduced){check(palette.isConnected&&palette.inert,'closing palette remains painted, is no longer interactive');const anim=palette.getAnimations().find(a=>!a.animationName);check(anim,'real exit animation');anim.pause();anim.currentTime=80;check(+getComputedStyle(palette).opacity<1,'palette fades before removal');anim.finish();}await wait(()=>!palette.isConnected,'palette removed after exit');
   view.moreMenu();const more=panel();
   const labels=[...more.querySelectorAll('.pb-settings-row>.pb-row-label,.setting-item-name')];
   check(labels.length>15,'real More menu rows');
   let edge;
   for(const label of labels){const leading=label.matches('.setting-item-name')?label.firstElementChild:label.previousElementSibling;
     check(leading?.matches('svg.pb-icon')&&leading.getAttribute('aria-hidden')==='true','More menu has a decorative icon for '+label.textContent);
     const r=document.createRange();r.selectNodeContents(label.lastChild);
     const x=r.getBoundingClientRect().left;if(edge===undefined)edge=x;
     check(Math.abs(x-edge)<1,'aligned More menu text: '+label.textContent+' '+x+' vs '+edge);
   }
   check([...more.querySelectorAll('button.pb-settings-row')].every(el=>getComputedStyle(el).borderRadius==='10px'),'More menu actions have rounded hover geometry');
   const selects=[...more.querySelectorAll('.pb-more-select select')];
   check(selects.map(el=>el.getAttribute('aria-label')).join()==='滚动方向,边栏'&&selects.every(el=>el.options.length===2),'native selects with two accessible options each');
   for(const el of selects){const arrow=el.parentElement.querySelector('svg');check(arrow.getBoundingClientRect().width===13&&getComputedStyle(arrow).pointerEvents==='none'&&getComputedStyle(el).borderTopStyle==='solid','persistent dropdown box and chevron');}
   const side=selects[1],old=side.value;side.value=old==='right'?'left':'right';side.dispatchEvent(new Event('change'));
   check(view.plugin.settings.leftHanded===(side.value==='right'),'dropdown still changes sidebar alignment');side.value=old;side.dispatchEvent(new Event('change'));
   more.querySelector('button[aria-label="关闭"]').click();
   for(const strip of [view.toolbar,view.contextEl]){
     const original=strip.style.width;strip.style.width='100px';
     check(getComputedStyle(strip).scrollbarWidth==='none'&&strip.scrollWidth>strip.clientWidth,'toolbar strip overflows with invisible scrollbar');
     strip.scrollLeft=30;check(strip.scrollLeft>0,'strip can still scroll');strip.scrollLeft=0;strip.style.width=original;
   }
   await press();await wait(()=>surface().backgroundReady,'paper loaded');
   send('pointerdown',1,80,90);send('pointerup',1,80,90);await tick();check(!panel()&&!view.page.items.length&&h()===0,'click created no modal/history');
   send('pointerdown',2,80,90);send('pointermove',2,260,180);await tick();check(isPreview()&&!panel()&&h()===0,'visible provisional frame before release');
   send('pointercancel',2,260,180);await tick();check(!panel()&&!isPreview()&&h()===0,'pointer cancellation');
   send('pointerdown',3,80,90);send('pointermove',3,260,180);await tick();
   view.root.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
   send('pointerup',3,260,180);await tick();check(!panel()&&!isPreview()&&h()===0,'Escape during drag');
   const drag=(id,a,b)=>{send('pointerdown',id,...a);send('pointermove',id,...b);send('pointerup',id,...b);};
   const sizeButton=()=>view.contextEl.querySelector('[data-pb-table-size]'),openSize=async()=>{sizeButton().click();await wait(panel,'row and column picker opens before drawing');};
   check(sizeButton().textContent==='3×3','visible default dimensions');
   await openSize();check(!isPreview()&&h()===0,'no page or undo changes while choosing');
   button(panel(),'取消').click();await tick();check(!panel()&&sizeButton().textContent==='3×3','cancelling keeps old dimensions');
   await openSize();view.goTo(1,'instant');await tick();check(!panel()&&!view.book.pages[0].items.length&&h()===0,'switching pages cancels');
   view.goTo(0,'instant');await tick();await openSize();
   current=undefined;handlers.get('active-leaf-change')?.({view:{}});current=view;await tick();check(!panel()&&h()===0,'leaving and returning to tab cancels');
   await openSize();window.dispatchEvent(new Event('blur'));await tick();check(!panel()&&h()===0,'window blur cancels');
   const finish=async(id,a,b,expected,rows,cols)=>{
     const initial=h();await openSize();
     if(id===8){const cells=[...panel().querySelectorAll('.pb-table-picker button')];check(cells.length===64,'8×8 grid');
       const active=cells[(rows-1)*8+cols-1];active.focus();
       document.body.style.setProperty('--interactive-accent','rgb(22, 155, 88)');check(getComputedStyle(active).borderTopColor==='rgb(22, 155, 88)','colour follows host');
       document.body.style.setProperty('--interactive-accent','rgb(221, 77, 111)');check(getComputedStyle(active).borderTopColor==='rgb(221, 77, 111)','theme change follows without rebuilding');check(panel().querySelectorAll('.is-picked').length===rows*cols,'grid preview');active.click();
     }else{[...panel().querySelectorAll('input')].forEach((f,i)=>{f.value=String(i?cols:rows);f.dispatchEvent(new Event('input',{bubbles:true}));});
     button(panel(),'确定').click();}await tick();
     check(!panel()&&h()===initial&&sizeButton().textContent===rows+'×'+cols,'size choice updates toolbar, not notebook');drag(id,a,b);await tick();
     check(!panel(),'release immediately places the table, without a second prompt');
     const o=view.page.items.at(-1);check(o?.kind==='table'&&o.rows===rows&&o.columns===cols,'final row and column counts');
     check([o.x,o.y,o.w,o.h].every((value,i)=>close(value,expected[i],.05)),JSON.stringify(o));
     return o;
   };
   await finish(8,[75,90],[240,180],[75,90,165,90],5,2);check(h()===1,'single undo');
   await view.undo();await tick();check(!view.page.items.length&&h()===0,'undo removes only table');await view.redo();await tick();check(view.page.items.length===1&&h()===1,'redo restores table');
   view.zoom=1.45;view.drawPages();await wait(()=>surface().backgroundReady,'zoom applied');await press();
   const o=await finish(9,[250,230],[90,115],[90,115,160,115],3,4);check(h()===2,'reverse draw is one undo');
   const box=surface().sheet.getBoundingClientRect();
   surface().ui.dispatchEvent(new MouseEvent('dblclick',{clientX:box.left+125*box.width/500,clientY:box.top+150*box.height/500,bubbles:true}));
   await wait(()=>document.querySelector('.pb-table-dialog textarea'),'existing table opens existing cell editor');
   const dialog=document.querySelector('.pb-table-dialog'),cell=dialog.querySelector('textarea');cell.value='kept';cell.dispatchEvent(new Event('input',{bubbles:true}));
   button(dialog,'保存').click();if(!reduced)check(dialog.inert&&dialog.isConnected,'modal exit before removal');await wait(()=>o.cells?.[0]?.[0]==='kept','editor close commits cells');check(o.cells[0][0]==='kept'&&close(o.w,160,.05),'existing editor still saves cell, preserving frame');
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=(process.env.PENBOOK_HOST_CSS?await readFile(process.env.PENBOOK_HOST_CSS,'utf8'):'')+'\n'+await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-table-place-'));
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{
  if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);result(Buffer.concat(chunks).toString());res.end('ok');return;}
  if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);return;}
  if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(styles);return;}
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><body class="theme-light" '+(process.env.PENBOOK_HOST_CSS?'data-host-css':'')+'><script defer src="/test.js"></script>');return;}
  res.writeHead(404).end();
});
try{
  await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok);});
  const url='http://127.0.0.1:'+server.address().port+'/';
  const proc=spawn(browser,['--headless',...(process.argv.includes('--reduced-motion')?['--force-prefers-reduced-motion=reduce']:[]),'--disable-gpu','--disable-background-networking','--disable-extensions','--disable-features=HeliumNoise','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);proc.kill();await closed.catch(()=>{});}
  console.log('PASS table tool previews/draws in both directions and at zoom; size selection before positioning, one undo/redo and existing table cell editor.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
