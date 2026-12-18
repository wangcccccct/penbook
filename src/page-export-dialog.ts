import {markDialog} from './popup-motion';
import {t} from './i18n';
import {App,Modal} from 'obsidian';
import {choosePageIds,EXPORT_PAGE_CHUNK,type ExportMode,type PageChoice} from './page-export-options';
export interface ExportChoice {ids:Set<string>;mode:ExportMode}

export function selectPdfPages(app:App,pages:readonly PageChoice[],current:string,destination?:string):Promise<ExportChoice|null>{
  return new Promise(resolve=>{
    class PageExportModal extends Modal {
      private result:ExportChoice|null=null;
      onOpen(){markDialog(this);
        this.titleEl.setText(t("选择页面导出 PDF"));
        const content=this.contentEl,form=content.createEl('form',{cls:'pb-export-form',attr:{'aria-label':t("选择页面导出 PDF")}});
        let chosen=new Set(pages.some(p=>p.id===current)?[current]:[]);
        let start=Math.max(0,Math.floor(pages.findIndex(p=>p.id===current)/EXPORT_PAGE_CHUNK))*EXPORT_PAGE_CHUNK;
        let edited=false;
        const makeButton=(host:HTMLElement,text:string,fn:()=>void)=>{const b=host.createEl('button',{text,attr:{type:'button'}});b.addEventListener('click',fn);return b;};
        const quick=form.createDiv('pb-export-actions');
        makeButton(quick,t("只选当前页"),()=>{chosen=new Set(pages.some(p=>p.id===current)?[current]:[]);resetRange();draw();});
        makeButton(quick,t("选整本"),()=>{chosen=new Set(pages.map(p=>p.id));resetRange();draw();});
        makeButton(quick,t("清空"),()=>{chosen.clear();resetRange();draw();});
        const ranges=form.createEl('label',{text:t("或输入页码，如 1,3-5"),cls:'pb-export-field'});
        const range=ranges.createEl('input',{attr:{type:'text',name:'pages',autocapitalize:'none',spellcheck:'false',autocomplete:'off',maxlength:'100000'}});
        makeButton(form,t("应用页码（替换所选）"),apply);
        const rangeError=form.createEl('p',{cls:'pb-export-error',attr:{role:'alert'}});
        const group=form.createEl('fieldset',{cls:'pb-export-pages'});
        group.createEl('legend',{text:t("页面")});
        const rows=group.createDiv({cls:'pb-export-list',attr:{tabindex:'0','aria-label':t("可选择的页面")}});
        const paging=form.createDiv('pb-export-actions');
        const previous=makeButton(paging,t("上一组"),()=>{start=Math.max(0,start-EXPORT_PAGE_CHUNK);draw();});
        const pageStatus=paging.createSpan({attr:{'aria-live':'polite'}});
        const next=makeButton(paging,t("下一组"),()=>{start+=EXPORT_PAGE_CHUNK;draw();});
        const modeLabel=form.createEl('label',{cls:'pb-export-field',text:t("内容")});
        const mode=modeLabel.createEl('select',{attr:{name:'mode'}});
        for(const [value,text] of [['all',t("背景与批注")],['ink',t("仅笔迹与对象")],['background',t("仅背景")]])mode.createEl('option',{text,attr:{value}});
        if(destination)form.createEl('p',{text:t("保存到：{0}",destination),cls:'pb-export-destination'});
        const status=form.createEl('p',{attr:{role:'status'}});
        const actions=form.createDiv('pb-export-actions');
        makeButton(actions,t("取消"),()=>this.close());form.addEventListener('submit',e=>{
          e.preventDefault();
          if(edited){rangeError.setText(t("页码还未应用。请先应用，或清空页码继续。"));range.focus();return;}
          if(!chosen.size){rangeError.setText(t("请至少选择一页。"));rows.focus();return;}
          this.result={ids:new Set(chosen),mode:mode.value as ExportMode};this.close();
        });
        actions.createEl('button',{text:t("导出所选页"),cls:'mod-cta',attr:{type:'submit'}});
        range.addEventListener('input',()=>{edited=range.value!=='';range.removeAttribute('aria-invalid');rangeError.setText('');});
        range.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();apply();}});
        function apply(){
          try{chosen=choosePageIds(range.value,pages);resetRange();draw();}
          catch(error){rangeError.setText(error instanceof Error?error.message:String(error));range.setAttribute('aria-invalid','true');range.focus();}
        }
        function resetRange(){edited=false;range.value='';range.removeAttribute('aria-invalid');rangeError.setText('');}
        function draw(){
          const stop=Math.min(pages.length,start+EXPORT_PAGE_CHUNK);
          rows.empty();
          for(let i=start;i<stop;i++){
            const page=pages[i],label=rows.createEl('label',{cls:'pb-export-page'});
            const checkbox=label.createEl('input',{attr:{type:'checkbox',name:'selected-page',value:page.id}});
            checkbox.checked=chosen.has(page.id);
            label.createSpan({text:t("第 {0} 页{1}{2}",i+1,page.title?' · '+page.title:'',page.locked?t("（已锁定，可导出）"):'')});
            checkbox.addEventListener('change',()=>{if(checkbox.checked)chosen.add(page.id);else chosen.delete(page.id);updateStatus();});
          }
          rows.scrollTop=0;
          pageStatus.setText(pages.length?`${start+1}–${stop} / ${pages.length}`:t("无页面"));
          previous.disabled=start===0;next.disabled=stop>=pages.length;updateStatus();
        }
        function updateStatus(){status.setText(t("已选择 {0} / {1} 页",chosen.size,pages.length));}
        draw();
      }
      onClose(){this.contentEl.empty();resolve(this.result);}
    }
    new PageExportModal(app).open();
  });
}
