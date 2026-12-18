import {t} from './i18n';
import {Modal,Platform,SecretComponent} from 'obsidian';
import type {App} from 'obsidian';
import {eligibleDevice,IINK_OFF,IinkIssue,iinkEndpoint,recognizeSelection,type IinkAuth,type IinkMode,type IinkPrefs,type IinkTask} from './iink-core';
import {browserIinkRuntime,iinkDevice,loadIinkPrefs,normalizeDeviceIink,saveIinkPrefs} from './iink-device';
import type {Page} from './model';

type GetSelection=()=>{page:Pick<Page,'items'|'width'|'height'>;selected:ReadonlySet<string>}|undefined;
const failure=(error:unknown)=>error instanceof IinkIssue?error.message:t("识别未完成，没有改动笔迹。");
const STALE=t("页、选区或设备设置已变化。请关闭窗口，重新选择笔迹。");
const button=(root:HTMLElement,text:string)=>root.createEl('button',{text,attr:{type:'button'}});
const checkbox=(root:HTMLElement,text:string,checked:boolean)=>{
 const label=root.createEl('label');label.addClass('pb-iink-check');
 const el=label.createEl('input',{attr:{type:'checkbox'}});el.checked=checked;label.createSpan({text});return el;
};
const field=(root:HTMLElement,title:string)=>{const line=root.createEl('label',{cls:'pb-iink-field'});line.createSpan({text:title});return line;};
const dropdown=(root:HTMLElement,title:string,entries:readonly (readonly [string,string])[],current:string)=>{
 const el=field(root,title).createEl('select');for(const [value,text] of entries)el.createEl('option',{text,value});el.value=current;return el;
};
const actions=(root:HTMLElement)=>root.createDiv('pb-iink-actions');

