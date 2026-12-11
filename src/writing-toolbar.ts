export const WRITING_TOOLS=[
  ['lasso','套索选择'],['pen','钢笔'],['eraser','橡皮擦'],['text','文本框'],['image','插入图片'],
  ['shape','形状'],['sticky','便签'],['laser','激光笔'],['tape','胶带'],['link','链接'],['table','表格'],
  ['hand','平移'],['reading','阅读模式'],
] as const;
export type WritingTool=typeof WRITING_TOOLS[number][0];
export type ToolbarPreferences={order:string[];hidden:string[]};
const defaultOrder=WRITING_TOOLS.map(([id])=>id);
export const requiredTool=(id:string)=>['lasso','pen','eraser','hand','reading'].includes(id);
const isKnown=(id:string):id is WritingTool=>defaultOrder.includes(id as WritingTool);
function ids(input:unknown):string[]{
  return Array.isArray(input)?[...new Set(input.filter((id:unknown):id is string=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(id)).slice(0,256))]:[];
}
export function normalizeToolbar(raw?:unknown):ToolbarPreferences{
  const value=raw&&typeof raw==='object'?raw as Partial<ToolbarPreferences>:{};
  const order=ids(value.order),present=new Set(order);
  return {order:[...order,...defaultOrder.filter(id=>!present.has(id))],hidden:ids(value.hidden).filter(id=>!requiredTool(id))};
}
export function toolbarLayout(prefs:ToolbarPreferences,active?:WritingTool):WritingTool[]{
  return prefs.order.filter(isKnown).filter(id=>id===active||!prefs.hidden.includes(id));
}
export function moveToolbarTool(prefs:ToolbarPreferences,id:WritingTool,delta:-1|1):ToolbarPreferences{
  const order=[...prefs.order],known=order.filter(isKnown),from=known.indexOf(id),other=known[from+delta];
  if(from>=0&&other){const a=order.indexOf(id),b=order.indexOf(other);[order[a],order[b]]=[order[b],order[a]];}
  return {...prefs,order};
}
export function resetToolbar(prefs:ToolbarPreferences):ToolbarPreferences{
  const order=[...defaultOrder];
  return {order:prefs.order.map(id=>isKnown(id)?order.shift()!:id),hidden:prefs.hidden.filter(id=>!isKnown(id))};
}
export function lockedTouchPan(touchCount:number,dx:number,dy:number):[number,number]{
  return touchCount===1||touchCount===2?[dx/touchCount,dy/touchCount]:[0,0];
}
