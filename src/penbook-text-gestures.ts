/** Pure local planning. The renderer supplies exact, visible grapheme boxes and
 * caret stops in one coordinate space. The host must revalidate the same
 * object/buffer and keep edits as a single undoable action after preview. */
export interface TextGesturePoint {x:number;y:number}
export interface TextGestureRange {from:number;to:number}
export interface TextGestureGlyph extends TextGestureRange {
  left:number;right:number;top:number;bottom:number;line:number;protected?:boolean;
}
export interface TextGestureCaret extends TextGesturePoint {pos:number;height:number;line:number;protected?:boolean}
export interface TextGestureTarget {
  id:string;length:number;charAt:(offset:number)=>string;
  glyphs:readonly TextGestureGlyph[];carets:readonly TextGestureCaret[];
  /** Optional invisible or noneditable ranges in the target's text buffer. */
  protectedRanges?:readonly TextGestureRange[];
}
export interface TextGestureInput {
  role:string;
  strokes:readonly (readonly TextGesturePoint[])[];
  targets:readonly TextGestureTarget[];
}
type Action=
  |{kind:'delete';ranges:TextGestureRange[]}
  |({kind:'select'}&TextGestureRange)
  |({kind:'open';pos:number}&TextGesturePoint)
  |{kind:'newline';pos:number}
  |{kind:'separator';pos:number;removeTo?:number};
export type TextGesturePlan=Action&{targetId:string};
type Rect={left:number;right:number;top:number;bottom:number};
type Segment=[TextGesturePoint,TextGesturePoint];
const hits=(a:TextGestureRange,b:TextGestureRange)=>a.from<b.to&&b.from<a.to;
const width=(r:Rect)=>r.right-r.left;
const height=(r:Rect)=>r.bottom-r.top;
const center=(r:Rect)=>({x:(r.left+r.right)/2,y:(r.top+r.bottom)/2});
const middle=(a:number,b:number,f:number)=>a+(b-a)*f;
const dist=(a:TextGesturePoint,b:TextGesturePoint)=>Math.hypot(a.x-b.x,a.y-b.y);
const bounds=(pts:readonly TextGesturePoint[]):Rect=>pts.reduce((b,p)=>({
  left:Math.min(b.left,p.x),right:Math.max(b.right,p.x),top:Math.min(b.top,p.y),bottom:Math.max(b.bottom,p.y),
}),{left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity});
const rect=(g:TextGestureGlyph):boolean=>[g.left,g.right,g.top,g.bottom].every(Number.isFinite)&&width(g)>0&&height(g)>0;
const sensible=(v:number,n:number)=>Number.isSafeInteger(v)&&v>=0&&v<=n;
const overlapsRect=(a:Rect,b:Rect)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;

function segmentHit([a,b]:Segment,r:Rect){
  let lower=0,upper=1;
  for(const [from,delta,min,max] of [[a.x,b.x-a.x,r.left,r.right],[a.y,b.y-a.y,r.top,r.bottom]]){
    if(delta===0){if(from<min||from>max)return false;continue;}
    const u=(min-from)/delta,v=(max-from)/delta;
    lower=Math.max(lower,Math.min(u,v));upper=Math.min(upper,Math.max(u,v));
    if(upper<lower)return false;
  }
  return lower<=upper;
}
function inside(p:TextGesturePoint,polygon:readonly TextGesturePoint[]){
  let found=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[j],b=polygon[i];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)found=!found;
  }
  return found;
}
function normalizedSegments(strokes:TextGestureInput['strokes']):Segment[]{
  const all:Segment[]=[];
  for(const s of strokes)for(let i=1;i<s.length;i++)if(dist(s[i-1],s[i])>.15)all.push([s[i-1],s[i]]);
  return all;
}
function isSpace(s:string){return s.length>0&&/^\s$/u.test(s);}
function glyphSpace(g:TextGestureGlyph,t:TextGestureTarget){
  return g.to===g.from+1&&isSpace(t.charAt(g.from));
}
const highSurrogate=(n:number)=>n>=0xd800&&n<=0xdbff;
const lowSurrogate=(n:number)=>n>=0xdc00&&n<=0xdfff;
/** The host segments complete text; additionally reject malformed half-glyph
 * boundaries without copying that text or inspecting any other object. */
