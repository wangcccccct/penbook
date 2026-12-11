import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

// Run the shipped PenbookView handlers and palette builders. Only the host
// Obsidian controls and rendering surface are replaced by test stand-ins.
const viewCode=(await readFile('src/view.ts','utf8')).replace(/^import .*;\n/gm,'');
const {outputFiles:[bundle]}=await build({
  stdin:{contents:`
import { appendInkPacket,appendRelease,projectPoint } from './src/pen-input';
import { projectToRuler } from './src/ruler';
import { movableUnits,movingEdges,snapOffset,targetEdges } from './src/selection-layout';
import { defaultLassoFilters,editableSelection,lassoFiltersOf,lassoKinds,lassoModeOf,lassoSelectAll,lassoSelection,rectangularPath } from './src/lasso-options';
import { EDIT_ACTIONS,SELECTION_ACTIONS } from './src/shortcuts';
import { clone,contains,item } from './src/model';
import { axisResizable, resizeHandleAt, selectedResizeFrame, selectedResizeCursor, resizeSelectionItem } from './src/shape-resize';
import { connectorHit, connectorItemPath, validConnector, watchConnectorGeometry } from './src/connectors';
export { item,lassoFiltersOf,lassoModeOf };
const t=(key,...args)=>args.reduce((text,value,index)=>text.split('{'+index+'}').join(value??''),key);
const FileView=class{},Notice=class{};
const rememberAnchor=()=>{},panelHeader=()=>{},section=panel=>panel;
const ICONS={lasso:'lasso'},SELECTION_ICONS={box:'rect',polygon:'poly',filter:'filter',snap:'magnet'},pathIcon=()=>{},dropdownIcon=()=>{};
let palette=null;
const popover=(_anchor,draw)=>{palette={createEl(){},toggles:new Map(),rows:new Map()};draw(palette,()=>{});};
const toggle=(panel,label,value,onChange)=>panel.toggles.set(label,{value,onChange});
const row=(panel,label,action,mark)=>{const option={action,mark,prepend(){},setAttribute(){}};panel.rows.set(label,option);return option;};
export const getPalette=()=>palette;
  `+viewCode,resolveDir:process.cwd(),loader:'ts'},
  bundle:true,write:false,format:'esm',platform:'node',
});
const {PenbookView,item,lassoFiltersOf,lassoModeOf,getPalette}=await import('data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'));
assert.equal(lassoModeOf('old missing or corrupt value'),'free');
assert.equal(lassoFiltersOf({shape:false,text:'invalid'}).text,true);
assert.equal(lassoFiltersOf({shape:false}).shape,false);
assert.equal(lassoFiltersOf({ink:false}).highlighter,false,'older combined off stays off');
assert.equal(lassoFiltersOf({ink:false,highlighter:true}).highlighter,true,'new toggles persisted independently');
const make=(id,kind,x,y,w,h,props={})=>({...item(kind,x,y,w,h,'#343434'),id,...props});
const items=[
  make('ink','stroke',100,100,20,20),
  make('legacy highlight','stroke',132,100,24,20,{pen:'highlighter'}),
  make('PDF highlight','stroke',164,101,20,20,{pdfMarkup:{subtype:'Highlight'}}),
  make('held highlight','shape',192,101,20,20,{pen:'highlighter'}),
  make('text','text',100,145,20,20),
  make('sticky','sticky',130,145,20,20),
  make('link','link',160,145,20,20),
  make('table','table',190,145,20,20),
  make('photo','image',100,200,20,20),
  make('rotate','shape',122,220,32,7,{rotation:45}),
  make('tape','tape',102,260,28,12),
  make('mixed photo','image',275,58,25,15,{group:'mixed'}),
  make('mixed text','text',275,79,25,15,{group:'mixed'}),
  make('locked member','image',279,178,15,15,{group:'locked',locked:true}),
  make('unlocked member','image',302,178,15,15,{group:'locked'}),
];
const page={id:'fixture',width:400,height:400,items};
const view=Object.create(PenbookView.prototype);
const rendered=[],saved=[],counts={push:0};
let rect,currentPreview=null;
const configureZoom=z=>{view.zoom=z;rect={left:83,top:17,width:page.width*z,height:page.height*z};};
const zoom=()=>view.zoom;
const surface={page,ui:{style:{cursor:''},setCssProps(props){Object.assign(this.style,props);},setPointerCapture(){}},sheet:{getBoundingClientRect:()=>rect}};
const root={focus(){}};
const settings={pressure:1,penEnabled:true,lassoFilters:lassoFiltersOf(undefined),lassoMode:'free'};
Object.assign(view,{
  valid:true,closed:false,tool:'lasso',book:{pages:[page]},index:0,plugin:{settings,
    async saveSettings(){saved.push(JSON.parse(JSON.stringify(settings)));}},
  root,surfaces:[surface],selection:new Set(),touches:new Map(),contentEl:{doc:{activeElement:null}},
  async run(fn){return fn();},drawContext(){},drawSelectionActions(){},updateSelectionBar(){},queueSelectionTools(){},repaint(){},drawSidebar(){},
  button(_parent,_label,title,action,active){const button={title,label:title,action,active,removeAttribute(){},setText(label){this.text=label;},toggleClass(){},setAttribute(){}};
    rendered.push(button);return button;},
  paintUI(_surface,_item,path){if(path)currentPreview=path;},queuePreview(fn){fn();},snapshot(){counts.push++;return {};},
  changed(){throw Error('Selecting or trying to move a locked group cannot mutate the notebook');},
});
const controls=()=>{rendered.length=0;view.drawLassoControls({});return rendered;};
const pos=(x,y)=>({clientX:rect.left+x*zoom(),clientY:rect.top+y*zoom(),pointerId:1,pointerType:'mouse',button:0,buttons:1,pressure:.5,preventDefault(){}});
const click=(x,y)=>{view.pointerDown(pos(x,y),surface);view.pointerUp(pos(x,y));};
const ids=()=>[...view.selection].sort();
const top=label=>controls().find(b=>b.title.startsWith(label));
async function choose(name){top('套索类型').action();const entry=getPalette().rows.get(name);assert.ok(entry);await entry.action();await Promise.resolve();}
configureZoom(1);
assert.equal(controls().length,3,'top has type, filter and snapping only');
assert.ok(controls().every(b=>!b.text),'upper toolbar presents icons without persistent text labels');
assert.equal(top('套索类型').label,'套索类型：手绘套索');
top('套索类型').action();assert.equal(getPalette().rows.get('手绘套索').mark,'✓');
await choose('矩形框选');
assert.equal(saved.at(-1).lassoMode,'rectangle');
assert.equal(top('套索类型').label,'套索类型：矩形框选');
top('移动吸附').action();assert.deepEqual([...getPalette().toggles.keys()],['页面网格','对象边缘与中心']);
for(const z of [.25,1,3.5]){
  configureZoom(z);view.selection.clear();
  // Reverse direction. Four rectangular corners + closing point, shaped from
  // origin and latest event, independent of the route your hand actually takes.
  view.pointerDown(pos(156,245),surface);view.pointerMove(pos(125,211),surface);
  assert.equal(currentPreview.length,5);
  assert.deepEqual(currentPreview[0],currentPreview[4]);
  const xs=[...new Set(currentPreview.map(p=>Math.round(p[0])))].sort((a,b)=>a-b);
  assert.deepEqual(xs,[125,156]);
  view.pointerUp(pos(125,211));
  assert.deepEqual(ids(),['rotate'],'intersects rotated shape at the same normalized place even at another zoom');
}
configureZoom(1);
const selectRect=(left,top,right,bottom)=>{
  view.selection.clear();view.pointerDown(pos(left,top),surface);view.pointerUp(pos(right,bottom));
};
selectRect(88,93,215,281);
assert.deepEqual(ids(),['PDF highlight','held highlight','ink','legacy highlight','link','photo','rotate','sticky','table','tape','text']);
assert.equal(counts.push,0,'select-only drags do not allocate a notebook history snapshot');
const filter=top('套索对象筛选');filter.action();
const palette=getPalette();
assert.equal(palette.toggles.size,6);
assert.ok([...palette.toggles.values()].every(v=>v.value));
const set=(name,value)=>palette.toggles.get(name).onChange(value);
for(const key of palette.toggles.keys())set(key,false);
selectRect(88,93,215,281);assert.deepEqual(ids(),[],'explicitly all off is respected');
assert.equal(Object.values(saved.at(-1).lassoFilters).some(Boolean),false);
settings.lassoFilters=lassoFiltersOf(JSON.parse(JSON.stringify(saved.at(-1))).lassoFilters);
selectRect(88,93,215,281);assert.deepEqual(ids(),[],'all-off remains valid after reloading saved preferences');
set('笔迹',true);
selectRect(88,93,215,281);assert.deepEqual(ids(),['ink']);
set('荧光笔',true);
selectRect(89,92,221,132);assert.deepEqual(ids(),['PDF highlight','held highlight','ink','legacy highlight'],'both ink categories enabled');
set('笔迹',false);
const highlightIds=['PDF highlight','held highlight','legacy highlight'];
selectRect(89,92,221,132);assert.deepEqual(ids(),highlightIds,'rectangle with only highlighter');
await choose('手绘套索');view.selection.clear();view.pointerDown(pos(89,92),surface);
view.pointerMove(pos(221,92),surface);view.pointerMove(pos(221,132),surface);view.pointerMove(pos(89,132),surface);
view.pointerUp(pos(89,92));assert.deepEqual(ids(),highlightIds,'freehand with only highlighter');
await choose('多边形套索');view.selection.clear();
click(89,92);click(221,92);click(221,132);click(89,132);click(89,92);
assert.deepEqual(ids(),highlightIds,'polygon with only highlighter');
view.setTool=tool=>{view.tool=tool;};await view.executeShortcut('select-all',false,null);assert.deepEqual(ids(),highlightIds,'Select All with only highlighter');
await choose('矩形框选');set('荧光笔',false);set('形状',true);
selectRect(88,93,215,281);assert.deepEqual(ids(),['rotate']);
set('形状',false);
set('文字、便签、链接和表格',true);
assert.equal(filter.title,'套索对象筛选（1/6）');
selectRect(88,93,215,281);assert.deepEqual(ids(),['link','sticky','table','text']);
view.selection.clear();click(102,200);assert.deepEqual(ids(),[],'click cannot select an excluded underlying picture');
view.selection.clear();click(294,86);assert.deepEqual(ids(),[],'partially eligible group must not select through its text member');
await choose('手绘套索');
view.selection.clear();view.pointerDown(pos(90,136),surface);
view.pointerMove(pos(218,137),surface);view.pointerMove(pos(218,174),surface);view.pointerMove(pos(89,174),surface);
view.pointerUp(pos(90,136));assert.deepEqual(ids(),['link','sticky','table','text']);
await choose('多边形套索');view.selection.clear();
click(92,138);click(214,138);click(214,174);click(92,174);click(92,138);
assert.deepEqual(ids(),['link','sticky','table','text']);
assert.ok(!view.polygon);
await choose('矩形框选');
set('照片与图像',true);
selectRect(264,49,305,99);assert.deepEqual(ids(),['mixed photo','mixed text'],'complete group preserved');
selectRect(263,166,319,199);assert.deepEqual(ids(),['locked member','unlocked member'],'locked group accessible to unlock');
view.pointerDown(pos(306,185),surface);view.pointerMove(pos(325,200),surface);view.pointerUp(pos(325,200));
assert.equal(items.at(-1).x,302,'drag cannot move an unlocked member of a locked unit');
view.drawContext=()=>{};view.setTool=tool=>{view.tool=tool;};
await view.executeShortcut('select-all',false,null);
assert.ok(!ids().some(id=>id==='locked member'||id==='unlocked member'||id==='ink'));
set('胶带',true);
view.selection.clear();click(106,264);
assert.deepEqual(ids(),['tape'],'tape selection does not toggle its reveal state');
assert.equal(items.find(o=>o.id==='tape').revealed,undefined);
assert.equal(lassoFiltersOf(saved.at(-1).lassoFilters).tape,true);
assert.equal(lassoModeOf(saved.at(-1).lassoMode),'rectangle');
console.log('PASS: actual lasso palette actions and filters; page-coordinate rectangle/free/polygon, release-only drag, rotated bounds across 3 zoom levels, text roles, atomic groups, protected locked members, tape and persisted preferences.');
