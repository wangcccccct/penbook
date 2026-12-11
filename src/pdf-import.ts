import {orderedPdfLineReader} from './pdf-line-source';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { Item, Page, Notebook, clone, item, newPage, parseBook, newBook, stroke, uid, nativeTextStyle } from './model';
import { nativePreview, bindNative } from './pdf-native-preview';
import { object, pdfAnnotation, viewportPoint, type PdfAnnotation } from './pdf-data';

export const ANNOTATION_ATTACHMENT='Penbook-annotations.json';
export interface AnnotationArchive {format:'penbook-annotations';version:1;resources:Notebook['resources'];pages:{width:number;height:number;annotations:{id:string;rect:number[];contents:string;native?:Record<string,unknown>;item:Item}[]}[];}
function sameNative(expected:unknown,actual:unknown):boolean{
  if(typeof expected==='number')return typeof actual==='number'&&Math.abs(expected-actual)<.01;
  if(Array.isArray(expected)){const values=ArrayBuffer.isView(actual)?Array.from(actual as unknown as ArrayLike<number>):actual;return Array.isArray(values)&&expected.length===values.length&&expected.every((value,i)=>sameNative(value,values[i]));}
  return expected===actual;
}
function matchesNative(saved:Record<string,unknown>|undefined,a:PdfAnnotation){
  if(!saved)return false;
  const values:Record<string,unknown>={...a,color:a.color?Array.from(a.color):null,width:a.borderStyle?.width,fontSize:a.defaultAppearanceData?.fontSize,url:linkUrl(a)};
  return Object.entries(saved).every(([key,value])=>key==='lineCoordinates'&&a.subtype==='Line'||sameNative(value,values[key]));
}
const linkUrl=(a:PdfAnnotation):string|undefined=>a.url??(typeof a.unsafeUrl==='string'&&a.unsafeUrl.startsWith('obsidian://')?a.unsafeUrl:undefined);
const color=(value:ArrayLike<number>|null|undefined,fallback='#000000')=>value?.length===3?'#'+Array.from(value).map(n=>Math.round(n).toString(16).padStart(2,'0')).join(''):fallback;
export async function destinationPage(pdf:PDFDocumentProxy,dest:unknown):Promise<number|undefined>{
  const value:unknown=typeof dest==='string'?await pdf.getDestination(dest):dest;
  if(!Array.isArray(value)||!value.length)return;
  const first:unknown=value[0];
  if(typeof first==='number')return first;
  const {num,gen}=object(first);
  if(typeof num!=='number'||typeof gen!=='number')return;
  try{return await pdf.getPageIndex({num,gen});}catch{return;}
}
export function annotationItems(annotation:PdfAnnotation,p:PDFPageProxy):Item[]{
  const vp=p.getViewport({scale:1}),rect=annotation.rect;if(!rect?.every(Number.isFinite))return [];
  const [ax,ay]=viewportPoint(vp,rect[0],rect[1]),[bx,by]=viewportPoint(vp,rect[2],rect[3]),x=Math.min(ax,bx),y=Math.min(ay,by),w=Math.max(1,Math.abs(bx-ax)),h=Math.max(1,Math.abs(by-ay));
  const ink=color(annotation.color),contents=annotation.contents??'',lineWidth=Math.max(.2,annotation.borderStyle?.width??1);
  const points=(values:ArrayLike<number>)=>{const result:[number,number,number][]=[];for(let i=0;i+1<values.length;i+=2){const pt=viewportPoint(vp,values[i],values[i+1]);result.push([pt[0],pt[1],.5]);}return result;};
  let result:Item[]=[];
  if(annotation.annotationType===3)result=[{...item('text',x,y,w,h,color(annotation.defaultAppearanceData?.fontColor)),text:contents,fontSize:annotation.defaultAppearanceData?.fontSize??16}];
  else if(annotation.annotationType===15){for(const list of annotation.inkLists??[]){const pts=points(list);if(pts.length)result.push(stroke(pts,ink,lineWidth,'ballpoint'));}}
  else if(annotation.annotationType===9){
    const quads=annotation.quadPoints??[rect[0],rect[3],rect[2],rect[3],rect[0],rect[1],rect[2],rect[1]];
    for(let i=0;i<quads.length;i+=8){const pts=points(quads.slice(i,i+8));if(pts.length!==4)continue;const middle=(a:number,b:number):[number,number,number]=>[(pts[a][0]+pts[b][0])/2,(pts[a][1]+pts[b][1])/2,.5];
      const a=middle(0,2),b=middle(1,3),size=Math.max(1,Math.hypot(pts[0][0]-pts[2][0],pts[0][1]-pts[2][1]));
      const o=stroke([a,b],ink,size,'highlighter');o.pdfMarkup={subtype:annotation.subtype,quadPoints:pts.map(v=>[v[0]-o.x,v[1]-o.y,v[2]])};o.frozenInk=[[pts[0],pts[1],pts[3],pts[2]].map(v=>[v[0]-o.x,v[1]-o.y])];result.push(o);
    }
  }
  return result.map(o=>({...o,pdfAnnotationId:annotation.id,pdfMarkup:{...o.pdfMarkup,subtype:annotation.subtype,contents,author:annotation.title,subject:annotation.subject,lineEndings:annotation.lineEndings},opacity:annotation.opacity??1}));
}
export async function importPdfPages(pdf:PDFDocumentProxy,key:string,name:string,book:Notebook):Promise<Page[]>{
  const pages:Page[]=[],pending:{page:Page;link:NonNullable<Page['pdfLinks']>[number];dest:unknown}[]=[];
  let archive:AnnotationArchive|undefined;
  const attachment=(await pdf.getAttachments())?.get(ANNOTATION_ATTACHMENT);
  if(attachment){try{const content=attachment.content??await pdf.getAttachmentContent(ANNOTATION_ATTACHMENT);if(content){const value:unknown=JSON.parse(new TextDecoder().decode(content)),entry=object(value);if(entry.format==='penbook-annotations'&&entry.version===1&&Array.isArray(entry.pages))archive=entry as unknown as AnnotationArchive;}}catch{/* Native PDF annotations remain available. */}}
  const order=orderedPdfLineReader(book.resources[key]);
  const resourceMap=new Map<string,string>();
  if(archive)for(const [id,r]of Object.entries(archive.resources??{})){if(r.type!=='image'||typeof r.data!=='string')continue;const dest=uid();resourceMap.set(id,dest);book.resources[dest]=r;}
  for(let i=0;i<pdf.numPages;i++){
    const source=await pdf.getPage(i+1);
    try{
      const vp=source.getViewport({scale:1}),p=newPage('blank');p.width=vp.width;p.height=vp.height;p.title=`${name.replace(/\.pdf$/i,'')} · ${i+1}`;p.background={resource:key,page:i};p.pdfLinks=[];p.pdfAnnotationIds=[];
      const text=await source.getTextContent();p.pdfText=text.items.flatMap(t=>'str'in t?[t.str]:[]).join(' ');
      const raw:unknown[]=await source.getAnnotations();
      for(const value of raw){const a=pdfAnnotation(value);if(!a)continue;
        if(a.annotationFlags&35)continue;
        if(a.subtype==='Popup')continue;
        let original=archive?.pages[i]?.annotations?.find(v=>v.id===a.id&&v.contents===(a.contents??'')&&v.rect.every((v,j)=>Math.abs(v-a.rect[j])<.01)&&matchesNative(v.native,a));
        if(original&&a.subtype==='Line'){
          const expected=original.native?.lineCoordinates;
          const actual=Array.isArray(expected)&&expected.length===4&&expected.every(Number.isFinite)
            ?await order(i,a.id):undefined;
          // Native order and diagonal must match exactly. Normalized PDF.js bounds
          // alone would silently discard edits to either, even with the same /M.
          if(!actual||!Array.isArray(expected)||!actual.every((v,j)=>v===expected[j]))original=undefined;
        }
        if(a.annotationType===2){
          const [x1,y1]=viewportPoint(vp,a.rect[0],a.rect[1]),[x2,y2]=viewportPoint(vp,a.rect[2],a.rect[3]),link={x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.abs(x2-x1),h:Math.abs(y2-y1),url:linkUrl(a)}as NonNullable<Page['pdfLinks']>[number];
          if(!original){if(a.dest)pending.push({page:p,link,dest:a.dest});if(link.url||a.dest)p.pdfLinks.push(link);continue;}
        }
        let items=annotationItems(a,source);
        if(original){try{const wrapped=newBook();wrapped.pages[0].items=[clone(original.item)];items=parseBook(JSON.stringify(wrapped)).pages[0].items;const o=items[0],saved=archive!.pages[i];delete o.connector;o.id=uid();o.x*=vp.width/saved.width;o.y*=vp.height/saved.height;o.w*=vp.width/saved.width;o.h*=vp.height/saved.height;if(o.resource)o.resource=resourceMap.get(o.resource);o.pdfAnnotationId=a.id;}catch{/* Fall back to standard annotation geometry. */}}
        if(!original&&a.subtype==='FreeText'&&items.length){const preview=await nativePreview(a,source,key,book),o=items[0];o.resource=preview.resource;bindNative(o,a,source,key);o.pdfNative!.baselineStyle=nativeTextStyle(o);}
        if(!items.length)items=[await nativePreview(a,source,key,book)];
        if(items.length){p.items.push(...items);p.pdfAnnotationIds.push(a.id);}
      }
      pages.push(p);
    }finally{source.cleanup();}
    if(i%10===0&&typeof window!=='undefined')await new Promise<void>(r=>window.setTimeout(r,0));
  }
  for(const {link,dest}of pending){const index=await destinationPage(pdf,dest);if(index!==undefined)link.page=pages[index]?.id;}
  const visit=async(nodes:unknown[],level=0)=>{for(const value of nodes){const node=object(value),title=typeof node.title==='string'?node.title:undefined,index=await destinationPage(pdf,node.dest),p=index===undefined?undefined:pages[index];if(p&&title!==undefined){p.bookmark=true;(p.pdfBookmarks??=[]).push({title,level});p.outline??=title;}if(Array.isArray(node.items))await visit(node.items,level+1);}};
  await visit(await pdf.getOutline()??[]);await pdf.cleanup();return pages;
}
