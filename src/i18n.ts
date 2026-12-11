import * as Obsidian from 'obsidian';

const en:Readonly<Record<string,string>>={
  '新建 Penbook':'New Penbook',
  '无法创建手写笔记本，请检查资料库文件夹和存储空间。':'Could not create the notebook. Check the vault folder and available storage.',
};
export function t(zh:string,...values:readonly (string|number)[]):string{
  // The real host API is available since 1.8.7. Host-free fixtures may omit it.
  const language:unknown=Reflect.get(Obsidian,'getLanguage');
  const locale=typeof language==='function'?(language as ()=>string)():'zh';
  const text=/^zh(?:[-_]|$)/i.test(locale)?zh:en[zh]??zh;
  return text.replace(/\{(\d+)\}/g,(token:string,index:string)=>String(values[Number(index)]??token));
}
