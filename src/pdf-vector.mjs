/** Conservative SVG renderer for the pinned PDF.js 6.4 operator format.
 * It returns null for an unsupported page, never a partial approximation.
 * The original PDF and the normal PDF.js Canvas renderer are not altered.
 */
const I=[1,0,0,1,0,0], MAX_OPS=20000, MAX_DRAW=8000, MAX_CHARS=2000000;
const n=x=>{if(!Number.isFinite(x)||Math.abs(x)>1e9)throw Error('coordinate');return String(Math.round(x*1e6)/1e6)};
const m=a=>'matrix('+Array.from(a,n).join(' ')+')';
const mul=([a,b,c,d,e,f],[g,h,i,j,k,l])=>[a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f];
const move=(x,y)=>[1,0,0,1,x,y];
const scale=(x,y)=>[x,0,0,y,0,0];
const box=([x0,y0,x1,y1])=>'M'+n(x0)+' '+n(y0)+'H'+n(x1)+'V'+n(y1)+'H'+n(x0)+'Z';
const color=x=>{if(typeof x!=='string'||!/^#[0-9a-f]{6}$/i.test(x))throw Error('color');return x};
const alpha=x=>{if(!Number.isFinite(x)||x<0||x>1)throw Error('alpha');return x};

function pathOf(a){
  if(!a?.length)return '';
  if(a.length>MAX_CHARS/4)throw Error('path budget');
  const codes=['M','L','C','Q','Z'], counts=[2,2,6,4,0]; const out=[];
  for(let i=0;i<a.length;){const k=a[i++],count=counts[k];if(count===undefined||i+count>a.length)throw Error('path operator');out.push(codes[k]);for(let j=0;j<count;j++)out.push(n(a[i++]));}
  return out.join(' ');
}


/** Convert the already-decoded source image pixels, never the composed page. */
export function pdfImageRGBA(source){
  const {width:w,height:h,kind,data}=source??{};
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||w*h>1000000||!data)return null;
  const out=new Uint8ClampedArray(w*h*4);
  if(kind===3&&data.length===out.length)out.set(data);
  else if(kind===2&&data.length===w*h*3){
    for(let i=0,j=0;i<out.length;i+=4,j+=3){out[i]=data[j];out[i+1]=data[j+1];out[i+2]=data[j+2];out[i+3]=255;}
  }else if(kind===1&&data.length===Math.ceil(w/8)*h){
    const stride=Math.ceil(w/8);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const value=data[y*stride+(x>>3)]&(128>>(x&7))?255:0,i=(y*w+x)*4;out[i]=out[i+1]=out[i+2]=value;out[i+3]=255;}
  }else return null;
  return out;
}

