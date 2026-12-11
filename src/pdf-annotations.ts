import {shapeLabelFrame,shapeLabelText,paintShapeLabel} from './shape-label';
import {GRAPHITE_ALPHA,isGraphite} from './graphite';
import {closedCubics,hasSmoothContour} from './shape-contour';
import {shapeFill,shapeMirrorSigns,SHAPE_FILL_ALPHA} from './shape-style';
import { specializedNibWidth } from './ink-nibs';
import { PDFDocument, PDFPage, PDFName, PDFHexString, PDFString, PDFRef, PDFObject } from 'pdf-lib';
import { Item, Page, Notebook } from './model';
import { Renderer, usesMultiply, specializedSolidNib } from './render';
import { getStroke } from 'perfect-freehand';
import { erasureClipPath } from './erase';
import type { AnnotationArchive } from './pdf-import';

type PdfLiteral=PDFObject|string|number|boolean|null|undefined|PdfLiteral[]|{[key:string]:PdfLiteral};
type PdfDictionary=Record<string,PdfLiteral>;
type Box={x:number;y:number;width:number;height:number};
export function unitToPdf(u:number,v:number,box:Box,rotation:number):[number,number]{
  const r=(rotation%360+360)%360;
  if(r===90)return[box.x+v*box.width,box.y+u*box.height];
  if(r===180)return[box.x+(1-u)*box.width,box.y+v*box.height];
  if(r===270)return[box.x+(1-v)*box.width,box.y+(1-u)*box.height];
  return[box.x+u*box.width,box.y+(1-v)*box.height];
}
export function applyPdfCrop(out:PDFPage,page:Page){
  const c=page.backgroundCrop;if(!c)return;const box=out.getCropBox(),r=out.getRotation().angle,a=unitToPdf(c.x,c.y,box,r),b=unitToPdf(c.x+c.w,c.y+c.h,box,r);
  out.setCropBox(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1]));
}
const world=(o:Item,x:number,y:number):[number,number]=>{const a=o.rotation*Math.PI/180,[mx,my]=shapeMirrorSigns(o),dx=(x*o.w/o.bw-o.w/2)*mx,dy=(y*o.h/o.bh-o.h/2)*my;return[o.x+o.w/2+dx*Math.cos(a)-dy*Math.sin(a),o.y+o.h/2+dx*Math.sin(a)+dy*Math.cos(a)];};
const rgb=(color:string)=>/^#[0-9a-f]{6}$/i.test(color)?[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255):[0,0,0];
const number=(value:number)=>Math.abs(value)<.000001?'0':value.toFixed(6).replace(/\.?0+$/,'');
const path=(points:number[][],close=false)=>points.map((p,i)=>`${number(p[0])} ${number(p[1])} ${i?'l':'m'}`).join('\n')+(close?'\nh':'');
const clipCommands=(d:string)=>d.replace(/[ML]\s*(-?[\d.]+(?:e[+-]?\d+)?)[, ]+(-?[\d.]+(?:e[+-]?\d+)?)/gi,(command,x,y)=>`${number(Number(x))} ${number(Number(y))} ${command[0].toUpperCase()==='M'?'m':'l'}\n`).replace(/Z/gi,'h\n');
function graphiteClip(o:Item){
  const clip=erasureClipPath(o);
  // Erase's outer rectangular ring uses absolute SVG H/V. Convert just
  // this known ring to a PDF rectangle; remaining rings are M/L/Z.
  const outer=/^M([^,]+),([^H]+)H([^V]+)V([^H]+)H([^Z]+)Z\s*/u.exec(clip);
  if(!outer)return clipCommands(clip);
  const [x,y,right,bottom]=outer.slice(1,5).map(Number);
  return `${number(x)} ${number(y)} ${number(right-x)} ${number(bottom-y)} re
`+clipCommands(clip.slice(outer[0].length));
}
function vectorAppearance(o:Item,renderer:Renderer):string|undefined{
  const w=o.bw,h=o.bh,width=specializedSolidNib(o)?specializedNibWidth(o.width):o.width??2,color=rgb(o.color).join(' '),style=o.strokeStyle??o.ink?.style??'solid';
  let ops=`${color} rg ${color} RG ${width} w 1 J 1 j\n`;
  if(usesMultiply(o))ops+='/Multiply gs\n';
  if(style!=='solid')ops+=`[${style==='dashed'?`${width*4} ${width*2}`:`0.1 ${width*2}`}] 0 d\n`;
  if(o.kind==='stroke'){
    if(isGraphite(o)&&o.points?.length){
      const mask=o.eraseMasks?.length||o.frozenInk?graphiteClip(o)+'W* n\n':'';
      const edge=!o.frozenInk&&style==='solid'?path(renderer.strokeOutline(o),true)+'\nW n\n':'';
      return ops+mask+edge+renderer.graphite(o).texture.paths.map((d,i)=>d?`/G${i} gs\n`+clipCommands(d)+'\nf\n':'').join('');
    }
    if(o.eraseMasks?.length||o.frozenInk&&style!=='solid')ops+=clipCommands(erasureClipPath(o))+'W* n\n';
    // New nib outlines use the same nonzero winding as the live Canvas/SVG.
    // Legacy and frozen outlines retain their historical evenodd appearance.
    return ops+(style==='solid'?(o.frozenInk??[renderer.strokeOutline(o)]).map(r=>path(r,true)).join('\n')+(o.frozenInk||!specializedSolidNib(o)?'\nf*':'\nf'):path(o.points??[])+'\nS');
  }
  if(o.kind==='tape')return ops+(o.points?path(getStroke(o.points,{size:o.width??24,thinning:0,simulatePressure:false}),true):`0 0 ${w} ${h} re`)+'\nf';
  if(o.kind!=='shape')return;
  let d='';
  if(o.shape==='ellipse'){
    const k=.552284749831,cx=w/2,cy=h/2;d=`${w} ${cy} m ${w} ${cy+k*cy} ${cx+k*cx} ${h} ${cx} ${h} c ${cx-k*cx} ${h} 0 ${cy+k*cy} 0 ${cy} c 0 ${cy-k*cy} ${cx-k*cx} 0 ${cx} 0 c ${cx+k*cx} 0 ${w} ${cy-k*cy} ${w} ${cy} c h`;
  }else if(o.shape==='rounded'){
    const r=Math.min(20,w/4,h/4),k=r*.552284749831;
    d=`${r} 0 m ${w-r} 0 l ${w-r+k} 0 ${w} ${r-k} ${w} ${r} c ${w} ${h-r} l ${w} ${h-r+k} ${w-r+k} ${h} ${w-r} ${h} c ${r} ${h} l ${r-k} ${h} 0 ${h-r+k} 0 ${h-r} c 0 ${r} l 0 ${r-k} ${r-k} 0 ${r} 0 c h`;
  }else if(o.shape==='rectangle')d=`0 0 ${w} ${h} re`;
  else if(o.shape==='triangle')d=path(o.points?.length===3?o.points:[[w/2,0],[w,h],[0,h]],true);
  else if(hasSmoothContour(o)){const pts=o.points!;d=pts[0].slice(0,2).map(number).join(' ')+' m '+closedCubics(pts).map(c=>c.map(number).join(' ')+' c').join(' ')+' h';}
  else if(o.shape==='polygon'||o.shape==='polyline')d=path(o.points??[],o.shape==='polygon');
  else if(o.shape==='diamond')d=path([[w/2,0],[w,h/2],[w/2,h],[0,h/2]],true);
  else{const a=o.points?.[0]??[0,0],b=o.points?.[1]??[w,h],angle=Math.atan2(b[1]-a[1],b[0]-a[0]);d=path([a,b]);if(o.shape==='arrow')d+='\n'+path([[b[0]-16*Math.cos(angle-.45),b[1]-16*Math.sin(angle-.45)],b,[b[0]-16*Math.cos(angle+.45),b[1]-16*Math.sin(angle+.45)]]);}
  const fill=shapeFill(o),paint=fill!==undefined&&fill!==o.color?`${rgb(fill).join(' ')} rg `:'';
  return ops+(fill!==undefined?`q /Fill gs ${paint}${d} f Q\n`:'')+d+'\nS';
}
export async function addObjectAnnotation(out:PDFDocument,target:PDFPage,page:Page,o:Item,book:Notebook,renderer:Renderer):Promise<AnnotationArchive['pages'][number]['annotations'][number]>{
  const map=(x:number,y:number)=>unitToPdf(x/page.width,y/page.height,target.getCropBox(),target.getRotation().angle);
  const local=(x:number,y:number)=>{const p=world(o,x,y);return map(p[0],p[1]);};
  const width=specializedSolidNib(o)?specializedNibWidth(o.width):o.width??2,pad=Math.max(2,width),corners=[local(-pad,-pad),local(o.bw+pad,-pad),local(o.bw+pad,o.bh+pad),local(-pad,o.bh+pad)],rect=[Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))];
  const origin=local(0,0),a=local(1,0),b=local(0,1),matrix=[a[0]-origin[0],a[1]-origin[1],b[0]-origin[0],b[1]-origin[1],...origin];
  const opacity=o.opacity*(o.kind==='tape'&&o.revealed?0.16:1),vector=vectorAppearance(o,renderer);let stream='',resources:PdfDictionary={ExtGState:{Opacity:{Type:'ExtGState',ca:opacity,CA:opacity},Fill:{Type:'ExtGState',ca:opacity*SHAPE_FILL_ALPHA,CA:opacity},Multiply:{Type:'ExtGState',BM:'Multiply'}}};
  if(isGraphite(o))Object.assign(resources.ExtGState as PdfDictionary,Object.fromEntries(GRAPHITE_ALPHA.map((a,i)=>['G'+i,{Type:'ExtGState',ca:opacity*a,CA:opacity*a}])));
  if(vector!==undefined)stream=`q /Opacity gs ${matrix.map(number).join(' ')} cm\n${vector}\nQ`;
  else{
    const screen=[world(o,-pad,-pad),world(o,o.bw+pad,-pad),world(o,o.bw+pad,o.bh+pad),world(o,-pad,o.bh+pad)],sx=Math.min(...screen.map(p=>p[0])),sy=Math.min(...screen.map(p=>p[1])),sw=Math.max(...screen.map(p=>p[0]))-sx,sh=Math.max(...screen.map(p=>p[1]))-sy,scale=Math.min(1.5,Math.sqrt(1_000_000/(sw*sh)));
    const canvas=createEl('canvas');canvas.width=Math.max(1,Math.ceil(sw*scale));canvas.height=Math.max(1,Math.ceil(sh*scale));
    try{const ctx=canvas.getContext('2d')!;ctx.scale(scale,scale);ctx.translate(-sx,-sy);renderer.draw(ctx,o,o.resource?await renderer.image(o.resource,book):undefined);
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('无法编码批注')),'image/png')),image=await out.embedPng(await blob.arrayBuffer());
      const origin=map(sx,sy+sh),right=map(sx+sw,sy+sh),top=map(sx,sy),m=[right[0]-origin[0],right[1]-origin[1],top[0]-origin[0],top[1]-origin[1],...origin];resources={XObject:{Image:image.ref}};stream=`q ${m.map(number).join(' ')} cm /Image Do Q`;
    }finally{canvas.width=canvas.height=1;}
  }
  const label=vector!==undefined&&shapeLabelText(o)?shapeLabelFrame(o):undefined;
  if(label){
    // Keep the shape appearance vector. Embed only the local label, rendered
    // by the same Unicode-capable host typography as Canvas/PNG.
    const canvas=createEl('canvas'),scale=Math.min(3,Math.sqrt(720_000/(label.w*label.h)),2048/Math.max(label.w,label.h));
    canvas.width=Math.max(1,Math.ceil(label.w*scale));canvas.height=Math.max(1,Math.ceil(label.h*scale));
    try{
      const ctx=canvas.getContext('2d')!;ctx.scale(canvas.width/label.w,canvas.height/label.h);ctx.globalAlpha=opacity;
      paintShapeLabel(ctx,o,{x:0,y:0,w:label.w,h:label.h});
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('无法编码形状标签')),'image/png'));
      const image=await out.embedPng(await blob.arrayBuffer()),[mx,my]=shapeMirrorSigns(o);
      const left=mx<0?label.x+label.w:label.x,right=mx<0?label.x:label.x+label.w,
        bottom=my<0?label.y:label.y+label.h,top=my<0?label.y+label.h:label.y;
      const l=local(left,bottom),r=local(right,bottom),u=local(left,top);
      const tm=[r[0]-l[0],r[1]-l[1],u[0]-l[0],u[1]-l[1],l[0],l[1]].map(number).join(' ');
      resources.XObject={Label:image.ref};stream+=`
q ${tm} cm /Label Do Q`;
    }finally{canvas.width=canvas.height=1;}
  }
  if(o.kind==='text'){resources.Font={Helv:{Type:'Font',Subtype:'Type1',BaseFont:'Helvetica'}};stream=`BT /Helv ${o.fontSize??22} Tf ${rgb(o.color).join(' ')} rg 3 Tr () Tj ET\n${stream}`;}
  const ap=out.context.register(out.context.flateStream(stream,{Type:'XObject',Subtype:'Form',BBox:rect,Resources:resources}));
  let subtype='Stamp';const extra:{InkList?:number[][];QuadPoints?:number[];Name?:string;DA?:PDFString;L?:number[];LE?:string[];Vertices?:number[];A?:{S:string;URI:PDFString};Border?:number[];T?:PDFHexString;Subj?:PDFHexString}={};
  if(o.kind==='stroke'&&o.pen!=='highlighter'){subtype='Ink';extra.InkList=[(o.points??[]).flatMap(p=>local(p[0],p[1]))];}
  else if(o.kind==='stroke'&&o.pen==='highlighter'){subtype='Highlight';extra.QuadPoints=[...local(0,0),...local(o.bw,0),...local(0,o.bh),...local(o.bw,o.bh)];}
  if(o.kind==='stroke'&&['Highlight','Underline','StrikeOut','Squiggly'].includes(o.pdfMarkup?.subtype??'')){
    subtype=o.pdfMarkup!.subtype;delete extra.InkList;extra.QuadPoints=(o.pdfMarkup!.quadPoints??[[0,0],[o.bw,0],[0,o.bh],[o.bw,o.bh]]).flatMap(p=>local(p[0],p[1]));
  }
  if(o.kind==='sticky'){subtype='Text';extra.Name='Comment';}
  else if(o.kind==='text'){subtype='FreeText';extra.DA=PDFString.of(`/Helv ${o.fontSize??22} Tf ${rgb(o.color).join(' ')} rg`);}
  else if(o.kind==='shape'){
    if(['line','arrow'].includes(o.shape??'')){subtype='Line';const a=o.points?.[0]??[0,0],b=o.points?.[1]??[o.bw,o.bh];extra.L=[...local(a[0],a[1]),...local(b[0],b[1])];if(o.shape==='arrow')extra.LE=['None','OpenArrow'];}
    else if(o.shape==='triangle'||o.shape==='diamond'||o.shape==='polygon'||o.shape==='polyline'){subtype=o.shape==='polyline'?'PolyLine':'Polygon';extra.Vertices=(o.shape==='diamond'?[[o.bw/2,0],[o.bw,o.bh/2],[o.bw/2,o.bh],[0,o.bh/2]]:o.points?.length?o.points:[[o.bw/2,0],[o.bw,o.bh],[0,o.bh]]).flatMap(p=>local(p[0],p[1]));}
    else subtype=o.shape==='ellipse'?'Circle':'Square';
  }
  else if(o.kind==='link'){subtype='Link';if(o.target)extra.A={S:'URI',URI:PDFString.of(o.target)};extra.Border=[0,0,0];}
  if(o.pdfMarkup?.lineEndings)extra.LE=o.pdfMarkup.lineEndings;
  if(o.pdfMarkup?.author!==undefined)extra.T=PDFHexString.fromText(o.pdfMarkup.author);
  if(o.pdfMarkup?.subject!==undefined)extra.Subj=PDFHexString.fromText(o.pdfMarkup.subject);
  const contents=o.kind==='table'?(o.cells??[]).map(r=>r.join('\t')).join('\n'):(shapeLabelText(o)||(o.text??o.pdfMarkup?.contents??'')),ref=out.context.register(out.context.obj({Type:'Annot',Subtype:subtype,Rect:rect,P:target.ref,F:4,CA:opacity,C:rgb(o.color),BS:{W:width,S:'S'},Contents:PDFHexString.fromText(contents),NM:PDFString.of(o.id),AP:{N:ap},...extra}));target.node.addAnnot(ref);
  const native:Record<string,unknown>={subtype,color:rgb(o.color).map(v=>Math.round(v*255)),width:o.kind==='link'?0:width,modificationDate:null,rotation:0};
  if(extra.InkList){native.inkLists=extra.InkList;native.opacity=opacity;}
  if(extra.QuadPoints){native.quadPoints=extra.QuadPoints;if(subtype==='Highlight')native.opacity=opacity;}
  if(extra.L){native.lineCoordinates=extra.L;native.lineEndings=extra.LE??['None','None'];}
  if(extra.Vertices)native.vertices=extra.Vertices;
  if(o.kind==='text')native.fontSize=o.fontSize??22;
  if(o.kind==='link'&&o.target)native.url=o.target;
  return{id:`${ref.objectNumber}R${ref.generationNumber||''}`,rect,contents,native,item:o};
}
export function writePdfNavigation(out:PDFDocument,records:{page:Page;target:PDFPage}[]){
  const destinations=new Map(records.map(r=>[r.page.id,r.target.ref]));
  for(const {page,target}of records)for(const link of page.pdfLinks??[]){
    const a=unitToPdf(link.x/page.width,link.y/page.height,target.getCropBox(),target.getRotation().angle),b=unitToPdf((link.x+link.w)/page.width,(link.y+link.h)/page.height,target.getCropBox(),target.getRotation().angle),dest=link.page&&destinations.get(link.page);
    if(!dest&&!link.url)continue;const value:PdfDictionary={Type:'Annot',Subtype:'Link',Rect:[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])],Border:[0,0,0],P:target.ref};
    if(dest)value.Dest=[dest,PDFName.of('Fit')];else value.A={S:'URI',URI:PDFString.of(link.url!)};target.node.addAnnot(out.context.register(out.context.obj(value)));
  }
  const entries=records.flatMap(({page,target})=>(page.pdfBookmarks??(page.outline?[{title:page.outline,level:0}]:[])).map(b=>({...b,target})));
  if(!entries.length)return;
  type Node={ref:PDFRef;children:Node[];title:string;target?:PDFPage};const root:Node={ref:out.context.nextRef(),children:[],title:''},stack=[root];
  for(const entry of entries){const level=Math.max(0,Math.min(entry.level,stack.length-1));stack.length=level+1;const n:Node={ref:out.context.nextRef(),children:[],title:entry.title,target:entry.target};stack[level].children.push(n);stack.push(n);}
  const write=(n:Node,parent?:Node,prev?:Node,next?:Node)=>{
    const value:PdfDictionary=n===root?{Type:'Outlines'}:{Title:PDFHexString.fromText(n.title),Parent:parent!.ref,Dest:[n.target!.ref,PDFName.of('Fit')]};
    if(prev)value.Prev=prev.ref;if(next)value.Next=next.ref;if(n.children.length){value.First=n.children[0].ref;value.Last=n.children[n.children.length-1].ref;value.Count=n.children.length;}
    out.context.assign(n.ref,out.context.obj(value));n.children.forEach((child,i)=>write(child,n,n.children[i-1],n.children[i+1]));
  };write(root);out.catalog.set(PDFName.of('Outlines'),root.ref);
}
