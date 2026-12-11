import type {App,WorkspaceLeaf} from 'obsidian';
import {parseInkDraft,type InkDraft} from './ink-presets';
import {cleanLibraryPath,remapOwnedLibraryPath,RECENT_LIMIT} from './library-state';

const KEY='penbook-reading-position-v1';
const ENABLED_KEY='penbook-reading-position-enabled-v1';
type Device=Pick<App,'loadLocalStorage'|'saveLocalStorage'>;
export interface ReadingPen extends InkDraft {presetId?:string}
export interface ReadingAnchor {pageId:string;index:number;x:number;y:number;zoom?:number;pen?:ReadingPen;layout?:'single'|'spread'|'continuous'}
function normalizeExtras(raw:Record<string,unknown>) {
  const extras:Pick<ReadingAnchor,'zoom'|'pen'|'layout'>={}, zoom=raw.zoom, brush=parseInkDraft(raw.pen);
  if(typeof zoom==='number'&&Number.isFinite(zoom)&&zoom>=.15&&zoom<=4)extras.zoom=zoom;
  if(raw.layout==='single'||raw.layout==='spread'||raw.layout==='continuous')extras.layout=raw.layout;
  if(brush){
    const id=record(raw.pen).presetId;
    extras.pen={...brush,...(typeof id==='string'&&/^[\w-]{1,80}$/.test(id)?{presetId:id}:{})};
  }
  return extras;
}
interface ReadingRecord extends ReadingAnchor {path:string}
type Box={left:number;top:number;right:number;bottom:number;width:number;height:number};
const epochs=new WeakMap<Device,number>();
const preference=new WeakMap<Device,boolean>();
const explicit=new WeakMap<WorkspaceLeaf,{path:string}>();
const record=(v:unknown)=>v&&typeof v==='object'?v as Record<string,unknown>:{};
const ratio=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?Math.round(Math.min(1,Math.max(0,n))*10_000)/10_000:0;
export const readingEpoch=(device:Device)=>epochs.get(device)??0;
export function explicitReadingOpen(leaf:WorkspaceLeaf,path:string){
  const mark={path};explicit.set(leaf,mark);return ()=>{if(explicit.get(leaf)===mark)explicit.delete(leaf);};
}
export const isExplicitReadingOpen=(leaf:WorkspaceLeaf,path:string)=>explicit.get(leaf)?.path===path;

function normalize(raw:unknown):ReadingRecord[]{
  const entries:ReadingRecord[]=[],seen=new Set<string>();
  if(!Array.isArray(raw))return entries;
  for(const value of raw.slice(0,RECENT_LIMIT*4)){
    const item=record(value),path=cleanLibraryPath(item.path),id=item.pageId,index=item.index;
    if(!path||seen.has(path)||typeof id!=='string'||!id||id.length>160||
       typeof index!=='number'||!Number.isSafeInteger(index)||index<0||index>=10_000)continue;
    seen.add(path);entries.push({path,pageId:id,index,x:ratio(item.x),y:ratio(item.y),...normalizeExtras(item)});
    if(entries.length===RECENT_LIMIT)break;
  }
  return entries;
}
function load(device:Device){
  try{return normalize(device.loadLocalStorage(KEY) as unknown);}catch{return [];}
}
function save(device:Device,entries:ReadingRecord[]){
  try{device.saveLocalStorage(KEY,entries.length?entries:null);}catch{/* A local storage quota or strict profile must never block reading. */}
}
export function clearReadingPositions(device:Device){
  epochs.set(device,readingEpoch(device)+1);
  if(load(device).length)save(device,[]);
}
export function readingPositionsEnabled(device:Device){
  const current=preference.get(device);
  if(current!==undefined)return current;
  try{return device.loadLocalStorage(ENABLED_KEY)!==false;}catch{return true;}
}
export function setReadingPositionsEnabled(device:Device,enabled:boolean){
  preference.set(device,enabled);
  if(!enabled)clearReadingPositions(device);
  try{device.saveLocalStorage(ENABLED_KEY,enabled);}catch{/* Honor the choice for this session even if persistence is unavailable. */}
}
export function hasReadingPositions(device:Device){return !!load(device).length;}
export function readingPosition(device:Device,path:string):ReadingAnchor|undefined{
  return readingPositionsEnabled(device)?load(device).find(item=>item.path===path):undefined;
}
export function rememberReadingPosition(device:Device,path:string,anchor:ReadingAnchor,epoch:number){
  if(!readingPositionsEnabled(device)||epoch!==readingEpoch(device)||!cleanLibraryPath(path))return;
  const entries=load(device),old=entries[0],normalized=normalize([{path,...anchor}])[0];
  if(!normalized)return;
  // Allow deliberate revisits to become newest without recurring writes
  // when the same settled viewport is sampled repeatedly.
  if(old&&JSON.stringify(old)===JSON.stringify(normalized))return;
  save(device,[normalized,...entries.filter(item=>item.path!==path)].slice(0,RECENT_LIMIT));
}
export function remapReadingPositions(device:Device,oldPath:string,newPath?:string){
  const entries=load(device);let touched=false;
  const next=entries.flatMap(item=>{
    const path=remapOwnedLibraryPath(item.path,oldPath,newPath);
    if(path===item.path)return [item];
    touched=true;return path?[{...item,path}]:[];
  });
  if(touched)save(device,normalize(next));
}
export function resolveReadingPage(pages:readonly {id:string}[],anchor:ReadingAnchor){
  const found=pages.findIndex(p=>p.id===anchor.pageId);
  if(found>=0)return {index:found,anchor};
  const index=Math.max(0,Math.min(pages.length-1,anchor.index));
  return {index,anchor:{...anchor,x:0,y:0}};
}
/** Page-local fractions at the viewport's content edge, not CSS pixels. */
export function anchorAt(pageId:string,index:number,page:Box,viewport:Box){
  if(page.width<1||page.height<1||viewport.width<1||viewport.height<1||
     page.right<=viewport.left||page.left>=viewport.right||page.bottom<=viewport.top||page.top>=viewport.bottom)return;
  return {pageId,index,x:ratio((viewport.left-page.left)/page.width),y:ratio((viewport.top-page.top)/page.height)};
}
export function scrollOffset(anchor:ReadingAnchor,page:Box,viewport:Box,current:{left:number;top:number}){
  return {left:Math.max(0,current.left+page.left+anchor.x*page.width-viewport.left),
    top:Math.max(0,current.top+page.top+anchor.y*page.height-viewport.top)};
}
