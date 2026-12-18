import {markDialog,removeSurface} from './popup-motion';
import {t} from './i18n';
import { App, Modal, Setting, FuzzySuggestModal, TFile } from 'obsidian';
import { Item } from './model';
import { tableCells, tableSize } from './table';
let closePopover:(()=>void)|undefined;
let popoverAnchor:HTMLElement|undefined;
const anchorKey=(el:HTMLElement)=>el.dataset.pbPopoverKey??el.getAttribute('aria-label');
function sameAnchor(el:HTMLElement){return el===popoverAnchor||!!popoverAnchor&&!!anchorKey(el)&&anchorKey(el)===anchorKey(popoverAnchor);}
export function dismissPopoverFor(anchor:HTMLElement){if(closePopover&&sameAnchor(anchor)){closePopover();return true;}return false;}
export function popover(anchor:HTMLElement,build:(content:HTMLElement,close:()=>void)=>void,onClose?:()=>void){
  closePopover?.();const {doc,win}=anchor;const panel=doc.body.createDiv('pb-popover');panel.setAttribute('role','dialog');const arrow=doc.body.createDiv('pb-popover-arrow');const events=new AbortController();
  let observer:ResizeObserver|undefined,closed=false;
  const close=()=>{if(closed)return;closed=true;observer?.disconnect();events.abort();removeSurface(panel);removeSurface(arrow);if(closePopover===close){closePopover=undefined;popoverAnchor=undefined;}if(anchor.isConnected)anchor.focus({preventScroll:true});onClose?.();};closePopover=close;popoverAnchor=anchor;
  const original=anchor.getBoundingClientRect();
  const position=()=>{const r=anchor.isConnected?anchor.getBoundingClientRect():original,below=win.innerHeight-r.bottom-20,above=panel.scrollHeight>below&&r.top-20>below;panel.style.maxHeight=`${Math.max(120,Math.min(win.innerHeight-16,above?r.top-20:below))}px`;const width=panel.offsetWidth,height=panel.offsetHeight,left=Math.max(8,Math.min(r.left+r.width/2-width/2,win.innerWidth-width-8)),top=Math.max(8,Math.min(win.innerHeight-height-8,above?r.top-height-12:r.bottom+12));panel.style.left=`${left}px`;panel.style.top=`${top}px`;arrow.style.left=`${left+Math.max(18,Math.min(width-18,r.left+r.width/2-left))-6}px`;arrow.style.top=`${above?top+height-6:top-6}px`;arrow.toggleClass('pb-arrow-above',above);};
  build(panel,close);position();observer=new ResizeObserver(position);observer.observe(panel);
  doc.addEventListener('pointerdown',e=>{const target=e.target as HTMLElement,button=target.closest<HTMLElement>('button');if(panel.classList.contains('pb-sampling')&&target.closest('.pb-sampling .pb-interaction'))return;if(!panel.contains(target)&&!anchor.contains(target)&&!(button&&sameAnchor(button)))close();},{capture:true,signal:events.signal});
  doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.classList.contains('pb-sampling')){e.preventDefault();e.stopPropagation();close();}},{capture:true,signal:events.signal});
  win.addEventListener('resize',close,{signal:events.signal});panel.querySelector<HTMLElement>('input,button')?.focus({preventScroll:true});
}
let lastToolAnchor:HTMLElement|null=null;
export function rememberAnchor(anchor:HTMLElement|null){lastToolAnchor=anchor;if(!anchor)closePopover?.();}
export function toolAnchor(){const active=activeDocument.activeElement?.instanceOf(HTMLElement)?activeDocument.activeElement.closest<HTMLElement>('.pb-button'):null;return active??(lastToolAnchor?.isConnected?lastToolAnchor:null);}
export function colorPopover(anchor:HTMLElement,value:string,apply:(color:string)=>void){
  popover(anchor,(panel,close)=>{panel.setAttribute('aria-label',t("墨水颜色"));let current=value;
    colorControl(panel,value,color=>current=color);
    new Setting(panel).addButton(b=>b.setButtonText(t("取消")).onClick(close)).addButton(b=>b.setButtonText(t("确定")).setCta().onClick(()=>{apply(current);close();}));
  });
}
export function colorControl(parent:HTMLElement,value:string,change:(color:string)=>void){
  const picker=parent.createDiv('pb-color-picker'),plane=picker.createDiv('pb-color-plane'),handle=plane.createDiv('pb-color-handle');
  plane.tabIndex=0;plane.setAttribute('role','slider');plane.setAttribute('aria-label',t("颜色饱和度与亮度"));
  const hue=picker.createEl('input',{cls:'pb-hue',attr:{type:'range',min:'0',max:'360',step:'1','aria-label':t("色相")}});
  const row=picker.createDiv('pb-color-value'),sample=row.createDiv('pb-color-preview'),hex=row.createEl('input',{attr:{type:'text','aria-label':t("十六进制颜色"),value}});
  let h=0,s=1,v=1;
  const read=(color:string)=>{const n=parseInt(color.slice(1),16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;v=max;s=max?d/max:0;h=d?60*(max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4):0;hue.value=String(h);};
  const update=()=>{const c=v*s,x=c*(1-Math.abs((h/60)%2-1)),m=v-c;const rgb=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];const color='#'+rgb.map(n=>Math.round((n+m)*255).toString(16).padStart(2,'0')).join('');plane.style.backgroundColor=`hsl(${h} 100% 50%)`;handle.style.left=`${s*100}%`;handle.style.top=`${(1-v)*100}%`;sample.style.background=color;hex.value=color;plane.setAttribute('aria-valuetext',color);change(color);};
  hue.oninput=()=>{h=Number(hue.value);update();};hex.onchange=()=>{if(/^#[0-9a-f]{6}$/i.test(hex.value)){read(hex.value);update();}else update();};
  const point=(e:PointerEvent)=>{const r=plane.getBoundingClientRect();s=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));v=1-Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));update();};
  plane.onpointerdown=e=>{e.preventDefault();plane.setPointerCapture(e.pointerId);point(e);};plane.onpointermove=e=>{if(plane.hasPointerCapture(e.pointerId))point(e);};
  plane.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();s=Math.max(0,Math.min(1,s+(e.key==='ArrowRight'?.02:e.key==='ArrowLeft'?-.02:0)));v=Math.max(0,Math.min(1,v+(e.key==='ArrowUp'?.02:e.key==='ArrowDown'?-.02:0)));update();};read(value);update();
}
export interface Field { key:string; name:string; value:string; type?:'text'|'textarea'|'color'|'number'; options?:Record<string,string> }
export function sizeControl(parent:HTMLElement,title:string,value:number,min:number,max:number,step:number,kind:'circle'|'line',change:(value:number)=>void){
  const control=parent.createDiv('pb-size-control');
  const preview=control.createDiv('pb-size-preview');preview.setAttribute('aria-hidden','true');
  const sample=preview.createDiv(kind==='circle'?'pb-size-circle':'pb-size-line');
  const range=control.createEl('input',{attr:{type:'range',min:String(min),max:String(max),step:String(step),value:String(value),'aria-label':title}});
  const update=()=>{const n=Number(range.value);sample.style.width=kind==='circle'?`${n*2}px`:'64px';sample.style.height=kind==='circle'?`${n*2}px`:`${n}px`;range.setAttribute('aria-valuetext',String(n));range.title=`${title}：${n}`;};
  range.oninput=()=>{update();change(Number(range.value));};update();return control;
}
export function sizeDialog(app:App,title:string,value:number,min:number,max:number,step:number,kind:'circle'|'line'):Promise<number|null>{
  return new Promise(resolve=>{
    const anchor=toolAnchor();if(anchor){let current=value,done=false;popover(anchor,(panel,close)=>{panel.addClass('pb-size-popover');panel.createEl('h3',{text:title});sizeControl(panel,title,current,min,max,step,kind,n=>current=n);new Setting(panel).addButton(b=>b.setButtonText(t("取消")).onClick(()=>{resolve(null);close();})).addButton(b=>b.setButtonText(t("确定")).setCta().onClick(()=>{done=true;resolve(current);close();}));const observer=new MutationObserver(()=>{if(!panel.isConnected){observer.disconnect();if(!done)resolve(null);}});observer.observe(panel.doc.body,{childList:true});});return;}
    class SizeDialog extends Modal {
      result:number|null=null;current=value;
      onOpen(){markDialog(this);this.titleEl.setText(title);this.contentEl.addClass('pb-size-dialog');sizeControl(this.contentEl,title,this.current,min,max,step,kind,n=>this.current=n);
        new Setting(this.contentEl).addButton(b=>b.setButtonText(t("取消")).onClick(()=>this.close())).addButton(b=>b.setButtonText(t("确定")).setCta().onClick(()=>{this.result=this.current;this.close();}));}
      onClose(){resolve(this.result);this.contentEl.empty();}
    }
    new SizeDialog(app).open();
  });
}
export function confirmAction(app:App,title:string,message:string,confirm=t("确定")):Promise<boolean>{
  return new Promise(resolve=>{
    class Confirmation extends Modal {
      confirmed=false;
      onOpen(){markDialog(this);
        this.titleEl.setText(title);
        this.contentEl.createEl('p',{text:message});
        new Setting(this.contentEl)
          .addButton(b=>b.setButtonText(t("取消")).onClick(()=>this.close()))
          .addButton(b=>b.setButtonText(confirm).setClass('mod-warning').onClick(()=>{this.confirmed=true;this.close();}));
      }
      onClose(){resolve(this.confirmed);this.contentEl.empty();}
    }
    new Confirmation(app).open();
  });
}
function tableGrid(parent:HTMLElement,current:{rows:number;columns:number},choose:(rows:number,columns:number)=>void){
  parent.addClass('pb-table-size-picker');
  const status=parent.createEl('p',{cls:'pb-grid-size',text:t("{0} 行 × {1} 列",current.rows,current.columns)});
  const grid=parent.createDiv({cls:'pb-table-picker',attr:{role:'group','aria-label':t("选择表格大小")}});
  const buttons:HTMLButtonElement[]=[];
  const preview=(index:number)=>{
    const row=Math.floor(index/8),col=index%8;
    status.setText(t("{0} 行 × {1} 列",row+1,col+1));
    buttons.forEach((b,i)=>b.toggleClass('is-picked',Math.floor(i/8)<=row&&i%8<=col));
  };
  for(let i=0;i<64;i++){
    const r=Math.floor(i/8)+1,c=i%8+1,b=grid.createEl('button',{attr:{type:'button','aria-label':t("{0} 行 × {1} 列",r,c)}});
    buttons.push(b);b.tabIndex=i===0?0:-1;
    b.onpointerenter=()=>preview(i);b.onfocus=()=>{buttons.forEach(x=>x.tabIndex=x===b?0:-1);preview(i);};
    b.onclick=()=>choose(r,c);
    b.onkeydown=e=>{const offset=({ArrowLeft:-1,ArrowRight:1,ArrowUp:-8,ArrowDown:8} as Record<string,number>)[e.key];
      if(offset){e.preventDefault();buttons[Math.max(0,Math.min(63,i+offset))].focus();}};
  }
  if(current.rows<=8&&current.columns<=8){
    const i=(current.rows-1)*8+current.columns-1;preview(i);buttons[0].tabIndex=-1;buttons[i].tabIndex=0;
  }
  const custom=parent.createEl('details',{cls:'pb-table-custom'});custom.createEl('summary',{text:t("自定义行列数")});return custom;
}
export function form(app:App,title:string,fields:Field[],confirm=t("确定"),signal?:AbortSignal,gridSize?:{rows:number;columns:number}):Promise<Record<string,string>|null> {
  return new Promise(resolve=>{
    if(signal?.aborted){resolve(null);return;}
    let abort:()=>void;
    const settle=(value:Record<string,string>|null)=>{signal?.removeEventListener('abort',abort);resolve(value);};
    const anchor=toolAnchor();if(anchor){const values=Object.fromEntries(fields.map(f=>[f.key,f.value]));let done=false;
      popover(anchor,(panel,close)=>{abort=close;signal?.addEventListener('abort',abort,{once:true});panel.createEl('h3',{text:title});const controls=gridSize?tableGrid(panel,gridSize,(r,c)=>{done=true;settle({rows:String(r),columns:String(c)});close();}):panel;for(const f of fields){const setting=new Setting(controls).setName(f.name);
        if(f.options)setting.addDropdown(d=>d.addOptions(f.options!).setValue(f.value).onChange(v=>values[f.key]=v));
        else if(f.type==='color')colorControl(setting.controlEl,f.value,v=>values[f.key]=v);
        else if(f.type==='textarea')setting.addTextArea(t=>t.setValue(f.value).onChange(v=>values[f.key]=v));
        else setting.addText(t=>{t.inputEl.type=f.type??'text';t.setValue(f.value).onChange(v=>values[f.key]=v);});}
        new Setting(panel).addButton(b=>b.setButtonText(t("取消")).onClick(()=>{settle(null);close();})).addButton(b=>b.setButtonText(confirm).setCta().onClick(()=>{done=true;settle(values);close();}));
        const observer=new MutationObserver(()=>{if(!panel.isConnected){observer.disconnect();if(!done)settle(null);}});observer.observe(panel.doc.body,{childList:true});});return;}
    class Dialog extends Modal {
      done=false; values=Object.fromEntries(fields.map(f=>[f.key,f.value]));
      onOpen(){markDialog(this);
        this.titleEl.setText(title);
        const controls=gridSize?tableGrid(this.contentEl,gridSize,(r,c)=>{this.done=true;settle({rows:String(r),columns:String(c)});this.close();}):this.contentEl;
        for(const f of fields){const s=new Setting(controls).setName(f.name);
          if(f.options)s.addDropdown(d=>d.addOptions(f.options!).setValue(f.value).onChange(v=>this.values[f.key]=v));
          else if(f.type==='textarea')s.addTextArea(t=>t.setValue(f.value).onChange(v=>this.values[f.key]=v));
          else s.addText(t=>{t.inputEl.type=f.type??'text';t.setValue(f.value).onChange(v=>this.values[f.key]=v);});
        }
        new Setting(this.contentEl).addButton(b=>b.setButtonText(t("取消")).onClick(()=>this.close())).addButton(b=>b.setButtonText(confirm).setCta().onClick(()=>{this.done=true;settle(this.values);this.close();}));
      }
      onClose(){if(!this.done)settle(null);this.contentEl.empty();}
    }
    const dialog=new Dialog(app);abort=()=>dialog.close();signal?.addEventListener('abort',abort,{once:true});dialog.open();
  });
}
export function pickFile(app:App,filter:(file:TFile)=>boolean,title:string):Promise<TFile|null>{
  return new Promise(resolve=>{
    class Picker extends FuzzySuggestModal<TFile>{
      done=false;getItems(){return this.app.vault.getFiles().filter(filter);}getItemText(f:TFile){return f.path;}
      onChooseItem(f:TFile){this.done=true;resolve(f);}onClose(){super.onClose();if(!this.done)resolve(null);}
    }
    const p=new Picker(app);markDialog(p);p.setPlaceholder(title);p.open();
  });
}
export async function localFile(accept:string):Promise<File|null>{
  return new Promise(resolve=>{
    const input=createEl('input');input.type='file';input.accept=accept;
    input.onchange=()=>resolve(input.files?.[0]??null);input.addEventListener('cancel',()=>resolve(null));input.click();
  });
}

