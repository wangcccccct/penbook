import {coveredByTape} from './ink-concealment';
import type {LiveInkPoint,LiveInkStroke} from './live-ink';
import {localPoint,type Item,type Page} from './model';
import {planPenbookTextGesture,type TextGesturePlan,type TextGestureTarget} from './penbook-text-gestures';
import {corners} from './selection-layout';
import {shapeFillStyle} from './shape-style';
import {editableScratchText,scribbleTextGeometry} from './text-scratch';

type Rect={left:number;top:number;width:number;height:number};
export type ScribbleTextHit={item:Item;target:TextGestureTarget;local:LiveInkStroke;distance:number};
export function scribbleFromScreen(p:LiveInkPoint,rect:Rect,page:Pick<Page,'width'|'height'>):[number,number]{
 return [(p.x-rect.left)*page.width/rect.width,(p.y-rect.top)*page.height/rect.height];
}
export function scribbleToScreen(x:number,y:number,rect:Rect,page:Pick<Page,'width'|'height'>,o?:Item){
 if(o){
  const a=o.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),dx=x*o.w/o.bw-o.w/2,dy=y*o.h/o.bh-o.h/2;
  x=o.x+o.w/2+dx*c-dy*s;y=o.y+o.h/2+dx*s+dy*c;
 }
 return {x:rect.left+x*rect.width/page.width,y:rect.top+y*rect.height/page.height};
}
function closeToPageBounds(item:Item,points:readonly [number,number][],margin:number){
 const box=corners(item),x=box.map(p=>p[0]),y=box.map(p=>p[1]);
 const px=points.map(p=>p[0]),py=points.map(p=>p[1]);
 return Math.min(...x)-margin<=Math.max(...px)&&Math.max(...x)+margin>=Math.min(...px)
   &&Math.min(...y)-margin<=Math.max(...py)&&Math.max(...y)+margin>=Math.min(...py);
}
type Cover={left:number;right:number;top:number;bottom:number};
function boundsOf(points:readonly {x:number;y:number}[]):Cover{
 return {left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),
  top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))};
}
function overlap(a:Cover,b:Cover){return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;}
function withProtectedBoxes(page:Page,item:Item,target:TextGestureTarget):TextGestureTarget|undefined{
 const p=corners(item),area=boundsOf(p.map(([x,y])=>({x,y})));
 const covers:Cover[]=[];
 for(const o of page.items.slice(page.items.indexOf(item)+1)){
  if(o.opacity<=0||o.resolved||!(o.kind==='tape'&&!o.revealed||o.kind==='image'||o.kind==='sticky'||o.kind==='table'||
   o.kind==='shape'&&shapeFillStyle(o).mode!=='none'))continue;
  const box=boundsOf(corners(o).map(([x,y])=>({x,y})));
  if(overlap(area,box)){covers.push(box);if(covers.length>32)return;}
 }
 if(!covers.length)return target;
 const noScale={left:0,top:0,width:page.width,height:page.height};
 const glyphs=target.glyphs.map(g=>{
  const x=[g.left,g.right],y=[g.top,g.bottom];
  const b=boundsOf(x.flatMap(i=>y.map(j=>scribbleToScreen(i,j,noScale,page,item))));
  return covers.some(c=>overlap(c,b))?{...g,protected:true}:g;
 });
 const protectedRanges=glyphs.filter(g=>g.protected).map(({from,to})=>({from,to}));
 if(protectedRanges.length===glyphs.length)return;
 return {...target,glyphs,protectedRanges,carets:target.carets.filter(p=>!protectedRanges.some(r=>p.pos>=r.from&&p.pos<=r.to))};
}
export function localScribbleTargets(doc:Document,page:Page,rect:Rect,points:LiveInkStroke,source:(o:Item)=>SVGTextElement|null|undefined):ScribbleTextHit[]{
 if(!points.length||!Number.isFinite(rect.width)||!Number.isFinite(rect.height)||rect.width<=0||rect.height<=0||page.locked)return [];
 const onPage=points.map(p=>scribbleFromScreen(p,rect,page)),margin=20*Math.max(page.width/rect.width,page.height/rect.height);
 const tests=page.items.filter(o=>editableScratchText(o)&&closeToPageBounds(o,onPage,margin)&&!coveredByTape(o,page.items));
 if(tests.length>6)return [];
 const hits:ScribbleTextHit[]=[];
 for(const item of tests){
  const vector=source(item);if(vector===null)continue;
  const layout=scribbleTextGeometry(doc,item,vector);if(!layout)continue;
  const target=withProtectedBoxes(page,item,layout);if(!target)continue;
  const local=onPage.map(p=>{const [x,y]=localPoint(item,p[0],p[1]);return {x,y};});
  let distance=Infinity;
  const step=Math.max(1,Math.floor(local.length/64));
  for(let i=0;i<local.length;i+=step){const p=local[i];for(const stop of target.carets)distance=Math.min(distance,Math.hypot(p.x-stop.x,p.y-stop.y));}
  if(distance<=Math.max(25,(item.fontSize??22)*1.5))hits.push({item,target,local,distance});
  else{
   const {min,max}=local.reduce((b,p)=>({min:{x:Math.min(b.min.x,p.x),y:Math.min(b.min.y,p.y)},max:{x:Math.max(b.max.x,p.x),y:Math.max(b.max.y,p.y)}}),{min:{x:Infinity,y:Infinity},max:{x:-Infinity,y:-Infinity}});
   // A true circle can contain text without crossing any glyph.
   if(target.glyphs.some(g=>!g.protected&&g.left>=min.x&&g.right<=max.x&&g.top>=min.y&&g.bottom<=max.y))hits.push({item,target,local,distance});
  }
 }
 return hits;
}
export function scribblePlan(role:string,hits:readonly ScribbleTextHit[]):{item:Item;plan:TextGesturePlan}|undefined{
 // Local inverse projection is per object. Don't choose one object if a different object could also be part of the gesture.
 if(hits.length!==1)return;
 const h=hits[0],plan=planPenbookTextGesture({role,strokes:[h.local],targets:[h.target]});
 return plan?{item:h.item,plan}:undefined;
}
export function nearestScribbleCaret(target:ScribbleTextHit){
 const p=target.local[0],sorted=[...target.target.carets].map(stop=>({stop,d:Math.hypot(p.x-stop.x,p.y-stop.y)})).sort((a,b)=>a.d-b.d);
 const best=sorted[0];if(!best||best.d>Math.max(12,best.stop.height*1.1)||sorted.some(v=>v.stop.pos!==best.stop.pos&&v.d-best.d<=1))return;
 return best.stop;
}
