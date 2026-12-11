import {Modal,type App} from 'obsidian';
import {drawDatedPlanner,makePlanner,plannerOutline,type PlannerLocale,type PlannerOptions,type PlannerWeekStart} from './dated-planner';
import {newPage,type Notebook} from './model';

function localNowMonth(){
 const d=new Date();
 return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
export function datedPlannerWizard(app:App):Promise<Notebook|null>{
 return new Promise(resolve=>{
  class PlannerDialog extends Modal{
   private result:Notebook|null=null;
   private preview?:PlannerOptions;
   onOpen(){
    this.titleEl.setText('新建手写计划本');
    const root=this.contentEl;
    root.createEl('p',{text:'在所选月份生成可直接手写的月历，也可加上有互相跳转链接的周计划。只创建新笔记本，不使用设备日历或网络。'});
    const form=root.createEl('form',{cls:'pb-dated-planner-form'});
    const input=(label:string,value:string,maxlength:number)=>{
     const l=form.createEl('label',{text:label}),i=l.createEl('input',{attr:{type:'text',maxlength:String(maxlength),autocomplete:'off',spellcheck:'false'}});
     i.value=value;return i;
    };
    const title=input('名称','手写计划本',70);
    const first=input('起始月份（YYYY-MM）',localNowMonth(),7);
    const last=input('结束月份（YYYY-MM）',localNowMonth(),7);
    const select=(title:string,values:readonly (readonly [string,string])[])=>{
     const label=form.createEl('label',{text:title}),s=label.createEl('select');
     for(const[value,text]of values)s.createEl('option',{text,attr:{value}});
     return s;
    };
    const wk=select('每周第一天',[['1','星期一'],['0','星期日']]);
    const lang=select('日期显示语言',[['zh-CN','简体中文'],['zh-TW','繁體中文'],['en-US','English']]);
    const weeks=form.createEl('label');const include=weeks.createEl('input',{attr:{type:'checkbox'}});weeks.createSpan({text:'同时生成周计划'});
    const error=form.createEl('p',{attr:{role:'alert'}});
    const preview=form.createDiv('pb-dated-planner-preview');
    const actions=form.createDiv('pb-dated-planner-actions');
    const button=(text:string,type:string)=>actions.createEl('button',{text,attr:{type}});
    button('取消','button').addEventListener('click',()=>this.close());
    button('预览范围','button').addEventListener('click',()=>this.showPreview());
    const create=button('创建计划本','submit');create.addClass('mod-cta');create.disabled=true;
    const dirty=()=>{this.preview=undefined;create.disabled=true;preview.empty();error.setText('');};
    form.addEventListener('input',dirty);form.addEventListener('change',dirty);
    form.addEventListener('submit',e=>{
     e.preventDefault();
     if(!this.preview){this.showPreview();return;}
     try{this.result=makePlanner(this.preview);this.close();}
     catch(error_){error.setText(error_ instanceof Error?error_.message:'无法创建计划本。');}
    });
    title.focus();
    this.showPreview=()=>{
     dirty();
     const draft:PlannerOptions={title:title.value.trim(),startMonth:first.value.trim(),endMonth:last.value.trim(),weekStart:Number(wk.value) as PlannerWeekStart,includeWeeks:include.checked,locale:lang.value as PlannerLocale};
     try{
      if(!draft.title||draft.title.length>70)throw Error('请输入 1–70 个字符的名称。');
      const outline=plannerOutline(draft);
      preview.createEl('strong',{text:`${draft.startMonth} 至 ${draft.endMonth} · 月历 ${outline.months.length} 页、周计划 ${outline.weeks.length} 页，共 ${outline.total} 页`});
      const p=newPage('planner'),canvas=preview.createEl('canvas',{attr:{'aria-label':'首月预览'}});
      p.datedPlanner={kind:'month',startDay:outline.first,fromDay:outline.first,lastDay:outline.last,weekStart:draft.weekStart,locale:draft.locale};
      const scale=Math.min(240/p.width,240/p.height);
      canvas.width=Math.round(p.width*scale);canvas.height=Math.round(p.height*scale);
      const ctx=canvas.getContext('2d');
      if(ctx){ctx.scale(scale,scale);ctx.fillStyle=p.color;ctx.fillRect(0,0,p.width,p.height);drawDatedPlanner(ctx,p);}
      this.preview=draft;create.disabled=false;
     }catch(err){error.setText(err instanceof Error?err.message:'无法预览计划范围。');}
    };
   }
   private showPreview=()=>{};
   onClose(){this.contentEl.empty();resolve(this.result);}
  }
  new PlannerDialog(app).open();
 });
}
