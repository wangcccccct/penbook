export type ClipRect={left:number;top:number;right:number;bottom:number};
export type PaperWindow={x:number;y:number;w:number;h:number};
export type VisibleSheet<T>={sheet:T;bounds:ClipRect;width:number;height:number};

const usable=(r:ClipRect)=>[r.left,r.top,r.right,r.bottom].every(Number.isFinite)&&r.right>r.left&&r.bottom>r.top;
export function clipRect(a:ClipRect,b:ClipRect):ClipRect|undefined{
  const r={left:Math.max(a.left,b.left),right:Math.min(a.right,b.right),top:Math.max(a.top,b.top),bottom:Math.min(a.bottom,b.bottom)};
  return usable(r)?r:undefined;
}
export function viewportRect(win:Window):ClipRect{
  const vv=win.visualViewport;
  return vv&&vv.width>0&&vv.height>0
    ?{left:vv.offsetLeft,top:vv.offsetTop,right:vv.offsetLeft+vv.width,bottom:vv.offsetTop+vv.height}
    :{left:0,top:0,right:win.innerWidth,bottom:win.innerHeight};
}
export function clientClip(el:HTMLElement):ClipRect|undefined{
  const r=el.getBoundingClientRect();
  if(!usable(r)||el.offsetWidth<=0||el.offsetHeight<=0)return;
  const sx=(r.right-r.left)/el.offsetWidth,sy=(r.bottom-r.top)/el.offsetHeight;
  const left=r.left+el.clientLeft*sx,top=r.top+el.clientTop*sy;
  const visible={left,top,right:left+el.clientWidth*sx,bottom:top+el.clientHeight*sy};
  return clipRect(r,visible);
}
export function paperWindow(screen:ClipRect,visible:ClipRect,mapped:PaperWindow):PaperWindow|undefined{
  if(!usable(screen)||![mapped.x,mapped.y,mapped.w,mapped.h].every(Number.isFinite)||mapped.w<=0||mapped.h<=0)return;
  const r=clipRect(screen,visible);if(!r)return;
  const scaleX=mapped.w/(screen.right-screen.left),scaleY=mapped.h/(screen.bottom-screen.top);
  return{x:mapped.x+(r.left-screen.left)*scaleX,y:mapped.y+(r.top-screen.top)*scaleY,w:(r.right-r.left)*scaleX,h:(r.bottom-r.top)*scaleY};
}
/** Prefer the visible sheet closest to the scrollport center, handling a gap or clipped sheet geometrically. */
export function visibleSheet<T>(port:ClipRect,sheets:Iterable<VisibleSheet<T>>,preferred?:T):{sheet:T;area:PaperWindow}|undefined{
  if(!usable(port))return;
  const px=(port.left+port.right)/2,py=(port.top+port.bottom)/2;
  let best:{sheet:T;area:PaperWindow;distance:number;pixels:number}|undefined;
  for(const {sheet,bounds,width,height} of sheets){
    const r=clipRect(port,bounds);if(!r)continue;
    const area=paperWindow(bounds,r,{x:0,y:0,w:width,h:height});if(!area||area.w<1||area.h<1)continue;
    const dx=Math.max(0,r.left-px,px-r.right),dy=Math.max(0,r.top-py,py-r.bottom),distance=dx*dx+dy*dy;
    const pixels=(r.right-r.left)*(r.bottom-r.top);
    if(!best||distance<best.distance-1e-6||Math.abs(distance-best.distance)<=1e-6&&(pixels>best.pixels+1e-6||
      Math.abs(pixels-best.pixels)<=1e-6&&sheet===preferred))best={sheet,area,distance,pixels};
  }
  return best;
}
