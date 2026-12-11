export type StickyShape='square'|'round'|'fold';
export type StickyStyle={shape:StickyShape;color:string};
export const STICKY_SHAPES:Record<StickyShape,string>={square:'直角',round:'圆角',fold:'右下折角'};
export const STICKY_DEFAULT_COLOR='#fff2a8';
export function stickyShape(value:unknown):StickyShape{return value==='round'||value==='fold'?value:'square';}
const safeHex=(v:unknown):v is string=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v);
export function rememberStickyStyle(recent:readonly StickyStyle[],shape:unknown,color:unknown):StickyStyle[]{
 if(!safeHex(color))return recent.slice(0,4);
 const next={shape:stickyShape(shape),color:color.toLowerCase()};
 return [next,...recent.filter(r=>r.shape!==next.shape||r.color!==next.color)].slice(0,4);
}
export function stickySize(shape:StickyShape,w:number,h:number){
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return 0;
 return shape==='round'?Math.min(22,w*.12,h*.18):shape==='fold'?Math.min(26,w*.15,h*.19):0;
}
export function stickyPath(input:unknown,w:number,h:number):{body?:string;fold?:string}{
 const shape=stickyShape(input),r=stickySize(shape,w,h);
 if(!r)return {};
 if(shape==='round')return {body:`M ${r} 0 H ${w-r} Q ${w} 0 ${w} ${r} V ${h-r} Q ${w} ${h} ${w-r} ${h} H ${r} Q 0 ${h} 0 ${h-r} V ${r} Q 0 0 ${r} 0 Z`};
 return {body:`M 0 0 H ${w} V ${h-r} L ${w-r} ${h} H 0 Z`,fold:`M ${w-r} ${h} V ${h-r} H ${w} Z`};
}
