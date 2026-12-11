import english from './i18n-en';

const en:Readonly<Record<string,string>>=english;
let hostLanguage:()=>string=()=>'zh';
export function setLocaleSource(read:()=>string){hostLanguage=read;}
const chinese=()=>/^zh(?:[-_]|$)/i.test(hostLanguage());
export function t(zh:string,...values:readonly (string|number|undefined)[]):string{
  const text=!chinese()&&Object.hasOwn(en,zh)?en[zh]:zh;
  return text.replace(/\{(\d+)\}/g,(token:string,index:string)=>Number(index)<values.length?String(values[Number(index)]??''):token);
}
const resourceFailures=['资源校验失败：{0}','资源缺少 data：{0}'];
/** Localize errors from shared storage/geometry modules without changing their wire or relying on the native locale. */
export function errorText(error:unknown):string{
  const message=error instanceof Error?error.message:String(error);
  if(Object.hasOwn(en,message))return t(message);
  for(const rule of resourceFailures){
    const prefix=rule.slice(0,-3);
    if(message.startsWith(prefix)&&message.length>prefix.length)return t(rule,message.slice(prefix.length));
  }
  return message;
}
