import {datedPlannerLinks,isDatedPlanner} from './dated-planner';
import type {Page} from './model';

export function mountDatedPlannerLinks(host:HTMLElement,page:Page,zoom:number,navigate:(targetId:string)=>void){
 if(!isDatedPlanner(page))return;
 host.addClass('pb-dated-links');host.empty();
 // Deliberately one anchor per route, never one element per date cell.
 for(const link of datedPlannerLinks(page)){
  if(!link.page||!link.label)continue;
  const target=link.page,a=host.createEl('a',{attr:{href:'#','aria-label':link.label,title:link.label}});
  a.setCssProps({'--pb-planner-left':link.x*zoom+'px','--pb-planner-top':link.y*zoom+'px','--pb-planner-width':link.w*zoom+'px','--pb-planner-height':link.h*zoom+'px'});
  a.addEventListener('pointerdown',e=>e.stopPropagation());
  a.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();navigate(target);});
 }
}
