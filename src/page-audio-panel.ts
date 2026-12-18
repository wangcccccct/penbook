import {removeSurface} from './popup-motion';
import {t} from './i18n';
import {audioMediaOptions,type AudioError,type AudioWindow,PageRecorder,readForLocalPlayback} from './page-audio';
import {PageAudioSession,pageRecordings,PAGE_AUDIO_MAX_RECORDINGS,type PageAudioTarget} from './page-audio-session';

type Adapter = ConstructorParameters<typeof PageAudioSession>[1] & {
 notice:(message:string)=>void;
 removeReference:(page:PageAudioTarget,id:string)=>void;
 close:()=>void;
};
const failures:Record<AudioError,string>={unsupported:'此设备没有可用的录音格式。',permission:'无法使用麦克风，请检查 Obsidian 的权限和输入设备。',capture:'录音中断，未保存文件。',empty:'没有录到可保存的音频。','too-large':'录音超过大小限制，未保存文件。',timeout:'没有收到最终音频，未保存文件。'};
const elapsed=(ms:number)=>{const s=Math.floor(ms/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
export class PageAudioPanel {
 readonly el:HTMLElement;
 private readonly win:AudioWindow;
 readonly owner:Document;
 private readonly recorder?:PageRecorder;
 private readonly session?:PageAudioSession;
 private player?:HTMLAudioElement;
 private controls?:HTMLElement;
 private url?:string;
 private timer?:number;
 private playingRequest=0;
 private savedPending=false;
 private disposed=false;
 private readonly onVisibility=()=>{if(this.owner.hidden||this.el.ownerDocument!==this.owner)this.adapter.close();};
 private readonly onPageHide=()=>this.adapter.close();
 readonly page:PageAudioTarget;
 readonly body:HTMLElement;
 constructor(host:HTMLElement,page:PageAudioTarget,private readonly adapter:Adapter){
  this.owner=host.ownerDocument;
  this.win=(this.owner.defaultView??host.win) as AudioWindow;
  this.page=page;
  this.el=host.createEl('section',{cls:'pb-local-audio',attr:{'aria-label':t("页面录音")}});
  const header=this.el.createDiv('pb-audio-head');
  header.createEl('strong',{text:t("页面录音")});
  this.btn(header,t("关闭"),()=>this.adapter.close());
  this.body=this.el.createDiv('pb-audio-body');
  const media=audioMediaOptions(this.win);
  if(media){
   const request=media.request;
   this.recorder=new PageRecorder({...media,request:async()=>{
    if(!this.valid())throw Error(t("笔记本窗口已更改。"));
    const stream=await request();
    if(!this.valid()){for(const t of stream.getTracks())t.stop();throw Error(t("笔记本窗口已更改。"));}
    return stream;
   }},()=>this.render());
   this.session=new PageAudioSession(this.recorder,adapter);
  }
  this.owner.addEventListener('visibilitychange',this.onVisibility);
  this.win.addEventListener('pagehide',this.onPageHide);
  this.render();header.querySelector('button')?.focus({preventScroll:true});
 }
 private btn(host:HTMLElement,label:string,fn:()=>void|Promise<void>){
  const b=host.createEl('button',{text:label,attr:{type:'button'}});
  b.addEventListener('click',()=>{try{void Promise.resolve(fn()).catch(e=>{this.adapter.notice(e instanceof Error?e.message:t("录音操作失败。"));});}catch(e){this.adapter.notice(e instanceof Error?e.message:t("录音操作失败。"));}});
  return b;
 }
 private valid(){return !this.disposed&&this.el.isConnected&&this.el.ownerDocument===this.owner&&!this.owner.hidden&&this.adapter.current()===this.page;}
 private releasePlayer(){
  this.playingRequest++;this.session?.stopPlayback();
  if(this.player){this.player.pause();this.player.removeAttribute('src');this.player.load();this.player.remove();this.player=undefined;}
  this.controls?.remove();this.controls=undefined;
  if(this.url){this.win.URL.revokeObjectURL(this.url);this.url=undefined;}
 }
 private playerFor(blob:Blob,durationMs:number){
  this.releasePlayer();
  if(!this.valid())return;
  this.url=this.win.URL.createObjectURL(blob);
  const controls=this.body.createDiv('pb-audio-play');this.controls=controls;
  this.player=controls.createEl('audio',{attr:{controls:'',preload:'none','aria-label':t("录音播放器")}});
  const player=this.player;player.src=this.url;
  player.addEventListener('play',()=>{if(!this.valid())this.adapter.close();});
  player.addEventListener('timeupdate',()=>{if(!this.valid())this.adapter.close();});
  // Unfinalized WebM can report Infinity even on Chromium; captured length is
  // shown independently. Explicit user actions alone start decoding.
  controls.createSpan({text:elapsed(durationMs)});
  this.btn(controls,t("关闭播放器"),()=>this.releasePlayer());
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;
  this.owner.removeEventListener('visibilitychange',this.onVisibility);
  this.win.removeEventListener('pagehide',this.onPageHide);
  this.releasePlayer();if(this.timer!==undefined)this.win.clearInterval(this.timer);this.timer=undefined;
  removeSurface(this.el);this.session?.detach();
 }
 private render(){
  if(this.timer!==undefined)this.win.clearInterval(this.timer);this.timer=undefined;
  if(this.disposed||!this.el.isConnected)return;
  if(this.el.ownerDocument!==this.owner){this.adapter.close();return;}
  this.releasePlayer();this.body.empty();
  this.body.createEl('p',{cls:'pb-audio-info',text:t("录音单独保存到此资料库根目录的 Penbook Audio。不会随 .penbook 或 PDF 导出；资料库的同步设置可能同步此文件。")});
  const section=this.body.createDiv('pb-audio-actions');
  const state=this.recorder?.state;
  if(state==='requesting'){
   section.createSpan({text:t("等待麦克风权限…"),attr:{role:'status'}});
   this.btn(section,t("取消"),()=>this.session?.detach());
  }else if(state==='recording'){
   const recordStatus=section.createSpan({cls:'pb-audio-recording',text:t("正在录音"),attr:{role:'status'}});
   const timer=section.createEl('time',{text:elapsed(this.recorder?.elapsedMs??0)});
   this.timer=this.win.setInterval(()=>{if(!this.valid())this.adapter.close();else timer.setText(elapsed(this.recorder?.elapsedMs??0));},300);
   recordStatus.setAttribute('aria-label',t("正在录音，最多十五分钟"));
   this.btn(section,t("停止录音"),()=>this.session?.stop());
   this.btn(section,t("取消录音"),()=>this.session?.detach());
  }else if(state==='stopping'){
   section.createSpan({text:t("正在收尾…"),attr:{role:'status'}});
   this.btn(section,t("取消"),()=>this.session?.detach());
  }else if(state==='ready'&&this.recorder?.ready&&this.session){
   const draft=this.recorder.ready,session=this.session;
   section.createSpan({text:t("待保存 · {0}",elapsed(draft.durationMs))});
   this.btn(section,t("预览录音"),()=>this.playerFor(draft.blob,draft.durationMs));
   const save=this.btn(section,this.savedPending?t("正在保存…"):t("保存到本页"),async()=>{
    if(!this.valid()||this.savedPending)return;
    this.savedPending=true;save.disabled=true;
    try{const ref=await session.save();if(ref)this.adapter.notice(t("录音已保存：{0}",ref.path));}
    finally{this.savedPending=false;if(this.valid())this.render();}
   });
   save.disabled=this.savedPending||!!this.page.locked;
   const cancel=this.btn(section,t("放弃录音"),()=>session.detach());cancel.disabled=this.savedPending;
  }else{
   if(this.recorder?.error)section.createSpan({text:t(failures[this.recorder.error]),attr:{role:'alert'}});
   if(this.page.locked)section.createSpan({text:t("页面已锁定，只能播放已有录音。")});
   else if(!this.session)section.createSpan({text:t("当前 Obsidian 环境不支持录音。")});
   else this.btn(section,t("开始录音"),async()=>{if(this.valid())await this.session?.record();}).disabled=pageRecordings(this.page).length>=PAGE_AUDIO_MAX_RECORDINGS;
  }
  const clips=pageRecordings(this.page);if(!clips.length)return;
  const list=this.body.createEl('ul',{cls:'pb-audio-list','attr':{'aria-label':t("本页已有录音")}});
  for(const ref of clips){
   const row=list.createEl('li',{cls:'pb-audio-row'});
   row.createSpan({text:`${new Date(ref.createdAt).toLocaleString()} · ${elapsed(ref.durationMs)}`});
   this.btn(row,t("打开播放器"),async()=>{
    if(!this.valid())return;
    this.releasePlayer();const request=++this.playingRequest;
    const blob=this.session?await this.session.loadForPlayback(ref.id):await readForLocalPlayback(ref,(path,bytes)=>this.adapter.read(path,bytes));
    if(request!==this.playingRequest||!this.valid())return;
    if(!blob){this.adapter.notice(t("找不到或无法读取录音附件：{0}",ref.path));return;}
    this.playerFor(blob,ref.durationMs);
   });
   if(!this.page.locked)this.btn(row,t("移除此页关联"),()=>{if(this.valid()&&!this.savedPending){this.adapter.removeReference(this.page,ref.id);this.adapter.notice(t("关联已移除；录音文件仍保留。"));this.render();}});
  }
 }
}
