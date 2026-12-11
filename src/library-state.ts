import {normalizeQuery} from './search';
export const FAVORITE_LIMIT=1000,RECENT_LIMIT=50,TERM_LIMIT=20,TERM_LENGTH=160;
export interface LibraryState {
  favorites:string[];
  keepHistory:boolean;
  recent:{path:string;at:number}[];
  terms:string[];
}
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'?value as Record<string,unknown>:{};
const array=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
export const cleanLibraryPath=(value:unknown)=>typeof value==='string'&&value.length>0&&value.length<=4096&&value.toLowerCase().endsWith('.penbook')&&!value.startsWith('/')&&!value.split('/').some(s=>s==='..'||!s)?value:undefined;
export function normalizeLibraryState(raw?:unknown):LibraryState{
  const input=object(raw),keepHistory=input.keepHistory===true;
  const favorites=[...new Set(array(input.favorites).flatMap(value=>cleanLibraryPath(value)??[]))].slice(0,FAVORITE_LIMIT);
  const recent=new Map<string,number>();
  if(keepHistory)for(const value of array(input.recent)){
    const record=object(value),path=cleanLibraryPath(record.path),at=record.at;
    if(path&&typeof at==='number'&&Number.isFinite(at)&&at>=0)recent.set(path,Math.max(recent.get(path)??0,at));
  }
  const terms=new Map<string,string>();
  if(keepHistory)for(const value of array(input.terms)){
    if(typeof value!=='string')continue;
    const term=value.trim().slice(0,TERM_LENGTH),key=normalizeQuery(term);
    if(key&&!terms.has(key))terms.set(key,term);
  }
  return{
    favorites,keepHistory,
    recent:[...recent.entries()].sort(([,a],[,b])=>b-a).slice(0,RECENT_LIMIT).map(([path,at])=>({path,at})),
    terms:[...terms.values()].slice(0,TERM_LIMIT),
  };
}
export function remapOwnedLibraryPath(path:string,oldPath:string,newPath?:string){
  return path===oldPath||path.startsWith(oldPath+'/')?(newPath?cleanLibraryPath(newPath+path.slice(oldPath.length)):undefined):path;
}
export function remapLibraryPath(state:LibraryState,oldPath:string,newPath?:string):LibraryState{
  const resolve=(path:string)=>remapOwnedLibraryPath(path,oldPath,newPath);
  const favorites=state.favorites.flatMap(p=>resolve(p)??[]),recent=state.recent.flatMap(r=>{
    const path=resolve(r.path);return path?{...r,path}:[];
  });
  return normalizeLibraryState({...state,favorites,recent});
}
export function recordLibraryOpen(state:LibraryState,path:string,at=Date.now()){
  return state.keepHistory?normalizeLibraryState({...state,recent:[{path,at},...state.recent]}):state;
}
export function recordLibraryTerm(state:LibraryState,term:string){
  return state.keepHistory?normalizeLibraryState({...state,terms:[term,...state.terms]}):state;
}
