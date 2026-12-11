import {getStroke} from 'perfect-freehand';
import type {InkProfile,Pen,Point} from './model';

export type Nib='round'|'flat'|'gel';
const clamp=(value:unknown,min:number,max:number,fallback:number)=>typeof value==='number'&&Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;
export const specializedNibWidth=(value:unknown)=>clamp(value,.1,256,3);
type TipSettings=Pick<InkProfile,'sensitivity'|'stability'|'flatness'|'reduceLatency'> & {nib?:unknown};
export function normalizedNib(pen:Pen|undefined,nib:unknown):Nib|undefined{
  if(pen==='highlighter'&&(nib==='round'||nib==='flat'))return nib;
  if(pen==='ballpoint'&&nib==='gel')return nib;
  return undefined;
}

/** Return an outline only for an explicitly new nib. Missing/invalid/round
 * retain the exact legacy renderer's outlines; old notebooks need no rewrite. */
export function specializedOutline(pen:Pen|undefined,settings:TipSettings|undefined,points:Point[],size:number):number[][]|undefined{
  const nib=normalizedNib(pen,settings?.nib);
  if(!nib||nib==='round')return;
  if(!points.length)return [];
  size=specializedNibWidth(size);
  const squeeze=1-clamp(settings?.flatness,0,100,0)/160,stability=clamp(settings?.stability,0,100,0);
  const input=points.map(([x,y,p])=>[x,y/squeeze,clamp(p,0,1,.5)]);
  if(nib==='flat'){
    const [x,y]=input[0],half=size/2;
    // A stationary tap has no direction. Stamp a short, flat rectangle
    // rather than asking the path engine to invent an angle from a point.
    if(!input.some(p=>Math.hypot(p[0]-x,p[1]-y)>=Math.max(.1,size*.12))){
      return [[x-half*.44,y-half],[x+half*.44,y-half],[x+half*.44,y+half],[x-half*.44,y+half]].map(p=>[p[0],p[1]*squeeze]);
    }
  }
  const thin=nib==='gel'?.12+.0024*clamp(settings?.sensitivity,0,100,50):0,cap=nib!=='flat';
  return getStroke(input,{
    size,thinning:thin,smoothing:.45+stability/200,
    streamline:settings?.reduceLatency===false?.4:stability/125,
    simulatePressure:false,last:true,start:{taper:0,cap},end:{taper:0,cap},
  }).map(p=>[p[0],p[1]*squeeze]);
}
