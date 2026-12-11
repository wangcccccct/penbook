import {registerEmptyTabAction,type EmptyTabTarget} from './empty-tab';
import * as Obsidian from 'obsidian';
import {errorText,setLocaleSource,t} from './i18n';
import { datedPlannerWizard } from './dated-planner-dialog';
import {normalizeShapeFillStyle,type ShapeFillStyle} from './shape-style';
import {copyInkProfile,readInkPresets,type InkPreset} from './ink-presets';
import {normalizeToolbar,type ToolbarPreferences} from './writing-toolbar';
import {normalizeWritingLines,type WritingLineSettings} from './writing-zoom';
import {defaultLassoFilters,lassoFiltersOf,lassoModeOf,type LassoFilters,type LassoMode} from './lasso-options';
import {issues,issueLabels,type Issue} from './diagnostics';
import {backend,desktop,full,metadata,initializeDesktop} from './storage-v2/bridge';
import { Plugin, PluginSettingTab, Notice, TFile, normalizePath, Modal, Platform, type Setting, type SettingDefinitionItem } from 'obsidian';
import { newBook, Notebook, Paper, Pen, InkProfile } from './model';
import { localizedPaperNames, notebookWizard, PAPER_NAMES } from './templates';
import { PRESET_COLORS } from './palette';
import { pickFile } from './dialogs';
import { PenbookView, VIEW_TYPE } from './view';
import { icon, registerIcons } from './icons';
import { SHORTCUTS, shortcutHint } from './shortcuts';
import { SelectionClipboard } from './selection-clipboard';
import {Library} from './library';
import {IinkSettingsDialog} from './iink-dialog';
import {AndroidInkSettingsDialog} from './android-ink-dialog';
import {iinkDevice,loadIinkPrefs} from './iink-device';
import {useExternalScratch} from './iink-core';
import {normalizeLibraryState,recordLibraryOpen,recordLibraryTerm,remapLibraryPath,type LibraryState} from './library-state';

export interface Preferences {
  folder:string; paper:Paper; penColor:string; penWidth:number; pressure:number; fingerInk:boolean;
  leftHanded:boolean; toolbarBottom:boolean; language:'zh'; exportScale:number; eraser:'stroke'|'pixel';
  customColors:string[];presetColors:string[];
  colorHistory:string[]; inkProfiles:Partial<Record<Pen,InkProfile>>; eraserPrecision:'fine'|'standard'; eraserOnly:'all'|'highlighter'|'tape'; eraserAutoPrevious:boolean;
  penFavorites:InkPreset[]; inkNibProfiles:Partial<Record<'flat'|'gel',InkProfile>>;
  lassoMode:LassoMode; lassoFilters:LassoFilters;
  writingLines?:WritingLineSettings;
  writingToolbar?:ToolbarPreferences;
  shapeFill?:ShapeFillStyle;
  library?:LibraryState;
  penEnabled:boolean;scratchErase:boolean;scratchText:boolean; scrollDirection:'vertical'|'horizontal'; showResolved:boolean;
}
export const DEFAULTS:Preferences={folder:'手写笔记',paper:'ruled',penColor:'#000000',penWidth:3,pressure:1,fingerInk:false,leftHanded:false,toolbarBottom:false,language:'zh',exportScale:1.5,eraser:'stroke',customColors:[],presetColors:PRESET_COLORS,colorHistory:[],inkProfiles:{},eraserPrecision:'standard',eraserOnly:'all',eraserAutoPrevious:false,penFavorites:[],inkNibProfiles:{},lassoMode:'free',lassoFilters:defaultLassoFilters,penEnabled:true,scratchErase:false,scratchText:false,scrollDirection:'vertical',showResolved:false};

