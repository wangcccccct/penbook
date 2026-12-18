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
if(!browser){console.log('Skip shape-style UI browser test: set PENBOOK_TEST_BROWSER');process.exit(0);}
const stub={name:'obsidian-test',setup:b=>{
  b.onResolve({filter:/^penbook:erase-worker$/},()=>({path:'worker',namespace:'obsidian-test-worker'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test-worker'},()=>({loader:'js',contents:'export default "";'}));
  b.onResolve({filter:/^obsidian$/},()=>({path:'test',namespace:'obsidian-test'}));
  b.onLoad({filter:/.*/,namespace:'obsidian-test'},()=>({loader:'js',contents:`
    export const getLanguage=()=>globalThis.__penbookTestLocale??'zh-CN';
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
      addText(fn){const inputEl=this.row.createEl('input',{attr:{'aria-label':this.name}});
        const field={inputEl,setValue(v){inputEl.value=v;return field;},onChange(cb){inputEl.oninput=()=>cb(inputEl.value);return field;}};fn(field);return this;}
      addButton(fn){const button=this.row.createEl('button');const field={setButtonText(text){button.textContent=text;return field;},setCta(){return field;},onClick(cb){button.onclick=cb;return field;}};fn(field);return this;}
      addToggle(fn){const input=this.row.createEl('input',{attr:{type:'checkbox','aria-label':this.name}});
        const field={setValue(value){input.checked=value;return field;},onChange(cb){input.onchange=()=>cb(input.checked);return field;}};
        fn(field);return this;}
    }
    export class FuzzySuggestModal{} export class Menu{} export class TFile{} export class FileSystemAdapter{}
    export const Platform={isDesktopApp:false};export const normalizePath=x=>x;export const addIcon=()=>{};
  `}));
}};
const source=`
 import {rememberAnchor} from './src/dialogs';
 import {ICONS,SELECTION_ICONS,selectionSwatchInk} from './src/icons';
 import {connectorHandles,connectorItemPath,foldedHandle,pointAtConnector,snapConnector} from './src/connectors'; import {PenbookView} from './src/view'; import {contourWorldNodes} from './src/shape-contour'; import {DEFAULT_INK,newPage,item,stroke} from './src/model';
 import PenbookPlugin from './src/main';
 const check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const tick=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
 const wait=async(condition,msg)=>{const end=performance.now()+7000;while(!condition()&&performance.now()<end)await new Promise(ok=>setTimeout(ok,10));check(condition(),msg);};
 const set=(el,o={})=>{if(typeof o==='string')o={cls:o};if(o.cls)el.className=o.cls;if(o.text)el.textContent=o.text;for(const [k,v]of Object.entries(o.attr??{}))el.setAttribute(k,v);return el;};
 const el=(tag,o)=>set(document.createElement(tag),o);
 window.activeDocument=document;HTMLElement.prototype.instanceOf=function(kind){return this instanceof kind;};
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
   const content=el('div');document.body.append(content);
   const app={scope:{},workspace:{on:()=>{}},vault:{on:()=>{}}},storage={value:{inkProfiles:{fountain:{...DEFAULT_INK,fill:true}}},writes:0};
   const plugin=new PenbookPlugin(app,storage);await plugin.onload();
   const v=new PenbookView({app,contentEl:content},plugin);
   v.valid=true;v.layout='single';v.root=content.createDiv('pb-root');v.root.style.cssText='width:680px;height:560px';
   v.contextRow=v.root.createDiv('pb-context-row');v.contextWrap=v.contextRow.createDiv('pb-context-wrap');v.contextEl=v.contextWrap.createDiv('pb-toolbar');
   v.stage=v.root.createDiv('pb-stage');v.pagesEl=v.stage.createDiv('pb-pages');
   v.drawSidebar=()=>{};v.drawFooter=()=>{};v.updateHistory=()=>{};
   const blank=newPage('blank');
   v.book.pages.push(blank);
   const p=v.book.pages[0];Object.assign(p,{width:500,height:640,paper:'blank'});
   const legacy={...item('shape',25,20,64,33,'#336699'),shape:'rectangle',fill:true},otherBox={...item('shape',196,47,46,39,'#6430ae'),shape:'ellipse',rotation:12};
   p.items.push(legacy,otherBox);
   v.drawPages();await tick();
   const panel=()=>document.querySelector('.pb-popover:not([inert])');
   const button=(root,text)=>{const b=Array.from(root.querySelectorAll('button')).find(x=>x.textContent.trim()===text);check(b,'button '+text);return b;};
   const byLabel=(root,title)=>root.querySelector('[aria-label="'+title+'"]');
   const mode=(panel,title,value)=>{const input=byLabel(panel,title);check(input,'mode '+title);input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));};
   const changeFill=(menu,title,value,color)=>{
     mode(menu,title,value);const picker=byLabel(menu,'填充色');
     if(color){check(!picker.parentElement.hidden,'picker only when custom');picker.value=color;}
     else check(picker.parentElement.hidden,'native picker hidden for other modes');
     button(menu,'应用填充').click();
   };
   const screen=(x,y)=>{const box=v.surfaces[0].sheet.getBoundingClientRect();return [box.left+box.width*x/500,box.top+box.height*y/640];};
   const send=(ev,id,x,y)=>pointer(v.surfaces[0].ui,ev,id,...screen(x,y));
   const clickAt=(id,x,y)=>{send('pointerdown',id,x,y);send('pointerup',id,x,y);};
   const openMore=()=>{byLabel(v.selectionBar,'更多对象操作').click();return panel();};
   const shapeMenu=()=>{const b=byLabel(openMore(),'图形填充与翻转');check(b,'one selection style entry in the lower toolbar');b.click();return panel();};
   v.setTool('shape');await tick();
   const fixturePages=v.book.pages,legacySample=structuredClone(legacy),oldModified=v.book.modified;
   const modeButton=()=>byLabel(v.contextEl,'连接图形 · 从边缘拖到边缘，或依次点两个边缘');
   const attach=(which,x,y)=>snapConnector([which],[x,y],50).point;
   const a=attach(legacy,89,33),b=attach(otherBox,196,65);
   const wired=()=>v.page.items.find(o=>o.connector);
   const expectAnchors=(msg)=>{
     const c=wired(),p=connectorItemPath(c),points=[p[0],p.at(-1)],
       ends=[c.connector.from,c.connector.to];
     check(points.every((hit,i)=>{const anchor=pointAtConnector(v.page.items.find(o=>o.id===ends[i].itemId),ends[i]);return Math.hypot(hit[0]-anchor[0],hit[1]-anchor[1])<1e-5;}),msg);
   };
   modeButton().click();await tick();
   const initial=v.undoStack.length;
   send('pointerdown',61,...a);send('pointermove',61,...b);send('pointerup',61,...b);await tick();
   check(wired()&&wired().shape==='polyline'&&wired().points.length===6&&v.undoStack.length===initial+1,'real toolbar + pointer drag creates one orthogonal wire');
   expectAnchors('both original anchors');
   const c=wired(),h=foldedHandle(connectorItemPath(c)),offset=c.connector.offset;
   send('pointerdown',62,...h);send('pointermove',62,h[0]+31,h[1]+31);send('pointercancel',62,h[0]+31,h[1]+31);await tick();
   check(wired().connector.offset===offset&&v.undoStack.length===initial+1,'pointer cancel rolls back bend only');
   send('pointerdown',63,...h);send('pointermove',63,h[0]+31,h[1]+31);send('pointerup',63,h[0]+31,h[1]+31);await tick();
   check(Math.abs(wired().connector.offset-offset-31)<1e-5&&v.undoStack.length===initial+2,'real bend drag commits one edit');
   expectAnchors('drag segment does not detach endpoints');
   v.selection=new Set([legacy.id]);v.updateSelectionBar();
   send('pointerdown',64,57,37);send('pointermove',64,68,49);send('pointerup',64,68,49);await tick();
   expectAnchors('moving an endpoint updates the stored route');
   const resize=v.selectionFrame(),corner=[resize.cx+resize.w/2,resize.cy+resize.h/2],oldW=legacy.w;
   send('pointerdown',68,...corner);send('pointermove',68,corner[0]+17,corner[1]+15);send('pointerup',68,corner[0]+17,corner[1]+15);await tick();
   check(legacy.w>oldW+6,'ordinary endpoint resizing via real handle');expectAnchors('resize keeps both endpoints');
   const frame=v.selectionFrame(),rot=[frame.cx,frame.cy+frame.h/2+28/v.zoom];
   send('pointerdown',65,...rot);send('pointermove',65,rot[0]-50,rot[1]-20);send('pointerup',65,rot[0]-50,rot[1]-20);await tick();
   check(Math.abs(legacy.rotation)>10,'rotate endpoint via independent lasso control');expectAnchors('rotation keeps both endpoints');
   const menu=shapeMenu();button(menu,'水平翻转（左右）').click();await tick();check(legacy.shapeMirror===1,'real UI pages flip endpoint');expectAnchors('mirror keeps endpoints');
   v.selection=new Set([legacy.id]);await v.executeShortcut('delete',false,v.root);
   check(!wired()&&v.page.items.some(o=>o.id===c.id&&o.shape==='polyline'),'delete endpoint leaves legacy-compatible visible path');
   const rawUi=v.render.bind(v);v.render=()=>{};await v.undo();
   check(wired(),'undo restores semantic connection');
   expectAnchors('undo restores same geometry');
   v.render=rawUi;
   const newP=v.page;newP.items=[legacy,otherBox];Object.assign(legacy,{x:25,y:20,w:64,h:33,rotation:0});delete legacy.shapeMirror;
   v.undoStack=[];v.selection.clear();v.setTool('shape');v.drawPages();await tick();
   modeButton().click();clickAt(66,...a);await tick();check(!wired(),'first click is provisional only');
   clickAt(67,...b);await tick();check(wired(),'two-click placement has same semantic result');
   const editing=wired();
   const editWire=()=>byLabel(v.selectionBar,'编辑连接线折点');
   const addPoint=()=>byLabel(v.selectionBar,'添加折点');
   check(editWire(),'dedicated bend editor available on selected wire');
   check(editWire().querySelector('svg path').getAttribute('d')===SELECTION_ICONS.bends&&SELECTION_ICONS.bends!==SELECTION_ICONS.contour,'angular wire glyph distinct from smooth contour');

   editWire().click();await tick();
   addPoint().click();await tick();addPoint().click();await tick();
   check(editing.connector.bends.length>=2,'native action adds multiple independently addressable bends');
   const nodes=connectorHandles(editing),i=0;
   send('pointerdown',71,...nodes[i]);send('pointermove',71,nodes[i][0]+28,nodes[i][1]+35);send('pointerup',71,nodes[i][0]+28,nodes[i][1]+35);await tick();
   const movedNode=connectorHandles(editing);
   check(Math.hypot(movedNode[i][0]-nodes[i][0],movedNode[i][1]-nodes[i][1])>30&&movedNode.slice(1).every((p,i)=>Math.hypot(p[0]-nodes[i+1][0],p[1]-nodes[i+1][1])<1e-5),'drag one bend leaves other bends fixed');
   const remove=byLabel(v.selectionBar,'删除选中折点');check(remove,'selected bend gets dedicated delete');remove.click();await tick();
   check(editing.connector.bends.length===nodes.length-1&&wired()===editing,'delete removes one bend, not the wire');
   const third={...item('shape',310,132,45,52,'#864480'),shape:'rectangle'};v.page.items.push(third);v.repaint();await tick();
   const end=connectorItemPath(editing).at(-1),target=[310,150],wireUndo=v.undoStack.length;
   send('pointerdown',72,...end);send('pointermove',72,...target);send('pointerup',72,...target);await tick();
   check(editing.connector.to.itemId===third.id&&v.undoStack.length===wireUndo+1,'endpoint drag rebinds in one undo step');
   expectAnchors('new target anchor resolves after rebind');
   const wrong=connectorItemPath(editing).at(-1);send('pointerdown',73,...wrong);send('pointermove',73,370,390);send('pointerup',73,370,390);await tick();
   check(editing.connector.to.itemId===third.id&&v.undoStack.length===wireUndo+1,'empty canvas drop keeps previous binding');
   byLabel(v.selectionBar,'完成折点编辑').click();await tick();
   const quickItems=v.page.items.length;
   v.setTool('shape');await tick();byLabel(v.contextEl,'快速连接图形 · 选图形，再从边点新建').click();
   clickAt(74,55,36);await tick();
   const sideLayer=()=>v.surfaces[0].sheet.querySelector('.pb-diagram-sides');
   check(sideLayer()?.querySelectorAll('button').length===4,'four native quick direction buttons on selected shape only');
   byLabel(sideLayer(),'从右侧连接新图形').click();await tick();
   button(panel(),'三角形').click();await tick();
   const [newShape,newWire]=v.page.items.slice(-2);
   check(v.page.items.length===quickItems+2&&newShape.shape==='triangle'&&newWire.connector.to.itemId===newShape.id&&newWire.connector.from.itemId===legacy.id&&sideLayer()?.querySelectorAll('button').length===4,'quick creates shape plus wire and follows newest shape');
   const nativeRender=v.render;v.render=()=>{};await v.undo();v.render=nativeRender;
   check(v.page.items.length===quickItems,'one undo removes both quick shape and wire');
   v.setTool('lasso');await tick();check(!sideLayer(),'quick handles are not shown in normal shape transforms');
   Object.assign(legacy,legacySample);delete legacy.shapeMirror;v.book.pages=fixturePages;v.book.modified=oldModified;p.items=[legacy,otherBox];v.index=0;v.undoStack=[];v.redoStack=[];v.selection.clear();v.setTool('shape');v.drawPages();await tick();

   byLabel(v.contextEl,'图形设置').click();
   check(byLabel(panel(),'新图形填充').value==='inherit','legacy ink fill becomes default visually, no settings writes');
   const old=JSON.stringify(legacy),h0=v.undoStack.length;
   changeFill(panel(),'新图形填充','custom','#fe6001');await tick();
   check(JSON.stringify(legacy)===old&&v.undoStack.length===h0&&storage.value.shapeFill.color==='#fe6001'&&storage.value.inkProfiles.fountain.fill===true,'default settings save no prior note or pen settings');
   byLabel(v.contextEl,'矩形').click();
   send('pointerdown',41,40,115);send('pointermove',41,144,169);send('pointerup',41,144,169);await tick();
   const fresh=p.items.at(-1),h1=v.undoStack.length;
   check(fresh.id!==legacy.id&&fresh.kind==='shape'&&fresh.fillColor==='#fe6001'&&fresh.color!==fresh.fillColor&&h1===h0+1,'new manual closed shape uses independent fill color');
   byLabel(v.contextEl,'Auto Shape · 自动识别手绘图形').click();
   send('pointerdown',60,260,129);send('pointermove',60,350,129);send('pointermove',60,350,184);send('pointermove',60,260,184);send('pointermove',60,260,129);send('pointerup',60,260,129);await tick();
   check(p.items.at(-1).shape==='rectangle'&&p.items.at(-1).fillColor==='#fe6001','release-fit closed shape uses same preference');
   v.setTool('pen');await tick();send('pointerdown',53,220,185);send('pointermove',53,311,185);
   await wait(()=>v.gesture?.holdMarker,'pen hold still works');
   send('pointerup',53,311,185);await tick();
   check(p.items.at(-1).shape==='line'&&!p.items.at(-1).fill&&!p.items.at(-1).fillColor,'writing assistance never inherits shape-tool fill');
   v.setTool('lasso');await tick();clickAt(44,88,140);await tick();
   check(v.selection.has(fresh.id),'actual lasso hit selects new shape');
   const h2=v.undoStack.length;
   changeFill(shapeMenu(),'选区填充','custom','#22b633');await tick();
   const vector=v.surfaces[0].vectorInk.el;
   await wait(()=>!!vector.querySelector('[fill="#22b633"]'),'color-only mutation invalidates live vector node');
   check(v.undoStack.length===h2+1&&fresh.fillColor==='#22b633'&&storage.value.shapeFill.color==='#fe6001','selected color changed once, new-shape default not affected');
   changeFill(shapeMenu(),'选区填充','inherit');await tick();
   check(fresh.fill&&!('fillColor'in fresh),'inherit removes override only');
   changeFill(shapeMenu(),'选区填充','none');await tick();
   check(!fresh.fill&&!('fillColor'in fresh),'none removes fill and override');
   const token='group-fixture';fresh.group=token;otherBox.group=token;fresh.rotation=24;
   v.selection=new Set([fresh.id]);v.drawContext();await tick();
   const staleBook=JSON.stringify(p.items),n=v.undoStack.length;
   let stale=shapeMenu();v.selection=new Set([legacy.id]);button(stale,'水平翻转（左右）').click();await tick();
   check(v.undoStack.length===n&&JSON.stringify(p.items)===staleBook,'stale selection cannot mutate either shape');
   v.selection=new Set([fresh.id]);v.drawContext();await tick();
   stale=shapeMenu();v.index=1;button(stale,'垂直翻转（上下）').click();v.index=0;await tick();
   check(v.undoStack.length===n&&JSON.stringify(p.items)===staleBook,'stale page cannot mutate either shape');
   v.selection=new Set([fresh.id]);v.drawContext();await tick();
   stale=shapeMenu();otherBox.locked=true;button(stale,'水平翻转（左右）').click();await tick();
   check(v.undoStack.length===n&&!fresh.shapeMirror&&!otherBox.shapeMirror,'late lock blocks entire stale action');
   v.drawContext();check(!byLabel(openMore(),'图形填充与翻转'),'locked member hides entry');byLabel(panel(),'关闭').click();
   delete otherBox.locked;
   const mix=stroke([[7,9,.5],[21,12,.5]],'#224401',2,'ballpoint');mix.group=token;p.items.push(mix);v.drawContext();
   check(!byLabel(openMore(),'图形填充与翻转'),'mixed group not offered partial edit');byLabel(panel(),'关闭').click();
   p.items.pop();v.drawContext();await tick();
   button(shapeMenu(),'水平翻转（左右）').click();await tick();
   check(v.undoStack.length===n+1&&fresh.shapeMirror===1&&otherBox.shapeMirror===1&&fresh.rotation===-24&&legacy.rotation===0,'complete rotated group mirrors once without mutating independent rectangle');
   button(shapeMenu(),'垂直翻转（上下）').click();await tick();
   check(v.undoStack.length===n+2&&fresh.shapeMirror===3&&otherBox.shapeMirror===3,'second axis composes predictably');
   const realRender=v.render.bind(v);v.render=()=>{};await v.undo();
   const reopened=v.book.pages[0].items;
   check(reopened.find(o=>o.id===fresh.id).shapeMirror===1&&reopened.find(o=>o.id===otherBox.id).shapeMirror===1,'one Undo restores entire group atomically');
   const loaded=new PenbookPlugin(app,storage);await loaded.onload();
   check(loaded.settings.shapeFill.color==='#fe6001','shape preference survives plugin reload');
   const centerNear=(o,x,y)=>Math.abs(o.x+o.w/2-x)<.12&&Math.abs(o.y+o.h/2-y)<.12;
   const near=(a,b)=>Math.abs(a-b)<.17;
   const xy=(f,x,y)=>[f.cx+x*Math.cos(f.angle)-y*Math.sin(f.angle),f.cy+x*Math.sin(f.angle)+y*Math.cos(f.angle)];
   const drag=(id,from,to)=>{send('pointerdown',id,...from);send('pointermove',id,...to);send('pointerup',id,...to);};
   const single=(kind,x,y,w,h)=>({...item('shape',x,y,w,h,'#334477'),shape:kind});
   const oval=single('ellipse',235,225,96,59),circle=single('ellipse',110,320,70,70),triangle=single('triangle',245,380,96,57);
   triangle.points=[[0,57,.5],[48,0,.5],[96,57,.5]];
   v.page.items=[oval,circle,triangle];v.selection.clear();v.drawPages();await tick();
   v.selection=new Set([oval.id]);let f=v.selectionFrame(),undoStart=v.undoStack.length;
   const cx=f.cx,cy=f.cy;
   const same=(a,b)=>a.every((x,i)=>near(x,b[i]));
   const radius=f.h/2+28/v.zoom;
   drag(102,xy(f,0,radius),xy(f,-radius*Math.sin(Math.PI/3),radius*Math.cos(Math.PI/3)));await tick();
   check(near(oval.rotation,60)&&centerNear(oval,cx,cy)&&near(oval.w,96)&&near(oval.h,59),'real dedicated center rotation');
   f=v.selectionFrame();
   const fixedRight=xy(f,f.w/2,0);
   drag(103,xy(f,-f.w/2,0),xy(f,-f.w,0));await tick();
   check(near(oval.w,144)&&near(oval.h,59)&&near(oval.rotation,60)&&same(fixedRight,xy(v.selectionFrame(),oval.w/2,0)),'rotated left-side handle widens only local x and fixes the right edge');
   const svgOval=v.surfaces[0].vectorInk.el.querySelector('ellipse');
   const box=svgOval?.getCTM();
   check(near(Number(svgOval?.getAttribute('stroke-width')),2*Math.sqrt(1.5))&&near(Number(svgOval.getAttribute('rx')),72)&&box&&
    Math.abs(Math.hypot(box.a,box.b)-Math.hypot(box.c,box.d))<.002,'live selected oval writes one increased document width without stretching stroke through the transform');

   f=v.selectionFrame();
   const fixedBottom=xy(f,0,f.h/2);
   send('pointerdown',104,...xy(f,0,-f.h/2));send('pointerup',104,...xy(f,0,-f.h));await tick();
   check(near(oval.w,144)&&near(oval.h,88.5)&&near(oval.rotation,60)&&same(fixedBottom,xy(v.selectionFrame(),0,oval.h/2))&&near(oval.width,3)&&v.undoStack.length===undoStart+3,'rotated top side elongates local height; each drag one undo');
   await v.undo();await tick();const restored=v.page.items.find(o=>o.id===oval.id);
   check(near(restored.h,59)&&near(restored.w,144)&&same(fixedRight,xy({...f,cx:restored.x+restored.w/2,cy:restored.y+restored.h/2},restored.w/2,0))&&near(restored.width,2*Math.sqrt(1.5))&&near(restored.rotation,60),'Undo restores exactly preceding nonuniform ellipse');
   for(const [id,shape] of [[105,circle],[106,triangle]]){
     const o=v.page.items.find(o=>o.id===shape.id);v.selection=new Set([o.id]);const frame=v.selectionFrame(),points=JSON.stringify(o.points);
     const opposing=xy(frame,frame.w/2,-frame.h/2);
     drag(id,xy(frame,-frame.w/2,frame.h/2),xy(frame,-frame.w*.64,frame.h*.64));await tick();
     check(near(o.w/frame.w,1.14)&&near(o.h/frame.h,1.14)&&same(opposing,xy(v.selectionFrame(),o.w/2,-o.h/2))&&near(o.width,2*1.14)&&JSON.stringify(o.points)===points,'constrained corner scales proportionately while pinned opposite corner and local nodes stay fixed');
   }
   // Real, angle-aware hit targets on all eight handles and an unconstrained shape.
   for(const angle of [0,32]){
     const rect={...single('rectangle',165,160,104,76),rotation:angle,width:4};
     v.page.items.push(rect);v.selection=new Set([rect.id]);v.repaint();await tick();
     const saved=structuredClone(rect);
     for(const [horizontal,vertical] of [[-1,-1],[1,-1],[1,1],[-1,1],[0,-1],[1,0],[0,1],[-1,0]]){
       Object.assign(rect,saved);
       const frame=v.selectionFrame(),x=horizontal*frame.w/2,y=vertical*frame.h/2;
       const active=xy(frame,x,y),opposing=xy(frame,-x,-y);
       const direction=Math.atan2(vertical,horizontal)+frame.angle;
       const expected=['ew-resize','nwse-resize','ns-resize','nesw-resize'][((Math.round(direction/(Math.PI/4))%4)+4)%4];
       send('pointermove',735,...active);
       check(v.surfaces[0].ui.style.cursor===expected,'real angle-aware handle cursor '+angle+':'+horizontal+':'+vertical);
       const next=xy(frame,x+horizontal*19,y+vertical*32);
       drag(735,active,next);await tick();
       const final=v.selectionFrame(),sx=(frame.w+(horizontal?19:0))/frame.w,sy=(frame.h+(vertical?32:0))/frame.h;
       check(same(opposing,xy(final,-horizontal*final.w/2,-vertical*final.h/2))&&near(rect.w,frame.w*sx)&&near(rect.h,frame.h*sy)&&near(rect.width,4*Math.sqrt(sx*sy)),'all eight real handles use anchored size/linewidth '+horizontal+':'+vertical);
       if(!horizontal||!vertical){
         const p=horizontal?[-horizontal*frame.w/2,frame.h/2]:[frame.w/2,-vertical*frame.h/2];
         const q=horizontal?[-horizontal*final.w/2,final.h/2]:[final.w/2,-vertical*final.h/2];
         check(same(xy(frame,...p),xy(final,...q)),'opposite edge endpoints stay fixed');
       }
     }
     const final=v.selectionFrame();
     send('pointermove',736,final.cx,final.cy);check(v.surfaces[0].ui.style.cursor==='move','body move cursor');
     send('pointermove',736,...xy(final,0,final.h/2+28/v.zoom));check(v.surfaces[0].ui.style.cursor==='grab','dedicated rotation cursor');
     send('pointermove',736,12,12);check(v.surfaces[0].ui.style.cursor==='default','unselected surface cursor');
     v.page.items=v.page.items.filter(o=>o!==rect);
   }
   v.drawPages();await tick();v.setTool('shape');await tick();byLabel(v.contextEl,'正圆').click();
   drag(107,[315,200],[385,232]);await tick();const round=v.page.items.at(-1);
   check(round.shape==='ellipse'&&near(round.w,round.h)&&!round.ellipseAxes,'dedicated circle tool '+JSON.stringify({round,tool:v.tool,automatic:v.automaticShape,circle:v.circleDraft}));
   byLabel(v.contextEl,'椭圆').click();drag(108,[315,290],[365,340]);await tick();
   check(v.page.items.at(-1).ellipseAxes===true,'explicit ellipse keeps independent axes even when initially square');
   v.setTool('lasso');v.selection=new Set([round.id]);v.updateSelectionBar();await tick();
   const bottom=v.selectionBar,buttons=Array.from(bottom.querySelectorAll('button'));
   check(buttons.filter(b=>b.tabIndex===0).length===1,'floating object toolbar has one tab entry');
   buttons[0].focus();buttons[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
   check(document.activeElement===buttons[1]&&buttons[1].tabIndex===0&&buttons[0].tabIndex===-1,'arrow navigation moves object actions');
   const pathOf=b=>b.querySelector('svg path').getAttribute('d');
   const expect=(b,d,grid)=>{
     check(b?.getAttribute('aria-label')&&b.title&&b.textContent.trim()===''&&pathOf(b)===d,'named icon-only action '+b?.title);
     const icon=b.querySelector('svg');check(icon.getAttribute('aria-hidden')==='true'&&icon.getBBox().width>5,'visible named native icon '+b.title);
     if(grid)check(icon.getAttribute('viewBox')==='0 0 '+grid+' '+grid&&icon.getBBox().width<=grid,'glyph fits native viewport '+b.title);
   };
   const modeToggle=()=>Array.from(v.contextEl.querySelectorAll('button')).find(b=>b.title==='套索类型');
   for(const [tool,art] of [['矩形框选',SELECTION_ICONS.box],['多边形套索',SELECTION_ICONS.polygon],['手绘套索',ICONS.lasso]]){
     check(modeToggle().querySelectorAll('svg').length===2,'mode glyph and small caret in mode button');
     modeToggle().click();await tick();const choice=button(panel(),tool);check(pathOf(choice)===art,'type-specific art inside menu');
     choice.click();await wait(()=>modeToggle()?.getAttribute('aria-label')==='套索类型：'+tool,'readable actual tool selection');
     expect(modeToggle(),art);
   }
   expect(byLabel(v.contextEl,'套索对象筛选'),SELECTION_ICONS.filter);
   const snap=byLabel(v.contextEl,'移动吸附');
   expect(snap,SELECTION_ICONS.snap);snap.click();await tick();
   byLabel(panel(),'页面网格').click();await tick();check(snap.classList.contains('is-active')&&snap.getAttribute('aria-pressed')==='true'&&pathOf(snap)===SELECTION_ICONS.snap,'same magnet while active with exposed state');
   byLabel(panel(),'页面网格').click();byLabel(panel(),'关闭').click();
   const swatch=byLabel(bottom,'修改描边和填充颜色'),trash=byLabel(bottom,'删除选区（可撤销）');
   expect(swatch,SELECTION_ICONS.fill);expect(byLabel(bottom,'修改图形线条'),SELECTION_ICONS.lineWeight);
   expect(byLabel(bottom,'编辑轮廓'),SELECTION_ICONS.contour);expect(byLabel(bottom,'剪切选区'),SELECTION_ICONS.scissors);
   expect(byLabel(bottom,'复制选区副本'),SELECTION_ICONS.duplicate,24);check(SELECTION_ICONS.duplicate!==ICONS.copy,'make immediately visible duplicate distinct from clipboard copy');expect(trash,ICONS.delete);expect(byLabel(bottom,'更多对象操作'),ICONS.more);
   check(selectionSwatchInk('#777')==='#000000'&&selectionSwatchInk('#333')==='#ffffff','higher-contrast black/white foreground');
   swatch.dataset.pbIconSample='swatch';trash.dataset.pbIconSample='trash';
   const pseudo=async (target,mode)=>{
     const r=await fetch('/pseudo?target='+target+'&mode='+mode);
     check(r.ok,'Chromium pseudo state '+await r.text());
   };
   const tokenValues=[['--text-normal','#233243','#e8eef4'],['--text-error','#a02c3a','#ff8498'],['--background-primary','#fff','#171d26'],['--background-modifier-hover','#edf0f3','#303b49'],['--interactive-accent','#264fa5','#a1baf5']];
   const originalTokens=tokenValues.map(([k])=>v.root.style.getPropertyValue(k));
   for(const theme of [1,2]){
     for(const tokens of tokenValues)v.root.style.setProperty(tokens[0],tokens[theme]);
     const before=()=>[getComputedStyle(swatch).backgroundColor,getComputedStyle(swatch).color,getComputedStyle(trash).color];
     await tick();await new Promise(r=>setTimeout(r,155));const ordinary=before();check(ordinary[0]!=='rgba(0, 0, 0, 0)'&&ordinary[0]!==ordinary[1],'visible color swatch in theme');
     await pseudo('swatch','hover');await new Promise(r=>setTimeout(r,155));
     check(swatch.matches(':hover')&&getComputedStyle(swatch).boxShadow!=='none','actual native CSS hover on swatch');
     check(before().every((v,i)=>v===ordinary[i]),'hover retains selected color and destructive icon contrast '+JSON.stringify({ordinary,hovered:before(),theme}));
     await pseudo('swatch','active');await new Promise(r=>setTimeout(r,155));check(swatch.matches(':active')&&before().every((v,i)=>v===ordinary[i]),'active/focus swatch remains legible');
     await pseudo('swatch','clear');
     await pseudo('trash','hover');await new Promise(r=>setTimeout(r,155));
     check(trash.matches(':hover')&&getComputedStyle(trash).color===ordinary[2],'actual trash hover retains theme danger color '+JSON.stringify({ordinary,hovered:before(),theme}));
     await pseudo('trash','clear');
   }
   tokenValues.forEach(([k],i)=>originalTokens[i]?v.root.style.setProperty(k,originalTokens[i]):v.root.style.removeProperty(k));
   const beforeStyle=v.undoStack.length;
   byLabel(bottom,'修改描边和填充颜色').click();changeFill(panel(),'选区填充','custom','#48b644');await tick();
   check(round.fillColor==='#48b644'&&round.fill&&v.undoStack.length===beforeStyle+1,'floating color chip applies shape fill without losing outline');
   byLabel(bottom,'修改图形线条').click();mode(panel(),'线型','dashed');button(panel(),'应用线型').click();await tick();
   check(round.strokeStyle==='dashed'&&v.undoStack.length===beforeStyle+2,'floating line chip applies line style without implicit resize');
   const edit=byLabel(v.selectionBar,'编辑轮廓');check(edit,'explicit edit contour available');edit.click();await tick();
   check(v.contextEl.querySelectorAll('button').length===3&&[...v.contextEl.querySelectorAll('button')].every(b=>!b.textContent),'upper lasso has exactly three compact icon buttons');
   check(v.selectionBar.parentElement===v.root&&!v.contextEl.contains(v.selectionBar)&&!byLabel(v.contextEl,'编辑轮廓'),'object actions are not in upper lasso controls');
   check(v.currentContour()===round&&byLabel(v.selectionBar,'完成轮廓'),'enter distinct contour mode');
   const handles=contourWorldNodes(round),selected=handles[3],oldHistory=v.undoStack.length;
   drag(109,selected,[selected[0]+18,selected[1]+10]);await tick();
   const moved=contourWorldNodes(round);
   check(round.smoothContour&&round.shape==='polygon'&&near(moved[3][0],selected[0]+18)&&near(moved[3][1],selected[1]+10)&&handles.filter((p,i)=>i!==3).every(p=>moved.some(q=>near(p[0],q[0])&&near(p[1],q[1])))&&v.undoStack.length===oldHistory+1,'one node moves, seven rest fixed, one undo');
   byLabel(v.selectionBar,'完成轮廓').click();check(!v.currentContour(),'explicit completion restores normal frame');
   await v.undo();check(v.page.items.find(o=>o.id===round.id).shape==='ellipse','one undo restores exact ellipse');
   v.render=realRender;content.style.cssText='width:680px;height:560px';v.render();await tick();v.selection=new Set([restored.id,circle.id]);v.updateSelectionBar();await tick();
   check(!v.selectionBar.hidden&&!byLabel(v.selectionBar,'编辑轮廓')&&byLabel(v.selectionBar,'复制选区副本'),'multi selection: general actions, no shape node edit');
   const groupIds=[restored.id,circle.id],paired=groupIds.map(id=>v.page.items.find(o=>o.id===id));
   paired[0].width=4;paired[1].width=7;for(const member of paired)member.group='shape-width-test';
   const preGroup=paired.map(o=>({width:o.width,w:o.w,h:o.h}));
   const gf=v.selectionFrame(),gx=gf.cx+gf.w/2,gy=gf.cy+gf.h/2;
   drag(120,[gx,gy],[gx+gf.w/7,gy+gf.h/7]);await tick();
   check(paired.every((o,i)=>o.w>preGroup[i].w&&o.h>preGroup[i].h&&near(o.width,preGroup[i].width*(1+1/7))),'group scales each shape width proportionally while keeping their distinct values');
   await v.undo();await tick();
   const restoredGroup=groupIds.map(id=>v.page.items.find(o=>o.id===id));
   check(restoredGroup.every((o,i)=>near(o.w,preGroup[i].w)&&near(o.h,preGroup[i].h)&&o.width===preGroup[i].width),'group width and geometry after one undo');
   for(const member of restoredGroup)delete member.group;
   v.selection=new Set([restored.id]);v.updateSelectionBar();await tick();
   const tracked=v.page.items.find(o=>o.id===restored.id),f2=v.selectionFrame(),initialTop=v.selectionBar.getBoundingClientRect().top,initialLeft=v.selectionBar.getBoundingClientRect().left;
   drag(110,[f2.cx,f2.cy],[f2.cx+22,f2.cy+18]);await tick();
   check(v.selectionBar.getBoundingClientRect().left>initialLeft+12&&v.selectionBar.getBoundingClientRect().top>initialTop+8,'lower bar follows object move');
   const zone=v.stage.getBoundingClientRect();
   check(v.selectionBar.getBoundingClientRect().right<=zone.right-5,'normal position inside stage');
   const afterDrag=v.selectionBar.getBoundingClientRect().top;v.stage.scrollTop+=38;v.stage.dispatchEvent(new Event('scroll'));await tick();
   check(v.selectionBar.getBoundingClientRect().top!==afterDrag||v.stage.scrollTop===0,'position responds to stage pan');
   v.setZoom(1.05);await tick();
   check(!v.selectionBar.hidden&&Number.isFinite(v.selectionBar.getBoundingClientRect().top),'zoom recomputes visible position');
   v.root.style.width='280px';v.root.addClass('pb-sidebar-hidden');tracked.x=v.page.width-tracked.w-8;v.stage.scrollLeft=v.stage.scrollWidth;v.stage.scrollTop=Math.max(0,(tracked.y+tracked.h/2)*v.zoom-v.stage.clientHeight/2);v.queueSelectionTools();await tick();
   const edge=v.selectionBar.getBoundingClientRect(),stage=v.stage.getBoundingClientRect();
   check(!v.selectionBar.hidden&&edge.left>=stage.left+5&&edge.right<=stage.right-4&&v.selectionBar.scrollWidth>=v.selectionBar.clientWidth,'narrow clamp '+JSON.stringify({hidden:v.selectionBar.hidden,edge,stage,scroll:v.selectionBar.scrollWidth,width:v.selectionBar.clientWidth}));
   const touchMore=byLabel(v.selectionBar,'更多对象操作');
   touchMore.scrollIntoView({block:'nearest',inline:'nearest'});await tick();
   touchMore.dataset.pbIconSample='touch';
   await pseudo('touch','tap');await wait(()=>panel()?.textContent.includes('选中对象'),'native touch open from narrow toolbar');
   button(panel(),'取消选区').click();await tick();check(v.selectionBar.hidden&&v.selection.size===0,'cancel closes lower bar');
   v.root.style.width='680px';v.root.removeClass('pb-sidebar-hidden');v.stage.scrollLeft=0;
   const styled={...item('shape',170,250,110,60,'#224466'),shape:'rectangle',rotation:25,fill:true,fillColor:'#336699',shapeMirror:1,text:'原标签'};
   v.page.items.push(styled);v.selection=new Set([styled.id]);v.repaint();v.updateSelectionBar();await tick();
   const sizeHistory=v.undoStack.length,identity=styled.id;
   let chosen=shapeMenu(),applyType=button(chosen,'应用外形');
   check(byLabel(chosen,'图形类型').value==='rectangle'&&applyType.disabled,'unchanged type cannot write');
   mode(chosen,'图形类型','rounded');check(!applyType.disabled&&styled.shape==='rectangle','select alone does not commit');applyType.click();await tick();
   check(styled.shape==='rounded'&&styled.id===identity&&styled.rotation===25&&styled.fillColor==='#336699'&&styled.shapeMirror===1&&styled.text==='原标签'&&v.undoStack.length===sizeHistory+1,'explicit rounded transition preserves styles/label/id, one undo');
   chosen=shapeMenu();mode(chosen,'图形类型','circle');button(chosen,'应用外形').click();await tick();
   check(styled.shape==='ellipse'&&styled.w===styled.h&&!styled.ellipseAxes&&Math.abs(styled.x+styled.w/2-225)<1e-5&&Math.abs(styled.y+styled.h/2-280)<1e-5,'real circle locks dimensions around same centre');
   chosen=shapeMenu();mode(chosen,'图形类型','triangle');styled.locked=true;button(chosen,'应用外形').click();await tick();delete styled.locked;
   check(styled.shape==='ellipse'&&v.undoStack.length===sizeHistory+2,'late lock preserves actual object and undo');
   v.selection.add(tracked.id);v.updateSelectionBar();await tick();chosen=shapeMenu();
   check(!byLabel(chosen,'图形类型'),'multi-selection cannot convert type');byLabel(chosen,'关闭').click();
   v.render=()=>{};await v.undo();check(v.page.items.some(o=>o.id===identity&&o.shape==='rounded'),'undo old geometry and id');v.render=realRender;
   window.__penbookTestLocale='en';window.__penbookTestEn=true;
   v.render();await tick();v.setTool('lasso');
   const englishShape=v.page.items.find(o=>o.id===identity);
   v.selection=new Set([englishShape.id]);v.updateSelectionBar();await tick();
   const changeMenu=byLabel(v.contextEl,'Lasso type: Freehand lasso');
   check(changeMenu?.title==='Lasso type'&&pathOf(changeMenu)===ICONS.lasso,'English locale uses same lasso glyph and shows current mode in aria only');
   changeMenu.click();await tick();button(panel(),'Rectangle selection').click();await tick();
   check(byLabel(v.contextEl,'Lasso type: Rectangle selection')&&v.plugin.settings.lassoMode==='rectangle','localized mode selection does not translate its persisted ID');
   const notebook=v.toolbarRight.querySelector('[data-pb-notebook-options]');
   check(notebook?.getAttribute('aria-label')==='Notebook and page options','localized notebook options retain stable focus selector');
   const pen=v.penButtons.get('pen');
   check(pen?.title==='Fountain pen (P)'&&pathOf(pen)===ICONS.pen,'English tooltip uses same canonical shortcut and icon');
   const opts=byLabel(v.selectionBar,'More object actions');opts.click();await tick();
   check(panel().textContent.includes('Selected objects')&&button(panel(),'Deselect'),'English object menu and translated parameterized counts');
   check(englishShape.text==='原标签'&&englishShape.id===identity&&englishShape.shape==='rounded','English editor never localizes model IDs or user writing');
   byLabel(panel(),'Close')?.click();
   const anchor=v.root.createEl('button',{cls:'pb-button',text:'Transform test anchor'});anchor.focus();rememberAnchor(anchor);
   const runTransform=async(scale,angle)=>{
     const task=v.transform();await tick();
     const fields=Array.from(panel().querySelectorAll('input'));
     for(const [j,value] of [[0,angle],[1,scale]]){fields[j].value=String(value);fields[j].dispatchEvent(new Event('input',{bubbles:true}));}
     const apply=Array.from(panel().querySelectorAll('button')).at(-1);apply.click();await task;await tick();
   };
   const beforeForm=englishShape.width??2,shapeWidth=englishShape.w;
   await runTransform(135,0);
   check(near(englishShape.width,beforeForm*1.35)&&near(englishShape.w,shapeWidth*1.35),'real selected transform form writes the same width factor to the model');
   await runTransform(100,25);
   check(near(englishShape.width,beforeForm*1.35),'rotation-only transform form retains numeric width');
   v.releaseSurfaces();await v.pdfs.clear();

 };
 run().then(()=>fetch('/result',{method:'POST',body:'pass'}),e=>fetch('/result',{method:'POST',body:e.stack||String(e)}));
`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},write:false,bundle:true,platform:'browser',format:'iife',external:['node:*','fs','path'],loader:{'.svg':'text'},plugins:[stub,pdfWorkerSourcePlugin,await pdfAssetsPlugin()]});
const styles=await readFile('styles.css','utf8'),dir=await mkdtemp(join(tmpdir(),'penbook-shape-ui-'));
let result;const done=new Promise(ok=>result=ok);
let client;let serial=0;
async function cdp(){
  if(client)return client;
  const [port]=String(await readFile(join(dir,'profile','DevToolsActivePort'),'utf8')).split('\n');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const session=new WebSocket(pages.find(page=>page.type==='page'&&page.url.startsWith('http://127.0.0.1:')).webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{session.addEventListener('open',ok,{once:true});session.addEventListener('error',fail,{once:true});});
  const waiting=new Map();session.addEventListener('message',e=>{
    const out=JSON.parse(e.data),hook=waiting.get(out.id);if(!hook)return;
    waiting.delete(out.id);clearTimeout(hook.timer);if(out.error)hook.fail(new Error(out.error.message));else hook.ok(out.result);
  });
  const send=(method,params={})=>new Promise((ok,fail)=>{
    const id=++serial,timer=setTimeout(()=>{waiting.delete(id);fail(Error('CDP timeout '+method));},2000);
    waiting.set(id,{ok,fail,timer});session.send(JSON.stringify({id,method,params}));
  });
  await send('DOM.enable');await send('CSS.enable');
  client={send,close:()=>session.close()};return client;
}
async function nativeInteraction(target,mode){
  assert(['swatch','trash','touch'].includes(target));
  assert(['hover','active','clear','tap'].includes(mode));
  const {send}=await cdp(),selector='[data-pb-icon-sample="'+target+'"]';
  const evaluated=await send('Runtime.evaluate',{expression:`(()=>{const b=document.querySelector('${selector}'),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,visible:b.contains(document.elementFromPoint(x,y))}})()`,returnByValue:true});
  const {x,y,visible}=evaluated.result.value;
  if(mode!=='clear')assert(visible,'icon target obscured '+target+' '+JSON.stringify({x,y}));
  if(mode==='tap'){
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    try{
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await new Promise(r=>setTimeout(r,100));
    }finally{await send('Emulation.setTouchEmulationEnabled',{enabled:false});}
  }else if(mode==='clear'){
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:1,y:1,button:'left',clickCount:1});
  }else if(mode==='hover'){
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  }else{
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  }
}

