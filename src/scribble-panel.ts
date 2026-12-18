import {removeSurface} from './popup-motion';
import {t} from './i18n';
import {LIVE_POINT_LIMIT,LIVE_STROKE_LIMIT,type LiveInkPoint,type LiveInkStroke} from './live-ink';
import {collectLivePoints} from './scribble-capture';

type XY={x:number;y:number};
export type ScribbleInsertion={valid:()=>boolean;apply:(value:string)=>boolean};
type Options={anchor:()=>XY|undefined;target:ScribbleInsertion;label:string;
 run:(strokes:readonly LiveInkStroke[],signal:AbortSignal)=>Promise<string>;closed:()=>void;
 seed?:LiveInkStroke;review?:{label:string;go:()=>void}};
export class ScribblePanel{
 readonly root:HTMLElement;
 private readonly win:Window;
 private readonly lifecycle=new AbortController();
 private controller?:AbortController;
 private strokes:LiveInkPoint[][]=[];
 private drawing?:{id:number;points:LiveInkPoint[]};
 private readonly canvas:HTMLCanvasElement;
 private readonly preview:HTMLTextAreaElement;
 private readonly status:HTMLElement;
 private readonly ask:HTMLButtonElement;
 private readonly accept:HTMLButtonElement;
 private readonly clear:HTMLButtonElement;
 private closed=false;
 constructor(doc:Document,private readonly opts:Options){
  this.win=doc.defaultView!;
  const sig=this.lifecycle.signal;
  this.root=doc.body.createDiv({cls:'pb-popover pb-scribble-panel',attr:{role:'dialog','aria-label':t("笔尖附近的随手写")}});
  this.root.createEl('strong',{text:t("随手写")});
  this.root.createEl('p',{text:t("点击识别，仅把在这里新写的笔迹送到{0}。旧文字、页面和图片不会发送。",opts.label)});
  this.canvas=this.root.createEl('canvas',{cls:'pb-scribble-pad',attr:{'aria-label':t("在这里手写"),tabindex:'0'}});
  this.preview=this.root.createEl('textarea',{attr:{rows:'2','aria-label':t("识别结果预览"),placeholder:t("识别结果可在这里修改"),maxlength:'4000'}});
  this.preview.hidden=true;
  this.status=this.root.createDiv({attr:{role:'status','aria-live':'polite'}});
  const actions=this.root.createDiv('pb-scribble-actions');
  const button=(text:string,fn:()=>void)=>{const b=actions.createEl('button',{text,attr:{type:'button'}});b.addEventListener('click',fn,{signal:sig});return b;};
  this.ask=button(t("识别"),()=>void this.recognize());
  this.accept=button(t("使用这段文字"),()=>{const v=this.preview.value;if(v.trim()&&v.length<=4000&&opts.target.valid()&&opts.target.apply(v)){this.close();}else this.status.setText(t("文字的原位置已改变；没有写入。"));});
  this.accept.hidden=true;
  this.clear=button(t("清空笔迹"),()=>{this.strokes=[];this.drawing=undefined;this.preview.hidden=this.accept.hidden=true;this.status.setText('');this.paint();});
  if(opts.review){
   const action=opts.review;
   const b=button(action.label,()=>{if(!opts.target.valid()){this.status.setText(t("文字的原位置已改变；没有修改。"));return;}this.close();action.go();});
   b.addClass('mod-cta');
  }
  const close=button(t("关闭"),()=>this.close());
  this.root.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();this.close();}},{signal:sig});
  this.canvas.addEventListener('pointerdown',e=>{
   if(this.controller||this.drawing||e.button!==0||!['pen','mouse','touch'].includes(e.pointerType)||this.strokes.length>=LIVE_STROKE_LIMIT)return;
   if(this.strokes.reduce((n,s)=>n+s.length,0)>=LIVE_POINT_LIMIT){this.status.setText(t("笔迹太多，请分段识别。"));return;}
   e.preventDefault();e.stopPropagation();
   this.drawing={id:e.pointerId,points:[this.point(e)]};
   try{this.canvas.setPointerCapture(e.pointerId);}catch{/* Mobile may capture implicitly. */}
   this.paint();
  },{signal:sig});
  this.canvas.addEventListener('pointermove',e=>{if(this.drawing?.id===e.pointerId){
   if(!collectLivePoints(e,this.drawing.points,p=>this.point(p)))this.status.setText(t("单笔达到长度限制，请分段识别。"));
   this.paint();
  }},{signal:sig});
  this.canvas.addEventListener('pointerup',e=>{
   if(this.drawing?.id!==e.pointerId)return;
   collectLivePoints(e,this.drawing.points,p=>this.point(p));
   const room=LIVE_POINT_LIMIT-this.strokes.reduce((n,s)=>n+s.length,0);
   if(this.drawing.points.length<=room)this.strokes.push(this.drawing.points);else this.status.setText(t("笔迹太多，请先识别已有部分。"));
   this.drawing=undefined;this.preview.hidden=this.accept.hidden=true;this.paint();
  },{signal:sig});
  for(const name of ['pointercancel','lostpointercapture'] as const)this.canvas.addEventListener(name,e=>{if(this.drawing?.id===e.pointerId){this.drawing=undefined;this.paint();}},{signal:sig});
  doc.addEventListener('scroll',e=>{const node=e.target;if(!node||!('nodeType'in node)||!this.root.contains(node as Node))this.place();},{capture:true,signal:sig,passive:true});
  this.win.addEventListener('resize',()=>{this.place();this.paint();},{signal:sig});
  const viewport=this.win.visualViewport;
  viewport?.addEventListener('resize',()=>{this.place();this.paint();},{signal:sig});
  viewport?.addEventListener('scroll',()=>this.place(),{signal:sig});
  doc.addEventListener('pointerdown',e=>{const node=e.target;if(node&&'nodeType'in node&&!this.root.contains(node as Node)&&!opts.target.valid())this.close();},{capture:true,signal:sig});
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)this.close();},{signal:sig});
  if(opts.seed?.length){
   const a=opts.seed[0],box=this.canvas.getBoundingClientRect();
   const xs=opts.seed.map(p=>p.x),ys=opts.seed.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys);
   const scale=Math.min(1,Math.max(1,box.width-28)/Math.max(1,Math.max(...xs)-x),Math.max(1,box.height-28)/Math.max(1,Math.max(...ys)-y));
   this.strokes=[opts.seed.map(p=>({x:(p.x-x)*scale+12,y:(p.y-y)*scale+12,t:p.t??a.t}))];
  }
  this.place();this.paint();close.focus({preventScroll:true});
 }
 private point(e:PointerEvent){const b=this.canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(b.width,e.clientX-b.left)),y:Math.max(0,Math.min(b.height,e.clientY-b.top)),t:e.timeStamp};}
 private place(){
  const a=this.opts.anchor();if(!a||this.closed||!this.opts.target.valid()){this.close();return;}
  const vw=this.win.visualViewport,w=vw?.width??this.win.innerWidth,h=vw?.height??this.win.innerHeight,x=vw?.offsetLeft??0,y=vw?.offsetTop??0;
  const box=this.root.getBoundingClientRect(),left=Math.max(x+8,Math.min(a.x+12,x+w-box.width-8));
  const top=Math.max(y+8,Math.min(h+y-box.height-8,a.y+box.height+18<y+h?a.y+12:a.y-box.height-12));
  this.root.setCssProps({left:left+'px',top:top+'px'});
 }
 private paint(){
  if(this.closed)return;
  const box=this.canvas.getBoundingClientRect(),d=Math.min(2,this.win.devicePixelRatio||1),w=Math.max(1,Math.ceil(box.width*d)),h=Math.max(1,Math.ceil(box.height*d));
  if(w!==this.canvas.width)this.canvas.width=w;if(h!==this.canvas.height)this.canvas.height=h;
  const ctx=this.canvas.getContext('2d');
  if(ctx){
   ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w/d,h/d);ctx.lineWidth=2.3;ctx.lineJoin='round';ctx.lineCap='round';
   const ink=this.win.getComputedStyle(this.root).color;ctx.strokeStyle=ink;ctx.fillStyle=ink;
   for(const stroke of [...this.strokes,...(this.drawing?[this.drawing.points]:[])]){
    if(!stroke.length)continue;
    if(stroke.length===1){ctx.beginPath();ctx.arc(stroke[0].x,stroke[0].y,1.15,0,Math.PI*2);ctx.fill();continue;}
    ctx.beginPath();ctx.moveTo(stroke[0].x,stroke[0].y);for(const p of stroke.slice(1))ctx.lineTo(p.x,p.y);ctx.stroke();
   }
  }
  this.ask.disabled=!!this.controller||!this.strokes.length;this.clear.disabled=!!this.controller||!this.strokes.length;
 }
 private async recognize(){
  if(this.controller||!this.strokes.length||!this.opts.target.valid())return;
  const req=new AbortController();this.controller=req;this.preview.hidden=this.accept.hidden=true;this.status.setText(t("正在识别新笔迹…"));this.paint();
  try{
   const value=await this.opts.run(this.strokes,req.signal);
   if(this.closed||req.signal.aborted)return;
   if(!this.opts.target.valid()){this.status.setText(t("文字的原位置已改变；没有写入。"));return;}
   if(!value.trim()||value.length>4000){this.status.setText(t("未得到可用文字；笔迹仍保留。"));return;}
   this.preview.value=value;this.preview.hidden=this.accept.hidden=false;this.status.setText(t("检查预览后再使用。"));this.place();this.preview.focus({preventScroll:true});
  }catch(error){if(!this.closed&&!req.signal.aborted)this.status.setText(t("{0} 原笔迹仍保留，可以重试。",error instanceof Error?error.message:t("识别未完成。")));}
  finally{if(this.controller===req)this.controller=undefined;this.paint();}
 }
 close(){
  if(this.closed)return;
  this.closed=true;this.controller?.abort();this.lifecycle.abort();removeSurface(this.root);this.opts.closed();
 }
}