export default class PenbookPlugin extends Plugin {
  settings:Preferences={...DEFAULTS};
  selectionClipboard:SelectionClipboard|null=null;
  private librarySave=Promise.resolve();
  private notebookWrites=Promise.resolve();
  async onload(){
    const getLanguage:unknown=Reflect.get(Obsidian,'getLanguage');
    setLocaleSource(typeof getLanguage==='function'?getLanguage as typeof Obsidian.getLanguage:()=>'zh');
    await initializeDesktop(this.app);
    registerIcons();
    const saved:unknown=await this.loadData();
    this.settings={...DEFAULTS,...(saved&&typeof saved==='object'?saved as Partial<Preferences>:{})};
    this.settings.scratchErase=this.settings.scratchErase===true;
    this.settings.scratchText=this.settings.scratchText===true;
    const shapeFill=normalizeShapeFillStyle(this.settings.shapeFill);
    if(shapeFill)this.settings.shapeFill=shapeFill;else delete this.settings.shapeFill;
    this.settings.presetColors=[...new Set([...this.settings.presetColors,...this.settings.customColors])];this.settings.inkProfiles={...this.settings.inkProfiles};this.settings.colorHistory=[...this.settings.colorHistory];
    this.settings.lassoMode=lassoModeOf(this.settings.lassoMode);this.settings.lassoFilters=lassoFiltersOf(this.settings.lassoFilters);
    this.settings.writingLines=normalizeWritingLines(this.settings.writingLines);
    this.settings.writingToolbar=normalizeToolbar(this.settings.writingToolbar);
    this.settings.library=normalizeLibraryState(this.settings.library);
    this.registerEvent(this.app.workspace.on('file-open',file=>{
      const s=this.settings.library;if(s?.keepHistory&&file?.extension==='penbook')this.updateLibrary(recordLibraryOpen(s,file.path));
    }));
    const remap=(oldPath:string,path?:string)=>{const s=this.settings.library;if(s)this.updateLibrary(remapLibraryPath(s,oldPath,path));};
    this.registerEvent(this.app.vault.on('rename',(file,oldPath)=>remap(oldPath,file.path)));
    this.registerEvent(this.app.vault.on('delete',file=>remap(file.path)));
    this.settings.penFavorites=readInkPresets(this.settings.penFavorites);
    const nibs=this.settings.inkNibProfiles;
    this.settings.inkNibProfiles={};
    if(nibs?.flat)this.settings.inkNibProfiles.flat={...copyInkProfile(nibs.flat,'highlighter'),nib:'flat',style:'solid'};
    if(nibs?.gel)this.settings.inkNibProfiles.gel={...copyInkProfile(nibs.gel,'ballpoint'),nib:'gel',style:'solid'};
    this.registerView(VIEW_TYPE,leaf=>new PenbookView(leaf,this));this.registerExtensions(['penbook'],VIEW_TYPE);
    this.addRibbonIcon('pb-pen',t('新建手写笔记本'),()=>void this.startNotebook());
    this.addCommand({id:'new-notebook',name:t('新建手写笔记本'),callback:()=>void this.startNotebook()});
    registerEmptyTabAction(this,target=>this.startNotebook(target));
    this.addCommand({id:'new-dated-planner',name:t('新建手写计划本'),callback:()=>{
      void datedPlannerWizard(this.app).then(async book=>{if(book)await this.createNotebook(book.title,book);})
        .catch(()=>{new Notice(t('无法创建手写计划本，请检查资料库文件夹和存储空间。'));});
    }});
    this.addCommand({id:'library',name:t('笔记本列表'),callback:()=>new Library(this).open()});
    this.addCommand({id:'import-pdf',name:t('从 PDF 创建手写笔记本'),callback:()=>void this.fromPdf()});
    this.addCommand({id:'open-local-diagnostics',name:t('查看本次会话的本地诊断'),callback:()=>new DiagnosticsPanel(this).open()});
    this.addCommand({id:'toggle-ink-diagnostics',name:t('切换本页笔迹性能统计'),checkCallback:checking=>{const view=this.app.workspace.getActiveViewOfType(PenbookView);if(!view)return false;if(!checking)view.toggleInkDiagnostics();return true;}});
    for(const [id,label] of SHORTCUTS){
      const hint=shortcutHint(id),name=hint?t('{0}（{1}）',t(label),hint):t(label);
      this.addCommand({id,name,checkCallback:checking=>{const v=this.app.workspace.getActiveViewOfType(PenbookView),target=activeDocument.activeElement?.closest('.prompt')?null:activeDocument.activeElement;if(!v||!v.canShortcut(id,target))return false;if(!checking)void v.executeShortcut(id,false,target).catch(error=>{console.error('Penbook',error);new Notice(errorText(error));});return true;}});
    }
    this.registerEvent(this.app.workspace.on('file-menu',(menu,file)=>{
      if(file instanceof TFile && file.extension==='penbook' && desktop(this.app)){menu.addItem(i=>i.setTitle(t('升级为 V2 副本（保留原件）')).onClick(()=>void this.migrate(file).catch(e=>new Notice(errorText(e)))));menu.addItem(i=>i.setTitle(t('恢复中断保存的写入锁')).onClick(()=>{void backend(this.app).unlockInterrupted(full(this.app,file.path)).then(ok=>new Notice(ok?t('已解锁，重新打开将读取完整提交'):t('没有中断写入锁'))).catch(e=>new Notice(errorText(e)))}));}
      if(file instanceof TFile && file.extension==='pdf')menu.addItem(i=>i.setTitle(t('用 Penbook 批注 PDF')).setIcon('pb-pen').onClick(()=>void this.fromPdf(file)));
      if(file instanceof TFile && file.extension==='penbook')menu.addItem(i=>i.setTitle(t('复制笔记本')).setIcon('pb-copy').onClick(()=>void this.duplicate(file)));
    }));
    this.registerObsidianProtocolHandler('penbook',async params=>{
      if(params.vault&&params.vault!==this.app.vault.getName())return;
      const file=this.app.vault.getAbstractFileByPath(normalizePath(params.file??''));if(!(file instanceof TFile)||file.extension!=='penbook')return;
      const leaf=this.app.workspace.getLeaf(false);await leaf.openFile(file);
      if(leaf.view instanceof PenbookView)leaf.view.goToId(params.page??'');
    });
    this.registerMarkdownCodeBlockProcessor('penbook',async(source,el,ctx)=>{
      const [path,pageId]=source.trim().split('#');const file=this.app.metadataCache.getFirstLinkpathDest(path,ctx.sourcePath);
      if(!file||file.extension!=='penbook'){el.setText(t('找不到 Penbook 笔记本'));return;}
      try{const book=await metadata(this.app,file),page=book.pages.find(p=>p.id===pageId)??book.pages[0];
        const button=el.createEl('button',{text:`${book.title} · ${page.title||t('第 {0} 页',book.pages.indexOf(page)+1)}`});icon(button,'notebook');
        button.onclick=async()=>{const leaf=this.app.workspace.getLeaf(false);await leaf.openFile(file);if(leaf.view instanceof PenbookView)leaf.view.goToId(page.id);};
        const cached=this.app.vault.getAbstractFileByPath(`${file.parent?.path??''}/${file.basename}.preview.png`);if(cached instanceof TFile)el.createEl('img',{attr:{src:this.app.vault.getResourcePath(cached),alt:book.title}});
      }catch{el.setText(t('无法读取 Penbook 文件'));}
    });
    this.addSettingTab(new PenbookSettings(this));
  }

