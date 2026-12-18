import {exitSurface} from './popup-motion';
import {t} from './i18n';
import {clientClip,clipRect,paperWindow,viewportRect} from './ruler-viewport';
import {RULER_DEPTH,rulerGeometry,moveRulerBody,showRulerStrokeLength,type Ruler} from './ruler';
import type { Item } from './model';
import { pageSvg } from './vector-ink';
import { Renderer, usesMultiply } from './render';

export interface ZoomArea { x:number; y:number; w:number; h:number }
export interface ZoomInput { rect:Pick<DOMRectReadOnly,'left'|'top'|'width'|'height'>; capture:HTMLElement; zoom:number }
export interface ZoomSurface {page:{id:string;width:number;height:number};sheet:HTMLElement;bg:HTMLCanvasElement;pdfSvg:SVGSVGElement;ink:HTMLCanvasElement;usesInkBackdrop?:boolean;vectorInk:{el:SVGSVGElement}}
const ns='http://www.w3.org/2000/svg';
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
export interface WritingLineSettings { left:number; right:number; height:number; guide:boolean; follow:boolean }
export const DEFAULT_WRITING_LINES:Readonly<WritingLineSettings>={left:0,right:0,height:24,guide:false,follow:true};
export function normalizeWritingLines(input?:Partial<WritingLineSettings>):WritingLineSettings{
  const n=(value:unknown,fallback:number,min:number,max:number)=>typeof value==='number'&&Number.isFinite(value)?clamp(Math.round(value),min,max):fallback;
  return{
    left:n(input?.left,DEFAULT_WRITING_LINES.left,0,40),right:n(input?.right,DEFAULT_WRITING_LINES.right,0,40),
    height:n(input?.height,DEFAULT_WRITING_LINES.height,4,128),
    guide:typeof input?.guide==='boolean'?input.guide:DEFAULT_WRITING_LINES.guide,
    follow:typeof input?.follow==='boolean'?input.follow:DEFAULT_WRITING_LINES.follow,
  };
}
export function nextWritingArea(area:ZoomArea,width:number,height:number,settings:WritingLineSettings,endX:number,endY:number,lineY:number){
  const left=width*settings.left/100,right=width*(1-settings.right/100);
  if(!settings.follow||endY<area.y||endY>area.y+area.h||right<=area.x||endX<left)return;
  const seesRight=right<=area.x+area.w+1e-4;
  const threshold=seesRight?(settings.right===0?Math.max(left,right-area.w*.1):Math.min(right,area.x+area.w)):area.x+area.w*.90;
  if(endX<threshold)return;
  if(!seesRight)return{x:Math.min(area.x+area.w*.72,right-area.w*.1)+area.w/2,y:area.y+area.h/2,lineY};
  const baseline=lineY+settings.height;
  if(baseline>=height-.5)return;
  // Keep the baseline in the same relative vertical spot if page bounds allow.
  return{x:left+area.w/2,y:area.y+area.h/2+(baseline-lineY),lineY:baseline};
}
export function zoomArea(cx:number,cy:number,paneWidth:number,paneHeight:number,pageWidth:number,pageHeight:number,scale:number):ZoomArea{
  const effective=Math.max(scale,paneWidth/pageWidth,paneHeight/pageHeight);
  const w=paneWidth/effective,h=paneHeight/effective;
  return{x:clamp(cx-w/2,0,Math.max(0,pageWidth-w)),y:clamp(cy-h/2,0,Math.max(0,pageHeight-h)),w,h};
}
export function zoomProjection(area:ZoomArea,pane:Pick<DOMRectReadOnly,'left'|'top'|'width'|'height'>,pageWidth:number,pageHeight:number){
  const sx=pane.width/area.w,sy=pane.height/area.h;
  return{left:pane.left-area.x*sx,top:pane.top-area.y*sy,width:pageWidth*sx,height:pageHeight*sy};
}
interface Callbacks {
  currentStroke:()=>boolean;
  fingerWrites:()=>boolean;
  down:(e:PointerEvent,input:ZoomInput)=>void;
  move:(e:PointerEvent)=>void;
  up:(e:PointerEvent)=>boolean|void;
  cancel:(e:PointerEvent)=>void;
  close:()=>void;
  pickRuler?:(guide:Ruler)=>void;
  moveRuler?:(guide:Ruler)=>void;
  lines?:{initial?:Partial<WritingLineSettings>;save:(value:WritingLineSettings)=>void};
}
export class WritingZoom{
  readonly pane:HTMLElement;
  private panel:HTMLElement;
  private bg:HTMLCanvasElement;
  private vector:SVGSVGElement;
  private rasterInk:HTMLCanvasElement;
  private pdf:SVGUseElement;
  private ink:SVGUseElement;
  private rulerShape:SVGRectElement;
  private ruler?:Ruler;
  private rulerDrag?:{pointer:number;x:number;y:number;sx:number;sy:number;guide:Ruler;from:Ruler};
  private rulerClip:SVGRectElement;
  private heldMarker:SVGCircleElement;
  private heldPoint?:[number,number];
  private previewCanvas:HTMLCanvasElement;
  private guide:SVGSVGElement;
  private guideLines:SVGLineElement[];
  private marker?:HTMLElement;
  private magnification:HTMLElement;
  private resize:ResizeObserver;
  private source?:ZoomSurface;
  private area?:ZoomArea;
  private stroke?:Item;
  private pixelW=1;
  private pixelH=1;
  private cx:number;
  private cy:number;
  private followBtn:HTMLButtonElement;
  private fingers=new Map<number,{x:number;y:number}>();
  private captured?:number;
  private strokeArea?:ZoomArea;
  private strokeViewport?:DOMRectReadOnly;
  private lineY?:number;
  private inkGesture=false;
  private frame?:number;
  private destroyed=false;
  private lines:WritingLineSettings;
  scale=2.5;
  constructor(readonly host:HTMLElement,readonly pageId:string,centerX:number,centerY:number,private renderer:Renderer,private events:Callbacks){
    this.cx=centerX;this.cy=centerY;this.lines=normalizeWritingLines(events.lines?.initial);
    this.panel=host.createDiv({cls:'pb-zoom-panel',attr:{role:'region','aria-label':t("放大书写")}});
    const controls=this.panel.createDiv('pb-zoom-controls');
    controls.createSpan({text:t("放大书写"),cls:'pb-zoom-title'});
    const button=(text:string,title:string,fn:()=>void)=>{const b=controls.createEl('button',{text,attr:{type:'button',title,'aria-label':title}});b.onclick=()=>{if(!this.events.currentStroke())fn();};return b;};
    button('−',t("缩小书写区域"),()=>this.changeScale(this.scale/1.25));
    this.magnification=controls.createSpan({cls:'pb-zoom-scale',attr:{'aria-live':'polite'}});
    button('+',t("放大书写区域"),()=>this.changeScale(this.scale*1.25));
    button('←',t("向左移动书写区域"),()=>this.pan(-.65,0));
    button('→',t("向右移动书写区域"),()=>this.pan(.65,0));
    button('↑',t("向上移动书写区域"),()=>this.pan(0,-.65));
    button('↓',t("向下移动书写区域"),()=>this.pan(0,.65));
    this.followBtn=button(t("续行"),t("切换书写到右边缘时自动前移"),()=>this.updateLines({follow:!this.lines.follow}));
    button(t("关闭"),t("关闭放大书写"),()=>this.events.close());
    const details=this.panel.createEl('details',{cls:'pb-zoom-line-options'});
    details.createEl('summary',{text:t("续行设置")});
    const fields=details.createDiv('pb-zoom-line-fields');
    const number=(key:'left'|'right'|'height',name:string,min:number,max:number)=>{
      const label=fields.createEl('label');label.createSpan({text:name});
      const field=label.createEl('input',{attr:{type:'number',min:String(min),max:String(max),step:'1'}});
      field.value=String(this.lines[key]);
      field.onchange=()=>{this.updateLines({[key]:Number.isFinite(field.valueAsNumber)?field.valueAsNumber:this.lines[key]});field.value=String(this.lines[key]);};
      field.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});
    };
    number('left',t("左边距（%）"),0,40);number('right',t("右边距（%）"),0,40);number('height',t("行高（页单位）"),4,128);
    const guideLabel=fields.createEl('label'),guideToggle=guideLabel.createEl('input',{attr:{type:'checkbox'}});
    guideLabel.createSpan({text:t("显示书写参考线")});guideToggle.checked=this.lines.guide;
    guideToggle.onchange=()=>{this.updateLines({guide:guideToggle.checked});guideToggle.checked=this.lines.guide;};
    this.pane=this.panel.createDiv({cls:'pb-zoom-pane',attr:{tabindex:'0','aria-label':t("放大书写区域。方向键移动，滚轮缩放，Esc 关闭")}});
    this.bg=this.pane.createEl('canvas',{cls:'pb-zoom-raster'});
    this.vector=pageSvg(1,1,'pb-zoom-vector');
    const makeUse=()=>{const u=this.pane.doc.createElementNS(ns,'use');this.vector.append(u);return u;};
    this.pdf=makeUse();this.ink=makeUse();this.pane.append(this.vector);
    this.rasterInk=this.pane.createEl('canvas',{cls:'pb-zoom-raster-ink'});
    this.previewCanvas=this.pane.createEl('canvas',{cls:'pb-zoom-preview'});
    this.guide=pageSvg(1,1,'pb-zoom-line-guide');this.pane.append(this.guide);
    this.guideLines=Array.from({length:4},(_,i)=>{const line=this.pane.doc.createElementNS(ns,'line');if(i>=2)line.classList.add('pb-zoom-baseline');this.guide.append(line);return line;});
    const guide=pageSvg(1,1,'pb-zoom-ruler');
    guide.setAttribute('aria-hidden','true');
    const ruleClip=this.pane.doc.createElementNS(ns,'clipPath');
    ruleClip.id='pb-zoom-ruler-edge-'+crypto.randomUUID();
    this.rulerClip=this.pane.doc.createElementNS(ns,'rect');
    this.rulerClip.setAttribute('height',String(RULER_DEPTH));
    ruleClip.append(this.rulerClip);guide.append(ruleClip);
    this.rulerShape=this.pane.doc.createElementNS(ns,'rect');
    this.rulerShape.setAttribute('clip-path','url(#'+ruleClip.id+')');
    this.rulerShape.setAttribute('height',String(RULER_DEPTH));
    this.rulerShape.classList.add('pb-zoom-hidden');
    this.heldMarker=this.pane.doc.createElementNS(ns,'circle');
    this.heldMarker.setAttribute('fill','var(--background-primary)');
    this.heldMarker.setAttribute('stroke','var(--interactive-accent)');
    this.heldMarker.setAttribute('stroke-width','1.5');
    this.heldMarker.setAttribute('vector-effect','non-scaling-stroke');
    this.heldMarker.classList.add('pb-held-shape-marker','pb-zoom-hidden');
    guide.append(this.rulerShape,this.heldMarker);this.pane.append(guide);
    this.bg.width=this.bg.height=this.rasterInk.width=this.rasterInk.height=this.previewCanvas.width=this.previewCanvas.height=1;
    this.resize=new ResizeObserver(()=>this.requestRefresh());this.resize.observe(this.pane);
    this.pane.addEventListener('pointerdown',this.down);
    this.pane.addEventListener('pointermove',this.move);
    this.pane.addEventListener('pointerup',this.up);
    this.pane.addEventListener('pointercancel',this.cancel);
    this.pane.addEventListener('lostpointercapture',this.cancel);
    this.pane.addEventListener('wheel',this.wheel,{passive:false});
    this.panel.addEventListener('keydown',this.key);
    this.syncButtons();
  }
  destroy(){
    this.destroyed=true;this.resize.disconnect();if(this.frame!==undefined)this.host.win.cancelAnimationFrame(this.frame);this.frame=undefined;
    this.marker?.remove();exitSurface(this.panel,()=>{this.panel.remove();this.bg.width=this.bg.height=this.rasterInk.width=this.rasterInk.height=this.previewCanvas.width=this.previewCanvas.height=1;});
  }
  private syncButtons(){this.magnification.setText(this.scale.toFixed(1)+'×');this.followBtn.setAttribute('aria-pressed',String(this.lines.follow));}
  private updateLines(patch:Partial<WritingLineSettings>){
    if(this.events.currentStroke())return;
    this.lines=normalizeWritingLines({...this.lines,...patch});
    this.events.lines?.save({...this.lines});this.syncButtons();this.requestRefresh();
  }
  private drawGuide(a:ZoomArea,pageWidth:number){
    this.guide.classList.toggle('pb-zoom-hidden',!this.lines.guide);
    if(!this.lines.guide)return;
    this.guide.setAttribute('viewBox',[a.x,a.y,a.w,a.h].join(' '));
    const l=pageWidth*this.lines.left/100,r=pageWidth*(1-this.lines.right/100),h=this.lines.height;
    const active=this.lineY??a.y+a.h/2;
    const y=active+Math.floor((a.y-active)/h)*h;
    const offset=active>=a.y&&active<a.y+a.h?active:y+h;
    for(const [i,v] of [[l,a.y,l,a.y+a.h],[r,a.y,r,a.y+a.h],[l,offset,r,offset],[l,offset+h,r,offset+h]].entries()){
      ['x1','y1','x2','y2'].forEach((name,j)=>this.guideLines[i].setAttribute(name,String(v[j])));
    }
  }
  attach(source:ZoomSurface){
    if(source.page.id!==this.pageId)return;
    if(source!==this.source){
      this.marker?.remove();
      this.marker=source.sheet.createDiv({cls:'pb-zoom-marker',attr:{'aria-hidden':'true'}});
      this.source=source;
      for(const [target,id] of [[source.pdfSvg,this.pdf],[source.vectorInk.el,this.ink]] as const){
        if(!target.id)target.id='pb-zoom-source-'+crypto.randomUUID();
        id.setAttribute('href','#'+target.id);
        id.setAttribute('width',String(source.page.width));id.setAttribute('height',String(source.page.height));
      }
    }
    this.requestRefresh();
  }
  visiblePaperWindow(){
    const s=this.source;if(!s||this.destroyed||!this.pane.isConnected)return;
    const screen=this.vector.getBoundingClientRect(),host=clientClip(this.host),viewport=viewportRect(this.host.win);
    const visible=host&&clipRect(host,viewport);
    if(!visible||screen.width<=0||screen.height<=0)return;
    const area=this.captured!==undefined&&this.area?this.area:zoomArea(this.cx,this.cy,screen.width,screen.height,s.page.width,s.page.height,this.scale);
    return paperWindow(screen,visible,area);
  }
  private rulerLengthLabel?:HTMLElement;
  setRulerStrokeLength(distance?:number){
    this.rulerLengthLabel=showRulerStrokeLength(this.pane,distance,this.rulerLengthLabel);
  }
  setRulerSelected(selected:boolean){this.rulerShape.classList.toggle('pb-ruler-selected',selected);}
  setRuler(ruler:Ruler|undefined){
    if(this.rulerDrag&&this.rulerDrag.guide!==ruler){
      const {pointer}=this.rulerDrag;this.rulerDrag=undefined;
      if(this.pane.hasPointerCapture(pointer))this.pane.releasePointerCapture(pointer);
    }
    this.ruler=ruler;
    const shape=ruler&&rulerGeometry(ruler);
    this.rulerShape.classList.toggle('pb-zoom-hidden',!shape);
    if(shape){
      this.rulerShape.setAttribute('width',String(shape.length));
      this.rulerClip.setAttribute('width',String(shape.length));
      this.rulerShape.setAttribute('transform',`translate(${shape.a[0]} ${shape.a[1]}) rotate(${shape.degrees})`);
    }
  }
  requestRefresh(){
    if(this.destroyed||this.frame!==undefined)return;
    this.frame=this.host.win.requestAnimationFrame(()=>{this.frame=undefined;this.draw();});
  }
  abortStrokeCapture(pointer:number){
    if(this.captured!==pointer)return;
    this.captured=undefined;this.strokeArea=undefined;this.strokeViewport=undefined;this.inkGesture=false;
    if(this.pane.hasPointerCapture(pointer))this.pane.releasePointerCapture(pointer);
    this.requestRefresh();
  }
  preview(value?:Item,heldPoint?:[number,number]){
    this.stroke=value;this.heldPoint=heldPoint;
    this.drawPreview();
  }
  private draw(){
    const s=this.source;if(!s||this.destroyed||!s.sheet.isConnected)return;
    const bounds=this.vector.getBoundingClientRect();
    if(bounds.width<1||bounds.height<1)return;
    if(this.captured===undefined||!this.area){
      const a=zoomArea(this.cx,this.cy,bounds.width,bounds.height,s.page.width,s.page.height,this.scale);
      this.area=a;this.cx=a.x+a.w/2;this.cy=a.y+a.h/2;
    }
    const a=this.area;
    this.marker?.setCssProps({'--pb-zoom-x':a.x/s.page.width*100+'%','--pb-zoom-y':a.y/s.page.height*100+'%',
      '--pb-zoom-w':a.w/s.page.width*100+'%','--pb-zoom-h':a.h/s.page.height*100+'%'});
    const viewBox=[a.x,a.y,a.w,a.h].join(' ');
    this.vector.setAttribute('viewBox',viewBox);
    this.rulerShape.ownerSVGElement?.setAttribute('viewBox',viewBox);
    this.drawGuide(a,s.page.width);
    const pdfHidden=s.pdfSvg.classList.contains('pb-vector-hidden'),inkHidden=s.vectorInk.el.classList.contains('pb-vector-hidden');
    this.pdf.classList.toggle('pb-zoom-hidden',pdfHidden||!!s.usesInkBackdrop);
    this.ink.classList.toggle('pb-zoom-hidden',inkHidden);
    const pixels=Math.min(2,this.host.win.devicePixelRatio,Math.sqrt(1_000_000/(bounds.width*bounds.height)));
    const w=Math.max(1,Math.round(bounds.width*pixels)),h=Math.max(1,Math.round(bounds.height*pixels));
    this.pixelW=w;this.pixelH=h;
    const copy=(canvas:HTMLCanvasElement,dest:HTMLCanvasElement)=>{
      if(dest.width!==w)dest.width=w;if(dest.height!==h)dest.height=h;
      const ctx=dest.getContext('2d')!;ctx.clearRect(0,0,w,h);
      if(canvas.width<=1||canvas.height<=1)return;
      const x=canvas.width/s.page.width,y=canvas.height/s.page.height;
      ctx.drawImage(canvas,a.x*x,a.y*y,a.w*x,a.h*y,0,0,w,h);
    };
    if(pdfHidden)copy(s.bg,this.bg);else if(this.bg.width!==1||this.bg.height!==1)this.bg.width=this.bg.height=1;
    if(inkHidden)copy(s.ink,this.rasterInk);else if(this.rasterInk.width!==1||this.rasterInk.height!==1)this.rasterInk.width=this.rasterInk.height=1;
    this.drawPreview();
  }
  private drawPreview(){
    const a=this.area,o=this.stroke,c=this.previewCanvas,marker=this.heldPoint;
    this.heldMarker.classList.toggle('pb-zoom-hidden',!a||!marker);
    if(a&&marker){
      this.heldMarker.setAttribute('cx',String(marker[0]));this.heldMarker.setAttribute('cy',String(marker[1]));
      this.heldMarker.setAttribute('r',String(5*a.w/Math.max(1,this.pane.clientWidth)));
    }
    if(!a||!o){if(c.width!==1||c.height!==1)c.width=c.height=1;return;}
    if(c.width!==this.pixelW)c.width=this.pixelW;if(c.height!==this.pixelH)c.height=this.pixelH;
    c.classList.toggle('pb-zoom-multiply',usesMultiply(o));
    const ctx=c.getContext('2d')!;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height);
    ctx.scale(c.width/a.w,c.height/a.h);ctx.translate(-a.x,-a.y);this.renderer.draw(ctx,o);
  }
  private pan(dx:number,dy:number){const a=this.area;if(!a)return;this.cx+=a.w*dx;this.cy+=a.h*dy;this.draw();}
  private changeScale(scale:number,anchorX=.5,anchorY=.5){
    const source=this.source,old=this.area,r=this.vector.getBoundingClientRect();
    if(!source||!old)return;
    this.scale=clamp(scale,1.5,8);
    const next=zoomArea(this.cx,this.cy,r.width,r.height,source.page.width,source.page.height,this.scale);
    this.cx=old.x+old.w*anchorX+next.w*(.5-anchorX);this.cy=old.y+old.h*anchorY+next.h*(.5-anchorY);
    this.draw();this.syncButtons();
  }
  private wheel=(e:WheelEvent)=>{
    e.preventDefault();e.stopPropagation();if(this.events.currentStroke())return;
    if(e.shiftKey){this.pan(e.deltaY/300,0);return;}
    const r=this.vector.getBoundingClientRect();
    const scale=this.scale*Math.exp(clamp(-e.deltaY*.002,-.3,.3));
    this.changeScale(scale,clamp((e.clientX-r.left)/r.width,0,1),clamp((e.clientY-r.top)/r.height,0,1));
  };
  private key=(e:KeyboardEvent)=>{
    const d:Record<string,[number,number]>={ArrowLeft:[-.35,0],ArrowRight:[.35,0],ArrowUp:[0,-.35],ArrowDown:[0,.35]};
    if(e.key==='Escape'&&!this.events.currentStroke()){e.preventDefault();e.stopPropagation();this.events.close();}
    else if(e.target===this.pane&&d[e.key]&&!this.events.currentStroke()){e.preventDefault();e.stopPropagation();this.pan(...d[e.key]);}
  };
  private down=(e:PointerEvent)=>{
    e.preventDefault();e.stopPropagation();if(this.captured!==undefined||this.rulerDrag||this.events.currentStroke()||!this.source)return;
    if(e.target===this.rulerShape){
      const guide=this.ruler,area=this.area,r=this.vector.getBoundingClientRect();
      if(e.button!==0||this.fingers.size||!guide||!area||!r.width||!r.height)return;
      this.events.pickRuler?.(guide);this.pane.setPointerCapture(e.pointerId);
      this.rulerDrag={pointer:e.pointerId,x:e.clientX,y:e.clientY,sx:area.w/r.width,sy:area.h/r.height,guide,from:{a:[...guide.a],b:[...guide.b]}};
      return;
    }
    if(e.pointerType==='touch'&&!this.events.fingerWrites()){this.pane.setPointerCapture(e.pointerId);this.fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});return;}
    if(e.pointerType!=='touch'&&e.button!==0&&e.pointerType!=='pen')return;
    this.draw();const a=this.area;if(!a)return;const pane=this.vector.getBoundingClientRect();
    this.events.down(e,{rect:zoomProjection(a,pane,this.source.page.width,this.source.page.height),capture:this.pane,zoom:pane.width/a.w});
    if(this.events.currentStroke()){
      this.captured=e.pointerId;this.strokeArea=a;this.strokeViewport=pane;this.fingers.clear();
      this.inkGesture=e.pointerType!=='pen'||e.button===0&&(e.buttons&32)===0;
      const y=a.y+(e.clientY-pane.top)/pane.height*a.h;
      if(this.lineY===undefined||Math.abs(this.lineY-y)>this.lines.height*.5)this.lineY=y;
      this.drawGuide(a,this.source.page.width);
    }
  };
  private move=(e:PointerEvent)=>{
    e.stopPropagation();
    const drag=this.rulerDrag,page=this.source?.page;
    if(drag){
      if(drag.pointer===e.pointerId&&page&&moveRulerBody(drag.guide,drag.from,(e.clientX-drag.x)*drag.sx,(e.clientY-drag.y)*drag.sy,page.width,page.height)){
        this.setRuler(drag.guide);this.events.moveRuler?.(drag.guide);
      }
      return;
    }
    const old=this.fingers.get(e.pointerId);
    if(old){const r=this.vector.getBoundingClientRect();if(this.fingers.size>1){const other=[...this.fingers.entries()].find(([id])=>id!==e.pointerId)?.[1];if(other){const from=Math.hypot(old.x-other.x,old.y-other.y),to=Math.hypot(e.clientX-other.x,e.clientY-other.y);if(from>3&&to>3)this.changeScale(this.scale*to/from,clamp(((e.clientX+other.x)/2-r.left)/r.width,0,1),clamp(((e.clientY+other.y)/2-r.top)/r.height,0,1));}}
      else this.pan((old.x-e.clientX)/r.width,(old.y-e.clientY)/r.height);
      this.fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});return;}
    if(this.captured===e.pointerId)this.events.move(e);
  };
  private up=(e:PointerEvent)=>{
    e.stopPropagation();if(this.rulerDrag?.pointer===e.pointerId){this.rulerDrag=undefined;return;}
    this.fingers.delete(e.pointerId);if(this.captured!==e.pointerId)return;
    const a=this.strokeArea,p=this.source?.page,r=this.strokeViewport,lineY=this.lineY;
    this.captured=undefined;this.strokeArea=undefined;this.strokeViewport=undefined;const heldShape=this.events.up(e);
    if(heldShape){this.requestRefresh();return;}
    if(!this.inkGesture||!a||!p||!r||lineY===undefined||e.clientX>r.right+1)return;
    const next=nextWritingArea(a,p.width,p.height,this.lines,a.x+(e.clientX-r.left)*a.w/r.width,a.y+(e.clientY-r.top)*a.h/r.height,lineY);
    if(next){this.cx=next.x;this.cy=next.y;this.lineY=next.lineY;this.draw();}
    else this.requestRefresh();
  };
  private cancel=(e:PointerEvent)=>{if(this.rulerDrag?.pointer===e.pointerId)this.rulerDrag=undefined;this.fingers.delete(e.pointerId);if(this.captured===e.pointerId){this.captured=undefined;this.strokeArea=undefined;this.strokeViewport=undefined;this.events.cancel(e);this.requestRefresh();}};
}
