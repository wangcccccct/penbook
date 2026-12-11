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

/** Fixed support for a neutral deposit beside a rigid edge, independent of
 * path length or direction. Include the outer grain in both density bands,
 * dry tip and coordinate rounding so neither direction paints under the ruler. */
export function ruledGraphiteClearance(width:number,grain=false){
  const size=clamp(width,.25,72,3),strength=.5**.70,radius=size*(.28+.19*strength);
  const legacySupport=radius*1.24+Math.max(.065,radius*.40*(.66+.50*strength)*.45);
  const fineSupport=fineGraphiteRadius(size,strength)+fineGrainBreadth(size)*1.06*(.70+.40*strength)*.58;
  const outer=grain?Math.max(fineSupport,size*(.20+.12*strength)*1.01):legacySupport;
  const dry=size*.285+Math.max(.11,size*.12)*1.17*Math.hypot(1,.80);
  return Math.max(outer,dry)+.012;
}

const fineGraphiteRadius=(size:number,strength:number)=>size*(.27+.19*strength);
const fineGrainBreadth=(size:number)=>.115+Math.min(.47,size*.051);
export function graphiteTexture(points:readonly Point[],size:number,style:Item['strokeStyle'],deposit=false,fine=false):GraphiteTexture{
  if(deposit)return depositedGraphite(points,size,style,fine);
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


/** Commit material in travelled order. Future input may add pigment over an
 * old location, but does not choose a new sampling grid, seed or clip for it.
 * The start is in brush-relative coordinates, independent of live bounds. */
function depositedGraphite(points:readonly Point[],size:number,style:Item['strokeStyle'],fine:boolean):GraphiteTexture{
  const paths:GraphiteTexture['paths']=['','',''],out={paths,weight:0,marks:0};
  const first=points[0];
  if(!first?.every(Number.isFinite))return out;
  size=clamp(size,.25,72,3);
  const step=fine?Math.max(.44,Math.min(.79,size*.145)):Math.max(.49,Math.min(1.18,size*.22));
  const regular=step*(fine?2800:3500),sparse=regular+step*4*1900;
  const grainCount=Math.max(5,Math.min(16,Math.round(4+size*.43)));
  const [ox,oy]=first,marks:[string[],string[],string[]]=[[],[],[]];
  const pAt=(p:number)=>clamp(p,0,1,.5);
  // Quantize relative to the real touch-down, not a bounding-box minimum
  // that changes when a long path loops left or above its starting point.
  // Stabilize an exact half-step across different bounding-box origins:
  // translating equivalent local coordinates can otherwise flip one grain
  // by a whole .01 paper unit through floating-point cancellation.
  const coordinate=(x:number,anchor:number)=>Number((anchor+Math.round((x-anchor)*100+1e-7)/100).toFixed(7));
  const xy=(x:number,y:number)=>coordinate(x,ox)+','+coordinate(y,oy);
  const mark=(x:number,y:number,tx:number,ty:number,a:number,b:number,tone:0|1|2,r:number)=>{
    const point=(s:number,c:number)=>xy(x+tx*a*s-ty*b*c,y+ty*a*s+tx*b*c);
    marks[tone].push('M'+point(-1,-.36)+'L'+point(-.36,-1)+'L'+point(.72,-(.43+r*.42))+
      'L'+point(1,.35)+'L'+point(.24,1)+'L'+point(-.7,.69)+'Z');
    out.marks++;
  };
  const drop=(x:number,y:number,p:number,tx:number,ty:number,index:number,gap:number,lanes:number)=>{
    const strength=p**.70,radius=size*(.28+.19*strength);
    if(fine){
      const count=lanes===6?grainCount:Math.max(grainCount,7),spread=fineGraphiteRadius(size,strength),breadth=fineGrainBreadth(size);
      for(let grain=0;grain<count;grain++){
        // Independent 2D samples, not parallel lanes. Local contact density
        // varies at paper scale; the per-station seed never depends on the tail.
        const cross=2*(noise(index,grain,11)*.77+noise(index,grain,12)*.23)-1,edge=Math.abs(cross);
        const along=(noise(index,grain,13)-.5)*gap*1.97,offset=cross*spread;
        const px=x+tx*along-ty*offset,py=y+ty*along+tx*offset;
        const cell=noise(Math.floor((px-ox)*1.7+1e-7),Math.floor((py-oy)*1.7+1e-7),15);
        const falloff=Math.max(0,1-edge**3*.52);
        if(noise(index,grain,14)>(.62+.38*strength)*(.70+cell*.30)*falloff)continue;
        const a=(.13+Math.min(.62,size*.076))*(.58+noise(index,grain,16)*.60)*(.78+.28*strength);
        const b=breadth*(.51+noise(index,grain,17)*.55)*(.70+.40*strength)*(1-edge*.42);
        const shade=noise(index,grain,18),tone=shade<(.07+.65*strength)*falloff?2:shade<.43+.44*strength?1:0;
        mark(px,py,tx,ty,a,b,tone,noise(index,grain,19));
      }
      return;
    }
    for(let lane=0;lane<lanes;lane++){
      const cross=((lane+(noise(index,lane,1)-.5)*.48)/(lanes-1))*2-1,edge=Math.min(1,Math.abs(cross));
      const likely=(.45+.71*strength)*(1-.56*edge**2);
      if(noise(index,lane,0)>likely&&(lane!==Math.floor(lanes/2)||index%2!==0))continue;
      const offset=cross*radius,along=(noise(index,lane,2)-.5)*Math.min(step,gap)*.74;
      const a=Math.min(Math.max(gap*.61,.17),Math.max(.17,size*.32))*(.50+noise(index,lane,3)*.82);
      const b=Math.max(.065,radius*(.13+.27*noise(index,lane,4))*(.66+.50*strength)*(1-edge*.55));
      const shade=noise(index,lane,5),tone=shade<strength*.90*(1-edge*.68)?2:shade<.47+strength*.40?1:0;
      mark(x+along*tx-offset*ty,y+along*ty+offset*tx,tx,ty,a,b,tone,noise(index,lane,6));
    }
  };
  // This exact dry-pencil mark is retained by all continuations, including
  // a pressure-only event at the same location and a one-point tap.
  const p=pAt(first[2]),radius=size*(.19+.19*p);
  if(fine){
    // Deposit the same dry dab on the first frame and during a later reversal.
    const count=9+Math.round(Math.min(22,size)*1.3)+Math.round(12*p),r0=size*(.20+.12*p**.70);
    for(let k=0;k<count;k++){
      const angle=2*Math.PI*noise(k,5,1),r=r0*noise(k,2,6)**.58,cos=Math.cos(angle),sin=Math.sin(angle);
      const scale=(.10+Math.min(.42,size*.044))*(.55+.55*noise(k,1,7));
      mark(ox+r*cos,oy+r*sin,cos,sin,scale,.8*scale,noise(k,2,0)<.12+p*.63?2:noise(k,2,2)<.63?1:0,noise(k,1,8));
    }
  }else for(let k=0;k<7+Math.round(18*p);k++){
    const theta=2*Math.PI*noise(k,5,1),r=radius*Math.sqrt(noise(k,2,6)),s=Math.max(.11,size*.12)*(.57+noise(k,1,7)*.60);
    const tx=Math.cos(theta),ty=Math.sin(theta);
    mark(ox+r*tx,oy+r*ty,tx,ty,s,.80*s,noise(k,2,0)<p*.67?2:noise(k,2,2)<.55?1:0,noise(k,1,8));
  }
  mark(ox,oy,1,0,fine?fineGrainBreadth(size):Math.max(.13,size*.12),fine?fineGrainBreadth(size)*.8:Math.max(.1,size*.1),p>.5?2:1,.4);

  const styleAt=(length:number)=>style==='dashed'?length%(size*6)<=size*4:
    style==='dotted'?graphiteDotDistance(length,size)<=Math.max(.26,size*.25):true;
  let length=0,index=1,station=step;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);
    if(!Number.isFinite(d)||!Number.isFinite(length+d))break;
    if(d<1e-9)continue;
    const end=length+d,tx=dx/d,ty=dy/d,v=pAt(a[2]),dv=pAt(b[2])-v;
    while(station<=end+1e-8&&station<=sparse){
      const f=Math.max(0,Math.min(1,(station-length)/d)),gap=station<=regular?step:step*4;
      if(styleAt(station))drop(a[0]+dx*f,a[1]+dy*f,v+dv*f,tx,ty,index,gap,gap===step?6:3);
      index++;station+=gap;
    }
    // The graphite detail has a fixed budget. For truly exceptional lengths
    // keep the tail visible as a textured tapered ribbon with bounded output
    // per original segment. Never reclaim the texture already deposited.
    if(end>sparse){
      const start=Math.max(length,sparse),f=(start-length)/d,g=(start+end)/2;
      if(styleAt(g)){
        const sx=a[0]+dx*f,sy=a[1]+dy*f,delta=end-start,pa=v+dv*f,pb=v+dv;
        for(let lane=-1;lane<=1;lane++){
          const da=(.20*lane+.11)*size,db=(.20*lane-.11)*size,
            r1=size*(.47+pa*.47),r2=size*(.47+pb*.47);
          marks[lane===0?1:0].push('M'+xy(sx-ty*da*r1/size,sy+tx*da*r1/size)+
            'L'+xy(sx+delta*.46*tx-ty*da*(r1+r2)/(2*size),sy+delta*.46*ty+tx*da*(r1+r2)/(2*size))+
            'L'+xy(b[0]-ty*da*r2/size,b[1]+tx*da*r2/size)+'L'+xy(b[0]-ty*db*r2/size,b[1]+tx*db*r2/size)+
            'L'+xy(sx-ty*db*r1/size,sy+tx*db*r1/size)+'Z');
          out.marks++;
        }
      }
    }
    length=end;
  }
  for(const i of [0,1,2] as const)paths[i]=marks[i].join('');
  out.weight=paths.reduce((n,p)=>n+p.length,0)*4+512;
  return out;
}
