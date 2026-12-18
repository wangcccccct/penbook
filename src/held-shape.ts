import type {Item, Point} from './model';
import {axisResizable,objectFrame,resizeHandleAt,resizeFromFrame,resizedShapeWidth,type ResizeHandle,type ResizeFrame} from './shape-resize';

type XY=[number,number];
type Hold= {kind:'line';shape:Item;anchor:XY;tip:XY;grab:XY}
  | {kind:'radial';shape:Item;frame:ResizeFrame;radius:number;dead:number}
  | {kind:'center';shape:Item;frame:ResizeFrame;axis:ResizeHandle['axis'];radius:number;dead:number;bearing?:XY;angle:number};
const supported=new Set(['line','arrow','triangle','ellipse','rectangle']);
const vector=(f:ResizeFrame,p:Point):XY=>[p[0]-f.cx,p[1]-f.cy];
const length=(p:XY)=>Math.hypot(...p);
const dot=(a:XY,b:XY)=>a[0]*b[0]+a[1]*b[1];

export function startHeldShape(shape:Item,point:Point,zoom=1):Hold|undefined{
  if(shape.kind!=='shape'||!shape.shape||!supported.has(shape.shape)||Math.min(shape.w,shape.h)<=0)return;
  if((shape.shape==='line'||shape.shape==='arrow')&&shape.points?.length!==2||shape.shape==='triangle'&&shape.points?.length!==3)return;
  if(shape.shape==='line'){
    const grab:XY=[point[0],point[1]],a=shape.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const world=([px,py]:Point):XY=>{
      const x=(px/shape.bw-.5)*shape.w,y=(py/shape.bh-.5)*shape.h;
      return [shape.x+shape.w/2+x*c-y*s,shape.y+shape.h/2+x*s+y*c];
    };
    const [anchor,tip]=shape.points!.map(world);
    if(![...grab,...anchor,...tip].every(Number.isFinite))return;
    return {kind:'line',shape,anchor,tip,grab};
  }
  const frame=objectFrame(shape),v=vector(frame,point),r=length(v);
  if(!Number.isFinite(r))return;
  // A small screen-space dead zone keeps the angle from flipping at the pivot.
  const dead=Math.min(3/zoom,Math.hypot(shape.w,shape.h)*.08);
  // A slightly imperfect hand-drawn circle can fit as an ellipse. While the pen
  // is still down, preserve the fitted proportions and orientation in either case.
  if(shape.shape==='ellipse')return {kind:'radial',shape,frame,radius:r>dead?r:0,dead};
  const handle=resizeHandleAt(frame,[point[0],point[1]],axisResizable(shape));
  if(!handle)return;
  return {kind:'center',shape,frame,axis:handle.axis,radius:r>dead?r:0,dead,bearing:r>dead?v:undefined,angle:0};
}

function crossesPivot(a:XY,b:XY,dead:number){
  const step:XY=[b[0]-a[0],b[1]-a[1]],n=dot(step,step),t=n?-dot(a,step)/n:0;
  return t>0&&t<1&&Math.hypot(a[0]+t*step[0],a[1]+t*step[1])<=dead;
}

export function moveHeldShape(state:Hold,point:Point):{shape:Item;marker:XY}|undefined{
  if(state.kind==='line'){
    const {shape,anchor,tip,grab}=state,marker:XY=[point[0],point[1]];
    if(!marker.every(Number.isFinite))return;
    const dx=marker[0]-grab[0],dy=marker[1]-grab[1];
    if(dx===0&&dy===0)return {shape,marker};
    // Move only the far end using the pointer's travel since recognition.
    // Keep the snapped starting pose even if the fitted tip was slightly off
    // the pointer. Bounding-box minima may change when crossing the anchor.
    const bx=tip[0]+dx,by=tip[1]+dy;
    const x=Math.min(anchor[0],bx),y=Math.min(anchor[1],by),
      w=Math.max(1,Math.abs(bx-anchor[0])),h=Math.max(1,Math.abs(by-anchor[1]));
    const oldLength=Math.hypot(tip[0]-anchor[0],tip[1]-anchor[1]),newLength=Math.hypot(bx-anchor[0],by-anchor[1]);
    return {marker,shape:{...shape,x,y,w,h,bw:w,bh:h,rotation:0,...resizedShapeWidth(shape,w,h,oldLength>1e-9?newLength/oldLength:1),
      points:[[anchor[0]-x,anchor[1]-y,.5],[bx-x,by-y,.5]]}};
  }
  if(state.kind==='radial'){
    const {shape,frame}=state,marker:XY=[point[0],point[1]],r=length(vector(frame,point));
    if(!Number.isFinite(r))return;
    if(!state.radius&&r>state.dead)state.radius=r;
    const scale=state.radius?Math.min(20,Math.max(.05,r/state.radius)):1;
    if(Math.abs(scale-1)<1e-10)return {shape,marker};
    return {marker,shape:{...shape,...resizeFromFrame(shape,frame,[scale,scale]),...resizedShapeWidth(shape,shape.w*scale,shape.h*scale)}};
  }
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
  return {shape:unchanged?shape:{...shape,...resizeFromFrame(shape,frame,[sx,sy]),...resizedShapeWidth(shape,shape.w*sx,shape.h*sy),rotation},marker};
}
