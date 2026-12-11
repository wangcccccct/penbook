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

/** perfect-freehand may synthesize a directional cap out of proportion when
 * the whole sampled path is shorter than its width-scaled start-up span.
 * Retain every real vertex but give these tiny solid paths native round caps.
 * Do not use the distance between endpoints: a retrace is still a real path. */
export function shortBallpoint(o:Item){
  if(o.kind!=='stroke'||o.pen!=='ballpoint'||o.ink?.nib==='gel'||o.pdfMarkup||o.pdfNative||o.frozenInk||(o.strokeStyle??o.ink?.style??'solid')!=='solid')return;
  const width=o.width??3,points=o.points;
  if(!points||points.length<2||!Number.isFinite(width)||width<=0)return;
  const first=points[0],limit=Math.max(3,Math.min(12,2*width));
  if(!Number.isFinite(first[0])||!Number.isFinite(first[1]))return;
  let length=0;const vertices:[number,number][]=[[first[0],first[1]]];
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i],last=vertices[vertices.length-1],step=Math.hypot(x-last[0],y-last[1]);
    if(!Number.isFinite(step)||(length+=step)>limit)return;
    if(step>0)vertices.push([x,y]);
  }
  if(vertices.length<2||ballpointTap(o))return;
  return {width,vertices};
}

/** Arc approximations are used only for hit-testing and boolean erasure. */
export function ballpointCapsules(line:NonNullable<ReturnType<typeof shortBallpoint>>){
  const rings:[number,number][][]=[],r=line.width/2;
  for(let i=1;i<line.vertices.length;i++){
    const a=line.vertices[i-1],b=line.vertices[i],angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const ring:[number,number][]=[];
    for(const [end,theta] of [[b,angle-Math.PI/2],[a,angle+Math.PI/2]] as const){
      for(let j=0;j<=48;j++){const t=theta+j*Math.PI/48;ring.push([end[0]+r*Math.cos(t),end[1]+r*Math.sin(t)]);}
    }
    rings.push(ring);
  }
  return rings;
}
