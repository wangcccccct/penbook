import {t} from './i18n';
interface Sheet {sheet:HTMLElement;ui:HTMLCanvasElement}
type Options<S extends Sheet>={root:HTMLElement;panel:HTMLElement;button:HTMLButtonElement;surfaces:()=>S[];
 raster:(surface:S,signal:AbortSignal)=>Promise<HTMLCanvasElement>;choose:(color:string)=>void;ended:()=>void;failed:(err:unknown)=>void};

// A sampling session owns its pointer: one page snapshot per sheet, never one render per move.
export function pageEyedropper<S extends Sheet>(o:Options<S>){
 const doc=o.root.ownerDocument,win=doc.defaultView!,events=new AbortController(),{signal}=events;
 let surface:S|undefined,preparing:AbortController|undefined,image:HTMLCanvasElement|undefined,ctx:CanvasRenderingContext2D|null=null;
 let pointer:number|undefined,captured:HTMLElement|undefined,last:{x:number;y:number}|undefined,frame=0,commit=false;
 const lens=doc.body.createDiv({cls:'pb-picker-lens',attr:{'aria-hidden':'true'}}),glass=lens.createDiv('pb-picker-glass');
 const zoom=glass.createEl('canvas');zoom.width=zoom.height=66;glass.createSpan({cls:'pb-picker-reticle'});
 const label=lens.createDiv('pb-picker-label');lens.hidden=true;
 o.panel.addClass('pb-sampling');o.root.addClass('pb-sampling');o.button.setAttribute('aria-pressed','true');
 const status=o.panel.createDiv({cls:'pb-picker-status',attr:{role:'status'}});
 status.textContent=t("正在取色 · 松开选取，Esc 取消");
 const end=()=>{if(signal.aborted)return;events.abort();preparing?.abort();if(frame)win.cancelAnimationFrame(frame);
   if(pointer!==undefined&&captured?.hasPointerCapture?.(pointer))captured.releasePointerCapture(pointer);
   if(image)image.width=image.height=1;image=undefined;ctx=null;lens.remove();status.remove();o.root.removeClass('pb-sampling');o.panel.removeClass('pb-sampling');o.button.setAttribute('aria-pressed','false');o.ended();};
 const paint=()=>{frame=0;if(!surface||!last)return;const {x,y}=last,r=surface.sheet.getBoundingClientRect();
   if(x<r.left||x>=r.right||y<r.top||y>=r.bottom||r.width<=0||r.height<=0){lens.hidden=true;if(commit)end();return;}
   lens.hidden=false;const w=lens.offsetWidth,h=lens.offsetHeight;
   lens.style.left=Math.max(3,Math.min(win.innerWidth-w-3,x-w/2))+'px';
   lens.style.top=Math.max(3,Math.min(win.innerHeight-h-3,y>h+22?y-h-18:y+22))+'px';
   if(!image||!ctx){label.textContent='…';zoom.getContext('2d')?.clearRect(0,0,66,66);return;}
   const px=Math.min(image.width-1,Math.floor((x-r.left)*image.width/r.width)),py=Math.min(image.height-1,Math.floor((y-r.top)*image.height/r.height));
   const rgb=ctx.getImageData(px,py,1,1).data,hex='#'+Array.from(rgb.subarray(0,3),c=>c.toString(16).padStart(2,'0')).join('');
   const z=zoom.getContext('2d')!;z.clearRect(0,0,66,66);z.imageSmoothingEnabled=false;z.drawImage(image,px-5,py-5,11,11,0,0,66,66);label.textContent=hex.toUpperCase();
   if(commit){end();o.choose(hex);}
 };
 const draw=()=>{if(!frame)frame=win.requestAnimationFrame(()=>{try{paint();}catch(e){end();o.failed(e);}});};
 const hit=(e:PointerEvent)=>o.surfaces().find(s=>s.ui===e.target);
 const update=(e:PointerEvent,s:S)=>{last={x:e.clientX,y:e.clientY};if(s!==surface){
   preparing?.abort();if(image)image.width=image.height=1;image=undefined;ctx=null;surface=s;
   const ctl=preparing=new AbortController();void o.raster(s,ctl.signal).then(c=>{
     if(ctl.signal.aborted){c.width=c.height=1;return;}image=c;ctx=c.getContext('2d',{willReadFrequently:true});draw();
   },err=>{if(!ctl.signal.aborted){end();o.failed(err);}});
 }draw();};
 const consume=(e:Event)=>{e.preventDefault();e.stopImmediatePropagation();};
 const capture={capture:true,signal};
 doc.addEventListener('pointerdown',e=>{
   const s=hit(e);if(!s){if(!o.button.contains(e.target as Node)&&!o.panel.contains(e.target as Node))end();return;}
   consume(e);if(pointer!==undefined||commit||e.button!==0)return;
   pointer=e.pointerId;captured=s.ui;try{s.ui.setPointerCapture(e.pointerId);}catch{/* synthetic/missing capture */}
   update(e,s);
 },capture);
 doc.addEventListener('pointermove',e=>{
   if(commit||pointer!==undefined&&pointer!==e.pointerId)return;
   const s=pointer!==undefined?surface:hit(e);
   if(!s||pointer===undefined&&e.pointerType==='touch'){last=undefined;lens.hidden=true;return;}consume(e);update(e,s);
 },capture);
 doc.addEventListener('pointerup',e=>{if(e.pointerId!==pointer||!surface)return;consume(e);pointer=undefined;commit=true;update(e,surface);},capture);
 const cancelPointer=(e:PointerEvent)=>{if(pointer===e.pointerId){consume(e);end();}};
 doc.addEventListener('pointercancel',cancelPointer,capture);doc.addEventListener('lostpointercapture',cancelPointer,capture);
 win.addEventListener('keydown',e=>{if(e.key==='Escape'){consume(e);end();o.button.focus({preventScroll:true});}},capture);
 o.panel.addEventListener('click',e=>{if(!o.button.contains(e.target as Node))end();},capture);
 win.addEventListener('blur',end,{signal});return end;
}
