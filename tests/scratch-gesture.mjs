import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {build} from 'esbuild';
const output=await build({entryPoints:['src/scratch-gesture.ts'],write:false,bundle:true,platform:'node',format:'esm'});
const {detectScratch}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'));
function sample(vertices,count=6){
  const out=[];
  vertices.forEach(([x,y],i)=>{if(!i)out.push([x,y,.6]);else {const [a,b]=vertices[i-1];for(let k=1;k<=count;k++)out.push([a+(x-a)*k/count,b+(y-b)*k/count,.6]);}});
  return out;
}
const positives=[
  ['short tire',[[0,0],[32,3],[1,4],[30,1],[2,0],[31,4],[0,5]]],
  ['wide repeated rough',[[1,0],[93,14],[14,15],[89,8],[6,3],[101,8],[7,12],[102,14]]],
  ['exact retracing',[[4,0],[55,0],[5,0],[51,0],[3,0],[58,0]]],
  ['two extra passes',[[0,3],[64,5],[3,0],[58,14],[5,12],[63,12],[4,1],[54,9],[2,8]]],
  ['small monotonic scratch',[[2,0],[30,1],[0,2],[30,3],[1,4],[31,5],[2,6]]],
];
const negatives=[
  ['comma',[[0,0],[8,6],[5,13],[3,14]]],
  ['arabic shape',[[0,12],[3,5],[14,0],[25,3],[32,14],[32,23],[21,24],[12,18],[10,12],[27,11]]],
  ['n/m joined cursive',[[0,20],[2,9],[6,1],[11,0],[17,7],[18,20],[18,12],[21,2],[28,1],[33,8],[35,20],[40,16],[43,8],[48,3],[56,6],[59,21]]],
  ['v/w',[[0,0],[12,32],[22,10],[31,33],[43,0]]],
  ['plain long line',[[0,0],[150,5],[235,4]]],
  ['one short return',[[0,4],[60,1],[24,2],[25,9]]],
  ['four single passes',[[0,0],[60,0],[2,1],[59,3],[8,5]]],
  ['circular',Array.from({length:36},(_,i)=>[Math.sin(i/35*Math.PI*2)*24,Math.cos(i/35*Math.PI*2)*24])],
  ['tight connected sweep hatch',[[0,0],[85,0],[0,5],[85,7],[0,12],[85,15],[0,19],[85,22],[0,26]]],
  ['vertical progressive shading',[[0,0],[32,0],[0,5],[32,5],[0,10],[32,10],[0,15],[32,15],[0,20]]],
  ['light back-fold',[[0,0],[20,10],[40,4],[61,2],[55,2],[70,4],[60,6],[100,4]]],
  ['scribble then writing',[[0,0],[40,1],[0,3],[40,1],[0,3],[40,1],[75,0],[90,20],[120,5]]],
  ['arrow like recurrent point',[[0,14],[31,14],[22,4],[31,14],[23,24],[32,14],[34,14]]],
  ['dense dots jitter',Array.from({length:80},(_,i)=>[2.2*Math.sin(i),2.9*Math.cos(i)])],
  ['figure eight',Array.from({length:52},(_,i)=>[31*Math.sin(i/51*Math.PI*4),12*Math.sin(i/51*Math.PI*2)])],
  ['box overline',[[0,0],[90,0],[90,10],[0,10],[0,0],[90,0]]],
];
function transform(points,zoom,angle,jitter){
  const c=Math.cos(angle),s=Math.sin(angle);
  return points.map(([x,y,p],i)=>[170+(x*c-y*s+Math.sin(i*.73)*jitter)/zoom,90+(x*s+y*c+Math.cos(i*.96)*jitter)/zoom,p]);
}
let pos=0,neg=0;const miss=[],wrong=[];
for(const scale of [.2,1,3.9,8])for(const angle of [0,Math.PI/6,Math.PI/2,Math.PI*1.2])for(const jitter of [0,.24,.71]){
  for(const [name,p] of positives){const xs=transform(sample(p),scale,angle,jitter);if(detectScratch(xs,scale,480))pos++;else miss.push([name,scale,angle,jitter]);}
  for(const [name,p] of negatives){const xs=transform(sample(p),scale,angle,jitter);if(!detectScratch(xs,scale,780))neg++;else wrong.push([name,scale,angle,jitter]);}
}
console.log(JSON.stringify({pos,neg,wanted:positives.length*48,normal:negatives.length*48,miss:miss.slice(0,8),wrong:wrong.slice(0,8),scope:'synthetic paths only; not device handwriting incidence'}));
assert.equal(miss.length,0);assert.equal(wrong.length,0);
const base=sample(positives[1][1],400);
const t=performance.now();for(let i=0;i<100;i++)detectScratch(base,1,470);
console.log('dense trace cost ms per invocation',((performance.now()-t)/100).toFixed(3));
assert.ok(!detectScratch(base,1,55));assert.ok(!detectScratch(base,1,2400));
