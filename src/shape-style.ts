import type {Item} from './model';
import {corners} from './selection-layout';

export type ShapeMirror = 1|2|3;
export type ShapeFillStyle={mode:'none'|'inherit'}|{mode:'custom';color:string};
export type FlipDirection = 'horizontal'|'vertical';
export const SHAPE_FILL_ALPHA=.2;
export function normalizedFillColor(color:unknown):string|undefined {
  if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))return;
  return color.toLowerCase();
}
export function normalizeShapeFillStyle(value:unknown):ShapeFillStyle|undefined {
  if(!value||typeof value!=='object')return;
  const {mode,color}=value as Record<string,unknown>;
  if(mode==='none'||mode==='inherit')return {mode};
  const safe=normalizedFillColor(color);
  if(mode==='custom'&&safe)return {mode,color:safe};
}
const openLine=(o:Item)=>o.shape==='line'||o.shape==='arrow';
export function canFillShape(o:Item){return o.kind==='shape'&&!openLine(o)&&o.shape!=='polyline';}
export function shapeFillStyle(o:Item):ShapeFillStyle{
  if(!canFillShape(o)||!o.fill)return {mode:'none'};
  const color=normalizedFillColor(o.fillColor);
  return color?{mode:'custom',color}:{mode:'inherit'};
}
export function sameShapeFill(a?:ShapeFillStyle,b?:ShapeFillStyle){
  return a?.mode===b?.mode&&(a?.mode!=='custom'||b?.mode==='custom'&&a.color===b.color);
}
export function setShapeFill(o:Item,style:ShapeFillStyle){
  o.fill=canFillShape(o)&&style.mode!=='none';
  if(o.fill&&style.mode==='custom')o.fillColor=style.color;
  else delete o.fillColor;
}
const styleShape=(o:Item)=>o.kind==='shape'&&!o.pdfNative&&!o.pdfMarkup;
const localShape=(o:Item)=>styleShape(o)&&!o.pdfAnnotationId;
export function shapeFill(o:Item):string|undefined{
  if(o.kind!=='shape'||!o.fill||openLine(o))return;
  // Preserve the old implicit closing fill for legacy polylines, without
  // offering new fills for open geometry or persisting custom colors on them.
  return (styleShape(o)&&canFillShape(o)?normalizedFillColor(o.fillColor):undefined)??o.color;
}
export function shapeMirror(o:Item):ShapeMirror|0{
  const bits=o.shapeMirror;
  return styleShape(o)&&(bits===1||bits===2||bits===3)?bits:0;
}
const mirrorSigns=[[1,1],[-1,1],[1,-1],[-1,-1]] as const;
export function shapeMirrorSigns(o:Item):readonly [number,number]{return mirrorSigns[shapeMirror(o)];}
export function selectedLocalShapes(items:readonly Item[],selected:ReadonlySet<string>):Item[]{
  const selectedItems=items.filter(o=>selected.has(o.id));
  const groups=new Set(selectedItems.flatMap(o=>o.group?[o.group]:[]));
  const complete=items.filter(o=>selected.has(o.id)||o.group&&groups.has(o.group));
  return complete.every(o=>localShape(o)&&!o.locked)?complete:[];
}
export function flipSelectedShapes(objects:readonly Item[],direction:FlipDirection):Item[]{
  if(!objects.length||!objects.every(o=>localShape(o)&&!o.locked))return [];
  const axis=direction==='horizontal'?0:1,bit=direction==='horizontal'?1:2;
  let min=Infinity,max=-Infinity;
  for(const object of objects)for(const point of corners(object)){min=Math.min(min,point[axis]);max=Math.max(max,point[axis]);}
  return objects.map(o=>{
    const copy={...o,rotation:o.rotation===0?0:-o.rotation};
    if(axis===0)copy.x=min+max-o.x-o.w;
    else copy.y=min+max-o.y-o.h;
    const next=(shapeMirror(o)^bit) as ShapeMirror|0;
    if(next)copy.shapeMirror=next;else delete copy.shapeMirror;
    return copy;
  });
}

export const SHAPE_TYPES={
  rectangle:'矩形',rounded:'圆角矩形',ellipse:'椭圆',circle:'圆形',triangle:'三角形',diamond:'菱形'
} as const;
export type ShapeType=keyof typeof SHAPE_TYPES;
export function isShapeType(value:unknown):value is ShapeType{
  return typeof value==='string'&&Object.hasOwn(SHAPE_TYPES,value);
}
export function ordinaryShapeType(o:Item):ShapeType|undefined{
  if(!localShape(o)||o.locked||o.group||o.connector||o.smoothContour||o.eraseMasks?.length||o.frozenInk?.length||
    !Number.isFinite(o.x)||!Number.isFinite(o.y)||!Number.isFinite(o.rotation)||
    ![o.w,o.h,o.bw,o.bh].every(n=>Number.isFinite(n)&&n>0)||!isShapeType(o.shape))return;
  return o.shape==='ellipse'&&!o.ellipseAxes&&Math.abs(o.w-o.h)<=Math.max(o.w,o.h)*1e-6?'circle':o.shape;
}
export function replaceOrdinaryShape(o:Item,type:ShapeType):Item|undefined{
  const previous=ordinaryShapeType(o);
  if(!previous||!isShapeType(type)||previous===type)return;
  const result:Item={...o,shape:type==='circle'?'ellipse':type};
  delete result.points; // Do not carry vertices between different geometry families.
  delete result.ellipseAxes;
  if(type==='ellipse')result.ellipseAxes=true;
  if(type==='circle'){
    const side=Math.sqrt(o.w)*Math.sqrt(o.h),base=Math.sqrt(o.bw)*Math.sqrt(o.bh);
    const x=o.x+(o.w-side)/2,y=o.y+(o.h-side)/2;
    if(![x,y,side,base].every(Number.isFinite)||Math.min(side,base)<=0)return;
    // Preserve visual and base box areas, hence combined scale, around the same centre.
    result.x=x;result.y=y;result.w=result.h=side;result.bw=result.bh=base;
  }
  return result;
}
