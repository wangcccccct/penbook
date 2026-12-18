import {markDialog} from './popup-motion';
import {t} from './i18n';
import {App,Modal,Notice} from 'obsidian';
import type {Crop} from './selection-png';

type Result={crop:Crop&{pixelWidth:number;pixelHeight:number};blob:Blob};
export class SelectionPngDialog extends Modal{
  private abort?:AbortController;
  private previewUrl?:string;
  constructor(app:App,private readonly valid:()=>boolean,private readonly paint:(scale:number,background:boolean,signal:AbortSignal)=>Promise<Result>,private readonly save:(blob:Blob)=>Promise<void>){super(app);}
  onOpen(){markDialog(this);
    this.titleEl.setText(t("选区导出为 PNG"));
    const root=this.contentEl,win=root.win;
    const createSelect=(name:string,options:readonly (readonly [string,string])[])=>{
      const label=root.createEl('label',{text:name});
      const input=label.createEl('select');
      for(const [value,text] of options)input.createEl('option',{value,text});
      return input;
    };
    const mode=createSelect(t("背景 "),[['overlay',t("透明（仅所选对象）")],['paper',t("含纸张或 PDF（不含未选对象）")]]);
    const scale=createSelect(t("倍率 "),[['1','1×'],['2','2×'],['3','3×'],['4','4×']]);
    const note=root.createEl('p',{text:t("含 PDF 时，裁切区域内的原始 PDF 内容也会出现在图片中。")});
    const status=root.createEl('p',{attr:{role:'status'}});
    const image=root.createEl('img',{cls:'pb-selection-png-preview',attr:{alt:t("选区 PNG 预览")}});
    image.hidden=true;
    const actions=root.createDiv('pb-selection-png-actions');
    const save=actions.createEl('button',{text:t("保存 PNG 到笔记库"),attr:{type:'button'}}),copy=actions.createEl('button',{text:t("复制图片"),attr:{type:'button'}});
    const ClipboardImage=(win as Window&{ClipboardItem?:typeof ClipboardItem}).ClipboardItem;
    const available=typeof ClipboardImage==='function'&&typeof win.navigator.clipboard?.write==='function';
    copy.hidden=!available;
    let result:Blob|undefined,saving=false;
    const pending=()=>{save.disabled=!result||saving;copy.disabled=!result;};
    const stale=()=>{result=undefined;image.hidden=true;image.removeAttribute('src');this.clearPreview();status.setText(t("当前页或选区已变更，请重新选择并预览。"));pending();};
    const refresh=async()=>{
      this.abort?.abort();const guard=new AbortController();this.abort=guard;
      result=undefined;image.hidden=true;image.removeAttribute('src');this.clearPreview();pending();
      if(!this.valid()){stale();return;}
      note.hidden=mode.value!=='paper';status.setText(t("生成预览中…"));
      try{
        const {crop,blob}=await this.paint(Number(scale.value),mode.value==='paper',guard.signal);
        if(guard.signal.aborted)return;
        if(!this.valid()){stale();return;}
        this.previewUrl=URL.createObjectURL(blob);image.src=this.previewUrl;image.hidden=false;
        status.setText(t("{0} × {1} 像素",crop.pixelWidth,crop.pixelHeight));result=blob;pending();
      }catch(error){if(!guard.signal.aborted){status.setText(error instanceof Error?error.message:t("无法生成选区图片。"));pending();}}
    };
    mode.onchange=scale.onchange=()=>void refresh();
    save.onclick=()=>{
      if(!this.valid()){stale();return;}const blob=result;if(!blob||saving)return;
      saving=true;pending();void this.save(blob).catch(error=>new Notice(error instanceof Error?error.message:t("保存选区图片失败。"))).finally(()=>{saving=false;pending();});
    };
    copy.onclick=()=>{
      if(!this.valid()){stale();return;}const blob=result;if(!blob||!available)return;
      // Use a complete Blob and a direct user gesture; copying never triggers file writes.
      try{void win.navigator.clipboard.write([new ClipboardImage({'image/png':blob})]).then(()=>new Notice(t("选区图片已复制。")),()=>new Notice(t("无法访问系统剪贴板，请改用保存 PNG。")));}
      catch{new Notice(t("无法访问系统剪贴板，请改用保存 PNG。"));}
    };
    void refresh();
  }
  private clearPreview(){if(this.previewUrl)URL.revokeObjectURL(this.previewUrl);this.previewUrl=undefined;}
  onClose(){this.abort?.abort();this.clearPreview();this.contentEl.empty();}
}
