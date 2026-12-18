// The host may rebuild the entire rail while handling a selection. Animate the
// replacement indicator from the previous *visible* position, including on reversal.
export function slidingSegments(owner:HTMLElement,rail:HTMLElement,active:number,select:(index:number)=>void){
  const buttons=Array.from(rail.querySelectorAll<HTMLButtonElement>(':scope > button'));
  const indicator=rail.createSpan({cls:'pb-segment-indicator',attr:{'aria-hidden':'true'}});
  rail.addClass('pb-sliding-segments');
  rail.style.setProperty('--pb-segment-count',String(buttons.length));
  const mark=(index:number)=>{
    indicator.style.gridColumn=String(index+1);
    buttons.forEach((button,i)=>{
      button.style.gridColumn=String(i+1);
      button.setAttribute('aria-pressed',String(i===index));
      button.toggleClass('is-active',i===index);
    });
  };
  mark(active);
  buttons.forEach((button,index)=>{button.onclick=()=>{
    const before=indicator.getBoundingClientRect().left-rail.getBoundingClientRect().left;
    const focusWasHere=rail.contains(rail.ownerDocument.activeElement);
    indicator.getAnimations().forEach(a=>a.cancel());
    mark(index);select(index);
    const next=rail.isConnected?rail:owner.querySelector<HTMLElement>('.pb-sliding-segments');
    const pill=next?.querySelector<HTMLElement>('.pb-segment-indicator');
    if(!next||!pill)return;
    if(focusWasHere&&!rail.isConnected)next.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});
    const dx=before-(pill.getBoundingClientRect().left-next.getBoundingClientRect().left);
    if(Math.abs(dx)>.5&&!next.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion:reduce)').matches){
      pill.animate([{transform:'translateX('+dx+'px)'},{transform:'translateX(0px)'}],
        {duration:190,easing:'cubic-bezier(.25,.75,.25,1)'});
    }
  };});
}
