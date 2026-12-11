export type Edges={left:number;top:number;right:number;bottom:number};
export function selectionToolbarPlacement(view:Edges,root:Edges,selected:Edges,width:number,height:number,centerX:number){
 if(selected.right<view.left||selected.left>view.right||selected.bottom<view.top||selected.top>view.bottom)return;
 const gutter=6,gap=9;
 const clamp=(n:number,low:number,high:number)=>Math.max(low,Math.min(Math.max(low,high),n));
 const left=clamp(centerX-width/2,view.left+gutter,view.right-width-gutter);
 const candidates=[selected.bottom+gap,selected.top-height-gap];
 const free=candidates.find(y=>y>=view.top+gutter&&y+height<=view.bottom-gutter);
 if(free!==undefined)return {left,top:free,edge:false};
 const aside=[selected.right+gap,selected.left-width-gap].find(x=>x>=view.left+gutter&&x+width<=view.right-gutter);
 if(aside!==undefined)return {left:aside,top:clamp(selected.bottom-height,view.top+gutter,view.bottom-height-gutter),edge:false};
 // Very large or low selections may occupy the entire scroll viewport.
 // Prefer the lower chrome strip over covering any handle or path node.
 if(root.bottom-view.bottom>=height-4)return {left,top:root.bottom-height-gutter/2,edge:true};
 if(view.top-root.top>=height)return {left,top:view.top-height,edge:true};
 return {left,top:clamp(view.bottom-height-gutter,root.top,root.bottom-height),edge:true};
}
