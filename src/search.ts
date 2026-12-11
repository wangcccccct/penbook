import type { Notebook, Page } from './model';
import { itemSearchText, searchText } from './storage-v2/hooks';

export type PageHit={index:number;pageId:string;kind:'page'|'item'|'pdf'|'ocr'};
export type BookHit={kind:'book'}|PageHit;
export type PageSearchIndex={pageId:string;index:number;page:readonly string[];items:string;pdf:string;ocr:string};
export type BookSearchIndex={book:readonly string[];fileName:string;pages:PageSearchIndex[]};
export const normalizeQuery=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();

export function indexPage(p:Page,index:number):PageSearchIndex {
  return {pageId:p.id,index,page:[p.title,...(p.tags??[])].map(normalizeQuery),items:normalizeQuery(searchText(p)),pdf:normalizeQuery(p.pdfText??''),ocr:normalizeQuery(p.ocr??'')};
}

export function indexNotebook(book:Notebook,fileName=''):BookSearchIndex {
  return {book:[book.title,...(book.tags??[])].map(normalizeQuery),fileName:normalizeQuery(fileName),pages:book.pages.map(indexPage)};
}

// Query is normalized once per keystroke. Numeric matching remains available
// for page numbers, but cannot match the embedded page digits of every page.
export function matchPage(p:PageSearchIndex,query:string):PageHit|null {
  const kind=p.items.includes(query)?'item':
    p.page.some(s=>s.includes(query))||String(p.index+1)===query?'page':
    p.pdf.includes(query)?'pdf':p.ocr.includes(query)?'ocr':null;
  return kind && {kind,index:p.index,pageId:p.pageId};
}

export function *matchNotebook(index:BookSearchIndex,query:string,scope:'all'|'name'|'pages'='all'):Generator<BookHit> {
  if(scope!=='pages'&&(!query||index.book.some(s=>s.includes(query))||scope==='all'&&index.fileName.includes(query)))
    yield {kind:'book'};
  if(query&&scope!=='name')for(const p of index.pages){const hit=matchPage(p,query);if(hit)yield hit;}
}

// Call only after choosing a hit: reading items on an unopened V2 page loads
// that single entry. Metadata keeps a text summary and does not contain IDs.
export function findHitObject(p:Page,query:string){
  return query ? p.items.find(o=>normalizeQuery(itemSearchText(o)).includes(query)) : undefined;
}
