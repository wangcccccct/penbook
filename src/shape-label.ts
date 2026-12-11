import type {Item} from './model';
import {fittedSegments,hasFittedPath} from './fitted-path';
import {closedCubics,hasSmoothContour} from './shape-contour';
import {shapeMirrorSigns} from './shape-style';

export const SHAPE_LABEL_LIMIT=600;
const families='sans-serif';
const labelable=new Set(['rectangle','rounded','ellipse','diamond','triangle','polygon']);
export interface ShapeLabelFrame {x:number;y:number;w:number;h:number}
type XY=[number,number];
export function canLabelShape(o:Item){
  return o.kind==='shape'&&o.shape!==undefined&&labelable.has(o.shape)&&!o.pdfNative&&!o.pdfMarkup&&(!o.pdfAnnotationId||typeof o.shapeLabel==='string');
}
export function shapeLabelText(o:Item){
  return canLabelShape(o)&&typeof o.shapeLabel==='string'?sanitizeShapeLabel(o.shapeLabel):'';
}
export function sanitizeShapeLabel(text:string){
  return Array.from(text.slice(0,SHAPE_LABEL_LIMIT).replace(/\r\n?/gu,'\n')).filter(s=>{
    const n=s.codePointAt(0)!;return n===9||n===10||(n>=32&&n!==0xfffe&&n!==0xffff&&!(n>=0xd800&&n<=0xdfff));
  }).join('').trim();
}
/** Unreflected shape-local safe rectangular region. */
const frames=new WeakMap<Item,{key:string;points:Item['points'];fittedPath:Item['fittedPath'];frame?:ShapeLabelFrame}>();
export function shapeLabelFrame(o:Item):ShapeLabelFrame|undefined{
  const key=[o.kind,o.shape,o.bw,o.bh,o.width,o.smoothContour,o.pdfNative?.id,o.pdfAnnotationId,!!o.pdfMarkup,typeof o.shapeLabel].join(':');
  const old=frames.get(o);if(old?.key===key&&old.points===o.points&&old.fittedPath===o.fittedPath)return old.frame;
  const frame=computeFrame(o);frames.set(o,{key,points:o.points,fittedPath:o.fittedPath,frame});return frame;
}
function computeFrame(o:Item):ShapeLabelFrame|undefined{
  if(!canLabelShape(o)||![o.bw,o.bh].every(n=>Number.isFinite(n)&&n>=18))return;
  const fitted=hasFittedPath(o)&&o.fittedPath!.smooth.length>0;
  const w=o.bw,h=o.bh,stroke=Number.isFinite(o.width)?o.width??2:2,pad=Math.max(4,Math.min(18,stroke/2+3),hasSmoothContour(o)||fitted?Math.max(w,h)*.004:0);
  let box:ShapeLabelFrame|undefined;
  if(o.shape==='rectangle')box={x:0,y:0,w,h};
  else if(o.shape==='ellipse'||o.shape==='diamond'||o.shape==='rounded'){
    const ratio=o.shape==='ellipse'?.70:o.shape==='diamond'?.49:.82;
    box={x:w*(1-ratio)/2,y:h*(1-ratio)/2,w:w*ratio,h:h*ratio};
  }else{
    let points:XY[];
    if(hasSmoothContour(o)||fitted){
      const source=o.points!;
      if(source.length>80)return;
      points=[source[0].slice(0,2) as XY];let a=points[0];
      for(const segment of fitted?fittedSegments(o):closedCubics(source)){
        if(segment.length===2){points.push(segment);a=segment;continue;}
        const [x1,y1,x2,y2,x3,y3]=segment;
        for(let k=1;k<=10;k++){
          const t=k/10,u=1-t;
          points.push([u**3*a[0]+3*u*u*t*x1+3*u*t*t*x2+t**3*x3,u**3*a[1]+3*u*u*t*y1+3*u*t*t*y2+t**3*y3]);
        }
        a=[x3,y3];
      }
    }else if(o.shape==='triangle')points=(o.points?.length===3?o.points:[[w/2,0],[w,h],[0,h]]).map(p=>[p[0],p[1]]);
    else if(o.points&&o.points.length>=3&&o.points.length<=240)points=o.points.map(([x,y])=>[x,y]);
    else return;
    box=interiorRectangle(points,w,h);
  }
  if(!box)return;
  const inset={x:box.x+pad,y:box.y+pad,w:box.w-2*pad,h:box.h-2*pad};
  return inset.w>=9&&inset.h>=10?inset:undefined;
}

