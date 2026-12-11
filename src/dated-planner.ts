import {t} from './i18n';
import {newBook,newPage,type Notebook,type Page} from './model';

/** Whole dates, independent of machine time zone. No browser Temporal requirement. */
const dayMs=86400000,MIN=1900,MAX=2200;
const days=[0,31,28,31,30,31,30,31,31,30,31,30,31];
export const PLANNER_PAGE_LIMIT=160;
export type PlannerLocale='zh-CN'|'zh-TW'|'en-US';
export type PlannerWeekStart=0|1;
export type PlannerOptions={title:string;startMonth:string;endMonth:string;weekStart:PlannerWeekStart;includeWeeks:boolean;locale:PlannerLocale};
export type DatedPlannerPage={kind:'month'|'week';startDay:number;fromDay:number;lastDay:number;weekStart:PlannerWeekStart;locale:PlannerLocale};
type Month={y:number;m:number;index:number;first:number;end:number};
type Layout={padding:number;navY:number;navH:number;navW:number;gridX:number;gridY:number;gridW:number;rowH:number;noteW:number;weekW:number;weekTop:number;weekRow:number};
type Link=NonNullable<Page['pdfLinks']>[number];
const civil=(y:number,m:number,d:number)=>Math.round(Date.UTC(y,m-1,d)/dayMs);
const date=(d:number)=>new Date(d*dayMs);
export const isPlannerLeapYear=(year:number)=>year%4===0&&(year%100!==0||year%400===0);
const modulo=(x:number,d:number)=>((x%d)+d)%d;
const weekDay=(epoch:number)=>modulo(epoch+4,7);
const weekOf=(day:number,w:PlannerWeekStart)=>day-modulo(weekDay(day)-w,7);
function parseMonth(v:string):Month{
 const a=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(v.trim());
 const y=Number(a?.[1]),m=Number(a?.[2]);
 if(!a||y<MIN||y>MAX)throw Error(t("请用 YYYY-MM 输入月份，年份限 {0}–{1}。",MIN,MAX));
 return {y,m,index:y*12+m-1,first:civil(y,m,1),end:civil(y,m,days[m]+(m===2&&isPlannerLeapYear(y)?1:0))};
}
function listMonths(opts:PlannerOptions){
 const first=parseMonth(opts.startMonth),last=parseMonth(opts.endMonth);
 if(first.index>last.index)throw Error(t("起始月份不能晚于结束月份。"));
 if(last.index-first.index+1>PLANNER_PAGE_LIMIT)throw Error(t("计划本最多 {0} 页，请缩短月份范围。",PLANNER_PAGE_LIMIT));
 const result:Month[]=[];
 for(let i=first.index;i<=last.index;i++){
  const y=Math.floor(i/12),m=i%12+1;
  result.push({y,m,index:i,first:civil(y,m,1),end:civil(y,m,days[m]+(m===2&&isPlannerLeapYear(y)?1:0))});
 }
 return result;
}
export function plannerOutline(opts:PlannerOptions){
 if(opts.weekStart!==0&&opts.weekStart!==1)throw Error(t("请选择星期日或星期一作为一周的开始。"));
 if(opts.locale!=='zh-CN'&&opts.locale!=='zh-TW'&&opts.locale!=='en-US')throw Error(t("不支持该日期语言。"));
 const months=listMonths(opts),first=months[0].first,last=months[months.length-1].end;
 const weeks:number[]=[];
 if(opts.includeWeeks){for(let i=weekOf(first,opts.weekStart);i<=last;i+=7){
  weeks.push(i);
  if(months.length+weeks.length>PLANNER_PAGE_LIMIT)throw Error(t("计划本最多 {0} 页，请缩短月份范围或关闭周计划。",PLANNER_PAGE_LIMIT));
 }}
 return {months,weeks,first,last,total:months.length+weeks.length};
}
const labels=new Map<string,Intl.DateTimeFormat>();
function fmt(locale:PlannerLocale,kind:'month'|'short'|'weekday',epoch:number){
 const key=locale+kind;
 let f=labels.get(key);
 if(!f){const format:Record<typeof kind,Intl.DateTimeFormatOptions>={month:{year:'numeric',month:'long'},short:{month:'numeric',day:'numeric'},weekday:{weekday:'short'}};
  f=new Intl.DateTimeFormat(locale,{...format[kind],timeZone:'UTC',calendar:'gregory'});labels.set(key,f);}
 return f.format(date(epoch));
}
function layout(w:number,h:number):Layout{
 const padding=w*.055,navW=(w-padding*2)*.215,gridX=w*.16,gridY=h*.22,gridW=w-padding-gridX;
 return {padding,navY:h*.115,navH:h*.055,navW,gridX,gridY,gridW,rowH:h*.117,weekW:w*.093,weekTop:h*.22,weekRow:h*.106,noteW:w*.23};
}
function monthNav(dst:Page|undefined,r:Layout,side:'left'|'right',p:Page):Link|undefined{
 if(!dst)return;
 return {x:side==='left'?r.padding:p.width-r.padding-r.navW,y:r.navY,w:r.navW,h:r.navH,page:dst.id,label:dst.title};
}
function add(p:Page,l:Link|undefined){if(l)(p.pdfLinks??=[]).push(l);}
function weekLabel(p:DatedPlannerPage){return `${fmt(p.locale,'short',Math.max(p.startDay,p.fromDay))} – ${fmt(p.locale,'short',Math.min(p.startDay+6,p.lastDay))}`;}
export function makePlanner(opts:PlannerOptions):Notebook{
 const title=opts.title.trim();if(!title||title.length>70)throw Error(t("请输入 1–70 个字符的计划本名称。"));
 const plan=plannerOutline(opts),book=newBook(title),byWeek=new Map<number,Page>();
 book.language=opts.locale==='en-US'?'English':opts.locale==='zh-TW'?'繁體中文':'简体中文';
 const descriptor=(kind:DatedPlannerPage['kind'],startDay:number):DatedPlannerPage=>({kind,startDay,fromDay:plan.first,lastDay:plan.last,locale:opts.locale,weekStart:opts.weekStart});
 const months=plan.months.map(({first})=>{
  const p=newPage('planner');p.datedPlanner=descriptor('month',first);p.title=p.outline=fmt(opts.locale,'month',first);return p;
 });
 for(const start of plan.weeks){
  const p=newPage('ruled');p.datedPlanner=descriptor('week',start);
  p.title=p.outline=`${opts.locale==='en-US'?'Week':'周计划'} · ${weekLabel(p.datedPlanner)}`;
  byWeek.set(start,p);
 }
 const pages:Page[]=[],listed=new Set<number>();
 for(let i=0;i<months.length;i++){
  const p=months[i],source=plan.months[i],r=layout(p.width,p.height),w=weekOf(source.first,opts.weekStart);
  add(p,monthNav(months[i-1],r,'left',p));add(p,monthNav(months[i+1],r,'right',p));
  pages.push(p);
  for(let j=0;j<6;j++){
   const start=w+j*7;if(start>source.end)break;
   const page=byWeek.get(start);if(!page)continue;
   add(p,{x:r.padding,y:r.gridY+j*r.rowH+r.rowH*.20,w:r.weekW,h:r.rowH*.44,page:page.id,label:opts.locale==='en-US'?'Week '+(j+1):'周 '+(j+1)});
   if(!listed.has(start)){pages.push(page);listed.add(start);}
  }
 }
 for(const [start,p] of byWeek){
  const r=layout(p.width,p.height),linked=plan.months.flatMap(({first,end},i)=>start<=end&&start+6>=first?[months[i]]:[]);
  add(p,monthNav(linked[0],r,'left',p));add(p,monthNav(linked[1],r,'right',p));
 }
 book.pages=pages;return book;
}
function validDescriptor(v:unknown):v is DatedPlannerPage{
 if(!v||typeof v!=='object')return false;
 const o=v as Partial<DatedPlannerPage>;
 return (o.kind==='month'||o.kind==='week')&&(o.weekStart===0||o.weekStart===1)&&(o.locale==='zh-CN'||o.locale==='zh-TW'||o.locale==='en-US')&&
 [o.startDay,o.fromDay,o.lastDay].every(n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=civil(MIN,1,1)-6&&n<=civil(MAX,12,31));
}
export function isDatedPlanner(p:Pick<Page,'datedPlanner'>):boolean{return validDescriptor(p.datedPlanner);}
export function datedPlannerLinks(p:Pick<Page,'pdfLinks'>){
 return (p.pdfLinks??[]).slice(0,8).filter(l=>typeof l.page==='string'&&!!l.page&&typeof l.label==='string'&&!!l.label
  &&[l.x,l.y,l.w,l.h].every(Number.isFinite)&&l.w>0&&l.h>0);
}
export function datedPlannerBackgroundKey(p:Pick<Page,'datedPlanner'|'pdfLinks'>){
 const v=p.datedPlanner;if(!validDescriptor(v))return undefined;
 return [v.kind,v.startDay,v.fromDay,v.lastDay,v.weekStart,v.locale,datedPlannerLinks(p).map(l=>[l.x,l.y,l.w,l.h,l.page,l.label])];
}
export function drawDatedPlanner(ctx:CanvasRenderingContext2D,p:Page):boolean{
 const descriptor=p.datedPlanner;if(!validDescriptor(descriptor))return false;
 const degrees=modulo(p.backgroundRotation??0,360);
 const w=degrees%180?p.height:p.width,h=degrees%180?p.width:p.height,r=layout(w,h);
 const ink=/^#(?:[0-4][0-9a-f]){3}$/i.test(p.color)?'#e2e8f0':'#273a51';
 ctx.save();
 ctx.translate(p.width/2,p.height/2);ctx.rotate(degrees*Math.PI/180);ctx.translate(-w/2,-h/2);
 ctx.fillStyle=ink;ctx.strokeStyle='#8097b2bb';ctx.lineWidth=Math.max(.5,w*.0012);
 ctx.font=`600 ${Math.max(12,w*.038)}px sans-serif`;
 ctx.textAlign='left';ctx.textBaseline='middle';
 const title=descriptor.kind==='month'?fmt(descriptor.locale,'month',descriptor.startDay)
  :`${descriptor.locale==='en-US'?'Weekly planner':'周计划'} · ${weekLabel(descriptor)}`;
 ctx.fillText(title,r.padding,h*.074,w-r.padding*2);
 ctx.font=`500 ${Math.max(8,w*.023)}px sans-serif`;
 if(descriptor.kind==='month'){
  const start=weekOf(descriptor.startDay,descriptor.weekStart),month=date(descriptor.startDay).getUTCMonth();
  const cw=r.gridW/7;ctx.beginPath();
  for(let i=0;i<=7;i++){const x=r.gridX+i*cw;ctx.moveTo(x,r.gridY);ctx.lineTo(x,r.gridY+r.rowH*6);}
  for(let i=0;i<=6;i++){const y=r.gridY+i*r.rowH;ctx.moveTo(r.gridX,y);ctx.lineTo(r.gridX+r.gridW,y);}
  ctx.stroke();
  for(let i=0;i<7;i++)ctx.fillText(fmt(descriptor.locale,'weekday',start+i),r.gridX+i*cw+cw*.13,r.gridY-h*.022,cw*.76);
  for(let i=0;i<42;i++){
   const d=date(start+i);if(d.getUTCMonth()!==month)continue;
   ctx.fillText(String(d.getUTCDate()),r.gridX+(i%7)*cw+cw*.13,r.gridY+Math.floor(i/7)*r.rowH+r.rowH*.16,cw*.70);
  }
 }else{
  const width=w-r.padding*2;ctx.beginPath();
  for(let i=0;i<=7;i++){const y=r.weekTop+i*r.weekRow;ctx.moveTo(r.padding,y);ctx.lineTo(r.padding+width,y);}
  for(const x of [r.padding,r.padding+r.noteW,r.padding+width]){ctx.moveTo(x,r.weekTop);ctx.lineTo(x,r.weekTop+7*r.weekRow);}
  ctx.stroke();
  for(let i=0;i<7;i++){
   const d=descriptor.startDay+i,label=d>=descriptor.fromDay&&d<=descriptor.lastDay
    ?`${fmt(descriptor.locale,'weekday',d)} · ${fmt(descriptor.locale,'short',d)}`:'—';
   ctx.fillText(label,r.padding+r.noteW*.10,r.weekTop+i*r.weekRow+r.weekRow*.30,r.noteW*.80);
  }
 }
 ctx.restore();
 // Navigation labels use the exact stored hit rectangle, including after rotation.
 ctx.save();
 for(const link of datedPlannerLinks(p)){if(!link.label)continue;
  ctx.fillStyle='#3784cb22';ctx.fillRect(link.x,link.y,link.w,link.h);
  ctx.fillStyle=ink;ctx.textBaseline='middle';ctx.textAlign='center';ctx.font=`500 ${Math.max(7,Math.min(p.width*.018,link.h*.48,link.w*.23))}px sans-serif`;
  ctx.fillText(link.label,link.x+link.w/2,link.y+link.h/2,link.w*.92);
 }
 ctx.restore();
 return true;
}
