import assert from 'node:assert/strict';
import {build} from 'esbuild';

const {outputFiles:[bundle]}=await build({entryPoints:['src/penbook-text-gestures.ts'],write:false,format:'esm',platform:'node',bundle:true});
const {planPenbookTextGesture:plan}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));
const seg=new Intl.Segmenter('und',{granularity:'grapheme'});
const p=(x,y)=>({x,y});
const make=(text,{id='a',x=0,y=0,spacing=12,direction='ltr',scale=1}={})=>{
  let line=0,col=0,previous;
  const glyphs=[],carets=[];
  for(const {segment,index} of seg.segment(text)){
    if(segment==='\n'||segment==='\r\n'){
      if(!previous)carets.push({x,y:y+(line*31+10)*scale,height:20*scale,line,pos:index});
      previous=undefined;line++;col=0;continue;
    }
    const left=x+col*spacing*scale,right=left+spacing*scale,top=y+line*31*scale,bottom=top+20*scale,to=index+segment.length;
    const glyph={left,right,top,bottom,from:index,to,line};
    if(!previous)carets.push({x:left,y:top+10*scale,height:20*scale,line,pos:index});
    carets.push({x:right,y:top+10*scale,height:20*scale,line,pos:to});
    glyphs.push(glyph);previous=glyph;col++;
  }
  if(direction==='rtl'){
    for(const li of new Set(glyphs.map(g=>g.line))){
      const row=glyphs.filter(g=>g.line===li),max=row[row.length-1].right;
      for(const g of row)[g.left,g.right]=[max+x-g.right,max+x-g.left];
      for(const c of carets.filter(c=>c.line===li))c.x=max+x-c.x;
    }
  }
  return {id,length:text.length,glyphs,carets,charAt:i=>text.charAt(i)};
};
const ellipse=(cx,cy,rx,ry)=>Array.from({length:41},(_,i)=>{
  const angle=i*Math.PI/20;return p(cx+rx*Math.cos(angle),cy+ry*Math.sin(angle));
});
const single=(role,stroke,...targets)=>plan({role,strokes:[stroke],targets});
const erase=(ranges,id='a')=>({kind:'delete',targetId:id,ranges});
const range=(from,to)=>({from,to});
const pick=(from,to,id='a')=>({kind:'select',targetId:id,from,to});

const latin=make('abcdef ghijkl');
assert.deepEqual(single('strike',[p(12,10),p(48,10)],latin),erase([range(1,4)]),'only actual hit glyphs');
assert.deepEqual(single('scribble',[p(12,13),p(31,5),p(47,15),p(26,6)],latin),erase([range(1,4)]),'classified zigzag');
assert.deepEqual(single('scratch',[p(12,10),p(47,10)],latin),erase([range(1,4)]),'provider classification, not a second scratch-model requirement');
assert.equal(single('scratch',[p(12,2),p(48,2)],latin),null,'visible box alone is not enough; miss middle');
assert.equal(single('strike',[p(0,9),p(20,-10),p(40,10)],latin),null,'ordinary angled writing');
assert.equal(single('circle',ellipse(30,10,22,17).slice(0,27),latin),null,'open bowl stroke is not circle');
assert.deepEqual(single('circle',ellipse(30,10,22,17),latin),pick(1,4));
assert.deepEqual(single('surround',ellipse(30,10,22,17),latin),pick(1,4));
assert.equal(single('circle',ellipse(30,10,22,17),latin,make('z',{id:'b',x:23,y:1})),null,'ambiguous neighboring text object');
assert.equal(single('strike',[p(12,10),p(48,10)],latin,make('z',{id:'b',x:23,y:1})),null);
assert.deepEqual(single('circle',ellipse(72,10,26,17),latin),pick(4,8),'a fully circled inter-word space may be included');
assert.equal(single('circle',ellipse(34,10,37,17),{...latin,protectedRanges:[range(1,2)]}),null);
assert.equal(single('strike',[p(12,10),p(48,10)],{...latin,protectedRanges:[range(2,3)]}),null);
assert.equal(single('circle',ellipse(30,10,22,17),{...latin,glyphs:latin.glyphs.filter(g=>g.from!==2)}),null,'cannot silently select through invisible gap');
assert.equal(single('circle',ellipse(30,25,23,34),make('abcdef\nABCDEF')),null,'wrapping/line crossing does not enlarge');
assert.deepEqual(single('circle',ellipse(30,41,22,16),make('abcdef\nABCDEF')),pick(8,11),'circle can precisely target a later visible line');
assert.deepEqual(single('circle',ellipse(33,25,53,46),make('abcdef\nABCDEF')),pick(0,13),'a truly fully circled contiguous range can include a line break');
assert.equal(single('scratch',[p(8,10),p(20,10),p(25,41),p(42,41)],make('abcdef\nABCDEF')),null,'cross-line swipe stays as ordinary ink');
assert.deepEqual(plan({role:'scribble',strokes:[[p(0,10),p(23,10)],[p(36,10),p(60,10)]],targets:[latin]}),erase([range(0,2),range(3,5)]),'disjoint ranges not bridged');
assert.equal(plan({role:'scribble',strokes:[[p(0,10),p(23,10)],[p(36,10),p(60,10)]],targets:[{...latin,protectedRanges:[range(2,3)]}]}),null,'no disjoint edit across protection');

