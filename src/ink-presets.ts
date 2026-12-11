import {normalizedNib} from './ink-nibs';
import {DEFAULT_INK,type InkProfile,type Pen} from './model';

export const INK_PRESET_LIMIT=24, QUICK_INK_PRESET_LIMIT=3;
const MAX_NAME_LENGTH=40;
const penTypes=new Set<unknown>(['ballpoint','fountain','brush','pencil','highlighter']);
const strokeStyles=new Set<unknown>(['solid','dashed','dotted']);

export interface InkDraft {pen:Pen;color:string;width:number;ink:InkProfile}
export interface InkPreset extends InkDraft {id:string;name:string}
type Edit=
  |{type:'create'|'replace';id:string;name:string;draft:InkDraft}
  |{type:'delete';id:string}
  |{type:'reset'};
export type InkPresetEdit=
  |{ok:true;presets:InkPreset[];preset?:InkPreset}
  |{ok:false;error:'invalid-name'|'duplicate-name'|'invalid-ink'|'invalid-id'|'missing-id'|'limit'};
const record=(v:unknown):Record<string,unknown>|undefined=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:undefined;
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));

function displayName(raw:unknown):string|undefined{
  if(typeof raw!=='string')return;
  if(Array.from(raw,ch=>ch.codePointAt(0)!).some(cp=>cp<32||cp>=127&&cp<=159||cp>=0x202a&&cp<=0x202e||cp>=0x2066&&cp<=0x2069))return;
  const name=raw.normalize('NFC').replace(/\s+/gu,' ').trim();
  if(name&&Array.from(name).length<=MAX_NAME_LENGTH)return name;
}
// Keep the user's spelling for display. A separate compatibility/caseless key
// collapses full-width characters, composed/decomposed accents and Unicode
// case variants. Locale-independent, including the two lowercase sigmas.
export const inkPresetNameKey=(name:string)=>name.normalize('NFKC').toLowerCase().replace(/ς/gu,'σ').replace(/ß/gu,'ss').normalize('NFC');
const colorCode=(value:unknown):string|undefined=>{
  if(typeof value!=='string')return;
  const color=value.trim().toLowerCase();
  if(/^#[0-9a-f]{6}$/.test(color))return color;
  if(/^#[0-9a-f]{3}$/.test(color))return '#'+[...color.slice(1)].map(ch=>ch+ch).join('');
};
const normalizedId=(id:unknown):string|undefined=>typeof id==='string'&&/^[\w-]{1,80}$/.test(id)?id:undefined;

export function copyInkProfile(value:unknown,pen?:Pen):InkProfile{
  const p=record(value)??{},nib=normalizedNib(pen,p.nib);
  const pct=(key:'tip'|'sensitivity'|'flatness'|'stability')=>{
    const v=p[key];return finite(v)?clamp(v,0,100):DEFAULT_INK[key];
  };
  const bool=(key:'reduceLatency'|'straight'|'holdToSnap'|'alignShapes'|'fill')=>{
    const v=p[key];return typeof v==='boolean'?v:DEFAULT_INK[key];
  };
  return {
    tip:pct('tip'),sensitivity:pct('sensitivity'),flatness:pct('flatness'),stability:pct('stability'),
    style:nib==='flat'||nib==='gel'?DEFAULT_INK.style:strokeStyles.has(p.style)?p.style as InkProfile['style']:DEFAULT_INK.style,
    reduceLatency:bool('reduceLatency'),straight:bool('straight'),holdToSnap:bool('holdToSnap'),alignShapes:bool('alignShapes'),fill:bool('fill'),
    ...(typeof p.autoShape==='boolean'?{autoShape:p.autoShape}:{}),...(nib?{nib}:{}),
  };
}

export function parseInkDraft(value:unknown):InkDraft|undefined{
  const o=record(value);if(!o||!penTypes.has(o.pen)||!finite(o.width)||o.width<=0)return;
  const color=colorCode(o.color);if(!color)return;
  return {pen:o.pen as Pen,color,width:clamp(o.width,.5,30),ink:copyInkProfile(o.ink,o.pen as Pen)};
}

/** Treat corrupt plugin data independently. Untouched entries keep their rank. */
export function readInkPresets(raw:unknown):InkPreset[]{
  if(!Array.isArray(raw))return [];
  const names=new Set<string>(),ids=new Set<string>(),presets:InkPreset[]=[];
  for(const entry of raw){
    const r=record(entry);if(!r)continue;
    const id=normalizedId(r.id),name=displayName(r.name),draft=parseInkDraft(r);
    if(!id||!name||!draft)continue;
    const key=inkPresetNameKey(name);
    if(ids.has(id)||names.has(key))continue;
    ids.add(id);names.add(key);presets.push({id,name,...draft});
    if(presets.length===INK_PRESET_LIMIT)break;
  }
  return presets;
}

/** Only explicit commands mutate the list; duplicates never silently overwrite. */
export function editInkPresets(existing:readonly InkPreset[],edit:Edit):InkPresetEdit{
  const presets=readInkPresets(existing);
  if(edit.type==='reset')return {ok:true,presets:[]};
  const id=normalizedId(edit.id);if(!id)return {ok:false,error:'invalid-id'};
  const i=presets.findIndex(p=>p.id===id);
  if(edit.type==='delete'){
    if(i<0)return {ok:false,error:'missing-id'};
    presets.splice(i,1);return {ok:true,presets};
  }
  if(edit.type==='replace'&&i<0)return {ok:false,error:'missing-id'};
  if(edit.type==='create'&&i>=0)return {ok:false,error:'invalid-id'};
  const name=displayName(edit.name);if(!name)return {ok:false,error:'invalid-name'};
  const key=inkPresetNameKey(name);if(presets.some((p,j)=>j!==i&&inkPresetNameKey(p.name)===key))return {ok:false,error:'duplicate-name'};
  if(edit.type==='create'&&presets.length>=INK_PRESET_LIMIT)return {ok:false,error:'limit'};
  const draft=parseInkDraft(edit.draft);if(!draft)return {ok:false,error:'invalid-ink'};
  const preset={id,name,...draft};
  if(i>=0)presets[i]=preset;else presets.push(preset);
  // Do not let a caller's active draft double as the persisted snapshot.
  return {ok:true,presets,preset:{...preset,ink:copyInkProfile(preset.ink,preset.pen)}};
}

export function draftFromInkPreset(preset:InkPreset):InkDraft{
  return {pen:preset.pen,color:preset.color,width:preset.width,ink:copyInkProfile(preset.ink,preset.pen)};
}
export function quickInkPresets(presets:readonly InkPreset[]){
  return {visible:presets.slice(0,QUICK_INK_PRESET_LIMIT),more:Math.max(0,presets.length-QUICK_INK_PRESET_LIMIT)};
}