function boundary(t:TextGestureTarget,pos:number){
  if(pos<=0||pos>=t.length)return true;
  const a=t.charAt(pos-1),b=t.charAt(pos);
  if(!a||!b||highSurrogate(a.charCodeAt(0))&&lowSurrogate(b.charCodeAt(0))||
     a==='\r'&&b==='\n'||a==='\u200d'||b==='\u200d')return false;
  const right=highSurrogate(b.charCodeAt(0))?b+t.charAt(pos+1):b;
  return !/^[\p{Mark}\p{Emoji_Modifier}\u{e0020}-\u{e007f}]$/u.test(right);
}
function glyphSafe(g:TextGestureGlyph,t:TextGestureTarget){
  return !g.protected&&boundary(t,g.from)&&boundary(t,g.to)&&!t.protectedRanges?.some(r=>hits(r,g));
}
function sameLine(glyphs:readonly TextGestureGlyph[]){
  return !!glyphs.length&&glyphs.every(g=>g.line===glyphs[0].line);
}
function safeRectBundles(gs:readonly TextGestureGlyph[],target:TextGestureTarget){
  return gs.every(g=>glyphSafe(g,target))&&gs.every((g,i)=>gs.slice(i+1).every(h=>{
    if(g.from===h.from&&g.to===h.to)return false;
    if(hits(g,h))return false;
    const x=Math.min(g.right,h.right)-Math.max(g.left,h.left),y=Math.min(g.bottom,h.bottom)-Math.max(g.top,h.top);
    return x<Math.min(width(g),width(h))*.55||y<Math.min(height(g),height(h))*.55;
  }));
}
const order=(a:TextGestureRange,b:TextGestureRange)=>a.from-b.from||a.to-b.to;
function mergeRanges(gs:readonly TextGestureGlyph[]):TextGestureRange[]{
  const r:TextGestureRange[]=[];
  for(const g of [...gs].sort(order)){
    const last=r[r.length-1];
    if(last?.to===g.from)last.to=g.to;else r.push({from:g.from,to:g.to});
  }
  return r;
}
function targetGlyphs(target:TextGestureTarget){
  return target.glyphs.filter(g=>rect(g)&&sensible(g.from,target.length)&&sensible(g.to,target.length)&&g.to>g.from);
}
function pointToSegment(p:TextGesturePoint,[a,b]:Segment){
  const x=b.x-a.x,y=b.y-a.y,s=x*x+y*y;
  if(!s)return dist(a,p);
  const t=Math.min(1,Math.max(0,((p.x-a.x)*x+(p.y-a.y)*y)/s));
  return Math.hypot(p.x-a.x-x*t,p.y-a.y-y*t);
}
function clipBand(g:TextGestureGlyph,w:number,h:number):Rect{
  return {left:middle(g.left,g.right,w),right:middle(g.right,g.left,w),
    top:middle(g.top,g.bottom,h),bottom:middle(g.bottom,g.top,h)};
}
const candidate=(target:TextGestureTarget,plan:Action):TextGesturePlan=>({...plan,targetId:target.id});
const latinWord=(character:string)=>/^[a-zA-Z]$/u.test(character);
function validCaret(c:TextGestureCaret,t:TextGestureTarget){
  return !c.protected&&[c.x,c.y,c.height].every(Number.isFinite)&&c.height>0&&
    sensible(c.pos,t.length)&&boundary(t,c.pos)&&!t.protectedRanges?.some(r=>r.from<c.pos&&c.pos<r.to);
}
function caretCandidates(p:TextGesturePoint,targets:readonly TextGestureTarget[],orientation:-1|0|1){
  const candidates:{t:TextGestureTarget;c:TextGestureCaret;score:number}[]=[];
  for(const t of targets)for(const c of t.carets){
    if(!validCaret(c,t))continue;
    const dx=Math.abs(p.x-c.x),dy=p.y-c.y,cap=Math.min(8,c.height*.36);
    if(dx>cap||Math.abs(dy)>c.height*(orientation?1.16:.60))continue;
    if(orientation&&dy*orientation< -c.height*.26)continue;
    candidates.push({t,c,score:dx+Math.abs(dy)*(orientation?.2:.6)});
  }
  candidates.sort((a,b)=>a.score-b.score);
  const a=candidates[0];
  if(!a||candidates.slice(1).some(b=>(b.t.id!==a.t.id||b.c.pos!==a.c.pos||b.c.line!==a.c.line)&&b.score-a.score<1.3))return undefined;
  return a;
}
function corner(stroke:readonly TextGesturePoint[],b:Rect){
  if(stroke.length<3||width(b)<7||height(b)<7)return;
  const a=stroke[0],z=stroke[stroke.length-1];
  const k=stroke.findIndex((p,i)=>i>0&&i<stroke.length-1&&p.x>=b.right-width(b)*.24&&p.y>=b.bottom-height(b)*.24);
  if(k<0)return;
  const p=stroke[k];
  if(a.x<p.x-width(b)*.26||a.y>p.y-height(b)*.65||z.x>p.x-width(b)*.66||z.y<p.y-height(b)*.25)return;
  if(stroke.slice(0,k+1).some(q=>Math.abs(q.x-p.x)>width(b)*.27)||stroke.slice(k).some(q=>Math.abs(q.y-p.y)>height(b)*.27))return;
  return p;
}
function caretTip(stroke:readonly TextGesturePoint[],b:Rect,above:boolean){
  if(stroke.length<3||width(b)<7||height(b)<5)return;
  const ends=[stroke[0],stroke[stroke.length-1]].sort((a,b)=>a.x-b.x);
  if(ends[1].x-ends[0].x<width(b)*.78||Math.abs(ends[1].y-ends[0].y)>height(b)*.6)return;
  const y=above?b.bottom:b.top,tip=stroke.find(p=>p.y===y);
  if(!tip||tip.x<ends[0].x+width(b)*.18||tip.x>ends[1].x-width(b)*.18)return;
  const sign=above?1:-1;
  if(ends.some(p=>(tip.y-p.y)*sign<height(b)*.53))return;
  const arms:Segment[]=[[ends[0],tip],[ends[1],tip]],tolerance=Math.max(2,Math.min(width(b),height(b))*.29);
  if(stroke.some(p=>arms.every(a=>pointToSegment(p,a)>tolerance)))return;
  return tip;
}
function closedLoop(points:readonly TextGesturePoint[],b:Rect){
  if(points.length<5||width(b)<8||height(b)<8)return false;
  if(dist(points[0],points[points.length-1])>Math.min(14,Math.min(width(b),height(b))*.35))return false;
  let area=0;const c=center(b);
  for(let i=0,j=points.length-1;i<points.length;j=i++)area+=(points[j].x-c.x)*(points[i].y-c.y)-(points[i].x-c.x)*(points[j].y-c.y);
  return Math.abs(area)*.5>=width(b)*height(b)*.35;
}
function visualContinuous(members:readonly TextGestureGlyph[]){
  const visual=[...members].sort((a,b)=>center(a).x-center(b).x);
  return visual.length<=1||visual.every((g,i)=>!i||visual[i-1].to===g.from)||visual.every((g,i)=>!i||visual[i-1].from===g.to);
}
function circleHits(g:TextGestureGlyph,loop:readonly TextGesturePoint[]){
  const core=clipBand(g,.26,.35),pts=[center(g),{x:core.left,y:core.top},{x:core.right,y:core.top},{x:core.left,y:core.bottom},{x:core.right,y:core.bottom}];
  return pts.every(p=>inside(p,loop));
}
function oneGroup<T>(groups:readonly T[][]){
  const nonEmpty=groups.map((g,i)=>[g,i] as const).filter(([g])=>g.length>0);
  return nonEmpty.length===1?nonEmpty[0]:undefined;
}
function splitPlan(t:TextGestureTarget,glyphs:readonly TextGestureGlyph[],c:TextGestureCaret):Action|null{
  let from=c.pos,to=c.pos;
  while(from>0&&c.pos-from<8&&t.charAt(from-1)===' ')from--;
  while(to<t.length&&to-c.pos<8&&t.charAt(to)===' ')to++;
  if(!from||to>=t.length||!latinWord(t.charAt(from-1))||!latinWord(t.charAt(to)))return null;
  const left=glyphs.find(g=>g.to===from&&g.line===c.line),right=glyphs.find(g=>g.from===to&&g.line===c.line);
  const protectedAt=t.protectedRanges?.some(r=>r.from<=to&&r.to>=from);
  if(!left||!right||protectedAt||!glyphSafe(left,t)||!glyphSafe(right,t)||left.right>right.left+2||
     c.x<left.right-3||c.x>right.left+3)return null;
  const inside=glyphs.filter(g=>g.line===c.line&&g.from>=from&&g.to<=to);
  if(to>from&&(inside.length!==to-from||inside.some(g=>!glyphSafe(g,t)||!glyphSpace(g,t))))return null;
  return to>from?{kind:'separator',pos:from,removeTo:to}:{kind:'separator',pos:c.pos};
}

