import type {Item,Page,Shape} from './model';
import {connectorPort,snapConnector} from './connectors';
import type {XY} from './shape-contour';

export type DiagramSide='left'|'right'|'up'|'down';
export type DiagramShape=Extract<Shape,'rectangle'|'rounded'|'ellipse'|'triangle'|'diamond'>;
export const DIAGRAM_SHAPES:readonly {type:DiagramShape;label:string}[]=[
  {type:'rectangle',label:'矩形'},{type:'rounded',label:'圆角矩形'},{type:'ellipse',label:'椭圆'},{type:'triangle',label:'三角形'},{type:'diamond',label:'菱形'},
];
export const DIAGRAM_SIDES:readonly {side:DiagramSide;label:string;vector:XY}[]=[
  {side:'left',label:'左侧',vector:[-1,0]},{side:'right',label:'右侧',vector:[1,0]},
  {side:'up',label:'上方',vector:[0,-1]},{side:'down',label:'下方',vector:[0,1]},
];
function bounds(o:Item){
  const a=o.rotation*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
  const x=o.x+o.w/2,y=o.y+o.h/2,w=(o.w*c+o.h*s)/2,h=(o.w*s+o.h*c)/2;
  return {l:x-w,r:x+w,t:y-h,b:y+h,x,y,w,h};
}
export function diagramPorts(o:Item){
  const f=bounds(o);if(![f.x,f.y,f.w,f.h].every(Number.isFinite)||f.w<=0||f.h<=0)return [];
  return DIAGRAM_SIDES.flatMap(({side,label,vector})=>{
    const [dx,dy]=vector,p:XY=[f.x+dx*f.w,f.y+dy*f.h];
    const hit=snapConnector([o],p,Math.max(f.w,f.h,1)*2);
    if(!hit)return [];
    return [{side,label,vector,point:hit.point,end:hit.end}];
  });
}
export function planQuickDiagram(page:Pick<Page,'width'|'height'|'items'|'locked'>,o:Item,side:DiagramSide,shape:DiagramShape){
  if(page.locked||!page.items.includes(o)||!DIAGRAM_SHAPES.some(s=>s.type===shape))return;
  const port=diagramPorts(o).find(p=>p.side===side);if(!port)return;
  const source=bounds(o),[dx,dy]=port.vector,w=Math.max(40,Math.min(180,o.w)),h=Math.max(32,Math.min(140,o.h)),base=56;
  const occupied=page.items.filter(o=>o.kind==='shape'&&o.shape!=='line'&&o.shape!=='arrow'&&o.shape!=='polyline').map(bounds);
  for(let i=0;i<18;i++){
    const gap=base+i*28,cx=port.point[0],cy=port.point[1];
    const x=dx?source.x+dx*(source.w+w/2+gap)-w/2:Math.min(page.width-w-8,Math.max(8,cx-w/2));
    const y=dy?source.y+dy*(source.h+h/2+gap)-h/2:Math.min(page.height-h-8,Math.max(8,cy-h/2));
    if(x<8||y<8||x+w>page.width-8||y+h>page.height-8)break;
    if(occupied.some(q=>q.l<x+w+10&&q.r>x-10&&q.t<y+h+10&&q.b>y-10))continue;
    // Probe using the exact renderer shape outline, rather than using its box as the target anchor.
    const draft:Item={id:'quick-diagram-preview',kind:'shape',shape,x,y,w,h,bw:w,bh:h,rotation:0,color:'#000000',opacity:1};
    const opposite=diagramPorts(draft).find(p=>p.vector[0]===-dx&&p.vector[1]===-dy);
    if(!opposite||!connectorPort(draft,opposite.end))return;
    return {x,y,w,h,port,to:opposite.end};
  }
}
