import type {Item} from './model';

type Bounds={l:number;t:number;r:number;b:number};
function bounds(o:Item):Bounds|undefined {
  const {x,y,w,h,bw,bh,rotation}=o;
  if(![x,y,w,h,bw,bh,rotation].every(Number.isFinite)||w<=0||h<=0||bw<=0||bh<=0)return;
  const a=rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const isInk=o.kind==='stroke'||o.kind==='tape';
  const pad=isInk?Math.max(0,o.width??(o.kind==='tape'?24:3)):0;
  if(!Number.isFinite(pad))return;
  let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  const visit=(px:number,py:number)=>{
    const u=px*w/bw-w/2,v=py*h/bh-h/2,q=x+w/2+u*c-v*s,z=y+h/2+u*s+v*c;
    l=Math.min(q,l);t=Math.min(z,t);r=Math.max(q,r);b=Math.max(z,b);
  };
  for(const px of [0,bw])for(const py of [0,bh])visit(px,py);
  if(isInk)for(const [px,py] of o.points??[]){if(!Number.isFinite(px)||!Number.isFinite(py))return;visit(px,py);}
  const margin=pad*Math.max(w/bw,h/bh);
  return [l,t,r,b,margin].every(Number.isFinite)?{l:l-margin,t:t-margin,r:r+margin,b:b+margin}:undefined;
}

/** A concealed stroke must not leave the page. Conservatively compare visible
 * overlying tape bounds, not the concealed original ink beneath it. */
export function coveredByTape(target:Item,items:readonly Item[]):boolean{
  const start=items.indexOf(target),base=bounds(target);
  if(start<0||!base)return true;
  for(let i=start+1;i<items.length;i++){
    const o=items[i];
    if(o.kind!=='tape'||o.revealed||o.opacity<=0)continue;
    const top=bounds(o);
    if(!top||top.l<=base.r&&top.r>=base.l&&top.t<=base.b&&top.b>=base.t)return true;
  }
  return false;
}
