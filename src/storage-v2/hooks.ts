// Browser-safe: legacy parsing/render tests do not import Obsidian or Node.
import type { Item, Page, Resource } from '../model';
export interface ByteSource{size:number;read(a:number,n:number):Promise<Uint8Array>;close?():Promise<void>}
type Hooks={snapshotStub(p:Page):Page|null;pendingPage(p:Page):unknown;sourceFor(r:Resource):ByteSource|undefined;pageSearchText(p:Page):string};
let storage:Hooks|undefined;
export const installHooks=(api:Hooks)=>{storage=api};
export const stub=(p:Page)=>storage?.snapshotStub(p);
export const unloaded=(p:Page)=>!!storage?.pendingPage(p);
export const ranged=(r:Resource)=>storage?.sourceFor(r);
export function sameResource(a:Resource,b:Resource){if(a===b)return true;if(ranged(a)||ranged(b))return false;return a.type===b.type&&a.data===b.data}
export const itemSearchText=(i:Item)=>i.kind==='shape'&&typeof i.shapeLabel==='string'?[i.text??'',i.shapeLabel].filter(Boolean).join(' '):i.text??'';
export const searchText=(p:Page)=>p.indexedText??(unloaded(p)?storage!.pageSearchText(p):p.items.map(itemSearchText).join(' '));
