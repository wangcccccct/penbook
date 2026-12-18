import {markDialog} from './popup-motion';
import {clearReadingPositions,explicitReadingOpen,readingPositionsEnabled,setReadingPositionsEnabled} from './reading-position';
import {t} from './i18n';
import {isCustomPaperPath} from './custom-paper';
import {libraryFolderIndex} from './library-folders';
import {Modal,Notice} from 'obsidian';
import type {TFile} from 'obsidian';
import type {Notebook} from './model';
import type PenbookPlugin from './main';
import {PenbookView} from './view';
import {metadata} from './storage-v2/bridge';
import {coverPreview} from './templates';
import { indexNotebook, matchNotebook, normalizeQuery, type BookHit, type BookSearchIndex } from './search';
import {FAVORITE_LIMIT, TERM_LENGTH, normalizeLibraryState} from './library-state';

type Mode='all'|'favorites'|'recent';
type Scope='all'|'file'|'name'|'pages';
type Sort='modified'|'filename'|'title'|'opened';
interface Entry{book:Notebook;index:BookSearchIndex;weight:number}
interface Summary extends Pick<Notebook,'cover'|'coverStyle'|'spineColor'|'title'|'hasCover'>{pages:number;pageTitle?:string}
interface Hit{file:TFile;info?:Summary;hit:BookHit}
const summarize=(book:Notebook,hit:BookHit):Summary=>({title:book.title,cover:book.cover,coverStyle:book.coverStyle,spineColor:book.spineColor,
  hasCover:book.hasCover,pages:book.pages.length,pageTitle:hit.kind==='book'?undefined:book.pages[hit.index]?.title});
