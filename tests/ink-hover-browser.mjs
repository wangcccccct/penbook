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
if(!browser){console.log('Skip ink hover browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export const getLanguage=()=>globalThis.penbookInkTestLocale??'zh-CN';
    export class FileView {constructor(leaf){this.app=leaf.app;this.contentEl=leaf.contentEl;}register(){}registerEvent(){}registerDomEvent(el,t,fn){el.addEventListener(t,fn);}}
    export class Scope {register(){}}
    export class Notice {constructor(s){throw Error(s)}}
    export class Plugin {
      constructor(app,storage){this.app=app;this.storage=storage;}
      async loadData(){return structuredClone(this.storage.value);}
      async saveData(value){this.storage.value=structuredClone(value);this.storage.writes++;}
      registerView(){} registerExtensions(){} addRibbonIcon(){} addCommand(){} registerEvent(){}
      registerObsidianProtocolHandler(){} registerMarkdownCodeBlockProcessor(){} addSettingTab(tab){this.testTab=tab;}
    }
    export class Modal{constructor(app){this.app=app;this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');this.contentEl.className='modal';this.modalEl=this.contentEl;}
      open(){document.body.append(this.titleEl,this.contentEl);this.onOpen();}close(){this.onClose();this.titleEl.remove();this.contentEl.remove();}} export class PluginSettingTab{}
    export class Setting{
      constructor(host){this.row=host.createDiv();this.controlEl=this.row.createDiv();}
      setName(name){this.name=name;this.row.createSpan({text:name});return this;}
      addButton(fn){const input=this.row.createEl('button');const f={setButtonText(v){input.textContent=v;return f;},setCta(){return f;},onClick(v){input.onclick=v;return f;}};fn(f);return this;}
      addText(fn){const inputEl=this.row.createEl('input',{attr:{'aria-label':this.name}});const f={inputEl,setValue(v){inputEl.value=v;return f;},onChange(cb){inputEl.oninput=()=>cb(inputEl.value);return f;}};fn(f);return this;}
      addDropdown(fn){const b={addOptions(){return b;},setValue(){return b;},onChange(){return b;}};fn(b);return this;}
      addToggle(fn){const input=this.row.createEl('input',{attr:{type:'checkbox','aria-label':this.name}});
        const field={setValue(value){input.checked=value;return field;},onChange(cb){input.onchange=()=>cb(input.checked);return field;}};
        fn(field);return this;}
    }
    export class SecretComponent{} export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {roundPenContact,shortBallpoint} from './src/ballpoint-tap';
 import {PEN_ICONS} from './src/icons';
 import {PenbookView} from './src/view'; import {item,newPage} from './src/model';
 import {widthInMm,mmToDocumentWidth} from './src/pen-width';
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

 const testPixels=(ctx,x=0,y=0,w=ctx.canvas.width,h=ctx.canvas.height,min=2)=>{
   const rgba=ctx.getImageData(x,y,w,h).data, mask=new Float32Array(w*h);
   let x0=w,y0=h,x1=-1,y1=-1,total=0;
   for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){
     const i=yy*w+xx,alpha=rgba[4*i+3];if(alpha<min)continue;
     mask[i]=alpha/255;x0=Math.min(x0,xx);y0=Math.min(y0,yy);x1=Math.max(x1,xx);y1=Math.max(y1,yy);total+=alpha/255;
   }
   return {mask,w:x1-x0+1,h:y1-y0+1,x:(x1+x0)/2,y:(y1+y0)/2,total};
 };
 const compare=(a,b)=>{
   let intersection=0,union=0;
   for(let i=0;i<a.mask.length;i++){
     intersection+=Math.min(a.mask[i],b.mask[i]);union+=Math.max(a.mask[i],b.mask[i]);
   }
   return intersection/union;
 };
 const run=async()=>{
   let current;const handlers=new Map();
   const app={scope:{},workspace:{on(type,cb){handlers.set(type,cb);},getActiveViewOfType:()=>current},vault:{on:()=>{}},loadLocalStorage:()=>null},content=el('div');
   content.style.cssText='width:980px;height:780px;--interactive-accent:blue;--text-muted:#666;--background-primary:white';document.body.append(content);
   const plugin=new PenbookPlugin(app,{value:{},writes:0});await plugin.onload();
   const view=new PenbookView({app,contentEl:content},plugin);current=view;view.drawSidebar=()=>{};view.valid=true;
   await view.onOpen();
   view.book.pages=Array.from({length:4},()=>Object.assign(newPage('blank'),{width:620,height:780}));
   view.zoom=1;view.layout='continuous';view.render();await tick();
   const surfaceAt=(x,y)=>view.surfaces.find(s=>s.ui===document.elementFromPoint(x,y));
   const tooltip=()=>document.querySelector('.pb-ink-hover');
   const center=(fallback)=>{
      const tip=tooltip();
      if(tip){const r=tip.getBoundingClientRect(),ink=testPixels(tip.getContext('2d'));return !tip.hidden&&ink.total>0?{x:r.x+r.width/2,y:r.y+r.height/2}:undefined;}
      const old=fallback.ui,r=old.getBoundingClientRect(),pts=testPixels(old.getContext('2d'));
      return pts.total>0?{x:r.x+pts.x*r.width/old.width,y:r.y+pts.y*r.height/old.height}:undefined;
   };
   const p={x:460,y:340};
   const native=async(type,data)=>{const q=await fetch('/native',{method:'POST',body:JSON.stringify({type,data})});check(q.ok,await q.text());await tick();};
   const before=surfaceAt(p.x,p.y);check(before,'first paper surface');
   await wait(()=>before.backgroundReady,'paper ready');
   await native('mouseMoved',p);
   const at=center(before);
   check(at&&close(at.x,p.x,2)&&close(at.y,p.y,2),'initial pen tip at mouse '+JSON.stringify(at));
   const stages=[],previousPages=[];
   for(const deltaY of [90,126,109,112,160,145]){
     const prior=view.stage.scrollTop,priorZoom=view.zoom;
     await native('mouseWheel',{...p,deltaX:0,deltaY});
     await wait(()=>view.stage.scrollTop>prior,'native plain wheel scroll advances page');await tick();
     check(view.zoom===priorZoom,'ordinary wheel must not zoom');
     const page=surfaceAt(p.x,p.y),live=center(page??before);
     stages.push({top:view.stage.scrollTop,page:page?.page.id,live});
     if(page){
       previousPages.push(page.page.id);
       check(live&&close(live.x,p.x,.75)&&close(live.y,p.y,.75),'stationary pen tip drifted after plain wheel '+JSON.stringify(stages));
     }else check(!live,'ink-hover visible over a gap '+JSON.stringify(stages));
   }
   check(new Set(previousPages).size>=2,'swept more than one page');
   check(view.book.pages.every(q=>!q.items.length),'scroll does not create ink');
   const cross=view.surfaces.find(s=>s.page===view.book.pages[1]);
   const gapY=cross.sheet.getBoundingClientRect().top-10;
   view.stage.scrollTop+=gapY-p.y;await tick();
   check(!surfaceAt(p.x,p.y)&&tooltip().hidden,'hidden in interpage gap without pointer motion');
   view.stage.scrollTop+=36;await tick();
   check(surfaceAt(p.x,p.y)&&!tooltip().hidden,'restores on next sheet without pointer motion');
   await native('mouseMoved',{x:6,y:8});check(tooltip().hidden,'hidden when pointer leaves stage');
   const fitO=async(zoom,pen,nib,width,pressure)=>{
     view.zoom=zoom;view.layout='continuous';view.drawPages();view.goTo(0,'instant');view.setTool('pen');
     view.pen=pen;Object.assign(view.ink,{nib,style:'solid',sensitivity:62,stability:0,flatness:pen==='fountain'?48:0,straight:false});view.width=width;
     await tick();
     const stage=view.stage.getBoundingClientRect(),s=view.surfaces[0],box=s.sheet.getBoundingClientRect();
     const x=Math.round(Math.max(stage.left,box.left)+165),y=Math.round(Math.max(stage.top,box.top)+115);
     check(surfaceAt(x,y)===s,'paper nib sample '+JSON.stringify({x,y,pen,zoom}));await wait(()=>s.visible&&s.ui.width>1,'sample surface ready');
     if(pressure===undefined)await native('mouseMoved',{x,y});else{pointer(s.ui,'pointermove',102,x,y,pressure,'pen');await tick();}
     const c=tooltip(),hover=testPixels(c.getContext('2d')),css=c.getBoundingClientRect().width/c.width;
     check(!c.hidden&&hover.total>0,'paint tip '+pen);
     const count=s.page.items.length;
     pointer(s.ui,'pointerdown',102,x,y,pressure??.5,'pen');
     check(c.hidden,'idle mark hidden during contact');
     const mark=view.gesture?.penPreview,ctx=el('canvas').getContext('2d');
     check(mark&&mark.pen===pen,'paint actual brush on pointerdown');
     const pos=view.gesture.points[0];
     ctx.canvas.width=c.width;ctx.canvas.height=c.height;
     ctx.translate(c.width/2,c.height/2);ctx.scale(zoom/css,zoom/css);ctx.translate(-pos[0],-pos[1]);view.renderer.draw(ctx,mark);
     const drawn=testPixels(ctx);check(Math.abs(hover.w-drawn.w)<=1&&Math.abs(hover.h-drawn.h)<=1&&compare(hover,drawn)>.985,
        'same pen footprint (both axes and texture) '+JSON.stringify({pen,nib,width,zoom,hover:[hover.w,hover.h],dab:[drawn.w,drawn.h],overlap:compare(hover,drawn)}));
     const ui=s.ui.getContext('2d'),paintSize=ui.canvas.width/s.page.width;
     const visible=pen==='highlighter'?s.highlightPreview.getContext('2d'):ui;
     const pix=visible.getImageData(Math.round(pos[0]*paintSize),Math.round(pos[1]*paintSize),1,1).data[3];
     check(pix>0,'canvas actual live first dab '+pen);
     pointer(s.ui,'pointerup',102,x,y,0,'pen');await tick();
     check(s.page.items.length===count+1&&s.page.items.at(-1).width===width,'paste no extra mark and same width');
     if(!c.hidden)check(c.getBoundingClientRect().width===0,'no duplicate tip over last committed mark');
     return [hover.w*css,hover.h*css];
   };
   const sizes=[];
   for(const [zoom,pen,nib,width,pressure] of [[.8,'ballpoint','round',3],[1.4,'ballpoint','gel',12],[1.3,'fountain','round',12],[1.2,'pencil','round',14],[2.2,'pencil','round',14],[.9,'highlighter','flat',15],[1.75,'highlighter','round',15],[1.1,'fountain','round',9,.23],[1.1,'fountain','round',9,.85]])
     sizes.push([pen,zoom,await fitO(zoom,pen,nib,width,pressure)]);
   check(sizes.at(-1)[2][0]>sizes.at(-2)[2][0],'real pressure range affects initial dab, not a fixed circle');
   view.width=9;view.zoom=1.3;view.drawPages();view.goTo(0,'instant');await tick();
   const s=view.surfaces[0],box=s.sheet.getBoundingClientRect();
   const activeAt=(x,y)=>[Math.max(box.left,view.stage.getBoundingClientRect().left)+x,Math.max(box.top,view.stage.getBoundingClientRect().top)+y];
   const frameMask=(c)=>testPixels(c.getContext('2d'));
   const paintObject=(o,c)=>{
     const context=el('canvas').getContext('2d');context.canvas.width=c.width;context.canvas.height=c.height;
     context.scale(c.width/s.page.width,c.height/s.page.height);view.renderer.draw(context,o);return frameMask(context.canvas);
   };
   const svgObject=async(o,c)=>{
     const ink=s.sheet.querySelector('.pb-vector-ink'),svg=ink.cloneNode(true);
     svg.setAttribute('width',String(c.width));svg.setAttribute('height',String(c.height));svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
     const index=s.page.items.indexOf(o);
     check(svg.children.length===s.page.items.length&&index>=0,'actual persisted vector layer');
     for(const [i,child] of [...svg.children].entries())if(i!==index)child.remove();
     check(svg.children.length===1,'one actual persisted SVG node for '+o.pen);
     const blobUrl=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
     try{const img=new Image();img.src=blobUrl;await img.decode();const d=el('canvas');d.width=c.width;d.height=c.height;d.getContext('2d').drawImage(img,0,0);return frameMask(d);}
     finally{URL.revokeObjectURL(blobUrl);}
   };
   const liveScores=[];
   for(const [pen,nib,straight,style] of [['ballpoint','gel',false,'solid'],['pencil','round',false,'solid'],['fountain','round',false,'dashed'],['brush','round',true,'solid'],['highlighter','flat',true,'solid'],['highlighter','round',false,'solid']]){
     view.pen=pen;Object.assign(view.ink,{nib,style,straight,flatness:0});const beforeN=s.page.items.length;view.automaticShape=false;
     const [x,y]=activeAt(208,150),points=[[x+36,y-10],[x+74,y+56],[x+112,y+20]];
     pointer(s.ui,'pointerdown',115,x,y,.22,'pen');
     for(const [x2,y2] of points)pointer(s.ui,'pointermove',115,x2,y2,.69,'pen');await tick();
     const g=view.gesture,live=g.penPreview,c=s.highlightPreview??s.ui,liveInk=frameMask(c),dimensions={width:c.width,height:c.height};
     check(liveInk.total>0&&live,'actual pre-lift paint '+pen);
     const last=points.at(-1);pointer(s.ui,'pointerup',115,...last,0,'pen');await tick();
     const persisted=s.page.items.at(-1),actual=paintObject(persisted,dimensions),score=compare(liveInk,actual);
     check(s.page.items.length===beforeN+1&&persisted.pen===pen&&JSON.stringify(live.points)===JSON.stringify(persisted.points)&&score>.997,'preview vs commit '+JSON.stringify({pen,straight,style,score}));
     const committedSVG=await svgObject(persisted,dimensions),renderScore=compare(actual,committedSVG);
     check(renderScore>.97,'actual persisted SVG same ink '+JSON.stringify({pen,style,renderScore}));
     liveScores.push([pen,style,Boolean(straight),score,renderScore]);
     if(straight)check(persisted.points.length===2,'straight rendered as actual straight from first preview');
   }
   view.pen='fountain';view.penNib=undefined;view.drawContext();view.width=11.2;
   const strokePresetButtons=()=>[...view.contextEl.querySelectorAll('.pb-width-sample')];
   const presetLabels=()=>strokePresetButtons().map(b=>b.getAttribute('aria-label'));
   check(JSON.stringify(presetLabels())===JSON.stringify([1.5,3,6].map(w=>'笔宽 '+widthInMm(w))),'ordinary built-in presets unchanged');
   const highlight=view.contextEl.querySelector('[aria-label="荧光笔"]');check(highlight,'real marker toolbar button');highlight.click();await tick();
   check(view.pen==='highlighter'&&view.currentNib==='flat','new marker selection defaults to rectangular flat nib');
   check(view.width===11.2&&view.book.pages[0].items[0].width===3,'custom active width and existing strokes did not migrate or scale');
   check(JSON.stringify(presetLabels())===JSON.stringify([4.5,9,18].map(w=>'笔宽 '+widthInMm(w))),'actual highlighter toolbar labels show all tripled presets');
   const measured=[];
   for(const [i,w] of [4.5,9,18].entries()){
     const b=strokePresetButtons()[i];
     check(parseFloat(b.querySelector('span').style.height)===w,'preset swatch uses the actual width '+w);
     b.click();await wait(()=>view.width===w,'actual width button changed model setting');
     check(strokePresetButtons()[i].getAttribute('aria-pressed')==='true','preset becomes selected');
     const [px,py]=activeAt(255,330+i*45);
     await native('mouseMoved',{x:px,y:py});
     const tip=tooltip(),preview=testPixels(tip.getContext('2d')),tipScale=tip.getBoundingClientRect().width/tip.width;
     check(!tip.hidden&&Math.abs(preview.h*tipScale-w*view.zoom)<2,'cursor shows actual width at this zoom');
     const old=s.page.items.length;
     pointer(s.ui,'pointerdown',197,px,py,.5,'pen');pointer(s.ui,'pointermove',197,px+92,py,.5,'pen');
     await tick();
     check(view.gesture.penPreview.width===w&&view.gesture.penPreview.opacity===.3,'live marker preview uses chosen width without altering blend');
     pointer(s.ui,'pointerup',197,px+92,py,0,'pen');await tick();
     check(s.page.items.length===old+1&&s.page.items.at(-1).width===w&&s.page.items.at(-1).opacity===.3,'committed marker preserves width and translucency');
     measured.push([w,preview.h*tipScale]);
   }
   const [x,y]=activeAt(260,260),motion=[[x+65,y],[x+85,y+48],[x+85,y+21],[x+70,y-10]];
   const beforeRect=s.page.items.length;pointer(s.ui,'pointerdown',795,x,y,.65,'pen');
   for(const next of motion){pointer(s.ui,'pointermove',795,...next,.65,'pen');await tick();}
   const draft=view.gesture.penPreview,layer=s.highlightPreview,ink=frameMask(layer),size={width:layer.width,height:layer.height};
   check(draft.rectHighlighter&&ink.total>25,'actual live rectangular highlighter through a curve and reversal');
   pointer(s.ui,'pointerup',795,...motion.at(-1),0,'pen');await tick();
   const mark=s.page.items.at(-1),prepared=paintObject(mark,size);
   check(s.page.items.length===beforeRect+1&&compare(ink,prepared)>.997&&compare(prepared,await svgObject(mark,size))>.97,'one sweep geometry for rectangular live preview, saved stroke and SVG after release');
   const widthButton=()=>view.contextEl.querySelector('[aria-label="笔宽与笔画类型"]');
   const pane=()=>document.querySelector('.pb-popover:not([inert])');
   check(widthButton(),'actual width control in pen toolbar');
   view.penPanel(widthButton());
   const preview=()=>pane().querySelector('canvas.pb-pen-preview').toDataURL();
   const nibSample=preview();pane().querySelector('[aria-label="关闭"]').click();
   widthButton().click();check(preview()===nibSample,'pen and width panels render the same actual nib sample');const width=pane().querySelector('input[type=number]');
   check(width.value==='4.76'&&pane().querySelector('input[type=range]').getAttribute('aria-valuetext')==='4.76 mm','numeric width from exact 18 legacy units');
   check(view.width===18,'reading the rounded mm label does not mutate selected width');
   width.value='2.25';width.dispatchEvent(new Event('change',{bubbles:true}));
   check(close(view.width,mmToDocumentWidth(2.25),1e-6)&&pane().textContent.includes('mm')&&preview()!==nibSample,'manual mm input changes the rendered stroke');
   pane().querySelector('[aria-label="关闭"]').click();
   const settingsRoot=content.createDiv();
   const defaultRow=plugin.testTab.getSettingDefinitions()[0].items.find(o=>o.name==='默认笔宽');defaultRow.render({controlEl:settingsRoot});
   const defaultWidth=settingsRoot.querySelector('input[type=number]');
   check(defaultWidth.value===widthInMm(plugin.settings.penWidth).split(' ')[0],'default width in app settings also uses mm');
   defaultWidth.value='1.25';defaultWidth.dispatchEvent(new Event('change'));await tick();
   check(close(plugin.storage.value.penWidth,mmToDocumentWidth(1.25),1e-6),'default mm input persists document unit without changing file format');
   settingsRoot.remove();
   const nib=()=>view.contextEl.querySelector('[aria-label="'+(globalThis.penbookInkTestLocale==='en'?'Highlighter':'荧光笔')+'"]');
   for(const locale of ['zh-CN','en']){
     globalThis.penbookInkTestLocale=locale;view.drawContext();nib().click();await tick();
     const p=pane(),entry=()=>p.querySelector('button[data-pb-align-entry]');
     const caption=locale==='en'?'Draw and align':'绘制并对齐';
     check(entry()?.textContent===caption&&!p.querySelector('details')&&p.querySelectorAll('input[type=checkbox]').length===2,'root shows two flow switches and a navigation row');
     for(let loop=0;loop<3;loop++){
       entry().click();await tick();const back=p.querySelector('.pb-panel-header button');
       check(pane()===p&&p.querySelector('h3').textContent===caption&&!entry()&&!p.querySelector('canvas')&&p.querySelectorAll('input[type=checkbox]').length===2,'alignment is a separate screen with just its two switches');
       check(document.activeElement===back,'subpage focuses back');
       back.click();await tick();
       check(document.activeElement===entry()&&p.querySelector('canvas')&&p.querySelectorAll('input[type=checkbox]').length===2,'back restores page and focus');
     }
     const tipButtons=[...p.querySelectorAll('.pb-nib-cards button')];
     const labels=locale==='en'?['Round tip','Flat tip']:['圆头','平头'];
     check(tipButtons.map(b=>b.textContent).join()===labels.join()&&!p.querySelector('.pb-panel-note'),'nib buttons show names only');
     for(const button of tipButtons){
       const size=button.getBoundingClientRect(),contentWidth=Math.max(...[...button.children].map(el=>el.getBoundingClientRect().width));
       check(size.width-contentWidth<36&&size.height<47,'button sized to nib preview and label '+JSON.stringify({size,contentWidth}));
     }
     tipButtons[0].click();await wait(()=>view.currentNib==='round','round choice still functional');
     pane().querySelector('.pb-nib-cards button:last-child').click();await wait(()=>view.currentNib==='flat','flat choice still functional');
     pane().querySelector('.pb-panel-icon').click();
   }
   globalThis.penbookInkTestLocale='zh-CN';
   {
   view.pen='fountain';view.penNib=undefined;view.drawContext();
   const top=()=>view.toolbar.querySelector('[data-pb-writing-tool="pen"]');
   const bottom=()=>view.contextEl.querySelector('[data-pb-ordinary-pen]');
   const iconOf=b=>b?.querySelector('svg path')?.getAttribute('d');
   check(iconOf(top())===PEN_ICONS.fountain&&iconOf(bottom())===PEN_ICONS.fountain,'fountain icon remains in both writing slots');
   top().click();await tick();
   const entry=label=>document.querySelector('.pb-popover:not([inert]) .pb-choice-cards button[aria-label="'+label+'"]');
   check(iconOf(entry('圆珠笔'))===PEN_ICONS.ballpoint&&PEN_ICONS.ballpoint!==PEN_ICONS.fountain,'menu ballpoint icon is distinct');
   entry('圆珠笔').click();await wait(()=>view.pen==='ballpoint','real menu selects ballpoint');
   check(iconOf(top())===PEN_ICONS.ballpoint&&iconOf(bottom())===PEN_ICONS.ballpoint&&top().getAttribute('aria-label')==='圆珠笔','ballpoint icons and top accessible name update without replacing the popover anchor');
   document.querySelector('.pb-popover:not([inert]) [aria-label="关闭"]').click();await tick();
   view.width=12;view.ink.straight=false;view.ink.style='solid';
   const [px,py]=activeAt(340,205);await native('mouseMoved',{x:px,y:py});
   const tip=tooltip(),hover=frameMask(tip),tipScale=tip.getBoundingClientRect().width/tip.width;
   check(Math.abs(hover.w-hover.h)<=1&&Math.abs(hover.w*tipScale-view.zoom*12)<1.7,'hover has equal axes at actual pen width');
   pointer(s.ui,'pointerdown',1994,px,py,.8,'pen');await tick();
   const down=frameMask(s.ui);
   pointer(s.ui,'pointermove',1994,px+.18,py-.11,.32,'pen');await tick();
   check(compare(down,frameMask(s.ui))>.999,'subpixel jitter does not turn the live dot into a cap');
   pointer(s.ui,'pointerup',1994,px+.16,py-.05,0,'pen');await tick();
   const dab=s.page.items.at(-1),dabSVG=inkNode();
   function inkNode(){return s.vectorInk.el.querySelectorAll('ellipse').item(s.vectorInk.el.querySelectorAll('ellipse').length-1);}
   check(dab.pen==='ballpoint'&&dab.width===12&&dabSVG?.getAttribute('rx')==='6'&&dabSVG?.getAttribute('ry')==='6'&&compare(down,paintObject(dab,s.ui))>.998,'unchanged solid circle at release and exact SVG radius');
   for(const [w,length,dx,dy] of [[1.5,2.1,1,.25],[1.5,1,.3,1],[3,1,-1,.2],[.5,2.7,1,1]]){
     view.width=w;
     const [x,y]=activeAt(343,215),factor=view.zoom*length/Math.hypot(dx,dy),end={x:x+dx*factor,y:y+dy*factor};
     await native('mouseMoved',{x,y});await native('mousePressed',{x,y,button:'left',buttons:1,clickCount:1});await native('mouseMoved',{...end,buttons:1});
     const preview=frameMask(s.ui);
     await native('mouseReleased',{...end,button:'left',buttons:0,clickCount:1});
     const o=s.page.items.at(-1),rounded=shortBallpoint(o),commit=paintObject(o,s.ui);
     check(rounded&&Math.abs(Math.hypot(rounded.vertices.at(-1)[0]-rounded.vertices[0][0],rounded.vertices.at(-1)[1]-rounded.vertices[0][1])-length)<.13&&compare(preview,commit)>.98,'fractional native mouse short line keeps the real centers and rounded preview at '+JSON.stringify({zoom:view.zoom,w,length,dx,dy,rounded,preview:preview.total,commit:commit.total,iou:compare(preview,commit)}));
   }

   // Browser-native down/up and fractional contact jitter. In particular a
   // small pressure-sensitive dab formerly had a directionful diagonal edge.
   const dots=[];
   for(const [pen,nib,width,sensitivity,force,straight] of [
     ['ballpoint',undefined,12,50,0,false],['ballpoint','gel',2,83,.15,false],
     ['fountain',undefined,2,32,.15,false],['fountain',undefined,12,32,.7,true],
     ['brush',undefined,8,32,.23,false],
   ]){
     check(await view.choosePenNib(pen,nib),'real tip change');
     view.width=width;Object.assign(view.ink,{sensitivity,flatness:0,style:'solid',straight});
     for(const [dx,dy,mode] of [[0,0,'exact'],[.6,.54,'packet'],[-.67,.61,'release']]){
       const [x,y]=activeAt(357,215),before=s.page.items.length;
       await native('mouseMoved',{x,y});
       await native('mousePressed',{x,y,button:'left',buttons:1,clickCount:1,force});
       const preview=view.gesture?.penPreview,start=[...view.gesture.start],visual=frameMask(s.ui);
       check(visual.total>0&&preview?.points?.length===1&&roundPenContact(preview),'native press immediately stamps a round dot');
       if(mode==='packet'){await native('mouseMoved',{x:x+dx,y:y+dy,buttons:1,force});check(compare(visual,frameMask(s.ui))>.998,'subpixel live jitter does not make a tiny stroke');}
       await native('mouseReleased',{x:x+dx,y:y+dy,button:'left',buttons:0,clickCount:1});
       const final=s.page.items.at(-1),contact=roundPenContact(final);
       check(s.page.items.length===before+1&&final.points.length===1&&contact&&close(final.x+contact.x,start[0],1e-7)&&close(final.y+contact.y,start[1],1e-7),'a true click retains a single point centered on down coordinates');
       const after=paintObject(final,s.ui);check(compare(visual,after)>.997,'native point is identical before and after pointerup');
       const svg=s.vectorInk.el.children[before]?.querySelector('ellipse'),expected=contact.r;
       check(svg&&svg.getAttribute('rx')===svg.getAttribute('ry')&&close(+svg.getAttribute('rx'),expected,.001),'committed vector contains an equal-radius analytic circle');
       dots.push([pen,nib??'round',mode,contact.r]);
     }
   }
   check(await view.choosePenNib('ballpoint'),'ordinary pen');
   view.width=2;Object.assign(view.ink,{straight:false,style:'solid'});
   {
     const [x,y]=activeAt(360,253);
     await native('mouseMoved',{x,y});await native('mousePressed',{x,y,button:'left',buttons:1,clickCount:1});
     await native('mouseMoved',{x:x+2,y:y+2,buttons:1});
     await native('mouseMoved',{x:x+.15,y:y+.12,buttons:1});
     await native('mouseReleased',{x:x+.15,y:y+.12,button:'left',buttons:0,clickCount:1});
     const line=s.page.items.at(-1);
     check(line.points.length>=3&&!roundPenContact(line),'a real tiny out-and-back stroke is not mistakenly collapsed to a point');
   }
   window.penbookNativeDots=dots;
   await view.choosePenNib('fountain');view.drawToolbar();await tick();
   check(iconOf(top())===PEN_ICONS.fountain&&iconOf(bottom())===PEN_ICONS.fountain,'returning to fountain and full toolbar rebuild use the original icon');
   }
   view.drawContext();
   const tape=view.contextEl.querySelector('[aria-label="胶带"]');check(tape?.querySelector('path')?.getAttribute('d').startsWith('M100 40'),'original roll icon in actual toolbar');
   const priorTape=item('tape',71,314,80,24,'#c08039');s.page.items.push(priorTape);const priorObject=JSON.stringify(priorTape);
   tape.click();await tick();check(view.tool==='tape','tape remains selectable');
   const [tx,ty]=activeAt(206,425),paperScale=s.ui.width/s.page.width;
   await native('mouseMoved',{x:tx,y:ty});
   const tip=tooltip(),overlay=frameMask(tip),tipBox=tip.getBoundingClientRect(),point=view.hover.point;
   check(!tip.hidden&&close(tipBox.left,tx,1)&&close(tipBox.top,ty,1),'visible upper-left corner at actual pointer');
   check(getComputedStyle(tip).opacity==='1'&&getComputedStyle(tip.parentElement).overflow==='hidden','opaque tape preview clipped by standard overflow');
   const pageBox=s.sheet.getBoundingClientRect(),port=view.stage.getBoundingClientRect();
   const edgeX=Math.floor(Math.min(pageBox.right,port.left+view.stage.clientLeft+view.stage.clientWidth)-3);
   await native('mouseMoved',{x:edgeX,y:ty});
   const clipped=tip.parentElement.getBoundingClientRect();
   check(!tip.hidden&&clipped.width<5&&tip.getBoundingClientRect().width>39&&clipped.right<=Math.min(pageBox.right,port.left+view.stage.clientLeft+view.stage.clientWidth)+1,'clipping retains canvas geometry while hiding pixels outside paper or port');
   await native('mouseMoved',{x:tx,y:ty});
   check(close(overlay.w*tipBox.width/tip.width/view.zoom,40,1)&&close(overlay.h*tipBox.height/tip.height/view.zoom,12,1),'default tape half width and height in preview');
   const scroll=view.stage.scrollTop;
   await native('mouseWheel',{x:tx,y:ty,deltaX:0,deltaY:17});await wait(()=>view.stage.scrollTop!==scroll,'ordinary scroll updates shown page');await tick();
   check(!tip.hidden&&close(tip.getBoundingClientRect().left,tx,1)&&close(tip.getBoundingClientRect().top,ty,1),'stationary cursor keeps preview under it during scrolling');
   view.stage.scrollTop=scroll;await tick();await native('mouseMoved',{x:tx,y:ty});
   const startCount=s.page.items.length;
   pointer(s.ui,'pointerdown',531,tx,ty,.5,'mouse');
   const over=frameMask(s.ui);
   check(tip.hidden&&close(over.w/paperScale,40,1)&&close(over.h/paperScale,12,1),'hover and press use same dimensions');
   check(close((over.x-over.w/2+.5)/paperScale,point[0],1)&&close((over.y-over.h/2+.5)/paperScale,point[1],1),'press preview matches the hover placement');
   pointer(s.ui,'pointerup',531,tx,ty,0,'mouse');await tick();
   const placed=s.page.items.at(-1),dimensions={width:s.ui.width,height:s.ui.height};
   check(s.page.items.length===startCount+1&&placed.kind==='tape'&&placed.x===point[0]&&placed.y===point[1]&&placed.w===40&&placed.h===12,'click pastes exactly what was shown');
   check(compare(over,await svgObject(placed,dimensions))>.985,'committed SVG matches hover');
   for(const straight of [true,false]){
     view.tapeStraight=straight;
     pointer(s.ui,'pointerdown',532,tx,ty+60,.5,'mouse');pointer(s.ui,'pointermove',532,tx+67,ty+42,.5,'mouse');await tick();
     const draft=view.gesture.tapePreview,visible=frameMask(s.ui);
     pointer(s.ui,'pointerup',532,tx+68,ty+43,0,'mouse');await tick();
     check(s.page.items.at(-1)===draft&&compare(visible,await svgObject(draft,dimensions))>.98,'preview matches drag placement '+straight);
   }
   check(JSON.stringify(priorTape)===priorObject,'existing tape untouched');
   window.summary={sizes,liveScores,measured,dots:window.penbookNativeDots,tape:[placed.w,placed.h],scrollSteps:stages.length,scrolledPages:new Set(previousPages).size};
 };
 run().then(()=>fetch('/result',{method:'POST',body:JSON.stringify(window.summary)}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-ink-hover-'));
let client,serial=0;
async function cdp(){
  if(client)return client;
  const portFile=join(dir,'profile','DevToolsActivePort');
  let port;for(let i=0;i<80&&!port;i++){try{[port]=String(await readFile(portFile)).split('\n');}catch{await new Promise(r=>setTimeout(r,30));}}
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const socket=new WebSocket(pages.find(page=>page.type==='page'&&page.url.startsWith('http://127.0.0.1:')).webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',fail,{once:true});});
  const pending=new Map();
  socket.addEventListener('message',e=>{const out=JSON.parse(e.data),job=pending.get(out.id);if(!job)return;pending.delete(out.id);clearTimeout(job.timer);if(out.error)job.fail(Error(out.error.message));else job.ok(out.result);});
  client={send(method,params){return new Promise((ok,fail)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);fail(Error('CDP timeout'));},5000);
    pending.set(id,{ok,fail,timer});socket.send(JSON.stringify({id,method,params}));});},close:()=>socket.close()};
  return client;
}
let result;const done=new Promise(ok=>result=ok);
const server=createServer(async(req,res)=>{
  if(req.url==='/native'){
    try{const data=[];for await(const chunk of req)data.push(chunk);const event=JSON.parse(Buffer.concat(data).toString());
        const {send}=await cdp();await send('Input.dispatchMouseEvent',{type:event.type,...event.data});res.end('ok');}
    catch(e){res.writeHead(500).end(String(e));}return;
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
  const proc=spawn(browser,['--headless','--window-size=1020,820','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--disable-extensions','--disable-features=HeliumNoise','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  let observed;
  try{const raw=await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),85000))]);
    assert(raw.startsWith('{'),raw);observed=JSON.parse(raw);
  }
  finally{clearTimeout(stop);client?.close();proc.kill();await closed.catch(()=>{});}
  console.log('PASS native plain wheel stationary tip, true nib footprints and live-ink commit parity:',JSON.stringify(observed));
}finally{server.close();await rm(dir,{recursive:true,force:true});}