export function pdfVectorScene(ops,list,objects,{excluded=[],images}={}){
  if(list.fnArray.length>MAX_OPS)return null;
  const usedGlyphs=new Map(),glyphs=[],clips=[],draw=[],states=[],skipIds=new Set(excluded);
  let bytes=0,skipAnnotation=false,pendingClip='',text=false;
  let state={ctm:I,clips:[],fill:'#000000',stroke:'#000000',fa:1,sa:1,line:1,cap:0,join:0,miter:10,dash:[],phase:0,t:I,x:0,y:0,lx:0,ly:0,size:0,font:null,char:0,word:0,hs:1,leading:0,rise:0,mode:0};
  const measure=s=>{bytes+=s.length;if(bytes>MAX_CHARS)throw Error('SVG budget');return s};
  const clip=(d,rule)=>{if(clips.length>=256||state.clips.length>=24)throw Error('clip budget');const i=clips.length;clips.push({d:measure(d),m:m(state.ctm),rule});state.clips=[...state.clips,i]};
  const add=(kind,value,transform,attrs)=>{if(draw.length>=MAX_DRAW)throw Error('draw budget');draw.push({kind,value:typeof value==='string'?measure(value):value,m:m(transform),attrs:measure(attrs),clips:state.clips})};
  const strokeInfo=()=>{
    if(!(state.line>0)||!['butt','round','square'][state.cap]||!['miter','round','bevel'][state.join]||state.miter<1)throw Error('stroke style');
    const dash=state.dash.length?' stroke-dasharray="'+state.dash.map(n).join(' ')+'" stroke-dashoffset="'+n(state.phase)+'"':'';
    return 'stroke="'+state.stroke+'" stroke-opacity="'+n(state.sa)+'" stroke-width="'+n(state.line)+'" stroke-linecap="'+['butt','round','square'][state.cap]+'" stroke-linejoin="'+['miter','round','bevel'][state.join]+'" stroke-miterlimit="'+n(state.miter)+'"'+dash;
  };
  const fillInfo=rule=>'fill="'+state.fill+'" fill-opacity="'+n(state.fa)+'" fill-rule="'+rule+'"';
  const push=()=>{if(states.length>64)throw Error('save depth');states.push({...state})};
  const pop=()=>{if(!states.length)throw Error('unbalanced save');state=states.pop();pendingClip=''};
  const moveText=(x,y)=>{state.x=state.lx+=x;state.y=state.ly+=y};
  const setFont=(ref,size)=>{state.font=objects.get(ref);state.size=size};
  const gState=([key,value])=>{switch(key){
    case 'LW':state.line=value;break; case 'LC':state.cap=value;break; case 'LJ':state.join=value;break; case 'ML':state.miter=value;break;
    case 'D':[state.dash,state.phase]=value;break; case 'ca':state.fa=alpha(value);break; case 'CA':state.sa=alpha(value);break;
    case 'BM':if(value!=='source-over')throw Error('blend mode');break;
    case 'Font':setFont(...value);break;
    case 'RI':case 'FL':break;
    default: throw Error('graphics state');
  }};
  try{
    for(let i=0;i<list.fnArray.length;i++){
      const op=list.fnArray[i],a=list.argsArray[i]??[];
      if(skipAnnotation){if(op===ops.endAnnotation)skipAnnotation=false;continue}
      switch(op){
        case ops.beginAnnotation:if(!skipIds.has(a[0]))return null;skipAnnotation=true;break;
        case ops.dependency:case ops.setRenderingIntent:case ops.setFlatness:case ops.beginMarkedContent:case ops.endMarkedContent:case ops.markPoint:break;
        case ops.beginMarkedContentProps:if(a[0]==='OC')return null;break;
        case ops.save:push();break;
        case ops.restore:pop();break;
        case ops.transform:state.ctm=mul(state.ctm,a);break;
        case ops.setGState:a[0].forEach(gState);break;
        case ops.setLineWidth:state.line=a[0];break;
        case ops.setLineCap:state.cap=a[0];break;
        case ops.setLineJoin:state.join=a[0];break;
        case ops.setMiterLimit:state.miter=a[0];break;
        case ops.setDash:[state.dash,state.phase]=a;break;
        case ops.setFillRGBColor:state.fill=color(a[0]);break;
        case ops.setStrokeRGBColor:state.stroke=color(a[0]);break;
        case ops.setFillTransparent:state.fill='#00000000';break;
        case ops.setStrokeTransparent:state.stroke='#00000000';break;
        case ops.paintFormXObjectBegin:push();if(a[0])state.ctm=mul(state.ctm,a[0]);if(a[1])clip(box(a[1]),'nonzero');break;
        case ops.paintFormXObjectEnd:pop();break;
        case ops.clip:case ops.eoClip:pendingClip=op===ops.eoClip?'evenodd':'nonzero';break;
        case ops.constructPath:{
          const [paint,data]=a;
          const d=pathOf(data?.[0]);
          const stroke=[ops.stroke,ops.closeStroke,ops.fillStroke,ops.eoFillStroke,ops.closeFillStroke,ops.closeEOFillStroke].includes(paint);
          const fill=[ops.fill,ops.eoFill,ops.fillStroke,ops.eoFillStroke,ops.closeFillStroke,ops.closeEOFillStroke].includes(paint);
          if(!stroke&&!fill&&paint!==ops.endPath)return null;
          const isEven=[ops.eoFill,ops.eoFillStroke,ops.closeEOFillStroke].includes(paint);
          if(d&&(fill||stroke))add('path',d,state.ctm,(fill?fillInfo(isEven?'evenodd':'nonzero'):'fill="none"')+(stroke?' '+strokeInfo():''));
          if(pendingClip){clip(d,pendingClip);pendingClip=''}
          break;
        }
        case ops.paintImageXObject:case ops.paintInlineImageXObject:{
          const png=images?.get(a[0]);
          if(typeof png!=='string'||!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(png))return null;
          add('image',png,mul(state.ctm,[1,0,0,-1,0,1]),'opacity="'+n(state.fa)+'"');break;
        }
        case ops.beginText:if(text)return null;text=true;state.t=I;state.x=state.y=state.lx=state.ly=0;break;
        case ops.endText:text=false;break;
        case ops.setFont:setFont(...a);break;
        case ops.setTextMatrix:state.t=a[0];state.x=state.y=state.lx=state.ly=0;break;
        case ops.moveText:moveText(a[0],a[1]);break;
        case ops.setLeadingMoveText:state.leading=a[1];moveText(a[0],a[1]);break;
        case ops.setLeading:state.leading=-a[0];break;
        case ops.nextLine:moveText(0,state.leading);break;
        case ops.setHScale:state.hs=a[0]/100;break;
        case ops.setCharSpacing:state.char=a[0];break;
        case ops.setWordSpacing:state.word=a[0];break;
        case ops.setTextRise:state.rise=a[0];break;
        case ops.setTextRenderingMode:state.mode=a[0];break;
        case ops.showText:{
          if(!text||!state.font||state.mode!==0&&state.mode!==3)return null;
          if(state.size===0)break;
          const f=state.font;
          if(!(state.size>0)||!(state.hs>0)||f.isType3Font||f.isInvalidPDFjsFont||f.missingFile||f.vertical||f.remeasure)return null;
          const w0=state.size*(f.fontMatrix?.[0]??.001);
          const tm=mul(mul(state.ctm,state.t),move(state.x,state.y+state.rise));
          let x=0;
          for(const g of a[0]){
            if(typeof g==='number'){x-=g*state.size/1000;continue}
            const space=g.isSpace||g.unicode===' ';
            if(state.mode===0&&!space){
              if(g.accent||!g.isInFont)return null;
              const key=f.loadedName+'_path_'+g.fontChar;
              let id=usedGlyphs.get(key);
              if(id===undefined){const gl=objects.get(key);if(!gl?.path)return null;id=glyphs.length;glyphs.push(measure(pathOf(gl.path)));usedGlyphs.set(key,id);}
              if(glyphs[id])add('glyph',glyphs[id],mul(mul(tm,move(x*state.hs,0)),scale(state.size*state.hs,state.size)),fillInfo('nonzero'));
            }
            x+=g.width*w0+state.char+(g.isSpace?state.word:0);
          }
          state.x+=x*state.hs;break;
        }
        default:return null;
      }
    }
    return states.length||text||pendingClip||skipAnnotation||!draw.some(d=>d.kind!=='image')?null:{clips,glyphs,draw,weight:(bytes+draw.length*100+clips.length*60)*2};
  }catch{return null}
}