const PAGE_SIZE=40,META_CAP=128,HIT_LIMIT=2000,WEIGHT_LIMIT=32*1024*1024;
const sortNames=new Intl.Collator(undefined,{sensitivity:'base',numeric:true});
export class Library extends Modal{
  constructor(private plugin:PenbookPlugin){super(plugin.app);}
  private epoch=0;
  private generation=0;
  private metadataCache=new Map<string,Entry>();
  private weight=0;
  private inflight?:Promise<Entry|undefined>;
  private cancelHydration?:()=>void;
  onClose(){this.epoch++;this.generation++;this.cancelHydration?.();this.cancelHydration=undefined;this.metadataCache.clear();this.weight=0;this.contentEl.empty();}
  private async readEntry(file:TFile,alive:()=>boolean):Promise<Entry|undefined>{
    const key=file.path+'\0'+file.stat.mtime;
    while(this.inflight){await this.inflight;if(!alive())return;}
    const entry=this.metadataCache.get(key);
    if(entry){this.metadataCache.delete(key);this.metadataCache.set(key,entry);return entry;}
    const work=(async()=>{
      try{
        const book=await metadata(this.app,file),index=indexNotebook(book,file.basename);
        // Bound RAM only; neither extracted text nor page metadata go to settings.
        const weight=512+index.pages.reduce((n,p)=>n+192+(p.items.length+p.pdf.length+p.ocr.length+p.page.reduce((a,s)=>a+s.length,0))*4,0);
        const loaded={book,index,weight};
        if(alive()&&weight<=WEIGHT_LIMIT){
          this.metadataCache.set(key,loaded);this.weight+=weight;
          while(this.weight>WEIGHT_LIMIT||this.metadataCache.size>META_CAP){
            const oldest=this.metadataCache.keys().next().value;if(!oldest)break;
            this.weight-=this.metadataCache.get(oldest)!.weight;this.metadataCache.delete(oldest);
          }
        }
        return loaded;
      }catch{return undefined;}
    })();
    this.inflight=work;
    try{return await work;}finally{if(this.inflight===work)this.inflight=undefined;}
  }
  onOpen(){markDialog(this);
    const epoch=++this.epoch;
    this.modalEl.addClass('pb-library-modal');this.titleEl.setText(t("Penbook · 笔记本"));
    const controls=this.contentEl.createEl('search',{cls:'pb-library-controls'});
    const addSelect=<T extends string>(title:string,values:Record<T,string>,initial:T)=>{
      const id='pb-library-'+crypto.randomUUID(),field=controls.createDiv('pb-library-field');
      field.createEl('label',{text:title,attr:{for:id}});
      const el=field.createEl('select',{attr:{id}});
      for(const [value,text] of Object.entries<string>(values))el.createEl('option',{text,value});
      el.value=initial;return el;
    };
    const modeEl=addSelect<Mode>(t("列表"),{all:t("全部笔记本"),favorites:t("收藏"),recent:t("最近打开")},'all');
    const scopeEl=addSelect<Scope>(t("搜索范围"),{all:t("名称、标签与内容"),file:t("仅文件名或路径"),name:t("仅笔记本名与标签"),pages:t("仅页面和内容")},'all');
    const sortEl=addSelect<Sort>(t("排序"),{modified:t("最近修改"),filename:t("文件名"),title:t("笔记本名称"),opened:t("最近打开")},'modified');
    const files=this.app.vault.getFiles().filter(f=>f.extension==='penbook'&&!isCustomPaperPath(f.path)),folders=libraryFolderIndex(files);
    const folderField=controls.createDiv('pb-library-field pb-library-folder');
    const folderId='pb-library-'+crypto.randomUUID();
    folderField.createEl('label',{text:t("文件夹"),attr:{for:folderId}});
    const folderEl=folderField.createEl('select',{attr:{id:folderId}});
    folderEl.createEl('option',{text:t("全部文件夹"),value:''});
    folders.folders.forEach((folder,i)=>folderEl.createEl('option',{text:folder||t("保管库根目录"),value:String(i)}));
    folderEl.value='';
    const nested=folderField.createEl('label',{cls:'pb-library-folder-nested'});
    const descendants=nested.createEl('input',{attr:{type:'checkbox'}});
    descendants.checked=true;descendants.disabled=true;nested.createSpan({text:t("包括子文件夹")});
    const sid='pb-library-'+crypto.randomUUID();
    const field=controls.createDiv('pb-library-field pb-library-query');
    field.createEl('label',{text:t("搜索笔记本"),attr:{for:sid}});
    const search=field.createEl('input',{cls:'pb-library-search',attr:{id:sid,type:'search',autocomplete:'off',maxlength:String(TERM_LENGTH)}});
    const settings=this.contentEl.createEl('details',{cls:'pb-library-history'});
    settings.createEl('summary',{text:t("历史与隐私")});
    const hid='pb-library-'+crypto.randomUUID(),label=settings.createDiv('pb-library-history-label');
    const opt=label.createEl('input',{attr:{id:hid,type:'checkbox'}});
    label.createEl('label',{text:t("保留最近打开和已使用的搜索词"),attr:{for:hid}});
    const rid='pb-library-'+crypto.randomUUID(),resumeLabel=settings.createDiv('pb-library-history-label');
    const resume=resumeLabel.createEl('input',{attr:{id:rid,type:'checkbox'}});
    resumeLabel.createEl('label',{text:t("记住上次阅读位置"),attr:{for:rid}});
    settings.createEl('small',{text:t("续读默认开启，仅保留在此设备。最近打开和搜索词默认不保留，开启后可能随设置同步。「清除历史」会同时清除这两类记录。收藏只保存文件路径，不保存笔记内容。")});
    const clear=settings.createEl('button',{text:t("清除历史"),attr:{type:'button'}}),terms=settings.createDiv('pb-library-terms');
    const status=this.contentEl.createEl('p',{cls:'pb-search-status',attr:{role:'status'}}),progress=this.contentEl.createEl('progress',{cls:'pb-library-progress',attr:{'aria-label':t("读取笔记本索引进度")}});
    const list=this.contentEl.createEl('ul',{cls:'pb-library',attr:{role:'list','aria-label':t("笔记本搜索结果")}});
    const more=this.contentEl.createEl('button',{text:t("显示更多结果"),attr:{type:'button'}});
    let query='',mode:Mode='all',scope:Scope='all',sort:Sort='modified',rows:Hit[]=[],limit=PAGE_SIZE,skipped=0,busy=false,capped=false,hydration=0;
    const state=()=>this.plugin.settings.library??normalizeLibraryState();
    const save=(next:ReturnType<typeof state>)=>this.plugin.updateLibrary(next);
    const history=()=>{
      const s=state();opt.checked=s.keepHistory;resume.checked=readingPositionsEnabled(this.app);
      terms.empty();
      if(s.keepHistory)for(const term of s.terms)terms.createEl('button',{text:term,attr:{type:'button'}}).onclick=()=>{search.value=term;change();search.focus({preventScroll:true});};
    };
    const compare=(a:TFile,b:TFile)=>{
      if(sort==='opened'){
        const order=(recentOrder.get(a.path)??Number.MAX_SAFE_INTEGER)-(recentOrder.get(b.path)??Number.MAX_SAFE_INTEGER);
        if(order)return order;
      }
      if(sort==='modified'&&a.stat.mtime!==b.stat.mtime)return b.stat.mtime-a.stat.mtime;
      return sortNames.compare(a.basename,b.basename)||sortNames.compare(a.path,b.path);
    };
    let recentOrder=new Map<string,number>();
    const draw=()=>{
      if(epoch!==this.epoch)return;
      const focused=list.doc.activeElement,previous=focused?.localName==='button'&&list.contains(focused)?(focused as HTMLButtonElement).dataset.pbFocus:undefined;
      const buttons=new Map<string,HTMLButtonElement>(),favorites=new Set(state().favorites),selectedQuery=query,selectedTerm=search.value;
      list.empty();
      for(const {file,info,hit} of rows.slice(0,limit)){
        const name=info?.title||file.basename,item=list.createEl('li',{cls:'pb-library-entry'});
        const card=item.createEl('button',{cls:'pb-library-card',attr:{type:'button'}});
        const cover=card.createDiv({cls:'pb-book-cover',attr:{'aria-hidden':'true'}});
        if(info&&info.hasCover!==false)coverPreview(cover,info);
        else cover.setText(name.slice(0,1).toUpperCase());
        card.createEl('strong',{text:name});
        card.createEl('small',{text:hit.kind==='book'?(info?(info.pages===1?t('1 页 · {0}',file.path):t('{0} 页 · {1}',info.pages,file.path)):file.path):
          info?.pageTitle?t('第 {0} 页 · {1}',hit.index+1,info.pageTitle):t('第 {0} 页',hit.index+1)});
        const focusKey=file.path+'\0'+(hit.kind==='book'?'book':hit.pageId);
        card.dataset.pbFocus=focusKey;buttons.set(focusKey,card);
        const favorite=favorites.has(file.path),star=item.createEl('button',{cls:'pb-library-favorite',text:favorite?'★':'☆',attr:{type:'button','aria-label':favorite?t('取消收藏：{0}',name):t('收藏：{0}',name),'aria-pressed':String(favorite)}});
        star.dataset.pbFocus=focusKey+'\0favorite';buttons.set(star.dataset.pbFocus,star);
        star.onclick=()=>{
          const now=state(),present=now.favorites.includes(file.path);
          if(!present&&now.favorites.length>=FAVORITE_LIMIT){new Notice(t("收藏已达上限，请先取消一项。"));return;}
          save({...now,favorites:present?now.favorites.filter(p=>p!==file.path):[file.path,...now.favorites]});
          if(mode==='favorites')void refresh();else draw();
        };
        card.onclick=event=>void (async()=>{
          try{
            const leaf=this.app.workspace.getLeaf(false);
            const release=hit.kind!=='book'?explicitReadingOpen(leaf,file.path):undefined;
            try{await this.plugin.openNotebook(leaf,file,event.isTrusted);}finally{release?.();}
            if(selectedQuery&&state().keepHistory)this.plugin.rememberLibrarySearch(selectedTerm);
            if(epoch===this.epoch)this.close();
            if(hit.kind!=='book'&&leaf.view instanceof PenbookView)await leaf.view.goToSearchHit(hit,selectedQuery);
          }catch(e){new Notice(t('Penbook：{0}',String(e)));}
        })();
      }
      more.hidden=rows.length<=limit;
      if(previous)(buttons.get(previous)??search).focus({preventScroll:true});
      const unread=skipped?(skipped===1?t(' · 1 本无法读取'):t(' · {0} 本无法读取',skipped)):'';
      status.setText(capped?t('已到前 {0} 条匹配；请缩小搜索范围。',HIT_LIMIT):busy?
        t('已找到 {0} 条，继续读取中…',rows.length):rows.length?(rows.length===1?t('1 条结果'):t('{0} 条结果',rows.length))+unread:
        mode==='recent'&&!state().keepHistory?t('历史已关闭。可在“历史与隐私”中开启。'):
        skipped?t('没有匹配的笔记本 · {0} 本无法读取。',skipped):t('没有匹配的笔记本。'));
    };
    const hydrateCards=()=>{
      this.cancelHydration?.();this.cancelHydration=undefined;
      if(query||mode!=='all'||sort==='title')return;
      const id=++hydration,token=this.generation,visible=rows.slice(0,limit).filter(r=>!r.info);
      const alive=()=>epoch===this.epoch&&token===this.generation&&id===hydration;
      // First paint needs paths and filesystem stats only. Fill in cover/title
      // later, and only for cards the user has chosen to display.
      const timer=search.win.setTimeout(()=>void(async()=>{
        let i=0;
        for(const row of visible){
          if(!alive())return;
          const entry=await this.readEntry(row.file,alive);if(!alive())return;
          if(entry)row.info=summarize(entry.book,row.hit);
          if(++i%8===0)draw();
        }
        if(alive())draw();
      })(),120);
      this.cancelHydration=()=>search.win.clearTimeout(timer);
    };
    const refresh=async()=>{
      this.cancelHydration?.();this.cancelHydration=undefined;
      const token=++this.generation,alive=()=>epoch===this.epoch&&token===this.generation;
      const current=state();recentOrder=new Map(current.recent.map((r,i)=>[r.path,i]));
      const fav=new Set(current.favorites);
      const folder=folderEl.value===''?undefined:folders.folders[Number(folderEl.value)];
      const selected=folders.candidates(folder,descendants.checked).filter(f=>mode==='all'||(mode==='favorites'?fav.has(f.path):recentOrder.has(f.path))).sort(compare);
      const requiresRead=(!!query&&scope!=='file')||sort==='title';
      const byFile=(f:TFile)=>normalizeQuery(f.path).includes(query);
      const toRead=scope==='file'&&query?selected.filter(byFile):selected;
      rows=[];skipped=0;capped=false;busy=requiresRead&&toRead.length>0;progress.hidden=!busy;
      if(!busy){
        rows=toRead.map(file=>{
          const cached=this.metadataCache.get(file.path+'\0'+file.stat.mtime),hit:BookHit={kind:'book'};
          return{file,info:cached?summarize(cached.book,hit):undefined,hit};
        });
        draw();hydrateCards();return;
      }
      progress.max=toRead.length;progress.value=0;
      draw();
      for(const [i,file] of toRead.entries()){
        const entry=await this.readEntry(file,alive);if(!alive())return;
        if(!entry){skipped++;if(!query||scope==='file')rows.push({file,hit:{kind:'book'}});}
        else if(!query||scope==='file')rows.push({file,info:summarize(entry.book,{kind:'book'}),hit:{kind:'book'}});
        else for(const hit of matchNotebook(entry.index,query,scope)){
          if(rows.length>=HIT_LIMIT){capped=true;break;}
          rows.push({file,info:summarize(entry.book,hit),hit});
        }
        progress.value=i+1;if(capped)break;
        if((i+1)%12===0&&sort!=='title'){draw();await new Promise<void>(ok=>search.win.setTimeout(ok,0));if(!alive())return;}
      }
      if(sort==='title')rows.sort((a,b)=>sortNames.compare(a.info?.title||a.file.basename,b.info?.title||b.file.basename)||compare(a.file,b.file));
      busy=false;progress.hidden=true;draw();
    };
    const change=()=>{
      query=normalizeQuery(search.value);
      mode=modeEl.value as Mode;scope=scopeEl.value as Scope;sort=sortEl.value as Sort;
      descendants.disabled=folderEl.value==='';
      limit=PAGE_SIZE;void refresh();
    };
    search.addEventListener('input',event=>{if(!('isComposing' in event&&event.isComposing))change();});
    search.addEventListener('compositionend',change);
    search.addEventListener('keydown',event=>{if(event.key==='ArrowDown'&&!event.isComposing&&rows.length){event.preventDefault();list.querySelector<HTMLButtonElement>('.pb-library-card')?.focus();}});
    modeEl.onchange=()=>{sortEl.value=modeEl.value==='recent'?'opened':'modified';change();};
    scopeEl.onchange=sortEl.onchange=folderEl.onchange=descendants.onchange=change;
    more.onclick=()=>{const from=limit;limit+=PAGE_SIZE;draw();hydrateCards();list.querySelectorAll<HTMLButtonElement>('.pb-library-card')[from]?.focus();};
    resume.onchange=()=>{setReadingPositionsEnabled(this.app,resume.checked);history();};
    opt.onchange=()=>{save({...state(),keepHistory:opt.checked,recent:[],terms:[]});history();change();if(!opt.checked)opt.focus({preventScroll:true});};
    clear.onclick=()=>{clearReadingPositions(this.app);save({...state(),recent:[],terms:[]});history();change();};
    history();change();search.focus({preventScroll:true});
  }
}
