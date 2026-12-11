import {inPolygon,type Item,type Point} from './model';
type Axis='x'|'y';
type Layout='min'|'center'|'max'|'gap';
type Unit={items:Item[];x:number;y:number;r:number;b:number};
export function corners(o:Item):Point[]{
  const t=o.rotation*Math.PI/180,c=Math.cos(t),s=Math.sin(t),cx=o.x+o.w/2,cy=o.y+o.h/2;
  return ([-1,-1,1,1] as const).map((sx,i)=>{const sy=i===0||i===3?-1:1,x=sx*o.w/2,y=sy*o.h/2;
    return [cx+x*c-y*s,cy+x*s+y*c,.5];});
}
function envelope(p:Point[]){return {x:Math.min(...p.map(p=>p[0])),y:Math.min(...p.map(p=>p[1])),r:Math.max(...p.map(p=>p[0])),b:Math.max(...p.map(p=>p[1]))};}
function unit(items:Item[]):Unit{
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const i of items){const box=envelope(corners(i));x=Math.min(x,box.x);y=Math.min(y,box.y);r=Math.max(r,box.r);b=Math.max(b,box.b);}
  return {items,x,y,r,b};
}
/** Preserve groups including unselected or locked members. */
export function movableUnits(items:Item[],selected:ReadonlySet<string>):Unit[]{
  const details=new Map<string,Item[]>();
  for(const o of items){const key=o.group?'group:'+o.group:'item:'+o.id;const group=details.get(key);if(group)group.push(o);else details.set(key,[o]);}
  return [...details.values()].filter(group=>group.some(o=>selected.has(o.id))&&!group.some(o=>o.locked)).map(unit);
}
export function layoutSelection(units:Unit[],axis:Axis,mode:Layout):Map<Item,number>{
  const max=axis==='x'?'r':'b',moves=new Map<Item,number>();
  if(units.length<(mode==='gap'?3:2))return moves;
  let start=Infinity,end=-Infinity;
  for(const u of units){start=Math.min(start,u[axis]);end=Math.max(end,u[max]);}
  const set=(u:Unit,n:number)=>{if(Math.abs(n)>1e-6)for(const o of u.items)moves.set(o,n);};
  if(mode!=='gap'){
    for(const u of units)set(u,mode==='min'?start-u[axis]:mode==='max'?end-u[max]:(start+end-u[axis]-u[max])/2);
  }else{
    const ordered=[...units].sort((a,b)=>a[axis]-b[axis]||a[max]-b[max]);
    if(ordered.at(-1)![max]!==end)return moves; // nested outer bounds are ambiguous
    const gap=(end-start-ordered.reduce((sum,u)=>sum+u[max]-u[axis],0))/(ordered.length-1);
    if(gap<0)return moves;
    let next=start;
    for(const u of ordered){set(u,next-u[axis]);next+=u[max]-u[axis]+gap;}
  }
  return moves;
}
const edges=(u:Omit<Unit,'items'>,axis:Axis)=>{const a=u[axis],b=u[axis==='x'?'r':'b'];return [a,(a+b)/2,b];};
export function snapOffset(d:number,axis:Axis,source:Omit<Unit,'items'>,targets:readonly number[],grid:number,tolerance:number){
  let best=Infinity,delta=0;
  for(const anchor of edges(source,axis)){
    const v=anchor+d;
    const check=(target:number)=>{const shift=target-v;if(Math.abs(shift)<=tolerance&&Math.abs(shift)<best){best=Math.abs(shift);delta=shift;}};
    if(grid>0)check(Math.round(v/grid)*grid);
    let low=0,high=targets.length;
    while(low<high){const m=(low+high)>>>1;if(targets[m]<v)low=m+1;else high=m;}
    if(low<targets.length)check(targets[low]);
    if(low>0)check(targets[low-1]);
  }
  return d+delta;
}
export function movingEdges(items:Item[]){return unit(items);}
export function targetEdges(items:Item[]){
  const x:number[]=[],y:number[]=[];
  for(const o of items){const b=envelope(corners(o));x.push(...edges(b,'x'));y.push(...edges(b,'y'));}
  return {x:x.sort((a,b)=>a-b),y:y.sort((a,b)=>a-b)};
}
function overlaps(a:Point,b:Point,c:Point,d:Point){
  const cross=(p:Point,q:Point,r:Point)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const bounds=(x:number,y:number,z:number,w:number)=>Math.max(Math.min(x,y),Math.min(z,w))<=Math.min(Math.max(x,y),Math.max(z,w));
  return bounds(a[0],b[0],c[0],d[0])&&bounds(a[1],b[1],c[1],d[1])&&cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0;
}
export function lassoBounds(points:Point[]){
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const p of points){x=Math.min(x,p[0]);y=Math.min(y,p[1]);r=Math.max(r,p[0]);b=Math.max(b,p[1]);}
  return {x,y,r,b};
}
export function polygonHits(item:Item,polygon:Point[],bounds=lassoBounds(polygon)){
  if(polygon.length<3)return false;
  const box=corners(item),b=envelope(box);
  if(b.r<bounds.x||b.x>bounds.r||b.b<bounds.y||b.y>bounds.b)return false;
  if(box.some(([x,y])=>inPolygon(x,y,polygon)))return true;
  if(polygon.some(([x,y])=>inPolygon(x,y,box)))return true;
  return polygon.some((p,i)=>box.some((q,j)=>overlaps(p,polygon[(i+1)%polygon.length],q,box[(j+1)%4])));
}
