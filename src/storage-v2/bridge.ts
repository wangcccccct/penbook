import type {AutoMigrationOptions,AutoMigrationResult} from './auto-migrate.mjs';
import {t} from '../i18n';
import {mobileHooks,mobileStore} from './mobile.mjs';
import { App, Platform, FileSystemAdapter, TFile } from 'obsidian';
import type { Notebook, Resource, Page } from '../model';
import { parseBook } from '../model';
import { installHooks,searchText,type ByteSource } from './hooks';
export type {ByteSource} from './hooks';
export interface Store{pin(id:string):void;book:Notebook;capture():unknown;save(plan:unknown):Promise<unknown>;close():Promise<void>;source(id:string):ByteSource|undefined;attach(r:Resource,source:ByteSource):void;restore(p:Page):Page}
interface Backend{autoMigrateV1(path:string,options?:AutoMigrationOptions):Promise<AutoMigrationResult>;recoverAutoMigration(path:string,options?:AutoMigrationOptions):Promise<AutoMigrationResult>;pageSearchText(p:Page):string;formatOf(path:string):Promise<'v1'|'v2'>;openDoc(path:string):Promise<Store>;createDoc(path:string,b:Notebook):Promise<void>;migrateV1(src:string,dest:string):Promise<void>;fileSource(path:string):Promise<ByteSource>;blobSource(f:Blob):ByteSource;unlockInterrupted(path:string):Promise<boolean>;snapshotStub(p:Page):Page|null;pendingPage(p:Page):unknown;sourceFor(r:Resource):ByteSource|undefined}
let api:Backend|undefined;
export const desktop=(app:App)=>Platform.isDesktopApp&&app.vault.adapter instanceof FileSystemAdapter;
export const full=(app:App,path:string)=>desktop(app)?(app.vault.adapter as FileSystemAdapter).getFullPath(path):path;
export async function initializeDesktop(app:App){
  if(!desktop(app)){installHooks(mobileHooks);return;}
  if(api)return;
  // esbuild keeps this module's initialization behind the desktop guard.
  const [doc,migration]=await Promise.all([import('./doc.mjs'),import('./auto-migrate.mjs')]);
  api={...doc,...migration};
  installHooks(api);
}
export function backend(app:App){
  if(!desktop(app)||!api)throw Error('此端未提供安全的本地随机读取与原子写入，无法使用 V2 笔记本；原件未修改。');
  return api;
}
const onMobile=(app:App)=>mobileStore(app.vault.adapter,window,{iOS:Platform.isIosApp,android:Platform.isAndroidApp});
export function documentBackend(app:App){return desktop(app)?backend(app):onMobile(app)}
export function openMobileDocument(app:App,path:string){return onMobile(app).openDoc(path,true)}
export async function kind(app:App,f:TFile){
 const reader=documentBackend(app);if(desktop(app))return reader.formatOf(full(app,f.path));
 if(f.stat.size<=8*1024*1024){const b=new Uint8Array(await app.vault.readBinary(f));return b[0]===80&&b[1]===75?'v2':'v1'}
 return reader.formatOf(f.path);
}
export async function legacy(app:App,f:TFile){if(f.stat.size>48*1024*1024)throw Error(t('旧笔记本太大，无法在当前入口读取。请在桌面端从文件列表重新打开。'));return parseBook(await app.vault.read(f))}
function libraryMetadata(book:Notebook):Notebook {
  return {...book,pages:book.pages.map(p=>({...Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(p)).filter(([key])=>key!=='items').map(([key,entry])=>[key,entry.value])),items:[],indexedText:searchText(p)} as unknown as Page)),resources:{}};
}
export async function metadata(app:App,f:TFile){
  if(!desktop(app))return (await onMobile(app).readMetadata(f.path))??libraryMetadata(await legacy(app,f));
  if(await kind(app,f)!=='v2')return libraryMetadata(await legacy(app,f));
  const s=await documentBackend(app).openDoc(full(app,f.path));
  try{return libraryMetadata(s.book);}finally{await s.close();}
}

export async function readNotebook<T>(app:App,file:TFile,fn:(b:Notebook)=>Promise<T>){
  const store=desktop(app)?(await kind(app,file)==='v2'?await backend(app).openDoc(full(app,file.path)):null):await openMobileDocument(app,file.path);
  if(!store)return fn(await legacy(app,file));
  try{return await fn(store.book)}finally{await store.close()}
}
