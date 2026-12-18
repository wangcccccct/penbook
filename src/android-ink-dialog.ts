import {t} from './i18n';
import {App,Modal,Platform,SecretComponent} from 'obsidian';
import {androidInkBase,androidInkHealth,androidInkCapabilities,androidInkRecognizeText,canUseAndroidInk,
 type AndroidInkCapabilities,type AndroidInkDevice,type AndroidInkRuntime,type AndroidInkStroke} from './android-ink';
import {androidInkDevice,browserAndroidInkRuntime,isAndroidInkModel,loadAndroidInkPrefs,normalizeAndroidDevicePrefs,saveAndroidInkPrefs,
 type AndroidDeviceInkPrefs} from './android-ink-device';

type RuntimeTools={device?:AndroidInkDevice;runtime?:(win:Window)=>AndroidInkRuntime};
type SettingsTools=RuntimeTools&{externalGestureConfigured?:()=>boolean;onSaved?:(prefs:AndroidDeviceInkPrefs)=>void};
const msg=(e:unknown)=>e instanceof Error&&e.name==='AndroidInkError'?e.message:t("操作失败。请检查 Android 伴侣及当前配对设置。");
const btn=(host:HTMLElement,text:string,action:()=>void,cls?:string)=>{const b=host.createEl('button',{text,cls,attr:{type:'button'}});b.addEventListener('click',action);return b;};
const field=(host:HTMLElement,label:string,val:string,onEdit:(text:string)=>void)=>{
 const group=host.createEl('label',{text:label});const input=group.createEl('input',{attr:{type:'text',autocomplete:'off',spellcheck:'false',autocapitalize:'none',maxlength:'180'}});input.value=val;input.addEventListener('input',()=>onEdit(input.value));return input;
};
const check=(host:HTMLElement,label:string,val:boolean,onEdit:(enabled:boolean)=>void)=>{
 const wrap=host.createEl('label');const input=wrap.createEl('input',{attr:{type:'checkbox'}});input.checked=val;wrap.createSpan({text:label});input.addEventListener('change',()=>onEdit(input.checked));return input;
};
function localDevice(t:RuntimeTools){return t.device??androidInkDevice(Platform);}
function runtime(app:App,host:HTMLElement,t:RuntimeTools){return t.runtime?.(host.win)??browserAndroidInkRuntime(app,host.win);}
function maybeOrigin(host:HTMLElement){
 // Display precisely the host runtime string (even opaque); never assume it is
 // the Origin on the actual Android network request. Companion observes that.
 return host.ownerDocument.location.origin;
}
export class AndroidInkSettingsDialog extends Modal{
 private controller?:AbortController;
 private status?:HTMLElement;
 private owner?:Document;
 private readonly onHidden=()=>{if(this.owner?.hidden)this.controller?.abort();};
 private checking=false;
 private draft:AndroidDeviceInkPrefs;
 constructor(app:App,private readonly tools:SettingsTools={}){super(app);this.draft=loadAndroidInkPrefs(app);}
 onOpen(){this.modalEl?.classList.add('pb-dialog-surface');
  this.owner=this.contentEl.ownerDocument;this.owner.addEventListener('visibilitychange',this.onHidden);
  this.titleEl.setText(t("Android ML Kit 伴侣"));
  const root=this.contentEl;
  root.createEl('p',{text:t("只与本 Android 设备上、由你启动的 127.0.0.1 伴侣连接。先在伴侣选好并安装所需模型，再配对；这里不会自动下载模型。")});
  root.createEl('p',{text:t("请仅批准伴侣实际观察到的 Obsidian 网页来源。当前界面显示的来源：{0}",maybeOrigin(root))});
  const edit=root.createDiv('pb-android-ink-settings');
  const isAndroid=localDevice(this.tools)==='android';if(!isAndroid)root.createEl('p',{text:t("此设备不是 Android；可以查看此项，但不能启用或测试 Android 伴侣。")});
  const changed=()=>{if(this.controller)this.controller.abort();this.status?.setText(t("尚未应用更改。"));};
  check(edit,t("在这台 Android 设备开启伴侣识别"),this.draft.enabled,v=>{this.draft.enabled=v;changed();}).disabled=!isAndroid;
  field(edit,t("Android ML Kit 伴侣 Base URL"),this.draft.url,v=>{this.draft.url=v;changed();}).disabled=!isAndroid;
  const secretArea=edit.createDiv();secretArea.createEl('p',{text:t("在 Obsidian 密钥库选择伴侣当前会话的配对密钥。这里只记密钥条目。")});
  const secret=new SecretComponent(this.app,secretArea).setValue(this.draft.keyRef).onChange(v=>{this.draft.keyRef=v;changed();});if(!isAndroid)secret.setDisabled(true);
  field(edit,t("文字模型 ID"),this.draft.recognitionLocale,v=>{this.draft.recognitionLocale=v;changed();}).disabled=!isAndroid;
  field(edit,t("涂划模型 ID（留空由伴侣选择）"),this.draft.gestureLocale??'',v=>{this.draft.gestureLocale=v||undefined;changed();}).disabled=!isAndroid;
  check(edit,t("用 Android 伴侣判断涂划"),this.draft.externalScratch,v=>{this.draft.externalScratch=v;changed();}).disabled=!isAndroid;
  edit.createEl('p',{text:t("此选项开启后，碰到可擦内容的普通新笔划也可能发送给本机伴侣判断；已有笔迹和文字不会发送。若同时启用了外部 iink 涂划，两者都不接收此笔，原笔迹保留。")});
  if(this.tools.externalGestureConfigured?.())edit.createEl('p',{text:t("当前已配置外部 iink 涂划；同时开启两个选项不会自动把笔迹送给任一服务。"),attr:{role:'status'}});
  this.status=root.createEl('p',{attr:{role:'status','aria-live':'polite'}});
  const actions=root.createDiv('pb-android-ink-actions');
  btn(actions,t("取消"),()=>this.close());
  const test=btn(actions,t("测试连接和模型"),()=>{void this.test(test);});test.disabled=!isAndroid;
  btn(actions,t("应用设置"),()=>{
   try{
    if(!isAndroid)return;
    const next=this.validated(false);this.controller?.abort();
    const saved=saveAndroidInkPrefs(this.app,next);this.tools.onSaved?.(saved);this.close();
   }catch(e){this.status?.setText(e instanceof Error?e.message:t("无法保存设置。"));}
  },'mod-cta').disabled=!isAndroid;
 }
 private validated(test:boolean):AndroidDeviceInkPrefs{
  if(this.draft.url.trim())androidInkBase(this.draft.url);
  if(!isAndroidInkModel(this.draft.recognitionLocale)||this.draft.gestureLocale&&!isAndroidInkModel(this.draft.gestureLocale,true))throw Error(t("模型 ID 格式错误。涂划模型需以 -x-gesture 结尾。"));
  const prefs=normalizeAndroidDevicePrefs(this.draft);
  if((this.draft.enabled||test)&&!prefs.enabled)throw Error(t("请开启伴侣识别、填写本机端口并选择配对密钥。"));
  return prefs;
 }
 private async test(button:HTMLButtonElement){
  if(this.checking||localDevice(this.tools)!=='android'||this.owner?.hidden)return;
  let prefs:AndroidDeviceInkPrefs;
  try{prefs=this.validated(true);}catch(e){this.status?.setText(e instanceof Error?e.message:t("无法测试。"));return;}
  const config={prefs,device:'android' as const,signal:undefined as AbortSignal|undefined};
  const ctl=new AbortController();this.controller=ctl;config.signal=ctl.signal;
  this.checking=true;button.disabled=true;this.status?.setText(t("正在验证本机伴侣…"));
  try{
   const r=runtime(this.app,this.contentEl,this.tools);
   await androidInkHealth(config,r);
   if(ctl.signal.aborted||this.contentEl.ownerDocument!==this.owner||this.owner?.hidden)return;
   const caps=await androidInkCapabilities(config,r);
   if(!ctl.signal.aborted&&this.contentEl.ownerDocument===this.owner)this.status?.setText(this.describe(caps,prefs));
  }catch(e){if(!ctl.signal.aborted)this.status?.setText(msg(e));}
  finally{if(this.controller===ctl)this.controller=undefined;this.checking=false;button.disabled=false;}
 }
 private describe(caps:AndroidInkCapabilities,prefs:AndroidDeviceInkPrefs){
  const status=(id:string,models:AndroidInkCapabilities['textModels'])=>models.find(m=>m.id===id)?.state==='ready'?t("已就绪"):models.some(m=>m.id===id)?t("未下载"):t("未报告此模型");
  const g=prefs.gestureLocale?status(prefs.gestureLocale,caps.gestureModels):caps.gestureModels.some(m=>m.state==='ready')?t("至少一个模型就绪"):t("未报告已就绪的模型");
  return t("已配对。文字 {0}：{1}；涂划：{2}。不支持数学识别。",prefs.recognitionLocale,status(prefs.recognitionLocale,caps.textModels),g);
 }
 onClose(){this.controller?.abort();this.owner?.removeEventListener('visibilitychange',this.onHidden);this.contentEl.empty();}
}
type TextTools=RuntimeTools&{
 /** Stable snapshot of already validated, explicit selected ink. */
 prefs:AndroidDeviceInkPrefs; strokes:readonly AndroidInkStroke[];
 isCurrent:()=>boolean; signal?:AbortSignal;
 /** Insert only the literal text; host rechecks source identity and Undo. */
 apply:(literal:string)=>void|Promise<void>;
};
export class AndroidInkTextDialog extends Modal{
 private readonly strokes:AndroidInkStroke[];
 private readonly prefs:AndroidDeviceInkPrefs;
 private owner?:Document;
 private controller?:AbortController;
 private readonly cancel=()=>this.close();
 private readonly hidden=()=>{if(this.owner?.hidden)this.cancel();};
 constructor(app:App,private readonly tools:TextTools){
  super(app);
  this.strokes=tools.strokes.map(s=>({x:[...s.x],y:[...s.y]})); // never fabricate/forward private sample timings from a selection
  this.prefs={...tools.prefs};
 }
 private current(){
  return this.owner===this.contentEl.ownerDocument&&!this.owner?.hidden&&!this.tools.signal?.aborted&&this.tools.isCurrent();
 }
 onOpen(){this.modalEl?.classList.add('pb-dialog-surface');
  this.owner=this.contentEl.ownerDocument;this.owner.addEventListener('visibilitychange',this.hidden);this.tools.signal?.addEventListener('abort',this.cancel,{once:true});
  this.titleEl.setText(t("Android 本机手写转文字"));
  const root=this.contentEl;
  const destination=canUseAndroidInk(this.prefs,localDevice(this.tools))?normalizeAndroidDevicePrefs(this.prefs).url:'';
  if(!destination||!this.current()||!this.strokes.length){root.createEl('p',{text:t("Android 伴侣未配置或选区已失效。")});btn(root,t("关闭"),()=>this.close());return;}
  root.createEl('p',{text:t("把已选中的 {0} 条笔迹坐标加密发送到这台设备上的 {1}，由 {2} 识别。不会发送文件名、文字或其他笔迹；结果先预览，不会自动替换。",this.strokes.length,destination,this.prefs.recognitionLocale)});
  const status=root.createEl('p',{attr:{role:'status','aria-live':'polite'}});
  const actions=root.createDiv('pb-android-ink-actions');btn(actions,t("取消"),()=>this.close());
  const go=btn(actions,t("发送选中笔迹"),()=>{void this.submit(go,status);},'mod-cta');
 }
 private async submit(button:HTMLButtonElement,status:HTMLElement){
  if(this.controller||!this.current())return;
  const ctl=new AbortController();this.controller=ctl;button.disabled=true;status.setText(t("正在本机识别…"));
  try{
   const r=runtime(this.app,this.contentEl,this.tools);
   const result=await androidInkRecognizeText({prefs:this.prefs,device:localDevice(this.tools),locale:this.prefs.recognitionLocale,strokes:this.strokes,signal:ctl.signal},r);
   if(!this.current()||ctl.signal.aborted)return;
   this.contentEl.empty();this.contentEl.createEl('p',{text:t("识别结果（尚未替换）")});
   const preview=this.contentEl.createEl('textarea',{attr:{readonly:'',rows:'5','aria-label':t("识别结果")}});preview.value=result.text;
   const feedback=this.contentEl.createEl('p',{attr:{role:'status'}});
   const actions=this.contentEl.createDiv('pb-android-ink-actions');btn(actions,t("保留原笔迹"),()=>this.close());
   const insert=btn(actions,t("以文字替换选中笔迹"),()=>{
    if(!this.current()||ctl.signal.aborted||insert.disabled)return;
    insert.disabled=true;
    void Promise.resolve().then(()=>{if(!this.current()||ctl.signal.aborted)return;return this.tools.apply(result.text);}).then(()=>this.close(),()=>{if(this.current()){insert.disabled=false;feedback.setText(t("无法插入，请检查原选区和页面。"));}});
   },'mod-cta');
  }catch(e){if(this.current()&&!ctl.signal.aborted){status.setText(msg(e));button.disabled=false;this.controller=undefined;}}
 }
 onClose(){
  this.controller?.abort();this.owner?.removeEventListener('visibilitychange',this.hidden);
  this.tools.signal?.removeEventListener('abort',this.cancel);this.contentEl.empty();
 }
}