/** Provider labels classify shape only. This planner controls editing semantics;
 * it will not guess offsets or substitute a different action on ambiguous input. */
export function planPenbookTextGesture(input:TextGestureInput):TextGesturePlan|null{
  const {targets,strokes,role}=input;
  if(!targets.length||targets.length>32||strokes.length>12||
    targets.reduce((sum,t)=>sum+t.glyphs.length+t.carets.length,0)>8000||targets.some(t=>
    !t.id||!sensible(t.length,2**30)||t.glyphs.length>1500||t.carets.length>3200)||new Set(targets.map(t=>t.id)).size!==targets.length)return null;
  const points=strokes.flat();
  if(!points.length||points.length>1024||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))return null;
  const b=bounds(points),glyphs=targets.map(targetGlyphs),path=normalizedSegments(strokes),length=path.reduce((s,[a,b])=>s+dist(a,b),0);
  const stroke=strokes[0];
  if(role==='writing'||role.startsWith('arch:'))return null;
  if(role==='long-press'||role==='caret:above'||role==='caret:below'){
    const above=role==='caret:above',point=role==='long-press'?center(b):caretTip(stroke,b,above);
    if(strokes.length!==1||!point||role==='long-press'&&(width(b)>4||height(b)>4))return null;
    const match=caretCandidates(point,targets,role==='long-press'?0:above?-1:1);
    return match?candidate(match.t,{kind:'open',pos:match.c.pos,x:match.c.x,y:match.c.y}):null;
  }
  if(role==='verticalbar'||role==='corner:downleft'){
    if(strokes.length!==1||stroke.length<2)return null;
    const point=role==='verticalbar'?center(b):corner(stroke,b);
    if(!point||role==='verticalbar'&&(height(b)<10||width(b)>height(b)*.22||length>height(b)*1.38))return null;
    const match=caretCandidates(point,targets,0);
    if(!match)return null;
    const {t,c}=match,gs=glyphs[targets.indexOf(t)];
    if(role==='verticalbar'){
      if(b.top>c.y-c.height*.16||b.bottom<c.y+c.height*.16||Math.abs(point.x-c.x)>Math.min(3,c.height*.16))return null;
      const plan=splitPlan(t,gs,c);return plan?candidate(t,plan):null;
    }
    const ch=t.charAt(c.pos);
    const prior=gs.find(g=>g.to===c.pos&&g.line===c.line);
    if(!prior||!glyphSafe(prior,t)||glyphSpace(prior,t)||ch==='\r'||ch==='\n'||c.pos!==t.length||
      Math.abs(c.x-point.x)>Math.min(5,c.height*.26)||Math.abs(c.y-point.y)>c.height*.38||
      gs.some(g=>g.line===c.line&&g.from>=c.pos))return null;
    return candidate(t,{kind:'newline',pos:c.pos});
  }
  if(role==='circle'||role==='surround'){
    if(strokes.length!==1||!closedLoop(points,b))return null;
    // Treat even a partly surrounded grapheme of a second object as ambiguous.
    const near=glyphs.map((gs,i)=>gs.filter(g=>overlapsRect(g,b)&&inside(center(g),points)&&!glyphSpace(g,targets[i])));
    const group=oneGroup(near);
    if(!group)return null;
    const [seen,i]=group,t=targets[i];
    if(seen.some(g=>!circleHits(g,points)))return null;
    const start=Math.min(...seen.map(g=>g.from)),end=Math.max(...seen.map(g=>g.to));
    const selected=glyphs[i].filter(g=>g.from>=start&&g.to<=end).sort(order);
    if(!safeRectBundles(selected,t)||selected.some(g=>!circleHits(g,points))||selected[0]?.from!==start||
      selected[selected.length-1]?.to!==end||t.protectedRanges?.some(r=>hits(r,{from:start,to:end})))return null;
    const rows=new Map<number,TextGestureGlyph[]>();
    for(const [j,g] of selected.entries()){
      const row=rows.get(g.line)??[];row.push(g);rows.set(g.line,row);
      if(j>0){
       const prior=selected[j-1],n=g.from-prior.to;
       if(n<0||n>2||n>0&&(prior.line>=g.line||
           (n===1?t.charAt(prior.to)!=='\n':t.charAt(prior.to)!=='\r'||t.charAt(prior.to+1)!=='\n')))return null;
      }
    }
    // A wrapped or explicit line break is only safe if every actual glyph in
    // the logical interval was inside. Empty or invisible gaps are rejected.
    if([...rows.values()].some(row=>!visualContinuous(row)))return null;
    return candidate(t,{kind:'select',from:start,to:end});
  }
  if(!['strike','scratch','scribble'].includes(role)||length<7||!path.length)return null;
  const strike=role==='strike';
  if(strike&&(strokes.length!==1||width(b)<7||width(b)<height(b)*2||length>width(b)*1.34))return null;
  const touched=glyphs.map((gs,i)=>gs.filter(g=>overlapsRect(g,{left:b.left-.5,right:b.right+.5,top:b.top-.5,bottom:b.bottom+.5})&&!glyphSpace(g,targets[i])&&path.some(s=>segmentHit(s,clipBand(g,strike?.28:.21,strike?.38:.27)))));
  const group=oneGroup(touched);
  if(!group)return null;
  const [seen,i]=group,t=targets[i];
  if(!sameLine(seen)||!safeRectBundles(seen,t))return null;
  const ranges=mergeRanges(seen),span={from:ranges[0].from,to:ranges[ranges.length-1].to};
  if(t.protectedRanges?.some(r=>hits(r,span))||glyphs[i].some(g=>!glyphSafe(g,t)&&hits(g,span)))return null;
  return candidate(t,{kind:'delete',ranges});
}
