import {ownerElement} from './owner-element';
import type { Item, Notebook } from './model';
import {nativeTextStyle,uid} from './model';
import type { Renderer } from './render';
import {itemSvg} from './svg-export';

export const SVG_NS='http://www.w3.org/2000/svg';
export function pageSvg(width:number,height:number,cls:string){
  const el=createSvg('svg');
  el.setAttribute('viewBox',`0 0 ${width} ${height}`);el.setAttribute('preserveAspectRatio','none');
  el.setAttribute('aria-hidden','true');el.classList.add(cls);
  return el;
}
const allowedTags=new Set(['svg','g','defs','clipPath','path','rect','ellipse','text','tspan','image']);
const allowedAttrs=new Set(['id','class','transform','width','height','x','y','rx','ry','cx','cy','dy','d','viewBox','preserveAspectRatio','overflow','fill','fill-rule','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-linecap','stroke-linejoin','stroke-miterlimit','stroke-dasharray','stroke-dashoffset','opacity','clip-rule','clip-path','href','style','font-family','font-size','font-weight','font-style','dominant-baseline','text-anchor','data-pb-glyph']);
export function parseVectorMarkup(markup:string):SVGSVGElement|null{
  const node=new DOMParser().parseFromString(`<svg xmlns="${SVG_NS}">${markup}</svg>`,'image/svg+xml').documentElement;
  if(node.namespaceURI!==SVG_NS||node.localName!=='svg')return null;
  // Notebook inputs can be shared JSON. Import only this renderer's SVG vocabulary,
  // never active SVG, injected properties, or external images/paints.
  for(const el of node.querySelectorAll('*')){
    if(el.namespaceURI!==SVG_NS||!allowedTags.has(el.localName))return null;
    for(const attr of el.attributes){
      const {name,value}=attr;
      if(attr.namespaceURI||!allowedAttrs.has(name))return null;
      if(name==='href'&&(el.localName!=='image'||!rasterSrc(value)))return null;
      if(name==='clip-path'&&!/^url\(#[a-z][a-z0-9-]*\)$/i.test(value))return null;
      if(name==='style'&&value!=='mix-blend-mode:multiply')return null;
      if((name==='fill'||name==='stroke')&&value!=='none'&&!CSS.supports('color',value))return null;
    }
  }
  return node as unknown as SVGSVGElement;
}

const measuring=new WeakMap<Document,CanvasRenderingContext2D>();
function measuringContext(doc:Document){
  let ctx=measuring.get(doc);
  if(!ctx){const c=ownerElement(doc,'canvas');c.width=c.height=1;ctx=c.getContext('2d')!;measuring.set(doc,ctx);}
  return ctx;
}
const rasterSrc=(url:string)=>/^data:image\/(?:png|jpe?g|gif|webp|bmp|avif|x-icon);base64,/i.test(url);
const numeric=(v:number)=>Number.isFinite(v)&&Math.abs(v)<=1e9;
interface NodeRecord{key:string;item:Item;img?:string;node:Element;geometry:unknown[]}
const keyOf=(o:Item)=>JSON.stringify([o.kind,o.x,o.y,o.w,o.h,o.bw,o.bh,o.rotation,o.opacity,o.color,o.backgroundColor,o.stickyShape,o.width,o.pen,o.pencilTexture,o.ink,o.strokeStyle,o.shape,o.fill,o.fillColor,o.shapeMirror,o.text,o.shapeLabel,o.font,o.fontSize,o.bold,o.italic,o.align,o.lineHeight,o.rows,o.columns,o.revealed,o.crop,o.pdfMarkup?.subtype,o.pdfNative?.baselineStyle]);
/** Persistent vector nodes in model order. The pointer/gesture Canvas remains separate. */
export class VectorInk{
  private records=new Map<string,NodeRecord>();
  private svgKey='i'+uid();
  private serial=0;
  constructor(readonly el:SVGSVGElement){}
  clear(){this.records.clear();this.el.replaceChildren();}
  textSource(o:Item):SVGTextElement|null{
    const r=this.records.get(o.id);
    if(!r||r.item!==o||r.key!==keyOf(o)||!r.node.isConnected)return null;
    return r.node.querySelector('text');
  }

  paint(items:Item[],images:(HTMLImageElement|undefined)[],book:Notebook,renderer:Renderer){
    const indexed=new Map<string,NodeRecord>(),nodes:Element[]=[];
    if(items.length>9500)return false;
    for(const [i,o] of items.entries()){
      if(![o.x,o.y,o.w,o.h,o.bw,o.bh,o.rotation,o.opacity,o.width??2].every(numeric)||o.bw<=0||o.bh<=0||indexed.has(o.id))return false;
      if(!CSS.supports('color',o.color)||o.backgroundColor&&!CSS.supports('color',o.backgroundColor))return false;
      const needsImage=o.kind==='image'||!!o.pdfNative?.baselineStyle&&o.pdfNative.baselineStyle===nativeTextStyle(o);
      const img=needsImage?images[i]?.src:undefined;
      if(needsImage&&(!img||!rasterSrc(img)))return false;
      const key=keyOf(o),old=this.records.get(o.id),geometry=[o.points,o.frozenInk,o.eraseMasks,o.cells];
      let record=old;
      if(!old||old.item!==o||old.key!==key||old.img!==img||geometry.some((v,j)=>v!==old.geometry[j])){
        const markup=itemSvg(o,book,renderer,measuringContext(this.el.ownerDocument),this.svgKey+'-'+(++this.serial),img);
        const parsed=parseVectorMarkup(markup),child=parsed?.firstElementChild;
        if(!child)return false;
        record={key,item:o,img,geometry,node:this.el.ownerDocument.importNode(child,true)};
      }
      indexed.set(o.id,record!);nodes.push(record!.node);
    }
    let cursor=this.el.firstChild;
    for(const node of nodes){if(node===cursor){cursor=cursor.nextSibling;continue;}this.el.insertBefore(node,cursor);}
    while(cursor){const next=cursor.nextSibling;this.el.removeChild(cursor);cursor=next;}
    this.records=indexed;return true;
  }
}
