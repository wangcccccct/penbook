import {t} from './i18n';
import type {InkProfile,Point} from './model';
import type {PaperWindow} from './ruler-viewport';

export const RULER_DEPTH=28; // page units, shared by the guide and pen geometry
export type Ruler={a:Point;b:Point};
export type RulerLatch={x:number;y:number;edgeX:number;edgeY:number;ux:number;uy:number;edge:'top'|'bottom';pencil?:{width:number;color:string;ink:InkProfile}};
export function initialRuler(width:number,height:number):Ruler{
  return {a:[width*.24,height*.43,.5],b:[width*.76,height*.43,.5]};
}
/** Center the physical band, rather than its top edge, in the visible page window. */
export function rulerInViewport(width:number,height:number,area:PaperWindow):Ruler|undefined{
  if(![width,height,area.x,area.y,area.w,area.h].every(Number.isFinite)||width<1||height<RULER_DEPTH||area.w<1||area.h<1)return;
  const length=Math.min(width*.52,area.w*.8),cx=Math.max(length/2,Math.min(width-length/2,area.x+area.w/2));
  const top=Math.max(0,Math.min(height-RULER_DEPTH,area.y+(area.h-RULER_DEPTH)/2));
  if(length<1)return;
  return{a:[cx-length/2,top,.5],b:[cx+length/2,top,.5]};
}
export function rulerGeometry({a,b}:Ruler){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  if(length<1)return;
  const ux=dx/length,uy=dy/length;
  return {a,b,length,ux,uy,nx:-uy,ny:ux,degrees:Math.atan2(dy,dx)*180/Math.PI};
}
export function latchRuler(p:Point,ruler:Ruler,zoom:number,clearance:number,slop=10):RulerLatch|undefined{
  const g=rulerGeometry(ruler);
  if(!g||!(zoom>0))return;
  const dx=p[0]-g.a[0],dy=p[1]-g.a[1],along=dx*g.ux+dy*g.uy;
  if(along<-slop/zoom||along>g.length+slop/zoom)return;
  const across=dx*g.nx+dy*g.ny;
  const radius=Math.max(0,clearance),top=-radius,bottom=RULER_DEPTH+radius;
  // Near either physical edge or the exposed nib centreline; the nearer physical edge wins.
  const dTop=Math.abs(across),dBottom=Math.abs(across-RULER_DEPTH);
  const edge=dTop<=dBottom?'top':'bottom',offset=edge==='top'?top:bottom;
  if(Math.min(Math.abs(across-offset),edge==='top'?dTop:dBottom)*zoom>slop)return;
  const line=edge==='top'?0:RULER_DEPTH;
  return {x:g.a[0]+g.nx*offset,y:g.a[1]+g.ny*offset,edgeX:g.a[0]+g.nx*line,edgeY:g.a[1]+g.ny*line,ux:g.ux,uy:g.uy,edge};
}
export function projectRulerStroke(p:Point,latch:RulerLatch):Point{
  const t=(p[0]-latch.x)*latch.ux+(p[1]-latch.y)*latch.uy;
  return [latch.x+latch.ux*t,latch.y+latch.uy*t,p[2]];
}
/** Track the visible span from accepted projected samples, not total pointer travel. */
export class RulerStrokeLength {
  private count=0;
  private min=0;
  private max=0;
  update(points:readonly Point[],ruler:RulerLatch){
    const first=points[0];if(!first)return 0;
    for(;this.count<points.length;this.count++){
      const p=points[this.count],along=(p[0]-first[0])*ruler.ux+(p[1]-first[1])*ruler.uy;
      this.min=Math.min(this.min,along);this.max=Math.max(this.max,along);
    }
    return this.max-this.min;
  }
}

/** Keep the readout in the active pane without announcing every pointer sample. */
export function showRulerStrokeLength(host:HTMLElement,distance:number|undefined,label?:HTMLElement){
  if(distance===undefined){label?.remove();return;}
  label??=host.createDiv('pb-ruler-gesture-length');
  const text=t("本笔：{0}",t("{0} 页单位",distance.toFixed(1)));
  if(label.textContent!==text)label.setText(text);
  return label;
}

/** Translate the existing nib geometry; don't apply clipping or change caps,
 * texture or dashes. The nearest real outline touches the guide. */
