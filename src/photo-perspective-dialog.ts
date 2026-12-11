import {errorText,t} from './i18n';
import {Modal} from 'obsidian';
import type {App} from 'obsidian';
import {checkedCrop,FULL_CROP,fullQuad,MAX_PHOTO_BYTES,perspectiveMap,perspectiveSize,warpPhotoRows,type PhotoCrop,type XY} from './photo-perspective';

type Decoded={image:CanvasImageSource;width:number;height:number;release:()=>void};
type Corrected={bytes:ArrayBuffer;width:number;height:number};
async function decodePhoto(doc:Document,blob:Blob):Promise<Decoded>{
 const win=doc.defaultView!;
 if(typeof win.createImageBitmap==='function'){
   const image=await win.createImageBitmap(blob);
   return {image,width:image.width,height:image.height,release:()=>image.close()};
 }
 const url=URL.createObjectURL(blob),image=doc.createElement('img');
 try{image.src=url;await image.decode();return{image,width:image.naturalWidth,height:image.naturalHeight,release:()=>{image.removeAttribute('src');URL.revokeObjectURL(url);}};}
 catch(error){URL.revokeObjectURL(url);throw error;}
}
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const NAMES=['左上','右上','右下','左下'];

export class PhotoPerspectiveDialog extends Modal{
 private session?:AbortController;
 constructor(app:App,private readonly crop:PhotoCrop|undefined,private readonly current:()=>boolean,private readonly source:(signal:AbortSignal)=>Promise<Blob>,private readonly replace:(data:Corrected)=>boolean){super(app);}
 onOpen(){
   this.titleEl.setText(t('校正照片透视'));
   const root=this.contentEl,doc=root.doc,win=root.win,controller=new AbortController(),signal=controller.signal;
   this.session=controller;
   root.createEl('p',{text:t('把四个角拖到照片中要拉直的区域。也可用 Tab 选角、方向键微调、Shift 加大步幅。只校正当前可见裁切，不改变对象在页面上的旋转。')});
   const status=root.createEl('p',{attr:{role:'status'}});
   status.setText(t('正在读取图片…'));
   const stage=root.createDiv('pb-perspective-stage');stage.hidden=true;
   const sourceView=stage.createEl('canvas',{attr:{'aria-label':t('当前图片裁切')}});
   const overlay=doc.createElementNS('http://www.w3.org/2000/svg','svg');overlay.setAttribute('viewBox','0 0 1000 1000');overlay.setAttribute('preserveAspectRatio','none');overlay.setAttribute('aria-hidden','true');
   const polygon=doc.createElementNS(overlay.namespaceURI,'polygon');overlay.append(polygon);stage.append(overlay);
   const previewBox=root.createDiv('pb-perspective-preview');
   previewBox.createEl('h4',{text:t('校正预览')});
   const preview=previewBox.createEl('canvas',{attr:{'aria-label':t('透视校正后的预览')}});preview.hidden=true;
   const controls=root.createDiv('pb-perspective-actions'),button=(text:string)=>controls.createEl('button',{text,attr:{type:'button'}});
   const reset=button(t('重置四角')),cancel=button(t('取消')),save=button(t('替换为校正图片'));save.addClass('mod-cta');save.disabled=true;reset.disabled=true;
   let blob:Blob|undefined,bitmap:Decoded|undefined,pixels:ImageData|undefined,quad=fullQuad(),raf:number|undefined,busy=false,usable=false;
   const corners=NAMES.map((name,i)=>stage.createEl('button',{cls:'pb-perspective-corner',text:String(i+1),attr:{type:'button','aria-label':t('{0}角',t(name))}}));
   for(const corner of corners)corner.disabled=true;
   const yieldFrame=()=>new Promise<void>(resolve=>win.setTimeout(resolve,0));
   const cleanup=()=>{
     if(raf!==undefined)win.cancelAnimationFrame(raf);
     bitmap?.release();bitmap=undefined;blob=undefined;pixels=undefined;
     sourceView.width=sourceView.height=preview.width=preview.height=1;
   };
   signal.addEventListener('abort',cleanup,{once:true});
   const suspend=(state:boolean)=>{busy=state;reset.disabled=state||!pixels;for(const corner of corners)corner.disabled=state||!pixels;save.disabled=state||!usable;};
   const render=()=>{
     raf=undefined;
     if(signal.aborted||!pixels||!bitmap||busy)return;
     corners.forEach((b,i)=>{
       const [x,y]=quad[i];b.setCssProps({left:`${x*100}%`,top:`${y*100}%`});b.setAttribute('aria-label',t('{0}角：横向 {1}%，纵向 {2}%',t(NAMES[i]),Math.round(x*100),Math.round(y*100)));
     });
     polygon.setAttribute('points',quad.map(([x,y])=>`${x*1000},${y*1000}`).join(' '));
     try{
       const c=checkedCrop(this.crop),m=perspectiveMap(quad),size=perspectiveSize(quad,bitmap.width,bitmap.height,c,true);
       preview.width=size.w;preview.height=size.h;
       const ctx=preview.getContext('2d');if(!ctx)throw Error(t('无法创建校正预览。'));
       const frame=ctx.createImageData(size.w,size.h);warpPhotoRows(pixels.data,pixels.width,pixels.height,frame.data,size.w,size.h,m,FULL_CROP,0,size.h);
       ctx.putImageData(frame,0,0);const full=perspectiveSize(quad,bitmap.width,bitmap.height,c);
       status.setText(t('校正图 {0} × {1} 像素。尚未替换原图。',full.w,full.h));usable=true;preview.hidden=false;
     }catch(error){usable=false;preview.hidden=true;status.setText(error instanceof Error?errorText(error):t('无法预览当前区域。'));}
     save.disabled=!usable;
   };
   const schedule=()=>{save.disabled=true;if(raf===undefined)raf=win.requestAnimationFrame(render);};
   const place=(i:number,next:XY)=>{quad[i]=[clamp(next[0]),clamp(next[1])];schedule();};
   corners.forEach((corner,i)=>{
     let pointer:{id:number;x:number;y:number;initial:XY}|undefined;
     const move=(e:PointerEvent)=>{
       if(pointer?.id!==e.pointerId)return;
       const r=sourceView.getBoundingClientRect(),dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
       if(r.width&&r.height)place(i,[pointer.initial[0]+dx/r.width,pointer.initial[1]+dy/r.height]);
     };
     corner.onpointerdown=e=>{
       if(pointer||busy||!pixels||e.button!==0)return;
       pointer={id:e.pointerId,x:e.clientX,y:e.clientY,initial:quad[i]};
       corner.focus({preventScroll:true});corner.setPointerCapture(e.pointerId);
     };
     corner.onpointermove=move;
     corner.onpointerup=e=>{if(e.pointerId===pointer?.id){move(e);pointer=undefined;}};
     corner.onpointercancel=()=>{pointer=undefined;};corner.onlostpointercapture=()=>{pointer=undefined;};
     corner.onkeydown=e=>{
       if(!pixels||busy)return;
       const step=e.shiftKey?.05:.01;const [x,y]=quad[i];
       if(e.key==='ArrowLeft')place(i,[x-step,y]);else if(e.key==='ArrowRight')place(i,[x+step,y]);else if(e.key==='ArrowUp')place(i,[x,y-step]);else if(e.key==='ArrowDown')place(i,[x,y+step]);else return;
       e.preventDefault();e.stopPropagation();
     };
   });
   reset.onclick=()=>{quad=fullQuad();schedule();};cancel.onclick=()=>this.close();
   save.onclick=()=>{
     if(!bitmap||!usable||busy)return;
     if(!this.current()){status.setText(t('页面或图片已经改变，请重新打开校正。'));save.disabled=true;return;}
     const image=bitmap,m=perspectiveMap(quad),crop=checkedCrop(this.crop),size=perspectiveSize(quad,image.width,image.height,crop);
     suspend(true);status.setText(t('正在生成校正图片…'));
     void(async()=>{
       const work=doc.createElement('canvas'),out=doc.createElement('canvas');
       try{
         // Draw only the cropped source bounds plus one border pixel for bilinear reads.
         const left=Math.floor(crop.x*image.width),top=Math.floor(crop.y*image.height),right=Math.min(image.width,Math.ceil((crop.x+crop.w)*image.width)+1),bottom=Math.min(image.height,Math.ceil((crop.y+crop.h)*image.height)+1);
         const x=Math.max(0,left-1),y=Math.max(0,top-1),sw=right-x,sh=bottom-y;
         work.width=sw;work.height=sh;const ctx=work.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error(t('无法读取原图。'));
         ctx.drawImage(image.image,x,y,sw,sh,0,0,sw,sh);const raw=ctx.getImageData(0,0,sw,sh);work.width=work.height=1;
         const mapped={x:(crop.x*image.width-x)/sw,y:(crop.y*image.height-y)/sh,w:crop.w*image.width/sw,h:crop.h*image.height/sh};
         out.width=size.w;out.height=size.h;const target=out.getContext('2d');if(!target)throw Error(t('无法创建校正画布。'));
         const dest=target.createImageData(size.w,size.h),step=Math.max(4,Math.floor(30_000/size.w));
         for(let row=0;row<size.h;row+=step){signal.throwIfAborted();warpPhotoRows(raw.data,sw,sh,dest.data,size.w,size.h,m,mapped,row,Math.min(size.h,row+step));if(row+step<size.h)await yieldFrame();}
         target.putImageData(dest,0,0);
         const png=await new Promise<Blob>((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(Error(t('无法生成 PNG。'))),'image/png'));
         if(png.size>MAX_PHOTO_BYTES)throw Error(t('派生图片超过 12 MiB，请缩小选区。'));
         const bytes=await png.arrayBuffer();signal.throwIfAborted();
         if(!this.current()||!this.replace({bytes,width:size.w,height:size.h})){usable=false;throw Error(t('页面或图片已经改变，未替换。'));}
         this.close();
       }catch(error){if(!signal.aborted){status.setText(error instanceof Error?errorText(error):t('无法生成校正图片。'));suspend(false);}}
       finally{work.width=work.height=out.width=out.height=1;}
     })();
   };
   cancel.focus({preventScroll:true});
   void(async()=>{
     try{
       blob=await this.source(signal);signal.throwIfAborted();
       const decoded=await decodePhoto(doc,blob);blob=undefined;
       if(signal.aborted||!this.current()){decoded.release();if(!signal.aborted)status.setText(t('页面或图片已经改变。'));return;}
       bitmap=decoded;const c=checkedCrop(this.crop),rawW=c.w*decoded.width,rawH=c.h*decoded.height;
       if(Math.min(rawW,rawH)<2)throw Error(t('当前图片裁切太小。'));
       if(Math.max(decoded.width,decoded.height)>8192||decoded.width*decoded.height>16_000_000)throw Error(t('原图片像素过大。'));
       const scale=Math.min(1,540/rawW,380/rawH);sourceView.width=Math.max(2,Math.round(rawW*scale));sourceView.height=Math.max(2,Math.round(rawH*scale));
       const ctx=sourceView.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error(t('无法读取原图。'));
       ctx.drawImage(decoded.image,c.x*decoded.width,c.y*decoded.height,rawW,rawH,0,0,sourceView.width,sourceView.height);
       pixels=ctx.getImageData(0,0,sourceView.width,sourceView.height);stage.hidden=false;suspend(false);render();
     }catch(error){if(!signal.aborted){cleanup();status.setText(error instanceof Error?errorText(error):t('无法读取原图。'));}}
   })();
 }
 onClose(){this.session?.abort();this.contentEl.empty();}
}
