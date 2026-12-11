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

/**
 * Keep one round pen width for the entire shape. Free two-axis sizing uses
 * the geometric mean of actual size ratios; a segment uses its true length
 * rather than its bounding box, so a pure turn never changes the width.
 */
export function resizedShapeWidth(o:Item,w:number,h:number,lineFactor?:number):Pick<Item,'width'>{
 if(o.kind!=='shape'||o.connector)return {};
 let ratio=lineFactor??Math.sqrt(w/o.w*(h/o.h));
 if(lineFactor===undefined&&(o.shape==='line'||o.shape==='arrow')&&o.points?.length===2){
   const [a,b]=o.points,dx=(b[0]-a[0])/o.bw,dy=(b[1]-a[1])/o.bh,old=Math.hypot(dx*o.w,dy*o.h);
   if(old>1e-9)ratio=Math.hypot(dx*w,dy*h)/old;
 }
 if(!Number.isFinite(ratio)||Math.abs(ratio-1)<1e-9)return {width:o.width};
 return {width:(o.width??2)*Math.max(.05,ratio)};
}

/** Selected-box controls are independent of the held-shape center transform. */
export function selectedResizeFrame(f:ResizeFrame,h:ResizeHandle,start:XY,point:XY,ratio=false):ResizeFrame{
 const a=localResizePoint(f,start),b=localResizePoint(f,point),dx=b[0]-a[0],dy=b[1]-a[1];
 let sx=h.x?clamp(1+dx/(2*h.x)):1,sy=h.y?clamp(1+dy/(2*h.y)):1;
 if(ratio){
   const x=2*h.x,y=2*h.y;
   sx=sy=clamp(1+(dx*x+dy*y)/Math.max(Number.EPSILON,x*x+y*y));
 }
 const lx=h.x*(sx-1),ly=h.y*(sy-1),c=Math.cos(f.angle),s=Math.sin(f.angle);
 return {cx:f.cx+lx*c-ly*s,cy:f.cy+lx*s+ly*c,w:f.w*sx,h:f.h*sy,angle:f.angle};
}
export function selectedResizeCursor(f:ResizeFrame,h:ResizeHandle){
 const direction=Math.atan2(Math.sign(h.y),Math.sign(h.x))+f.angle;
 const octant=((Math.round(direction/(Math.PI/4))%4)+4)%4;
 return (['ew-resize','nwse-resize','ns-resize','nesw-resize'] as const)[octant];
}

/**
 * Match each object's projected box in the group axes when possible without
 * shearing or changing the angle. An unattainable member box is fitted inside
 * its target; preserve its original attachment to the group's nearest edge.
 */
export function resizeSelectionItem(o:Item,f:ResizeFrame,next:ResizeFrame){
 const sx=f.w>1e-9?next.w/f.w:1,sy=f.h>1e-9?next.h/f.h:1;
 const [x,y]=localResizePoint(f,[o.x+o.w/2,o.y+o.h/2]),rel=o.rotation*Math.PI/180-f.angle;
 const a=Math.abs(Math.cos(rel)),b=Math.abs(Math.sin(rel)),spanX=a*o.w+b*o.h,spanY=b*o.w+a*o.h;
 const targetX=spanX*sx,targetY=spanY*sy,det=a*a-b*b;
 let w=o.w*sx,h=o.h*sy;
 if(Math.abs(sx-sy)>1e-9){
   const candidateW=(a*targetX-b*targetY)/det,candidateH=(a*targetY-b*targetX)/det;
   if(Math.abs(det)>1e-6&&candidateW>o.w*.005&&candidateH>o.h*.005){
     w=candidateW;h=candidateH;
   }else if(Math.abs(b)<1e-7){
     w=o.w*sx;h=o.h*sy;
   }else{
     const scale=Math.min(sx,sy);w=o.w*scale;h=o.h*scale;
   }
 }
 const fx=Math.max(-1,Math.min(1,(2*x)/(f.w-spanX||Infinity))),fy=Math.max(-1,Math.min(1,(2*y)/(f.h-spanY||Infinity)));
 const lx=x*sx+fx*Math.max(0,targetX-a*w-b*h)/2,ly=y*sy+fy*Math.max(0,targetY-b*w-a*h)/2;
 const c=Math.cos(f.angle),s=Math.sin(f.angle);
 return {x:next.cx+lx*c-ly*s-w/2,y:next.cy+lx*s+ly*c-h/2,w,h,...resizedShapeWidth(o,w,h),
   ...(o.kind==='shape'&&o.shape==='ellipse'?{ellipseAxes:Math.abs(w/o.w-h/o.h)>1e-9?true as const:o.ellipseAxes}:{})};
}
