import {contains,type Item,type Point} from './model';
import {lassoBounds,polygonHits} from './selection-layout';

export type LassoMode='free'|'rectangle'|'polygon';
export const lassoKinds=[['ink','笔迹'],['highlighter','荧光笔'],['text','文字、便签、链接和表格'],['photo','照片与图像'],['shape','形状'],['tape','胶带']] as const;
type LassoKind=typeof lassoKinds[number][0];
export type LassoFilters=Record<LassoKind,boolean>;
export const defaultLassoFilters:LassoFilters={ink:true,highlighter:true,text:true,photo:true,shape:true,tape:true};

export function lassoModeOf(mode:unknown):LassoMode{return mode==='rectangle'||mode==='polygon'?mode:'free';}
export function lassoFiltersOf(value:unknown):LassoFilters {
  const saved=value&&typeof value==='object'?value as Partial<LassoFilters>:{};
  const result={...defaultLassoFilters};
  for(const [kind] of lassoKinds)if(typeof saved[kind]==='boolean')result[kind]=saved[kind];
  // The former combined Ink switch continues to mean the same thing.
  if(typeof saved.highlighter!=='boolean'&&typeof saved.ink==='boolean')result.highlighter=saved.ink;
  return result;
}

export function rectangularPath(a:Point,b:Point,closed=false):Point[]{
  const result:Point[]=[a,[b[0],a[1],b[2]],b,[a[0],b[1],a[2]]];
  if(closed)result.push(a);
  return result;
}

function lassoKind(o:Item):LassoKind {
  if(o.kind==='stroke'&&(o.pen==='highlighter'||o.pdfMarkup?.subtype==='Highlight')||o.kind==='shape'&&o.pen==='highlighter')return 'highlighter';
  switch(o.kind){
    case 'stroke':return 'ink';
    case 'text':case 'sticky':case 'link':case 'table':return 'text';
    case 'image':return 'photo';
    case 'shape':return 'shape';
    case 'tape':return 'tape';
  }
}
function filterUnits(items:Item[],filter:LassoFilters, skipLocked:boolean){
  const rejectedGroups=new Set<string>();
  const accepts=(o:Item)=>filter[lassoKind(o)]&&!(skipLocked&&o.locked);
  for(const o of items)if(o.group&&!accepts(o))rejectedGroups.add(o.group);
  return (o:Item)=>accepts(o)&&(!o.group||!rejectedGroups.has(o.group));
}

/** A group is one selection unit: eligibility must never leak from a visible
 * member into a category that the user explicitly excluded. */
export function lassoSelection(items:Item[],path:Point[],filter:LassoFilters,tapPad?:number):Set<string>{
  const eligible=filterUnits(items,filter,false);
  const result=new Set<string>(),groups=new Set<string>();
  const add=(o:Item)=>{result.add(o.id);if(o.group)groups.add(o.group);};
  if(tapPad!==undefined){
    const [x,y]=path[0];
    for(let i=items.length-1;i>=0;i--){const o=items[i];if(eligible(o)&&contains(o,x,y,tapPad)){add(o);break;}}
  }else{
    const bounds=lassoBounds(path);
    for(const o of items)if(eligible(o)&&polygonHits(o,path,bounds))add(o);
  }
  for(const o of items)if(o.group&&groups.has(o.group)&&eligible(o))result.add(o.id);
  return result;
}
export function lassoSelectAll(items:Item[],filter:LassoFilters){
  return new Set(items.filter(filterUnits(items,filter,true)).map(o=>o.id));
}
export function editableSelection(items:Item[],ids:ReadonlySet<string>){
  const lockedGroups=new Set(items.filter(o=>o.locked&&o.group).map(o=>o.group));
  return items.filter(o=>ids.has(o.id)&&!o.locked&&(!o.group||!lockedGroups.has(o.group)));
}
