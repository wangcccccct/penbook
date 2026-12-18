// Removal is immediate in the host API; keep the visual surface alive just for its exit.
// Stop accepting input immediately and always run cleanup, even in a background window.
export function exitSurface(el:HTMLElement|undefined,done:()=>void){
  const win=el?.ownerDocument?.defaultView;
  if(!el?.isConnected||!win||!el.animate||!win.matchMedia('(prefers-reduced-motion:no-preference)').matches||el.ownerDocument.hidden){done();return;}
  if(el.dataset.pbLeaving!==undefined)return;
  const style=win.getComputedStyle(el),opacity=style.opacity,translate=style.translate;
  el.dataset.pbLeaving='';el.inert=true;
  const a=el.animate([{opacity,translate:translate==='none'?'0 0':translate},{opacity:0,translate:'0 3px'}],
    {duration:125,easing:'ease-in',fill:'forwards'});
  let finished=false;const finish=()=>{if(finished)return;finished=true;win.clearTimeout(timer);try{done();}finally{a.cancel();delete el.dataset.pbLeaving;el.inert=false;}};
  const timer=win.setTimeout(finish,240);void a.finished.then(finish,finish);
}
export const removeSurface=(el:HTMLElement)=>exitSurface(el,()=>el.remove());

const armed=new WeakSet<object>();
export function markDialog(dialog:{modalEl?:HTMLElement;close:()=>void}){
  const el=dialog.modalEl;el?.classList.add('pb-dialog-surface');
  if(!el||typeof dialog.close!=='function'||armed.has(dialog))return;
  armed.add(dialog);const close=dialog.close.bind(dialog);let closing=false;
  dialog.close=()=>{if(closing)return;closing=true;exitSurface(el,()=>{try{close();}finally{closing=false;}});};
}
// Menu implementations can dismiss through either public method. The captured caption
// ties the motion to this particular menu and never touches third-party host menus.
export function markMenu<T extends {hide:()=>T;close:()=>void}>(menu:T,caption:()=>HTMLElement|undefined){
  const hide=menu.hide?.bind(menu),close=menu.close?.bind(menu);
  if(!hide||!close)return menu;
  let pending=false,inside=false;
  const dismiss=(fn:()=>unknown)=>{if(inside){fn();return;}if(pending)return;pending=true;
    exitSurface(caption()?.closest<HTMLElement>('.menu')??undefined,()=>{inside=true;try{fn();}finally{inside=false;pending=false;}});};
  menu.hide=()=>{dismiss(hide);return menu;};menu.close=()=>dismiss(close);return menu;
}
