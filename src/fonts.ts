import {t} from './i18n';
import {Notice} from 'obsidian';

const generic:Record<string,string>={'sans-serif':'系统无衬线','serif':'系统衬线','monospace':'系统等宽'};
const fallback=['Arial','Helvetica','Times New Roman','Georgia','Courier New','Verdana','Roboto','Noto Sans','Noto Serif','Noto Sans CJK SC','Noto Sans CJK TC','PingFang SC','PingFang TC','Songti SC','Microsoft YaHei','SimSun'];
const known=new WeakMap<Window,string[]>();
type FontWindow=Window&{queryLocalFonts?:()=>Promise<{family:string}[]>};

export function fontSelect(parent:HTMLElement,current:string,change:(font:string)=>void){
  const select=parent.createEl('select',{cls:'pb-font-select',attr:{'aria-label':t("字体"),title:t("字体")}});
  const win:FontWindow=parent.win;
  const input=parent.createEl('input',{cls:'pb-custom-font',attr:{type:'text','aria-label':t("输入字体名称"),placeholder:t("字体名称")}});
  input.hidden=true;
  const update=()=>{
    const options=Object.fromEntries(Object.entries(generic).map(([id,name])=>[id,t(name)]));
    for(const family of new Set([...fallback,...known.get(win)??[]]))options[JSON.stringify(family)]=family;
    if(!Object.hasOwn(options,current))options[current]=current.replace(/^"|"$/g,'');
    select.empty();for(const [value,text] of Object.entries(options))select.createEl('option',{value,text});
    if(win.queryLocalFonts)select.createEl('option',{value:'--pb-local--',text:t("选择本机字体…")});
    select.createEl('option',{value:'--pb-custom--',text:t("输入字体名称…")});
    select.value=current;
  };
  const set=(font:string)=>{current=font;select.style.fontFamily=current;change(current);update()};
  const chooseLocal=async()=>{
    try{
      // Only invoked by an explicit menu selection; no access on startup.
      const fonts=await win.queryLocalFonts?.();
      if(!fonts)return;
      known.set(win,[...new Set(fonts.map(f=>f.family).filter(Boolean))].sort((a,b)=>a.localeCompare(b)));
      if(select.isConnected){update();new Notice(t("本机字体已添加到菜单。"))}
    }catch{new Notice(t("当前环境无法读取本机字体，仍可手动输入字体名称。"));}
  };
  select.onchange=()=>{
    input.hidden=true;
    if(select.value==='--pb-custom--'){select.value=current;input.hidden=false;input.focus();return;}
    if(select.value==='--pb-local--'){select.value=current;void chooseLocal();return;}
    set(select.value);
  };
  input.onchange=()=>{const name=input.value.trim().slice(0,200);input.hidden=true;if(name)set(JSON.stringify(name));};
  input.onkeydown=e=>{if(e.key==='Escape'){input.hidden=true;select.focus();}else if(e.key==='Enter')input.blur();};
  update();return select;
}