export function editTable(app:App,table:Item,cell?:[number,number]):Promise<Pick<Item,'rows'|'columns'|'cells'>|null>{
  return new Promise(resolve=>{
    class TableDialog extends Modal {
      result:Pick<Item,'rows'|'columns'|'cells'>|null=null;
      rows=tableSize(table).rows;columns=tableSize(table).columns;cells=tableCells(table);
      onOpen(){markDialog(this);
        this.titleEl.setText(t("编辑表格"));this.modalEl.addClass('pb-table-dialog');
        const controls=this.contentEl.createDiv(),grid=this.contentEl.createDiv('pb-table-grid');
        const draw=()=>{
          grid.empty();const tbody=grid.createEl('table').createEl('tbody');
          for(let r=0;r<this.rows;r++){const tr=tbody.createEl('tr');for(let c=0;c<this.columns;c++){
            const input=tr.createEl('td').createEl('textarea',{attr:{'aria-label':t("第 {0} 行，第 {1} 列",r+1,c+1),rows:'2'}});input.value=this.cells[r]?.[c]??'';
            input.oninput=()=>{this.cells[r]??=[];this.cells[r][c]=input.value;};
            if(cell?.[0]===r&&cell?.[1]===c)input.win.requestAnimationFrame(()=>input.focus());
          }}
        };
        for(const [key,label,max]of [['rows',t("行数"),50],['columns',t("列数"),30]]as const)new Setting(controls).setName(label).addText(t=>{t.inputEl.type='number';t.inputEl.min='1';t.inputEl.max=String(max);t.setValue(String(this[key])).onChange(v=>{const n=Number(v);if(Number.isInteger(n)&&n>=1&&n<=max){this[key]=n;draw();}});});
        draw();new Setting(this.contentEl).addButton(b=>b.setButtonText(t("取消")).onClick(()=>this.close())).addButton(b=>b.setButtonText(t("保存")).setCta().onClick(()=>{this.result={rows:this.rows,columns:this.columns,cells:tableCells({...table,cells:this.cells},this.rows,this.columns)};this.close();}));
      }
      onClose(){resolve(this.result);this.contentEl.empty();}
    }
    new TableDialog(app).open();
  });
}
