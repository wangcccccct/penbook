import {LIVE_POINT_LIMIT,type LiveInkPoint,type LiveInkStroke} from './live-ink';
type Complete=(kind:'tap'|'hold'|'stroke',points:LiveInkStroke)=>void;
export const PEN_HOLD_TIME=470;
const TOLERANCE_SQUARED=6*6;
export const isScribblePen=(e:PointerEvent)=>e.pointerType==='pen'&&e.button===0&&(e.buttons&32)===0&&e.isPrimary!==false;
export function collectLivePoints(e:PointerEvent,points:LiveInkPoint[],map:(e:PointerEvent)=>LiveInkPoint):boolean{
 if(points.length>=LIVE_POINT_LIMIT)return false;
 const nested=typeof e.getCoalescedEvents==='function'?e.getCoalescedEvents():[];
 for(const ev of [...nested,e]){
  if(ev.pointerId!==e.pointerId)continue;
  const p=map(ev),prev=points.at(-1);
  if(!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
  if(prev&&p.t!==undefined&&prev.t!==undefined&&p.t<prev.t||prev&&Math.hypot(p.x-prev.x,p.y-prev.y)<.25)continue;
  if(points.length>=LIVE_POINT_LIMIT)return false;
  points.push(p);
 }
 return true;
}
export function captureScribblePen(e:PointerEvent,host:HTMLElement,changed:(points:LiveInkStroke)=>void,complete:Complete,cancelled:()=>void):()=>void{
 const doc=host.ownerDocument,win=doc.defaultView;
 if(!win){cancelled();return()=>{};}
 const original={x:e.clientX,y:e.clientY,t:e.timeStamp},points:LiveInkPoint[]=[original];
 const ctl=new AbortController(),signal=ctl.signal;
 let moved=false,done=false;
 let timer:number|undefined;
 const stop=()=>{
  if(done)return false;
  done=true;if(timer!==undefined)win.clearTimeout(timer);ctl.abort();
  try{if(host.hasPointerCapture?.(e.pointerId))host.releasePointerCapture(e.pointerId);}catch{/* Host may replace the sheet. */}
  return true;
 };
 const finish=(kind:'tap'|'hold'|'stroke')=>{if(stop())complete(kind,points.slice());};
 const cancel=()=>{if(stop())cancelled();};
 const receive=(ev:PointerEvent)=>{
  if(!collectLivePoints(ev,points,q=>({x:q.clientX,y:q.clientY,t:q.timeStamp}))){cancel();return false;}
  if(!moved&&points.some(p=>(p.x-original.x)**2+(p.y-original.y)**2>TOLERANCE_SQUARED)){
   moved=true;if(timer!==undefined)win.clearTimeout(timer);timer=undefined;
  }
  if(moved)changed(points);
  return true;
 };
 doc.addEventListener('pointermove',ev=>{if(ev.pointerId===e.pointerId){ev.preventDefault();receive(ev);}}, {capture:true,signal});
 doc.addEventListener('pointerup',ev=>{if(ev.pointerId===e.pointerId){ev.preventDefault();if(receive(ev))finish(moved?'stroke':'tap');}},{capture:true,signal});
 doc.addEventListener('pointercancel',ev=>{if(ev.pointerId===e.pointerId)cancel();},{capture:true,signal});
 host.addEventListener('lostpointercapture',ev=>{if(ev.pointerId===e.pointerId)cancel();},{signal});
 doc.addEventListener('pointerdown',ev=>{if(ev.pointerId!==e.pointerId)cancel();},{capture:true,signal});
 doc.addEventListener('scroll',cancel,{capture:true,signal,passive:true});
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)cancel();},{signal});
 win.addEventListener('blur',cancel,{signal});win.addEventListener('resize',cancel,{signal});
 doc.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.preventDefault();cancel();}},{signal});
 timer=win.setTimeout(()=>{if(moved||doc.hidden||!host.isConnected)cancel();else finish('hold');},PEN_HOLD_TIME);
 try{host.setPointerCapture(e.pointerId);}catch{/* Some WebViews do not expose capture. Document listeners still work. */}
 return cancel;
}