  updateLibrary(next:LibraryState){
    if(JSON.stringify(next)===JSON.stringify(this.settings.library))return;
    this.settings.library=next;
    this.librarySave=this.librarySave.then(()=>this.saveSettings()).catch(error=>{new Notice(t('保存笔记本偏好失败：{0}',errorText(error)));});
  }
  rememberLibrarySearch(term:string){const s=this.settings.library;if(s?.keepHistory)this.updateLibrary(recordLibraryTerm(s,term));}
  async saveSettings(){await this.saveData(this.settings);}
  async folder(path:string){const p=normalizePath(path);if(p&&p!== '/'&&!await this.app.vault.adapter.exists(p))await this.app.vault.createFolder(p);return p==='/'?'':p;}
  async unique(path:string){let p=normalizePath(path),i=1;const dot=p.lastIndexOf('.');while(await this.app.vault.adapter.exists(p)){p=`${path.slice(0,dot)} ${i++}${path.slice(dot)}`;}return p;}
  async writeBinary(name:string,bytes:Uint8Array){
    const base=await this.folder(`${this.settings.folder}/导出`),path=await this.unique(`${base}/${name}`);
    const data=new Uint8Array(bytes).buffer;await this.app.vault.createBinary(path,data);new Notice(t('已保存：{0}',path));return path;
  }
  private async startNotebook(target?:EmptyTabTarget){
    try{await this.createNotebook(undefined,undefined,target);}
    catch(error){console.error('Penbook',error);new Notice(t('无法创建手写笔记本，请检查资料库文件夹和存储空间。'));}
  }
  async createNotebook(title?:string,book?:Notebook,target?:EmptyTabTarget){
    if(!title){const draft=await notebookWizard(this.app,this.settings.paper);if(!draft)return;book=draft;title=draft.title;}
    if(target&&!target.enabled())return;
    const name=title,safe=name.replace(/[\\/:*?"<>|#[\]]/g,'-'),data=book??newBook(name,this.settings.paper);
    // Serialize name allocation and the write, not the wizard or file opening.
    const pending=this.notebookWrites.then(async()=>{
      if(target&&!target.enabled())return;
      const folder=await this.folder(this.settings.folder),path=await this.unique(`${folder?folder+'/':''}${safe}.penbook`);
      if(desktop(this.app)){await backend(this.app).createDoc(full(this.app,path),data);return await this.waitFile(path);}
      return await this.app.vault.create(path,JSON.stringify(data));
    });
    this.notebookWrites=pending.then(()=>{},()=>{});
    const file=await pending;
    if(!file||target&&!target.enabled())return;
    const leaf=target?(target.stillEmpty()?target.leaf:this.app.workspace.getLeaf('tab')):this.app.workspace.getLeaf(false);
    await leaf.openFile(file);
    return leaf.view instanceof PenbookView?leaf.view:undefined;
  }
  async waitFile(path:string){for(let i=0;i<100;i++){const f=this.app.vault.getAbstractFileByPath(path);if(f instanceof TFile)return f;await new Promise(r=>window.setTimeout(r,50))}throw Error(t('文件已写入：{0}。请从文件列表打开。',path))}
  async migrate(file:TFile){const view=this.app.workspace.getActiveViewOfType(PenbookView);if(view?.file?.path===file.path)await view.saveForMigration();const dest=await this.unique(file.path.slice(0,-8)+'-V2.penbook');new Notice(t('正在逐块迁移并校验；保留 V1 原件。'));await backend(this.app).migrateV1(full(this.app,file.path),full(this.app,dest));new Notice(t('已生成并校验：{0}',dest));return this.waitFile(dest)}
  async duplicate(file:TFile){const path=await this.unique(file.path.slice(0,-8)+' 副本.penbook');await this.app.vault.copy(file,path);new Notice(t('已复制：{0}',path))}
  async fromPdf(file?:TFile){const pdf=file??await pickFile(this.app,f=>f.extension==='pdf',t('选择库中的 PDF'));if(!pdf)return;const view=await this.createNotebook(pdf.basename);if(view)await view.importVaultFile(pdf,true);}
}
export const PAPERS=PAPER_NAMES;

class DiagnosticsPanel extends Modal {
  constructor(private plugin:PenbookPlugin){super(plugin.app);}
  onOpen(){
    this.titleEl.setText(t('本地诊断'));
    const counts=issues.snapshot(),keys=(Object.keys(issueLabels) as Issue[]).filter(k=>counts[k]);
    this.contentEl.createEl('p',{text:t('只统计本次启动以来的问题数。不会收集笔记内容、坐标、文件名或路径，也不会自动上传。')});
    for(const k of keys)this.contentEl.createEl('p',{text:t('{0}：{1}',t(issueLabels[k]),counts[k])});
    if(!keys.length)this.contentEl.createEl('p',{text:t('本次会话尚未记录到擦除异常。')});
    const out=this.contentEl.createEl('textarea',{attr:{'aria-label':t('可复制的诊断报告'),readonly:'',rows:'5'}});
    out.value=issues.report(this.plugin.manifest.version);
    this.contentEl.createEl('button',{text:t('选中报告以复制'),attr:{type:'button'}}).onclick=()=>{out.focus();out.select();};
  }
  onClose(){this.contentEl.empty();}
}
class PenbookSettings extends PluginSettingTab {
  constructor(private plugin:PenbookPlugin){super(plugin.app,plugin);}
  getSettingDefinitions():SettingDefinitionItem[]{
    const prefs=this.plugin.settings;
    const save=<K extends keyof Preferences>(key:K,value:Preferences[K])=>{
      prefs[key]=value;
      void this.plugin.saveSettings().catch(error=>new Notice(errorText(error)));
    };
    return [
      {type:'group',heading:t('Penbook 手写笔记'),items:[
        {name:t('新笔记本文件夹'),render:row=>void row.addText(t=>t.setValue(prefs.folder).onChange(v=>save('folder',normalizePath(v||'手写笔记'))))},
        {name:t('默认纸张'),render:row=>void row.addDropdown(d=>d.addOptions(localizedPaperNames()).setValue(prefs.paper).onChange(v=>{if(Object.hasOwn(PAPERS,v))save('paper',v as Paper)}))},
        {name:t('默认墨水颜色'),render:row=>void row.addColorPicker(c=>c.setValue(prefs.penColor).onChange(v=>save('penColor',v)))},
        {name:t('默认笔宽'),render:row=>void row.addSlider(c=>c.setLimits(1,20,1).setValue(prefs.penWidth).onChange(v=>save('penWidth',v)))},
        {name:t('压感响应'),desc:t('小于 1 时轻触更粗，大于 1 时需要更大压力。'),render:row=>void row.addSlider(c=>c.setLimits(.3,2,.1).setValue(prefs.pressure).onChange(v=>save('pressure',v)))},
        {name:t('涂划擦除'),desc:t('用触控笔快速来回涂划，抬笔时仅擦除盖住的旧笔迹；不确定时仍保留为笔迹。'),render:row=>void row.addToggle(t=>t.setValue(prefs.scratchErase).onChange(v=>save('scratchErase',v)))},
        {name:t('涂划删除文本'),desc:t('仅用触控笔删除普通文本框内实际涂到的字；保留空格和文本框。与旧笔迹重叠或无法判断时不删除。'),render:row=>void row.addToggle(t=>t.setValue(prefs.scratchText).onChange(v=>save('scratchText',v)))},
        {name:t('允许手指书写'),desc:t('关闭时手指只负责平移和双指缩放，S Pen 与鼠标负责书写。'),render:row=>void row.addToggle(t=>t.setValue(prefs.fingerInk).onChange(v=>save('fingerInk',v)))},
        {name:t('左手布局'),desc:t('将页面导航放在右侧。'),render:row=>void row.addToggle(t=>t.setValue(prefs.leftHanded).onChange(v=>save('leftHanded',v)))},
        {name:t('工具栏放在底部'),desc:t('适合平板横屏书写。'),render:row=>void row.addToggle(t=>t.setValue(prefs.toolbarBottom).onChange(v=>save('toolbarBottom',v)))},
      ]},
      {type:'group',heading:t('画布快捷键'),items:[
        {name:t('作用范围'),desc:t('快捷键仅在 Penbook 画布中生效。Mod 在 macOS 上为 Cmd，其他平台为 Ctrl。可在 Obsidian 快捷键设置中搜索 Penbook。')},
        ...SHORTCUTS.map(([,name,keys])=>({name:t(name),desc:keys.join(' / ')||t('可在快捷键设置中绑定')})),
        {name:t('方向键移动'),desc:t('方向键移动 1 像素；Shift 加方向键移动 10 像素。复制或剪切后可切换到另一本 Penbook 粘贴选区。')},
      ]},
      {name:t('外部笔迹识别'),desc:t('默认关闭。使用自己配置的 HTTPS iink 服务；文字和数学识别只发送主动提交的所选笔迹。'),render:row=>void row.addButton(b=>b.setButtonText(t('设置此设备')).onClick(()=>new IinkSettingsDialog(this.app).open()))},
      ...(Platform.isAndroidApp?[{name:t('Android ML Kit 伴侣'),desc:t('默认关闭。只通过配对加密连接当前 Android 的本机回环地址，支持文字和手势，不支持数学。'),render:(row:Setting)=>void row.addButton(b=>b.setButtonText(t('设置 Android 本机伴侣')).onClick(()=>new AndroidInkSettingsDialog(this.app,{externalGestureConfigured:()=>useExternalScratch(loadIinkPrefs(this.app),iinkDevice(Platform))}).open()))}]:[]),
      {name:t('离线使用'),desc:t('不启用外部识别时，书写、编辑、原有本地涂划等功能不需要连接服务。')},
    ];
  }
}
