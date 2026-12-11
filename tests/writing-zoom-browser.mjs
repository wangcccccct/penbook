/* Mac headless Chromium only. Host DOM shims; real Penbook view/input/render and PDF.js. */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {PDFDocument, StandardFonts,rgb} from 'pdf-lib';
import {pdfAssetsPlugin,pdfWorkerSourcePlugin} from '../build-support.mjs';

const browser=process.env.PENBOOK_TEST_BROWSER;
if(!browser){console.log('Skip writing-zoom browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const pdf=await PDFDocument.create(),page=pdf.addPage([500,640]),font=await pdf.embedFont(StandardFonts.Helvetica);
page.drawRectangle({x:0,y:0,width:500,height:640,color:rgb(.91,.88,.92)});page.drawText('Zoom PDF vector', {x:40,y:520,font});
const pdfBase64=Buffer.from(await pdf.save()).toString('base64');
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
    export class Modal{} export class PluginSettingTab{}
    export class SecretComponent{} export class Setting{
      constructor(host){this.row=host.createDiv();}
      setName(name){this.name=name;this.row.createSpan({text:name});return this;}
      addToggle(fn){const input=this.row.createEl('input',{attr:{type:'checkbox','aria-label':this.name}});
        const field={setValue(value){input.checked=value;return field;},onChange(cb){input.onchange=()=>cb(input.checked);return field;}};
        fn(field);return this;}
    }
    export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {PenbookView} from './src/view'; import {DEFAULT_INK,newPage,stroke} from './src/model';
 import {latchRuler,projectRulerStroke,rulerGeometry,RULER_DEPTH} from './src/ruler';
 import {nextWritingArea,zoomArea,zoomProjection} from './src/writing-zoom'; import {projectPoint} from './src/pen-input';
 import PenbookPlugin from './src/main';
 const close=(a,b,tol=.01)=>Math.abs(a-b)<=tol,check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const tick=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
 const wait=async(condition,msg)=>{const end=performance.now()+7000;while(!condition()&&performance.now()<end)await new Promise(ok=>setTimeout(ok,10));check(condition(),msg);};
 const set=(el,o={})=>{if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);return el;};
 const el=(tag,o)=>set(document.createElement(tag),o);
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
 const capturePointer=HTMLElement.prototype.setPointerCapture;
 HTMLElement.prototype.setPointerCapture=function(){};
 const pointer=(el,type,id,x,y,pressure=.5,kind='pen')=>{
  const e=new PointerEvent(type,{pointerId:id,clientX:x,clientY:y,button:0,buttons:type==='pointerup'?0:1,pointerType:kind,bubbles:true,cancelable:true,pressure});
  el.dispatchEvent(e);
 };
 const run=async()=>{
   const bounds={left:10,top:16,width:401,height:141},a=zoomArea(187,325,bounds.width,bounds.height,700,820,3);
   const rect=zoomProjection(a,bounds,700,820);
   check(close(projectPoint({clientX:10,clientY:16,pressure:.2},rect,700,820,1)[0],a.x),'origin map');
   check(close(projectPoint({clientX:411,clientY:157,pressure:.2},rect,700,820,1)[1],a.y+a.h),'corner map');
   const clamp=zoomArea(999,999,500,300,90,90,1.5);check(close(clamp.x+clamp.w,90)&&close(clamp.y+clamp.h,90),'edge clamp');
   const content=el('div');document.body.append(content);
   const app={scope:{},workspace:{on:()=>{}},vault:{on:()=>{}}},storage={value:{inkProfiles:{fountain:{autoShape:false}},writingLines:{left:-20,right:'bad',height:0,guide:'bad',follow:true}},writes:0};
   const plugin=new PenbookPlugin(app,storage);await plugin.onload();
   check(plugin.settings.writingLines.left===0&&plugin.settings.writingLines.right===0&&plugin.settings.writingLines.height===4&&!plugin.settings.writingLines.guide&&storage.writes===0,'loaded invalid legacy prefs normalized without automatic writes');
   const view=new PenbookView({app,contentEl:content},plugin);
   view.valid=true;view.layout='single';view.root=content.createDiv('pb-root');view.root.style.cssText='width:680px;height:560px';
   view.contextRow=view.root.createDiv('pb-context-row');view.contextWrap=view.contextRow.createDiv('pb-context-wrap');view.contextEl=view.contextWrap.createDiv('pb-toolbar');
   view.stage=view.root.createDiv('pb-stage');view.pagesEl=view.stage.createDiv('pb-pages');
   view.drawSidebar=()=>{};view.drawFooter=()=>{};view.updateSelectionBar=()=>{};view.updateHistory=()=>{};
   const p=view.book.pages[0];Object.assign(p,{width:500,height:640,paper:'blank',color:'#f0f0f0',background:{resource:'pdf',page:0}});
   view.book.resources.pdf={name:'fixture.pdf',type:'pdf',mime:'application/pdf',data:'${pdfBase64}'};
   p.items.push(stroke([[24,38,.4],[130,48,.6]],'#a23c30',5,'fountain'));
   const second=newPage();view.book.pages.push(second);
   view.drawPages();await wait(()=>!!view.surfaces[0]?.pdfSvg.querySelector('path[data-pb-glyph]'),'actual PDF vector background');
   view.drawContext();const entry=view.contextEl.querySelector('[aria-label="放大书写"]');check(!!entry,'entry exists in the pen toolbar');entry.click();await tick();
   const pane=view.root.querySelector('.pb-zoom-pane'),panel=view.root.querySelector('.pb-zoom-panel');
   const vector=pane.querySelector('.pb-zoom-vector'),uses=Array.from(vector.querySelectorAll('use'));
   check(uses.length===2,'both referenced surfaces');for(const u of uses){const source=document.querySelector(u.getAttribute('href'));check(source?.isConnected&&!source.classList.contains('pb-vector-hidden'),'references the existing attached vector layers');}
   check(uses[0].getBBox().width>=499&&uses[1].getBBox().width>70&&uses[0].getScreenCTM().a>view.surfaces[0].pdfSvg.getScreenCTM().a*2,'actual magnified PDF and ink geometry');
   check(!pane.querySelector('path')&&pane.querySelector('.pb-zoom-raster').width===1,'no duplicate vector path tree or raster page buffer');
   const getArea=()=>vector.getAttribute('viewBox').split(' ').map(Number);
   const [x0,y0,w0,h0]=getArea(),r=vector.getBoundingClientRect();
   const x=r.left+r.width*.33,y=r.top+r.height*.48;
   const main=view.surfaces[0].ui;let leaked=0;
   main.addEventListener('pointerdown',()=>leaked++);
   pointer(pane,'pointerdown',11,x,y,.31);pointer(pane,'pointermove',11,x+32,y+16,.71);await tick();
   check(p.items.length===1&&pane.querySelector('.pb-zoom-preview').width>1,'magnified live preview must not commit a second stroke');
   pointer(pane,'pointerup',11,x+36,y+18,0);await tick();
   check(p.items.length===2&&view.undoStack.length===1&&leaked===0,'one commit and one history action; no underlying event');
   const saved=p.items.at(-1),first=saved.points[0],last=saved.points.at(-1);
   check(close(saved.x+first[0],x0+w0*.33,1)&&close(saved.y+first[1],y0+h0*.48,1),'retained original page coordinates');
   check(close(first[2],.31)&&close(last[2],.71),'retained pressure and last nonzero release');
   pointer(pane,'pointerdown',12,x,y,.5);pointer(pane,'pointermove',12,x+8,y+8,.5);pointer(pane,'pointercancel',12,x+8,y+8,0);await tick();
   check(view.gesture===undefined&&p.items.length===2&&pane.isConnected,'cancel leaves old ink and zoom open');
   panel.querySelector('[aria-label="向右移动书写区域"]').click();const afterPan=getArea();
   check(afterPan[0]>x0&&view.zoom===.8,'pan independent of page zoom');
   panel.querySelector('[aria-label="放大书写区域"]').click();check(getArea()[2]<afterPan[2],'independent magnification');
   const f=vector.getBoundingClientRect();pointer(pane,'pointerdown',13,f.left+30,f.top+24,.5,'touch');pointer(pane,'pointermove',13,f.left+5,f.top+12,.5,'touch');pointer(pane,'pointerup',13,f.left+5,f.top+12,0,'touch');
   check(p.items.length===2,'finger panning does not create strokes');
   const start=getArea(),b=vector.getBoundingClientRect();
   pointer(pane,'pointerdown',14,b.left+b.width*.81,b.top+b.height*.51,.5);
   pointer(pane,'pointermove',14,b.left+b.width*.94,b.top+b.height*.51,.5);
   pointer(pane,'pointerup',14,b.left+b.width*.96,b.top+b.height*.51,0);
   await tick();
   check(p.items.length===3&&(getArea()[0]>start[0]||getArea()[1]>start[1])&&view.page===p,'edge continuation pans only on the same page');
   panel.querySelector('[aria-label="切换书写到右边缘时自动前移"]').click();
   check(panel.querySelector('[aria-label="切换书写到右边缘时自动前移"]').getAttribute('aria-pressed')==='false','continuation can be disabled');
   // The clock is independent of magnification: margins use page percentages
   // and line height uses original page units after an actual lens resize.
   panel.querySelector('summary').click();
   const inputs=Array.from(panel.querySelectorAll('.pb-zoom-line-options input[type=number]'));
   check(inputs.length===3&&panel.querySelector('details').open,'native margin and row controls open');
   for(const [field,value] of inputs.map((field,i)=>[field,[20,25,42][i]])){
     field.value=String(value);field.dispatchEvent(new Event('change',{bubbles:true}));
   }
   const guide=panel.querySelector('input[type=checkbox]');guide.click();await tick();
   check(!panel.querySelector('.pb-zoom-line-guide').classList.contains('pb-zoom-hidden'),'guide toggles visibly');
   check(Number(panel.querySelector('.pb-zoom-line-guide line').getAttribute('x1'))===100,'left guide exact page position');
   check(Number(panel.querySelectorAll('.pb-zoom-line-guide line')[1].getAttribute('x1'))===375,'right guide exact page position');
   panel.querySelector('[aria-label="切换书写到右边缘时自动前移"]').click();
   const moveRight=()=>panel.querySelector('[aria-label="向右移动书写区域"]').click();
   const moveDown=()=>panel.querySelector('[aria-label="向下移动书写区域"]').click();
   const testStroke=(id,tx,ty)=>{
     const metric=vector.getBoundingClientRect(),[zx,zy,zw,zh]=getArea();
     const ex=metric.left+(tx-zx)/zw*metric.width,ey=metric.top+(ty-zy)/zh*metric.height;
     check(ex>metric.left+12&&ex<=metric.right&&ey>=metric.top&&ey<=metric.bottom,'test stroke within visible crop '+[tx,ty,zx,zy,zw,zh]);
     pointer(pane,'pointerdown',id,ex-12,ey,.37);pointer(pane,'pointermove',id,ex-2,ey,.58);pointer(pane,'pointerup',id,ex,ey,0);
   };
   for(let i=0;i<4;i++)moveRight();
   const beforeWrap=getArea(),line1=beforeWrap[1]+beforeWrap[3]*.46;
   testStroke(21,377,line1);await tick();
   const wrapped=getArea();
   check(close(wrapped[0],100,.1)&&close(wrapped[1],beforeWrap[1]+42,.1),'wrap to 20% left margin and exactly 42 page units, got '+wrapped);
   view.root.style.width='545px';await tick();
   const resized=getArea();check(resized[2]<wrapped[2]&&resized[0]>=0&&resized[0]+resized[2]<=500.001,'window resize preserves in-range crop');
   for(let i=0;i<8;i++)moveRight();
   for(let i=0;i<32;i++)moveDown();
   const atEnd=getArea();
   check(close(atEnd[0]+atEnd[2],500,.25)&&close(atEnd[1]+atEnd[3],640,.25),'viewport clamps to true page end '+atEnd);
   const itemCount=p.items.length;
   testStroke(22,377,631);await tick();
   check(getArea().every((v,i)=>close(v,atEnd[i],.2))&&p.items.length===itemCount+1,'last row writes but does not wrap or move into next page');
   check(storage.writes>0&&storage.value.writingLines.left===20&&storage.value.writingLines.right===25&&storage.value.writingLines.height===42&&storage.value.writingLines.guide,'form persists only to plugin settings');
   const fresh=new PenbookPlugin(app,storage);await fresh.onload();view.plugin=fresh;
   panel.querySelector('[aria-label="关闭放大书写"]').click();view.contextEl.querySelector('[aria-label="放大书写"]').click();await tick();
   const reopened=view.root.querySelector('.pb-zoom-panel');
   check(reopened.querySelector('.pb-zoom-line-options input[type=number]').value==='20'&&reopened.querySelector('input[type=checkbox]').checked,'separate plugin load restores margin controls and guide');
   check(!('writingLines' in p)&&!('writingLines' in view.book),'preferences are never embedded in the notebook');
   // Real ruler controls and code paths, using the main canvas as well as the lens.
   view.root.querySelector('.pb-zoom-panel [aria-label="关闭放大书写"]').click();
   view.contextEl.querySelector('[aria-label="显示或隐藏标尺"]').click();
   const sheet=view.surfaces[0].sheet,rulerGuide=view.rulerPage.guide,original=rulerGeometry(rulerGuide),dragger=sheet.querySelector('.pb-ruler-body');
   const sb=sheet.getBoundingClientRect(),r0=dragger.getBoundingClientRect();
   pointer(dragger,'pointerdown',18,r0.left+52,r0.top+r0.height/2);pointer(dragger,'pointermove',18,r0.left+72,r0.top+r0.height/2+12);pointer(dragger,'pointercancel',18,0,0,0);
   let g=rulerGeometry(rulerGuide);check(close(g.a[0]-original.a[0],20*p.width/sb.width)&&close(g.a[1]-original.a[1],12*p.height/sb.height)&&close(g.length,original.length),'body drag preserves grip, angle, length');
   dragger.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));check(close(rulerGeometry(rulerGuide).a[0]-g.a[0],3),'body keyboard nudge');
   const input=view.contextEl.querySelector('input[aria-label="标尺角度（度）"]');
   input.value='30.125';input.dispatchEvent(new Event('change',{bubbles:true}));g=rulerGeometry(rulerGuide);
   check(close(g.degrees,30.125,.000001),'exact angle');
   const px=(r,along,across)=>[r.left+(g.a[0]+g.ux*along+g.nx*across)*r.width/p.width,r.top+(g.a[1]+g.uy*along+g.ny*across)*r.height/p.height];
   const expected=(across,halfWidth)=>g.a[0]*g.nx+g.a[1]*g.ny+(across===0?-halfWidth:RULER_DEPTH+halfWidth);
   const checkStroke=(s,d)=>{for(const [x,y] of s.points)check(close((s.x+x)*g.nx+(s.y+y)*g.ny,d,.02),'fixed ruler edge with clearance');};
   const startTop=px(sb,45,-1),cross=px(sb,90,40),finish=px(sb,110,35);
   for(const point of [startTop,px(sb,45,RULER_DEPTH+1)]){
     const target=document.elementFromPoint(...point);
     check(target===main,'both edge drawing lanes leave pointer input to page');
   }
   const bodyHit=document.elementFromPoint(...px(sb,110,RULER_DEPTH/2));
   check(bodyHit?.closest('.pb-ruler-body')===dragger,'centre strip is a distinct pointer target');
   const initCount=p.items.length;
   pointer(main,'pointerdown',19,...startTop,.49);pointer(main,'pointermove',19,...cross,.72);pointer(main,'pointerup',19,...finish,0);await tick();
   check(p.items.length===initCount+1,'one main ruler stroke');checkStroke(p.items.at(-1),expected(0,view.width+.8));
   view.hover={surface:view.surfaces[0],point:[g.a[0]+g.ux*110+g.nx*RULER_DEPTH,g.a[1]+g.uy*110+g.ny*RULER_DEPTH,.5]};
   view.contextEl.querySelector('[aria-label="放大书写"]').click();await tick();
   const lens=view.root.querySelector('.pb-zoom-pane'),lensVector=lens.querySelector('.pb-zoom-vector'),lensGuide=lens.querySelector('.pb-zoom-ruler');
   const box=lensVector.getAttribute('viewBox').split(' ').map(Number),actual=lensVector.getBoundingClientRect(),mapped=zoomProjection({x:box[0],y:box[1],w:box[2],h:box[3]},actual,p.width,p.height);
   check(lensGuide.getAttribute('viewBox')===lensVector.getAttribute('viewBox')&&lensGuide.querySelector('rect').getBBox().height===RULER_DEPTH,'lens guide matches the real ruler');
   pointer(lens,'pointerdown',20,...px(mapped,120,RULER_DEPTH+1),.36);pointer(lens,'pointermove',20,...px(mapped,130,2),.63);
   pointer(lens,'pointerup',20,...px(mapped,140,-4),0);await tick();
   check(p.items.length===initCount+2,'one lens ruler stroke');checkStroke(p.items.at(-1),expected(1,view.width+.8));
   check(!('ruler' in p)&&!('ruler' in view.book)&&!view.surfaces[0].vectorInk.el.querySelector('[class*=ruler]'),'ruler stays out of notebook and ink layers');
   // Page change closes the lens, so late events cannot reach the next page.
   view.layout='continuous';view.drawPages();view.goTo(1,'instant');check(!view.root.querySelector('.pb-zoom-panel')&&second.items.length===0,'page change cannot commit into the wrong page');
   view.releaseSurfaces();await view.pdfs.clear();

   // New fixture for real toolbar and persistence flows, using a separate
   // plugin instance and synthetic settings adapter (no live vault).
   {
   const favHost=el('div');document.body.append(favHost);content.remove();
   const pencil=(id,name)=>({id,name,pen:'pencil',color:'#225544',width:2,ink:{autoShape:false,style:'dotted'}});
   const favoritesBefore={fountain:{autoShape:false,style:'solid',sensitivity:31},pencil:{style:'solid'}};
   const favStorage={value:{
     inkProfiles:favoritesBefore,
     penFavorites:[pencil('seed-1','早读'),pencil('seed-2','标注'),pencil('seed-3','校对'),pencil('seed-4','备选'),pencil('duplicate','标注')],
     penColor:'#334455',penWidth:4,
   },writes:0};
   const favPlugin=new PenbookPlugin(app,favStorage);await favPlugin.onload();
   check(favPlugin.settings.penFavorites.length===4&&favStorage.writes===0,'plugin onload normalizes favorites without writes');
   const f=new PenbookView({app,contentEl:favHost},favPlugin);
   let activeFavoriteView=f;app.workspace.getActiveViewOfType=()=>activeFavoriteView;
   f.valid=true;f.layout='single';f.root=favHost.createDiv('pb-root');f.root.style.cssText='width:680px;height:560px';
   f.contextRow=f.root.createDiv('pb-context-row');f.contextWrap=f.contextRow.createDiv('pb-context-wrap');f.contextEl=f.contextWrap.createDiv('pb-toolbar');
   f.stage=f.root.createDiv('pb-stage');f.pagesEl=f.stage.createDiv('pb-pages');
   f.drawSidebar=()=>{};f.drawFooter=()=>{};f.updateSelectionBar=()=>{};f.updateHistory=()=>{};
   const fp=f.book.pages[0];Object.assign(fp,{width:500,height:640,paper:'blank',color:'#eeeeee'});
   fp.items.push(stroke([[13,22,.5],[40,22,.5]],'#de5430',6,'highlighter'));
   const oldJson=JSON.stringify(fp.items),bookJson=JSON.stringify(f.book);
   f.drawPages();f.drawContext();await tick();
   const buttonByText=(parent,text)=>{const b=Array.from(parent.querySelectorAll('button')).find(e=>e.textContent.trim()===text);check(b,'button '+text);return b;};
   const panel=()=>document.querySelector('.pb-ink-favorites-panel');
   const openFavorites=()=>{f.contextEl.querySelector('[aria-label="管理笔收藏"]').click();check(panel(),'favorite dropdown');};
   check(f.contextEl.querySelectorAll('button[data-pb-favorite-id]').length===3&&f.contextEl.textContent.includes('收藏 +1'),'three quick controls plus overflow');
   activeFavoriteView=view;
   f.contextEl.querySelector('button[data-pb-favorite-id="seed-2"]').click();await tick();
   check(f.pen==='fountain'&&favStorage.writes===0,'inactive editor cannot select a favorite');
   activeFavoriteView=f;
   f.contextEl.querySelector('button[data-pb-favorite-id="seed-2"]').click();await tick();
   check(f.pen==='pencil'&&f.color==='#225544'&&f.width===2&&f.ink.style==='dotted','quick favorite applies all saved dimensions');
   check(JSON.stringify(f.book)===bookJson&&favStorage.writes===0&&JSON.stringify(favPlugin.settings.inkProfiles)===JSON.stringify(favoritesBefore),'activation must not write note, settings or globals');
   openFavorites();panel().querySelector('[data-pb-favorite-use="seed-4"]').click();await tick();
   check(f.activePenFavorite.id==='seed-4'&&favStorage.writes===0,'overflow uses the same activation path');
   openFavorites();buttonByText(panel(),'保存当前画笔').click();
   let name=panel().querySelector('input');name.value='标注';
   name.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,isComposing:true}));
   await tick();
   check(favStorage.writes===0&&!panel().textContent.includes('已有同名收藏'),'composing Enter does not submit or validate');
   name.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
   await tick();check(panel().textContent.includes('已有同名收藏')&&favStorage.writes===0,'normal Enter validates existing name');
   const literal='<i>甲</i>';name.value=literal;
   panel().querySelector('[aria-label="保存笔收藏"]').click();await tick();
   const savedFav=favStorage.value.penFavorites[4];
   check(savedFav.name===literal&&panel().textContent.includes(literal)&&!panel().querySelector('i'),'user text is never HTML');
   // Rename only the new saved brush.
   panel().querySelector('[aria-label="重命名：'+literal+'"]').click();
   name=panel().querySelector('input');name.value='新的铅笔';
   panel().querySelector('[aria-label="保存笔收藏"]').click();await tick();
   check(favStorage.value.penFavorites[4].name==='新的铅笔','rename explicitly persisted');
   // Modify the selected favorite draft with the existing pen width toolbar.
   panel().querySelector('[data-pb-favorite-use="'+savedFav.id+'"]').click();await tick();
   f.contextEl.querySelector('[aria-label="笔宽 6"]').click();await tick();
   check(f.width===6&&favStorage.value.penFavorites[4].width===2,'adjusting draft does not overwrite favorite');
   openFavorites();panel().querySelector('[aria-label="用当前画笔覆盖：新的铅笔"]').click();
   buttonByText(panel(),'取消').click();await tick();
   check(favStorage.value.penFavorites[4].width===2,'cancelled overwrite keeps saved settings');
   panel().querySelector('[aria-label="用当前画笔覆盖：新的铅笔"]').click();buttonByText(panel(),'覆盖').click();await tick();
   check(favStorage.value.penFavorites[4].width===6,'explicit overwrite persists current profile');
   panel().querySelector('[aria-label="关闭"]').click();
   const fs=f.surfaces[0],fr=fs.ui.getBoundingClientRect();
   pointer(fs.ui,'pointerdown',35,fr.left+72,fr.top+80,.25);
   pointer(fs.ui,'pointermove',35,fr.left+108,fr.top+93,.62);
   pointer(fs.ui,'pointerup',35,fr.left+135,fr.top+115,0);
   await tick();
   check(fp.items.length===2&&JSON.stringify(fp.items.slice(0,1))===oldJson,'only one new stroke, existing ink exact');
   check(fp.items[1].pen==='pencil'&&fp.items[1].color==='#225544'&&fp.items[1].width===6&&fp.items[1].strokeStyle==='dotted','new stroke only captures chosen profile');
   check(!JSON.stringify(f.book).includes('新的铅笔')&&JSON.stringify(favStorage.value.inkProfiles)===JSON.stringify(favoritesBefore),'notes carry profile but not identity, globals exact');
   openFavorites();panel().querySelector('[aria-label="删除：新的铅笔"]').click();buttonByText(panel(),'删除').click();
   await tick();
   check(favStorage.value.penFavorites.length===4&&f.width===6,'deletion removes favorite but retains today’s brush');
   buttonByText(panel(),'清空所有收藏').click();buttonByText(panel(),'取消').click();await tick();
   check(favStorage.value.penFavorites.length===4,'cancelled reset');
   buttonByText(panel(),'清空所有收藏').click();buttonByText(panel(),'清空').click();await tick();
   check(favStorage.value.penFavorites.length===0,'explicit reset');
   buttonByText(panel(),'返回普通画笔').click();await tick();
   check(f.pen==='fountain'&&f.color==='#334455'&&f.width===4&&!f.contextEl.querySelector('.pb-ink-favorites-strip'),'ordinary draft restored, toolbar uncluttered');
   const reloaded=new PenbookPlugin(app,favStorage);await reloaded.onload();
   check(reloaded.settings.penFavorites.length===0,'reset survived a fresh plugin instance');
   f.contextEl.querySelector('[aria-label="笔"]').click();
   const firstPanel=document.querySelector('.pb-tool-panel');
   check(firstPanel,'actual Pen panel opens with an empty list');
   buttonByText(firstPanel,'笔收藏').click();buttonByText(panel(),'保存当前画笔').click();
   panel().querySelector('input').value='第一支收藏';panel().querySelector('[aria-label="保存笔收藏"]').click();await tick();
   check(favStorage.value.penFavorites[0].name==='第一支收藏','first favorite created from actual Pen panel');
   panel().querySelector('[aria-label="关闭"]').click();

   const noteBeforeTips=JSON.stringify(fp.items);
   f.plugin.settings.inkProfiles.highlighter={...DEFAULT_INK,autoShape:false,style:'dashed',stability:37};
   f.plugin.settings.inkProfiles.ballpoint={...DEFAULT_INK,autoShape:false,style:'dotted',sensitivity:29};
   const legacyTips=JSON.stringify(f.plugin.settings.inkProfiles);
   const penTool=()=>document.querySelector('.pb-tool-panel');
   const buttonByLabel=(parent,name)=>{const b=Array.from(parent.querySelectorAll('button')).find(e=>e.getAttribute('aria-label')===name);check(b,'accessible button '+name);return b;};
   const nibClicks=async(name)=>{buttonByLabel(penTool(),name).click();await tick();};
   const saveCurrent=async(name)=>{
     buttonByText(panel(),'保存当前画笔').click();
     panel().querySelector('input').value=name;
     panel().querySelector('[aria-label="保存笔收藏"]').click();await tick();
     panel().querySelector('[aria-label="关闭"]').click();
   };
   const inkStrokeFor=(pid,x,y)=>{
     const s=f.surfaces[0],r=s.ui.getBoundingClientRect();
     pointer(s.ui,'pointerdown',pid,r.left+x,r.top+y,.26);
     pointer(s.ui,'pointermove',pid,r.left+x+64,r.top+y+2,.72);
     pointer(s.ui,'pointerup',pid,r.left+x+90,r.top+y+4,0);
   };
   // Enter highlighter from ordinary fountain via the real tool button.
   buttonByLabel(f.contextEl,'荧光笔').click();await tick();
   check(f.pen==='highlighter'&&f.currentNib===undefined&&f.ink.style==='dashed','older default highlighter stays implicit');
   buttonByLabel(f.contextEl,'荧光笔').click();await tick();
   check(buttonByLabel(penTool(),'圆头荧光笔').getAttribute('aria-pressed')==='true','legacy starts on round geometry');
   await nibClicks('平头荧光笔');
   check(f.currentNib==='flat'&&f.ink.style==='solid'&&penTool().textContent.includes('只用实线'),'flat is explicit and solid-only');
   const flatPreview=penTool().querySelector('.pb-pen-preview');
   check(flatPreview.getContext('2d').getImageData(0,0,560,180).data.some((v,i)=>i%4===3&&v>0),'real flat palette canvas rendered');
   // Real profile slider: flat stability must persist separately.
   const stability=penTool().querySelector('input[aria-label="画笔稳定性"]');
   check(stability,'flat stability slider');stability.value='57';stability.dispatchEvent(new Event('input',{bubbles:true}));await tick();
   check(favStorage.value.inkNibProfiles.flat.stability===57&&JSON.stringify(favStorage.value.inkProfiles)===legacyTips,'flat storage independent and no profile overwrite');
   await nibClicks('圆头荧光笔');
   check(f.currentNib==='round'&&f.ink.style==='dashed'&&f.ink.stability===37,'round dashed preferences restored');
   await nibClicks('平头荧光笔');check(f.ink.stability===57,'flat profile remembered independently');
   buttonByText(penTool(),'笔收藏').click();await saveCurrent('平头收藏');
   const flat=favStorage.value.penFavorites.find(o=>o.name==='平头收藏');
   check(flat.pen==='highlighter'&&flat.ink.nib==='flat'&&flat.ink.style==='solid','flat favorite explicitly persisted');
   buttonByLabel(f.contextEl,'笔宽与笔画类型').click();await tick();
   const widthPanel=document.querySelector('.pb-popover');
   check(widthPanel.textContent.includes('只用实线')&&!Array.from(widthPanel.querySelectorAll('button')).some(b=>b.textContent.includes('笔画类型')),'width panel explicitly offers no dashed control for flat');
   widthPanel.querySelector('[aria-label="关闭"]').click();
   inkStrokeFor(41,85,170);await tick();
   const flatStroke=fp.items.at(-1);
   check(flatStroke.ink.nib==='flat'&&flatStroke.strokeStyle==='solid','flat profile is serialized only on new stroke');
   const roundClone={...flatStroke,ink:{...flatStroke.ink,nib:'round'}};
   const minX=o=>Math.min(...f.renderer.strokeOutline(o).map(p=>p[0]));
   check(minX(flatStroke)-minX(roundClone)>.65,'actual live brush geometry has flatter start than the same round stroke');
   buttonByLabel(f.contextEl,'笔').click();await tick();
   buttonByLabel(f.contextEl,'笔').click();await tick();
   await nibClicks('圆珠笔');
   check(f.pen==='ballpoint'&&f.currentNib===undefined&&f.ink.style==='dotted','round ballpoint unchanged');
   await nibClicks('啫喱笔');
   const gelPreview=penTool().querySelector('.pb-pen-preview');
   check(f.pen==='ballpoint'&&f.currentNib==='gel'&&f.ink.style==='solid'&&gelPreview.getContext('2d').getImageData(0,0,560,180).data.some((v,i)=>i%4===3&&v>0),'gel profile and real palette rendered separately');
   buttonByText(penTool(),'笔收藏').click();await saveCurrent('啫喱收藏');
   const gel=favStorage.value.penFavorites.find(o=>o.name==='啫喱收藏');
   check(gel.pen==='ballpoint'&&gel.ink.nib==='gel'&&gel.ink.style==='solid','gel favorite explicitly persisted without new Pen enum');
   inkStrokeFor(42,115,220);await tick();
   check(fp.items.at(-1).ink.nib==='gel','gel profile only on its new stroke');
   const newPlugin=new PenbookPlugin(app,favStorage);await newPlugin.onload();f.plugin=newPlugin;f.drawContext();
   f.contextEl.querySelector('button[data-pb-favorite-id="'+flat.id+'"]').click();await tick();
   check(f.currentNib==='flat'&&f.ink.stability===57,'reloaded flat favorite stays flat with saved profile');
   f.contextEl.querySelector('button[data-pb-favorite-id="'+gel.id+'"]').click();await tick();
   check(f.currentNib==='gel'&&f.ink.style==='solid','reloaded gel favorite stays independent');
   f.contextEl.querySelector('button[data-pb-favorite-id="'+favStorage.value.penFavorites[0].id+'"]').click();await tick();
   check(f.currentNib===undefined,'old style-free favorite does not gain a nib marker');
   check(JSON.stringify(fp.items.slice(0,2))===noteBeforeTips&&JSON.stringify(favStorage.value.inkProfiles)===legacyTips,'no earlier item rewrite; separate pen defaults retained');
   f.restoreOrdinaryPen();f.pen='ballpoint';f.penNib=undefined;f.plugin.settings.inkProfiles.ballpoint={...DEFAULT_INK,autoShape:true,fill:true};f.tool='pen';
   f.plugin.settings.scratchErase=true;f.drawPages();await tick();
   const pt=(x,y)=>{const r=f.surfaces[0].sheet.getBoundingClientRect();return [r.left+r.width*x/500,r.top+r.height*y/640];};
   const send=(type,id,x,y)=>pointer(f.surfaces[0].ui,type,id,...pt(x,y),type==='pointerup'?0:.5);
   const history=f.undoStack.length,count=fp.items.length;
   send('pointerdown',76,44,188);send('pointermove',76,90,188);send('pointermove',76,141,188);
   await wait(()=>f.gesture?.holdMarker,'line actually snaps on hold');
   check(fp.items.length===count&&f.undoStack.length===history,'held shape is preview only');
   const beforeDrag=f.gesture.points.length,initial=f.gesture.snapped;
   send('pointermove',76,151,221);await tick();
   check(f.gesture.snapped.shape==='line'&&f.gesture.points.length===beforeDrag&&f.gesture.snapped.w>initial.w&&close(f.gesture.snapped.w/f.gesture.snapped.h,initial.w/initial.h),'active drag scales a line without sampling ink or scratch');
   // Read the preview's alpha coverage normal to the line, away from the marker.
   const previewWidth=(o,s)=>{
     const angle=o.rotation*Math.PI/180,cr=Math.cos(angle),sn=Math.sin(angle),factor=s.ui.width/fp.width;
     const p=([x,y])=>[(o.x+o.w/2+(x*o.w/o.bw-o.w/2)*cr-(y*o.h/o.bh-o.h/2)*sn)*factor,
       (o.y+o.h/2+(x*o.w/o.bw-o.w/2)*sn+(y*o.h/o.bh-o.h/2)*cr)*factor];
     const [a,b]=o.points.map(p),length=Math.hypot(b[0]-a[0],b[1]-a[1]);
     const [x,y,nx,ny]=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[1]-b[1])/length,(b[0]-a[0])/length];
     const ctx=s.ui.getContext('2d'),alpha=(x,y)=>ctx.getImageData(x,y,1,1).data[3]/255;
     let total=0;
     for(let k=-12;k<=12;k+=.125){
       const u=x+k*nx-.5,v=y+k*ny-.5,i=Math.floor(u),j=Math.floor(v),fx=u-i,fy=v-j;
       total+=((1-fy)*((1-fx)*alpha(i,j)+fx*alpha(i+1,j))+fy*((1-fx)*alpha(i,j+1)+fx*alpha(i+1,j+1)))*.125;
     }
     return total/factor;
   };
   check(close(previewWidth(f.gesture.snapped,f.surfaces[0]),f.gesture.snapped.width,.35),'resized and rotated AutoShape stays at the pen width while still held');
   const shown=f.gesture.snapped,stagePosition=[f.stage.scrollLeft,f.stage.scrollTop,f.zoom],captureNode=f.surfaces[0].ui;
   check(shown.rotation>12&&shown.rotation<50,'tangential pen movement visibly rotates the recognized line before release');
   check(close(f.gesture.holdMarker[0],151)&&close(f.gesture.holdMarker[1],221),'the on-canvas pointer follows the event rather than jumping to a geometric handle');
   const events=[];captureNode.addEventListener('pointerup',e=>events.push([e.clientX,e.clientY]),{once:true});
   send('pointermove',76,156,231); // This move has not painted yet.
   send('pointerup',76,167,236);await tick();
   const adjusted=fp.items.at(-1);
   check(fp.items.length===count+1&&f.undoStack.length===history+1&&adjusted===shown&&adjusted.width===initial.width&&!adjusted.fill&&close(adjusted.x+adjusted.w/2,initial.x+initial.w/2)&&close(adjusted.y+adjusted.h/2,initial.y+initial.h/2),'release commits exactly the displayed shape, with one undo');
   check(events.length===1&&close(events[0][0],pt(167,236)[0])&&close(events[0][1],pt(167,236)[1])&&close(f.hover.point[0],167)&&close(f.hover.point[1],236),'release retains the actual cursor event coordinates and fresh canvas cursor');
   check(stagePosition.every((value,i)=>value===[f.stage.scrollLeft,f.stage.scrollTop,f.zoom][i]),'release does not shift the stage or zoom');
   send('pointerdown',77,44,237);send('pointermove',77,147,237);
   await wait(()=>f.gesture?.holdMarker,'second line ready to cancel');
   send('pointercancel',77,147,237);await tick();
   check(!f.gesture&&fp.items.length===count+1&&f.undoStack.length===history+1,'pointer cancel clears preview and commits nothing');
   send('pointerdown',78,44,251);send('pointermove',78,147,251);
   await wait(()=>f.gesture?.holdMarker,'third line ready for save while held');
   await f.finishGesture(true);send('pointerup',78,147,251);await tick();
   check(!f.gesture&&fp.items.length===count+1&&f.undoStack.length===history+1,'save/tool/navigation finish and eventual stray up cannot commit held preview');
   send('pointerdown',79,44,264);send('pointermove',79,147,264);send('pointerup',79,149,264);await tick();
   check(fp.items.at(-1).kind==='stroke','quick release remains ordinary straight ink when hold not elapsed');
   send('pointerdown',80,44,279);send('pointermove',80,146,279);
   await wait(()=>f.gesture?.holdMarker,'shape ready to cancel from keyboard');
   favHost.addEventListener('keydown',e=>f.key(e));
   const esc=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});f.surfaces[0].ui.dispatchEvent(esc);await tick();
   send('pointerup',80,150,280);await tick();
   check(esc.defaultPrevented&&!f.gesture&&fp.items.length===count+2,'actual Escape shortcut cancels held shape and stray release');
   send('pointerdown',81,64,303);send('pointerup',81,64,303);await tick();
   check(fp.items.at(-1).kind==='stroke','short tap is never converted');
   f.pen='highlighter';f.plugin.settings.inkProfiles.highlighter={...DEFAULT_INK,autoShape:true,fill:true};f.width=10;
   send('pointerdown',82,44,317);send('pointermove',82,160,317);
   check(f.gesture?.tool==='pen'&&f.gesture.points.length===2&&f.shapeTimer!==undefined,'highlighter stroke routes two points and schedules hold');
   await wait(()=>f.gesture?.holdMarker,'highlighter snaps without scratch');
   check(!!f.surfaces[0].highlightPreview,'live highlighter still uses multiply overlay');
   send('pointerup',82,163,322);await tick();
   const heldHighlight=fp.items.at(-1);
   check(heldHighlight.pen==='highlighter'&&heldHighlight.shape==='line'&&heldHighlight.opacity===.3&&!heldHighlight.fill&&!f.surfaces[0].highlightPreview,'shape keeps transparent highlighter outline and temporary blend layer clears');
   f.pen='ballpoint';f.plugin.settings.inkProfiles.ballpoint={...DEFAULT_INK,autoShape:true,fill:true};f.width=4;
   f.setTool('shape');
   const arrowButton=f.contextEl.querySelector('[aria-label="箭头"]');
   check(!!arrowButton,'manual arrow still reachable');arrowButton.click();await tick();
   send('pointerdown',84,44,350);send('pointermove',84,145,367);send('pointerup',84,145,367);await tick();
   check(fp.items.at(-1).shape==='arrow','manual arrow still draws unchanged');
   f.contextEl.querySelector('[aria-label="Auto Shape · 自动识别手绘图形"]').click();
   send('pointerdown',85,44,387);send('pointermove',85,145,387);send('pointerup',85,145,387);await tick();
   check(fp.items.at(-1).shape==='line'&&!fp.items.at(-1).fill,'dedicated Auto Shape still fits open lines immediately without fill');
   const sendMouse=(type,id,x,y)=>pointer(f.surfaces[0].ui,type,id,...pt(x,y),type==='pointerup'?0:.5,'mouse');
   for(const z of [.75,1.65]){
     f.zoom=z;f.drawPages();await tick();
     sendMouse('pointerdown',850,50,420);sendMouse('pointermove',850,150,420);
     await wait(()=>f.gesture?.holdMarker,'dedicated Auto Shape also captures held mouse preview');
     const first=f.gesture.snapped,cx=first.x+first.w/2,cy=first.y+first.h/2;
     const dx=f.gesture.holdMarker[0]-cx,dy=f.gesture.holdMarker[1]-cy;
     sendMouse('pointermove',850,cx-dy,cy+dx);await tick();
     const rotated=f.gesture.snapped,track=f.surfaces[0];
     check(rotated.shape==='line'&&close(rotated.rotation,90,1)&&close(rotated.x+rotated.w/2,cx),'fixed-center dedicated rotation at two page zooms: '+JSON.stringify({z,cx,cy,dx,dy,rotated}));
     const pixels=(ctx,x,y)=>ctx.getImageData(Math.round(x),Math.round(y),1,1).data[3];
     const r=track.ui.width/fp.width;
     // The visual frame must show ink on the rotated shaft well away from the cursor.
     check(pixels(track.ui.getContext('2d'),cx*r,(cy-25)*r)>0,'actual preview canvas shows the rotated shaft pixels');
     sendMouse('pointerup',850,105,467);
     check(pixels(track.ui.getContext('2d'),cx*r,(cy-25)*r)>0,'release retains shaft pixels until the persisted vector is painted');
     await tick();
     check(fp.items.at(-1)===rotated&&close(f.hover.point[0],105)&&close(f.hover.point[1],467)&&f.zoom===z,'mouse release preserves visible preview, cursor and page scale');
     const node=track.vectorInk.el.lastElementChild;
     const svgAngle=Number(node?.getAttribute('transform')?.match(/rotate[(]([-0-9.]+)/)?.[1]);
     check(close(svgAngle,rotated.rotation,.001)&&!!node?.querySelector('path')&&track.vectorInk.el.getAttribute('viewBox')==='0 0 500 640','retained vector angle matches painted preview in the same page projection');
   }
   f.zoom=1;f.drawPages();await tick();
   f.contextEl.querySelector('[aria-label="图形设置"]').click();await tick();
   const togglePanel=document.querySelector('.pb-popover');
   const holdToggle=togglePanel.querySelector('[aria-label="书写时停笔识别图形"]');
   check(holdToggle.checked,'real settings exposes enabled hold switch');
   holdToggle.click();await tick();togglePanel.querySelector('[aria-label="关闭"]').click();
   check(favStorage.value.inkProfiles.ballpoint.autoShape===false,'settings callback persists disabled mode');
   f.setTool('pen');await tick();
   send('pointerdown',86,44,398);send('pointermove',86,147,398);
   await new Promise(ok=>setTimeout(ok,610));
   check(!f.gesture.holdShape,'disabled option leaves a clean held line in ink mode');
   send('pointerup',86,147,398);await tick();
   check(fp.items.at(-1).kind==='stroke','opted-out pen writes ordinary ink');
   f.setTool('shape');f.contextEl.querySelector('[aria-label="图形设置"]').click();await tick();
   const reenable=document.querySelector('.pb-popover');reenable.querySelector('[aria-label="书写时停笔识别图形"]').click();await tick();reenable.querySelector('[aria-label="关闭"]').click();
   f.setTool('pen');await tick();
   f.contextEl.querySelector('[aria-label="放大书写"]').click();await tick();
   const holdLens=f.root.querySelector('.pb-zoom-pane'),holdVector=holdLens.querySelector('.pb-zoom-vector');
   const lr=holdVector.getBoundingClientRect(),lx=lr.left+lr.width*.22,ly=lr.top+lr.height*.4;
   pointer(holdLens,'pointerdown',83,lx,ly);pointer(holdLens,'pointermove',83,lx+118,ly);
   await wait(()=>f.gesture?.holdMarker,'lens holds existing same gesture pipeline');
   const lensInitial=f.gesture.snapped;
   const guideMarker=holdLens.querySelector('.pb-held-shape-marker');
   check(!guideMarker.classList.contains('pb-zoom-hidden')&&Number(guideMarker.getAttribute('r'))>0,'lens shows live handle in its viewport');
   const lensBox=holdVector.getAttribute('viewBox');
   const rx=lr.left+.95*lr.width,ry=ly+34;
   const area=f.writingZoom.strokeArea,viewport=f.writingZoom.strokeViewport,lines=f.writingZoom.lines;
   check(!!nextWritingArea(area,fp.width,fp.height,lines,area.x+(rx-viewport.left)*area.w/viewport.width,area.y+(ry-viewport.top)*area.h/viewport.height,f.writingZoom.lineY),'fixture really is in the auto-follow zone for ordinary ink');
   pointer(holdLens,'pointermove',83,rx,ry);await tick();
   const lensShown=f.gesture.snapped;
   check(lensShown.rotation>0&&lensShown.w>lensInitial.w,'the lens previews rotation and scaling before release');
   pointer(holdLens,'pointerup',83,rx,ry,0);await tick();
   check(fp.items.at(-1)===lensShown&&close(fp.items.at(-1).x+fp.items.at(-1).w/2,lensInitial.x+lensInitial.w/2)&&guideMarker.classList.contains('pb-zoom-hidden'),'lens commits the displayed frame once and clears handle');
   check(holdVector.getAttribute('viewBox')===lensBox,'held shape ending in the follow zone does not pan or reset the lens');
   const lensCount=fp.items.length,undoCount=f.undoStack.length;
   pointer(holdLens,'pointerdown',87,lx,ly);pointer(holdLens,'pointermove',87,lx+120,ly);
   await wait(()=>f.gesture?.holdMarker,'lens hold before Escape');
   holdLens.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await tick();
   pointer(holdLens,'pointerup',87,lx+138,ly+37,0);await tick();
   check(!f.gesture&&fp.items.length===lensCount&&f.undoStack.length===undoCount&&guideMarker.classList.contains('pb-zoom-hidden'),'lens Escape retires pointer capture and preview without writes');
   f.render=()=>{};await f.undo();
   check(f.book.pages[0].items.length===lensCount-1&&f.undoStack.length===undoCount-1,'one undo removes the complete adjusted shape');

   f.destroyWritingZoom();f.setTool('shape');f.automaticShape=true;f.drawPages();f.stage.scrollTop=0;
   await wait(()=>f.surfaces[0]?.visible&&f.surfaces[0].ui.width>1,'surface ready for browser-native mouse');
   await tick();await tick();
   HTMLElement.prototype.setPointerCapture=capturePointer;
   const nativeSurface=f.surfaces[0],box=nativeSurface.ui.getBoundingClientRect();
   const [x,y]=[Math.round(box.left+65),Math.round(box.top+100)];
   check(document.elementFromPoint(x,y)===nativeSurface.ui&&document.elementFromPoint(x+125,y)===nativeSurface.ui,'trusted mouse targets the visible canvas');
   const realEvents=[];const mutations=new MutationObserver(entries=>{for(const entry of entries)if([...entry.removedNodes].some(n=>n===nativeSurface.ui))realEvents.push(['canvas detached']);});
   mutations.observe(f.stage,{subtree:true,childList:true});
   for(const name of ['pointerdown','pointermove','pointerup','gotpointercapture','lostpointercapture'])nativeSurface.ui.addEventListener(name,e=>realEvents.push([e.type,e.isTrusted,e.clientX,e.clientY,e.button,e.buttons,e.pointerId]));
   const mouse=async(type,x,y)=>{
     const r=await fetch('/mouse',{method:'POST',body:JSON.stringify({type,x,y})});
     check(r.ok,await r.text());
   };
   const nativePage=f.book.pages[0],nativeCount=nativePage.items.length;
   await mouse('mousePressed',x,y);
   check(f.gesture?.tool==='shape'&&nativeSurface.ui.hasPointerCapture(f.gesture.pointer),'pointer capture requested on press: '+JSON.stringify(realEvents));
   await mouse('mouseDragged',x+125,y);
   try{await wait(()=>f.gesture?.holdMarker,'trusted mouse reaches held pose');}
   catch(error){throw Error(String(error)+' '+JSON.stringify({realEvents,x,y,active:f.gesture&&{tool:f.gesture.tool,points:f.gesture.points},auto:f.automaticShape,tool:f.tool,quick:f.quickMode,connector:f.connectorMode,tracked:f.page.id,native:nativeSurface.page.id}));}
   check(nativeSurface.ui.hasPointerCapture(f.gesture.pointer),'browser actually captured mouse during hold');
   await mouse('mouseDragged',x+135,y+56);await tick();
   const nativeHeld=f.gesture.heldShown;check(nativeHeld?.rotation>26,'trusted mouse rotates captured draw-and-hold preview');
   await mouse('mouseReleased',x+135,y+56);await tick();
   check(nativePage.items.length===nativeCount+1&&nativePage.items.at(-1)===nativeHeld,'trusted mouse keeps the exact preview');
   check(realEvents.some(e=>e[0]==='pointerup'&&e[1]&&e[2]===x+135&&e[3]===y+56)&&realEvents.some(e=>e[0]==='lostpointercapture'&&e[1])&&!document.pointerLockElement,'native pointer release is unchanged and capture ends without pointer lock');
   mutations.disconnect();
   f.releaseSurfaces();await f.pdfs.clear();
   }
 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-zoom-'));
