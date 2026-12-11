import assert from 'node:assert/strict';
import {build} from 'esbuild';

const result=await build({stdin:{contents:"export * from './src/ruler-viewport';export * from './src/ruler';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node',external:['obsidian']});
const built=result.outputFiles[0].text.replace(/import \{ getLanguage \} from "obsidian";/g,'const getLanguage = () => "zh";');
const {clipRect,paperWindow,visibleSheet,rulerInViewport,rulerEdgeOffset,latchRuler,projectRulerStroke,rulerGeometry,RULER_DEPTH,RulerStrokeLength}=await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'));
const rect=(left,top,right,bottom)=>({left,top,right,bottom});
const sheet=(sheet,bounds,width=500,height=640)=>({sheet,bounds,width,height});
const port=rect(10,10,410,410);
const pages=[sheet('first',rect(10,-600,410,-150)),sheet('page2',rect(-90,-100,510,500)),sheet('far',rect(10,900,410,1500))];
const chosen=visibleSheet(port,pages,'first');
assert.equal(chosen.sheet,'page2','uses geometry even when selection is still at page one');
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
assert.ok(chosen.area);[500/6,640/600*110,500/600*400,640/600*400].forEach((value,i)=>approx(Object.values(chosen.area)[i],value));
const guide=rulerInViewport(500,640,chosen.area);
approx((guide.a[0]+guide.b[0])/2,chosen.area.x+chosen.area.w/2);
approx(guide.a[1]+RULER_DEPTH/2,chosen.area.y+chosen.area.h/2);
assert.ok(guide.a[0]>=chosen.area.x&&guide.b[0]<=chosen.area.x+chosen.area.w);
const sheets=[sheet('far-237',rect(-510,10,100,410)),sheet('gap-far-238',rect(260,60,860,360))];
assert.equal(visibleSheet(port,sheets).sheet,'gap-far-238','viewport gap chooses nearer visible page on either axis');
assert.deepEqual(visibleSheet(rect(0,0,500,300),[sheet('above',rect(0,-200,500,120)),sheet('below',rect(0,180,500,500))],'below').sheet,'below','tie follows the selected visible sheet');
assert.equal(visibleSheet(port,[sheet('offscreen',rect(-600,1,-130,99))]),undefined);
const clip=clipRect(rect(5,4,450,400),rect(10,5,200,220));
assert.deepEqual(clip,rect(10,5,200,220));
assert.deepEqual(paperWindow(rect(100,50,500,250),rect(140,150,380,300),{x:100,y:300,w:200,h:100}),{x:120,y:350,w:120,h:50},'writing viewport is mapped after screen clipping');
const bottom=rulerInViewport(500,640,{x:400,y:632,w:100,h:8});
assert.equal(bottom.a[1]+RULER_DEPTH,640);assert.ok(bottom.a[0]>=400);
assert.equal(rulerInViewport(10,10,{x:0,y:0,w:10,h:10}),undefined);
console.log('PASS ruler centering: visible second/far page, vertical/horizontal gaps, axis scales, short clips, and independent lens crop');

for(const angle of [-115,0,42,90,168]){
  const a=[80,80,.5],rad=angle*Math.PI/180,b=[a[0]+Math.cos(rad)*100,a[1]+Math.sin(rad)*100,.5];
  const track={a,b},g=rulerGeometry(track);
  for(const bottom of [false,true]){
    const edge=bottom?RULER_DEPTH:0,sign=bottom?1:-1;
    const origin=[a[0]+10*g.ux+(edge+sign)*g.nx,a[1]+10*g.uy+(edge+sign)*g.ny,.3];
    const latch=latchRuler(origin,track,2,7);
    assert.equal(latch.edge,bottom?'bottom':'top');
    const p=projectRulerStroke(origin,latch),shape=[[0,-2.1],[13,-3.4],[16,0],[13,4.2],[0,2.7],[-4,0]];
    const normals=(X,Y,local)=>local.map(([x,y])=>sign*((X+x-latch.edgeX)*g.nx+(Y+y-latch.edgeY)*g.ny));
    const [dx,dy]=rulerEdgeOffset(latch,p[0],p[1],shape);
    assert.ok(Math.abs(Math.min(...normals(p[0]+dx,p[1]+dy,shape)))<1e-7,'actual outline tangent, entirely outside');
    const centers=[[0,0],[22*g.ux,22*g.uy]],radius=3;
    const [rx,ry]=rulerEdgeOffset(latch,p[0],p[1],centers,radius);
    assert.ok(Math.abs(Math.min(...normals(p[0]+rx,p[1]+ry,centers))-radius)<1e-7,'actual circle caps/visible dash widths tangent');
  }
}
console.log('PASS ruler ink tangency: measured pressure-outline and analytic stroke width on both edges at five angles');

for(const angle of [0, .7, 2.9]){
 const guide={a:[45,32,.5],b:[45+200*Math.cos(angle),32+200*Math.sin(angle),.5]};
 const g=rulerGeometry(guide),q=(u,v)=>[g.a[0]+g.ux*u+g.nx*v,g.a[1]+g.uy*u+g.ny*v,.5];
 const latch=latchRuler(q(40,-1),guide,1,3),L=new RulerStrokeLength(),ps=[projectRulerStroke(q(40,-1),latch)];
 approx(L.update(ps,latch),0);
 ps.push(projectRulerStroke(q(50,10),latch),projectRulerStroke(q(47,-36),latch));
 approx(L.update(ps,latch),10);approx(L.update(ps,latch),10);
 ps.push(projectRulerStroke(q(36,60),latch),projectRulerStroke(q(52,-80),latch));
 approx(L.update(ps,latch),16);approx(new RulerStrokeLength().update(ps.slice(-1),latch),0);
}
console.log('PASS ruler length: rotated accepted points, reversal, new extrema on both ends, repeated frames and new stroke');
