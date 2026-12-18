import {markDialog} from './popup-motion';
import {t} from './i18n';
import {App,Modal,TFile,Notice} from 'obsidian';
import {CUSTOM_PAPER_FOLDER,CUSTOM_PAPER_BYTES,CUSTOM_PAPER_FILE_LIMIT,CUSTOM_PAPER_LIMIT,makeCustomPaper,ownedPaper,paperCandidate,paperFileName,renamedPaperFileName,type OwnedPaper} from './custom-paper';
import {form,confirmAction} from './dialogs';
import {parseBook} from './model';
import {PDFs} from './pdf';
import {Renderer} from './render';

interface Entry{file:TFile;candidate:NonNullable<ReturnType<typeof paperCandidate>>}
const rows=24;
const moving=new WeakSet<App>();
function fileEntry(file:TFile):Entry|undefined{
 const candidate=paperCandidate(file.name);
 if(candidate&&file.parent?.path===CUSTOM_PAPER_FOLDER&&file.path===CUSTOM_PAPER_FOLDER+'/'+file.name&&file.stat.size<=CUSTOM_PAPER_FILE_LIMIT)return {file,candidate};
}
export class CustomPaperGallery extends Modal{
 private request?:AbortController;
 private owner?:Document;
 private renderer=new Renderer();
 private pdfs=new PDFs();
 private list?:HTMLElement;
 private preview?:HTMLElement;
 private status?:HTMLElement;
 private offset=0;
 private generation=0;
 private memberBusy=false;
 constructor(app:App,private readonly insert:(book:OwnedPaper)=>void|Promise<void>,private readonly valid:()=>boolean){super(app);}
 onOpen(){markDialog(this);
  this.owner=this.contentEl.ownerDocument;this.titleEl.setText(t("本地纸张图库"));
  const root=this.contentEl;
  root.createEl('p',{text:t("只显示本资料库「Penbook 自定义纸张」里的纸张副本。仅手动导入 PNG、JPEG 或 PDF 第一页；不读取其他笔记。")});
  root.createEl('p',{text:t("文件 ≤ 8 MiB；图片 ≤ 1200 万像素；PDF 导入保留矢量、移除批注，不复制后续页面。请勿导入不希望保留的内容。资料库的同步设置也可能同步这些副本。")});
  const actions=root.createDiv('pb-custom-paper-actions');
  const label=actions.createEl('label',{text:t("导入本地纸张")});
  const chooser=label.createEl('input',{attr:{type:'file',accept:'.png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf'}});
  chooser.addEventListener('change',()=>{const file=chooser.files?.[0];chooser.value='';if(file)void this.import(file).catch(e=>{this.status?.setText(e instanceof Error?e.message:t("导入未成功。"));});});
  this.button(actions,t("关闭"),()=>this.close());
  this.status=root.createEl('p',{attr:{role:'status','aria-live':'polite'}});
  this.list=root.createDiv('pb-custom-paper-list');
  this.preview=root.createDiv('pb-custom-paper-preview');
  this.listing();
 }
 private button(host:HTMLElement,text:string,fn:()=>void|Promise<void>,cls?:string){
  const btn=host.createEl('button',{text,cls,attr:{type:'button'}});
  btn.addEventListener('click',()=>{void Promise.resolve().then(fn).catch(error=>{this.status?.setText(error instanceof Error?error.message:t("纸张操作未成功。"));});});
  return btn;
 }
 private visible(){return !!this.owner&&this.owner===this.contentEl.ownerDocument&&!this.owner.hidden&&this.valid();}
 private entries(){
  const folder=this.app.vault.getFolderByPath(CUSTOM_PAPER_FOLDER);
  return (folder?.children??[]).flatMap(f=>{if(!(f instanceof TFile))return [];const entry=fileEntry(f);return entry?[entry]:[];})
   .sort((a,b)=>b.file.stat.mtime-a.file.stat.mtime||a.file.name.localeCompare(b.file.name));
 }
 private listing(){
  if(!this.list)return;
  const all=this.entries(),entries=all.slice(0,CUSTOM_PAPER_LIMIT),group=this.list;group.empty();
  if(!entries.length){group.createEl('p',{text:t("还没有自定义纸张。")});return;}
  this.offset=Math.min(this.offset,Math.max(0,Math.floor((entries.length-1)/rows)*rows));
  if(all.length>CUSTOM_PAPER_LIMIT)group.createEl('p',{text:t('只显示最近 {0} 份自定义纸张。',CUSTOM_PAPER_LIMIT)});
  const menu=group.createEl('ul');
  for(const e of entries.slice(this.offset,this.offset+rows)){
   const li=menu.createEl('li');
   this.button(li,`${e.candidate.name} · ${e.candidate.type==='pdf'?'PDF':t("图片")} · ${Math.ceil(e.file.stat.size/1024)} KiB`,()=>this.openPaper(e));
  }
  const nav=group.createDiv('pb-custom-paper-actions');
  this.button(nav,t("上一组"),()=>{this.offset=Math.max(0,this.offset-rows);this.listing();}).disabled=this.offset===0;
  nav.createSpan({text:`${this.offset+1}–${Math.min(this.offset+rows,entries.length)}/${entries.length}`});
  this.button(nav,t("下一组"),()=>{this.offset+=rows;this.listing();}).disabled=this.offset+rows>=entries.length;
 }
 private async read(entry:Entry):Promise<OwnedPaper>{
  const {file,candidate}=entry,vault=this.app.vault;
  if(vault.getFileByPath(file.path)!==file||!fileEntry(file))throw Error(t("模板已移动、超出限制或不存在。"));
  const stat=await vault.adapter.stat(file.path);
  if(!stat||stat.type!=='file'||stat.size>CUSTOM_PAPER_FILE_LIMIT)throw Error(t("模板文件超出大小限制或已被移除。"));
  const raw=await vault.read(file);
  const current=await vault.adapter.stat(file.path);
  if(!current||stat.size!==current.size||stat.mtime!==current.mtime)throw Error(t("图库文件刚刚发生变化，请重新打开。"));
  if(raw.length>CUSTOM_PAPER_FILE_LIMIT)throw Error(t("模板文件超出大小限制。"));
  const book=parseBook(raw);
  if(!ownedPaper(book,candidate.id,candidate.type))throw Error(t("此文件不是有效的图库纸张，不会插入或移除。"));
  return book;
 }
 private async openPaper(entry:Entry){
  if(!this.preview||!this.visible())return;
  this.request?.abort();const ctl=new AbortController();this.request=ctl;
  const beforePdf=this.pdfs,beforeRender=this.renderer;
  this.pdfs=new PDFs();this.renderer=new Renderer();const pdfs=this.pdfs,renderer=this.renderer;
  beforeRender.clear();void beforePdf.clear();
  const epoch=++this.generation,area=this.preview;
  area.empty();
  const keep=()=>!ctl.signal.aborted&&this.generation===epoch&&this.visible();
  const book=await this.read(entry);if(!keep())return;
  const p=book.pages[0],canvas=area.createEl('canvas');
  canvas.setAttribute('aria-label',t('{0}，纸张预览',entry.candidate.name));
  const scale=Math.min(240/p.width,240/p.height,1);
  canvas.width=Math.max(1,Math.round(p.width*scale));canvas.height=Math.max(1,Math.round(p.height*scale));
  try{await pdfs.renderBackground(canvas,p,book,renderer,scale,ctl.signal);}
  catch(e){canvas.remove();if(keep())throw e;return;}
  if(!keep())return;
  area.createEl('strong',{text:entry.candidate.name});
  area.createEl('p',{text:`${p.width.toFixed(0)} × ${p.height.toFixed(0)} · ${entry.candidate.type==='pdf'?t("PDF 第一页"):t("图片")}`});
  const actions=area.createDiv('pb-custom-paper-actions');
  this.button(actions,t("插入这张纸"),async()=>{
   if(!keep()||this.memberBusy)return;this.memberBusy=true;
   try{const latest=await this.read(entry);if(!keep())return;await this.insert(latest);this.close();}
   finally{this.memberBusy=false;}
  },'mod-cta');
  this.button(actions,t("重命名图库副本…"),async()=>{
   if(!keep()||this.memberBusy)return;this.memberBusy=true;
   try{
    const vault=this.app.vault,file=entry.file,current=file.path;
    const reply=await form(this.app,t("重命名图库副本"),[{key:'title',name:t("图库中的新名称"),value:entry.candidate.name}],t("确认重命名"));
    if(!reply||!keep()||file.path!==current||vault.getFileByPath(current)!==file)return;
    const name=renamedPaperFileName(entry.candidate.id,entry.candidate.type,reply.title),destination=CUSTOM_PAPER_FOLDER+'/'+name;
    if(destination===current)return;
    const candidate=paperCandidate(name);
    if(!candidate)return;
    const fold=(s:string)=>s.normalize('NFKC').toLowerCase();
    if(moving.has(this.app))throw Error(t("有另一个图库副本正在重命名，请稍后再试。"));
    moving.add(this.app);
    try{
      if(this.entries().some(e=>e.file!==file&&fold(e.candidate.name)===fold(candidate.name)))throw Error(t("已有同名的图库纸张，未重命名。"));
      await this.read(entry);
      if(!keep()||file.path!==current||vault.getFileByPath(current)!==file||!fileEntry(file))return;
      if(vault.getAbstractFileByPath(destination)||await vault.adapter.exists(destination))throw Error(t("已有同名文件，未重命名。"));
      if(!keep()||file.path!==current||vault.getFileByPath(current)!==file||vault.getAbstractFileByPath(destination))return;
      // This is Vault.rename, not FileManager.renameFile which rewrites linked notes.
      await vault.rename(file,destination);
    }finally{moving.delete(this.app);}
    if(!keep())return;
    const next=vault.getFileByPath(destination);
    this.status?.setText(t("图库副本已重命名。"));
    this.listing();
    const reopened=next&&fileEntry(next);
    if(reopened)await this.openPaper(reopened);else area.empty();
   }finally{this.memberBusy=false;}
  });
  this.button(actions,t("移至回收站…"),async()=>{
   if(!keep()||this.memberBusy)return;this.memberBusy=true;
   try{
    if(!await confirmAction(this.app,t("移至回收站"),t("仅移除此图库副本；原始来源和已插入的笔记页面不受影响。"),t("移至回收站"))||!keep())return;
    await this.read(entry);if(!keep()||!fileEntry(entry.file)||this.app.vault.getFileByPath(entry.file.path)!==entry.file)return;
    await this.app.fileManager.trashFile(entry.file);area.empty();this.listing();
   }finally{this.memberBusy=false;}
  });
 }
 private async import(file:File){
  if(this.memberBusy||!this.visible()||!this.owner)return;
  this.memberBusy=true;
  try{
   if(this.entries().length>=CUSTOM_PAPER_LIMIT)throw Error(t('纸张图库已达 {0} 份。',CUSTOM_PAPER_LIMIT));
   if(file.size>CUSTOM_PAPER_BYTES)throw Error(t("文件必须小于或等于 8 MiB。"));
   const response=await form(this.app,t("导入本地纸张"),[{key:'title',name:t("图库中的名称"),value:file.name.replace(/\.[a-z0-9]+$/i,'').slice(0,70)}],t("创建纸张副本"));
   if(!response||!this.visible())return;
   this.request?.abort();const ctl=new AbortController();this.request=ctl;
   const win=this.owner.defaultView;
   if(!win)return;
   const book=await makeCustomPaper(file,response.title,async blob=>{
    const image=await win.createImageBitmap(blob);
    try{return {width:image.width,height:image.height};}finally{image.close();}
   },ctl.signal);
   if(ctl.signal.aborted||!this.visible())return;
   const raw=JSON.stringify(book);if(new TextEncoder().encode(raw).length>CUSTOM_PAPER_FILE_LIMIT)throw Error(t("纸张文件超出大小限制。"));
   const vault=this.app.vault,existing=vault.getAbstractFileByPath(CUSTOM_PAPER_FOLDER);
   if(existing&&!vault.getFolderByPath(CUSTOM_PAPER_FOLDER))throw Error(t("已有同名但不是文件夹，未创建图库。"));
   if(!existing)await vault.createFolder(CUSTOM_PAPER_FOLDER);
   if(ctl.signal.aborted||!this.visible())return;
   const fileOut=await vault.create(CUSTOM_PAPER_FOLDER+'/'+paperFileName(book),raw);
   this.offset=0;this.listing();new Notice(t("纸张副本已保存。"));
   const entry=fileEntry(fileOut);if(entry)await this.openPaper(entry);
  }finally{this.memberBusy=false;}
 }
 onClose(){
  this.generation++;this.request?.abort();this.owner=undefined;this.contentEl.empty();this.renderer.clear();void this.pdfs.clear();
 }
}
