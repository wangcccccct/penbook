import type {Item,Point} from './model';
import {closedCubics,hasSmoothContour,type XY} from './shape-contour';
import {shapeMirrorSigns} from './shape-style';

export interface ConnectorEnd { itemId:string; outline:string; segment:number; t:number; reference:XY }
export interface Connector {from:ConnectorEnd;to:ConnectorEnd;axis:'x'|'y';offset:number;bends?:XY[]}
export const MAX_CONNECTOR_BENDS=16;
const validXY=(v:unknown):v is XY=>Array.isArray(v)&&v.length===2&&Number.isFinite(v[0])&&Number.isFinite(v[1]);
function validEnd(v:unknown):v is ConnectorEnd{
  if(!v||typeof v!=='object')return false;
  const o=v as Partial<ConnectorEnd>;
  return typeof o.itemId==='string'&&o.itemId.length>0&&typeof o.outline==='string'&&Number.isInteger(o.segment)&&
    Number.isFinite(o.t)&&validXY(o.reference);
}
export function validConnector(v:unknown):v is Connector{
  if(!v||typeof v!=='object')return false;
  const o=v as Partial<Connector>;
  return validEnd(o.from)&&validEnd(o.to)&&o.from.itemId!==o.to.itemId&&(o.axis==='x'||o.axis==='y')&&
    typeof o.offset==='number'&&Number.isFinite(o.offset)&&Math.abs(o.offset)<=1_000_000&&
    (o.bends===undefined||Array.isArray(o.bends)&&o.bends.length<=MAX_CONNECTOR_BENDS&&o.bends.every(v=>validXY(v)&&Math.max(Math.abs(v[0]),Math.abs(v[1]))<=1_000_000));
}
type Curve={at:(t:number)=>XY;steps:number};
const clamp=(v:number)=>Math.min(1,Math.max(0,v));
const line=(a:XY,b:XY):Curve=>({at:t=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],steps:1});
const arc=(x:number,y:number,rx:number,ry:number,a:number):Curve=>({at:t=>{const u=a+t*Math.PI/2;return[x+rx*Math.cos(u),y+ry*Math.sin(u)];},steps:12});
function outline(o:Item):{key:string;curves:Curve[]}|undefined{
  const {bw:w,bh:h}=o;
  if(o.kind!=='shape'||o.pdfNative||o.pdfMarkup||![w,h,o.w,o.h,o.x,o.y,o.rotation].every(Number.isFinite)||Math.min(w,h,o.w,o.h)<=0)return;
  if(o.shape==='ellipse')return{key:'ellipse',curves:Array.from({length:4},(_,i)=>arc(w/2,h/2,w/2,h/2,i*Math.PI/2))};
  if(o.shape==='rounded'){
    const r=Math.min(20,w/4,h/4);
    return{key:'rounded',curves:[line([r,0],[w-r,0]),arc(w-r,r,r,r,-Math.PI/2),line([w,r],[w,h-r]),arc(w-r,h-r,r,r,0),line([w-r,h],[r,h]),arc(r,h-r,r,r,Math.PI/2),line([0,h-r],[0,r]),arc(r,r,r,r,Math.PI)]};
  }
  if(Array.isArray(o.points)&&hasSmoothContour(o)){
    const p=o.points;
    return{key:'contour',curves:closedCubics(p).map(([x1,y1,x2,y2,x3,y3],i)=>({steps:12,at:t=>{
      const u=1-t,[x,y]=p[i];
      return[u*u*u*x+3*u*u*t*x1+3*u*t*t*x2+t*t*t*x3,u*u*u*y+3*u*u*t*y1+3*u*t*t*y2+t*t*t*y3];
    }}))};
  }
  let p:XY[];
  if(o.shape==='rectangle')p=[[0,0],[w,0],[w,h],[0,h]];
  else if(o.shape==='diamond')p=[[w/2,0],[w,h/2],[w/2,h],[0,h/2]];
  else if(o.shape==='triangle'&&(!Array.isArray(o.points)||o.points.length!==3))p=[[w/2,0],[w,h],[0,h]];
  else if((o.shape==='triangle'||o.shape==='polygon')&&Array.isArray(o.points)&&o.points.length>=3&&o.points.length<=256&&
      o.points.every(v=>Array.isArray(v)&&Number.isFinite(v[0])&&Number.isFinite(v[1])))p=o.points.map(([x,y])=>[x,y]);
  else return;
  if(p.some(a=>!a.every(Number.isFinite)))return;
  return{key:o.shape+':'+p.length,curves:p.map((a,i)=>line(a,p[(i+1)%p.length]))};
}
function world(o:Item,[x,y]:XY):XY{
  const [mx,my]=shapeMirrorSigns(o),a=o.rotation*Math.PI/180,u=(x/o.bw-.5)*o.w*mx,v=(y/o.bh-.5)*o.h*my;
  return[o.x+o.w/2+u*Math.cos(a)-v*Math.sin(a),o.y+o.h/2+u*Math.sin(a)+v*Math.cos(a)];
}
const dist2=(a:XY,b:XY)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
function nearest(o:Item,out:NonNullable<ReturnType<typeof outline>>,p:XY){
  let best:{segment:number;t:number;point:XY;distance:number}|undefined;
  out.curves.forEach((c,segment)=>{
    let a=world(o,c.at(0));
    for(let i=0;i<c.steps;i++){
      const b=world(o,c.at((i+1)/c.steps)),u=b[0]-a[0],v=b[1]-a[1],n=u*u+v*v;
      const t=(i+(n?clamp(((p[0]-a[0])*u+(p[1]-a[1])*v)/n):0))/c.steps, point=world(o,c.at(t)),distance=dist2(point,p);
      if(!best||distance<best.distance)best={segment,t,point,distance};
      a=b;
    }
  });
  return best;
}
export function snapConnector(items:readonly Item[],p:XY,tolerance:number,exclude?:string){
  let best:{end:ConnectorEnd;point:XY;distance:number}|undefined;
  for(let i=items.length-1;i>=0;i--){
    const o=items[i];if(o.id===exclude)continue;
    const r=Math.hypot(o.w,o.h)/2+tolerance;
    if(Math.abs(p[0]-(o.x+o.w/2))>r||Math.abs(p[1]-(o.y+o.h/2))>r)continue;
    const out=outline(o),hit=out&&nearest(o,out,p);
    if(!out||!hit||hit.distance>tolerance*tolerance||best&&best.distance<=hit.distance)continue;
    const [x,y]=out.curves[hit.segment].at(hit.t);
    best={point:hit.point,distance:hit.distance,end:{itemId:o.id,outline:out.key,segment:hit.segment,t:hit.t,reference:[x/o.bw,y/o.bh]}};
  }
  return best;
}
export function pointAtConnector(o:Item|undefined,end:ConnectorEnd):XY|undefined{
  if(!o||!validEnd(end))return;
  const out=outline(o);if(!out)return;
  if(end.outline===out.key&&Number.isInteger(end.segment)&&Number.isFinite(end.t)){
    const c=out.curves[end.segment];if(c)return world(o,c.at(clamp(end.t)));
  }
  if(validXY(end.reference))
    return nearest(o,out,world(o,[end.reference[0]*o.bw,end.reference[1]*o.bh]))?.point;
}
export function connectorPort(o:Item|undefined,end:ConnectorEnd):{point:XY;lead:XY}|undefined{
  if(!o||!validEnd(end))return;
  const out=outline(o);if(!out)return;
  let segment=end.segment,t=end.t;
  if(end.outline!==out.key||!Number.isInteger(segment)||!Number.isFinite(t)||!out.curves[segment]){
    if(!validXY(end.reference))return;
    const hit=nearest(o,out,world(o,[end.reference[0]*o.bw,end.reference[1]*o.bh]));if(!hit)return;
    segment=hit.segment;t=hit.t;
  }
  const c=out.curves[segment],p=world(o,c.at(clamp(t))),a=world(o,c.at(clamp(t-.002))),b=world(o,c.at(clamp(t+.002)));
  let area=0;
  for(const c of out.curves){const [u,v]=c.at(0),[x,y]=c.at(1);area+=u*y-v*x;}
  const [mx,my]=shapeMirrorSigns(o),sign=(area<0?-1:1)*mx*my,nx=(b[1]-a[1])*sign,ny=(a[0]-b[0])*sign;
  const len=Math.min(14,Math.max(2,Math.min(o.w,o.h)*.14));
  const lead:XY=Math.abs(nx)>=Math.abs(ny)?[p[0]+(nx<0?-len:len),p[1]]:[p[0],p[1]+(ny<0?-len:len)];
  return {point:p,lead};
}
export type ConnectorRoute=[XY,XY,XY,XY,XY,XY];
export function connectorPath(a:XY,b:XY,axis:Connector['axis'],offset=0,from=a,to=b):ConnectorRoute{
  if(axis==='x'){const x=(from[0]+to[0])/2+offset;return[a,from,[x,from[1]],[x,to[1]],to,b];}
  const y=(from[1]+to[1])/2+offset;return[a,from,[from[0],y],[to[0],y],to,b];
}
export function foldedHandle(route:readonly XY[]):XY{return [(route[2][0]+route[3][0])/2,(route[2][1]+route[3][1])/2];}
export function connectorItemPath(o:Item):XY[]|undefined{
  if(![o.x,o.y,o.w,o.h,o.bw,o.bh,o.rotation].every(Number.isFinite)||Math.min(o.w,o.h,o.bw,o.bh)<=0||!Array.isArray(o.points)||
    (o.points.length<6||o.points.length>6+MAX_CONNECTOR_BENDS*2)||!o.points.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])))return;
  const route=o.points.map(([x,y]):XY=>world(o,[x,y]));
  return route.every(validXY)?route:undefined;
}
const middle=(a:XY,b:XY):XY=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const sub=(a:XY,b:XY):XY=>[a[0]-b[0],a[1]-b[1]];
const add=(a:XY,b:XY):XY=>[a[0]+b[0],a[1]+b[1]];
type Port=NonNullable<ReturnType<typeof connectorPort>>;
function routed(data:Connector,a:Port,b:Port):{points:XY[];insert:number[];handles:XY[]}{
  const pivot=middle(a.lead,b.lead);
  const handles=data.bends?.map(p=>add(p,pivot))??[];
  if(!handles.length)return{points:connectorPath(a.point,b.point,data.axis,data.offset,a.lead,b.lead),insert:[0,0,1,2,2],handles};
  const chain=[...handles,b.lead],points=[a.point,a.lead],insert=[0];
  for(const [i,to] of chain.entries()){
    const from=points.at(-1)!;
    const elbow:XY=data.axis==='x'?[to[0],from[1]]:[from[0],to[1]];
    // Preserve the logical points even where a segment collapses; fallback SVG/PDF uses the whole chain.
    points.push(elbow,to);insert.push(i,i);
  }
  points.push(b.point);insert.push(handles.length);
  return{points,insert,handles};
}
export function connectorLayout(o:Item,byId:ReadonlyMap<string,Item>){
  const data=o.connector;if(!validConnector(data))return;
  const a=connectorPort(byId.get(data.from.itemId),data.from),b=connectorPort(byId.get(data.to.itemId),data.to);
  if(!a||!b)return;
  return {...routed(data,a,b),pivot:middle(a.lead,b.lead)};
}
export function connectorHandles(o:Item):XY[]{
  const points=connectorItemPath(o),bends=o.connector?.bends;
  if(!points||!Array.isArray(bends))return [];
  const pivot=middle(points[1],points.at(-2)!);
  return bends.filter(validXY).map(v=>add(v,pivot));
}
export function connectorBendAt(o:Item,layout:NonNullable<ReturnType<typeof connectorLayout>>,p:XY,tolerance:number){
  if(!validConnector(o.connector))return;
  let index=-1,best=tolerance**2;
  layout.handles.forEach((point,i)=>{const d=dist2(p,point);if(d<=best){index=i;best=d;}});
  if(index>=0)return index;
}
export function addBend(o:Item,layout:NonNullable<ReturnType<typeof connectorLayout>>,p:XY,tolerance:number):{bends:XY[];index:number}|undefined{
  const data=o.connector;if(!validConnector(data))return;
  const existing=data.bends?.length?data.bends:undefined;
  const corners=existing?[]:layout.points.slice(2,4).flatMap((v,i)=>{
    const a=sub(v,layout.points[i+1]),b=sub(layout.points[i+3],v);
    return Math.abs(a[0]*b[1]-a[1]*b[0])>1e-6?[{point:v,at:i+2}]:[];
  });
  const bends=existing?existing.slice():corners.map(v=>sub(v.point,layout.pivot));
  if(bends.length>=MAX_CONNECTOR_BENDS)return;
  let best=tolerance**2,at=-1;
  for(let i=1;i<layout.points.length;i++){
    const a=layout.points[i-1],b=layout.points[i],v=sub(b,a),n=v[0]**2+v[1]**2;if(n<1e-12)continue;
    const d=sub(p,a),t=clamp((d[0]*v[0]+d[1]*v[1])/n),distance=dist2(p,add(a,[v[0]*t,v[1]*t]));
    if(distance<best){best=distance;at=existing?layout.insert[i-1]:corners.filter(c=>c.at<i).length;}
  }
  if(at<0)return;
  const relative=sub(p,layout.pivot);
  if(!validXY(relative))return;
  const index=Math.min(at,bends.length);bends.splice(index,0,relative);return {bends,index};
}
export function changedBend(data:Connector,i:number,delta:XY,base?:XY):XY[]|undefined{
  const bends=data.bends;if(!bends||!Number.isInteger(i)||i<0||i>=bends.length||!validXY(delta))return;
  const next=add(base??bends[i],delta);if(Math.max(Math.abs(next[0]),Math.abs(next[1]))>1_000_000)return;
  return bends.map((p,j)=>i===j?next:p);
}
export function refreshConnector(o:Item,byId:ReadonlyMap<string,Item>,removeMissing=false):boolean{
  const data=o.connector;if(data===undefined)return false;
  if(!validConnector(data)){if(removeMissing){delete o.connector;return true;}return false;}
  const a=connectorPort(byId.get(data.from.itemId),data.from),b=connectorPort(byId.get(data.to.itemId),data.to);
  if(!a||!b){
    if(removeMissing){delete o.connector;return true;}return false;
  }
  const p=routed(data,a,b).points,x=Math.min(...p.map(q=>q[0])),y=Math.min(...p.map(q=>q[1])),w=Math.max(1,Math.max(...p.map(q=>q[0]))-x),h=Math.max(1,Math.max(...p.map(q=>q[1]))-y);
  const points=p.map(([u,v]):Point=>[u-x,v-y,.5]);
  if(o.x===x&&o.y===y&&o.w===w&&o.h===h&&o.rotation===0&&!o.shapeMirror&&o.bw===w&&o.bh===h&&Array.isArray(o.points)&&o.points.length===points.length&&points.every(([u,v],i)=>o.points?.[i]?.[0]===u&&o.points?.[i]?.[1]===v))return false;
  Object.assign(o,{x,y,w,h,bw:w,bh:h,rotation:0,points});delete o.shapeMirror;
  return true;
}
export function refreshPageConnectors(items:readonly Item[],removeMissing=false,affected?:ReadonlySet<string>):boolean{
  const relevant=items.filter(o=>o.connector!==undefined&&(!affected||affected.has(o.id)||validConnector(o.connector)&&(affected.has(o.connector.from.itemId)||affected.has(o.connector.to.itemId))));
  if(!relevant.length)return false;
  const byId=new Map(items.map(o=>[o.id,o]));
  let changed=false;for(const o of relevant)changed=refreshConnector(o,byId,removeMissing)||changed;
  return changed;
}
/** Capture references once at gesture start; dragging then touches only its incident wires. */
export function watchConnectorGeometry(items:readonly Item[],affected:ReadonlySet<string>):(()=>void)|undefined{
  const wires=items.filter(o=>validConnector(o.connector)&&(affected.has(o.connector.from.itemId)||affected.has(o.connector.to.itemId)||affected.has(o.id)));
  if(!wires.length)return;
  const byId=new Map(items.map(o=>[o.id,o]));
  return ()=>{for(const o of wires)refreshConnector(o,byId);};
}
export function remapConnector(o:Item,ids:ReadonlyMap<string,string>){
  const data=o.connector;if(data===undefined)return;
  if(!validConnector(data)){delete o.connector;return;}
  const from=ids.get(data.from.itemId),to=ids.get(data.to.itemId);
  if(!from||!to||from===to){delete o.connector;return;}
  data.from.itemId=from;data.to.itemId=to;
}

export function connectorHit(o:Item,p:XY,tolerance:number):boolean{
  const route=connectorItemPath(o);if(!route)return false;
  return route.slice(1).some((b,i)=>{
    const a=route[i],u=b[0]-a[0],v=b[1]-a[1],n=u*u+v*v;
    const t=n?clamp(((p[0]-a[0])*u+(p[1]-a[1])*v)/n):0;
    return dist2([a[0]+t*u,a[1]+t*v],p)<=tolerance*tolerance;
  });
}