export class IinkSettingsDialog extends Modal{
 onOpen(){this.modalEl?.classList.add('pb-dialog-surface');
   this.titleEl.setText(t("设备外部笔迹识别"));
   const initial=loadIinkPrefs(this.app),root=this.contentEl;
   root.createEl('p',{text:t("只在此设备这个保管库生效。设置和密钥不会通过 Penbook 写入笔记或插件数据文件。填写、开启或保存设置不会连接服务。")});
   const enabled=checkbox(root,t("在这台设备使用外部笔迹识别"),initial.enabled);
   const ios=checkbox(root,t("在 iPhone 和 iPad 上开启（额外许可）"),initial.allowIOS);
   const url=field(root,t("MyScript 兼容 Base URL（HTTPS）")).createEl('input',{attr:{type:'url',autocomplete:'off',spellcheck:'false',placeholder:'https://…',maxlength:'1000'}});
   url.value=initial.url;
   const mode=dropdown(root,t("服务接口"),[['recognizer','iink Recognizer REST'],['legacy',t("兼容旧版 Batch")]],initial.mode);
   const language=field(root,t("文字识别语言")).createEl('input',{attr:{type:'text',placeholder:'zh_CN',maxlength:'5',autocomplete:'off',spellcheck:'false'}});
   language.value=initial.language;
   const auth=dropdown(root,t("认证"),[['unset',t("选择认证方式")],['none',t("不使用认证")],['bearer','Bearer'],['myscript',t("MyScript 应用密钥和 HMAC 密钥")]],initial.auth.method);
   const keys=root.createDiv('pb-iink-secret-refs');
   let bearer=initial.auth.method==='bearer'?initial.auth.tokenRef:'',appRef=initial.auth.method==='myscript'?initial.auth.appRef:'',hmac=initial.auth.method==='myscript'?initial.auth.hmacRef:'';
   const key=(title:string,ref:string,change:(value:string)=>void)=>{
     const group=keys.createEl('fieldset');group.createEl('legend',{text:title});
     new SecretComponent(this.app,group).setValue(ref).onChange(change);
   };
   const refreshAuth=()=>{
     keys.empty();
     if(auth.value==='bearer')key(t("选择 Bearer 密钥"),bearer,v=>bearer=v);
     else if(auth.value==='myscript'){key(t("选择应用密钥"),appRef,v=>appRef=v);key(t("选择 HMAC 密钥"),hmac,v=>hmac=v);}
   };
   const behavior=root.createEl('details');behavior.createEl('summary',{text:t("可选：外部涂划判断")});
   const gesture=checkbox(behavior,t("用外部接口判断新的涂划（默认关闭）"),initial.externalScratch);
   behavior.createEl('p',{text:t("接入后，一条新的笔划命中可擦除内容时，可将该笔划坐标发往上述服务判断；普通笔划也可能发送。还需开启相应的涂划擦除或涂划删除文本。不会发送已有笔迹或文字。如同时开启 Android 伴侣判断，两种服务都不会接收涂划。此处只保存选项。")});
   const target=root.createEl('p',{attr:{role:'status'}});
   const refreshTarget=()=>{
     const compatible=mode.value!=='legacy';gesture.disabled=!compatible;
     try{target.setText(t("目标服务：{0}",iinkEndpoint(url.value,mode.value as IinkMode).origin));}
     catch{target.setText(t("填写并检查 HTTPS 服务地址；不预填服务商。"));}
   };
   auth.onchange=refreshAuth;mode.onchange=refreshTarget;url.oninput=refreshTarget;refreshAuth();refreshTarget();
   root.createEl('p',{text:t("服务需接受 HTTPS 证书、实际请求来源（Origin）和对应认证头。页面来源：{0}；实际 Origin 以服务端收到的请求头为准。",root.win.location.origin)});
   const status=root.createEl('p',{attr:{role:'alert'}});
   const controls=actions(root),cancel=button(controls,t("取消")),save=button(controls,t("保存设备设置"));save.addClass('mod-cta');
   cancel.onclick=()=>this.close();save.onclick=()=>{
     const currentMode=mode.value as IinkMode,l=language.value.trim()||IINK_OFF.language;
     const authentication:IinkAuth=auth.value==='bearer'?{method:'bearer',tokenRef:bearer}:auth.value==='myscript'?{method:'myscript',appRef,hmacRef:hmac}:auth.value==='none'?{method:'none'}:{method:'unset'};
     const candidate={url:url.value.trim(),auth:authentication,language:l,mode:currentMode,enabled:enabled.checked,allowIOS:ios.checked,externalScratch:gesture.checked&&!gesture.disabled};
     if(!/^[a-z]{2}_[A-Z]{2}$/.test(l)){status.setText(t("请输入类似 zh_CN 或 en_US 的语言代码。"));return;}
     if(candidate.url)try{iinkEndpoint(candidate.url,currentMode);}catch(error){status.setText(failure(error));return;}
     if(candidate.enabled&&!normalizeDeviceIink(candidate).enabled){status.setText(t("开启前请填写地址并明确选择认证方式；需要密钥时请从 Obsidian 密钥中选择。"));return;}
     if(candidate.externalScratch&&!normalizeDeviceIink(candidate).externalScratch){status.setText(t("使用外部涂划前需要已配置的 Recognizer 服务及认证方式。"));return;}
     try{saveIinkPrefs(this.app,candidate);this.close();}
     catch{status.setText(t("无法保存设备设置。"));}
   };
 }
 onClose(){this.contentEl.empty();}
}
export class IinkSelectionDialog extends Modal{
 private controller?:AbortController;
 constructor(app:App,private readonly task:IinkTask,private readonly prefs:IinkPrefs,private readonly count:number,private readonly current:GetSelection,private readonly replace:(text:string)=>boolean){super(app);}
 onOpen(){this.modalEl?.classList.add('pb-dialog-surface');
   this.titleEl.setText(this.task==='Math'?t("外部数学识别"):t("外部手写转文本"));
   const root=this.contentEl,host=iinkEndpoint(this.prefs.url,this.prefs.mode).origin;
   root.createEl('p',{text:t("将 {0} 条所选笔迹的坐标发送到 {1}。不发送笔记名称、页面背景、其他笔迹、既有文字或附件。服务方的数据保留由服务方决定。",this.count,host)});
   root.createEl('p',{text:t("先预览，之后由你决定是否替换；识别失败不会改动笔记。")});
   const status=root.createEl('p',{attr:{role:'status'}});
   const preview=root.createEl('pre',{cls:'pb-iink-preview',attr:{'aria-label':this.task==='Math'?t("LaTeX 预览"):t("文字预览")}});preview.hidden=true;
   const controls=actions(root),cancel=button(controls,t("取消")),send=button(controls,t("发送识别")),replace=button(controls,this.task==='Math'?t("以 LaTeX 文本替换"):t("以文字替换"));
   send.addClass('mod-cta');replace.hidden=true;
   let result:string|undefined;
   const context=()=>{
     const device=iinkDevice(Platform),prefs=loadIinkPrefs(this.app);
     return eligibleDevice(prefs,device)&&JSON.stringify(prefs)===JSON.stringify(this.prefs)?{device,selection:this.current()}:undefined;
   };
   cancel.onclick=()=>this.close();
   send.onclick=()=>{
     if(send.disabled)return;send.disabled=true;status.setText(t("正在识别…"));
     void(async()=>{
       const valid=context();if(!valid?.selection){status.setText(STALE);return;}
       const controller=new AbortController();this.controller=controller;
       try{
         const output=await recognizeSelection({...valid.selection,device:valid.device,prefs:this.prefs,task:this.task,signal:controller.signal},browserIinkRuntime(this.app,root.win));
         if(controller.signal.aborted)return;
         if(!context()?.selection){status.setText(STALE);return;}
         result=output.text;preview.setText(result);preview.hidden=false;replace.hidden=false;replace.addClass('mod-cta');
         status.setText(t("识别完成。确认替换前，笔迹仍保留。"));
       }catch(error){if(!controller.signal.aborted)status.setText(failure(error));}
     })();
   };
   replace.onclick=()=>{
     if(result===undefined||replace.disabled)return;
     replace.disabled=true;
     if(!context()?.selection||!this.replace(result)){status.setText(STALE);return;}
     this.close();
   };
   cancel.focus({preventScroll:true});
 }
 onClose(){this.controller?.abort();this.contentEl.empty();}
}
