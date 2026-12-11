import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createCanvas} from '@napi-rs/canvas';
const source=String.raw`const check=(pass,label)=>{if(!pass)throw Error(label);};
import {recognizeShape,BASIC_PEN_SHAPES} from './src/auto-shape';
import {Renderer} from './src/render';import {itemSvg} from './src/svg-export';import {item,newBook} from './src/model';
export async function run(createCanvas){
const path=(verts,n=20)=>verts.slice(1).flatMap((b,i)=>Array.from({length:n},(_,j)=>[verts[i][0]+(b[0]-verts[i][0])*j/n,verts[i][1]+(b[1]-verts[i][1])*j/n,.13+(i+j)%12/16])).concat([verts.at(-1)]);
const transform=(p,angle,size,noise)=>{
 const s=Math.sin(angle*Math.PI/180),c=Math.cos(angle*Math.PI/180);
 return p.map(([x,y,pressure],i)=>[130+size*(x*c-y*s)+noise*size*Math.sin(i*2.3),150+size*(x*s+y*c)+noise*size*Math.cos(i*2.7),pressure??.5]);
};
const rounded=Array.from({length:4},(_,corner)=>Array.from({length:12},(_,step)=>{
 const angle=(corner-1)*Math.PI/2+step/11*Math.PI/2;
 return[[.45,.45,-.45,-.45][corner]+Math.cos(angle)*.10,[-.22,.22,.22,-.22][corner]+Math.sin(angle)*.10,.5];
})).flat();
rounded.push([...rounded[0]]);
const core={
 rounded:[rounded,'rectangle'],
 rect:[path([[-.55,-.29],[.55,-.29],[.55,.29],[-.55,.29],[-.55,-.29]]),'rectangle'],
 box:[path([[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5],[-.5,-.5]]),'rectangle'],
 tri:[path([[0,-.58],[.58,.42],[-.58,.42],[0,-.58]]),'triangle'],
 narrowTri:[path([[0,-.68],[.17,.42],[-.17,.42],[0,-.68]]),'triangle'],
 ell:[Array.from({length:101},(_,i)=>[.58*Math.cos(i*Math.PI/50+.23),.275*Math.sin(i*Math.PI/50+.23),.45]),'ellipse'],
 longOval:[Array.from({length:101},(_,i)=>[.58*Math.cos(i*Math.PI/50+.23),.15*Math.sin(i*Math.PI/50+.23),.45]),'ellipse'],
 circle:[Array.from({length:101},(_,i)=>[.51*Math.cos(i*Math.PI/50+.2),.51*Math.sin(i*Math.PI/50+.2),.55]),'ellipse'],
 line:[path([[-.55,0],[.55,0]]),'line'],
 arrow:[path([[-.5,0],[.5,0],[.25,-.19],[.5,0],[.25,.19]]),null],
 doubleLoop:[Array.from({length:201},(_,i)=>[.5*Math.cos(i*Math.PI/50),.5*Math.sin(i*Math.PI/50),.5]),null],
 retrace:[path([[-.5,0],[.5,0],[-.5,0],[.5,0]]),null],
 'open C':[Array.from({length:91},(_,i)=>[.5*Math.cos(.72+i*(Math.PI*2-1.44)/90),.5*Math.sin(.72+i*(Math.PI*2-1.44)/90),.5]),null],
 'handwritten m':[path([[-.54,.3],[-.54,-.33],[-.34,-.36],[-.2,-.16],[-.2,.27],[-.2,-.24],[.02,-.36],[.18,-.16],[.18,.27],[.18,-.24],[.43,-.34],[.53,-.18],[.54,.3]]),null],
 'figure-eight':[Array.from({length:101},(_,i)=>[.55*Math.sin(i*Math.PI/50),.35*Math.sin(i*Math.PI/25),.5]),null],
 'acute trapezoid':[path([[-.55,-.2],[.14,-.2],[.55,.32],[-.55,.32],[-.55,-.2]]),null],
 'high skew quad':[path([[-.14,-.45],[.67,-.45],[.16,.4],[-.65,.4],[-.14,-.45]]),null],
 'concave quad':[path([[-.65,-.37],[.5,-.37],[.05,-.03],[.18,.56],[-.65,-.37]]),null],
};
const angles=[0,4,11,37,78,90,102,151,263], sizes=[24,30,50,100,240],noise=[0,.0075,.014];
const failures=[],timings=[];
for(const [name,[p,expected]] of Object.entries(core)){
 const count={},perf=[];
 for(const n of noise)for(const size of sizes)for(const angle of angles){
  const xyz=transform(p,angle,size,n),start=performance.now();
  const got=recognizeShape(xyz,'#123456',3,{allowed:BASIC_PEN_SHAPES}),actual=got?.shape??null;perf.push(performance.now()-start);
  if(actual!==expected)failures.push({name,n,size,angle,expected,actual});count[actual??'reject']=(count[actual??'reject']??0)+1;
 }
 const sorted=perf.sort((a,b)=>a-b);timings.push({name,count,msMedian:sorted[67].toFixed(2),ms95:sorted[128].toFixed(2)});
}

const excellent=transform(core.ell[0],37,180,.008),ellipse=recognizeShape(excellent,'#222222',4,{allowed:BASIC_PEN_SHAPES});
check(ellipse?.shape==='ellipse'&&Math.abs(ellipse.x+ellipse.w/2-130)<3&&Math.abs(ellipse.y+ellipse.h/2-150)<3&&ellipse.width===4,'rotated ellipse center and width');
const leg=transform(core.arrow[0],37,170,.002);
check(recognizeShape(leg,'#123456',3)?.shape==='arrow','legacy explicit geometry recognizes arrow');
check(recognizeShape(leg,'#123456',3,{allowed:BASIC_PEN_SHAPES})===null,'pen basics leave arrow as original handwriting');
const tiny=transform(core.rect[0],15,10,0);
check(!recognizeShape(tiny,'#123456',3,{allowed:BASIC_PEN_SHAPES})&&recognizeShape(tiny,'#123456',3,{allowed:BASIC_PEN_SHAPES,minDiagonal:5})?.shape==='rectangle','minimum shape size follows effective zoom');
const model={...item('shape',20,20,100,80,'#204060'),shape:'triangle',width:3,points:[[0,0,.5],[100,80,.5]]};
const r=new Renderer(),c=createCanvas(145,120),ctx=c.getContext('2d');
ctx.fillStyle='white';ctx.fillRect(0,0,145,120);r.draw(ctx,model);
const pix=(x,y)=>ctx.getImageData(x,y,1,1).data[0];
check(pix(70,20)<200&&pix(70,100)<200&&pix(70,60)>245,'old two-drag-point triangle has a real top/bottom and no diagonal in Canvas');
const svg=itemSvg(model,newBook(),r,ctx,'old-tri');
check(svg.includes('M50,0 L100,80 L0,80Z'),'old manual-triangle SVG uses canonical vertices like PDF');
model.points=[[25,7,.5],[92,62,.5],[11,72,.5]];
check(itemSvg(model,newBook(),r,ctx,'real-vertices').includes('M25,7 L92,62 L11,72Z'),'actual three designated vertices remain editable and unchanged');
return {timings,failures,total:Object.keys(core).length*angles.length*sizes.length*noise.length};



}`;
const {outputFiles:[bundle]}=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'node'});
const {run}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
const summary=await run(createCanvas).catch(e=>{throw new Error(e.message);});
assert.deepEqual(summary.failures,[]);assert.ok(summary.total>=2200);
console.log('PASS '+summary.total+' deterministic basic-mode combinations; legacy arrow, physical zoom threshold and old manual-triangle vertices retained.');
console.log('95th-percentile classifier milliseconds by case:', Object.fromEntries(summary.timings.map(t=>[t.name,+t.ms95])));
