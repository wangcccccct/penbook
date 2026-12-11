import {ownerElement} from './owner-element';
import type {TextGestureTarget} from './penbook-text-gestures';
import {localPoint,type Item} from './model';
import {corners} from './selection-layout';
import type {ScratchTrace} from './scratch-gesture';
import {wrapTextRows} from './table';

type Cluster={start:number;end:number;text:string};
type Run={text:string;x:number;y:number;baseline:CanvasTextBaseline;lefts:{start:number;end:number;left:number;right:number}[]};
type Before={item:Item;fingerprint:ReturnType<typeof stamp>};
export type TextScratch={item:Item;text:string};
const MAX_PIXELS=360_000,MAX_ROW_PIXELS=2_000_000;
const rtl=/[\u0590-\u08ff\u200e\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufdff\ufe70-\ufeff]/u;
const blank=/^\s+$/u;
export function editableScratchText(o:Item){return o.kind==='text'&&!o.locked&&!o.group&&!o.resolved&&!o.pdfNative&&!o.pdfAnnotationId&&!o.pdfMarkup&&!o.resource&&typeof o.text==='string'&&o.text.length>0&&o.opacity>0;}
const stamp=(o:Item)=>[o.text,o.x,o.y,o.w,o.h,o.bw,o.bh,o.rotation,o.opacity,o.font,o.fontSize,o.bold,o.italic,o.align,o.lineHeight] as const;
export function scratchTextBaseline(items:readonly Item[]):ReadonlyMap<string,Before>{
  return new Map(items.filter(editableScratchText).map(o=>[o.id,{item:o,fingerprint:stamp(o)}]));
}
function segment(text:string):Cluster[]|undefined{
  if(typeof Intl.Segmenter==='function')return [...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)].map(v=>({text:v.segment,start:v.index,end:v.index+v.segment.length}));
  // Engines without a grapheme API may safely handle isolated ASCII/Han only.
  if(!/^[\x20-\x7e\r\n\p{Script=Han}]+$/u.test(text))return;
  let start=0;return Array.from(text,part=>{const seg={start,end:start+part.length,text:part};start=seg.end;return seg;});
}
function bound(o:Item,trace:ScratchTrace){
  const pts=corners(o),b=trace.bounds,p=trace.tolerance;
  return Math.min(...pts.map(q=>q[0]))<=b.maxX+p&&Math.max(...pts.map(q=>q[0]))>=b.minX-p&&Math.min(...pts.map(q=>q[1]))<=b.maxY+p&&Math.max(...pts.map(q=>q[1]))>=b.minY-p;
}
function svgTextRun(raw:string,span:SVGTSpanElement){
  // SVG may collapse XML whitespace within an anchored tspan. Preserve source
  // indices exactly even when a leading/trailing or duplicate space has no glyph.
  if(span.getNumberOfChars()===raw.length)return {text:raw,index:(i:number)=>i};
  const kept=new Map<number,number>();let text='';
  for(const match of raw.matchAll(/[^ \t\r\n]+/gu)){
    if(text)text+=' ';
    const source=match.index;
    for(let k=0;k<match[0].length;k++)kept.set(source+k,text.length+k);
    text+=match[0];
  }
  if(span.getNumberOfChars()!==text.length)return;
  return {text,index:(i:number)=>kept.get(i)};
}
function runs(ctx:CanvasRenderingContext2D,o:Item,source:SVGTextElement|undefined,includeSpaces=false):Run[]|undefined{
  const text=o.text!,size=o.fontSize??22,h=o.lineHeight??1.4,align=o.align??'left';
  if(text.length>1800||rtl.test(text)||!['left','center','right'].includes(align)||size<=0||h<=0||![size,h].every(Number.isFinite))return;
  const clusters=segment(text);if(!clusters)return;
  const rows=wrapTextRows(text,source?Math.max(1,o.bw-16):o.bw-16,x=>ctx.measureText(x).width);
  if(rows.length>80)return;
  const spans=source?.querySelectorAll('tspan');
  if(spans&&spans.length!==rows.length)return;
  const result:Run[]=[];
  let j=0;
  for(const [i,row] of rows.entries()){
    if(!row.text)continue;
    const baseline:CanvasTextBaseline=source?'hanging':'top';
    const width=ctx.measureText(row.text).width,span=spans?.[i];
    let x=align==='center'?o.bw/2-width/2:align==='right'?o.bw-8-width:8,y=8+i*size*h;
    let svg:ReturnType<typeof svgTextRun>|undefined;
    if(span){
      if(span.textContent!==row.text)return;
      svg=svgTextRun(row.text,span);if(!svg)return;
      if(!svg.text)continue;
      const first=span.getStartPositionOfChar(0),drawnWidth=ctx.measureText(svg.text).width;
      x=first.x;y=first.y;
      if(Math.abs(span.getComputedTextLength()-drawnWidth)>Math.max(1,drawnWidth*.03))return;
    }
    if(![x,y].every(Number.isFinite))return;
    const lefts:Run['lefts']=[];
    while(j<clusters.length&&clusters[j].end<=row.start)j++;
    for(;j<clusters.length&&clusters[j].start<row.end;j++){
      const c=clusters[j];
      // A legacy codepoint wrap may split a grapheme. Never infer partial text.
      if(c.start<row.start||c.end>row.end)return;
      if(blank.test(c.text)&&!includeSpaces)continue;
      const start=c.start-row.start,end=c.end-row.start;
      const from=svg?.index(start),to=svg?.index(end-1);
      if(span&&(from===undefined||to===undefined)){if(blank.test(c.text))continue;return;}
      const a=span?span.getStartPositionOfChar(from!).x:x+ctx.measureText(row.text.slice(0,start)).width;
      const b=span?span.getEndPositionOfChar(to!).x:x+ctx.measureText(row.text.slice(0,end)).width;
      if(![a,b].every(Number.isFinite)||b<=a||lefts.length&&a<lefts.at(-1)!.right-.5)return;
      // Ignore a narrow boundary where kerning/overhang can belong to neighbors.
      const draw=svg?.text??row.text;
      const canvasA=x+ctx.measureText(draw.slice(0,from??start)).width;
      const canvasB=x+ctx.measureText(draw.slice(0,(to??end-1)+1)).width;
      const inset=Math.min(.75,(b-a)*.08),left=Math.max(a,canvasA)+inset,right=Math.min(b,canvasB)-inset;
      if(right<=left)return;
      lefts.push({start:c.start,end:c.end,left,right});
    }
    if(lefts.length)result.push({text:svg?.text??row.text,x,y,baseline,lefts});
  }
  return result;
}

