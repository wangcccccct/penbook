import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createCanvas} from '@napi-rs/canvas';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDoc,openDoc} from '../src/storage-v2/doc.mjs';
const {outputFiles:[core]}=await build({entryPoints:['src/photo-perspective.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {checkedCrop,fullQuad,FULL_CROP,photoDimensions,perspectiveMap,projectPhoto,perspectiveSize,warpPhotoRows,replacementPhotoFrame}=await import('data:text/javascript;base64,'+Buffer.from(core.contents).toString('base64'));
const q=[[.16,.10],[.81,.23],[.90,.93],[.05,.78]],map=perspectiveMap(q);
for(const [i,[u,v]] of fullQuad().entries())for(const [j,actual] of projectPhoto(map,u,v).entries())assert.ok(Math.abs(actual-q[i][j])<1e-10);
const centre=projectPhoto(map,.5,.5);
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const diagonal=sub(q[2],q[0]),other=sub(q[3],q[1]),intercept=cross(sub(q[1],q[0]),other)/cross(diagonal,other);
assert.ok(centre.every((v,i)=>Math.abs(v-q[0][i]-diagonal[i]*intercept)<1e-10));
assert.ok(Math.hypot(...centre.map((v,i)=>v-q.reduce((n,p)=>n+p[i]/4,0)))>.015);
assert.throws(()=>perspectiveMap([[0,0],[1,1],[1,0],[0,1]]),/交叉/);
assert.throws(()=>perspectiveMap([[0,0],[1,0],[1,0],[0,1]]),/交叉/);
assert.throws(()=>checkedCrop({x:.9,y:0,w:.3,h:1}),/无效/);
assert.ok(Object.values(perspectiveSize(fullQuad(),8192,8192,FULL_CROP)).reduce((a,b)=>a*b)<=3e6);
const w=160,h=100,c=createCanvas(w,h),ctx=c.getContext('2d'),image=ctx.createImageData(w,h),source=image.data;
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const i=4*(y*w+x);source[i]=x;source[i+1]=y;source[i+2]=x%20<=1||y%20<=1?240:80;source[i+3]=255;
}
ctx.putImageData(image,0,0);
const png=c.toBuffer('image/png'),jpeg=c.toBuffer('image/jpeg');
assert.deepEqual(photoDimensions(png,'image/png'),{width:w,height:h});
assert.deepEqual(photoDimensions(jpeg,'image/jpeg'),{width:w,height:h});
const inflated=Buffer.from(png);inflated.writeUInt32BE(100000,16);
assert.throws(()=>photoDimensions(inflated,'image/png'),/过大/);
assert.throws(()=>photoDimensions(jpeg,'image/png'),/无法识别/);
assert.throws(()=>photoDimensions(Buffer.alloc(13*1024*1024),'image/jpeg'),/12 MiB/);
const crop={x:.1,y:.12,w:.72,h:.72},size=perspectiveSize(q,w,h,crop),dst=new Uint8ClampedArray(4*size.w*size.h);
for(let y=0;y<size.h;y+=7)warpPhotoRows(source,w,h,dst,size.w,size.h,map,crop,y,Math.min(size.h,y+7));
for(let y=0;y<size.h;y++)for(let x=0;x<size.w;x++){
 const [u,v]=projectPhoto(map,(x+.5)/size.w,(y+.5)/size.h),i=4*(y*size.w+x);
 assert.ok(Math.abs((crop.x+crop.w*u)*w-.5-dst[i])<=.51);
 assert.ok(Math.abs((crop.y+crop.h*v)*h-.5-dst[i+1])<=.51);
}
const alpha=new Uint8ClampedArray([255,0,0,255,0,0,255,0,255,0,0,255,0,0,255,0]),blend=new Uint8ClampedArray(4);
warpPhotoRows(alpha,2,2,blend,1,1,perspectiveMap(fullQuad()),FULL_CROP,0,1);assert.deepEqual([...blend],[255,0,0,128]);
const frame=replacementPhotoFrame({x:23,y:47,w:127,h:98},size.w,size.h);
assert.equal(frame.x+frame.w/2,23+127/2);
assert.equal(frame.y+frame.h/2,47+98/2);
assert.ok(Math.abs(frame.w/frame.h-size.w/size.h)<1e-10);
const corrected=createCanvas(size.w,size.h),result=corrected.getContext('2d').createImageData(size.w,size.h);result.data.set(dst);corrected.getContext('2d').putImageData(result,0,0);
const derived=corrected.toBuffer('image/png'),dir=await mkdtemp(join(tmpdir(),'penbook-photo-v2-'));
const block=(name,bytes)=>({type:'image',name,mime:'image/png',size:bytes.length,data:bytes.toString('base64')});
const page={id:'one',width:340,height:450,title:'test',items:[{id:'object',kind:'image',x:23,y:47,w:127,h:98,bw:127,bh:98,rotation:33,resource:'original',crop}],background:{resource:'original'}};
try{
 const path=join(dir,'sample.penbook');
 await createDoc(path,{format:'penbook',version:1,title:'test',pages:[page],resources:{original:block('in.png',png)}});
 const doc=await openDoc(path);
 const o=doc.book.pages[0].items[0];
 Object.assign(o,frame,{resource:'corrected'});delete o.crop;
 doc.book.resources.corrected=block('derived.png',derived);
 await doc.save(doc.capture());await doc.close();
 const re=await openDoc(path);
 try{const p=re.book.pages[0],image=p.items[0];assert.equal(image.rotation,33);assert.equal(image.crop,undefined);assert.equal(image.resource,'corrected');assert.equal(p.background.resource,'original');
 assert.deepEqual(Buffer.from(await re.source('original').read(0,png.length)),png);
 assert.deepEqual(Buffer.from(await re.source('corrected').read(0,derived.length)),derived);
 }finally{await re.close();}
}finally{await rm(dir,{recursive:true,force:true});}
console.log('PASS projective lattice, bilinear alpha, format/budget guards, aspect and exact preserved original and derived V2 reopen');
