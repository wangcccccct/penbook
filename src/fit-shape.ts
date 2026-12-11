import {fittedPathBounds} from './fitted-path';
import {item,type Item,type Point} from './model';

type XY=[number,number];
const distance=(a:XY,b:XY)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const delta=(a:XY,b:XY):XY=>[b[0]-a[0],b[1]-a[1]];
function angle(a:XY,b:XY){
 const d=Math.hypot(...a)*Math.hypot(...b);
 return d>0?Math.acos(Math.max(-1,Math.min(1,(a[0]*b[0]+a[1]*b[1])/d))):0;
}
function deviation(p:XY,a:XY,b:XY){
 const [x,y]=delta(a,b),u=Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
 return distance(p,[a[0]+x*u,a[1]+y*u]);
}
/** Fit only the dedicated shape tool's unrecognized path; never write ink from here. */
export function fitFreeShape(raw:readonly Point[],color:string,width:number,zoom:number):Item|null{
 const unit=1/(Number.isFinite(zoom)&&zoom>0?zoom:1),eps=1.15*unit;
 const input:XY[]=[];
 for(const [x,y] of raw){
   if(!Number.isFinite(x)||!Number.isFinite(y))continue;
   const p:XY=[x,y];if(!input.length||distance(input[input.length-1],p)>.2*unit)input.push(p);
 }
 if(input.length<2)return null;
 let length=0;
 for(let i=1;i<input.length;i++)length+=distance(input[i-1],input[i]);
 if(length<2*unit||!Number.isFinite(length))return null;
 const closed=length>24*unit&&distance(input[0],input[input.length-1])<=Math.min(7*unit,length*.075);
 if(closed){const first=input[0],last=input[input.length-1],seam:XY=[(first[0]+last[0])/2,(first[1]+last[1])/2]; input[0]=seam;input[input.length-1]=seam;}
 const arc=[0];
 for(let i=1;i<input.length;i++)arc.push(arc[i-1]+distance(input[i-1],input[i]));
 const total=arc[arc.length-1],step=Math.max(unit,total/4096);
 if(!total)return null;
 const at=(s:number):XY=>{
   if(closed&&(s<0||s>total))s=((s%total)+total)%total;
   s=Math.max(0,Math.min(total,s));
   let lo=0,hi=arc.length-1;while(hi-lo>1){const mid=(hi+lo)>>1;if(arc[mid]<=s)lo=mid;else hi=mid;}
   const a=input[lo],b=input[hi],t=(s-arc[lo])/(arc[hi]-arc[lo]||1);
   return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 };
 const count=Math.ceil(total/step),s=(i:number)=>i*total/count;
 const points=Array.from({length:count+1},(_,i)=>at(s(i)));
 // Select persistent changes in direction before simplifying. Compare the bend
 // across a small window against both adjacent windows to reject gradual curves.
 const span=Math.min(5*unit,total/5),turns=new Map<number,number>();
 for(let i=closed?0:1;i<count;i++){
   const t=s(i);
   if(!closed&&(t<span||total-t<span))continue;
   const l=at(t-span),a=points[i],r=at(t+span),d1=delta(l,a),d2=delta(a,r);
   const angleAt=angle(d1,d2);
   if(angleAt>=.52&&angleAt>1.55*Math.max(angle(delta(at(t-2*span),l),d1),angle(d2,delta(r,at(t+2*span)))))turns.set(i,angleAt);
 }
 const corners=new Set<number>();
 for(const [i,v] of turns){
   if(![0,1,2,3,4].some((_,k)=>{const off=k-2,j=closed?(i+off+count)%count:i+off;const w=turns.get(j)??0;return w>v+1e-8||Math.abs(w-v)<=1e-8&&j<i;}))corners.add(i);
 }
 const keep=new Set([0,count,...corners]),anchors=[...keep].sort((a,b)=>a-b);
 const pending=anchors.slice(1).map((b,i)=>[anchors[i],b]);
 while(pending.length){
   const [a,b]=pending.pop()!;let peak=eps,index=-1;
   for(let i=a+1;i<b;i++){const v=deviation(points[i],points[a],points[b]);if(v>peak){peak=v;index=i;}}
   if(index>=0){keep.add(index);pending.push([a,index],[index,b]);}
 }
 const ids=[...keep].filter(i=>!closed||i<count).sort((a,b)=>a-b);
 const nodes=ids.map(i=>points[i]);
 if(nodes.length<2)return null;
 // Smooth support nodes participate only where the local trace actually turns.
 // Long, collinear spans and genuine corners stay exact straight segments.
 const smooth=ids.flatMap((i,k)=>{
   if(corners.has(i)||!closed&&(k===0||k===ids.length-1))return [];
   const a=nodes[(k+nodes.length-1)%nodes.length],b=nodes[k],c=nodes[(k+1)%nodes.length];
   const local=Math.min(14*unit,distance(a,b)*.5,distance(b,c)*.5);
   if(local<unit)return [];
   const t=s(i),actualAngle=angle(delta(at(t-local),b),delta(b,at(t+local)));
   return actualAngle>=.085?[k]:[];
 });
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 for(const [x,y] of nodes){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 const isClosed=closed&&nodes.length>2;
 const shape=isClosed?'polygon':nodes.length===2?'line':'polyline';
 const output=nodes.map(([x,y]):Point=>[x,y,.5]);
 const fittedPath=shape!=='line'?{smooth}:undefined;
 if(fittedPath)[l,t,r,b]=fittedPathBounds({shape,points:output,fittedPath});
 return {...item('shape',l,t,Math.max(1,r-l),Math.max(1,b-t),color),shape,width,points:output.map(([x,y])=>[x-l,y-t,.5]),fittedPath};
}
