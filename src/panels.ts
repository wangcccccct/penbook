import {t} from './i18n';
import { Setting } from 'obsidian';
import { dropdownIcon, icon, pathIcon, IconName, UI_ICONS } from './icons';
import {mmToDocumentWidth,widthInMm,widthMmNumber} from './pen-width';

export function panelHeader(parent:HTMLElement,title:string,close?:()=>void,back?:()=>void){
  const header=parent.createDiv('pb-panel-header');
  if(back)panelIcon(header,'previous',t("返回"),back);
  header.createEl('h3',{text:title});if(close){const b=header.createEl('button',{cls:'clickable-icon pb-panel-icon',attr:{title:t("关闭"),'aria-label':t("关闭")}});pathIcon(b,UI_ICONS.close);b.onclick=close;}
  return header;
}
export function panelIcon(parent:HTMLElement,name:IconName,title:string,click:()=>void){const b=parent.createEl('button',{cls:'clickable-icon pb-panel-icon',attr:{title,'aria-label':title}});icon(b,name);b.onclick=click;return b;}
export function section(parent:HTMLElement,title?:string){if(title)parent.createEl('h4',{cls:'pb-section-title',text:title});return parent.createDiv('pb-settings-group');}
export function row(parent:HTMLElement,label:string,click:()=>void,value='',name?:IconName,danger=false){
  const b=parent.createEl('button',{cls:'pb-settings-row'+(danger?' pb-danger':'' ),attr:{type:'button'}});
  if(name)icon(b,name);b.createSpan({text:label});
  if(value==='✓')pathIcon(b,UI_ICONS.check,18);else if(value)b.createSpan({cls:'pb-row-value',text:value});
  b.onclick=click;return b;
}
export function submenuRow(parent:HTMLElement,label:string,click:()=>void,value='',name?:IconName){
  const b=row(parent,label,click,value,name);
  icon(b,'next',18).classList.add('pb-submenu-chevron');
  return b;
}
export function toggle(parent:HTMLElement,label:string,value:boolean,change:(value:boolean)=>void){return new Setting(parent).setName(label).addToggle(t=>t.setValue(value).onChange(change));}
export function slider(parent:HTMLElement,label:string,value:number,min:number,max:number,step:number,change:(value:number)=>void,format=(n:number)=>`${Math.round(n)}%`){
  const block=parent.createDiv('pb-slider-setting'),heading=block.createDiv('pb-slider-heading');heading.createSpan({text:label});const output=heading.createEl('output',{text:format(value)});
  const input=block.createEl('input',{attr:{type:'range',min:String(min),max:String(max),step:String(step),value:String(value),'aria-label':label}});input.oninput=()=>{output.setText(format(Number(input.value)));input.setAttribute('aria-valuetext',output.textContent??'');change(Number(input.value));};return input;
}
export function inlineSection(parent:HTMLElement,label:string){
  const details=parent.createEl('details',{cls:'pb-inline-section'});
  const summary=details.createEl('summary',{cls:'pb-settings-row'});
  summary.createSpan({text:label});dropdownIcon(summary).classList.add('pb-inline-chevron');
  return details.createDiv('pb-inline-options');
}
export function widthSlider(parent:HTMLElement,label:string,value:number,min:number,max:number,step:number,change:(width:number)=>void,options?:{compact?:boolean;typedCommit?:()=>void}){
  const block=parent.createDiv('pb-slider-setting pb-mm-setting');
  if(options?.compact)block.addClass('pb-mm-setting-compact');
  const heading=block.createDiv('pb-slider-heading');
  if(!options?.compact)heading.createSpan({text:label});
  const entry=heading.createEl('label',{cls:'pb-mm-entry'});
  const number=entry.createEl('input',{attr:{type:'number',step:'0.01',inputmode:'decimal','aria-label':label+' (mm)'}});
  entry.createSpan({text:'mm',attr:{'aria-hidden':'true'}});
  const range=block.createEl('input',{attr:{type:'range',min:String(min),max:String(max),step:String(step),'aria-label':label}});
  let current=value;
  const reflect=(width:number)=>{
    current=width;
    number.value=widthMmNumber(width);
    range.setAttribute('aria-valuetext',widthInMm(width));
  };
  const set=(width:number)=>{range.value=String(width);reflect(width);};
  range.oninput=()=>{const width=Number(range.value);reflect(width);change(width);};
  const accept=()=>{
    const mm=number.valueAsNumber;
    if(!Number.isFinite(mm)||mm<=0||number.value===widthMmNumber(current)){reflect(current);return;}
    const width=Math.max(min,Math.min(max,mmToDocumentWidth(mm)));
    set(width);change(width);options?.typedCommit?.();
  };
  number.onchange=accept;
  number.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();accept();}};
  set(value);
  return {range,set};
}
export function segments<T extends string>(parent:HTMLElement,options:[T,string][],active:T,change:(value:T)=>void){const bar=parent.createDiv('pb-segments');for(const[value,label]of options){const b=bar.createEl('button',{text:label,attr:{'aria-pressed':String(active===value)}});b.toggleClass('is-active',active===value);b.onclick=()=>{for(const child of bar.querySelectorAll('button')){child.toggleClass('is-active',child===b);child.setAttribute('aria-pressed',String(child===b));}change(value);};}return bar;}
export function cards<T extends string>(parent:HTMLElement,options:{value:T;label:string;path?:string;preview?:(el:HTMLElement)=>void}[],active:T,change:(value:T)=>void){
  const grid=parent.createDiv(options.length===2?'pb-choice-cards pb-choice-cards-two':'pb-choice-cards');for(const option of options){const b=grid.createEl('button',{attr:{'aria-label':option.label,'aria-pressed':String(active===option.value)}});b.toggleClass('is-active',active===option.value);if(option.path)pathIcon(b,option.path,30);option.preview?.(b);b.createSpan({text:option.label});b.onclick=()=>{for(const child of grid.querySelectorAll('button')){child.toggleClass('is-active',child===b);child.setAttribute('aria-pressed',String(child===b));}change(option.value);};}return grid;
}
