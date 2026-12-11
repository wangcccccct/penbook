import * as Obsidian from 'obsidian';
import type {Plugin,WorkspaceLeaf} from 'obsidian';
import {icon as penbookIcon} from './icons';
import {t} from './i18n';

export interface EmptyTabTarget{
  leaf:WorkspaceLeaf;
  enabled():boolean;
  stillEmpty():boolean;
}
type Binding={container:HTMLElement;observer:MutationObserver;button?:HTMLButtonElement;busy:boolean};
function emptyContainer(leaf:WorkspaceLeaf){
  return leaf.getViewState().type==='empty'&&leaf.view.getViewType()==='empty'&&leaf.view.containerEl.isConnected?leaf.view.containerEl:undefined;
}
const actionList=(container:HTMLElement)=>container.querySelector<HTMLElement>('.empty-state > .empty-state-container > .empty-state-action-list:not(.mod-unknown)');

/** Obsidian has no public empty-tab registration API. Constrain the DOM adapter to real EmptyView leaves. */
export function registerEmptyTabAction(plugin:Plugin,open:(target:EmptyTabTarget)=>Promise<void>){
  const workspace=plugin.app.workspace;
  if(typeof workspace.onLayoutReady!=='function')return;
  let active=true,queued=false;
  const slots=new Map<WorkspaceLeaf,Binding>();
  const remove=(leaf:WorkspaceLeaf,record:Binding)=>{
    record.observer.disconnect();
    if(record.button){record.button.onclick=null;record.button.remove();}
    slots.delete(leaf);
  };
  const refreshButton=(leaf:WorkspaceLeaf,record:Binding)=>{
    if(!active||emptyContainer(leaf)!==record.container)return;
    const list=actionList(record.container);
    if(!list){
      if(record.button){record.button.onclick=null;record.button.remove();record.button=undefined;}
      return; // Unknown host markup: leave Obsidian's UI unchanged.
    }
    if(!record.button){
      const b=record.button=list.createEl('button',{cls:'text-icon-button mod-pill empty-state-action pb-new-notebook-tab',attr:{type:'button'}});
      const icon=b.createSpan({cls:'text-button-icon',attr:{'aria-hidden':'true'}});const useIcon:unknown=Reflect.get(Obsidian,'setIcon');
      if(typeof useIcon==='function')(useIcon as typeof Obsidian.setIcon)(icon,'pb-pen');
      else penbookIcon(icon,'pen',16);
      b.createSpan({cls:'text-button-label',text:t('新建 Penbook')});
      b.disabled=record.busy;
      b.onclick=()=>{
        if(record.busy||!active||!b.isConnected||emptyContainer(leaf)!==record.container)return;
        b.disabled=record.busy=true;
        // Never navigate another tab just because the user switches tabs while the wizard is open.
        const target={leaf,enabled:()=>active,stillEmpty:()=>active&&emptyContainer(leaf)===record.container};
        void open(target).finally(()=>{record.busy=false;if(record.button)record.button.disabled=false;});
      };
    }
    if(record.button.parentElement!==list)list.append(record.button);
  };
  const sync=()=>{
    if(!active)return;
    const leaves=new Set(workspace.getLeavesOfType('empty'));
    for(const [leaf,slot]of slots)if(!leaves.has(leaf)||emptyContainer(leaf)!==slot.container)remove(leaf,slot);
    for(const leaf of leaves){
      const container=emptyContainer(leaf);if(!container)continue;
      let slot=slots.get(leaf);
      if(!slot){
        const observer=new (container.win as Window & {MutationObserver:typeof MutationObserver}).MutationObserver(()=>{const binding=slots.get(leaf);if(binding)refreshButton(leaf,binding);});
        slot={container,observer,busy:false};slots.set(leaf,slot);
        // Only this empty view, not document/body or another plugin's UI. This
        // also catches a replaced list, not only rebuilt core buttons within it.
        observer.observe(container,{childList:true,subtree:true});
      }
      refreshButton(leaf,slot);
    }
  };
  const schedule=()=>{
    if(!active||queued)return;
    queued=true;queueMicrotask(()=>{queued=false;sync();});
  };
  plugin.registerEvent(workspace.on('layout-change',schedule));
  plugin.registerEvent(workspace.on('active-leaf-change',schedule));
  plugin.registerEvent(workspace.on('window-open',schedule));
  plugin.registerEvent(workspace.on('window-close',schedule));
  plugin.register(()=>{active=false;for(const [leaf,record]of slots)remove(leaf,record);});
  workspace.onLayoutReady(schedule);
}
