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
 const signedBends=nodes.map((b,k)=>{
   if(!closed&&(k===0||k===nodes.length-1)||corners.has(ids[k]))return 0;
   const a=nodes[(k+nodes.length-1)%nodes.length],c=nodes[(k+1)%nodes.length];
   const [ux,uy]=delta(a,b),[vx,vy]=delta(b,c);
   return Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy);
 });
 const smooth=ids.flatMap((i,k)=>{
   if(corners.has(i)||!closed&&(k===0||k===ids.length-1))return [];
   const n=ids.length,t=s(i),b=nodes[k];
   const previous=k?s(ids[k-1]):s(ids[n-1])-total,next=k<n-1?s(ids[k+1]):s(ids[0])+total;
   // Compare curvature over these specific retained segments, rather than a
   // fixed screen-space window. A large, shallow curve can turn <5° in 14px
   // even when RDP has retained many genuine bends; drawing at higher zoom
   // must not turn the same curve into a chain of straight chords.
   const left=(t-previous)*.8,right=(next-t)*.8;
   if(Math.min(left,right)<unit)return [];
   const a=at(t-left),c=at(t+right),ma=at(t-left*.45),mc=at(t+right*.45);
   const bend=angle(delta(a,b),delta(b,c));
   if(bend<.006)return [];
   // A corner concentrates its turn at the node. Curves also turn on the
   // approaches, including a straight-to-curved transition on only one side.
   const distributed=angle(delta(a,ma),delta(ma,b))+angle(delta(b,mc),delta(mc,c));
   if(distributed>=.23*bend)return [k];
   // At very sparse input rates each sample can lie on one RDP node. Its
   // approaches are then straight even on a smooth broad arc. Only recover
   // a continuous run of consistent *tiny* turns; leave isolated corners
   // and explicit/notably angular paths as authored.
   const own=signedBends[k],mag=Math.abs(own);
   if(mag<.006||mag>.085)return [];
   const agrees=(j:number)=>{
     const index=closed?(j+n)%n:j,other=signedBends[index]??0;
     return own*other>0&&Math.abs(other)>=mag*.42&&Math.abs(other)<=Math.min(.085,mag*2.4);
   };
   return agrees(k-1)&&agrees(k+1)||agrees(k-1)&&agrees(k-2)||agrees(k+1)&&agrees(k+2)?[k]:[];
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