function intervalsOutside(points:readonly XY[],lo:number,hi:number,w:number){
  const tests=[lo,hi,(lo+hi)/2];
  for(const p of points)if(p[1]>lo&&p[1]<hi)tests.push(p[1]-.00005,p[1]+.00005);
  let common:XY[]=[[0,w]];
  for(const y of tests){
    const xs:number[]=[];
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const a=points[j],b=points[i];
      if((a[1]>y)!==(b[1]>y))xs.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));
    }
    xs.sort((a,b)=>a-b);
    if(xs.length%2)return [];
    const kept:XY[]=[];
    for(let i=0;i+1<xs.length;i+=2)for(const [l,r] of common){
      const from=Math.max(l,xs[i]),to=Math.min(r,xs[i+1]);if(to>from)kept.push([from,to]);
    }
    common=kept;if(!common.length)break;
  }
  return common;
}
function interiorRectangle(points:readonly XY[],w:number,h:number){
  if(points.some(p=>!p.every(Number.isFinite)))return;
  let min=h,max=0;
  for(const [,y] of points){min=Math.min(min,y);max=Math.max(max,y);}
  min=Math.max(0,min);max=Math.min(h,max);
  if(max-min<18)return;
  const bands=12,step=(max-min)/bands;
  const windows=Array.from({length:bands-1},(_,i)=>min+step*(i+1));
  let best:ShapeLabelFrame|undefined,score=0;
  for(let i=0;i+1<windows.length;i++)for(let j=i+1;j<windows.length;j++){
    const y=windows[i],height=windows[j]-y;
    for(const [left,right] of intervalsOutside(points,y,windows[j],w)){
      const ww=right-left;
      // Mild preference for compact and centered boxes when options are similar.
      const rank=ww*height*(1-.10*Math.min(1,Math.abs((left+right)/2-w/2)/(w/2)));
      if(ww>=15&&height>=15&&rank>score){score=rank;best={x:left,y,w:ww,h:height};}
    }
  }
  return best;
}
export function reflectedLabelFrame(o:Item,frame:ShapeLabelFrame){
  const [sx,sy]=shapeMirrorSigns(o);
  return {...frame,x:sx<0?o.bw-frame.x-frame.w:frame.x,y:sy<0?o.bh-frame.y-frame.h:frame.y};
}
function tokens(text:string){
  if(typeof Intl.Segmenter!=='function')return Array.from(text);
  return Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),part=>part.segment);
}
export function labelLayout(o:Item,frame:ShapeLabelFrame,measure:(text:string,size:number)=>number){
  const text=shapeLabelText(o);
  if(!text)return;
  const w=Math.max(1,frame.w-2),parts=text.split('\n').map(tokens);
  const build=(size:number)=>{
    const lines:string[]=[];
    for(const paragraph of parts){
      let row='';
      for(const char of paragraph){
        const next=row+char;
        if(row&&measure(next,size)>w){lines.push(row.trimEnd());row=char.trimStart();}
        else row=next;
      }
      lines.push(row.trimEnd());
    }
    return lines;
  };
  const start=Math.max(8,Math.min(22,Math.floor(frame.h*.67)));
  for(let size=start;size>=8;size--){
    const lh=size*1.28,lines=build(size),limit=Math.floor(frame.h/lh);
    if(lines.length<=limit&&lines.every(line=>measure(line,size)<=w))return {size,lh,lines,font:families};
    if(size===8&&limit>0){
      const clipped=lines.slice(0,limit),end=clipped.findIndex(line=>measure(line,size)>w);
      const index=end>=0?end:clipped.length-1;
      const last=tokens(clipped[index]);
      while(last.length&&measure(last.join('')+'…',size)>w)last.pop();
      clipped.splice(index,clipped.length,last.join('')+'…');
      return {size,lh,lines:clipped,font:families};
    }
  }
}
export function shapeLabelTextLayout(ctx:CanvasRenderingContext2D,o:Item,frame:ShapeLabelFrame){
  return labelLayout(o,frame,(text,size)=>{ctx.font=`${size}px ${families}`;return ctx.measureText(text).width;});
}
/** Paint in unreflected coordinates. Used for Canvas PNG and the PDF label XObject. */
export function paintShapeLabel(ctx:CanvasRenderingContext2D,o:Item,r:ShapeLabelFrame){
  ctx.save();const layout=shapeLabelTextLayout(ctx,o,r);
  if(layout){
    ctx.font=`${layout.size}px ${layout.font}`;ctx.fillStyle=o.color;
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();
    const first=r.y+r.h/2-(layout.lines.length-1)*layout.lh/2;
    layout.lines.forEach((line,i)=>ctx.fillText(line,r.x+r.w/2,first+i*layout.lh));
  }
  ctx.restore();
}
