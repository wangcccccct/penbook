import {fittedSegments,hasFittedPath} from './fitted-path';
import type {Item} from './model';
import {closedCubics,hasSmoothContour} from './shape-contour';

type XY=[number,number];
export type ShapeCommand=['M'|'L',number,number]|['C',number,number,number,number,number,number]|['Z'];
export type ShapeGeometry={kind:'rectangle'|'rounded'|'ellipse';w:number;h:number;rx:number;ry:number}|{kind:'path';commands:ShapeCommand[]};

/** Absorb the object's stretch in the geometry, not in the pen or its dash lengths. */
export function shapeGeometry(o:Item):ShapeGeometry{
  const {w,h,bw,bh}=o,sx=w/bw,sy=h/bh,r=Math.min(20,bw/4,bh/4);
  if(o.shape==='rectangle')return {kind:'rectangle',w,h,rx:0,ry:0};
  if(o.shape==='rounded')return {kind:'rounded',w,h,rx:r*sx,ry:r*sy};
  if(o.shape==='ellipse')return {kind:'ellipse',w,h,rx:w/2,ry:h/2};
  const p=(source:readonly number[]):XY=>[source[0]*sx,source[1]*sy];
  const sequence=(source:readonly (readonly number[])[],close:boolean):ShapeCommand[]=>{
    const commands=source.map((xy,i):ShapeCommand=>[i?'L':'M',...p(xy)]);
    if(close&&commands.length)commands.push(['Z']);
    return commands;
  };
  let commands:ShapeCommand[];
  if(hasFittedPath(o)){
    commands=[['M',...p(o.points![0])],...fittedSegments(o).map((v):ShapeCommand=>v.length===2?['L',...p(v)]:['C',v[0]*sx,v[1]*sy,v[2]*sx,v[3]*sy,v[4]*sx,v[5]*sy])];
    if(o.shape==='polygon')commands.push(['Z']);
  }else if(hasSmoothContour(o)){
    commands=[['M',...p(o.points![0])],...closedCubics(o.points!).map(([x1,y1,x2,y2,x,y]):ShapeCommand=>[
      'C',x1*sx,y1*sy,x2*sx,y2*sy,x*sx,y*sy]),['Z']];
  }else if(o.shape==='diamond')commands=sequence([[bw/2,0],[bw,bh/2],[bw/2,bh],[0,bh/2]],true);
  else if(o.shape==='triangle')commands=sequence(o.points?.length===3?o.points:[[bw/2,0],[bw,bh],[0,bh]],true);
  else if(o.shape==='polygon'||o.shape==='polyline')commands=sequence(o.points??[],o.shape==='polygon');
  else{
    const a=o.points?.[0]??[0,0],b=o.points?.[1]??[bw,bh];
    commands=sequence([a,b],false);
    if(o.shape==='arrow'){
      // Preserve the shape of the stored arrowhead as the body is scaled.
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      const tip=(offset:number):XY=>[b[0]-16*Math.cos(angle+offset),b[1]-16*Math.sin(angle+offset)];
      commands.push(...sequence([tip(-.45),b,tip(.45)],false));
    }
  }
  return {kind:'path',commands};
}

const CIRCLE_HANDLE=.552284749831;
/** PDF has no ellipse primitive. Use the usual four cubic sections in document space. */
export function shapeCommands(g:ShapeGeometry):ShapeCommand[]{
  if(g.kind==='path')return g.commands;
  const {w,h,rx,ry}=g;
  if(g.kind==='rectangle')return [['M',0,0],['L',w,0],['L',w,h],['L',0,h],['Z']];
  const kx=rx*CIRCLE_HANDLE,ky=ry*CIRCLE_HANDLE;
  if(g.kind==='ellipse')return [['M',w,ry],['C',w,ry+ky,rx+kx,h,rx,h],['C',rx-kx,h,0,ry+ky,0,ry],
    ['C',0,ry-ky,rx-kx,0,rx,0],['C',rx+kx,0,w,ry-ky,w,ry],['Z']];
  return [['M',rx,0],['L',w-rx,0],['C',w-rx+kx,0,w,ry-ky,w,ry],
    ['L',w,h-ry],['C',w,h-ry+ky,w-rx+kx,h,w-rx,h],
    ['L',rx,h],['C',rx-kx,h,0,h-ry+ky,0,h-ry],
    ['L',0,ry],['C',0,ry-ky,rx-kx,0,rx,0],['Z']];
}

/** Conservative painted geometry extent, including arrowheads or outward control points. */
export function shapeGeometryBounds(g:ShapeGeometry,w:number,h:number):[number,number,number,number]{
  if(g.kind!=='path')return [0,0,w,h];
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  const include=(x:number,y:number)=>{x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);};
  for(const command of g.commands){
    if(command[0]==='Z')continue;
    include(command[1],command[2]);
    if(command[0]==='C'){include(command[3],command[4]);include(command[5],command[6]);}
  }
  return Number.isFinite(x0+y0+x1+y1)?[x0,y0,x1,y1]:[0,0,w,h];
}
export function shapeDash(o:Item,width=o.width??2){
  const style=o.strokeStyle??o.ink?.style;
  return style==='dashed'?[width*4,width*2]:style==='dotted'?[.1,width*2]:[];
}

/** The user's flat highlighter keeps flat ends on open AutoShape outlines
 * and dashes. Dotted marks use the round stamp of the original pen. */
export function flatShapeCap(o:Item){
  return o.kind==='shape'&&o.pen==='highlighter'&&o.ink?.nib==='flat'&&!o.pdfNative&&!o.pdfMarkup&&!o.connector&&
    (o.strokeStyle??o.ink.style)!=='dotted';
}
