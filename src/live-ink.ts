export type LiveInkPoint={x:number;y:number;t?:number};
export type LiveInkStroke=readonly LiveInkPoint[];
export type NormalizedLiveInk={x:number[];y:number[];t?:number[]};
export const LIVE_STROKE_LIMIT=32,LIVE_POINT_LIMIT=4096;
export function normalizeLiveInk(input:readonly LiveInkStroke[]):NormalizedLiveInk[]{
 if(!input.length||input.length>LIVE_STROKE_LIMIT)return [];
 let minX=Infinity,minY=Infinity,count=0,start:number|undefined,last=-Infinity,useTime=true;
 for(const stroke of input){
  if(!stroke.length||(count+=stroke.length)>LIVE_POINT_LIMIT)return [];
  for(const p of stroke){
   if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>10000||Math.abs(p.y)>10000)return [];
   minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);
   if(p.t===undefined||!Number.isFinite(p.t)||p.t<0||p.t<last)useTime=false;
   else{start??=p.t;last=p.t;}
  }
 }
 const round=(n:number)=>Math.round(n*1000)/1000;
 return input.map(stroke=>({x:stroke.map(p=>round(p.x-minX)),y:stroke.map(p=>round(p.y-minY)),
   ...(useTime&&start!==undefined?{t:stroke.map(p=>Math.round(p.t!-start))}:{})}));
}