/** All interpolated paths, transforms and presentation attributes originate
 * from finite numeric PDF operators, never from a PDF-supplied DOM string. */
export function pdfVectorMarkup(scene,prefix,viewport,crop,width,height){
  if(!/^[a-z][a-z0-9-]*$/i.test(prefix))throw Error('SVG id prefix');
  const {width:vw,height:vh,transform}=viewport,
    fit=[width/(vw*crop.w),0,0,height/(vh*crop.h),-width*crop.x/crop.w,-height*crop.y/crop.h];
  const defs=scene.clips.map((c,i)=>'<clipPath id="'+prefix+'-c'+i+'"><path d="'+c.d+'" transform="'+c.m+'" clip-rule="'+c.rule+'"/></clipPath>').join('');
  let active=[],body='';
  for(const d of scene.draw){
    let common=0;while(common<active.length&&active[common]===d.clips[common])common++;
    body+='</g>'.repeat(active.length-common);
    for(const i of d.clips.slice(common))body+='<g clip-path="url(#'+prefix+'-c'+i+')">';
    active=d.clips;
    const shape=d.kind==='image'?'<image width="1" height="1" preserveAspectRatio="none" href="'+d.value+'"':'<path d="'+d.value+'"'+(d.kind==='glyph'?' data-pb-glyph=""':'');
    body+=shape+' transform="'+d.m+'" '+d.attrs+'/>';
  }
  body+='</g>'.repeat(active.length);
  return '<defs>'+defs+'</defs><g transform="'+m(mul(fit,transform))+'">'+body+'</g>';
}
