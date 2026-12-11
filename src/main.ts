import {copyInkProfile,readInkPresets,type InkPreset} from './ink-presets';
import {normalizeWritingLines,type WritingLineSettings} from './writing-zoom';
import {defaultLassoFilters,lassoFiltersOf,lassoModeOf,type LassoFilters,type LassoMode} from './lasso-options';
import {issues,issueLabels,type Issue} from './diagnostics';
import {backend,desktop,full,metadata,initializeDesktop} from './storage-v2/bridge';
import { Plugin, PluginSettingTab, Notice, TFile, normalizePath, Modal, type SettingDefinitionItem } from 'obsidian';
import { newBook, Notebook, Paper, Pen, InkProfile } from './model';
import { notebookWizard, PAPER_NAMES, coverPreview } from './templates';
import { PRESET_COLORS } from './palette';
import { pickFile } from './dialogs';
import { PenbookView, VIEW_TYPE } from './view';
import { icon, registerIcons } from './icons';
import { SHORTCUTS, shortcutHint } from './shortcuts';
import { SelectionClipboard } from './selection-clipboard';
import { indexNotebook, matchNotebook, normalizeQuery, type BookHit, type BookSearchIndex } from './search';

export interface Preferences {
  folder:string; paper:Paper; penColor:string; penWidth:number; pressure:number; fingerInk:boolean;
  leftHanded:boolean; toolbarBottom:boolean; language:'zh'; exportScale:number; eraser:'stroke'|'pixel';
  customColors:string[];presetColors:string[];
  colorHistory:string[]; inkProfiles:Partial<Record<Pen,InkProfile>>; eraserPrecision:'fine'|'standard'; eraserOnly:'all'|'highlighter'|'tape'; eraserAutoPrevious:boolean;
  penFavorites:InkPreset[]; inkNibProfiles:Partial<Record<'flat'|'gel',InkProfile>>;
  lassoMode:LassoMode; lassoFilters:LassoFilters;
  writingLines?:WritingLineSettings;
  penEnabled:boolean;scratchErase:boolean; scrollDirection:'vertical'|'horizontal'; showResolved:boolean;
}
export const DEFAULTS:Preferences={folder:'手写笔记',paper:'ruled',penColor:'#000000',penWidth:3,pressure:1,fingerInk:false,leftHanded:false,toolbarBottom:false,language:'zh',exportScale:1.5,eraser:'stroke',customColors:[],presetColors:PRESET_COLORS,colorHistory:[],inkProfiles:{},eraserPrecision:'standard',eraserOnly:'all',eraserAutoPrevious:false,penFavorites:[],inkNibProfiles:{},lassoMode:'free',lassoFilters:defaultLassoFilters,penEnabled:true,scratchErase:false,scrollDirection:'vertical',showResolved:false};

