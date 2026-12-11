import {Modal} from 'obsidian';
import type {App} from 'obsidian';
import {moveToolbarTool,normalizeToolbar,requiredTool,resetToolbar,toolbarLayout,WRITING_TOOLS,type ToolbarPreferences,type WritingTool} from './writing-toolbar';

export class WritingToolbarDialog extends Modal{
  constructor(app:App,private readonly initial:ToolbarPreferences|undefined,private readonly save:(settings:ToolbarPreferences)=>void){super(app);}
  onOpen(){
    this.titleEl.setText('自定书写工具栏');
    const root=this.contentEl,button= (parent:HTMLElement,text:string,label?:string)=>parent.createEl('button',{text,attr:{type:'button',...(label?{'aria-label':label}:{})}});
    root.createEl('p',{text:'只调整中间书写工具。常用工具始终可见；通过快捷键启用已隐藏的工具时，会暂时显示该工具。'});
    let draft=normalizeToolbar(this.initial);
    const list=root.createEl('ol',{cls:'pb-writing-toolbar-edit'}),status=root.createEl('p',{attr:{role:'status'}});
    const rows=new Map<WritingTool,{li:HTMLLIElement;visible:HTMLInputElement;up:HTMLButtonElement;down:HTMLButtonElement}>();
    const refresh=(focus?:HTMLElement)=>{
      const order=toolbarLayout({...draft,hidden:[]});
      order.forEach((id,i)=>{
        const row=rows.get(id)!;
        if(list.children[i]!==row.li)list.insertBefore(row.li,list.children[i]??null);
        row.visible.checked=!draft.hidden.includes(id);row.up.disabled=i===0;row.down.disabled=i===order.length-1;
      });
      focus?.focus({preventScroll:true});
    };
    for(const [id,name] of WRITING_TOOLS){
      const li=list.createEl('li'),label=li.createEl('label'),visible=label.createEl('input',{attr:{type:'checkbox','aria-label':'显示'+name}});
      label.createSpan({text:name});
      if(requiredTool(id)){visible.disabled=true;label.createEl('small',{text:'始终显示'});}
      visible.onchange=()=>{draft={...draft,hidden:visible.checked?draft.hidden.filter(v=>v!==id):[...draft.hidden,id]};};
      const up=button(li,'上移',`上移${name}`),down=button(li,'下移',`下移${name}`);
      const move=(delta:-1|1)=>{draft=moveToolbarTool(draft,id,delta);refresh();const newOffset=toolbarLayout({...draft,hidden:[]}).indexOf(id);const b=delta<0?up:down;(b.disabled?(delta<0?down:up):b).focus({preventScroll:true});status.setText(`${name}已移到第 ${newOffset+1} 位`);};
      up.onclick=()=>move(-1);down.onclick=()=>move(1);
      rows.set(id,{li,visible,up,down});
    }
    const actions=root.createDiv('pb-writing-toolbar-actions');
    const reset=button(actions,'恢复默认'),cancel=button(actions,'取消'),save=button(actions,'应用');
    save.addClass('mod-cta');
    reset.onclick=()=>{draft=resetToolbar(draft);refresh(reset);status.setText('已恢复默认，点「应用」保存。');};
    cancel.onclick=()=>this.close();
    save.onclick=()=>{this.close();this.save(draft);};
    refresh();reset.focus({preventScroll:true});
  }
  onClose(){this.contentEl.empty();}
}
