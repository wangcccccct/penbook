import type {Item,Point} from './model';

/** Discrete density bands, shared by the live canvas, SVG ink, PNG and PDF
 * appearance streams. No noise filter, image asset, random state or extra
 * persisted fields. Positions are in the stroke's local paper coordinates. */
export const GRAPHITE_ALPHA=[.18,.43,.76] as const;
export const isGraphite=(o:Item)=>o.kind==='stroke'&&o.pen==='pencil'&&!o.pdfNative&&!o.pdfMarkup;
export const GRAPHITE_MAX_MARKS=1480;
const clamp=(value:number,min:number,max:number,fallback:number)=>Number.isFinite(value)?Math.min(max,Math.max(min,value)):fallback;
const f=(x:number)=>String(Math.round(x*100)/100);
function noise(i:number,j:number,salt:number){
  let h=Math.imul(i+13793,0x1a9f387d)^Math.imul(j+9277,0x45d9f3b)^Math.imul(salt+361,0x119de1f3);
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;
}
export interface GraphiteTexture {paths:[string,string,string];weight:number;marks:number}

export function graphiteTexture(points:readonly Point[],size:number,style:Item['strokeStyle']):GraphiteTexture{
  const paths:GraphiteTexture['paths']=['','',''],out:GraphiteTexture={paths,weight:0,marks:0};
  if(!points.length)return out;
  size=clamp(size,.25,72,3);
  const distance:number[]=[0];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=Math.hypot(a[0]-b[0],a[1]-b[1]);
    if(!Number.isFinite(d)||!Number.isFinite(distance[i-1]+d))return out;
    distance.push(distance[i-1]+d);
  }
  const total=distance.at(-1)!,step=Math.max(.54,Math.min(1.35,size*.22),total/(GRAPHITE_MAX_MARKS/6-2));
  const pressureAt=(p:number)=>clamp(p,0,1,.5);
  const marks:[string[],string[],string[]]=[[],[],[]];
  const mark=(x:number,y:number,tx:number,ty:number,a:number,b:number,shade:0|1|2,irregular:number)=>{
    if(out.marks===GRAPHITE_MAX_MARKS)return;
    const nx=-ty,ny=tx;
    const vertex=(s:number,c:number)=>f(x+tx*a*s+nx*b*c)+','+f(y+ty*a*s+ny*b*c);
    marks[shade].push('M'+vertex(-1,-.35)+'L'+vertex(-.35,-1)+'L'+vertex(.72,-(.38+irregular*.48))+
      'L'+vertex(1,.42)+'L'+vertex(.24,1)+'L'+vertex(-.72,.70)+'Z');
    out.marks++;
  };
  if(total<1e-3){
    const [x,y,p]=points[0],pressure=pressureAt(p);
    if(!Number.isFinite(x)||!Number.isFinite(y))return out;
    const radius=size*(.2+.21*pressure),n=7+Math.round(20*pressure);
    for(let k=0;k<n;k++){
      const theta=2*Math.PI*noise(k,5,1),r=radius*Math.sqrt(noise(k,2,6)),s=Math.max(.11,size*.13)*(noise(k,1,7)*.6+.57);
      mark(x+r*Math.cos(theta),y+r*Math.sin(theta),Math.cos(theta),Math.sin(theta),s,.81*s,
        noise(k,2,0)<pressure*.67?2:noise(k,2,2)<.55?1:0,noise(k,1,8));
    }
    mark(x,y,1,0,Math.max(.13,size*.12),Math.max(.1,size*.1),pressure>.5?2:1,.4);
  }else{
    let i=1;
    const count=Math.ceil(total/step);
    for(let station=0;station<=count;station++){
      const length=Math.min(station*step,total);
      if(style==='dashed'&&length%(size*6)>size*4||style==='dotted'&&graphiteDotDistance(length,size)>Math.max(.26,size*.25))continue;
      while(i<points.length-1&&(distance[i]<length||distance[i]-distance[i-1]<1e-7))i++;
      const a=points[i-1],b=points[i],d=distance[i]-distance[i-1];
      if(d<1e-7)continue;
      const f=(length-distance[i-1])/d,tx=(b[0]-a[0])/d,ty=(b[1]-a[1])/d;
      const p=pressureAt(a[2])*(1-f)+pressureAt(b[2])*f,x=a[0]+(b[0]-a[0])*f,y=a[1]+(b[1]-a[1])*f;
      const strength=p**.70,radius=size*(.29+.19*strength);
      for(let j=0;j<6;j++){
        const r1=noise(station,j,0),r2=noise(station,j,1),cross=((j+(r2-.5)*.48)/5)*2-1,edge=Math.min(1,Math.abs(cross));
        const likely=(.37+.64*strength)*(1-.63*edge**2);
        if(r1>likely&&(j!==2||station%2!==0))continue;
        const offset=cross*radius,along=(noise(station,j,2)-.5)*step*.86;
        const grain=noise(station,j,3),a=Math.min(Math.max(step*.58,.17),Math.max(.16,size*.29))*(.42+grain*.86);
        const b=Math.max(.07,radius*(.12+.27*noise(station,j,4))*(.57+.54*strength)*(1-edge*.52));
        const dark=noise(station,j,5),shade=dark<strength*.84*(1-edge*.74)?2:dark<.43+strength*.41?1:0;
        mark(x+along*tx-offset*ty,y+along*ty+offset*tx,tx,ty,a,b,shade,noise(station,j,6));
      }
    }
  }
  for(const i of [0,1,2] as const)paths[i]=marks[i].join('');
  out.weight=paths.reduce((n,p)=>n+p.length,0)*4+512;
  return out;
}
const graphiteDotDistance=(distance:number,width:number)=>{const gap=width*2+.1,remainder=distance%gap;return Math.min(remainder,gap-remainder);};
