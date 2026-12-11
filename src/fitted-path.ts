import type {Item} from './model';

type XY=[number,number];
type Cubic=[number,number,number,number,number,number];
export function hasFittedPath(o:Item){
 const meta=o.fittedPath;
 return o.kind==='shape'&&!o.connector&&(o.shape==='polyline'||o.shape==='polygon')&&
   Array.isArray(o.points)&&o.points.length>=2&&o.points.length<=4097&&o.points.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]))&&
   Array.isArray(meta?.smooth)&&meta.smooth.length<=o.points.length&&meta.smooth.every(i=>Number.isInteger(i)&&i>=0&&i<o.points!.length);
}
type PathData=Pick<Item,'points'|'shape'|'fittedPath'>;
export function fittedSegments(o:PathData){
 const nodes=o.points!,n=nodes.length,closed=o.shape==='polygon',smooth=new Set(o.fittedPath!.smooth);
 const tangent=(i:number):XY=>{
   const a=nodes[(i+n-1)%n],b=nodes[i],c=nodes[(i+1)%n];
   const u=Math.hypot(b[0]-a[0],b[1]-a[1])||1,v=Math.hypot(c[0]-b[0],c[1]-b[1])||1;
   const x=(b[0]-a[0])/u+(c[0]-b[0])/v,y=(b[1]-a[1])/u+(c[1]-b[1])/v,norm=Math.hypot(x,y)||1;
   return [x/norm,y/norm];
 };
 return Array.from({length:closed?n:n-1},(_,i)=>{
   const j=(i+1)%n,a=nodes[i],b=nodes[j],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
   const s=smooth.has(i)&&(closed||i>0),t=smooth.has(j)&&(closed||j<n-1);
   if(!l||!s&&!t)return [b[0],b[1]] as XY;
   const dx=(b[0]-a[0])/l,dy=(b[1]-a[1])/l,u=s?tangent(i):[dx,dy],v=t?tangent(j):[dx,dy];
   return [a[0]+u[0]*l/3,a[1]+u[1]*l/3,b[0]-v[0]*l/3,b[1]-v[1]*l/3,b[0],b[1]] as Cubic;
 });
}

export function fittedPathBounds(o:PathData):[number,number,number,number]{
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 const add=(x:number,y:number)=>{l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);};
 for(const [x,y] of o.points!)add(x,y);
 for(const s of fittedSegments(o))if(s.length===6){add(s[0],s[1]);add(s[2],s[3]);}
 return [l,t,r,b];
}
