export type ClientPoint={x:number;y:number};
export type ZoomAnchor={sheet:HTMLElement;u:number;v:number;origin:ClientPoint;target:ClientPoint};
export const limitZoom=(value:number)=>Math.max(.15,Math.min(4,value));
export function wheelZoom(value:number,delta:number,unit:number,height:number){
  const px=delta*(unit===1?16:unit===2?Math.max(1,height):1);
  return limitZoom(value*Math.exp(-Math.max(-240,Math.min(240,px))*.0025));
}
// Chromium sends macOS touchpad pinch as Ctrl+pixel wheel, with log(scale)*100.
export function touchpadZoom(value:number,delta:number,hostFactor:number){
  // A physically modified mouse wheel can share this DOM shape: bound one
  // spike, but preserve all normal high-rate touchpad deltas exactly.
  return limitZoom(value*Math.exp(-Math.max(-.6,Math.min(.6,delta*hostFactor/100))));
}
const hostReader=new WeakMap<Window,()=>unknown>();
export function desktopPageZoom(win:Window):number{
  try{
    let read=hostReader.get(win);
    if(!read){
      const loader=(win as Window&{require?:(name:string)=>unknown}).require;
      const electron=loader?.('electron') as {webFrame?:{getZoomFactor?:()=>unknown}}|undefined;
      const frame=electron?.webFrame;
      if(typeof frame?.getZoomFactor!=='function')return 1;
      read=frame.getZoomFactor.bind(frame);hostReader.set(win,read);
    }
    const value=read();
    if(typeof value==='number'&&Number.isFinite(value)&&value>.01&&value<16)return value;
  }catch{/* Standard Chromium and mobile hosts need no Electron adapter. */}
  return 1;
}
export function pageGapCompensation(gaps:number,gap:number,ratio:number){return gaps*gap*(1/ratio-1);}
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