export default class PenbookPlugin extends Plugin {
  settings:Preferences={...DEFAULTS};
  selectionClipboard:SelectionClipboard|null=null;
  async onload(){
    await initializeDesktop(this.app);
    registerIcons();
    const saved:unknown=await this.loadData();
    this.settings={...DEFAULTS,...(saved&&typeof saved==='object'?saved as Partial<Preferences>:{})};
    this.settings.scratchErase=this.settings.scratchErase===true;
    this.settings.presetColors=[...new Set([...this.settings.presetColors,...this.settings.customColors])];this.settings.inkProfiles={...this.settings.inkProfiles};this.settings.colorHistory=[...this.settings.colorHistory];
    this.settings.lassoMode=lassoModeOf(this.settings.lassoMode);this.settings.lassoFilters=lassoFiltersOf(this.settings.lassoFilters);
    this.settings.writingLines=normalizeWritingLines(this.settings.writingLines);
    this.settings.penFavorites=readInkPresets(this.settings.penFavorites);
    const nibs=this.settings.inkNibProfiles;
    this.settings.inkNibProfiles={};
    if(nibs?.flat)this.settings.inkNibProfiles.flat={...copyInkProfile(nibs.flat,'highlighter'),nib:'flat',style:'solid'};
    if(nibs?.gel)this.settings.inkNibProfiles.gel={...copyInkProfile(nibs.gel,'ballpoint'),nib:'gel',style:'solid'};
    this.registerView(VIEW_TYPE,leaf=>new PenbookView(leaf,this));this.registerExtensions(['penbook'],VIEW_TYPE);
    this.addRibbonIcon('pb-pen','新建手写笔记本',()=>void this.createNotebook());
    this.addCommand({id:'new-notebook',name:'新建手写笔记本',callback:()=>void this.createNotebook()});
    this.addCommand({id:'library',name:'笔记本列表',callback:()=>new Library(this).open()});
    this.addCommand({id:'import-pdf',name:'从 PDF 创建手写笔记本',callback:()=>void this.fromPdf()});
    this.addCommand({id:'open-local-diagnostics',name:'查看本次会话的本地诊断',callback:()=>new DiagnosticsPanel(this).open()});
    this.addCommand({id:'toggle-ink-diagnostics',name:'切换本页笔迹性能统计',checkCallback:checking=>{const view=this.app.workspace.getActiveViewOfType(PenbookView);if(!view)return false;if(!checking)view.toggleInkDiagnostics();return true;}});
    for(const [id,label] of SHORTCUTS){
      const hint=shortcutHint(id),name=hint?`${label}（${hint}）`:label;
      this.addCommand({id,name,checkCallback:checking=>{const v=this.app.workspace.getActiveViewOfType(PenbookView),target=activeDocument.activeElement?.closest('.prompt')?null:activeDocument.activeElement;if(!v||!v.canShortcut(id,target))return false;if(!checking)void v.executeShortcut(id,false,target).catch(error=>{console.error('Penbook',error);new Notice(String(error));});return true;}});
    }
    this.registerEvent(this.app.workspace.on('file-menu',(menu,file)=>{
      if(file instanceof TFile && file.extension==='penbook' && desktop(this.app)){menu.addItem(i=>i.setTitle('升级为 V2 副本（保留原件）').onClick(()=>void this.migrate(file).catch(e=>new Notice(String(e)))));menu.addItem(i=>i.setTitle('恢复中断保存的写入锁').onClick(()=>{void backend(this.app).unlockInterrupted(full(this.app,file.path)).then(ok=>new Notice(ok?'已解锁，重新打开将读取完整提交':'没有中断写入锁')).catch(e=>new Notice(String(e)))}));}
      if(file instanceof TFile && file.extension==='pdf')menu.addItem(i=>i.setTitle('用 Penbook 批注 PDF').setIcon('pb-pen').onClick(()=>void this.fromPdf(file)));
      if(file instanceof TFile && file.extension==='penbook')menu.addItem(i=>i.setTitle('复制笔记本').setIcon('pb-copy').onClick(()=>void this.duplicate(file)));
    }));
    this.registerObsidianProtocolHandler('penbook',async params=>{
      if(params.vault&&params.vault!==this.app.vault.getName())return;
      const file=this.app.vault.getAbstractFileByPath(normalizePath(params.file??''));if(!(file instanceof TFile)||file.extension!=='penbook')return;
      const leaf=this.app.workspace.getLeaf(false);await leaf.openFile(file);
      if(leaf.view instanceof PenbookView)leaf.view.goToId(params.page??'');
    });
    this.registerMarkdownCodeBlockProcessor('penbook',async(source,el,ctx)=>{
      const [path,pageId]=source.trim().split('#');const file=this.app.metadataCache.getFirstLinkpathDest(path,ctx.sourcePath);
      if(!file||file.extension!=='penbook'){el.setText('找不到 Penbook 笔记本');return;}
      try{const book=await metadata(this.app,file),page=book.pages.find(p=>p.id===pageId)??book.pages[0];
        const button=el.createEl('button',{text:`${book.title} · ${page.title||'第 '+(book.pages.indexOf(page)+1)+' 页'}`});icon(button,'notebook');
        button.onclick=async()=>{const leaf=this.app.workspace.getLeaf(false);await leaf.openFile(file);if(leaf.view instanceof PenbookView)leaf.view.goToId(page.id);};
        const cached=this.app.vault.getAbstractFileByPath(`${file.parent?.path??''}/${file.basename}.preview.png`);if(cached instanceof TFile)el.createEl('img',{attr:{src:this.app.vault.getResourcePath(cached),alt:book.title}});
      }catch{el.setText('无法读取 Penbook 文件');}
    });
    this.addSettingTab(new PenbookSettings(this));
  }

