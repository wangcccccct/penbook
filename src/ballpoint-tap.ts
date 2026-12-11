import type {Item} from './model';

/** The ordinary ballpoint has a circular contact patch. Noise that stays in
 * a tiny radius of touch-down never turns it into a miniature directionful stroke. */
export function ballpointTap(o:Item){
  if(o.kind!=='stroke'||o.pen!=='ballpoint'||o.ink?.nib==='gel'||o.pdfMarkup||o.pdfNative)return;
  const first=o.points?.[0],width=o.width??3;
  if(!first||!Number.isFinite(first[0])||!Number.isFinite(first[1])||!Number.isFinite(width)||width<=0)return;
  const [x,y]=first,tolerance=Math.max(.25,Math.min(.5,width*.12)),limit=tolerance*tolerance;
  if(!o.points!.every(p=>(p[0]-x)**2+(p[1]-y)**2<=limit))return;
  return {x,y,r:width/2};
}