const server=createServer(async(req,res)=>{
  if(req.url?.startsWith('/pseudo?')){
    const p=new URL(req.url,'http://localhost').searchParams;
    try{await nativeInteraction(p.get('target'),p.get('mode'));res.end('ok');}catch(error){res.writeHead(500).end(String(error));}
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
  const proc=spawn(browser,['--headless','--remote-debugging-port=0','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+join(dir,'profile'),url]);
  let log='';proc.stderr.setEncoding('utf8').on('data',s=>log+=s);
  const closed=new Promise((ok,fail)=>{proc.on('error',fail);proc.on('close',ok);});
  let stop;
  try{assert.equal(await Promise.race([done,closed.then(code=>'Chromium quit '+code+': '+log),new Promise(ok=>stop=setTimeout(()=>ok('Chromium timeout '+log),30000))]),'pass');}
  finally{clearTimeout(stop);client?.close();proc.kill();await closed.catch(()=>{});}
  console.log('PASS accessible selection glyphs, native light/dark hover and narrow touch; real shape toolbar: fill and contour legacy cases, semantic connectors, fixed-edge resized oval and adjusted pen width, four quick-side buttons and paired undo, multiple draggable bends, endpoint rebind and invalid-drop cancellation.');
}finally{server.close();await rm(dir,{recursive:true,force:true});}
