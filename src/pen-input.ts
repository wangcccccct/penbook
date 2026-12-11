import type { Point } from './model';

export interface Sample { clientX:number; clientY:number; pressure?:number; timeStamp?:number }
/** Less than one CSS pixel of excursion is contact jitter, regardless of zoom
 * or devicePixelRatio. Retain the real samples in case a stroke then departs. */
export interface InkContact {x:number;y:number;stationary:boolean}
export function observeInkContact(contact:InkContact|undefined,sample:Sample):void {
  if(contact?.stationary&&(sample.clientX-contact.x)**2+(sample.clientY-contact.y)**2>=1)contact.stationary=false;
}

interface PointerPacket extends Sample { getCoalescedEvents?:()=>readonly Sample[] }
type SheetRect = Pick<DOMRectReadOnly,'left'|'top'|'width'|'height'>;

export function inkPressure(value:number|undefined,exponent:number):number {
  const pressure=value!==undefined&&Number.isFinite(value)?value:.5;
  return Math.pow(Math.min(1,Math.max(.05,pressure)),exponent);
}
export function projectPoint(e:Sample,r:SheetRect,width:number,height:number,pressureExponent:number):Point {
  return [(e.clientX-r.left)*width/r.width,(e.clientY-r.top)*height/r.height,inkPressure(e.pressure,pressureExponent)];
}

// A pointermove either summarizes recorded samples or is the sample itself.
// Never mix in the aggregate, predicted positions or a parallel rawupdate stream.
export function appendInkPacket(event:PointerPacket,points:Point[],r:SheetRect,width:number,height:number,exponent:number,mapPoint?:(p:Point)=>Point,keepPreviousPressure=false,contact?:InkContact){
  const batch=event.getCoalescedEvents?.(),n=batch?.length??0,count=n||1;
  let latest=points[points.length-1],latestTime=event.timeStamp??0;
  for(let i=0;i<count;i++){
    const sample=n?batch![i]:event;
    observeInkContact(contact,sample);
    const raw=projectPoint(sample,r,width,height,exponent),p=mapPoint?mapPoint(raw):raw,prev=points[points.length-1];
    // Keep pressure changes at nearly the same place. At exact rest update the
    // tip sample rather than extending a phantom segment or erasing its peak.
    const dx=p[0]-prev[0],dy=p[1]-prev[1];
    if(dx===0&&dy===0){if(p[2]!==prev[2]){if(keepPreviousPressure)points.push(p);else points[points.length-1]=p;}}
    else if(Math.hypot(dx,dy)>.2||Math.abs(p[2]-prev[2])>=1/255)points.push(p);
    latest=p;latestTime=sample.timeStamp??latestTime;
  }
  return {latest,latestTime,count};
}
export function appendRelease(points:Point[],point:Point,releasePressure:number):void {
  const prev=points[points.length-1];if(Math.hypot(prev[0]-point[0],prev[1]-point[1])<=.2)return;
  // pointerup normally reports zero contact pressure: don't give the tail a spurious spike.
  points.push([point[0],point[1],releasePressure>0?point[2]:prev[2]]);
}
