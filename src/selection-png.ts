import {ownerElement} from './owner-element';
import {t as translate} from './i18n';
import {shapeGeometry,shapeGeometryBounds} from './shape-path';
import {shapeMirrorSigns} from './shape-style';
import type {Item, Notebook, Page} from './model';
import type {Renderer} from './render';

export type Crop={left:number;top:number;width:number;height:number};
type Extent={left:number;top:number;right:number;bottom:number};
const MAX_DIM=8192,MAX_PIXELS=8_000_000;
export function selectionCrop(page:Pick<Page,'width'|'height'>,items:readonly Item[],scale:number,renderer?:Renderer):Crop&{pixelWidth:number;pixelHeight:number}{
  if(!items.length||![page.width,page.height,scale].every(Number.isFinite)||page.width<=0||page.height<=0||scale<=0||scale>4)throw Error(translate("未找到有效选区或导出比例。"));
  const all:Extent={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity};
  for(const o of items){
    if(![o.x,o.y,o.w,o.h,o.bw,o.bh,o.rotation].every(Number.isFinite)||Math.min(o.w,o.h,o.bw,o.bh)<=0)throw Error(translate("选区中有尺寸无效的对象，请重新选择。"));
    const xScale=o.w/o.bw,yScale=o.h/o.bh,a=o.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),[mx,my]=shapeMirrorSigns(o);
    // Shapes already carry their object scaling in the outline. Keep the
    // pen padding in document space (especially after shrinking one axis).
    if(o.kind==='shape'){
      const [l,t,r,b]=shapeGeometryBounds(shapeGeometry(o),o.w,o.h),pad=(o.width??2)/2;
      if(!Number.isFinite(pad)||pad<0)throw Error(translate("选区中有笔宽无效的对象。"));
      for(const x of[l,r])for(const y of[t,b]){
        const dx=(x-o.w/2)*mx,dy=(y-o.h/2)*my;
        const px=o.x+o.w/2+dx*c-dy*s,py=o.y+o.h/2+dx*s+dy*c;
        all.left=Math.min(all.left,px-pad);all.right=Math.max(all.right,px+pad);all.top=Math.min(all.top,py-pad);all.bottom=Math.max(all.bottom,py+pad);
      }
      continue;
    }
    const stylusStyle=o.strokeStyle??o.ink?.style??'solid';
    const outlines=o.kind==='stroke'&&stylusStyle==='solid'?(o.frozenInk??(renderer?[renderer.strokeOutline(o)]:[])):[];
    const paths=outlines.some(ring=>ring.length)?outlines:[o.points??[]];
    const usePath=Boolean(paths[0]?.length)&&(o.kind==='stroke'||o.kind==='tape');
    const extent=usePath?{left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity}:{left:0,top:0,right:o.bw,bottom:o.bh};
    const include=(x:number,y:number)=>{extent.left=Math.min(extent.left,x);extent.right=Math.max(extent.right,x);extent.top=Math.min(extent.top,y);extent.bottom=Math.max(extent.bottom,y);};
    if(usePath)for(const path of paths)for(const [x,y] of path)include(x,y);
    const penWidth=o.width??(o.kind==='tape'?24:3);
    const pad=o.kind==='stroke'||o.kind==='tape'?(outlines.some(ring=>ring.length)?0:penWidth/2):o.kind==='table'?penWidth/2:0;
    if(!Number.isFinite(pad)||pad<0)throw Error(translate("选区中有笔宽无效的对象。"));
    for(const x of[extent.left-pad,extent.right+pad])for(const y of[extent.top-pad,extent.bottom+pad]){
      const dx=(x*xScale-o.w/2)*mx,dy=(y*yScale-o.h/2)*my;
      const px=o.x+o.w/2+dx*c-dy*s,py=o.y+o.h/2+dx*s+dy*c;
      all.left=Math.min(all.left,px);all.right=Math.max(all.right,px);all.top=Math.min(all.top,py);all.bottom=Math.max(all.bottom,py);
    }
  }
  const left=Math.max(0,Math.floor(all.left*scale-1)/scale),top=Math.max(0,Math.floor(all.top*scale-1)/scale);
  const width=Math.min(page.width,Math.ceil(all.right*scale+1)/scale)-left,height=Math.min(page.height,Math.ceil(all.bottom*scale+1)/scale)-top;
  const pixelWidth=Math.ceil(width*scale),pixelHeight=Math.ceil(height*scale);
  if(![left,top,pixelWidth,pixelHeight].every(Number.isFinite)||Math.min(pixelWidth,pixelHeight)<1)throw Error(translate("选区不在可见页面内。"));
  if(Math.max(pixelWidth,pixelHeight)>MAX_DIM||pixelWidth*pixelHeight>MAX_PIXELS)throw Error(translate("选区导出过大，请降低倍率或缩小选区。"));
  return {left,top,width,height,pixelWidth,pixelHeight};
}
type PaintBackground=(canvas:HTMLCanvasElement,crop:Crop,signal:AbortSignal)=>Promise<void>;
export async function paintSelectionPng(doc:Document,page:Page,book:Notebook,items:Item[],scale:number,renderer:Renderer,signal:AbortSignal,background?:PaintBackground){
  const crop=selectionCrop(page,items,scale,renderer);
  signal.throwIfAborted();
  const canvas=ownerElement(doc,'canvas');canvas.width=crop.pixelWidth;canvas.height=crop.pixelHeight;
  try{
    if(background)await background(canvas,crop,signal);
    signal.throwIfAborted();
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error(translate("未能创建图片画布。"));
    ctx.save();ctx.setTransform(scale,0,0,scale,-crop.left*scale,-crop.top*scale);
    ctx.beginPath();ctx.rect(crop.left,crop.top,crop.width,crop.height);ctx.clip();
    for(const o of items){
      const img=o.resource?await renderer.image(o.resource,book):undefined;
      if(o.kind==='image'&&!img)throw Error(o.pdfNative?translate("所选 PDF 批注没有可用的图像预览，未导出。"):translate("所选对象缺少图片资源，未导出。"));
      signal.throwIfAborted();renderer.draw(ctx,o,img);
    }
    ctx.restore();
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(Error(translate("无法编码 PNG。"))),'image/png'));
    signal.throwIfAborted();return {crop,blob};
  }finally{canvas.width=canvas.height=1;}
}
