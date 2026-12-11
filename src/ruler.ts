import type { Point } from './model';

export type Ruler={a:Point;b:Point};
export function initialRuler(width:number,height:number):Ruler{
  return {a:[width*.24,height*.43,.5],b:[width*.76,height*.43,.5]};
}
export function projectToRuler(p:Point,{a,b}:Ruler,zoom:number,slop=10):Point{
  const dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy;
  if(length2<1)return p;
  const t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length2;
  const x=a[0]+dx*t,y=a[1]+dy*t;
  // The physical edge has endpoints. Once latched, the same stroke extends
  // along the edge line rather than sticking at the handle or jumping off it.
  if(slop!==Infinity&&(t<-.02||t>1.02||Math.hypot(p[0]-x,p[1]-y)*zoom>slop))return p;
  return [x,y,p[2]];
}
export function moveRulerHandle(ruler:Ruler,key:'a'|'b',point:Point,width:number,height:number):boolean{
  const p:Point=[Math.max(0,Math.min(width,point[0])),Math.max(0,Math.min(height,point[1])),point[2]];
  const other=ruler[key==='a'?'b':'a'];
  if(Math.hypot(other[0]-p[0],other[1]-p[1])<Math.min(width,height)*.025)return false;
  ruler[key]=p;return true;
}

/** View-local guide controls. The ruler is never part of an ink/export layer. */
export function mountRuler(sheet:HTMLElement,ruler:Ruler,width:number,height:number):void{
  sheet.querySelector('.pb-ruler')?.remove();
  const overlay=sheet.createDiv({cls:'pb-ruler',attr:{'aria-label':'标尺'}});
  const edge=overlay.createDiv({cls:'pb-ruler-edge',attr:{'aria-hidden':'true'}});
  const handles={a:handle('a','标尺起点'),b:handle('b','标尺终点')};
  function draw(){
    const {a,b}=ruler,dx=b[0]-a[0],dy=b[1]-a[1];
    edge.setCssProps({'--pb-ruler-left':a[0]/width*100+'%','--pb-ruler-top':a[1]/height*100+'%','--pb-ruler-length':Math.hypot(dx,dy)/width*100+'%','--pb-ruler-angle':Math.atan2(dy,dx)+'rad'});
    for(const key of ['a','b'] as const)handles[key].setCssProps({'--pb-ruler-left':ruler[key][0]/width*100+'%','--pb-ruler-top':ruler[key][1]/height*100+'%'});
  }
  function handle(key:'a'|'b',name:string){
    const control=overlay.createEl('button',{cls:'pb-ruler-handle',attr:{type:'button','aria-label':name+'，可用方向键移动',title:name+'，可拖动或用方向键移动'}});
    let drag:{id:number;dx:number;dy:number;rect:DOMRect}|undefined;
    control.addEventListener('pointerdown',e=>{
      if(e.button!==0||drag)return;
      e.stopPropagation();const rect=sheet.getBoundingClientRect();
      drag={id:e.pointerId,dx:e.clientX-rect.left-ruler[key][0]/width*rect.width,dy:e.clientY-rect.top-ruler[key][1]/height*rect.height,rect};
      control.setPointerCapture(e.pointerId);
    });
    control.addEventListener('pointermove',e=>{
      if(drag?.id!==e.pointerId)return;
      const {dx,dy,rect}=drag;
      if(moveRulerHandle(ruler,key,[(e.clientX-rect.left-dx)*width/rect.width,(e.clientY-rect.top-dy)*height/rect.height,.5],width,height))draw();
    });
    control.addEventListener('lostpointercapture',()=>{drag=undefined;});
    control.addEventListener('keydown',e=>{
      const directions:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},v=directions[e.key];
      if(!v)return;e.preventDefault();e.stopPropagation();
      const p=ruler[key],step=e.shiftKey?15:3;
      if(moveRulerHandle(ruler,key,[p[0]+v[0]*step,p[1]+v[1]*step,p[2]],width,height))draw();
    });
    return control;
  }
  draw();
}
