import type {Point} from './model';
export interface TraceBounds {minX:number;minY:number;maxX:number;maxY:number}
export interface ScratchTrace{
  readonly points:readonly Point[];
  readonly bounds:TraceBounds;
  /** Page-unit hit tolerance derived from 2 CSS px at capture. */
  readonly tolerance:number;
}
type Sample={u:number;v:number};
interface Pass{from:number;to:number;direction:number}
function directionPasses(samples:Sample[],deadBand:number):Pass[]{
  const runs:Pass[]=[];let begin=0,current=0,sign=0;
  for(let i=1;i<samples.length;i++){
    const d=samples[i].u-samples[current].u;
    if(!sign){
      if(Math.abs(samples[i].u-samples[begin].u)>=deadBand){sign=Math.sign(samples[i].u-samples[begin].u);current=i;}
      continue;
    }
    if(d*sign>0){current=i;continue;}
    if(d*sign<=-deadBand){
      runs.push({from:begin,to:current,direction:sign});
      begin=current;current=i;sign=-sign;
    }
  }
  if(sign&&current>begin)runs.push({from:begin,to:current,direction:sign});
  return runs;
}
function passMiddle(samples:Sample[],pass:Pass,middle:number):number{
  for(let i=pass.from+1;i<=pass.to;i++){
    const a=samples[i-1],b=samples[i],d=b.u-a.u;
    if(d&&Math.min(a.u,b.u)<=middle&&Math.max(a.u,b.u)>=middle)
      return a.v+(b.v-a.v)*(middle-a.u)/d;
  }
  return (samples[pass.from].v+samples[pass.to].v)/2;
}

/** Conservative recognizer. Coordinates on any surface are converted to CSS
 * pixels for thresholds, and output stays in document units. A false negative
 * must remain ordinary ink: classification alone never mutates a page. */
export function detectScratch(points:readonly Point[],zoom:number,elapsedMs:number):ScratchTrace|undefined{
  if(points.length<9||points.length>8192||!Number.isFinite(zoom)||zoom<=0||
     !Number.isFinite(elapsedMs)||elapsedMs<75||elapsedMs>2000)return;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,total=0;
  for(let i=0;i<points.length;i++){
    const [x,y]=points[i];if(!Number.isFinite(x)||!Number.isFinite(y))return;
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);
    minY=Math.min(minY,y);maxY=Math.max(maxY,y);
    if(i)total+=Math.hypot(x-points[i-1][0],y-points[i-1][1])*zoom;
  }
  const span=Math.hypot(maxX-minX,maxY-minY)*zoom;
  if(span<22||span>300||total<span*3.8||total>2800)return;

  // Arc-length resampling stops dense packets and a stationary tip from
  // skewing the fitted axis or manufacturing extra direction changes.
  const linear:number[][]=[[0,0]],x0=points[0][0],y0=points[0][1],step=Math.max(2,total/320);
  let remaining=step;
  for(let i=1;i<points.length;i++){
    const [px,py]=points[i-1],[x,y]=points[i],ax=(px-x0)*zoom,ay=(py-y0)*zoom,dx=(x-px)*zoom,dy=(y-py)*zoom,len=Math.hypot(dx,dy);
    if(len<=0)continue;
    let distance=remaining;
    for(;distance<=len;distance+=step)linear.push([ax+dx*distance/len,ay+dy*distance/len]);
    remaining=distance-len;
  }
  const end=points.at(-1)!;
  linear.push([(end[0]-x0)*zoom,(end[1]-y0)*zoom]);
  const mean=linear.reduce(([a,b],[x,y])=>[a+x,b+y],[0,0]).map(n=>n/linear.length);
  const [xx,xy,yy]=linear.reduce(([a,b,c],[x,y])=>{x-=mean[0];y-=mean[1];return[a+x*x,b+x*y,c+y*y];},[0,0,0]);
  const theta=Math.atan2(2*xy,xx-yy)/2,c=Math.cos(theta),s=Math.sin(theta);
  const aligned=linear.map(([x,y])=>({u:x*c+y*s,v:-x*s+y*c}));
  const along=aligned.map(x=>x.u),across=aligned.map(x=>x.v);
  const major=Math.max(...along)-Math.min(...along),minor=Math.max(...across)-Math.min(...across);
  if(major<20||minor>Math.min(38,major*.46))return;
  const runs=directionPasses(aligned,Math.max(3,major*.13));
  const longMin=major*.58;
  let streak:Pass[]=[],best:Pass[]=[];
  for(const run of runs){
    if(Math.abs(aligned[run.to].u-aligned[run.from].u)>=longMin){
      streak.push(run);
      if(streak.length>best.length)best=[...streak];
    }else streak=[];
  }
  if(best.length<5)return;
  if((best.at(-1)!.to-best[0].from)/aligned.length<.78)return;
  const low=Math.max(...best.map(r=>Math.min(aligned[r.from].u,aligned[r.to].u)));
  const high=Math.min(...best.map(r=>Math.max(aligned[r.from].u,aligned[r.to].u)));
  if(high-low<major*.43)return;
  const band=best.map(r=>passMiddle(aligned,r,(low+high)/2));
  if(Math.max(...band)-Math.min(...band)>Math.min(23,major*.35))return;
  let drift=0,steps=0;
  for(let i=1;i<band.length;i++){
    const shift=band[i]-band[i-1];drift+=Math.abs(shift);
    if(Math.abs(shift)>.7)steps+=Math.sign(shift);
  }
  // Continuous hatching takes regular steps across a strip; valid scratches
  // can jiggle or progress a little, but must return repeatedly nearby.
  if(Math.abs(steps)>=band.length-2&&drift>Math.min(14,major*.24))return;
  return {points,bounds:{minX,minY,maxX,maxY},tolerance:2/zoom};
}
