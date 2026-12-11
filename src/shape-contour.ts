import {fittedPathBounds,hasFittedPath} from './fitted-path';
import type {Item,Point} from './model';
import {shapeMirrorSigns} from './shape-style';
export type XY=[number,number];
const rotate=([x,y]:XY,a:number):XY=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
export const hasSmoothContour=(o:Item)=>o.kind==='shape'&&o.shape==='polygon'&&o.smoothContour===true&&o.points?.length===8&&o.points.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
export const canEditContour=(o:Item)=>o.kind==='shape'&&!o.locked&&!o.pdfNative&&!o.pdfMarkup&&o.w>0&&o.h>0&&o.bw>0&&o.bh>0&&(o.shape==='ellipse'||hasSmoothContour(o)||hasFittedPath(o));
export function closedCubics(points:readonly (readonly number[])[]){
 const n=points.length,at=(i:number)=>points[(i+n)%n];
 return points.map((p,i)=>{
   const a=at(i-1),b=at(i+1),c=at(i+2);
   return [p[0]+(b[0]-a[0])/6,p[1]+(b[1]-a[1])/6,b[0]-(c[0]-p[0])/6,b[1]-(c[1]-p[1])/6,b[0],b[1]] as [number,number,number,number,number,number];
 });
}
function localNodes(o:Item):XY[]{
 if(hasSmoothContour(o)||hasFittedPath(o))return o.points!.map(([x,y])=>[x,y]);
 return Array.from({length:8},(_,i)=>{const a=(i-2)*Math.PI/4;return[o.bw/2*(1+Math.cos(a)),o.bh/2*(1+Math.sin(a))];});
}
const center=(o:Item):XY=>[o.x+o.w/2,o.y+o.h/2];
export function contourWorldNodes(o:Item):XY[]{
 const [cx,cy]=center(o),[mx,my]=shapeMirrorSigns(o),a=o.rotation*Math.PI/180;
 return localNodes(o).map(([x,y])=>{const [rx,ry]=rotate([(x/o.bw-.5)*o.w*mx,(y/o.bh-.5)*o.h*my],a);return[cx+rx,cy+ry];});
}
function closedBounds(nodes:XY[]){
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
 const add=(x:number,y:number)=>{l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);};
 function extrema(a:number,b:number,c:number,d:number){
   const q=-a+3*b-3*c+d,j=2*(a-2*b+c),k=b-a,discriminant=j*j-4*q*k;
   return Math.abs(q)<1e-9?(Math.abs(j)<1e-9?[]:[-k/j]):discriminant<0?[]:[(-j+Math.sqrt(discriminant))/(2*q),(-j-Math.sqrt(discriminant))/(2*q)];
 }
 const value=(a:number,b:number,c:number,d:number,t:number)=>a*(1-t)**3+3*b*t*(1-t)**2+3*c*t*t*(1-t)+d*t**3;
 closedCubics(nodes).forEach(([x1,y1,x2,y2,x3,y3],i)=>{
   const [x0,y0]=nodes[i];add(x0,y0);
   for(const u of [...extrema(x0,x1,x2,x3),...extrema(y0,y1,y2,y3)])if(u>0&&u<1)add(value(x0,x1,x2,x3,u),value(y0,y1,y2,y3,u));
 });
 return {l,r,t,b};
}
export function moveContourNode(o:Item,index:number,dx:number,dy:number):Item{
 if(hasFittedPath(o)){
   if(index<0||index>=o.points!.length||!Number.isFinite(dx)||!Number.isFinite(dy)||Math.hypot(dx,dy)<1e-7)return o;
   const [cx,cy]=center(o),a=o.rotation*Math.PI/180,nodes=contourWorldNodes(o).map(([x,y],i)=>rotate([x-cx+(i===index?dx:0),y-cy+(i===index?dy:0)],-a));
   const points=nodes.map(([x,y]):Point=>[x,y,.5]);
   const [l,t,r,b]=fittedPathBounds({...o,points});
   const w=Math.max(1,r-l),h=Math.max(1,b-t),[rx,ry]=rotate([l+w/2,t+h/2],a);
   return {...o,shapeMirror:undefined,x:cx+rx-w/2,y:cy+ry-h/2,w,h,bw:w,bh:h,points:points.map(([x,y])=>[x-l,y-t,.5])};
 }
 if(index<0||index>7||!Number.isFinite(dx)||!Number.isFinite(dy)||Math.hypot(dx,dy)<1e-7)return o;
 const [cx,cy]=center(o),a=o.rotation*Math.PI/180,nodes=contourWorldNodes(o).map(([x,y],i)=>rotate([x-cx+(i===index?dx:0),y-cy+(i===index?dy:0)],-a));
 const {l,r,t,b}=closedBounds(nodes),w=Math.max(1,r-l),h=Math.max(1,b-t),[rx,ry]=rotate([l+w/2,t+h/2],a);
 return {...o,shape:'polygon',smoothContour:true,shapeMirror:undefined,ellipseAxes:undefined,x:cx+rx-w/2,y:cy+ry-h/2,w,h,bw:w,bh:h,points:nodes.map(([x,y]):Point=>[x-l,y-t,.5])};
}
