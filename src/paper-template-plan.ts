import {t} from './i18n';
import {newBook,newPage,type Notebook,type Page} from './model';
/** Opt-in paper-only workflow; never copies artwork, hidden annotations or PDF bytes. */
export function paperOnlyTemplate(source:Page,title:string):Notebook{
  if(!title.trim())throw Error(t("请输入模板名称。"));
  const book=newBook(title.trim());
  const {width,height,paper,color,spacing}=source;
  const blank={...newPage(paper),width,height,color,spacing};
  book.pages=[blank];
  return book;
}