const complex='甲👩‍👧e\u0301乙';
const unicode=make(complex);
assert.deepEqual(single('circle',ellipse(24,10,16,13),unicode),pick(1,8));
assert.deepEqual(single('strike',[p(12,10),p(36,10)],unicode),erase([range(1,8)]),'emoji ZWJ and combining glyph are intact UTF16 ranges');
const broken=make('甲👩‍👧乙');
broken.glyphs[1].to=2;broken.carets.push({x:24,y:10,height:20,line:0,pos:2});
assert.equal(single('strike',[p(12,10),p(24,10)],broken),null,'cannot split UTF16 surrogate');
assert.equal(single('strike',[p(12,10),p(24,10)],{...make('甲e\u0301乙'),glyphs:make('甲e\u0301乙').glyphs.map(g=>g.from===1?{...g,to:2}:g)}),null,'cannot split a combining grapheme on an incorrect boundary');
assert.deepEqual(single('circle',ellipse(30,10,22,17),make('אבגדהו',{direction:'rtl'})),pick(2,5),'visually contiguous pure RTL');
const bidi=make('abcd');[bidi.glyphs[1].left,bidi.glyphs[2].left]=[bidi.glyphs[2].left,bidi.glyphs[1].left];[bidi.glyphs[1].right,bidi.glyphs[2].right]=[bidi.glyphs[2].right,bidi.glyphs[1].right];
assert.equal(single('circle',ellipse(24,10,26,17),bidi),null,'ambiguous bidi visually reordered cluster');
for(const scale of [.65,1.1,2,3]){
  const target=make('abcdef',{x:146.5,y:-23,scale,id:'zoom'}),zp=(x,y)=>p(146.5+x*scale,-23+y*scale);
  assert.deepEqual(single('circle',ellipse(30,10,22,17).map(q=>zp(q.x,q.y)),target),pick(1,4,'zoom'));
  assert.deepEqual(single('strike',[zp(12,10),zp(48,10)],target),erase([range(1,4)],'zoom'));
}

assert.deepEqual(single('caret:above',[p(13,-12),p(24,-1),p(35,-12)],latin),{kind:'open',targetId:'a',pos:2,x:24,y:10});
assert.deepEqual(single('caret:below',[p(13,32),p(24,21),p(35,32)],latin),{kind:'open',targetId:'a',pos:2,x:24,y:10});
assert.equal(single('caret:above',[p(0,-12),p(12,-10),p(24,-9)],latin),null,'no clear point');
assert.equal(single('caret:above',[p(13,-12),p(24,-1),p(35,-12)],latin,make('abc',{id:'other'})),null,'overlapping caret stops do not guess object');
assert.equal(single('long-press',[p(24,10),p(30,10)],latin),null,'not a stationary press');
assert.deepEqual(single('long-press',[p(23,10)],latin),{kind:'open',targetId:'a',pos:2,x:24,y:10});
assert.equal(single('caret:below',[p(13,-32),p(24,-41),p(35,-32)],latin),null,'wrong row proximity');
assert.deepEqual(single('verticalbar',[p(24,3),p(24,18)],latin),{kind:'separator',targetId:'a',pos:2});
assert.deepEqual(single('verticalbar',[p(36,3),p(36,18)],make('red sun')),{kind:'separator',targetId:'a',pos:3,removeTo:4});
assert.equal(single('verticalbar',[p(25,-35),p(25,-18)],latin),null,'bare 1 in blank must not become a separator');
assert.equal(single('verticalbar',[p(24,-4),p(24,6)],latin),null,'verticalbar does not cross text-height midline');
assert.equal(single('verticalbar',[p(24,3),p(24,18)],make('中文字符')),null,'no guessing word spaces for CJK');
assert.equal(single('verticalbar',[p(24,3),p(24,18)],make('12 34')),null,'digit-only columns remain writing');
assert.deepEqual(single('corner:downleft',[p(72,-1),p(72,5),p(72,11),p(63,11),p(54,11)],make('abcdef')),{kind:'newline',targetId:'a',pos:6});
assert.equal(single('corner:downleft',[p(36,-1),p(36,5),p(36,11),p(27,11),p(18,11)],make('abcdef')),null,'corner cannot split midline');
assert.equal(single('writing',[p(0,10),p(60,10)],latin),null);
assert.equal(single('arch:above',ellipse(30,10,30,13),latin),null);
assert.equal(single('unsupported',[p(0,10),p(60,10)],latin),null);
assert.equal(single('strike',[p(NaN,10),p(60,10)],latin),null);
console.log('PASS local Penbook gestures: precise Unicode/RTL, only covered ranges, cross-object/layout safety, confirmable caret/shear/split and ordinary ink fallback.');