let result;const done=new Promise(ok=>result=ok);
let client,serial=0;
async function nativeMouse({type,x,y}){
  assert(['mousePressed','mouseDragged','mouseReleased'].includes(type)&&Number.isFinite(x)&&Number.isFinite(y));
  const [port]=String(await readFile(join(dir,'profile','DevToolsActivePort'),'utf8')).split('\n');
  if(!client){
    const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    const browserPage=pages.find(p=>p.type==='page'&&p.url==='http://127.0.0.1:'+server.address().port+'/');
    assert(browserPage,'test page DevTools target');
    client=new WebSocket(browserPage.webSocketDebuggerUrl);
    await new Promise((ok,fail)=>{client.addEventListener('open',ok,{once:true});client.addEventListener('error',fail,{once:true});});
  }
  const id=++serial,down=type!=='mouseReleased',drag=type==='mouseDragged';
  await new Promise((ok,fail)=>{
    const stop=()=>{clearTimeout(timeout);client.removeEventListener('message',reply);};
    const timeout=setTimeout(()=>{stop();fail(Error('CDP mouse timeout'));},2000);
    const reply=e=>{const msg=JSON.parse(e.data);if(msg.id!==id)return;stop();if(msg.error)fail(Error(msg.error.message));else ok();};
    client.addEventListener('message',reply);
    client.send(JSON.stringify({id,method:'Input.dispatchMouseEvent',params:{type:drag?'mouseMoved':type,x,y,button:'left',buttons:down?1:0,clickCount:drag?0:1}}));
  });
}
const server=createServer(async(req,res)=>{
  if(req.url==='/mouse'&&req.method==='POST'){
    try{const chunks=[];for await(const chunk of req)chunks.push(chunk);await nativeMouse(JSON.parse(Buffer.concat(chunks).toString()));res.end('ok');}
    catch(error){res.writeHead(500).end(String(error));}
    return;
  }
  if(req.url==='/result'){const chunks=[];for await(const chunk of req)chunks.push(chunk);result(Buffer.concat(chunks).toString());res.end('ok');return;}
  if(req.url==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.contents);return;}
  if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(styles);return;}
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><script defer src="/test.js"></script>');return;}
  res.writeHead(404).end();
});
try{
  await new Promise((ok,fail)=>{server.on('error',fail);server.listen(0,'127.0.0.1',ok);});
  const url='http://127.0.0.1:'+server.address().port+'/';
  const proc=spawn(browser,['--headless','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-component-update','--disable-sync','--no-proxy-server','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),60000))]),'pass');}
  finally{clearTimeout(stop);client?.close();proc.kill();await closed.catch(()=>{});}
  console.log('PASS Mac headless Chromium: real view, single vector/PDF display source, original-page coordinates, pressure, one undo action, cancel, pan/zoom/resize, configured margins and line height, optional guides, persisted plugin settings, last-row guard, main/lens ruler edge, body and angle controls, plus actual named-pen favorite toolbar, IME, palette nib previews, scoped profiles/settings, one-stroke isolation, and painted AutoShape fixed stroke width and rotation with real mouse capture and synthetic pen, unchanged release coordinates/projection across zooms, timed hold and cancellation on page and lens.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
