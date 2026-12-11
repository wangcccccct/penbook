import type {Item, Point} from './model';

type XY=[number,number];
type Handle={
  shape:Item;
  pointer:XY;
  active:number;
  center:XY;
  angle:number;
  handles:XY[];
  kind:'vertices'|'bounds';
  uniform:boolean;
};
const plus=(a:XY,b:XY):XY=>[a[0]+b[0],a[1]+b[1]];
const minus=(a:XY,b:XY):XY=>[a[0]-b[0],a[1]-b[1]];
const rotate=(p:XY,t:number):XY=>[p[0]*Math.cos(t)-p[1]*Math.sin(t),p[0]*Math.sin(t)+p[1]*Math.cos(t)];
const norm=(a:XY)=>Math.hypot(...a);
const localPoints=(shape:Item):XY[]=>shape.points?.map(([x,y])=>[x-shape.w/2,y-shape.h/2])??[];

export function startHeldShape(shape:Item,point:Point):Handle|undefined{
  if(shape.kind!=='shape')return;
  const center:XY=[shape.x+shape.w/2,shape.y+shape.h/2],angle=shape.rotation*Math.PI/180;
  const pointer=rotate(minus([point[0],point[1]],center),-angle);
  const equal=Math.abs(shape.w-shape.h)<1e-5;
  let handles:XY[],kind:Handle['kind'];
  if(shape.shape==='line'||shape.shape==='triangle'){
    handles=localPoints(shape);kind='vertices';
    if(handles.length!==(shape.shape==='line'?2:3))return;
  }else if(shape.shape==='ellipse'||shape.shape==='rectangle'){
    const x=shape.w/2,y=shape.h/2;
    handles=shape.shape==='ellipse'?[[0,-y],[x,0],[0,y],[-x,0]]:[[-x,-y],[x,-y],[x,y],[-x,y],[0,-y],[x,0],[0,y],[-x,0]];
    kind='bounds';
  }else return;
  const active=handles.reduce((best,handle,i)=>norm(minus(handle,pointer))<norm(minus(handles[best],pointer))?i:best,0);
  return {shape,pointer,center,angle,handles,kind,active,uniform:equal};
}

export function moveHeldShape(handle:Handle,point:Point):{shape:Item; marker:XY}|undefined{
  const {shape,pointer,handles,active,center,angle}=handle;
  const world=(local:XY)=>plus(center,rotate(local,angle));
  const delta=minus(rotate(minus([point[0],point[1]],center),-angle),pointer);
  const original=handles[active];
  if(norm(delta)<1e-6)return {shape,marker:world(original)};
  const aim=plus(original,delta);
  let left:number,top:number,w:number,h:number,newLocal:XY[],marker:XY;
  if(handle.kind==='vertices'){
    newLocal=handles.map((p,i)=>i===active?aim:p);
    if(newLocal.length===2&&norm(minus(newLocal[0],newLocal[1]))<3)return;
    if(newLocal.length===3){
      const others=newLocal.filter((_,i)=>i!==active),d=minus(others[1],others[0]),a=minus(aim,others[0]),before=minus(original,others[0]);
      const cross=(p:XY)=>d[0]*p[1]-d[1]*p[0];
      if(Math.sign(cross(a))!==Math.sign(cross(before))||Math.abs(cross(a))<3*norm(d))return;
    }
    left=Math.min(...newLocal.map(p=>p[0]));top=Math.min(...newLocal.map(p=>p[1]));
    w=Math.max(1,Math.max(...newLocal.map(p=>p[0]))-left);h=Math.max(1,Math.max(...newLocal.map(p=>p[1]))-top);
    marker=aim;
  }else{
    const sx=Math.sign(original[0]),sy=Math.sign(original[1]);
    w=Math.max(4,shape.w+sx*delta[0]);h=Math.max(4,shape.h+sy*delta[1]);
    if(handle.uniform){const sum=Math.abs(sx)+Math.abs(sy);const scale=Math.max(4,shape.w+(sx*delta[0]+sy*delta[1])/sum);w=h=scale;}
    const newCenter:XY=[sx*(w-shape.w)/2,sy*(h-shape.h)/2];
    left=newCenter[0]-w/2;top=newCenter[1]-h/2;newLocal=[];
    marker=plus(newCenter,[sx*w/2,sy*h/2]);
  }
  const newCenter=world([left+w/2,top+h/2]);
  const points=handle.kind==='vertices'?newLocal.map(([x,y],i):Point=>[x-left,y-top,shape.points?.[i]?.[2]??.5]):shape.points;
  return {shape:{...shape,x:newCenter[0]-w/2,y:newCenter[1]-h/2,w,h,bw:w,bh:h,points},marker:world(marker)};
}