  async saveSettings(){await this.saveData(this.settings);}
  async folder(path:string){const p=normalizePath(path);if(p&&p!== '/'&&!await this.app.vault.adapter.exists(p))await this.app.vault.createFolder(p);return p==='/'?'':p;}
  async unique(path:string){let p=normalizePath(path),i=1;const dot=p.lastIndexOf('.');while(await this.app.vault.adapter.exists(p)){p=`${path.slice(0,dot)} ${i++}${path.slice(dot)}`;}return p;}
  async writeBinary(name:string,bytes:Uint8Array){
    const base=await this.folder(`${this.settings.folder}/导出`),path=await this.unique(`${base}/${name}`);
    const data=new Uint8Array(bytes).buffer;await this.app.vault.createBinary(path,data);new Notice(`已保存：${path}`);return path;
  }
  async createNotebook(title?:string,book?:Notebook){
    if(!title){const draft=await notebookWizard(this.app,this.settings.paper);if(!draft)return;book=draft;title=draft.title;}
    const safe=title.replace(/[\\/:*?"<>|#[\]]/g,'-'),folder=await this.folder(this.settings.folder);
    const path=await this.unique(`${folder?folder+'/':''}${safe}.penbook`);const data=book??newBook(title,this.settings.paper);let file:TFile;if(desktop(this.app)){await backend(this.app).createDoc(full(this.app,path),data);file=await this.waitFile(path)}else file=await this.app.vault.create(path,JSON.stringify(data));
    const leaf=this.app.workspace.getLeaf(false);await leaf.openFile(file);return leaf.view instanceof PenbookView?leaf.view:undefined;
  }
  async waitFile(path:string){for(let i=0;i<100;i++){const f=this.app.vault.getAbstractFileByPath(path);if(f instanceof TFile)return f;await new Promise(r=>window.setTimeout(r,50))}throw Error('文件已写入：'+path+'。请从文件列表打开。')}
  async migrate(file:TFile){const view=this.app.workspace.getActiveViewOfType(PenbookView);if(view?.file?.path===file.path)await view.saveForMigration();const dest=await this.unique(file.path.slice(0,-8)+'-V2.penbook');new Notice('正在逐块迁移并校验；保留 V1 原件。');await backend(this.app).migrateV1(full(this.app,file.path),full(this.app,dest));new Notice('已生成并校验：'+dest);return this.waitFile(dest)}
  async duplicate(file:TFile){const path=await this.unique(file.path.slice(0,-8)+' 副本.penbook');await this.app.vault.copy(file,path);new Notice('已复制：'+path)}
  async fromPdf(file?:TFile){const pdf=file??await pickFile(this.app,f=>f.extension==='pdf','选择库中的 PDF');if(!pdf)return;const view=await this.createNotebook(pdf.basename);if(view)await view.importVaultFile(pdf,true);}
}
export const PAPERS=PAPER_NAMES;

class Library extends Modal {
  constructor(private plugin:PenbookPlugin){super(plugin.app);}
  private epoch=0;
  onClose(){this.epoch++;this.contentEl.empty();}
  async onOpen(){
    const epoch=++this.epoch;
    this.titleEl.setText('Penbook · 笔记本');
    const search=this.contentEl.createEl('search').createEl('input',{cls:'pb-library-search',attr:{placeholder:'搜索名称、标签、页面内容…','aria-label':'搜索名称、标签、页面内容',type:'search'}});
    const status=this.contentEl.createEl('p',{cls:'pb-search-status',attr:{role:'status'}});
    const list=this.contentEl.createDiv('pb-library');
    const entries:{file:TFile;book:Notebook;index:BookSearchIndex}[]=[];
    const files=this.app.vault.getFiles().filter(f=>f.extension==='penbook').sort((a,b)=>b.stat.mtime-a.stat.mtime);
    let finished=0,skipped=0,limit=40,matches:{file:TFile;book:Notebook;hit:BookHit}[]=[];
    let query='';
    const draw=()=>{
      list.empty();
      for(const {file,book,hit} of matches.slice(0,limit)){
        const card=list.createEl('button',{cls:'pb-library-card',attr:{type:'button'}});
        const cover=card.createDiv({cls:'pb-book-cover'});
        if(book.hasCover!==false)coverPreview(cover,book);else cover.setCssStyles({background:book.pages[0].color});
        card.createEl('strong',{text:book.title});
        const description=hit.kind==='book'?`${book.pages.length} 页 · ${file.path}`:
          `第 ${hit.index+1} 页`+(book.pages[hit.index].title?' · '+book.pages[hit.index].title:'');
        card.createEl('small',{text:description});
        card.onclick=async()=>{
          const selectedQuery=query;
          try{
            const leaf=this.app.workspace.getLeaf(false);
            this.close();
            await leaf.openFile(file);
            if(hit.kind!=='book'&&leaf.view instanceof PenbookView)await leaf.view.goToSearchHit(hit,selectedQuery);
          }catch(e){new Notice(`Penbook：${String(e)}`);}
        };
      }
      if(matches.length>limit)list.createEl('button',{text:'显示更多结果',attr:{type:'button'}}).onclick=()=>{
        limit+=40;draw();
        list.querySelectorAll<HTMLButtonElement>('.pb-library-card')[limit-40]?.focus();
      };
      status.setText(finished<files.length?`正在读取笔记本索引（${finished}/${files.length}）`:matches.length?`${matches.length} 条结果${skipped?` · ${skipped} 本无法读取`:''}`:`没有匹配的笔记本${skipped?` · ${skipped} 本无法读取`:''}。`);
    };
    const append=({file,book,index}:typeof entries[number])=>{for(const hit of matchNotebook(index,query))matches.push({file,book,hit});};
    const filter=()=>{
      const next=normalizeQuery(search.value);
      if(next===query)return;
      query=next;limit=40;matches=[];entries.forEach(append);draw();
    };
    search.addEventListener('input',e=>{if(!('isComposing' in e&&e.isComposing))filter();});
    search.addEventListener('compositionend',filter);
    draw();
    for(const file of files){
      let book:Notebook;
      try{book=await metadata(this.app,file);}catch{if(epoch!==this.epoch)return;finished++;skipped++;continue;}
      if(epoch!==this.epoch)return;
      const entry={file,book,index:indexNotebook(book,file.basename)};
      entries.push(entry);append(entry);finished++;
      if(finished%12===0){
        draw();
        await new Promise<void>(resolve=>search.win.setTimeout(resolve,0));
        if(epoch!==this.epoch)return;
      }
    }
    draw();
  }
}
class DiagnosticsPanel extends Modal {
  constructor(private plugin:PenbookPlugin){super(plugin.app);}
  onOpen(){
    this.titleEl.setText('本地诊断');
    const counts=issues.snapshot(),keys=(Object.keys(issueLabels) as Issue[]).filter(k=>counts[k]);
    this.contentEl.createEl('p',{text:'只统计本次启动以来的问题数。不会收集笔记内容、坐标、文件名或路径，也不会自动上传。'});
    for(const k of keys)this.contentEl.createEl('p',{text:issueLabels[k]+'：'+counts[k]});
    if(!keys.length)this.contentEl.createEl('p',{text:'本次会话尚未记录到擦除异常。'});
    const out=this.contentEl.createEl('textarea',{attr:{'aria-label':'可复制的诊断报告',readonly:'',rows:'5'}});
    out.value=issues.report(this.plugin.manifest.version);
    this.contentEl.createEl('button',{text:'选中报告以复制',attr:{type:'button'}}).onclick=()=>{out.focus();out.select();};
  }
  onClose(){this.contentEl.empty();}
}
class PenbookSettings extends PluginSettingTab {
  constructor(private plugin:PenbookPlugin){super(plugin.app,plugin);}
  getSettingDefinitions():SettingDefinitionItem[]{
    const prefs=this.plugin.settings;
    const save=<K extends keyof Preferences>(key:K,value:Preferences[K])=>{
      prefs[key]=value;
      void this.plugin.saveSettings().catch(error=>new Notice(String(error)));
    };
    return [
      {type:'group',heading:'Penbook 手写笔记',items:[
        {name:'新笔记本文件夹',render:row=>void row.addText(t=>t.setValue(prefs.folder).onChange(v=>save('folder',normalizePath(v||'手写笔记'))))},
        {name:'默认纸张',render:row=>void row.addDropdown(d=>d.addOptions(PAPERS).setValue(prefs.paper).onChange(v=>{if(Object.hasOwn(PAPERS,v))save('paper',v as Paper)}))},
        {name:'默认墨水颜色',render:row=>void row.addColorPicker(c=>c.setValue(prefs.penColor).onChange(v=>save('penColor',v)))},
        {name:'默认笔宽',render:row=>void row.addSlider(c=>c.setLimits(1,20,1).setValue(prefs.penWidth).onChange(v=>save('penWidth',v)))},
        {name:'压感响应',desc:'小于 1 时轻触更粗，大于 1 时需要更大压力。',render:row=>void row.addSlider(c=>c.setLimits(.3,2,.1).setValue(prefs.pressure).onChange(v=>save('pressure',v)))},
        {name:'涂划擦除',desc:'用触控笔快速来回涂划，抬笔时仅擦除盖住的旧笔迹；不确定时仍保留为笔迹。',render:row=>void row.addToggle(t=>t.setValue(prefs.scratchErase).onChange(v=>save('scratchErase',v)))},
        {name:'允许手指书写',desc:'关闭时手指只负责平移和双指缩放，S Pen 与鼠标负责书写。',render:row=>void row.addToggle(t=>t.setValue(prefs.fingerInk).onChange(v=>save('fingerInk',v)))},
        {name:'左手布局',desc:'将页面导航放在右侧。',render:row=>void row.addToggle(t=>t.setValue(prefs.leftHanded).onChange(v=>save('leftHanded',v)))},
        {name:'工具栏放在底部',desc:'适合平板横屏书写。',render:row=>void row.addToggle(t=>t.setValue(prefs.toolbarBottom).onChange(v=>save('toolbarBottom',v)))},
      ]},
      {type:'group',heading:'画布快捷键',items:[
        {name:'作用范围',desc:'快捷键仅在 Penbook 画布中生效。Mod 在 macOS 上为 Cmd，其他平台为 Ctrl。可在 Obsidian 快捷键设置中搜索 Penbook。'},
        ...SHORTCUTS.map(([,name,keys])=>({name,desc:keys.join(' / ')||'可在快捷键设置中绑定'})),
        {name:'方向键移动',desc:'方向键移动 1 像素；Shift 加方向键移动 10 像素。复制或剪切后可切换到另一本 Penbook 粘贴选区。'},
      ]},
      {name:'离线使用',desc:'运行时完全本地。OCR、手写转文本与识别搜索暂未实现。'},
    ];
  }
}
