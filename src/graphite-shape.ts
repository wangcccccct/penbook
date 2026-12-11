import type {Item,Point} from './model';
import {graphiteTexture,type GraphiteTexture} from './graphite';
import {shapeCommands,shapeGeometry} from './shape-path';

export const isGraphiteShape=(o:Item)=>o.kind==='shape'&&o.pen==='pencil'&&!o.pdfNative&&!o.pdfMarkup&&!o.connector;

/** Flatten only the outline used to deposit pigment. The editable shape and
 * its original cubic commands remain unchanged for all editing operations. */
export function graphiteShapeTexture(o:Item):GraphiteTexture{
 const chunks:Point[][]=[];
 let run:Point[]=[];
 let prev:Point=[0,0,.5];
 for(const c of shapeCommands(shapeGeometry(o))){
   if(c[0]==='M'){if(run.length)chunks.push(run);prev=[c[1],c[2],.5];run=[prev];}
   else if(c[0]==='L'){prev=[c[1],c[2],.5];run.push(prev);}
   else if(c[0]==='C'){
     const [x,y]=prev,[,a,b,d,e,f,g]=c;
     // Bound work for very large paths without forcing stationary sampling
     // or replacing curved geometry with hand-drawn points.
     const length=Math.hypot(a-x,b-y)+Math.hypot(d-a,e-b)+Math.hypot(f-d,g-e);
     const n=Math.max(3,Math.min(48,Math.ceil(length/2)));
     for(let i=1;i<=n;i++){
       const t=i/n,u=1-t;
       run.push([u**3*x+3*u*u*t*a+3*u*t*t*d+t**3*f,u**3*y+3*u*u*t*b+3*u*t*t*e+t**3*g,.5]);
     }
     prev=[f,g,.5];
   }else if(run.length)run.push(run[0]);
 }
 if(run.length)chunks.push(run);
 const texture:GraphiteTexture={paths:['','',''],weight:0,marks:0};
 for(const points of chunks){
   const next=graphiteTexture(points,o.width??3,o.strokeStyle??o.ink?.style,true,o.pencilTexture==='grain');
   for(const i of [0,1,2] as const)texture.paths[i]+=next.paths[i];
   texture.weight+=next.weight;texture.marks+=next.marks;
 }
 return texture;
}
