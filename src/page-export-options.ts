import {t} from './i18n';
import {clone,type Page} from './model';
export type ExportMode='all'|'ink'|'background';
export interface PageChoice {id:string;title:string;locked?:boolean}
export const EXPORT_PAGE_CHUNK=24;

export function listPageChoices(pages:readonly Page[]):PageChoice[]{
  // Read only page metadata; .items is an I/O-performing getter in V2.
  return pages.map(p=>({id:p.id,title:p.title,locked:p.locked}));
}

export function choosePageIds(expression:string,pages:readonly PageChoice[]):Set<string>{
  if(expression.trim()==='')throw Error(t("请输入指定页码，例如 1,3-5。"));
  if(expression.length>100000)throw Error(t("页码输入过长，请用范围（例如 1-2000）。"));
  const spans:{start:number;end:number}[]=[];
  for(const part of expression.normalize('NFKC').split(',')){
    const m=part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if(!m)throw Error(t("页码格式不正确，请用逗号分隔，例如 1,3-5。"));
    const a=Number(m[1]),b=Number(m[2]??m[1]);
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<a||b>pages.length)throw Error(t("页码超出当前笔记本范围。"));
    spans.push({start:a,end:b});
  }
  const picked=new Set<string>();
  let last=0;
  for(const {start,end} of spans.sort((a,b)=>a.start-b.start)){
    for(let n=Math.max(start,last+1);n<=end;n++)picked.add(pages[n-1].id);
    last=Math.max(last,end);
  }
  return picked;
}

export function selectedPages<T extends {id:string}>(pages:readonly T[],ids:ReadonlySet<string>):T[]{
  if(!ids.size)throw Error(t("请至少选择一页。"));
  const result=pages.filter(p=>ids.has(p.id));
  if(result.length!==ids.size||new Set(result.map(p=>p.id)).size!==ids.size)throw Error(t("所选页面已变更，请重新选择。"));
  return result; // Existing notebook order, not selection order.
}

/** Do not invoke a V2 lazy items getter for background-only exports. */
export function exportPageSnapshots(pages:readonly Page[],mode:ExportMode):Page[]{
  return clone(mode==='background'?pages.map(page=>{
    const metadata={...Object.getOwnPropertyDescriptors(page)};
    Object.defineProperty(metadata,'items',{value:{enumerable:true,value:[]}});
    return Object.defineProperties({} as Page,metadata);
  }):pages) as Page[];
}
