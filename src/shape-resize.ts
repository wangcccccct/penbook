import type {Item} from './model';

export type ResizeFrame={cx:number;cy:number;w:number;h:number;angle:number};
export type ResizeHandle={x:number;y:number;axis:'uniform'|'width'|'height'};
type XY=readonly [number,number];
export const axisResizable=(o:Item)=>o.kind==='shape'&&o.shape==='ellipse'&&
  (o.ellipseAxes===true||Math.abs(o.w-o.h)>Math.max(o.w,o.h)*1e-6);
export const resizeHandles=(f:ResizeFrame,axes=false):ResizeHandle[]=>{
  const x=f.w/2,y=f.h/2;
  const c:ResizeHandle[]=[{x:-x,y:-y,axis:'uniform'},{x,y:-y,axis:'uniform'},{x,y,axis:'uniform'},{x:-x,y,axis:'uniform'}];
  const height=axes?'height':'uniform',width=axes?'width':'uniform';
  c.push({x:0,y:-y,axis:height},{x,y:0,axis:width},{x:0,y,axis:height},{x:-x,y:0,axis:width});
  return c;
};
export const objectFrame=(o:Item):ResizeFrame=>({cx:o.x+o.w/2,cy:o.y+o.h/2,w:o.w,h:o.h,angle:o.rotation*Math.PI/180});
export function resizeHandleAt(f:ResizeFrame,point:XY,axes:boolean,r=Infinity){
  const local=localResizePoint(f,point);
  let best:ResizeHandle|undefined,distance=r;
  for(const h of resizeHandles(f,axes)){const d=Math.hypot(local[0]-h.x,local[1]-h.y);if(d<distance){best=h;distance=d;}}
  return best;
}
function localResizePoint(f:ResizeFrame,p:XY):[number,number]{
  const x=p[0]-f.cx,y=p[1]-f.cy,c=Math.cos(f.angle),s=Math.sin(f.angle);
  return [x*c+y*s,y*c-x*s];
}
const clamp=(v:number)=>Math.min(20,Math.max(.05,v));
export function resizeFactors(f:ResizeFrame,h:ResizeHandle,start:XY,point:XY):[number,number]{
  const a=localResizePoint(f,start),b=localResizePoint(f,point),dx=b[0]-a[0],dy=b[1]-a[1];
  if(h.axis==='width')return [clamp(1+dx/h.x),1];
  if(h.axis==='height')return [1,clamp(1+dy/h.y)];
  const v=clamp(1+(dx*h.x+dy*h.y)/Math.max(Number.EPSILON,h.x*h.x+h.y*h.y));return [v,v];
}
export function resizeFromFrame(o:Item,f:ResizeFrame,[sx,sy]:XY){
 const local=localResizePoint(f,[o.x+o.w/2,o.y+o.h/2]),lx=local[0]*sx,ly=local[1]*sy;
 const s=Math.sin(f.angle),c=Math.cos(f.angle),w=o.w*sx,h=o.h*sy;
 // Keep original bw/bh and paths: renderers already use w/bw and h/bh.
 return {x:f.cx+lx*c-ly*s-w/2,y:f.cy+lx*s+ly*c-h/2,w,h,
   ...(o.shape==='ellipse'?{ellipseAxes:sx!==sy&&axisResizable(o)?true as const:o.ellipseAxes}:{})};
}
export function movedResizeHandle(f:ResizeFrame,h:ResizeHandle,[sx,sy]:XY):[number,number]{
  const x=h.x*sx,y=h.y*sy,c=Math.cos(f.angle),s=Math.sin(f.angle);return[f.cx+x*c-y*s,f.cy+x*s+y*c];
}
