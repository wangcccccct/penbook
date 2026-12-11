import type {Item} from './model';
import {localPoint} from './model';
import {intersection,union,type Pair} from './ink-geometry';
import {visibleStrokeGeometry} from './erase';

export function eligibleScratchTarget(o:Item):boolean{
  return o.kind==='stroke'&&!o.locked&&!o.group&&!o.resolved&&!o.pdfNative&&!o.pdfMarkup&&!o.resource
    &&(o.strokeStyle??o.ink?.style??'solid')==='solid'&&o.opacity>0;
}
export function scratchBaseline(items:readonly Item[]):ReadonlyMap<string,Item>{
  return new Map(items.filter(eligibleScratchTarget).map(o=>[o.id,o]));
}
function inkBox(o:Item){
  const w=o.w,h=o.h;const angle=o.rotation*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
  // Most generated ink fits this model box. Pad generously for pressure,
  // stroke transforms and externally imported legacy bounds.
  const halo=2*(o.width??3)*Math.max(w/o.bw,h/o.bh);
  const x=o.x+w/2,y=o.y+h/2,rx=(w*c+h*s)/2+halo,ry=(w*s+h*c)/2+halo;
  return {left:x-rx,right:x+rx,top:y-ry,bottom:y+ry};
}
const pageOutline=(stroke:Item,path:number[][]):Pair[]=>{
  const cos=Math.cos(stroke.rotation*Math.PI/180),sin=Math.sin(stroke.rotation*Math.PI/180);
  return path.map(([x,y])=>{x=(x/stroke.bw-.5)*stroke.w;y=(y/stroke.bh-.5)*stroke.h;
    return [stroke.x+stroke.w/2+x*cos-y*sin,stroke.y+stroke.h/2+x*sin+y*cos];});
};
/** Call only after detecting a completed gesture. No target mutations; failure returns ordinary ink. */
export function scratchTargetIds(candidate:Item,items:readonly Item[],before:ReadonlyMap<string,Item>,outline:(item:Item)=>number[][]):Set<string>{
  if(!before.size)return new Set();
  try{
    const path=pageOutline(candidate,outline(candidate));if(path.length<3||path.length>1024)return new Set();
    const left=Math.min(...path.map(p=>p[0])),right=Math.max(...path.map(p=>p[0]));
    const top=Math.min(...path.map(p=>p[1])),bottom=Math.max(...path.map(p=>p[1]));
    const traced=union([path]);if(!traced.length)return new Set();
    const nearby=items.filter(o=>{
      if(before.get(o.id)!==o||!eligibleScratchTarget(o))return false;
      const box=inkBox(o);
      return left<=box.right&&right>=box.left&&top<=box.bottom&&bottom>=box.top;
    });
    if(nearby.length>96)return new Set();
    // Bound aggregate work before doing any per-target clipping. Returning an
    // empty set discards every provisional hit and simply writes the gesture.
    let inputVertices=0;
    for(const o of nearby){
      inputVertices+=3*(o.points?.length??0);
      for(const ring of o.frozenInk??[])inputVertices+=ring.length;
      for(const polygon of o.eraseMasks??[])for(const ring of polygon)inputVertices+=ring.length;
      if(inputVertices>16000)return new Set();
    }
    const traceVertices=traced.reduce((count,p)=>count+p.reduce((n,r)=>n+r.length,0),0);
    if(traceVertices>2400)return new Set();
    const selected=new Set<string>();
    let visibleVertices=0;
    for(const o of nearby){
      const drawn=outline(o);if(drawn.length>4096)return new Set();
      const visible=visibleStrokeGeometry(o,drawn);
      visibleVertices+=visible.reduce((count,p)=>count+p.reduce((n,r)=>n+r.length,0),0);
      if(visibleVertices>16000||visibleVertices*traceVertices>3_000_000)return new Set();
      if(visible.length&&intersection(visible,traced.map(polygon=>polygon.map(ring=>ring.map(([x,y])=>localPoint(o,x,y))))).length)selected.add(o.id);
    }
    return selected;
  }catch{return new Set();}
}
