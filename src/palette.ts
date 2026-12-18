import {t} from './i18n';
import { popover, colorControl } from './dialogs';
import { panelHeader, segments, panelIcon } from './panels';
import { UI_ICONS, pathIcon, icon } from './icons';
export const PRESET_COLORS=['#000000','#626262','#969696','#d1d1d1','#ffffff','#7b2a90','#bf261c','#e46966','#ed9fa2','#e69b32','#3478ed','#224985','#2f6c58','#93c747','#fcff9b'];
const HIGHLIGHTER_COLORS=['#fff45c','#ffba55','#ff839e','#b693ff','#79ccff','#6fe0d4','#a2e768','#efaa76'] as const;
export interface HighlighterPalette { color:string; presets:string[]; history:string[]; }
const normalizedHex=(v:unknown)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():undefined;
export function normalizeHighlighterPalette(value:unknown):HighlighterPalette{
  const state=value&&typeof value==='object'?value as Partial<HighlighterPalette>:{};
  const colors=(list:unknown,fallback:readonly string[],limit:number)=>Array.isArray(list)
    ?[...new Set((list as unknown[]).map(normalizedHex).filter((v):v is string=>v!==undefined))].slice(0,limit):[...fallback];
  return {color:normalizedHex(state.color)??HIGHLIGHTER_COLORS[0],presets:colors(state.presets,HIGHLIGHTER_COLORS,128),history:colors(state.history,[],24)};
}
interface PaletteOptions {title?:string;value:string;presets:string[];history:string[];choose:(color:string)=>void;save:()=>void;eyedropper?:(panel:HTMLElement,button:HTMLButtonElement,choose:(color:string)=>void)=>void;cancelEyedropper?:()=>void;presetsChanged?:()=>void;extra?:(panel:HTMLElement,close:()=>void)=>void}
export function inkPalette(anchor:HTMLElement,options:PaletteOptions){
  popover(anchor,(panel,close)=>{panel.addClass('pb-palette-panel');let tab:'preset'|'custom'|'history'='preset',editing=false,current=options.value;
    const choose=(color:string)=>{current=color;options.value=color;options.history.splice(0,options.history.length,...[color,...options.history.filter(c=>c!==color)].slice(0,24));options.choose(color);options.save();draw();};
    const draw=()=>{panel.empty();const header=panelHeader(panel,options.title??t("笔颜色"),close);const edit=header.createEl('button',{text:editing?t("完成"):t("编辑"),cls:'pb-text-button'});edit.onclick=()=>{editing=!editing;draw();};
      segments(panel,[['preset',t("预设")],['custom',t("自定义")],['history',t("历史")]],tab,t=>{tab=t;draw();});
      if(tab==='custom'){
        const grid=panel.createDiv('pb-color-matrix');for(let y=0;y<10;y++)for(let x=0;x<12;x++){const color=x===0?`hsl(0 0% ${y*100/9}%)`:`hsl(${(x-1)*360/11} ${Math.max(18,100-y*8)}% ${10+y*8.7}%)`;const b=grid.createEl('button',{attr:{title:color,'aria-label':color}});b.style.background=color;b.onclick=()=>{const ctx=createEl('canvas').getContext('2d')!;ctx.fillStyle=color;current=String(ctx.fillStyle);choose(current);};}
        colorControl(panel,current,c=>current=c);const actions=panel.createDiv('pb-palette-actions');panelIcon(actions,'plus',t("添加到预设"),()=>{if(!options.presets.includes(current)){
          if(options.presetsChanged){options.presets.unshift(current);if(options.presets.length>128)options.presets.pop();options.presetsChanged();}else options.presets.push(current);
          options.save();
        }tab='preset';draw();});const use=actions.createEl('button',{cls:'mod-cta',text:t("使用此颜色")});use.onclick=()=>choose(current);
      }else{const grid=panel.createDiv('pb-palette-grid'),colors=tab==='history'?options.history:options.presets;
        for(const color of colors){const b=grid.createEl('button',{cls:'pb-palette-swatch',attr:{title:editing?t("移除预设 {0}",color):color,'aria-label':editing?t("移除预设 {0}",color):color}});b.style.background=color;b.toggleClass('is-active',color.toLowerCase()===options.value.toLowerCase());if(editing)icon(b,'minus',18);else if(color.toLowerCase()===options.value.toLowerCase())pathIcon(b,UI_ICONS.check,18);b.onclick=()=>{if(editing&&tab==='preset'){options.presets.splice(options.presets.indexOf(color),1);options.presetsChanged?.();options.save();draw();}else choose(color);};}
        if(!colors.length)grid.createEl('p',{text:t("还没有颜色历史")});if(tab==='preset')panelIcon(grid,'plus',t("添加颜色"),()=>{tab='custom';draw();});}
      if(options.eyedropper){const b=panel.createEl('button',{cls:'pb-panel-icon pb-eyedropper',attr:{title:t("从页面吸取颜色"),'aria-label':t("从页面吸取颜色")}});pathIcon(b,UI_ICONS.eyedropper);b.onclick=()=>{if(panel.classList.contains('pb-sampling'))options.cancelEyedropper?.();else options.eyedropper?.(panel,b,choose);};}
      options.extra?.(panel,close);
    };draw();
  },()=>options.cancelEyedropper?.());
}
