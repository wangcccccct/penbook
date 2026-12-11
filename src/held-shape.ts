import type {Item, Point} from './model';
import {axisResizable,objectFrame,resizeHandleAt,resizeFromFrame,type ResizeHandle,type ResizeFrame} from './shape-resize';

type XY=[number,number];
type Hold={shape:Item;frame:ResizeFrame;axis:ResizeHandle['axis'];radius:number;dead:number;bearing?:XY;angle:number};
const supported=new Set(['line','arrow','triangle','ellipse','rectangle']);
const vector=(f:ResizeFrame,p:Point):XY=>[p[0]-f.cx,p[1]-f.cy];
const length=(p:XY)=>Math.hypot(...p);
const dot=(a:XY,b:XY)=>a[0]*b[0]+a[1]*b[1];

export function startHeldShape(shape:Item,point:Point,zoom=1):Hold|undefined{
  if(shape.kind!=='shape'||!shape.shape||!supported.has(shape.shape)||Math.min(shape.w,shape.h)<=0)return;
  if((shape.shape==='line'||shape.shape==='arrow')&&shape.points?.length!==2||shape.shape==='triangle'&&shape.points?.length!==3)return;
  const frame=objectFrame(shape),v=vector(frame,point),r=length(v);
  if(!Number.isFinite(r))return;
  const handle=resizeHandleAt(frame,[point[0],point[1]],axisResizable(shape));
  if(!handle)return;
  // A small screen-space dead zone keeps the angle from flipping at the pivot.
  const dead=Math.min(3/zoom,Math.hypot(shape.w,shape.h)*.08);
  return {shape,frame,axis:handle.axis,radius:r>dead?r:0,dead,bearing:r>dead?v:undefined,angle:0};
}

function crossesPivot(a:XY,b:XY,dead:number){
  const step:XY=[b[0]-a[0],b[1]-a[1]],n=dot(step,step),t=n?-dot(a,step)/n:0;
  return t>0&&t<1&&Math.hypot(a[0]+t*step[0],a[1]+t*step[1])<=dead;
}

export function moveHeldShape(state:Hold,point:Point):{shape:Item;marker:XY}|undefined{
  const {shape,frame,axis,dead,bearing}=state,marker:XY=[point[0],point[1]],v=vector(frame,point),r=length(v);
  if(!Number.isFinite(r))return;
  if(!state.radius&&r>dead)state.radius=r;
  if(r<=dead)state.bearing=undefined;
  else{
    if(bearing&&!crossesPivot(bearing,v,dead)){
      const turn=Math.atan2(bearing[0]*v[1]-bearing[1]*v[0],dot(bearing,v));
      state.angle+=turn;
    }
    state.bearing=v;
  }
  const scale=state.radius?Math.min(20,Math.max(.05,r/state.radius)):1;
  const d=(state.angle%(2*Math.PI))*180/Math.PI,rotation=shape.rotation+d;
  const sx=axis==='height'?1:scale,sy=axis==='width'?1:scale;
  const unchanged=Math.abs(scale-1)<1e-10&&Math.abs(d)<1e-9;
  return {shape:unchanged?shape:{...shape,...resizeFromFrame(shape,frame,[sx,sy]),rotation},marker};
}
