import type {Item,Notebook,Page} from './model';
import {shapeMirrorSigns} from './shape-style';
import {unloaded} from './storage-v2/hooks';

type Position={x:number;y:number};
type Area={left:number;top:number;right:number;bottom:number};
type Rect=Area&{width:number;height:number};
export type DropPlan={sourceItems:Item[];targetItems:Item[];moved:Item[]};

export function pointInSheet(viewport:Area,box:Rect,x:number,y:number,page:Pick<Page,'width'|'height'>):Position|undefined{
  if(![x,y,box.width,box.height].every(Number.isFinite)||box.width<=0||box.height<=0||
    x<Math.max(viewport.left,box.left)||y<Math.max(viewport.top,box.top)||
    x>=Math.min(viewport.right,box.right)||y>=Math.min(viewport.bottom,box.bottom))return;
  return {x:(x-box.left)*page.width/box.width,y:(y-box.top)*page.height/box.height};
}
export function transferableSelection(book:Notebook,page:Page,selected:ReadonlySet<string>):Item[]{
  if(page.locked||unloaded(page)||!selected.size)return [];
  const selectedItems=page.items.filter(o=>selected.has(o.id));
  if(selectedItems.length!==selected.size)return [];
  const groups=new Set(selectedItems.flatMap(o=>o.group?[o.group]:[]));
  const items=page.items.filter(o=>selected.has(o.id)||o.group&&groups.has(o.group));
  return items.every(o=>!o.locked&&!o.pdfNative&&!o.pdfAnnotationId&&!o.pdfMarkup&&
    (!o.resource||Boolean(book.resources[o.resource]))&&[o.x,o.y,o.w,o.h,o.bw,o.bh,o.rotation].every(Number.isFinite)&&
    Math.min(o.w,o.h,o.bw,o.bh)>0)?items:[];
}
function selectionExtent(items:readonly Item[]):Area{
  const extent:Area={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity};
  for(const o of items){
    const line=o.kind==='shape'&&o.shape==='arrow',live=o.kind==='stroke'||o.kind==='shape'||o.kind==='tape',
      geometry=live?o.frozenInk??(o.points?[o.points]:[]):[],a=o.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),
      [mx,my]=shapeMirrorSigns(o),sx=o.w/o.bw,sy=o.h/o.bh;
    // Use at least the model bounds, plus legacy points or arrowheads protruding
    // from that box; keeping original dimensions and points preserves the shape.
    let x0=0,y0=0,x1=o.bw,y1=o.bh;
    const extend=(x:number,y:number)=>{x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);};
    for(const path of geometry)for(const [x,y] of path)extend(x,y);
    if(line){const [x,y]=o.points?.[0]??[0,0],[bx,by]=o.points?.[1]??[o.bw,o.bh],t=Math.atan2(by-y,bx-x);
      for(const offset of[-.45,.45])extend(bx-16*Math.cos(t+offset),by-16*Math.sin(t+offset));}
    const pad=live||o.kind==='table'?Math.max(0,(o.width??(o.kind==='tape'?24:3))/2):0;
    for(const x of[x0-pad,x1+pad])for(const y of[y0-pad,y1+pad]){
      const dx=(x*sx-o.w/2)*mx,dy=(y*sy-o.h/2)*my,
        xx=o.x+o.w/2+dx*c-dy*s,yy=o.y+o.h/2+dx*s+dy*c;
      extent.left=Math.min(extent.left,xx);extent.right=Math.max(extent.right,xx);
      extent.top=Math.min(extent.top,yy);extent.bottom=Math.max(extent.bottom,yy);
    }
  }
  return extent;
}
export function planAdjacentDrop(book:Notebook,source:Page,target:Page,selected:ReadonlySet<string>,expected:readonly Item[],grab:Position,drop:Position,extent?:Area):DropPlan|undefined{
  const from=book.pages.indexOf(source),to=book.pages.indexOf(target);
  if(from<0||to<0||Math.abs(to-from)!==1||target.locked||unloaded(target))return;
  const items=transferableSelection(book,source,selected);
  if(!items.length||items.length!==expected.length||items.some((o,i)=>o!==expected[i]))return;
  if(![target.width,target.height,grab.x,grab.y,drop.x,drop.y].every(Number.isFinite))return;
  const {left,top,right,bottom}=extent??selectionExtent(items);
  if(![left,top,right,bottom].every(Number.isFinite)||right-left>target.width||bottom-top>target.height)return;
  const ids=new Set(items.map(o=>o.id)),groups=new Set(items.flatMap(o=>o.group?[o.group]:[]));
  if(target.items.some(o=>ids.has(o.id)||o.group&&groups.has(o.group)))return;
  const dx=Math.max(-left,Math.min(target.width-right,drop.x-grab.x));
  const dy=Math.max(-top,Math.min(target.height-bottom,drop.y-grab.y));
  const moved=items.map(o=>({...o,x:o.x+dx,y:o.y+dy}));
  return {sourceItems:source.items.filter(o=>!ids.has(o.id)),targetItems:[...target.items,...moved],moved};
}
export const transferableBounds=selectionExtent;
