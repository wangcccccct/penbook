import type {Item, Point} from './model';
import {axisResizable,objectFrame,resizeHandleAt,resizeFactors,resizeFromFrame,movedResizeHandle,type ResizeHandle,type ResizeFrame} from './shape-resize';
type Handle={shape:Item;pointer:[number,number];frame:ResizeFrame;handle:ResizeHandle};
export function startHeldShape(shape:Item,point:Point):Handle|undefined{
  if(shape.kind!=='shape'||!shape.shape||!['line','triangle','ellipse','rectangle'].includes(shape.shape)||Math.min(shape.w,shape.h)<=0)return;
  if(shape.shape==='line'&&shape.points?.length!==2||shape.shape==='triangle'&&shape.points?.length!==3)return;
  const frame=objectFrame(shape),pointer:[number,number]=[point[0],point[1]],handle=resizeHandleAt(frame,pointer,axisResizable(shape));
  if(handle)return {shape,pointer,frame,handle};
}
export function moveHeldShape(state:Handle,point:Point):{shape:Item;marker:[number,number]}{
 const {shape,pointer,frame,handle}=state;
 const factors=resizeFactors(frame,handle,pointer,[point[0],point[1]]);
 return {shape:factors[0]===1&&factors[1]===1?shape:{...shape,...resizeFromFrame(shape,frame,factors)},marker:movedResizeHandle(frame,handle,factors)};
}
