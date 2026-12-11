export type ClientPoint={x:number;y:number};
export type ZoomAnchor={sheet:HTMLElement;u:number;v:number;origin:ClientPoint;target:ClientPoint};
export const limitZoom=(value:number)=>Math.max(.15,Math.min(4,value));
export function wheelZoom(value:number,delta:number,unit:number,height:number){
  const px=delta*(unit===1?16:unit===2?Math.max(1,height):1);
  return limitZoom(value*Math.exp(-Math.max(-240,Math.min(240,px))*.0025));
}
export function midpoint(a:ClientPoint,b:ClientPoint):ClientPoint{return{x:(a.x+b.x)/2,y:(a.y+b.y)/2};}
export function distance(a:ClientPoint,b:ClientPoint){return Math.hypot(a.x-b.x,a.y-b.y);}
export function zoomAnchor(sheet:HTMLElement,container:HTMLElement,point:ClientPoint):ZoomAnchor{
  const page=sheet.getBoundingClientRect(),origin=container.getBoundingClientRect();
  return{sheet,u:(point.x-page.left)/Math.max(1,page.width),v:(point.y-page.top)/Math.max(1,page.height),
    origin:{x:point.x-origin.left,y:point.y-origin.top},target:point};
}
export function paperPoint(anchor:ZoomAnchor):ClientPoint{
  const rect=anchor.sheet.getBoundingClientRect();
  return{x:rect.left+rect.width*anchor.u,y:rect.top+rect.height*anchor.v};
}
export function previewOffset(anchor:ZoomAnchor,container:Pick<DOMRect,'left'|'top'>):ClientPoint{
  return{x:anchor.target.x-container.left-anchor.origin.x,y:anchor.target.y-container.top-anchor.origin.y};
}