/** Keep the same wrapping and glyph metrics as committed Penbook text. */
export function scribbleTextGeometry(doc:Document,o:Item,source?:SVGTextElement):TextGestureTarget|undefined{
 if(!editableScratchText(o))return;
 const raw=o.text!,ctx=ownerElement(doc,'canvas').getContext('2d');
 if(!ctx)return;
 ctx.font=`${o.italic?'italic ':''}${o.bold?'bold ':''}${o.fontSize??22}px ${o.font??'sans-serif'}`;
 ctx.textAlign='left';ctx.direction='ltr';
 const layout=runs(ctx,o,source,true);
 if(!layout?.length)return;
 const glyphs:TextGestureTarget['glyphs'][number][]=[],carets:TextGestureTarget['carets'][number][]=[];
 for(const [line,row] of layout.entries()){
  ctx.textBaseline=row.baseline;
  const bounds=ctx.measureText(row.text),top=Math.max(0,row.y-bounds.actualBoundingBoxAscent),bottom=Math.min(o.bh,row.y+bounds.actualBoundingBoxDescent);
  if(!Number.isFinite(top)||!Number.isFinite(bottom)||bottom<=top)continue;
  const center=(top+bottom)/2;let prev:number|undefined;
  for(const p of row.lefts){
   const left=Math.max(0,p.left),right=Math.min(o.bw,p.right);
   if(right<=left)continue;
   glyphs.push({from:p.start,to:p.end,left,right,top,bottom,line});
   if(prev!==p.start)carets.push({x:left,y:center,pos:p.start,height:bottom-top,line});
   carets.push({x:right,y:center,pos:p.end,height:bottom-top,line});
   prev=p.end;
  }
 }
 if(!glyphs.length)return;
 return {id:o.id,length:raw.length,charAt:n=>raw.charAt(n),glyphs,carets};
}
/** Use real raster glyph ink intersected with the completed gesture. No text edits here. */
export function scratchTextMatch(doc:Document,trace:ScratchTrace,items:readonly Item[],before:ReadonlyMap<string,Before>,source:(o:Item)=>SVGTextElement|null|undefined):TextScratch|null|'ambiguous'{
  if(!before.size)return null;
  if(trace.points.length<2||trace.points.length>8192||!Number.isFinite(trace.tolerance)||trace.tolerance<=0)return 'ambiguous';
  const candidates=items.filter(o=>{
    const prior=before.get(o.id);
    return prior?.item===o&&editableScratchText(o)&&bound(o,trace)&&stamp(o).every((value,i)=>value===prior.fingerprint[i]);
  });
  if(!candidates.length)return null;if(candidates.length>8)return 'ambiguous';
  const padding=trace.tolerance,scale=Math.max(.3,Math.min(4,2/padding)),left=trace.bounds.minX-padding,top=trace.bounds.minY-padding;
  const w=Math.ceil((trace.bounds.maxX-left+padding)*scale),h=Math.ceil((trace.bounds.maxY-top+padding)*scale);
  if(![w,h].every(Number.isFinite)||w<1||h<1||w*h>MAX_PIXELS)return 'ambiguous';
  const canvas=ownerElement(doc,'canvas');canvas.width=w;canvas.height=h;
  try{
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return 'ambiguous';
    const clip=()=>{ctx.setTransform(scale,0,0,scale,-left*scale,-top*scale);};
    clip();ctx.strokeStyle='#fff';ctx.lineWidth=padding*1.15;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();
    const first=trace.points[0];ctx.moveTo(first[0],first[1]);for(const p of trace.points.slice(1))ctx.lineTo(p[0],p[1]);ctx.stroke();
    const scratch=ctx.getImageData(0,0,w,h).data;
    const touched:number[]=[];for(let k=3;k<scratch.length;k+=4)if(scratch[k]>70)touched.push((k-3)/4);
    let output:TextScratch|null=null,used=0;
    for(const o of candidates){
      if(![o.w,o.h,o.bw,o.bh].every(v=>Number.isFinite(v)&&v>0))return 'ambiguous';
      const visible=source(o);if(visible===null)return 'ambiguous';
      ctx.font=`${o.italic?'italic ':''}${o.bold?'bold ':''}${o.fontSize??22}px ${o.font??'sans-serif'}`;
      ctx.textAlign='left';ctx.direction='ltr';
      const layout=runs(ctx,o,visible);if(!layout)return 'ambiguous';
      const hits:Run['lefts']=[];
      for(const row of layout){
        ctx.textBaseline=row.baseline;const adjusted=ctx.measureText(row.text);
        // Discard distant lines using exact font bounds in local coordinates.
        const y1=row.y-adjusted.actualBoundingBoxAscent,y2=row.y+adjusted.actualBoundingBoxDescent;
        const corners=[localPoint(o,left,top),localPoint(o,left+w/scale,top),localPoint(o,left,top+h/scale),localPoint(o,left+w/scale,top+h/scale)];
        if(Math.max(...corners.map(p=>p[1]))<y1||Math.min(...corners.map(p=>p[1]))>y2)continue;
        used+=w*h;if(used>MAX_ROW_PIXELS)return 'ambiguous';
        ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
        ctx.save();clip();ctx.translate(o.x+o.w/2,o.y+o.h/2);ctx.rotate(o.rotation*Math.PI/180);ctx.translate(-o.w/2,-o.h/2);
        ctx.scale(o.w/o.bw,o.h/o.bh);ctx.beginPath();ctx.rect(0,0,o.bw,o.bh);ctx.clip();ctx.fillStyle='#fff';ctx.fillText(row.text,row.x,row.y);ctx.restore();
        const raster=ctx.getImageData(0,0,w,h).data,counts=new Uint16Array(row.lefts.length);
        for(const k of touched){
          if(raster[k*4+3]<100)continue;
          // SVG and Canvas can quantize the hanging edge differently. Require
          // stable interior rather than a shared one-raster-row optical edge.
          if(row.baseline==='hanging'&&(k<w||k+w>=w*h||raster[(k-w)*4+3]<25||raster[(k+w)*4+3]<25))continue;
          const [x]=localPoint(o,left+(k%w+.5)/scale,top+(Math.floor(k/w)+.5)/scale);
          let lo=0,hi=row.lefts.length;while(lo<hi){const mid=(lo+hi)>>>1;if(row.lefts[mid].right<x)lo=mid+1;else hi=mid;}
          if(lo<row.lefts.length&&x>=row.lefts[lo].left&&counts[lo]<8)counts[lo]++;
        }
        row.lefts.forEach((part,i)=>{if(counts[i]>=3)hits.push(part);});
      }
      if(hits.length){
        if(output)return 'ambiguous';
        const text=o.text!;let retained='',last=0;
        for(const {start,end} of hits){retained+=text.slice(last,start);last=end;}
        output={item:o,text:retained+text.slice(last)};
      }
    }
    return output;
  }catch{return 'ambiguous';}
  finally{canvas.width=canvas.height=1;}
}
