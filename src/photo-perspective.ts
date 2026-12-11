/** Photo-only projective crop. Coordinates are normalized in the visible photo crop. */
export type XY=[number,number];
export type Quad=[XY,XY,XY,XY]; // clockwise: top-left, top-right, bottom-right, bottom-left
export type PhotoCrop={x:number;y:number;w:number;h:number};
export const FULL_CROP={x:0,y:0,w:1,h:1};
export const fullQuad=():Quad=>[[0,0],[1,0],[1,1],[0,1]];
export const MAX_PHOTO_BYTES=12*1024*1024;
const MAX_DECODED_PIXELS=16_000_000,MAX_EDGE=8192;
const MAX_OUTPUT_PIXELS=3_000_000,MAX_OUTPUT_EDGE=2400;
export function checkedCrop(c:PhotoCrop|undefined){
 c??=FULL_CROP;
 if(![c.x,c.y,c.w,c.h].every(Number.isFinite)||Math.min(c.x,c.y)<0||Math.min(c.w,c.h)<=0||c.x+c.w>1.000001||c.y+c.h>1.000001)throw Error('当前图片裁切无效，无法校正。');
 return {...c};
}
function checkedDimensions(width:number,height:number){
 if(Math.min(width,height)<2||Math.max(width,height)>MAX_EDGE||width*height>MAX_DECODED_PIXELS)throw Error('原图片像素过大，或尺寸无效。请导入较小的照片。');
 return {width,height};
}
export function photoDimensions(bytes:Uint8Array,mime:string){
 if(bytes.byteLength>MAX_PHOTO_BYTES)throw Error('原图片超过 12 MiB，请先缩小照片。');
 const {length}=bytes;
 if(mime==='image/png'&&length>=33&&[137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82].every((v,i)=>bytes[i]===v)){
   const view=new DataView(bytes.buffer,bytes.byteOffset,length);return checkedDimensions(view.getUint32(16),view.getUint32(20));
 }
 if(mime==='image/jpeg'&&length>=12&&bytes[0]===255&&bytes[1]===216){
   let i=2;
   while(i+3<length&&bytes[i++]===255){
     while(i+3<length&&bytes[i]===255)i++;
     const marker=bytes[i++];if(marker===0xda||marker===0xd9)break;
     const n=bytes[i]*256+bytes[i+1];if(n<2||i+n>length)break;
     if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&n>=8){
       return checkedDimensions(bytes[i+5]*256+bytes[i+6],bytes[i+3]*256+bytes[i+4]);
     }
     i+=n;
   }
 }
 throw Error('无法识别为普通 JPG 或 PNG 图片。');
}
type Homography={a:number;b:number;cx:number;d:number;e:number;cy:number;g:number;h:number};
export function perspectiveMap(q:Quad):Homography{
 for(let i=0;i<4;i++){
   const [x,y]=q[i],[bx,by]=q[(i+1)%4],[cx,cy]=q[(i+2)%4];
   if(![x,y].every(Number.isFinite)||x<0||x>1||y<0||y>1||(bx-x)*(cy-by)-(by-y)*(cx-bx)<.0001)throw Error('四角不能交叉、重叠或围成过窄的区域。');
 }
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q;
 const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3;
 const det=dx1*dy2-dx2*dy1,g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
 if(![g,h].every(Number.isFinite)||Math.min(1+g,1+h,1+g+h)<.01)throw Error('四角的透视跨度过大。');
 return {a:x1-x0+g*x1,b:x3-x0+h*x3,cx:x0,d:y1-y0+g*y1,e:y3-y0+h*y3,cy:y0,g,h};
}
export function projectPhoto(m:Homography,u:number,v:number):XY{
 const z=1+m.g*u+m.h*v;return [(m.a*u+m.b*v+m.cx)/z,(m.d*u+m.e*v+m.cy)/z];
}
export function perspectiveSize(q:Quad,sourceWidth:number,sourceHeight:number,crop:PhotoCrop,preview=false){
 perspectiveMap(q);
 const edge=(i:number,j:number)=>Math.hypot((q[i][0]-q[j][0])*sourceWidth*crop.w,(q[i][1]-q[j][1])*sourceHeight*crop.h);
 const w=(edge(0,1)+edge(3,2))/2,h=(edge(0,3)+edge(1,2))/2;
 if(Math.min(w,h)<2||![w,h].every(Number.isFinite))throw Error('选中的图片区域太小。');
 const maxEdge=preview?360:MAX_OUTPUT_EDGE,budget=preview?130_000:MAX_OUTPUT_PIXELS;
 const scale=Math.min(1,maxEdge/w,maxEdge/h,Math.sqrt(budget/(w*h)));
 return {w:Math.max(2,Math.floor(w*scale)),h:Math.max(2,Math.floor(h*scale))};
}
/** Read four neighboring pixels in premultiplied alpha space. */
export function warpPhotoRows(
 src:Uint8ClampedArray,sw:number,sh:number,dst:Uint8ClampedArray,dw:number,dh:number,m:Homography,c:PhotoCrop,start:number,end:number,
){
 for(let y=start;y<end;y++)for(let x=0;x<dw;x++){
   const u=(x+.5)/dw,v=(y+.5)/dh,z=1+m.g*u+m.h*v;
   const px=Math.max(0,Math.min(sw-1,(c.x+c.w*(m.a*u+m.b*v+m.cx)/z)*sw-.5)),py=Math.max(0,Math.min(sh-1,(c.y+c.h*(m.d*u+m.e*v+m.cy)/z)*sh-.5));
   const ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy;
   const i=4*(iy*sw+ix),j=ix+1<sw?i+4:i,k=iy+1<sh?i+4*sw:i,l=iy+1<sh?j+4*sw:j;
   const a=(1-fx)*(1-fy)*src[i+3],b=fx*(1-fy)*src[j+3],d=(1-fx)*fy*src[k+3],e=fx*fy*src[l+3],alpha=a+b+d+e,out=4*(y*dw+x);
   if(alpha>0)for(let channel=0;channel<3;channel++)dst[out+channel]=(a*src[i+channel]+b*src[j+channel]+d*src[k+channel]+e*src[l+channel])/alpha;
   dst[out+3]=alpha;
 }
}
export function replacementPhotoFrame(original:{x:number;y:number;w:number;h:number},width:number,height:number){
 const scale=Math.min(original.w/width,original.h/height);
 if(!Number.isFinite(scale)||scale<=0)throw Error('图片的显示范围无效。');
 const w=width*scale,h=height*scale;
 return {x:original.x+(original.w-w)/2,y:original.y+(original.h-h)/2,w,h,bw:w,bh:h};
}
