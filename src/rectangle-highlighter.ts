import type {Item} from './model';
import type {Pair} from './ink-geometry';
import {shapeCommands,shapeGeometry} from './shape-path';

export function usesRectHighlighter(o:Item){
 return o.rectHighlighter===true&&o.pen==='highlighter'&&(o.kind==='stroke'||o.kind==='shape')&&
   !o.pdfNative&&!o.pdfMarkup&&!o.connector&&(o.strokeStyle??o.ink?.style??'solid')==='solid';
}
type XY=readonly number[];
const lift=(p:XY,u:number,v:number,a:number,b:number):Pair=>[p[0]+u*a-v*b,p[1]+v*a+u*b];

/** Positively wound pieces. Fill all pieces as one nonzero path so a single
 * translucent stroke has one opacity, including reversal and self-crossing. */
export function rectangularSweep(points:readonly XY[],width:number,closed=false):Pair[][]{
 if(!points.length)return [];
 const cross=Math.max(.05,Math.min(128,width/2)),along=Math.max(.04,cross*.34);
 const rings:Pair[][]=[];
 const ribbon=(a:XY,b:XY,u:number,v:number)=>rings.push([
  lift(a,u,v,-along,-cross),lift(b,u,v,along,-cross),lift(b,u,v,along,cross),lift(a,u,v,-along,cross)]);
 let a=points[0],start=a,first:number|undefined,previous:number|undefined;
 const turn=(at:XY,from:number,to:number)=>{
   // A rectangle is invariant under 180 degrees: reversing direction
   // turns around without splashing out a circular cap or repainting itself.
   let delta=to-from;
   while(delta>Math.PI/2)delta-=Math.PI;
   while(delta<-Math.PI/2)delta+=Math.PI;
   const n=Math.ceil(Math.abs(delta)/(Math.PI/12));
   for(let k=1;k<n;k++){const angle=from+delta*k/n;ribbon(at,at,Math.cos(angle),Math.sin(angle));}
 };
 for(let i=1;i<points.length+(closed?1:0);i++){
   const b=points[i%points.length],dx=b[0]-a[0],dy=b[1]-a[1],step=Math.hypot(dx,dy);
   if(!(step>Math.min(.18,cross*.07))||!Number.isFinite(step))continue;
   const angle=Math.atan2(dy,dx);
   if(previous===undefined)first=angle;
   else if(Math.abs(angle-previous)>1e-7){
     ribbon(start,a,Math.cos(previous),Math.sin(previous));turn(a,previous,angle);start=a;
   }
   previous=angle;a=b;
 }
 if(previous!==undefined)ribbon(start,a,Math.cos(previous),Math.sin(previous));
 if(closed&&first!==undefined&&previous!==undefined)turn(a,previous,first);
 if(!rings.length&&points[0].slice(0,2).every(Number.isFinite))ribbon(a,a,1,0);
 return rings;
}
export function rectangularHighlighterRings(o:Item):Pair[][]{
 const width=o.width??2;if(!Number.isFinite(width)||width<=0)return [];
 if(o.kind==='stroke')return rectangularSweep(o.points??[],width);
 let run:Pair[]=[],result:Pair[][]=[];
 const flush=(closed:boolean)=>{result=result.concat(rectangularSweep(run,width,closed));run=[];};
 for(const c of shapeCommands(shapeGeometry(o))){
   if(c[0]==='M'){flush(false);run=[[c[1],c[2]]];}
   else if(c[0]==='L')run.push([c[1],c[2]]);
   else if(c[0]==='Z')flush(true);
   else if(c[0]==='C'&&run.length){
     const [x,y]=run[run.length-1],[,a,b,d,e,f,g]=c;
     const length=Math.hypot(a-x,b-y)+Math.hypot(d-a,e-b)+Math.hypot(f-d,g-e);
     const n=Math.max(3,Math.min(32,Math.ceil(length/Math.max(.8,width*.18))));
     for(let i=1;i<=n;i++){const t=i/n,u=1-t;run.push([u**3*x+3*u*u*t*a+3*u*t*t*d+t**3*f,u**3*y+3*u*u*t*b+3*u*t*t*e+t**3*g]);}
   }
 }
 flush(false);return result;
}
