import {roundPenContact,shortBallpoint} from './ballpoint-tap';
import {rectangularHighlighterRings,usesRectHighlighter} from './rectangle-highlighter';
import {shapeLabelFrame,shapeLabelText,shapeLabelTextLayout} from './shape-label';
import { stickyPath,STICKY_DEFAULT_COLOR } from './sticky-appearance';
import {isGraphiteShape} from './graphite-shape';
import {GRAPHITE_ALPHA,isGraphite} from './graphite';
import {flatShapeCap,shapeGeometry,shapeCommands} from './shape-path';
import { shapeFill,shapeMirrorSigns,SHAPE_FILL_ALPHA } from './shape-style';
import { getStroke } from 'perfect-freehand';
import { Item, Notebook, resourceUrl, nativeTextStyle } from './model';
import { Renderer, usesMultiply } from './render';
import { erasureClipPath } from './erase';
import { tableSize, wrapText } from './table';

export const escapeXml=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const number=(value:number)=>Math.abs(value)<.000001?'0':value.toFixed(6).replace(/\.?0+$/,'');
const ringPath=(rings:number[][][])=>rings.map(points=>points.map((p,i)=>`${i?'L':'M'}${number(p[0])},${number(p[1])}`).join(' ')+'Z').join(' ');
export function itemSvg(o:Item,book:Notebook,renderer:Renderer,ctx:CanvasRenderingContext2D,id:string,displayImage?:string):string {
  const w=o.bw,h=o.bh,color=escapeXml(o.color),width=o.width??2;
  const [mx,my]=shapeMirrorSigns(o);
  const mirror=mx<0||my<0?`translate(${mx<0?o.w:0} ${my<0?o.h:0}) scale(${mx} ${my}) `:'';
  const nativeImage=!!(displayImage&&o.pdfNative?.baselineStyle&&o.pdfNative.baselineStyle===nativeTextStyle(o));
  const stretch=`scale(${o.w/w} ${o.h/h})`;
  const transform=`translate(${o.x+o.w/2} ${o.y+o.h/2}) rotate(${o.rotation}) translate(${-o.w/2} ${-o.h/2}) ${mirror}${o.kind!=='shape'||nativeImage?stretch:''}`.trimEnd();
  const dash=o.strokeStyle??o.ink?.style??'solid',stroke=`stroke="${color}" stroke-width="${width}" stroke-linecap="${flatShapeCap(o)?'butt':'round'}" stroke-linejoin="round"${dash==='solid'?'':` stroke-dasharray="${dash==='dashed'?`${width*4} ${width*2}`:`0.1 ${width*2}`}"`}`;
  const graphite=isGraphite(o)&&!!o.points?.length,graphiteShape=isGraphiteShape(o),rectangular=usesRectHighlighter(o);
  let content='',defs='';
  const clipped=(body:string,x=0,y=0,cw=w,ch=h,key=id)=>{
    defs+=`<clipPath id="clip-${key}"><rect x="${x}" y="${y}" width="${cw}" height="${ch}"/></clipPath>`;
    return `<g clip-path="url(#clip-${key})">${body}</g>`;
  };
  const text=(value:string,x:number,y:number,cw:number,size:number,align:CanvasTextAlign='left')=>{
    ctx.font=`${o.italic?'italic ':''}${o.bold?'bold ':''}${size}px ${o.font??'sans-serif'}`;
    const lines=wrapText(value,Math.max(1,cw),v=>ctx.measureText(v).width),anchor=align==='center'?'middle':align==='right'?'end':'start';
    return `<text x="${x}" y="${y}" dominant-baseline="hanging" text-anchor="${anchor}" fill="${color}" font-family="${escapeXml(o.font??'sans-serif')}" font-size="${size}"${o.bold?' font-weight="bold"':''}${o.italic?' font-style="italic"':''}>${lines.map((line,i)=>`<tspan x="${x}" dy="${i?size*(o.lineHeight??(o.kind==='table'?1.25:1.4)):0}">${escapeXml(line)}</tspan>`).join('')}</text>`;
  };
  if(nativeImage&&displayImage){
    content=`<image width="${w}" height="${h}" preserveAspectRatio="none" href="${escapeXml(displayImage)}"/>`;
  }else if(graphite){
    content=renderer.graphite(o).texture.paths.map((d,i)=>d?'<path d="'+d+'" fill="'+color+'" fill-opacity="'+GRAPHITE_ALPHA[i]*o.opacity+'"/>':'').join('');
    if(!o.frozenInk&&!o.pencilDeposit&&dash==='solid'){
      defs+=`<clipPath id="edge-${id}"><path d="${ringPath([renderer.strokeOutline(o)])}"/></clipPath>`;
      content=`<g clip-path="url(#edge-${id})">${content}</g>`;
    }
    if(o.eraseMasks?.length||o.frozenInk){
      defs+=`<clipPath id="erase-${id}"><path d="${erasureClipPath(o)}" clip-rule="evenodd"/></clipPath>`;
      content=`<g clip-path="url(#erase-${id})">${content}</g>`;
    }
  }else if(o.kind==='stroke'){
    const tap=roundPenContact(o),short=shortBallpoint(o),solid=dash==='solid'||Boolean(tap);
    if(tap&&!o.frozenInk)content=`<ellipse cx="${number(tap.x)}" cy="${number(tap.y)}" rx="${number(tap.r)}" ry="${number(tap.r)}" fill="${color}"/>`;
    else if(short)content=`<path d="${short.vertices.map((p,i)=>`${i?'L':'M'}${number(p[0])},${number(p[1])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${number(short.width)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    else{
      const path=solid?ringPath(o.frozenInk??(rectangular?rectangularHighlighterRings(o):[renderer.strokeOutline(o)])):
        (o.points??[]).map((p,i)=>`${i?'L':'M'}${p[0]},${p[1]}`).join(' ');
      content=`<path d="${path}" ${solid?`fill="${color}" fill-rule="${o.frozenInk?'evenodd':'nonzero'}"`:`fill="none" ${stroke}`}/>`;
    }
    if(o.eraseMasks?.length||o.frozenInk&&!solid){
      defs+=`<clipPath id="erase-${id}"><path d="${erasureClipPath(o)}" clip-rule="evenodd"/></clipPath>`;
      content=`<g clip-path="url(#erase-${id})">${content}</g>`;
    }
  }else if(o.kind==='image'){
    const resource=o.resource&&book.resources[o.resource];if(!resource)return '';
    const c=o.crop??{x:0,y:0,w:1,h:1};
    content=`<svg width="${w}" height="${h}" viewBox="${c.x} ${c.y} ${c.w} ${c.h}" preserveAspectRatio="none" overflow="hidden"><image width="1" height="1" preserveAspectRatio="none" href="${escapeXml(displayImage??resourceUrl(resource))}"/></svg>`;
  }else if(o.kind==='shape'){
    const pencil=graphiteShape,fill=shapeFill(o),paint=`fill="${fill===undefined?'none':escapeXml(fill)}"${fill===undefined?'':` fill-opacity="${SHAPE_FILL_ALPHA*(pencil?o.opacity:1)}"`} ${pencil||rectangular?'':stroke}`,g=shapeGeometry(o);
    if(g.kind==='rectangle'||g.kind==='rounded')content=`<rect width="${g.w}" height="${g.h}"${g.kind==='rounded'?` rx="${g.rx}" ry="${g.ry}"`:''} ${paint}/>`;
    else if(g.kind==='ellipse')content=`<ellipse cx="${g.rx}" cy="${g.ry}" rx="${g.rx}" ry="${g.ry}" ${paint}/>`;
    else{
      const d=shapeCommands(g).map(([op,...coords])=>op+coords.map(number).join(',')).join(' ').replace(/ Z/g,'Z');
      content=`<path d="${d}" ${paint}/>`;
    }
    if(rectangular)content+=`<path d="${ringPath(rectangularHighlighterRings(o))}" fill="${color}" fill-rule="nonzero"/>`;
    if(pencil)content+=renderer.graphiteShape(o).texture.paths.map((d,i)=>d?'<path d="'+d+'" fill="'+color+'" fill-opacity="'+GRAPHITE_ALPHA[i]*o.opacity+'"/>':'').join('');
    if(shapeLabelText(o)){
      const label=shapeLabelFrame(o),layout=label&&shapeLabelTextLayout(ctx,o,label);
      if(label&&layout){
        const cy=label.y+label.h/2-(layout.lines.length-1)*layout.lh/2,cx=label.x+label.w/2;
        const reflection=mx<0||my<0?`transform="translate(${mx<0?2*label.x+label.w:0} ${my<0?2*label.y+label.h:0}) scale(${mx} ${my})"`:'';
        const glyphs=`<text x="${cx}" y="${cy}" dominant-baseline="central" text-anchor="middle" fill="${color}" font-family="${layout.font}" font-size="${layout.size}">${layout.lines.map((line,i)=>`<tspan x="${cx}" dy="${i?layout.lh:0}">${escapeXml(line)}</tspan>`).join('')}</text>`;
        content+=`<g transform="${stretch}"${pencil?` opacity="${o.opacity}"`: ''}><g ${reflection}>${clipped(glyphs,label.x,label.y,label.w,label.h,id+'-text')}</g></g>`;
      }
    }
  }else if(o.kind==='tape'){
    content=o.points?`<path d="${ringPath([getStroke(o.points,{size:o.width??24,thinning:0,simulatePressure:false})])}" fill="${color}"/>`:`<rect width="${w}" height="${h}" fill="${color}"/>`;
  }else if(o.kind==='table'){
    const {rows,columns}=tableSize(o),cw=w/columns,ch=h/rows;let d='';
    for(let r=0;r<=rows;r++)d+=`M0,${r*ch} L${w},${r*ch} `;
    for(let c=0;c<=columns;c++)d+=`M${c*cw},0 L${c*cw},${h} `;
    content=`<path d="${d}" fill="none" ${stroke}/>`;
    for(let r=0;r<rows;r++)for(let c=0;c<columns;c++)content+=clipped(text(o.cells?.[r]?.[c]??'',c*cw+6,r*ch+6,cw-12,o.fontSize??16),c*cw+3,r*ch+3,Math.max(0,cw-6),Math.max(0,ch-6),`${id}-${r}-${c}`);
  }else{
    const sticky=o.kind==='sticky'?stickyPath(o.stickyShape,w,h):undefined;
    if(sticky){
      const fill=escapeXml(o.backgroundColor??STICKY_DEFAULT_COLOR);
      content+=sticky.body?`<path d="${sticky.body}" fill="${fill}"/>`:`<rect width="${w}" height="${h}" fill="${fill}"/>`;
      if(sticky.fold)content+=`<path d="${sticky.fold}" fill="#000000" fill-opacity="${36/255}"/>`;
    }
    const align=o.align??'left',x=align==='center'?w/2:align==='right'?w-8:8,size=o.fontSize??22;
    const label=clipped(text(o.text??'',x,8,w-16,size,align));
    if(sticky?.body){defs+=`<clipPath id="${id}-paper"><path d="${sticky.body}"/></clipPath>`;content+=`<g clip-path="url(#${id}-paper)">${label}</g>`;}
    else content+=label;
    if(o.kind==='link')content+=`<path d="M8,${size+10} L${w-8},${size+10}" fill="none" ${stroke}/>`;
  }
  return `<g transform="${transform}" opacity="${graphite||graphiteShape?1:o.opacity*(o.kind==='tape'&&o.revealed?0.16:1)}"${usesMultiply(o)?' style="mix-blend-mode:multiply"':''}>${defs?`<defs>${defs}</defs>`:''}${content}</g>`;
}
