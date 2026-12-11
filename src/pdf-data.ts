/** Values from PDF.js whose upstream declarations are otherwise untyped. */
export function object(value:unknown):Record<string,unknown>{
  return value!==null&&typeof value==='object'?value as Record<string,unknown>:{};
}
const text=(value:unknown)=>typeof value==='string'?value:undefined;
const number=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:undefined;
function numbers(value:unknown):number[]|undefined{
  const list:unknown[]=Array.isArray(value)?value:ArrayBuffer.isView(value)&&!(value instanceof DataView)?Array.from(value as unknown as ArrayLike<unknown>):[];
  return list.length&&list.every(v=>number(v)!==undefined)?list as number[]:undefined;
}
const strings=(value:unknown):string[]|undefined=>Array.isArray(value)&&value.every(v=>typeof v==='string')?value:undefined;
export function pdfAnnotation(value:unknown){
  const raw=object(value),rect=numbers(raw.rect),id=text(raw.id);
  if(!rect||rect.length!==4||!id)return;
  const appearance=object(raw.defaultAppearanceData),border=object(raw.borderStyle);
  const title=text(object(raw.titleObj).str),contents=text(object(raw.contentsObj).str)??text(raw.contents);
  return {
    ...raw,id,rect,subtype:text(raw.subtype)??'Unknown',
    annotationFlags:number(raw.annotationFlags)??0,annotationType:number(raw.annotationType),
    color:numbers(raw.color),contents,title,subject:text(raw.subject),fieldName:text(raw.fieldName),
    borderStyle:{width:number(border.width)},defaultAppearanceData:{fontColor:numbers(appearance.fontColor),fontSize:number(appearance.fontSize)},
    url:text(raw.url),unsafeUrl:text(raw.unsafeUrl),dest:raw.dest,opacity:number(raw.opacity),
    inkLists:Array.isArray(raw.inkLists)?(raw.inkLists as unknown[]).flatMap(value=>{const p=numbers(value);return p?[p]:[]}):[],
    quadPoints:numbers(raw.quadPoints),lineEndings:strings(raw.lineEndings),
  };
}
export function viewportPoint(vp:{convertToViewportPoint:(x:number,y:number)=>unknown},x:number,y:number):[number,number]{
  const pair=numbers(vp.convertToViewportPoint(x,y));
  if(!pair||pair.length!==2)throw new Error('Invalid PDF viewport coordinate');
  return [pair[0],pair[1]];
}
export type PdfAnnotation=NonNullable<ReturnType<typeof pdfAnnotation>>;