export function rulerEdgeOffset(latch:RulerLatch,x:number,y:number,geometry:readonly (readonly number[])[],radius=0):[number,number]{
  const side=latch.edge==='top'?-1:1,nx=-latch.uy*side,ny=latch.ux*side;
  let nearest=Infinity;
  for(const p of geometry){
    const distance=(x+p[0]-latch.edgeX)*nx+(y+p[1]-latch.edgeY)*ny-radius;
    if(!Number.isFinite(distance))return [0,0];
    if(distance<nearest)nearest=distance;
  }
  return Number.isFinite(nearest)?[-nearest*nx,-nearest*ny]:[0,0];
}
export function moveRulerHandle(ruler:Ruler,key:'a'|'b',point:Point,width:number,height:number):boolean{
  const p:Point=[Math.max(0,Math.min(width,point[0])),Math.max(0,Math.min(height,point[1])),point[2]];
  const other=ruler[key==='a'?'b':'a'];
  if(Math.hypot(other[0]-p[0],other[1]-p[1])<Math.min(width,height)*.025)return false;
  ruler[key]=p;return true;
}
function containedRuler(ruler:Ruler,dx:number,dy:number,width:number,height:number):Ruler|undefined{
  const g=rulerGeometry(ruler);if(!g)return;
  const xs=[g.a[0],g.b[0],g.a[0]+g.nx*RULER_DEPTH,g.b[0]+g.nx*RULER_DEPTH];
  const ys=[g.a[1],g.b[1],g.a[1]+g.ny*RULER_DEPTH,g.b[1]+g.ny*RULER_DEPTH];
  const minX=-Math.min(...xs),maxX=width-Math.max(...xs),minY=-Math.min(...ys),maxY=height-Math.max(...ys);
  if(minX>maxX||minY>maxY)return;
  dx=Math.max(minX,Math.min(maxX,dx));dy=Math.max(minY,Math.min(maxY,dy));
  return {a:[g.a[0]+dx,g.a[1]+dy,g.a[2]],b:[g.b[0]+dx,g.b[1]+dy,g.b[2]]};
}
export function moveRulerBody(ruler:Ruler,from:Ruler,dx:number,dy:number,width:number,height:number):boolean{
  const next=containedRuler(from,dx,dy,width,height);
  if(!next)return false;Object.assign(ruler,next);return true;
}
export function setRulerAngle(ruler:Ruler,degrees:number,width:number,height:number):boolean{
  const g=rulerGeometry(ruler);if(!g||!Number.isFinite(degrees))return false;
  const rad=(degrees%360)*Math.PI/180,cx=(g.a[0]+g.b[0])/2,cy=(g.a[1]+g.b[1])/2;
  const dx=Math.cos(rad)*g.length/2,dy=Math.sin(rad)*g.length/2;
  return moveRulerBody(ruler,{a:[cx-dx,cy-dy,.5],b:[cx+dx,cy+dy,.5]},0,0,width,height);
}

/** View-local guide controls. The ruler is never part of an ink/export layer. */
export function mountRuler(sheet:HTMLElement,ruler:Ruler,width:number,height:number,updated:(ruler:Ruler)=>void,blocked:()=>boolean,select?:()=>void):()=>void{
  sheet.querySelector('.pb-ruler')?.remove();
  const overlay=sheet.createDiv({cls:'pb-ruler',attr:{'aria-label':t("标尺")}});
  const edge=overlay.createDiv({cls:'pb-ruler-edge'});
  const body=edge.createEl('button',{cls:'pb-ruler-body',attr:{type:'button','aria-label':t("移动整把标尺，可用方向键"),'title':t("拖动中间，或用方向键移动整把标尺")}});
  const label=body.createSpan({cls:'pb-ruler-length',attr:{'aria-hidden':'true'}});
  const handles={a:handle('a',t("标尺起点")),b:handle('b',t("标尺终点"))};
  function draw(){
    const g=rulerGeometry(ruler);if(!g)return;
    edge.setCssProps({'--pb-ruler-left':g.a[0]/width*100+'%','--pb-ruler-top':g.a[1]/height*100+'%','--pb-ruler-length':g.length/width*100+'%','--pb-ruler-aspect':String(g.length/RULER_DEPTH),'--pb-ruler-angle':g.degrees+'deg','--pb-ruler-tick':10/g.length*100+'%'});
    label.setText(t("{0} 页单位",g.length.toFixed(1)));
    for(const key of ['a','b'] as const)handles[key].setCssProps({'--pb-ruler-left':ruler[key][0]/width*100+'%','--pb-ruler-top':ruler[key][1]/height*100+'%'});
    updated(ruler);
  }
  function place(control:HTMLButtonElement,move:(from:Ruler,dx:number,dy:number)=>boolean){
    let drag:{id:number;x:number;y:number;from:Ruler}|undefined;
    control.addEventListener('pointerdown',e=>{
      if(e.button!==0||drag||blocked())return;
      select?.();e.stopPropagation();const r=sheet.getBoundingClientRect();
      drag={id:e.pointerId,x:(e.clientX-r.left)*width/r.width,y:(e.clientY-r.top)*height/r.height,from:{a:[...ruler.a],b:[...ruler.b]}};
      control.setPointerCapture(e.pointerId);
    });
    control.addEventListener('pointermove',e=>{
      if(drag?.id!==e.pointerId||blocked())return;
      const r=sheet.getBoundingClientRect(),dx=(e.clientX-r.left)*width/r.width-drag.x,dy=(e.clientY-r.top)*height/r.height-drag.y;
      if(move(drag.from,dx,dy))draw();
    });
    control.addEventListener('lostpointercapture',()=>{drag=undefined;});
    control.addEventListener('pointercancel',()=>{drag=undefined;});
    control.addEventListener('click',()=>{if(!blocked())select?.();});
    control.addEventListener('keydown',e=>{
      const directions:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},v=directions[e.key];
      if(!v)return;e.preventDefault();e.stopPropagation();
      const step=e.shiftKey?15:3;if(!blocked()){select?.();if(move(ruler,v[0]*step,v[1]*step))draw();}
    });
  }
  function handle(key:'a'|'b',name:string){
    const control=overlay.createEl('button',{cls:'pb-ruler-handle',attr:{type:'button','aria-label':t("{0}，可用方向键移动",name),title:t("{0}，可拖动或用方向键移动",name)}});
    place(control,(from,dx,dy)=>moveRulerHandle(ruler,key,[from[key][0]+dx,from[key][1]+dy,.5],width,height));
    return control;
  }
  place(body,(from,dx,dy)=>moveRulerBody(ruler,from,dx,dy,width,height));
  draw();
  return draw;
}
